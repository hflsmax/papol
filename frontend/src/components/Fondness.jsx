import React, { useEffect, useId, useRef, useState } from 'react';
import { updatePaper } from '../../../shared/api/papers.js';
import { useDismiss } from '../../../shared/useDismiss.js';
import { FONDNESS_MAX, FONDNESS_WORDS, fondnessOf, fondnessSaid } from '../paperFormat';
import Avatar from './Avatar';

const HEART = 'M8 13.6C4.2 10.8 2.1 8.7 2.1 6.2a3.05 3.05 0 0 1 5.9-1.3 3.05 3.05 0 0 1 5.9 1.3c0 2.5-2.1 4.6-5.9 7.4z';

// A glyph of its own for each step of fondness, a heart every time and no
// two alike in outline, so one is told from another without counting:
//   1  a small heart, in outline
//   2  a whole heart, in outline
//   3  a heart half full
//   4  a heart full
//   5  a full heart, glowing
// Nothing said is the heart in a dotted line, drawn faint by its place.
export function FondnessGlyph({ level = 0, size = 16 }) {
  const clip = useId();
  const common = { className: `fondness-glyph is-${level || 'none'}`, viewBox: '0 0 16 16', width: size, height: size, fill: 'none', stroke: 'currentColor', strokeWidth: 1.4, strokeLinejoin: 'round', strokeLinecap: 'round', 'aria-hidden': true };
  if (level === 1) return <svg {...common}><path d={HEART} transform="translate(8 8.6) scale(.56) translate(-8 -8.4)" strokeWidth="2.2" /></svg>;
  if (level === 3) {
    return (
      <svg {...common}>
        <clipPath id={clip}><rect x="0" y="7.6" width="16" height="9" /></clipPath>
        <path d={HEART} fill="currentColor" stroke="none" clipPath={`url(#${clip})`} />
        <path d={HEART} />
      </svg>
    );
  }
  if (level === 4) return <svg {...common}><path d={HEART} fill="currentColor" /></svg>;
  if (level === 5) {
    return (
      <svg {...common}>
        <path d={HEART} fill="currentColor" transform="translate(8 14.6) scale(.84) translate(-8 -13.6)" strokeWidth="1.5" />
        <path d="M8 .7v1.9M2.9 1.9l1.2 1.5M13.1 1.9l-1.2 1.5" strokeWidth="1.5" />
      </svg>
    );
  }
  if (level === 2) return <svg {...common}><path d={HEART} /></svg>;
  return <svg {...common}><path d={HEART} strokeDasharray="1.5 2.1" /></svg>;
}

// A padlock, as a private shelf wears in the rail.
export function LockGlyph({ size = 12 }) {
  return (
    <svg className="lock-glyph" viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
      <rect x="3.5" y="7" width="9" height="6.5" rx="1.2" /><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
    </svg>
  );
}

// How fond the member is of a paper they keep: one glyph, the one that
// stands for the step they said. The pointer on it opens the five to
// choose from, each with its word, and they close again as the pointer leaves; it has no hint of its
// own, the five being what it would say. Pressed, it opens them to stay
// until one is chosen or something else is pressed, which is how a finger
// and the keyboard reach them. The one already said, pressed again, takes
// it back. The choice shows at once and is undone if it could not be
// kept; `onChanged` then reads the paper, or the list it is in, again.
//
// What is said is shown to whoever is shown the copy, and the five say so
// under them. One said before fondness was shown (`shown` false) is still
// its user's alone: it wears a padlock, and saying it again shows it.
//
// A pointer only passing over the glyph opens nothing (OPEN_AFTER), and
// one that strays off the five for a moment does not lose them
// (CLOSE_AFTER).
const OPEN_AFTER = 90;
const CLOSE_AFTER = 220;
export default function Fondness({ sha256, fondness, shown = true, className = '', size = 18, onChanged }) {
  const [level, setLevel] = useState(fondness ?? null);
  const [seen, setSeen] = useState(shown);
  useEffect(() => { setSeen(shown); }, [shown, fondness]);
  const lock = Boolean(level) && !seen;
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const anchor = useRef(null);
  useEffect(() => { setLevel(fondness ?? null); }, [fondness]);
  // Whether the five were opened by a press, and so stay as the pointer leaves.
  const pressed = useRef(false);
  const timer = useRef(null);
  const close = () => { pressed.current = false; setOpen(false); };
  const soon = (wait, then) => { clearTimeout(timer.current); timer.current = setTimeout(then, wait); };
  useEffect(() => () => clearTimeout(timer.current), []);
  useDismiss(open, anchor, close);
  // A finger rests on nothing: only a mouse or a pen opens by being there.
  const enter = (event) => { if (event.pointerType !== 'touch') soon(OPEN_AFTER, () => setOpen(true)); };
  const leave = (event) => { if (event.pointerType !== 'touch') soon(CLOSE_AFTER, () => { if (!pressed.current) setOpen(false); }); };
  const say = async (step) => {
    if (busy) return;
    const before = level;
    const next = step === level ? null : step;
    setLevel(next);
    setSeen(true);
    clearTimeout(timer.current);
    close();
    setBusy(true);
    try {
      await updatePaper(sha256, { fondness: next });
      onChanged?.();
    } catch {
      setLevel(before);
      setSeen(shown);
    } finally {
      setBusy(false);
    }
  };
  const said = `Fondness: ${fondnessSaid(level)}`;
  return (
    <span className={`fondness${level ? ' is-said' : ''}${open ? ' is-open' : ''}${className ? ` ${className}` : ''}`} ref={anchor} onPointerEnter={enter} onPointerLeave={leave}>
      <button
        type="button"
        className="fondness-mark"
        aria-label={`${said}. ${lock ? 'Only you see this one' : 'Others see this with your copy'}. Change it`}
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={(event) => {
          event.stopPropagation();
          clearTimeout(timer.current);
          // Open under the pointer already, a press keeps them; else it
          // opens them, or puts away the ones a press opened.
          if (open && pressed.current) close();
          else { pressed.current = true; setOpen(true); }
        }}
      >
        {lock && <LockGlyph size={11} />}
        <FondnessGlyph level={level ?? 0} size={size} />
      </button>
      {open && (
        <span className="fondness-pop" role="dialog" aria-label="How fond I am of this paper" onClick={(event) => event.stopPropagation()}>
          <span className="fondness-steps" role="group" aria-label="Fondness">
            {Array.from({ length: FONDNESS_MAX }, (_, i) => i + 1).map((step) => (
              <button
                key={step}
                type="button"
                className={`fondness-step${step === level ? ' is-current' : ''}`}
                aria-pressed={step === level}
                aria-label={step === level ? `${FONDNESS_WORDS[step]}, ${step} of ${FONDNESS_MAX}: said. Take it back` : `${FONDNESS_WORDS[step]}, ${step} of ${FONDNESS_MAX}`}
                onClick={() => say(step)}
              >
                <FondnessGlyph level={step} size={22} />
                <span className="fondness-step-word" aria-hidden="true">{FONDNESS_WORDS[step]}</span>
              </button>
            ))}
          </span>
          <span className="fondness-seen">{lock ? 'Only you see this one. Choose again to show it.' : 'Others see this with your copy.'}</span>
        </span>
      )}
    </span>
  );
}

// How fond one other person is of a paper: their glyph and its word.
export function FondnessSaid({ fondness, className = '' }) {
  if (!fondness) return null;
  return (
    <span className={`fondness-said${className ? ` ${className}` : ''}`} aria-label={`Fondness: ${fondnessSaid(fondness)}`}>
      <FondnessGlyph level={fondness} size={17} />
      <span aria-hidden="true">{FONDNESS_WORDS[fondness]}</span>
    </span>
  );
}

// How fond a group is of a paper, as one heart: the glyph of the mean of
// what its people said, the mean to one place, and whose average it is,
// in words ("4.0 avg of 3 members"). `of` is what the people are called, one
// and several (a project's members, the reader's friends, nooks). Where
// one person alone said anything there is no mean to give: it is their
// glyph, its word and their name ("Adore · Ben"). Under the pointer, or
// pressed, it names who said what, fondest first. Nothing where nobody
// said anything.
export function FondnessGroup({ entries = [], of = ['person', 'people'], you = null, className = '' }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef(null);
  useDismiss(open, anchor, () => setOpen(false));
  const group = fondnessOf(entries);
  if (!group) return null;
  const from = `avg of ${group.count} ${group.count === 1 ? of[0] : of[1]}`;
  const nameOf = (user) => (you && user.uuid === you ? 'You' : user.display_name);
  const only = group.count === 1 ? group.said[0] : null;
  const first = only && (you && only.user.uuid === you ? 'you' : String(only.user.display_name ?? '').trim().split(/\s+/)[0]);
  return (
    <span className={`fondness-group${open ? ' is-open' : ''}${className ? ` ${className}` : ''}`} ref={anchor}>
      <button
        type="button" className="fondness-group-mark" aria-expanded={open}
        aria-label={only ? `Fondness: ${fondnessSaid(only.fondness)}, from ${first}` : `Fondness ${group.mean.toFixed(1)} of ${FONDNESS_MAX}, the average of ${group.count} ${of[1]}. Who said what`}
        onClick={(event) => { event.preventDefault(); event.stopPropagation(); setOpen((was) => !was); }}
      >
        <FondnessGlyph level={group.level} size={16} />
        <span className="fondness-group-mean">{only ? FONDNESS_WORDS[only.fondness] : group.mean.toFixed(1)}</span>
        <span className="fondness-group-count">{only ? `· ${first}` : from}</span>
      </button>
      <span className="fondness-group-pop" role="group" aria-label="Who said what" onClick={(event) => event.stopPropagation()}>
        {group.said.map(({ user, fondness }) => (
          <span className="fondness-group-who" key={user.uuid}>
            <Avatar user={user} className="mini-avatar" />
            <span className="fondness-group-name">{nameOf(user)}</span>
            <FondnessGlyph level={fondness} size={15} />
            <span className="fondness-group-word">{FONDNESS_WORDS[fondness]}</span>
          </span>
        ))}
      </span>
    </span>
  );
}
