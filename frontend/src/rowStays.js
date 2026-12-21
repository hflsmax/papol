import { useLayoutEffect, useRef } from 'react';

// A row pressed in a list where one row is unfolded at a time stays where
// it was pressed. Unfolding it folds whichever row was unfolded before, and
// when that one was above it the list under it moves up by all it held:
// the row pressed would be carried off the top of the window. The scroller
// is moved by as much, so the row is still under the pointer. Chrome
// anchors a scroller by itself; Safari and the Mac shell do not.
//
//   const keepRow = useRowStays(opened);
//   <ul onClickCapture={keepRow}>
//
// `opened` says what is unfolded, and changes when that does.
const FRESH_MS = 1000;

function scrollerOf(element) {
  for (let each = element.parentElement; each; each = each.parentElement) {
    const { overflowY } = getComputedStyle(each);
    if ((overflowY === 'auto' || overflowY === 'scroll') && each.scrollHeight > each.clientHeight) return each;
  }
  return window;
}

// Where the row is drawn. A row whose words are shown again in what it
// unfolded is kept for readers of the page alone, and what stands in its
// place is the next thing in the list.
const drawn = (row) => (row.matches('.visually-hidden') ? row.nextElementSibling ?? row : row);

export function useRowStays(opened) {
  const pressed = useRef(null);
  useLayoutEffect(() => {
    const press = pressed.current;
    pressed.current = null;
    if (!press || performance.now() - press.at > FRESH_MS) return undefined;
    const settle = () => {
      if (!press.row.isConnected) return;
      const moved = drawn(press.row).getBoundingClientRect().top - press.top;
      if (Math.abs(moved) >= 1) scrollerOf(press.row).scrollBy({ top: moved, behavior: 'instant' });
    };
    settle();
    // And once the browser has laid the page out for itself, in case it
    // anchored the scroller too.
    const frame = requestAnimationFrame(settle);
    return () => cancelAnimationFrame(frame);
  }, [opened]);
  return (event) => {
    const row = event.target.closest?.('li');
    if (row) pressed.current = { row, top: drawn(row).getBoundingClientRect().top, at: performance.now() };
  };
}
