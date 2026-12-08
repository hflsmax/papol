import React, { useEffect, useMemo, useRef, useState } from 'react';

import { laidOut, positionAtLine } from './navigatorScale';
import { PART_COLOURS, initials, partAt, partBands, spacedDown, storyPlaces } from './storyMap.js';
import { useModalDialog } from '../../shared/useModalDialog.js';
import { useTips } from '../../shared/tip.js';
import ExperimentalBadge from '../../shared/ui/ExperimentalBadge.jsx';

/**
 * The story map: every page of the text seen small, in reading order,
 * with the story's shape drawn over them (storyMap.js).
 *
 * Each part of the story tints the pages it runs over in a colour of its
 * own, from the words it begins on, where its number stands at the page's
 * left edge. Down the right edge stand the moments the story turns on, a
 * diamond each, and the characters, each a ring with their letters where
 * the text first names them. A line across one page is where the reader
 * is. Beside the pages the same things are listed by name, with the line
 * the aids say of each.
 *
 * Everything on it is a place: a press on a page, a mark or a name goes
 * there, and the map is put away.
 */

// How wide a page is drawn, by how many there are: a short story's pages
// can be read as pages, a book's are a pattern of light and dark.
const thumbWidth = (pages) => (pages <= 12 ? 150 : pages <= 40 ? 108 : 80);

// The room either side of a page for its marks (styles.js, .story-page).
const GUTTER = 21;

// The room a mark at a page's edge takes, in pixels.
const MARK_ROOM = 17;

function Thumb({ doc, page, width, shape }) {
  const holderRef = useRef(null);
  const canvasRef = useRef(null);

  useEffect(() => {
    const holder = holderRef.current;
    if (!doc || !holder) return undefined;
    let cancelled = false;
    let task = null;
    const draw = async () => {
      const sheet = await doc.getPage(page);
      const canvas = canvasRef.current;
      if (cancelled || !canvas) return;
      const whole = sheet.getViewport({ scale: 1 });
      const viewport = sheet.getViewport({ scale: (width / whole.width) * Math.min(window.devicePixelRatio || 1, 2) });
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const context = canvas.getContext('2d');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
      task = sheet.render({ canvasContext: context, viewport });
      try { await task.promise; } catch { /* put away before it was drawn */ }
    };
    if (typeof IntersectionObserver !== 'function') {
      draw();
      return () => { cancelled = true; task?.cancel(); };
    }
    // A book's pages are drawn as they come into the map's window.
    const seen = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      seen.disconnect();
      draw();
    }, { rootMargin: '300px' });
    seen.observe(holder);
    return () => { cancelled = true; seen.disconnect(); task?.cancel(); };
  }, [doc, page, width]);

  return (
    <span className="story-sheet-paper" ref={holderRef} style={{ aspectRatio: shape }}>
      <canvas ref={canvasRef} aria-hidden="true" />
    </span>
  );
}

const Diamond = () => (
  <svg viewBox="0 0 12 12" aria-hidden="true"><path fill="currentColor" d="M6 0.8 11.2 6 6 11.2 0.8 6Z" /></svg>
);

export default function StoryMap({ doc, aids, title = '', scrollerRef, onGo, onClose }) {
  const dialogRef = useModalDialog(true, onClose);
  useTips();
  const pages = doc?.numPages || 0;
  const width = thumbWidth(pages);
  const [places, setPlaces] = useState(null);
  const [shape, setShape] = useState(0.7);
  // The part under the pointer, on the pages or in the list: the others stand back.
  const [hot, setHot] = useState(null);

  useEffect(() => {
    let gone = false;
    storyPlaces(doc, aids).then((found) => { if (!gone) setPlaces(found); }).catch(() => { if (!gone) setPlaces({ parts: [], turns: [], entrances: [] }); });
    doc.getPage(1).then((page) => {
      const { width: w, height: h } = page.getViewport({ scale: 1 });
      if (!gone && w > 0 && h > 0) setShape(w / h);
    }).catch(() => {});
    return () => { gone = true; };
  }, [doc, aids]);

  // Where the reader is: the middle of the window, as the bar's marker says it.
  const here = useMemo(() => {
    const scroller = scrollerRef?.current;
    if (!scroller) return null;
    const sheets = laidOut(scroller);
    if (!sheets.some((sheet) => sheet.height > 10)) return null;
    return positionAtLine(sheets, scroller.scrollTop + scroller.clientHeight / 2);
  }, [scrollerRef]);

  const parts = places?.parts || [];
  const bands = useMemo(() => partBands(parts, pages), [parts, pages]);
  const height = width / shape;
  const hereIn = here == null ? -1 : partAt(parts, here);

  const go = (place) => { onGo({ page: place.page, y: place.y }); onClose(); };
  const colour = (index) => (index % PART_COLOURS) + 1;

  // The page the reader is on, brought into the map's window as it opens.
  const hereRef = useRef(null);
  useEffect(() => { if (places) hereRef.current?.scrollIntoView({ block: 'nearest' }); }, [places]);

  return (
    <div
      ref={dialogRef}
      className="sheet-back story-back"
      role="dialog"
      aria-modal="true"
      aria-labelledby="story-map-title"
      tabIndex="-1"
      onClick={onClose}
    >
      <div className="sheet story-map" onClick={(event) => event.stopPropagation()}>
        <header className="story-head">
          <div>
            <h3 id="story-map-title">Story map <ExperimentalBadge /></h3>
            <p className="story-lede">
              {title ? `${title}, ` : 'The story, '}
              in {parts.length || 'its'} parts over its {pages} pages. Press any place to go there.
            </p>
          </div>
          <button type="button" className="story-close" aria-label="Close the story map" onClick={onClose}>
            <svg viewBox="0 0 12 12" aria-hidden="true">
              <path fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" d="m2.5 2.5 7 7M9.500 2.500l-7 7" />
            </svg>
          </button>
        </header>
        <div className="story-body">
          <div className="story-pages">
            {Array.from({ length: pages }, (_, index) => {
              const page = index + 1;
              const starts = parts.filter((part) => part.page === page);
              const edge = spacedDown([
                ...(places?.turns || []).filter((turn) => turn.page === page).map((turn) => ({ ...turn, kind: 'turn' })),
                ...(places?.entrances || []).filter((one) => one.page === page).map((one) => ({ ...one, kind: 'person' })),
              ].sort((a, b) => a.y - b.y), height, MARK_ROOM);
              const isHere = here != null && Math.min(pages - 1, Math.floor(here)) === index;
              return (
                <div key={page} className={`story-page${isHere ? ' is-here' : ''}`} style={{ width: width + 2 * GUTTER }} ref={isHere ? hereRef : null}>
                  <button
                    type="button"
                    className="story-thumb"
                    aria-label={`Page ${page}`}
                    onClick={(event) => {
                      const box = event.currentTarget.getBoundingClientRect();
                      // The keyboard has no spot to point at: the page's head.
                      go({ page, y: event.detail === 0 || !box.height ? 0 : Math.max(0, Math.min(1, (event.clientY - box.top) / box.height)) });
                    }}
                    onPointerMove={(event) => {
                      const box = event.currentTarget.getBoundingClientRect();
                      const at = partAt(parts, index + (event.clientY - box.top) / Math.max(1, box.height));
                      setHot(at < 0 ? null : at);
                    }}
                    onPointerLeave={() => setHot(null)}
                  >
                    <Thumb doc={doc} page={page} width={width} shape={shape} />
                    {bands[index]?.map((band) => (
                      <span
                        key={band.part}
                        className={`story-band${hot != null && hot !== band.part ? ' is-back' : ''}${hot === band.part ? ' is-hot' : ''}`}
                        data-colour={colour(band.part)}
                        style={{ top: `${band.from * 100}%`, height: `${(band.to - band.from) * 100}%` }}
                      />
                    ))}
                    {isHere && <span className="story-here" style={{ top: `${(here - index) * 100}%` }}><span>You are here</span></span>}
                  </button>
                  {spacedDown(starts, height, MARK_ROOM).map((part) => (
                    <button
                      key={part.n}
                      type="button"
                      className="story-start"
                      data-colour={colour(part.n - 1)}
                      style={{ top: `${part.top}px` }}
                      data-tip={`Part ${part.n}: ${part.title}`}
                      aria-label={`Part ${part.n}: ${part.title}, page ${part.page}`}
                      onClick={() => go(part)}
                      onPointerEnter={() => setHot(part.n - 1)}
                      onPointerLeave={() => setHot(null)}
                    >
                      {part.n}
                    </button>
                  ))}
                  {edge.map((mark) => (mark.kind === 'turn' ? (
                    <button
                      key={`t:${mark.title}:${mark.y}`}
                      type="button"
                      className="story-mark is-turn"
                      style={{ top: `${mark.top}px` }}
                      data-tip={`Turning point: ${mark.title}`}
                      aria-label={`Turning point: ${mark.title}, page ${mark.page}`}
                      onClick={() => go(mark)}
                    >
                      <Diamond />
                    </button>
                  ) : (
                    <button
                      key={`p:${mark.id}`}
                      type="button"
                      className="story-mark is-person"
                      style={{ top: `${mark.top}px` }}
                      data-tip={`${mark.name} comes in`}
                      aria-label={`${mark.name} comes in, page ${mark.page}`}
                      onClick={() => go(mark)}
                    >
                      {initials(mark.name)}
                    </button>
                  )))}
                  <span className="story-page-n" aria-hidden="true">{page}</span>
                </div>
              );
            })}
          </div>
          <div className="story-key">
            {!places && <p className="story-note" role="status">Finding the story’s places on its pages…</p>}
            {parts.length > 0 && (
              <section aria-labelledby="story-key-parts">
                <h4 id="story-key-parts">Parts</h4>
                <ol>
                  {parts.map((part, index) => (
                    <li key={part.n}>
                      <button
                        type="button"
                        className={`story-entry${hot === index ? ' is-hot' : ''}`}
                        aria-current={hereIn === index ? 'location' : undefined}
                        onClick={() => go(part)}
                        onPointerEnter={() => setHot(index)}
                        onPointerLeave={() => setHot(null)}
                        onFocus={() => setHot(index)}
                        onBlur={() => setHot(null)}
                      >
                        <span className="story-chip" data-colour={colour(index)} aria-hidden="true">{part.n}</span>
                        <span className="story-entry-words">
                          <strong>{part.title}</strong>
                          {hereIn === index && <span className="story-entry-here">You are here</span>}
                          {part.note && <span className="story-entry-note">{part.note}</span>}
                        </span>
                        <span className="story-entry-page">p. {part.page}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              </section>
            )}
            {(places?.turns.length ?? 0) > 0 && (
              <section aria-labelledby="story-key-turns">
                <h4 id="story-key-turns">Turning points</h4>
                <ol>
                  {places.turns.map((turn) => (
                    <li key={`${turn.page}:${turn.y}:${turn.title}`}>
                      <button type="button" className="story-entry" onClick={() => go(turn)}>
                        <span className="story-chip is-turn" aria-hidden="true"><Diamond /></span>
                        <span className="story-entry-words">
                          <strong>{turn.title}</strong>
                          {turn.note && <span className="story-entry-note">{turn.note}</span>}
                        </span>
                        <span className="story-entry-page">p. {turn.page}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              </section>
            )}
            {(places?.entrances.length ?? 0) > 0 && (
              <section aria-labelledby="story-key-people">
                <h4 id="story-key-people">Characters, where each comes in</h4>
                <ol className="story-people">
                  {places.entrances.map((one) => (
                    <li key={one.id}>
                      <button type="button" className="story-entry" onClick={() => go(one)} data-tip={one.who} aria-label={`${one.name}, page ${one.page}. ${one.who}`}>
                        <span className="story-chip is-person" aria-hidden="true">{initials(one.name)}</span>
                        <span className="story-entry-words"><strong>{one.name}</strong></span>
                        <span className="story-entry-page">p. {one.page}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
