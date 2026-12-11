import assert from 'node:assert/strict';
import test from 'node:test';
import { createPinchScheduler, createZoomPageCache, easeAcross, easeSlack } from './pinchZoom.js';

function harness(settleMs = 220) {
  let now = 0;
  let id = 0;
  const frames = new Map();
  const timers = new Map();
  const visual = [];
  let commits = 0;
  const scheduler = createPinchScheduler({
    settleMs,
    now: () => now,
    onFrame: (factor, at) => visual.push({ factor, at }),
    onCommit: () => { commits += 1; },
    requestFrame: (callback) => { const key = ++id; frames.set(key, callback); return key; },
    cancelFrame: (key) => frames.delete(key),
    setTimer: (callback, delay) => {
      const key = ++id;
      timers.set(key, { callback, at: now + delay });
      return key;
    },
    clearTimer: (key) => timers.delete(key),
  });
  const flushFrames = () => {
    const queued = [...frames.values()];
    frames.clear();
    queued.forEach((callback) => callback(now));
  };
  const advance = (ms) => {
    now += ms;
    for (;;) {
      const due = [...timers.entries()].filter(([, timer]) => timer.at <= now);
      if (!due.length) break;
      due.forEach(([key, timer]) => { timers.delete(key); timer.callback(); });
    }
  };
  return { scheduler, visual, flushFrames, advance, commits: () => commits };
}

test('coalesces a burst into one visual update without losing zoom distance', () => {
  const h = harness();
  for (let i = 0; i < 100; i += 1) h.scheduler.update(1.001, { x: i, y: 20 });
  assert.equal(h.visual.length, 0);
  h.flushFrames();
  assert.equal(h.visual.length, 1);
  assert.ok(Math.abs(h.visual[0].factor - (1.001 ** 100)) < 1e-12);
  assert.deepEqual(h.visual[0].at, { x: 99, y: 20 });
});

test('does not commit a native pinch while two fingers remain down', () => {
  const h = harness(120);
  h.scheduler.startNative();
  h.scheduler.update(1.1, { x: 10, y: 20 });
  h.flushFrames();
  h.advance(2_000);
  assert.equal(h.commits(), 0);
  h.scheduler.update(1.05, { x: 10, y: 20 });
  h.flushFrames();
  assert.equal(h.visual.length, 2);
  h.scheduler.endNative();
  h.advance(0);
  assert.equal(h.commits(), 1);
});

test('wheel pinch tolerates short delivery gaps and commits once after quiet', () => {
  const h = harness(220);
  for (let i = 0; i < 20; i += 1) {
    h.scheduler.update(1.01, { x: 50, y: 60 });
    h.flushFrames();
    h.advance(180);
  }
  assert.equal(h.commits(), 0);
  h.advance(40);
  assert.equal(h.commits(), 1);
});

test('cancel drops queued work and a pending commit', () => {
  const h = harness();
  h.scheduler.update(1.2, { x: 1, y: 2 });
  h.scheduler.cancel();
  h.flushFrames();
  h.advance(1_000);
  assert.deepEqual(h.visual, []);
  assert.equal(h.commits(), 0);
});

test('page cache performs selectors once until a mounted page is replaced', () => {
  let rootQueries = 0;
  let innerQueries = 0;
  const makePage = () => ({
    isConnected: true,
    querySelector() { innerQueries += 1; return {}; },
  });
  let nodes = Array.from({ length: 80 }, makePage);
  const root = { querySelectorAll() { rootQueries += 1; return nodes; } };
  const cache = createZoomPageCache();

  for (let frame = 0; frame < 600; frame += 1) cache.get(root);
  assert.equal(rootQueries, 1);
  assert.equal(innerQueries, 80);

  nodes[12].isConnected = false;
  nodes = Array.from({ length: 80 }, makePage);
  cache.invalidate();
  assert.equal(cache.get(root).length, 80);
  assert.equal(rootQueries, 2);
  assert.equal(innerQueries, 160);
});

test('a zoom out brings the pages to the middle as they come to fit', () => {
  // A window 1100 wide, with 76 kept either side of the pages for the margin.
  const at = (left, widest) => easeAcross(left, widest + 152, 1100, widest);
  // Far wider than the window, the pages go as far as their room does.
  assert.equal(at(0, 2000), 0);
  assert.equal(at(1052, 2000), 1052);
  // Coming to fit, less and less of that room: none of it at the last.
  assert.equal(at(0, 1140), 56);
  assert.equal(at(192, 1140), 136);
  assert.equal(at(0, 1100.5), 75.75);
  assert.equal(at(152, 1100.5), 76.75);
  // A place within reach is left where it is.
  assert.equal(at(90, 1140), 90);
  // Pages that fit are not this function's to place.
  assert.equal(at(12, 1000), 12);
});

test('pages scrolled beyond the eased room are not thrown back as a gesture begins', () => {
  const at = (left, widest, slack) => easeAcross(left, widest + 152, 1100, widest, slack);
  // 1140 wide, the pages are eased to between 56 and 136; scrolled to 20,
  // they are 36 beyond.
  assert.equal(easeSlack(20, 1140 + 152, 1100, 1140), 36);
  assert.equal(easeSlack(90, 1140 + 152, 1100, 1140), 0);
  // With that slack they stay where they are,
  assert.equal(at(20, 1140, 36), 20);
  // and with less of it they are brought in by as much.
  assert.equal(at(20, 1140, 18), 38);
  assert.equal(at(20, 1140, 0), 56);
});

test('a pinch begun soon after a zoom was kept waits longer to be kept itself', () => {
  const h = harness();
  const pinch = () => { h.scheduler.update(1.1, { x: 10, y: 20 }); h.flushFrames(); };
  pinch();
  h.advance(220);
  assert.equal(h.commits(), 1);
  // 80ms later the hand is at it again: its pauses no longer keep the zoom
  h.advance(80);
  pinch();
  h.advance(300);
  assert.equal(h.commits(), 1);
  pinch();
  h.advance(449);
  assert.equal(h.commits(), 1);
  // until one lasts.
  h.advance(1);
  assert.equal(h.commits(), 2);
  // Long after, a pinch is kept as promptly as ever.
  h.advance(2_000);
  pinch();
  h.advance(220);
  assert.equal(h.commits(), 3);
});

test('a native pinch begun soon after one ended is not kept the moment it ends', () => {
  const h = harness();
  const pinch = () => {
    h.scheduler.startNative();
    h.scheduler.update(1.1, { x: 10, y: 20 });
    h.flushFrames();
    h.scheduler.endNative();
  };
  pinch();
  h.advance(0);
  assert.equal(h.commits(), 1);
  h.advance(150);
  pinch();
  h.advance(0);
  assert.equal(h.commits(), 1);
  h.advance(450);
  assert.equal(h.commits(), 2);
});
