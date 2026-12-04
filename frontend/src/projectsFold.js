// Whether the nook's Projects are folded to their heading on a phone,
// where they stand over the papers and push them down. Folded until the
// member opens them; the choice is kept in this browser. It is the live
// state of a control (featureStates.js), so pressing the heading again is
// how it is undone.
const KEY = 'papol.nookProjectsOpen';

function storage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export function projectsFolded() {
  try { return storage()?.getItem(KEY) !== 'yes'; } catch { return true; }
}

export function rememberProjectsFolded(folded) {
  try {
    if (folded) storage()?.removeItem(KEY);
    else storage()?.setItem(KEY, 'yes');
  } catch { /* A private window may refuse storage; the fold lasts the visit. */ }
}
