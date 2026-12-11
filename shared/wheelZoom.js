// Which wheel events are a zoom, and which only look like one.
//
// A trackpad pinch reaches Chrome and Firefox as a wheel with ctrlKey set,
// and a wheel turned with Ctrl or Cmd held asks for the same. But a flick of
// the trackpad keeps sending wheel events for a second or more after the
// fingers lift, and each one carries whatever keys are down as it is sent,
// not as the flick began. So a paper still gliding when Cmd+Tab or Ctrl+Tab
// is pressed would be zoomed by its own momentum, in the page being left and
// in the one arrived at alike.
//
// A zoom is therefore decided where a run of wheel events begins. Events
// less than GAP apart are one run: a run that began as a scroll stays a
// scroll whatever key comes down in the middle of it, and so does a run
// already under way as the page comes into view or takes the focus. A pinch
// presses no key, so a ctrl wheel with Control up is one at any moment, and
// a scroll may still turn straight into a pinch.

// Momentum sends an event a frame; a hand that stops and starts again takes
// longer than this.
export const WHEEL_RUN_GAP = 150;
// A page just switched to may take a few frames to hear its first event.
export const WHEEL_ARRIVAL = 400;

const modified = (event) => Boolean(event.ctrlKey || event.metaKey);

export function createWheelZoom({ gap = WHEEL_RUN_GAP, arrival = WHEEL_ARRIVAL } = {}) {
  let last = -Infinity;
  let scrolling = false;
  // Whether Control is down as far as the keys seen here say. A key pressed
  // while another page had the focus is not seen: `arrived` covers that.
  let control = false;
  let arrived = -Infinity;
  // A run met on arrival is a scroll to its end: the key that brought the
  // page forward was pressed elsewhere, and cannot be told from a pinch.
  let locked = false;
  let lastEvent = null;
  let lastAnswer = false;

  const decide = (event, now) => {
    const fresh = now - last > gap;
    last = now;
    if (!event.ctrlKey) control = false;
    const held = Boolean(event.metaKey) || (Boolean(event.ctrlKey) && control);
    if (fresh) {
      // The first event after arriving belongs to whatever was moving
      // before: nobody starts a pinch within a frame of switching pages.
      locked = modified(event) && now - arrived <= arrival;
      scrolling = !modified(event) || locked;
      arrived = -Infinity;
    } else if (!modified(event)) {
      scrolling = true;
    } else if (scrolling && !held && !locked) {
      // No key is down, so this is a pinch begun before the glide ended.
      scrolling = false;
    }
    return modified(event) && !scrolling;
  };

  return {
    // True when this wheel event should zoom. Asking twice of one event
    // answers the same, so nested listeners may each ask.
    zooms(event, now = event.timeStamp ?? Date.now()) {
      if (event !== lastEvent) {
        lastEvent = event;
        lastAnswer = decide(event, now);
      }
      return lastAnswer;
    },
    key(event) {
      if (event.key === 'Control') control = event.type === 'keydown';
    },
    arrive(now = Date.now()) {
      arrived = now;
      // A run in flight carries on into the page: it is not a zoom either.
      if (now - last <= gap) {
        scrolling = true;
        locked = true;
      }
    },
  };
}

let shared = null;

// One for the page, listening to its keys: every listener asks the same one,
// so a run is judged once however many elements hear it.
export function wheelZoom() {
  if (shared) return shared;
  shared = createWheelZoom();
  if (typeof window !== 'undefined' && window.addEventListener) {
    const now = () => performance.now();
    // Every wheel is heard, the plain ones too, and before any listener that
    // asks: a run is known for a scroll by the events nobody asks about.
    window.addEventListener('wheel', (event) => shared.zooms(event), { capture: true, passive: true });
    window.addEventListener('keydown', shared.key, true);
    window.addEventListener('keyup', shared.key, true);
    window.addEventListener('focus', () => shared.arrive(now()));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') shared.arrive(now());
    });
  }
  return shared;
}

// What the wheel would have scrolled, in pixels, for a listener that has to
// call preventDefault (or the browser zooms the whole page) and yet scroll.
export function wheelScroll(event, element) {
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1;
  return { left: event.deltaX * unit, top: event.deltaY * unit };
}
