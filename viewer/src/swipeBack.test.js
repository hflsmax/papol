import test from 'node:test';
import assert from 'node:assert/strict';
import { keepSwipesFromHistory, scrollsAcross, scrollsDown, scrollsOf, sidewaysWheel, swipesPastEdge } from '../../shared/swipeBack.js';

const el = (scrollLeft, scrollWidth, clientWidth, overflow = 'auto') => (
  { nodeType: 1, scrollLeft, scrollWidth, clientWidth, overflow }
);
const overflowOf = (element) => element.overflow;

test('a wheel more across than down is a sideways swipe', () => {
  assert.equal(sidewaysWheel({ deltaX: -30, deltaY: 4 }), true);
  assert.equal(sidewaysWheel({ deltaX: 30, deltaY: 0 }), true);
  assert.equal(sidewaysWheel({ deltaX: -4, deltaY: 30 }), false);
  assert.equal(sidewaysWheel({ deltaX: 0, deltaY: 0 }), false);
});

test('a pinch or a zoom is not a swipe', () => {
  assert.equal(sidewaysWheel({ deltaX: -30, deltaY: 0, ctrlKey: true }), false);
  assert.equal(sidewaysWheel({ deltaX: -30, deltaY: 0, metaKey: true }), false);
});

test('a wheel turned with Shift held goes across', () => {
  assert.equal(sidewaysWheel({ deltaX: 0, deltaY: -30, shiftKey: true }), true);
});

test('an element scrolls across only while it has further to go that way', () => {
  assert.equal(scrollsAcross(el(0, 2000, 1000), -30, 'auto'), false);
  assert.equal(scrollsAcross(el(0, 2000, 1000), 30, 'auto'), true);
  assert.equal(scrollsAcross(el(500, 2000, 1000), -30, 'auto'), true);
  assert.equal(scrollsAcross(el(1000, 2000, 1000), 30, 'auto'), false);
  assert.equal(scrollsAcross(el(1000, 2000, 1000), -30, 'scroll'), true);
});

test('what is clipped or fits does not scroll across', () => {
  assert.equal(scrollsAcross(el(500, 2000, 1000), -30, 'hidden'), false);
  assert.equal(scrollsAcross(el(500, 2000, 1000), -30, 'visible'), false);
  assert.equal(scrollsAcross(el(0, 1000, 1000), 30, 'auto'), false);
});

test('a right-to-left scroller counts from its right edge', () => {
  assert.equal(scrollsAcross(el(0, 2000, 1000), 30, 'auto'), true);
  assert.equal(scrollsAcross(el(-500, 2000, 1000), 30, 'auto'), true);
  assert.equal(scrollsAcross(el(-500, 2000, 1000), -30, 'auto'), true);
  assert.equal(scrollsAcross(el(-1000, 2000, 1000), -30, 'auto'), false);
});

test('a swipe is past the edge when nothing on its way can take it', () => {
  const fitted = el(0, 1000, 1000);
  const atLeft = el(0, 2000, 1000);
  const midway = el(500, 2000, 1000);
  const back = { deltaX: -30, deltaY: 0 };
  assert.equal(swipesPastEdge(back, [fitted, { nodeType: 9 }, {}], overflowOf), true);
  assert.equal(swipesPastEdge(back, [fitted, atLeft], overflowOf), true);
  assert.equal(swipesPastEdge(back, [fitted, midway], overflowOf), false);
  assert.equal(swipesPastEdge({ deltaX: 30, deltaY: 0 }, [fitted, atLeft], overflowOf), false);
});

test('scrolling down the paper is left alone', () => {
  assert.equal(swipesPastEdge({ deltaX: -2, deltaY: 30 }, [el(0, 1000, 1000)], overflowOf), false);
});

const tall = (scrollTop, scrollHeight = 5000, clientHeight = 800) => ({
  nodeType: 1, scrollTop, scrollHeight, clientHeight, scrollLeft: 0, scrollWidth: 1000, clientWidth: 1000,
  overflowX: 'hidden', overflowY: 'auto', scrolled: [],
  scrollBy({ left, top }) { this.scrolled.push([left, top]); this.scrollTop += top; },
});
const styleOf = (element) => element;

test('an element scrolls down while it has further to go that way', () => {
  assert.equal(scrollsDown(tall(0), 30, 'auto'), true);
  assert.equal(scrollsDown(tall(0), -30, 'auto'), false);
  assert.equal(scrollsDown(tall(4200), 30, 'auto'), false);
  assert.equal(scrollsDown(tall(4200), -30, 'auto'), true);
  assert.equal(scrollsDown(tall(0), 30, 'hidden'), false);
  assert.equal(scrollsDown(tall(0, 800, 800), 30, 'auto'), false);
});

test('a wheel scrolls the nearest thing with further to go each way', () => {
  const inner = tall(4200);
  const outer = tall(100);
  assert.deepEqual(scrollsOf({ deltaX: 0, deltaY: 30 }, [inner, outer], styleOf), [{ element: outer, left: 0, top: 30 }]);
  assert.deepEqual(scrollsOf({ deltaX: 0, deltaY: -30 }, [inner, outer], styleOf), [{ element: inner, left: 0, top: -30 }]);
  assert.deepEqual(scrollsOf({ deltaX: -5, deltaY: 0 }, [inner, outer], styleOf), []);
  assert.deepEqual(scrollsOf({ deltaX: 0, deltaY: 3, deltaMode: 1 }, [outer], styleOf), [{ element: outer, left: 0, top: 48 }]);
  // The page scrolls with no overflow of its own named.
  const page = { ...tall(100), overflowX: 'visible', overflowY: 'visible' };
  page.ownerDocument = { scrollingElement: page };
  assert.deepEqual(scrollsOf({ deltaX: 0, deltaY: 30 }, [inner, page], styleOf), [{ element: page, left: 0, top: 30 }]);
  const box = { ...tall(100), overflowX: 'visible', overflowY: 'visible', ownerDocument: { scrollingElement: page } };
  assert.deepEqual(scrollsOf({ deltaX: 0, deltaY: 30 }, [box], styleOf), []);
});

// A window that keeps the listener, and wheel events as a browser sends them.
const guarded = () => {
  let listener = null;
  keepSwipesFromHistory({ addEventListener: (_, fn) => { listener = fn; }, removeEventListener() {} }, { styleOf });
  const pages = tall(0);
  const wheel = (timeStamp, deltaX, deltaY, more = {}) => {
    const event = {
      timeStamp, deltaX, deltaY, cancelable: true, defaultPrevented: false,
      composedPath: () => [pages],
      preventDefault() { if (this.cancelable) this.defaultPrevented = true; },
      ...more,
    };
    listener(event);
    return event.defaultPrevented;
  };
  return { pages, wheel };
};

test('a scroll down that begins a hair across is scrolled by hand to the end of its glide', () => {
  const { pages, wheel } = guarded();
  assert.equal(wheel(0, -1, 0), true);
  assert.equal(wheel(16, 0, 12), true);
  assert.equal(wheel(32, 1, 40), true);
  // The fingers lift; the glide comes an event a frame.
  assert.equal(wheel(48, 0, 30), true);
  assert.equal(wheel(64, 0, 20), true);
  assert.deepEqual(pages.scrolled, [[0, 12], [0, 40], [0, 30], [0, 20]]);
});

test('a scroll that begins down is left to the browser, wobble and all', () => {
  const { pages, wheel } = guarded();
  assert.equal(wheel(0, 0, 3), false);
  assert.equal(wheel(16, 1, 30), false);
  assert.equal(wheel(32, 0, 30), false);
  assert.deepEqual(pages.scrolled, []);
});

test('a swipe across the fitted paper scrolls nothing', () => {
  const { pages, wheel } = guarded();
  for (let i = 0; i < 6; i += 1) assert.equal(wheel(i * 16, -40, 0), true);
  assert.deepEqual(pages.scrolled, []);
});

test('a run taken in hand is let go by a pause, and by a pinch', () => {
  const { pages, wheel } = guarded();
  assert.equal(wheel(0, -1, 0), true);
  assert.equal(wheel(16, 0, 12), true);
  assert.equal(wheel(400, 0, 12), false);
  assert.equal(wheel(1000, -1, 0), true);
  assert.equal(wheel(1016, 0, -30, { ctrlKey: true }), false);
  assert.equal(wheel(1032, 0, 12), false);
  assert.deepEqual(pages.scrolled, [[0, 12]]);
});

test('events the browser will not let be prevented are left to it', () => {
  const { pages, wheel } = guarded();
  assert.equal(wheel(0, -1, 0), true);
  assert.equal(wheel(16, 0, 12, { cancelable: false }), false);
  assert.deepEqual(pages.scrolled, []);
});
