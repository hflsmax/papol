import React, { useEffect, useState } from 'react';
import { updatePaper } from '../../../shared/api/papers.js';
import { useTips } from '../../../shared/tip.js';
import { FONDNESS_MAX, fondnessSaid } from '../paperFormat';

// A heart: an outline for a step not reached, filled for one that is.
export function HeartGlyph({ filled = false, size = 14 }) {
  return (
    <svg className="heart-glyph" viewBox="0 0 16 16" width={size} height={size} fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 13.4C4.3 10.7 2.3 8.6 2.3 6.2a3 3 0 0 1 5.7-1.4 3 3 0 0 1 5.7 1.4c0 2.4-2 4.5-5.7 7.2z" />
    </svg>
  );
}

// How fond the member is of a paper they keep: five hearts, as many
// filled as they said. A heart pressed says that many; the last filled
// heart pressed again takes it all back. The press shows at once and is
// undone if it could not be kept; `onChanged` then reads the paper, or the
// list it is in, again. Theirs alone: nobody else is shown it.
export default function Fondness({ sha256, fondness, className = '', size = 14, onChanged }) {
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
      {Array.from({ length: FONDNESS_MAX }, (_, i) => i + 1).map((step) => {
        const label = step === level ? 'Take my fondness back' : `Fondness ${step} of ${FONDNESS_MAX}`;
        return (
          <button
            key={step}
            type="button"
            className={`fondness-step${level && step <= level ? ' is-on' : ''}`}
            aria-pressed={step === level}
            aria-label={label}
            data-tip={label}
            onClick={(event) => say(event, step)}
          >
            <HeartGlyph filled={Boolean(level) && step <= level} size={size} />
          </button>
        );
      })}
    </span>
  );
}
