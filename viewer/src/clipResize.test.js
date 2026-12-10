import test from 'node:test';
import assert from 'node:assert/strict';
import { floatClipFrame, pinchClipFrame, resizeClipFrame } from './clipResize.js';

test('clip resizing preserves its original visible aspect ratio', () => {
  const frame = { x: 0.1, y: 0.2, w: 0.3, h: 0.2 };
  const rendered = { width: 360, height: 160 };
  const resized = resizeClipFrame(
    frame,
    rendered,
    { x: 120, y: 40 },
    2.25,
    { width: 1200, height: 800 },
  );

  const width = resized.w * 1200;
  const height = resized.h * 800;
  assert.ok(Math.abs(width / height - rendered.width / rendered.height) < 1e-12);
});

test('vertical-only resizing also scales both dimensions', () => {
  const frame = { x: 0, y: 0, w: 0.25, h: 0.25 };
  const resized = resizeClipFrame(
    frame,
    { width: 250, height: 150 },
    { x: 0, y: 100 },
    5 / 3,
    { width: 1000, height: 600 },
  );

  assert.equal(resized.w / frame.w, resized.h / frame.h);
  assert.ok(resized.w > frame.w);
});

test('resizing repairs a previously distorted clip', () => {
  const resized = resizeClipFrame(
    { x: 0, y: 0, w: 0.3, h: 0.3 },
    { width: 300, height: 180 },
    { x: 1, y: 1 },
    2,
    { width: 1000, height: 600 },
  );

  assert.ok(Math.abs((resized.w * 1000) / (resized.h * 600) - 2) < 1e-12);
});

test('a floating clip may hang over the viewer\'s edges', () => {
  const viewer = { width: 1000, height: 800 };
  const over = { x: -0.2, y: 0.9, w: 0.3, h: 0.25 };
  assert.deepEqual(floatClipFrame(over, viewer), over);
});

test('a floating clip never leaves the viewer wholly', () => {
  const viewer = { width: 1000, height: 800 };
  const frame = { w: 0.3, h: 0.25 };
  const left = floatClipFrame({ ...frame, x: -2, y: -2 }, viewer);
  assert.ok(Math.abs((left.x + frame.w) * viewer.width - 32) < 1e-9);
  assert.ok(Math.abs((left.y + frame.h) * viewer.height - 32) < 1e-9);
  const right = floatClipFrame({ ...frame, x: 2, y: 2 }, viewer);
  assert.ok(Math.abs((1 - right.x) * viewer.width - 32) < 1e-9);
  assert.ok(Math.abs((1 - right.y) * viewer.height - 32) < 1e-9);
});

test('a pinch resizes a clip about the pointer', () => {
  const viewer = { left: 100, top: 50, width: 1000, height: 800 };
  const frame = { x: 0.2, y: 0.25, w: 0.4, h: 0.25 };
  // The clip is 400 by 200 at (300, 250); the pointer a quarter in, half down.
  const at = { x: 400, y: 350 };
  const grown = pinchClipFrame(frame, 1.5, at, 2, viewer);
  assert.ok(Math.abs(grown.w * viewer.width - 600) < 1e-9);
  assert.ok(Math.abs(grown.h * viewer.height - 300) < 1e-9);
  const left = viewer.left + grown.x * viewer.width;
  const top = viewer.top + grown.y * viewer.height;
  assert.ok(Math.abs((at.x - left) / 600 - 0.25) < 1e-9);
  assert.ok(Math.abs((at.y - top) / 300 - 0.5) < 1e-9);
});

test('a pinch stops at the clip\'s limits', () => {
  const viewer = { left: 0, top: 0, width: 1000, height: 800 };
  const frame = { x: 0.2, y: 0.25, w: 0.4, h: 0.25 };
  const at = { x: 400, y: 350 };
  assert.ok(Math.abs(pinchClipFrame(frame, 100, at, 2, viewer).w - 0.9) < 1e-9);
  assert.ok(Math.abs(pinchClipFrame(frame, 0.001, at, 2, viewer).w * viewer.width - 96) < 1e-9);
});
