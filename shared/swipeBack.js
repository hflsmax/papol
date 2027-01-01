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

/// Whether an element has further to scroll the way `deltaY` points.
export function scrollsDown(element, deltaY, overflowY) {
  if (!SCROLLS.has(overflowY)) return false;
  const room = element.scrollHeight - element.clientHeight;
  if (room < 1) return false;
  return deltaY < 0 ? element.scrollTop >= 1 : element.scrollTop <= room - 1;
}

/// What a wheel event would have scrolled, were it left to the browser: the
/// nearest thing it passes through with further to go each way, and by how
/// much. `styleOf` gives an element's computed style.
export function scrollsOf(event, path, styleOf) {
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1;
  const turned = event.shiftKey && !event.deltaX;
  const across = (turned ? event.deltaY : event.deltaX) * unit;
  const down = (turned ? 0 : event.deltaY) * unit;
  const found = [];
  let wantAcross = across !== 0;
  let wantDown = down !== 0;
  for (const element of path) {
    if (!wantAcross && !wantDown) break;
    if (!element || element.nodeType !== 1) continue;
    const style = styleOf(element);
    // The page itself scrolls though its overflow says only `visible`.
    const page = element === element.ownerDocument?.scrollingElement;
    const overflow = (value) => (page && value === 'visible' ? 'auto' : value);
    const left = wantAcross && scrollsAcross(element, across, overflow(style.overflowX)) ? across : 0;
    const top = wantDown && scrollsDown(element, down, overflow(style.overflowY)) ? down : 0;
    if (left) wantAcross = false;
    if (top) wantDown = false;
    if (left || top) found.push({ element, left, top });
  }
  return found;
}

// Momentum sends an event a frame; a hand that stops and starts again takes
// longer than this (shared/wheelZoom.js keeps the same).
export const SWIPE_RUN_GAP = 150;

// Safari decides at a gesture's first wheel event who scrolls for all of
// it. Prevented there, the gesture is the page's to its end: Safari goes on
// scrolling under the fingers for the events that are let through, but
// with nothing held to scroll once they lift, and the paper stops dead
// where a glide should begin. And a scroll down the paper often begins a
// hair more across than down, which is all a swipe is known by as it
// begins. So a run of the wheel whose first event is prevented here is
// scrolled here to its end, glide and all: every event of it is prevented,
// and what it would have scrolled is scrolled by hand.
export function keepSwipesFromHistory(target = window, {
  styleOf = (element) => getComputedStyle(element),
  gap = SWIPE_RUN_GAP,
} = {}) {
  let last = -Infinity;
  let ours = false;
  const onWheel = (event) => {
    const now = event.timeStamp ?? Date.now();
    const fresh = now - last > gap;
    last = now;
    if (fresh) ours = false;
    // A pinch or a zoom begun in the middle is its own listeners' to answer.
    if (event.ctrlKey || event.metaKey) ours = false;
    if (event.defaultPrevented || !event.cancelable) return;
    const path = event.composedPath();
    if (ours) {
      event.preventDefault();
      for (const { element, left, top } of scrollsOf(event, path, styleOf)) {
        element.scrollBy({ left, top, behavior: 'instant' });
      }
      return;
    }
    if (!swipesPastEdge(event, path, (element) => styleOf(element).overflowX)) return;
    event.preventDefault();
    ours = fresh;
  };
  // Capturing, so a listener further in that stops the event does not hide
  // it; not passive, or the default could not be prevented.
  target.addEventListener('wheel', onWheel, { capture: true, passive: false });
  return () => target.removeEventListener('wheel', onWheel, { capture: true });
}
