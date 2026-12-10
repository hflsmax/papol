import React, { useEffect, useState } from 'react';
import { updatePaper } from '../../../shared/api/papers.js';
import { useTips } from '../../../shared/tip.js';
import { FONDNESS_MAX, fondnessSaid } from '../paperFormat';

// A padlock, as a private shelf wears in the rail.
export function LockGlyph({ size = 12 }) {
  return (
    <svg className="lock-glyph" viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <rect x="3.5" y="7" width="9" height="6.5" rx="1.2" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
    </svg>
  );
}

// How fond the member is of a paper they keep: one short bar, filled as
// far along as they said, a fifth for each step. It is pressed where it
// should reach: the bar is five places side by side, and the place the
// fill ends on, pressed again, takes it all back. The press shows at once
// and is undone if it could not be kept; `onChanged` then reads the paper,
// or the list it is in, again. Theirs alone: `label` names it and draws a
// padlock before it, where no column heading does.
export default function Fondness({ sha256, fondness, className = '', label = false, onChanged }) {
  const [level, setLevel] = useState(fondness ?? null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setLevel(fondness ?? null); }, [fondness]);
  useTips();
  const say = async (event, step) => {
    event.stopPropagation();
    if (busy) return;
    const before = level;
    const next = step === level ? null : step;
    setLevel(next);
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
  return (
    <span
      className={`fondness${level ? ' is-said' : ''}${className ? ` ${className}` : ''}`}
      role="group"
      aria-label={`Fondness: ${fondnessSaid(level)}. Only you see this.`}
    >
      {label && <span className="fondness-label" data-tip="Only you see how fond you are of a paper"><LockGlyph size={11} />Fondness</span>}
      <span className="fondness-bar" style={{ '--level': level ?? 0 }}>
        {Array.from({ length: FONDNESS_MAX }, (_, i) => i + 1).map((step) => {
          const said = step === level
            ? `Fondness ${step} of ${FONDNESS_MAX}. Press to take it back`
            : `Fondness ${step} of ${FONDNESS_MAX}`;
          return (
            <button
              key={step}
              type="button"
              className="fondness-step"
              aria-pressed={step === level}
              aria-label={said}
              data-tip={`${said} · only you see this`}
              onClick={(event) => say(event, step)}
            />
          );
        })}
      </span>
    </span>
  );
}
