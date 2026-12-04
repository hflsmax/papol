import { useEffect } from 'react';

// Papol's own hint: the few words that say what is under the pointer.
//
// Anything that carries `data-tip` is named in a small dark label over
// it, the moment the pointer is on it or the keyboard's focus comes to it,
// and no longer than that. The browser's own (`title`) waits a second, is
// drawn by the system in the system's hand, and cannot be told from one
// app to the next; this one is the label the Navigator already hangs
// under its strip, made for anything.
//
// One label for the whole page, hung on the body and placed by the
// thing's box, so a menu that scrolls or a card that clips cannot cut it
// off. It is for the eye only: whatever carries `data-tip` says the same
// in its `aria-label`, which is where a screen reader hears it.

const GAP = 6;
const EDGE = 8;
let label = null;
let shownOn = null;
let installed = false;

function hide() {
  shownOn = null;
  if (label) label.hidden = true;
}

function show(target) {
  const text = target.dataset.tip;
  if (!text) return hide();
  if (!label) {
    label = document.createElement('span');
    label.className = 'papol-tip';
    label.setAttribute('role', 'presentation');
    label.setAttribute('aria-hidden', 'true');
  }
  // Hung last on the body, so it is over whatever was opened before it.
  if (label.parentNode !== document.body) document.body.append(label);
  shownOn = target;
  label.textContent = text;
  label.hidden = false;
  const box = target.getBoundingClientRect();
  const wide = label.offsetWidth;
  const tall = label.offsetHeight;
  // Over the thing, centred on it; under it where there is no room over
  // it; and never past the window's sides.
  const left = Math.max(EDGE, Math.min(window.innerWidth - wide - EDGE, box.left + box.width / 2 - wide / 2));
  const over = box.top - GAP - tall;
  label.style.left = `${Math.round(left)}px`;
  label.style.top = `${Math.round(over >= EDGE ? over : box.bottom + GAP)}px`;
  return undefined;
}

const tipped = (node) => (node instanceof Element ? node.closest('[data-tip]') : null);

function install() {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  document.addEventListener('pointerover', (event) => {
    // A finger rests on nothing: a touch presses, and the press is the answer.
    if (event.pointerType === 'touch') return;
    const target = tipped(event.target);
    if (!target) hide();
    else if (target !== shownOn) show(target);
  });
  document.addEventListener('pointerout', (event) => {
    if (shownOn && !shownOn.contains(event.relatedTarget)) hide();
  });
  // The keyboard's focus is named as the pointer is; a press's focus is not.
  document.addEventListener('focusin', (event) => {
    const target = tipped(event.target);
    if (target && event.target.matches(':focus-visible')) show(target);
  });
  document.addEventListener('focusout', hide);
  // A press answers the question, and anything that moves the page moves
  // the thing out from under its name.
  document.addEventListener('pointerdown', hide, true);
  document.addEventListener('scroll', hide, true);
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') hide(); }, true);
  window.addEventListener('resize', hide);
  window.addEventListener('blur', hide);
}

/** Names whatever carries `data-tip` on this page from now on. Called by
    any component that draws such a thing; once is enough for them all. */
export function useTips() {
  useEffect(install, []);
}
