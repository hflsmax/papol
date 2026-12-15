// Coming back to a window says so more than once: the window is focused
// and its page becomes visible, one right after the other, and a page that
// reads itself again on each would ask the service twice for the same
// thing. `oncePerReturn` gives a refresh that runs for the first of them
// and lets the rest of that moment go.
export const RETURN_MS = 2000;

export function oncePerReturn(refresh, { within = RETURN_MS, now = () => Date.now() } = {}) {
  let last = -Infinity;
  return (...given) => {
    const at = now();
    if (at - last < within) return undefined;
    last = at;
    return refresh(...given);
  };
}
