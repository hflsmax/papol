import { DESKTOP } from './desktopShell';
import { addPageStyles } from './pageStyles.js';

// window.confirm() is the browser's own dialog. Papol macOS's macOS webview
// implements no JavaScript dialogs at all: confirm() answers false without
// showing anything, so every "are you sure?" in the app silently cancelled
// the thing it was guarding. Inside the app this asks with a sheet of its
// own; in a browser it is still the browser's dialog.
//
// It resolves to true or false, so a caller awaits it:
//   if (!(await confirmAction('Delete this post?', { confirmLabel: 'Delete', destructive: true }))) return;
//
// The page's tokens are used where the page has them; the fallbacks are for
// a page that loads this without Papol's stylesheet.

const STYLE_ID = 'papol-confirm-style';

const STYLE = `
.papol-confirm-overlay {
  position: fixed; inset: 0; z-index: 10000;
  display: grid; place-items: start center; padding: 18vh 16px 0;
  background: rgba(var(--shade-rgb, 29, 33, 41), 0.28);
  animation: papol-confirm-fade 0.12s ease-out;
}
.papol-confirm {
  width: min(380px, 100%); padding: 20px 20px 16px;
  border-radius: var(--radius-lg, 10px);
  background: var(--card, #fff); color: var(--ink, #1d2129);
  box-shadow: 0 18px 50px rgba(var(--shade-rgb, 29, 33, 41), 0.28), 0 0 0 1px rgba(var(--shade-rgb, 29, 33, 41), 0.08);
  font-family: var(--font-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif);
  font-size: var(--fs-sm, 0.85rem); line-height: 1.45;
  cursor: default; user-select: none; -webkit-user-select: none;
}
.papol-confirm.wide { width: min(460px, 100%); }
.papol-confirm h2 { margin: 0 0 6px; font: 600 var(--fs-md, 0.95rem)/1.35 var(--font-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif); color: inherit; }
.papol-confirm p { margin: 0 0 18px; white-space: pre-line; }
.papol-confirm-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
/* The way out stands apart from the ways on. */
.papol-confirm .papol-confirm-button.aside { margin-right: auto; }
.papol-confirm .papol-confirm-button,
.papol-confirm .papol-confirm-button:hover:not(:disabled) {
  min-width: 84px; padding: 5px 14px;
  border: 1px solid var(--line-strong, #b4becb); border-radius: var(--chrome-radius, 6px);
  background: var(--card, #fff); color: var(--ink, #1d2129);
  font: inherit; line-height: 1.4; box-shadow: none; cursor: default; transition: none;
}
.papol-confirm .papol-confirm-button.ok,
.papol-confirm .papol-confirm-button.ok:hover:not(:disabled) {
  border-color: var(--accent, #2b4a6f); background: var(--accent, #2b4a6f); color: var(--ink-inverse, #fff);
}
.papol-confirm .papol-confirm-button.ok.destructive,
.papol-confirm .papol-confirm-button.ok.destructive:hover:not(:disabled) {
  border-color: var(--red, #8c2f22); background: var(--red, #8c2f22);
}
.papol-confirm .papol-confirm-button:focus-visible { outline: 2px solid var(--accent, #2b4a6f); outline-offset: 2px; }
@keyframes papol-confirm-fade { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .papol-confirm-overlay { animation: none; } }
`;

let nextId = 0;

// Whether a sheet is up. While one is, the keyboard is its own: a listener
// that was on the window before it (a popover's Escape, the viewer's keys)
// hears a key first, and asks this before taking it for itself.
export const sheetIsUp = () => Boolean(document.querySelector('.papol-confirm-overlay'));

// The sheet: what it says, and a button for each answer, the last of them
// the one Return gives unless it cannot be undone. Resolves to the answer
// of the button pressed, or to `dismissed` when the sheet is put away
// (Escape, or a press outside it).
function sheetOf({ title, message, buttons, dismissed, wide = false }) {
  addPageStyles(STYLE_ID, STYLE);

  return new Promise((resolve) => {
    const returnFocus = document.activeElement;
    const overlay = document.createElement('div');
    overlay.className = 'papol-confirm-overlay';
    const sheet = document.createElement('div');
    sheet.className = `papol-confirm${wide ? ' wide' : ''}`;
    sheet.setAttribute('role', 'alertdialog');
    sheet.setAttribute('aria-modal', 'true');
    nextId += 1;
    if (title) {
      const heading = document.createElement('h2');
      heading.id = `papol-confirm-title-${nextId}`;
      heading.textContent = title;
      sheet.setAttribute('aria-labelledby', heading.id);
      sheet.append(heading);
    }
    const text = document.createElement('p');
    text.id = `papol-confirm-message-${nextId}`;
    text.textContent = message;
    sheet.setAttribute('aria-describedby', text.id);

    const actions = document.createElement('div');
    actions.className = 'papol-confirm-actions';
    const made = buttons.map(({ label, answer, primary = false, destructive = false, aside = false }) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `papol-confirm-button${primary ? ' ok' : ''}${destructive ? ' destructive' : ''}${aside ? ' aside' : ''}`;
      button.textContent = label;
      button.addEventListener('click', () => finish(answer));
      return button;
    });
    actions.append(...made);
    sheet.append(text, actions);
    overlay.append(sheet);

    function finish(answer) {
      window.removeEventListener('keydown', onKey, true);
      overlay.remove();
      if (returnFocus instanceof HTMLElement && returnFocus.isConnected) returnFocus.focus({ preventScroll: true });
      resolve(answer);
    }
    // While the sheet is up it owns the keyboard: Escape puts it away, Tab
    // moves between its buttons, and nothing reaches the page underneath.
    function onKey(event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        finish(dismissed);
      } else if (event.key === 'Tab') {
        event.preventDefault();
        const at = made.indexOf(document.activeElement);
        made[(at + (event.shiftKey ? made.length - 1 : 1)) % made.length].focus();
      } else if (event.key !== 'Enter' && event.key !== ' ') {
        return;
      }
      event.stopImmediatePropagation();
    }
    overlay.addEventListener('mousedown', (event) => { if (event.target === overlay) finish(dismissed); });
    window.addEventListener('keydown', onKey, true);
    document.body.append(overlay);
    // A destructive action is never the default: Return confirms only what
    // cannot hurt, as in a native alert.
    const primary = buttons.findIndex((button) => button.primary && !button.destructive);
    made[primary === -1 ? 0 : primary].focus();
  });
}

export function confirmAction(message, { confirmLabel = 'OK', cancelLabel = 'Cancel', destructive = false } = {}) {
  if (!DESKTOP) return Promise.resolve(window.confirm(message));
  return sheetOf({
    message,
    dismissed: false,
    buttons: [{ label: cancelLabel, answer: false }, { label: confirmLabel, answer: true, primary: true, destructive }],
  });
}

// A question with more than one way to go on: a browser's own dialog has
// only OK and Cancel, so this is the sheet everywhere. `choices` are
// { label, answer, primary? }, in the order they are to stand; it resolves
// to the answer chosen, or to null when the user backs out: with Escape or
// a press outside the sheet, and with a button of its own when
// `cancelLabel` names one.
//   const which = await chooseAction('Which copy?', [{ label: 'This one', answer: 'a' }, { label: 'That one', answer: 'b', primary: true }]);
export function chooseAction(message, choices, { title = '', cancelLabel = '' } = {}) {
  return sheetOf({
    title,
    message,
    dismissed: null,
    wide: true,
    buttons: [...(cancelLabel ? [{ label: cancelLabel, answer: null, aside: true }] : []), ...choices],
  });
}
