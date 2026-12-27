// A row of the nook or of the Lounge opens wherever it is pressed, as its
// title does: the press is passed to the title's link, so the place it leads to
// and the keys that open a tab are the link's own. What has a press of its
// own keeps it: a link, a button, the bar the paper is taken by, the tools
// at the row's end, and whatever opened over the row.
const OWN_PRESS = 'a, button, input, select, textarea, label, [role="dialog"], .desk-grip, .desk-tools, .hint-pop';

export function opensRow(event, marked = '') {
  if (event.defaultPrevented || event.button !== 0) return false;
  if (event.target.closest?.(OWN_PRESS)) return false;
  // Words being marked on the row are not a press on it.
  return !marked;
}

// Whether the press ended words being marked, by a drag or with Shift. A
// key on the row's title is not one, whatever is marked elsewhere.
export function marksWords(event, marked = window.getSelection()?.toString() ?? '') {
  return event.detail !== 0 && Boolean(marked);
}

export function openRow(event) {
  if (!opensRow(event, window.getSelection()?.toString() ?? '')) return;
  const title = event.currentTarget.querySelector('a.desk-title, a.room-thread-open');
  title?.dispatchEvent(new MouseEvent('click', {
    bubbles: true, cancelable: true, view: window,
    metaKey: event.metaKey, ctrlKey: event.ctrlKey, shiftKey: event.shiftKey, altKey: event.altKey,
  }));
}
