import test from 'node:test';
import assert from 'node:assert/strict';
import { scrollsAcross, sidewaysWheel, swipesPastEdge } from '../../shared/swipeBack.js';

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
