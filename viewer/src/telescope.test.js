import test from 'node:test';
import assert from 'node:assert/strict';
import { KEPT_FLOAT, telescopeFrame, telescopeHolds } from './telescope.js';

const mention = { x: 0.3, y: 0.5, w: 0.05, h: 0.012 };

test('a telescope lands under the mention, at the rule\'s printed size, left edges together', () => {
  const frame = telescopeFrame(mention, { x: 0.55, y: 0.2, w: 0.3, h: 0.04 });
  assert.equal(frame.x, 0.3);
  assert.ok(frame.y > 0.512 && frame.y < 0.52);
  assert.equal(frame.w, 0.3);
  assert.equal(frame.h, 0.04);
});

test('a rule printed on a larger page keeps its size on the mention\'s page', () => {
  const frame = telescopeFrame(mention, { x: 0, y: 0, w: 0.3, h: 0.04 }, { rule: { width: 800, height: 1000 }, mention: { width: 400, height: 500 } });
  assert.equal(frame.w, 0.6);
  assert.equal(frame.h, 0.08);
});

test('a wide rule stays on the page, and a mention at the foot gets its clip above the line', () => {
  const wide = telescopeFrame({ ...mention, x: 0.8 }, { x: 0, y: 0, w: 0.5, h: 0.04 });
  assert.ok(wide.x + wide.w <= 0.98 + 1e-9);
  const low = telescopeFrame({ ...mention, y: 0.97 }, { x: 0, y: 0, w: 0.3, h: 0.04 });
  assert.ok(low.y + low.h < 0.97);
});

test('the gap between a name and its rule holds the telescope, and nowhere else does', () => {
  const frame = telescopeFrame(mention, { x: 0.55, y: 0.2, w: 0.3, h: 0.04 });
  const second = telescopeFrame({ ...mention, y: frame.y, h: frame.h + 0.02 }, { x: 0.1, y: 0.6, w: 0.2, h: 0.03 });
  const gap = (mention.y + mention.h + frame.y) / 2;
  assert.ok(telescopeHolds(mention, [frame], 0.32, gap));
  // Under the rule's far end too, where the pointer may cross on a slant.
  assert.ok(telescopeHolds(mention, [frame], 0.55, gap));
  assert.ok(!telescopeHolds(mention, [frame], 0.25, gap));
  assert.ok(!telescopeHolds(mention, [frame], 0.32, mention.y - 0.004));
  assert.ok(!telescopeHolds(mention, [frame], 0.32, frame.y + frame.h + 0.004));
  // Between one rule and the next, where a name has two.
  assert.ok(telescopeHolds(mention, [frame, second], 0.32, (frame.y + frame.h + second.y) / 2));
  // A rule shown above the line: the gap is over the name.
  const low = { ...mention, y: 0.97 };
  const above = telescopeFrame(low, { x: 0, y: 0, w: 0.3, h: 0.04 });
  assert.ok(telescopeHolds(low, [above], 0.32, (above.y + above.h + low.y) / 2));
});

test('a figure kept at its mention is made smaller whole, and stays on the page', () => {
  const figure = { x: 0.1, y: 0.1, w: 0.8, h: 0.6 };
  const frame = telescopeFrame(mention, figure, {}, KEPT_FLOAT);
  assert.ok(Math.abs(frame.h - KEPT_FLOAT) < 1e-9);
  assert.ok(Math.abs(frame.w / frame.h - figure.w / figure.h) < 1e-9);
  assert.ok(frame.y > mention.y + mention.h && frame.y + frame.h <= 1);
  // Low on the page it goes above the line, and is still whole.
  const low = telescopeFrame({ ...mention, y: 0.8 }, figure, {}, KEPT_FLOAT);
  assert.ok(low.y >= 0 && low.y + low.h < 0.8);
  // A small table keeps its printed size; a very wide one keeps its shape.
  const small = telescopeFrame(mention, { x: 0.2, y: 0.2, w: 0.4, h: 0.1 }, {}, KEPT_FLOAT);
  assert.equal(small.w, 0.4);
  assert.equal(small.h, 0.1);
  const wide = telescopeFrame(mention, { x: 0, y: 0, w: 1, h: 0.2 }, {}, KEPT_FLOAT);
  assert.ok(wide.w <= 0.96 + 1e-9 && Math.abs(wide.w / wide.h - 5) < 1e-9);
});
