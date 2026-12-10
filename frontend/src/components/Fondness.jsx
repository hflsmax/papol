import React, { useEffect, useId, useRef, useState } from 'react';
import { updatePaper } from '../../../shared/api/papers.js';
import { useTips } from '../../../shared/tip.js';
import { useDismiss } from '../../../shared/useDismiss.js';
import { FONDNESS_MAX, fondnessSaid } from '../paperFormat';

const HEART = 'M8 13.6C4.2 10.8 2.1 8.7 2.1 6.2a3.05 3.05 0 0 1 5.9-1.3 3.05 3.05 0 0 1 5.9 1.3c0 2.5-2.1 4.6-5.9 7.4z';
// The heart's own top and bottom in its 16-unit box: it fills between them.
const TOP = 2.9;
const BOTTOM = 13.6;

// How far up the heart each step fills it. A heart is narrow at its foot,
// so equal fifths of its height would leave the low steps looking empty:
// these are set so each step adds about as much colour as the last.
const FILLS = [0, 0.36, 0.52, 0.66, 0.8, 1];

// One heart that holds how fond its user is of a paper, as a glass holds
// water: empty for nothing said, and filled from the bottom a step at a
// time, to the brim at five.
export function HeartGlyph({ level = 0, size = 16 }) {
  const clip = useId();
  const height = (BOTTOM - TOP) * (FILLS[level] ?? 0);
  return (
    <svg className="heart-glyph" viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" aria-hidden="true">
      {level > 0 && (
        <>
          <clipPath id={clip}><rect x="0" y={BOTTOM - height} width="16" height={height + 2} /></clipPath>
          <path d={HEART} fill="currentColor" stroke="none" clipPath={`url(#${clip})`} />
        </>
      )}
      <path d={HEART} />
    </svg>
  );
}

// A padlock, as a private shelf wears in the rail.
export function LockGlyph({ size = 12 }) {
  return (
    <svg className="lock-glyph" viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <rect x="3.5" y="7" width="9" height="6.5" rx="1.2" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
    </svg>
  );
}

// How fond the member is of a paper they keep: one heart, as full as they
// said, and the number of it beside the heart. Pressed, it opens the five steps to choose from, each drawn as the
// heart would then be, over a line that says nobody else sees it; the step
// already said, pressed again, takes it back. The choice shows at once and
// is undone if it could not be kept; `onChanged` then reads the paper, or
// the list it is in, again.
// `lock` draws a padlock before the heart, where nothing else says so.
export default function Fondness({ sha256, fondness, className = '', size = 16, lock = false, onChanged }) {
  const [level, setLevel] = useState(fondness ?? null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const anchor = useRef(null);
  useEffect(() => { setLevel(fondness ?? null); }, [fondness]);
  useDismiss(open, anchor, () => setOpen(false));
  useTips();
  const say = async (step) => {
    if (busy) return;
    const before = level;
    const next = step === level ? null : step;
    setLevel(next);
    setOpen(false);
    setBusy(true);
    try {
      await updatePaper(sha256, { fondness: next });
      onChanged?.();
    } catch {
      setLevel(before);
    } finally {
      setBusy(false);
    }
  };
  const said = `Fondness: ${fondnessSaid(level)}. Only you see this`;
  return (
    <span className={`fondness${level ? ' is-said' : ''}${open ? ' is-open' : ''}${className ? ` ${className}` : ''}`} ref={anchor}>
      <button
        type="button"
        className="fondness-heart"
        aria-label={`${said}. Change it`}
        aria-expanded={open}
        aria-haspopup="dialog"
        data-tip={open ? undefined : said}
        onClick={(event) => { event.stopPropagation(); setOpen(!open); }}
      >
        {lock && <LockGlyph />}
        <HeartGlyph level={level ?? 0} size={size} />
        {/* The fill says roughly how much; the number says exactly. */}
        {level ? <span className="fondness-number" aria-hidden="true">{level}</span> : null}
      </button>
      {open && (
        <span className="fondness-pop" role="dialog" aria-label="How fond I am of this paper" onClick={(event) => event.stopPropagation()}>
          <span className="fondness-pop-title">How fond are you of it?</span>
          <span className="fondness-steps" role="group" aria-label="Fondness">
            {Array.from({ length: FONDNESS_MAX }, (_, i) => i + 1).map((step) => (
              <button
                key={step}
                type="button"
                className={`fondness-step${step === level ? ' is-current' : ''}`}
                aria-pressed={step === level}
                aria-label={step === level ? `Fondness ${step} of ${FONDNESS_MAX}, said. Take it back` : `Fondness ${step} of ${FONDNESS_MAX}`}
                onClick={() => say(step)}
              >
                <HeartGlyph level={step} size={22} />
                <span className="fondness-step-number" aria-hidden="true">{step}</span>
              </button>
            ))}
          </span>
          <span className="fondness-pop-note"><LockGlyph />Only you see this.{level ? ' Press your choice again to take it back.' : ''}</span>
        </span>
      )}
    </span>
  );
}
