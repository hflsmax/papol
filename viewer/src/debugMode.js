/**
 * Debug mode: everything the analyzer read on a paper drawn over its pages
 * (DebugLayer.jsx), for whoever is tuning the rules. Turned on under the
 * bar's gear, by an admin, and kept on this device as dark pages are. The
 * kinds the legend has put away are kept with it, and what is under the
 * pointer is shared here so a link lights up what it leads to on whichever
 * page that is.
 */
const KEY = 'papol_debug_boxes';
const HIDDEN_KEY = 'papol_debug_hidden';
const listeners = new Set();

const storage = () => {
  try { return globalThis.localStorage ?? null; } catch { return null; }
};
const tell = () => { for (const listener of [...listeners]) listener(); };

let on = null;
let hidden = null;
let hovered = null;

export function debugShown() {
  if (on === null) {
    try { on = storage()?.getItem(KEY) === 'on'; } catch { on = false; }
  }
  return on;
}

export function chooseDebug(next) {
  on = Boolean(next);
  try {
    if (on) storage()?.setItem(KEY, 'on');
    else storage()?.removeItem(KEY);
  } catch { /* this tab still shows it */ }
  tell();
}

const NONE = Object.freeze([]);

/** The kinds the legend has put away (debugBoxes.js, DEBUG_KINDS; and 'tags'). */
export function debugHidden() {
  if (hidden === null) {
    try {
      const kept = JSON.parse(storage()?.getItem(HIDDEN_KEY) || '[]');
      hidden = Array.isArray(kept) && kept.length ? Object.freeze(kept.filter((k) => typeof k === 'string')) : NONE;
    } catch { hidden = NONE; }
  }
  return hidden;
}

export function toggleDebugKind(kind) {
  const was = debugHidden();
  hidden = Object.freeze(was.includes(kind) ? was.filter((k) => k !== kind) : [...was, kind]);
  try {
    if (hidden.length) storage()?.setItem(HIDDEN_KEY, JSON.stringify(hidden));
    else storage()?.removeItem(HIDDEN_KEY);
  } catch { /* as above */ }
  tell();
}

/** The mark under the pointer (debugBoxes.js), or null. */
export const debugHovered = () => hovered;
export function hoverDebug(mark) {
  if ((hovered?.key ?? null) === (mark?.key ?? null)) return;
  hovered = mark ?? null;
  tell();
}

export function subscribeDebug(listener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
