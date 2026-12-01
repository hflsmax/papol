import React, { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { DEBUG_KINDS, debugMarks, lineTo, litBy, markAt } from './debugBoxes.js';
import {
  chooseDebug, debugHidden, debugHovered, debugShown, hoverDebug, subscribeDebug, toggleDebugKind,
} from './debugMode.js';

const COLOR = Object.fromEntries(DEBUG_KINDS.map((kind) => [kind.id, kind.color]));
const NO_MARKS = [];
const off = () => false;
const none = () => null;

/**
 * Debug mode's drawing on one page (debugMode.js): every box the analyzer
 * read there, in its kind's colour, each link a patch that names what it
 * leads to, and a line from a link to its target where both are on the
 * page. It takes no press: the page under it works as it does without it.
 * What is under the pointer is worked out from where the pointer is, and
 * lights up whatever it leads to or is led to by.
 */
export default function DebugLayer({ analysis, pageNumber }) {
  const on = useSyncExternalStore(subscribeDebug, debugShown, off);
  return on ? <Marks analysis={analysis} pageNumber={pageNumber} /> : null;
}

function Marks({ analysis, pageNumber }) {
  const hidden = useSyncExternalStore(subscribeDebug, debugHidden, debugHidden);
  const hovered = useSyncExternalStore(subscribeDebug, debugHovered, none);
  const marks = useMemo(
    () => (debugMarks(analysis).byPage.get(pageNumber) || NO_MARKS).filter((mark) => !hidden.includes(mark.kind)),
    [analysis, pageNumber, hidden],
  );
  const layerRef = useRef(null);
  const marksRef = useRef(marks);
  marksRef.current = marks;
  useEffect(() => {
    const page = layerRef.current?.parentElement;
    if (!page) return undefined;
    const move = (event) => {
      const box = page.getBoundingClientRect();
      if (!(box.width > 0) || !(box.height > 0)) return;
      hoverDebug(markAt(marksRef.current, (event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height));
    };
    const leave = () => { if (debugHovered()?.page === pageNumber) hoverDebug(null); };
    page.addEventListener('pointermove', move);
    page.addEventListener('pointerleave', leave);
    return () => {
      page.removeEventListener('pointermove', move);
      page.removeEventListener('pointerleave', leave);
      leave();
    };
  }, [pageNumber]);
  const tags = !hidden.includes('tags');
  const lines = marks.flatMap((mark) => (mark.to || []).map((to, at) => ({ key: `${mark.key}-${at}`, mark, ...lineTo(mark, to) })));
  return (
    <div className={`debug-layer${hovered ? ' hovering' : ''}`} ref={layerRef} aria-hidden="true">
      <svg className="debug-lines" viewBox="0 0 100 100" preserveAspectRatio="none">
        {lines.map((line) => (
          <line
            key={line.key}
            className={litBy(line.mark, hovered) ? 'lit' : undefined}
            x1={line.x1 * 100} y1={line.y1 * 100} x2={line.x2 * 100} y2={line.y2 * 100}
            stroke={COLOR[line.mark.kind]}
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      {marks.map((mark) => {
        const lit = litBy(mark, hovered);
        return (
          <span
            key={mark.key}
            className={`debug-mark debug-${mark.role}${lit ? ' lit' : ''}${mark.guessed ? ' guessed' : ''}${mark.y < 0.02 ? ' at-top' : ''}`}
            data-debug-kind={mark.kind}
            style={{
              left: `${mark.x * 100}%`, top: `${mark.y * 100}%`, width: `${mark.w * 100}%`, height: `${mark.h * 100}%`,
              '--kind': COLOR[mark.kind],
            }}
          >
            {mark.tag && (tags || mark === hovered || (lit && mark.role !== 'link')) && <span className="debug-tag">{mark.tag}</span>}
          </span>
        );
      })}
    </div>
  );
}

/**
 * The legend, at the foot of the window while debug mode is on: each kind
 * in its colour with how many of it the paper has and how many links lead
 * to them, pressed to put the kind away or bring it back; the names on the
 * boxes likewise; and what is under the pointer, said in full.
 */
export function DebugLegend({ analysis }) {
  const on = useSyncExternalStore(subscribeDebug, debugShown, off);
  return on ? <Legend analysis={analysis} /> : null;
}

function Legend({ analysis }) {
  const hidden = useSyncExternalStore(subscribeDebug, debugHidden, debugHidden);
  const hovered = useSyncExternalStore(subscribeDebug, debugHovered, none);
  const { counts } = debugMarks(analysis);
  const reading = !analysis || analysis.status === 'pending';
  return (
    <aside className="debug-legend" aria-label="Debug mode: what the analyzer read">
      <div className="debug-legend-head">
        <strong>Debug</strong>
        <span>{reading ? 'reading the paper…' : analysis.status === 'failed' ? 'the paper could not be read' : 'what the analyzer read'}</span>
        <button type="button" className="debug-legend-close" onClick={() => chooseDebug(false)} aria-label="Turn debug mode off" title="Turn debug mode off">
          <svg viewBox="0 0 12 12" aria-hidden="true">
            <path fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" d="m3 3 6 6M9 3 3 9" />
          </svg>
        </button>
      </div>
      <p className="debug-legend-key">
        <span className="debug-swatch debug-swatch-found" /> found
        <span className="debug-swatch debug-swatch-link" /> link
        <span className="debug-swatch debug-swatch-guess" /> guessed
      </p>
      {DEBUG_KINDS.map((kind) => {
        const { found, links } = counts[kind.id];
        return (
          <button
            key={kind.id}
            type="button"
            className="debug-legend-kind"
            aria-pressed={!hidden.includes(kind.id)}
            title={hidden.includes(kind.id) ? `Show ${kind.name.toLowerCase()}` : `Hide ${kind.name.toLowerCase()}`}
            style={{ '--kind': kind.color }}
            onClick={() => toggleDebugKind(kind.id)}
          >
            <span className="debug-swatch" />
            <span className="debug-legend-name">{kind.name}</span>
            <span className="debug-legend-count">
              {found}{kind.links ? ` · ${links} ${kind.links}` : ''}
            </span>
          </button>
        );
      })}
      <button
        type="button"
        className="debug-legend-kind debug-legend-tags"
        aria-pressed={!hidden.includes('tags')}
        onClick={() => toggleDebugKind('tags')}
      >
        <span className="debug-swatch debug-swatch-tag">a</span>
        <span className="debug-legend-name">Names on the boxes</span>
      </button>
      <p className="debug-legend-under">{hovered ? hovered.title : 'Point at a box to see what it is and what it leads to.'}</p>
    </aside>
  );
}
