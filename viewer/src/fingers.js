// A paper under fingers: an iPad, or any screen that is touched.
//
// One finger scrolls the pages, and the browser does that itself. Two
// zoom them and carry them along, which no browser does for us: Safari
// tells of a pinch in gesture events of its own, without saying where the
// fingers are, and the others zoom the whole window, bar and all. So the
// two fingers are read here, from the touches themselves, the same way
// everywhere.
//
// With a tool in hand the page is a surface to draw on and the browser
// scrolls nothing under it (.ink-surface, styles.js). Two fingers still
// move the paper there, and what the first of them had begun to draw is
// given up (TWO_FINGERS). Once a pencil has drawn, it is the pencil that
// draws: a finger on the surface then scrolls the pages (createFingerScroll).

// Sent on the window as a second finger lands on the pages.
export const TWO_FINGERS = 'papol-two-fingers';

// How far two fingers come together or apart before it is a pinch and not
// two fingers carrying the paper, whose distance is never quite still.
export const PINCH_SLOP = 0.04;

// The middle of two touches and how far apart they are.
export function span(a, b) {
  return {
    x: (a.clientX + b.clientX) / 2,
    y: (a.clientY + b.clientY) / 2,
    d: Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY),
  };
}

// The fingers among the touches. Safari lists a pencil among them too
// (touchType 'stylus'), and a pencil with the hand that holds it resting
// on the glass is not two fingers.
export const fingersOf = (touches) => [...touches].filter((touch) => touch.touchType !== 'stylus');

/**
 * Two fingers on `el`. `onChange(factor, at, dx, dy)` is given, for each
 * move, how much further apart they are than at the last (1 until it is a
 * pinch), their middle, and how far the middle went, which is zero when
 * the browser is already scrolling with them. `apart(target)` says a pinch
 * begun there is not the pages'. Answers `held()`, whether
 * any finger is down, and `stop()`.
 */
export function watchTwoFingers(el, { onStart = () => {}, onChange, onEnd = () => {}, apart = () => false }) {
  let down = 0;
  let last = null;
  let from = 0;
  let pinching = false;

  const start = (event) => {
    const touches = fingersOf(event.touches);
    down = touches.length;
    if (down < 2) return;
    // A third finger changes nothing: the first two are the gesture.
    if (last) return;
    // Something on the pages with a pinch of its own (a clip, resized by
    // one) keeps it.
    if (apart(event.target)) return;
    last = span(touches[0], touches[1]);
    from = last.d;
    pinching = false;
    onStart();
  };
  const move = (event) => {
    const touches = fingersOf(event.touches);
    if (!last || touches.length < 2) return;
    // Ours to move only when the browser has not begun a scroll of its own
    // with these fingers; then its scroll is the carrying.
    const ours = event.cancelable;
    if (ours) event.preventDefault();
    const now = span(touches[0], touches[1]);
    let factor = 1;
    if (!pinching && from > 0 && Math.abs(now.d / from - 1) > PINCH_SLOP) {
      // A pinch from here on, measured from here: the slop is not made up
      // in one jump.
      pinching = true;
    } else if (pinching && last.d > 0 && now.d > 0) {
      factor = now.d / last.d;
    }
    onChange(factor, { x: now.x, y: now.y }, ours ? now.x - last.x : 0, ours ? now.y - last.y : 0);
    last = now;
  };
  const end = (event) => {
    down = fingersOf(event.touches).length;
    if (!last || down >= 2) return;
    last = null;
    onEnd();
  };

  el.addEventListener('touchstart', start, { passive: true });
  el.addEventListener('touchmove', move, { passive: false });
  el.addEventListener('touchend', end, { passive: true });
  el.addEventListener('touchcancel', end, { passive: true });
  return {
    held: () => down > 0,
    stop() {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
    },
  };
}

// Whether a pencil has drawn in this window. Until one has, a finger is
// the only thing there is to draw with.
let pencil = false;
export const pencilInHand = () => pencil;
export function sawPointer(pointerType) {
  if (pointerType === 'pen') pencil = true;
}

// How a flick goes on once the finger has left: the speed it left at,
// falling by this much each millisecond, until it is too slow to see.
export const GLIDE_DECAY = 0.996;
export const GLIDE_STOP = 0.02;

// The speed a finger left at, in pixels a millisecond, from where it was
// lately: `samples` are `{ x, y, t }`, oldest first. A finger that rested
// before lifting leaves at none.
export function flickSpeed(samples, now, within = 100) {
  const recent = samples.filter((s) => now - s.t <= within);
  if (recent.length < 2) return { x: 0, y: 0 };
  const first = recent[0];
  const lastOne = recent[recent.length - 1];
  const ms = lastOne.t - first.t;
  if (!(ms > 0)) return { x: 0, y: 0 };
  return { x: (lastOne.x - first.x) / ms, y: (lastOne.y - first.y) / ms };
}

/**
 * A finger scrolling `scroller()` where the browser will not: follow it
 * with `down`, `move` and `up`, each given the pointer's event. The pages
 * go with the finger and glide on from a flick.
 */
export function createFingerScroll(scroller, {
  now = () => performance.now(),
  requestFrame = (run) => requestAnimationFrame(run),
  cancelFrame = (id) => cancelAnimationFrame(id),
} = {}) {
  let id = null;
  let at = null;
  let samples = [];
  let frame = null;

  const still = () => {
    if (frame != null) cancelFrame(frame);
    frame = null;
  };
  const by = (dx, dy) => scroller()?.scrollBy({ left: -dx, top: -dy, behavior: 'instant' });

  return {
    down(event) {
      still();
      id = event.pointerId;
      at = { x: event.clientX, y: event.clientY };
      samples = [{ ...at, t: now() }];
    },
    move(event) {
      if (event.pointerId !== id || !at) return;
      by(event.clientX - at.x, event.clientY - at.y);
      at = { x: event.clientX, y: event.clientY };
      samples.push({ ...at, t: now() });
      if (samples.length > 8) samples.shift();
    },
    up(event, { glide = true } = {}) {
      if (event && event.pointerId !== id) return;
      id = null;
      at = null;
      let speed = glide ? flickSpeed(samples, now()) : { x: 0, y: 0 };
      samples = [];
      let then = now();
      const step = () => {
        frame = null;
        const t = now();
        const ms = Math.min(64, t - then);
        then = t;
        by(speed.x * ms, speed.y * ms);
        const decay = GLIDE_DECAY ** ms;
        speed = { x: speed.x * decay, y: speed.y * decay };
        if (Math.hypot(speed.x, speed.y) > GLIDE_STOP) frame = requestFrame(step);
      };
      if (Math.hypot(speed.x, speed.y) > GLIDE_STOP) frame = requestFrame(step);
    },
    still,
    // Whether a finger is being followed: that pointer, when one is named.
    following: (pointerId) => id != null && (pointerId === undefined || pointerId === id),
  };
}
