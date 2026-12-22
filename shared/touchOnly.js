// Whether this screen is worked with fingers alone: no pointer that can
// rest on a thing, as an iPad or a phone without a mouse. What only a
// mouse or a keyboard can do (a drop from another window, a click with a
// key held) is not offered there.
export function touchOnly(view = globalThis) {
  return Boolean(view.matchMedia?.('(hover: none)').matches);
}
