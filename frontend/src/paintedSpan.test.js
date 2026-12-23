import assert from 'node:assert/strict';
import { test } from 'node:test';
import { nibReach, paintedSpan, sweptOutlines } from './paintedSpan.js';

const stroke = (points, width = 0.018, shape = 'flat') => ({ points, width, color: '#d9534f', opacity: 0.35, shape });
const near = (span, left, right) => { assert.ok(Math.abs(span.left - left) < 1e-9 && Math.abs(span.right - right) < 1e-9, JSON.stringify(span)); };

test('painted words end where the nib does, past the stroke by half its width', () => {
  // A flat nib is a third as wide as it is tall: 0.018 tall reaches 0.003.
  const shows = { page: 6, x: 0.25, y: 0.27, w: 0.2, h: 0.02, ink: [stroke([[0.26, 0.28], [0.44, 0.28]])] };
  near(paintedSpan(shows), 0.257, 0.443);
  assert.ok(Math.abs(nibReach(stroke([], 0.018)) - 0.003) < 1e-12);
  assert.equal(nibReach(stroke([], 0.018, 'round')), 0.009);
});

test('lines of painted words span from the leftmost start to the rightmost end', () => {
  const ink = [stroke([[0.5, 0.2], [0.9, 0.2]]), stroke([[0.14, 0.23], [0.9, 0.23]]), stroke([[0.14, 0.26], [0.3, 0.26]])];
  near(paintedSpan({ page: 4, ink }), 0.137, 0.903);
});

test('a flat nib sweeps past both ends of a level stroke', () => {
  const [outline] = sweptOutlines([[10, 20], [110, 20]], 6, 18);
  const xs = outline.map((p) => p[0]), ys = outline.map((p) => p[1]);
  assert.deepEqual([Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)], [7, 113, 11, 29]);
  assert.equal(outline.length, 4);
  // A click leaves the nib's own footprint; each further step adds an outline.
  assert.deepEqual(sweptOutlines([[10, 20]], 6, 18), [[[7, 11], [13, 11], [13, 29], [7, 29]]]);
  assert.equal(sweptOutlines([[0, 0], [10, 10], [20, 0]], 6, 18).length, 2);
});

test('ink drawn by hand, a clip and a single point have no span', () => {
  assert.equal(paintedSpan({ page: 1, ink: [stroke([[0.2, 0.2], [0.3, 0.25], [0.4, 0.2]], 0.004)] }), null);
  assert.equal(paintedSpan({ page: 1, x: 0.1, y: 0.1, w: 0.5, h: 0.2 }), null);
  assert.equal(paintedSpan({ page: 1, ink: [stroke([[0.2, 0.2]])] }), null);
});
