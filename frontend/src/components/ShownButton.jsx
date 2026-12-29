import React from 'react';

// Whether a project is listed in a place of mine (my nook, my Lounge),
// said from that place's own rail: a small button at the end of the
// project's row, an eye on a soft round ground. Listed, the eye is open
// and the ground tinted; unlisted, the eye is closed, a lid and its lashes, and
// the ground plain. The same button in both rails, so the same sign says
// the same thing.
export default function ShownButton({ shown, label, onPress }) {
  return (
    <button type="button" className={`desk-project-shown${shown ? ' is-on' : ''}`} aria-pressed={shown} aria-label={label} title={label} onClick={onPress}>
      <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {shown
          ? <><path d="M2 8s2.2-3.6 6-3.6S14 8 14 8s-2.2 3.6-6 3.6S2 8 2 8z" /><circle cx="8" cy="8" r="1.4" fill="currentColor" stroke="none" /></>
          : <><path d="M2.4 6.6c1.4 1.9 3.3 2.9 5.6 2.9s4.2-1 5.6-2.9" /><path d="M8 9.5v2M4.6 8.7l-1 1.6M11.4 8.7l1 1.6" /></>}
      </svg>
    </button>
  );
}
