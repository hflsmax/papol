import assert from 'node:assert/strict';
import { test } from 'node:test';
import { paintedSpan } from './paintedSpan.js';

const stroke = (points, width = 0.02) => ({ points, width, color: '#d9534f', opacity: 0.35 });

test('painted words end where the paint does', () => {
  const shows = { page: 6, x: 0.25, y: 0.27, w: 0.2, h: 0.02, ink: [stroke([[0.26, 0.28], [0.44, 0.28]])] };
  assert.deepEqual(paintedSpan(shows), { left: 0.26, right: 0.44 });
});

test('lines of painted words span from the leftmost start to the rightmost end', () => {
  const ink = [stroke([[0.5, 0.2], [0.9, 0.2]]), stroke([[0.14, 0.23], [0.9, 0.23]]), stroke([[0.14, 0.26], [0.3, 0.26]])];
  assert.deepEqual(paintedSpan({ page: 4, ink }), { left: 0.14, right: 0.9 });
});

test('ink drawn by hand, a clip and a single point have no span', () => {
  assert.equal(paintedSpan({ page: 1, ink: [stroke([[0.2, 0.2], [0.3, 0.25], [0.4, 0.2]], 0.004)] }), null);
  assert.equal(paintedSpan({ page: 1, x: 0.1, y: 0.1, w: 0.5, h: 0.2 }), null);
  assert.equal(paintedSpan({ page: 1, ink: [stroke([[0.2, 0.2]])] }), null);
});
