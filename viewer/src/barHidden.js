/**
 * The bar put away: under the bar's gear a reader can hide the bar, to give
 * the pages the whole window. A notch is left at the top centre, and the bar
 * comes back while a mouse is near the top of the window or on the bar (styles.js,
 * "The bar put away"); a tap on the notch brings it back on a touch screen.
 * Kept on this device, as dark mode and debug mode are, and followed from
 * another tab.
 */
export const BAR_KEY = 'papol_viewer_bar';
const listeners = new Set();

const storage = () => {
  try { return globalThis.localStorage ?? null; } catch { return null; }
};
const tell = () => { for (const listener of [...listeners]) listener(); };

let hidden = null;
let following = false;

const read = () => {
  try { return storage()?.getItem(BAR_KEY) === 'hidden'; } catch { return false; }
};

export function barHidden() {
  if (hidden === null) hidden = read();
  return hidden;
}

export function chooseBarHidden(next) {
  hidden = Boolean(next);
  try {
    if (hidden) storage()?.setItem(BAR_KEY, 'hidden');
    else storage()?.removeItem(BAR_KEY);
  } catch { /* this tab still wears it */ }
  tell();
}

export function subscribeBarHidden(listener) {
  if (!following) {
    following = true;
    globalThis.addEventListener?.('storage', (event) => {
      if (event.key !== BAR_KEY && event.key !== null) return;
      const next = read();
      if (next === hidden) return;
      hidden = next;
      tell();
    });
  }
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
