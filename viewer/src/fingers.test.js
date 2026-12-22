import assert from 'node:assert/strict';
import test from 'node:test';
import { PINCH_SLOP, createFingerScroll, fingersOf, flickSpeed, span, watchTwoFingers } from './fingers.js';

const touch = (clientX, clientY) => ({ clientX, clientY });
function glass() {
  const heard = {};
  return {
    addEventListener: (type, run) => { heard[type] = run; },
    removeEventListener: (type) => { delete heard[type]; },
    send: (type, touches, more = {}) => {
      const event = { touches, cancelable: true, prevented: false, preventDefault() { this.prevented = true; }, ...more };
      heard[type]?.(event);
      return event;
    },
    heard,
  };
}

test('span is the middle of two touches and how far apart they are', () => {
  assert.deepEqual(span(touch(0, 0), touch(30, 40)), { x: 15, y: 20, d: 50 });
});

test('two fingers carried together move the paper and zoom nothing', () => {
  const el = glass();
  const seen = [];
  let began = 0;
  let ended = 0;
  watchTwoFingers(el, { onStart: () => { began += 1; }, onChange: (...a) => seen.push(a), onEnd: () => { ended += 1; } });
  el.send('touchstart', [touch(100, 100)]);
  assert.equal(began, 0);
  el.send('touchstart', [touch(100, 100), touch(200, 100)]);
  assert.equal(began, 1);
  const moved = el.send('touchmove', [touch(100, 130), touch(201, 130)]);
  assert.equal(moved.prevented, true);
  assert.deepEqual(seen.at(-1), [1, { x: 150.5, y: 130 }, 0.5, 30]);
  el.send('touchend', [touch(100, 130)]);
  assert.equal(ended, 1);
});

test('a pinch begins past the slop and is measured from there', () => {
  const el = glass();
  const factors = [];
  watchTwoFingers(el, { onChange: (factor) => factors.push(factor) });
  el.send('touchstart', [touch(100, 100), touch(200, 100)]);
  const past = 100 * (1 + PINCH_SLOP) + 2;
  el.send('touchmove', [touch(100, 100), touch(100 + past, 100)]);
  el.send('touchmove', [touch(100, 100), touch(100 + past * 2, 100)]);
  assert.equal(factors[0], 1);
  assert.equal(factors[1], 2);
});

test('fingers the browser already scrolls with zoom but are not carried twice', () => {
  const el = glass();
  const seen = [];
  watchTwoFingers(el, { onChange: (...a) => seen.push(a) });
  el.send('touchstart', [touch(100, 100), touch(200, 100)]);
  const moved = el.send('touchmove', [touch(100, 150), touch(200, 150)], { cancelable: false });
  assert.equal(moved.prevented, false);
  assert.deepEqual(seen.at(-1).slice(2), [0, 0]);
});

test('a pinch begun on something with its own is left to it, and a finger down is known', () => {
  const el = glass();
  let began = 0;
  const fingers = watchTwoFingers(el, { onStart: () => { began += 1; }, onChange: () => assert.fail('not the pages\' pinch'), apart: (target) => target === 'clip' });
  assert.equal(fingers.held(), false);
  el.send('touchstart', [touch(0, 0), touch(50, 0)], { target: 'clip' });
  el.send('touchmove', [touch(0, 0), touch(90, 0)], { target: 'clip' });
  assert.equal(began, 0);
  assert.equal(fingers.held(), true);
  el.send('touchend', []);
  assert.equal(fingers.held(), false);
  fingers.stop();
  assert.deepEqual(Object.keys(el.heard), []);
});

test('a flick leaves at the speed of its last moments; a rested finger at none', () => {
  assert.deepEqual(flickSpeed([{ x: 0, y: 0, t: 0 }, { x: 0, y: -50, t: 50 }], 50), { x: 0, y: -1 });
  assert.deepEqual(flickSpeed([{ x: 0, y: 0, t: 0 }, { x: 0, y: -50, t: 50 }], 400), { x: 0, y: 0 });
});

test('a finger scrolls the pages against its own way and they glide to a stop', () => {
  const scrolled = [];
  let clock = 0;
  const frames = [];
  const scroll = createFingerScroll(() => ({ scrollBy: ({ left, top }) => scrolled.push([left, top]) }), {
    now: () => clock,
    requestFrame: (run) => { frames.push(run); return frames.length; },
    cancelFrame: () => { frames.length = 0; },
  });
  scroll.down({ pointerId: 1, clientX: 100, clientY: 500 });
  assert.equal(scroll.following(), true);
  clock = 16;
  scroll.move({ pointerId: 2, clientX: 0, clientY: 0 });
  scroll.move({ pointerId: 1, clientX: 100, clientY: 460 });
  assert.deepEqual(scrolled, [[-0, 40]]);
  clock = 32;
  scroll.move({ pointerId: 1, clientX: 100, clientY: 420 });
  scroll.up({ pointerId: 1 });
  assert.equal(scroll.following(), false);
  let turns = 0;
  while (frames.length && turns < 5000) { clock += 16; frames.shift()(); turns += 1; }
  assert.ok(turns > 5 && turns < 5000, `the glide ends (${turns} frames)`);
  assert.ok(scrolled.slice(2).every(([, top]) => top > 0), 'and goes the way the finger sent the pages');
});

test('a pencil and the hand that holds it are not two fingers', () => {
  const el = glass();
  let began = 0;
  const fingers = watchTwoFingers(el, { onStart: () => { began += 1; }, onChange: () => assert.fail('a pencil is no pinch') });
  const pencil = { ...touch(300, 300), touchType: 'stylus' };
  assert.deepEqual(fingersOf([touch(1, 1), pencil]).length, 1);
  el.send('touchstart', [touch(100, 600), pencil]);
  el.send('touchmove', [touch(100, 600), { ...pencil, clientX: 400 }]);
  assert.equal(began, 0);
  el.send('touchend', [pencil]);
  assert.equal(fingers.held(), false);
});

test('a finger scroll is that finger\'s alone', () => {
  const scroll = createFingerScroll(() => ({ scrollBy() {} }), { now: () => 0, requestFrame: () => 1, cancelFrame() {} });
  scroll.down({ pointerId: 7, clientX: 0, clientY: 0 });
  assert.equal(scroll.following(7), true);
  assert.equal(scroll.following(8), false);
});
