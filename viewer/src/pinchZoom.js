export const PINCH_SETTLE_MS = 220;
// Pinch after pinch, each begun soon after the last was kept, is one hand
// still at work: keeping a zoom rebuilds the viewer at its scale and starts
// the pages drawing, and the next pinch's first frames waited on that. A
// pinch begun within PINCH_RESUME_MS of a zoom being kept waits this much
// longer before it is kept itself.
export const PINCH_PATIENT_SETTLE_MS = 450;
export const PINCH_RESUME_MS = 600;

// Sent on the pages' scroller each time a zoom has resized its pages, a
// gesture's every frame included. A gesture keeps its zoom from React
// until it pauses and stretches the pages with a transform meanwhile, so
// nothing else tells what is placed beside a spot on a page (the citation
// card) that the spot has moved.
export const PAGES_ZOOMED = 'papol-pages-zoomed';

/**
 * Coalesces high-frequency pinch input into one visual update per frame and
 * owns the gesture lifetime. Native WebKit gestures do not settle until the
 * matching gestureend, even when gesturechange delivery pauses temporarily.
 */
export function createPinchScheduler({
  onFrame,
  onCommit,
  onActivity = () => {},
  settleMs = PINCH_SETTLE_MS,
  patientSettleMs = Math.max(settleMs, PINCH_PATIENT_SETTLE_MS),
  resumeMs = PINCH_RESUME_MS,
  now = () => performance.now(),
  requestFrame = requestAnimationFrame,
  cancelFrame = cancelAnimationFrame,
  setTimer = setTimeout,
  clearTimer = clearTimeout,
}) {
  let factor = 1;
  let at = null;
  let frame = null;
  let timer = null;
  let nativeGesture = false;
  let keptAt = -Infinity;
  let patient = false;

  const clearCommit = () => {
    if (timer != null) clearTimer(timer);
    timer = null;
  };

  const commit = () => {
    timer = null;
    if (nativeGesture) return;
    if (frame != null) {
      timer = setTimer(commit, 0);
      return;
    }
    keptAt = now();
    patient = false;
    onCommit();
  };

  const armCommit = (delay = patient ? patientSettleMs : settleMs) => {
    clearCommit();
    if (!nativeGesture) timer = setTimer(commit, delay);
  };

  const update = (nextFactor, nextAt) => {
    if (!Number.isFinite(nextFactor) || nextFactor <= 0) return;
    // The first movement since a zoom was kept, and soon after it.
    if (timer == null && frame == null && now() - keptAt < resumeMs) patient = true;
    factor *= nextFactor;
    at = nextAt;
    onActivity();
    armCommit();
    if (frame != null) return;
    frame = requestFrame(() => {
      frame = null;
      const combinedFactor = factor;
      const latestAt = at;
      factor = 1;
      at = null;
      onFrame(combinedFactor, latestAt);
    });
  };

  return {
    update,
    startNative() {
      if (timer == null && frame == null && now() - keptAt < resumeMs) patient = true;
      nativeGesture = true;
      clearCommit();
      onActivity();
    },
    endNative() {
      if (!nativeGesture) return;
      nativeGesture = false;
      // At once, unless this is one of a quick series (PINCH_RESUME_MS).
      armCommit(patient ? patientSettleMs : 0);
    },
    cancel() {
      clearCommit();
      if (frame != null) cancelFrame(frame);
      frame = null;
      factor = 1;
      at = null;
      nativeGesture = false;
    },
  };
}

/** Cache stable page/inner pairs so a pinch frame does no selector work. */
export function createZoomPageCache() {
  let root = null;
  let pages = [];

  return {
    get(nextRoot) {
      if (root !== nextRoot) {
        root = nextRoot;
        pages = nextRoot
          ? [...nextRoot.querySelectorAll('.pdf-page')].map((page) => ({
            page,
            inner: page.querySelector(':scope > .page-inner'),
          }))
          : [];
      }
      return pages;
    },
    invalidate() {
      root = null;
      pages = [];
    },
  };
}

// Where a zoom may leave the pages across, given where it would put them
// (`left`, a scrollLeft). Wider than the window, the pages scroll as far as
// the room kept either side of them, the margin's included; fitting, they
// stand in the middle. Between the two the room is let out by degrees (half
// of what the widest page overhangs, up to all of it) so a zoom out brings
// the pages to the middle as they come to fit.
//
// `slack` is let beyond that: pages that began a gesture further out than
// this allows (scrolled there by hand) are not thrown back by its first
// frame. It is given up as they come to fit (easeSlack).
export function easeAcross(left, scrollWidth, clientWidth, widest, slack = 0) {
  const over = widest - clientWidth;
  if (!(over > 0)) return left;
  const middle = (scrollWidth - clientWidth) / 2;
  const room = Math.max(0, (scrollWidth - widest) / 2);
  const reach = over / 2 + Math.min(room, over / 2) + Math.max(0, slack);
  return Math.min(middle + reach, Math.max(middle - reach, left));
}

// How far `left` lies beyond what easeAcross allows: the slack a gesture
// begins with.
export function easeSlack(left, scrollWidth, clientWidth, widest) {
  return Math.abs(left - easeAcross(left, scrollWidth, clientWidth, widest));
}
