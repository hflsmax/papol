// Light or dark: one choice for all of Papol, the paper's pages included. A
// member makes it on each device, in Preferences (Appearance) or under the
// viewer's gear: "system" follows the device's own setting, "light" and
// "dark" hold one.
// The choice is kept in this origin's localStorage, so the library, the
// viewer and the board, which share an origin, all wear it, and a change in
// one tab reaches the others. The tokens for each theme are in
// designTokens.js; this sets data-theme on <html> when the choice is not
// "system", and data-pdf-pages="dark" whenever dark is what is on show, by
// which the viewer's styles draw the paper light on dark.
export const THEME_KEY = 'papol_theme';
export const THEMES = ['system', 'light', 'dark'];

const storage = () => {
  try { return globalThis.localStorage ?? null; } catch { return null; }
};

export function readTheme() {
  try {
    const kept = storage()?.getItem(THEME_KEY);
    return THEMES.includes(kept) ? kept : 'system';
  } catch { return 'system'; }
}

const systemDark = () => {
  try { return globalThis.matchMedia?.('(prefers-color-scheme: dark)') ?? null; } catch { return null; }
};
const listeners = new Set();

export function applyTheme(choice = readTheme()) {
  const root = globalThis.document?.documentElement;
  if (!root) return;
  if (choice === 'light' || choice === 'dark') root.dataset.theme = choice;
  else delete root.dataset.theme;
  const dark = choice === 'dark' || (choice !== 'light' && Boolean(systemDark()?.matches));
  if (dark) root.dataset.pdfPages = 'dark';
  else delete root.dataset.pdfPages;
  for (const listener of [...listeners]) listener();
}

export function chooseTheme(choice) {
  const next = THEMES.includes(choice) ? choice : 'system';
  try {
    if (next === 'system') storage()?.removeItem(THEME_KEY);
    else storage()?.setItem(THEME_KEY, next);
  } catch { /* this tab still wears it */ }
  applyTheme(next);
  return next;
}

// Whether dark is on show now, whichever way it came to be, and a way to
// hear of a change to it or to the choice (useSyncExternalStore).
export const darkShown = () => globalThis.document?.documentElement?.dataset.pdfPages === 'dark';
export function subscribeTheme(listener) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

// The paper's pages once had a choice of their own, kept under this key.
const OLD_PAGES_KEY = 'papol_pdf_pages';

// Wear the kept choice, and follow one made in another tab or a change of
// the device's own setting.
export function followTheme() {
  try { storage()?.removeItem(OLD_PAGES_KEY); } catch { /* nothing reads it */ }
  applyTheme();
  const onStorage = (event) => {
    if (event.key === THEME_KEY || event.key === null) applyTheme();
  };
  const onSystem = () => applyTheme();
  const system = systemDark();
  globalThis.addEventListener?.('storage', onStorage);
  system?.addEventListener?.('change', onSystem);
  return () => {
    globalThis.removeEventListener?.('storage', onStorage);
    system?.removeEventListener?.('change', onSystem);
  };
}
