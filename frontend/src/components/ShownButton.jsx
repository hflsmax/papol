import React from 'react';

// Whether a project is listed in a place of mine (my nook, my Lounge),
// said from that place's own rail: a small button at the end of the
// project's row, an eye in a bordered square. Listed, the square is tinted
// and the eye whole; unlisted, the square is plain and the eye struck
// through. The same button in both rails, so the same sign says the same
// thing.
export default function ShownButton({ shown, label, onPress }) {
  return (
    <button type="button" className={`desk-project-shown${shown ? ' is-on' : ''}`} aria-pressed={shown} aria-label={label} title={label} onClick={onPress}>
      <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M1.8 8S4 3.9 8 3.9 14.2 8 14.2 8 12 12.1 8 12.1 1.8 8 1.8 8z" />
        <circle cx="8" cy="8" r="1.9" />
        {!shown && <path d="M3 13 13 3" />}
      </svg>
    </button>
  );
}
