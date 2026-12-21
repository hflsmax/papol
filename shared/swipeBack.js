// No going back through the browser's history by a swipe of the trackpad.
//
// Two fingers moved sideways scroll what can scroll sideways, and where
// nothing can the browser takes them for back or forward: a reader moving
// across a zoomed paper, or reaching a clip at its side, is thrown out of
// the paper as the scroll meets its edge. Anywhere in Papol a sideways swipe
// only ever scrolls.
//
// Chrome, Edge and Firefox keep to `overscroll-behavior-x: none` on the page
// (commonStyles.js). Safari swipes through it, and gives way only to a wheel event
// whose default is prevented as the gesture begins, so the sideways wheel
// that nothing under the pointer can take is prevented here.

const SCROLLS = new Set(['auto', 'scroll', 'overlay']);

/// Whether a wheel event is a sideways swipe: more across than down, and
/// not a pinch or a zoom, which their own listeners answer.
export function sidewaysWheel(event) {
  if (event.ctrlKey || event.metaKey) return false;
  const across = event.shiftKey && !event.deltaX ? event.deltaY : event.deltaX;
  const down = event.shiftKey && !event.deltaX ? 0 : event.deltaY;
  return across !== 0 && Math.abs(across) > Math.abs(down);
}

/// Whether an element has further to scroll the way `deltaX` points.
export function scrollsAcross(element, deltaX, overflowX) {
  if (!SCROLLS.has(overflowX)) return false;
  const room = element.scrollWidth - element.clientWidth;
  if (room < 1) return false;
  // A right-to-left scroller counts down from zero.
  const at = Math.abs(element.scrollLeft);
  const towardStart = (deltaX < 0) === (element.scrollLeft >= 0);
  return towardStart ? at >= 1 : at <= room - 1;
}

/// Whether a sideways wheel would scroll nothing it passes through, and so
/// be the browser's to take for a swipe through history.
export function swipesPastEdge(event, path, overflowOf) {
  if (!sidewaysWheel(event)) return false;
  const deltaX = event.deltaX || event.deltaY;
  for (const element of path) {
    if (!element || element.nodeType !== 1) continue;
    if (scrollsAcross(element, deltaX, overflowOf(element))) return false;
  }
  return true;
}

export function keepSwipesFromHistory(target = window) {
  const onWheel = (event) => {
    if (event.defaultPrevented || !event.cancelable) return;
    const overflowOf = (element) => getComputedStyle(element).overflowX;
    if (swipesPastEdge(event, event.composedPath(), overflowOf)) event.preventDefault();
  };
  // Capturing, so a listener further in that stops the event does not hide
  // it; not passive, or the default could not be prevented.
  target.addEventListener('wheel', onWheel, { capture: true, passive: false });
  return () => target.removeEventListener('wheel', onWheel, { capture: true });
}
