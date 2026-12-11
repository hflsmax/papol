import test from 'node:test';
import assert from 'node:assert/strict';
import { clipsAcross, contentShift, edgeCarry } from './contentAcross.js';

const viewer = 1400;
const paper = 1000; // stands from 200 to 1200

test('with every clip on the paper, the paper keeps the middle', () => {
  assert.equal(contentShift({ viewer, paper, clips: [] }), 0);
  assert.equal(contentShift({ viewer, paper, clips: [{ left: 300, right: 700, floating: true }] }), 0);
});

test('a clip over the right edge brings the middle of both to the middle', () => {
  // Content runs from 200 to 1400: its middle, 800, comes to 700.
  const shift = contentShift({ viewer, paper, clips: [{ left: 1000, right: 1400, floating: true }] });
  assert.equal(shift, -100);
});

test('a clip over the left edge moves the paper right', () => {
  const shift = contentShift({ viewer, paper, clips: [{ left: 50, right: 450, floating: false }] });
  assert.equal(shift, 75);
});

test('clips over both edges are weighed together', () => {
  const shift = contentShift({
    viewer,
    paper,
    clips: [{ left: 100, right: 400, floating: true }, { left: 1100, right: 1300, floating: true }],
  });
  assert.equal(shift, 0);
});

test('the paper is never put over the viewer’s edge', () => {
  // The clip hangs far past the viewer; the paper stops flush left.
  const shift = contentShift({ viewer, paper, clips: [{ left: 1360, right: 1960, floating: true }], hold: 32 });
  assert.equal(shift, -200);
});

test('the paper stops short of the viewer’s edge by the room asked for', () => {
  const shift = contentShift({ viewer, paper, clips: [{ left: 1360, right: 1960, floating: true }], edge: 8 });
  assert.equal(shift, -192);
});

test('room is kept for what stands right of the paper', () => {
  const shift = contentShift({ viewer, paper, clips: [{ left: -400, right: 300, floating: true }], reserve: 60 });
  assert.equal(shift, 140);
});

test('a paper wider than the viewer is not moved', () => {
  const shift = contentShift({ viewer, paper: 1800, clips: [{ left: 1300, right: 1900, floating: true }] });
  assert.equal(shift, 0);
});

test('a floating clip is not carried out of reach', () => {
  // A wide clip far left pulls everything right; the small one at the
  // right edge keeps its hold.
  const shift = contentShift({
    viewer,
    paper,
    clips: [{ left: -568, right: 32, floating: true }, { left: 1368, right: 1468, floating: true }],
    hold: 32,
  });
  assert.equal(shift, 0);
});

test('a locked clip counts only while it is in sight and over the edge', () => {
  const viewerBox = { top: 50, bottom: 850, width: 1400 };
  const pages = { 1: { top: 100, width: 1000, height: 1300 }, 2: { top: 1420, width: 1000, height: 1300 } };
  const found = clipsAcross({
    viewerBox,
    viewer,
    pageBox: (n) => pages[n],
    clips: [
      { page: 1, floating: false, frame: { x: 0.9, y: 0.1, w: 0.3, h: 0.1 } },
      { page: 1, floating: false, frame: { x: 0.2, y: 0.1, w: 0.3, h: 0.1 } },
      { page: 2, floating: false, frame: { x: -0.2, y: 0.1, w: 0.3, h: 0.1 } },
      { page: 2, floating: true, frame: { x: 0.5, y: 0.1, w: 0.25, h: 0.1 } },
    ],
  });
  assert.deepEqual(found, [
    { left: 1100, right: 1400, floating: false },
    { left: 700, right: 1050, floating: true },
  ]);
});

test('a clip over the paper’s edge goes with that edge as the paper resizes', () => {
  // The paper grows from 1000 to 1200: each edge moves out by 100.
  assert.equal(edgeCarry({ left: 1100, right: 1400 }, viewer, 1000, 1200), 100);
  assert.equal(edgeCarry({ left: 50, right: 350 }, viewer, 1000, 1200), -100);
  assert.equal(edgeCarry({ left: 1100, right: 1400 }, viewer, 1000, 800), -100);
});

test('a clip wholly on the paper keeps its place in the viewer', () => {
  assert.equal(edgeCarry({ left: 500, right: 900 }, viewer, 1000, 1200), 0);
});

test('a clip over both edges goes with the one it is further over', () => {
  assert.equal(edgeCarry({ left: 150, right: 1300 }, viewer, 1000, 1200), 100);
});
