import assert from 'node:assert/strict';
import test from 'node:test';
import { createWheelZoom } from '../../shared/wheelZoom.js';

const wheel = (keys = {}) => ({ ctrlKey: false, metaKey: false, ...keys });
// A run as momentum sends it: an event a frame from `from`.
const run = (zoom, from, count, keys) => Array.from(
  { length: count },
  (_, i) => zoom.zooms(wheel(keys), from + i * 16),
);

test('a pinch, and a wheel turned with a key held, zoom', () => {
  const zoom = createWheelZoom();
  assert.deepEqual(run(zoom, 0, 3, { ctrlKey: true }), [true, true, true]);
  zoom.key({ type: 'keydown', key: 'Control' });
  assert.deepEqual(run(zoom, 1000, 2, { ctrlKey: true }), [true, true]);
  assert.deepEqual(run(zoom, 2000, 2, { metaKey: true }), [true, true]);
});

test('a key pressed while the paper glides does not zoom it', () => {
  const zoom = createWheelZoom();
  run(zoom, 0, 5);
  assert.deepEqual(run(zoom, 80, 20, { metaKey: true }), Array(20).fill(false));
  // Ctrl+Tab: the key is seen coming down before the wheel carries it.
  run(zoom, 1000, 5);
  zoom.key({ type: 'keydown', key: 'Control' });
  assert.deepEqual(run(zoom, 1080, 20, { ctrlKey: true }), Array(20).fill(false));
  // Once the glide has stopped, the key still held zooms as ever.
  assert.equal(zoom.zooms(wheel({ ctrlKey: true }), 2000), true);
});

test('a scroll turns straight into a pinch, which presses no key', () => {
  const zoom = createWheelZoom();
  run(zoom, 0, 5);
  assert.deepEqual(run(zoom, 80, 3, { ctrlKey: true }), [true, true, true]);
});

test('a key let go elsewhere is not still believed held', () => {
  const zoom = createWheelZoom();
  zoom.key({ type: 'keydown', key: 'Control' });
  // The keyup went to another page; plain wheels since show the key is up.
  run(zoom, 1000, 5);
  assert.equal(zoom.zooms(wheel({ ctrlKey: true }), 1080), true);
});

test('a glide met on arriving at a page does not zoom it', () => {
  const zoom = createWheelZoom();
  // The page arrived at never saw the key come down.
  zoom.arrive(5000);
  assert.deepEqual(run(zoom, 5030, 20, { ctrlKey: true }), Array(20).fill(false));
  assert.equal(zoom.zooms(wheel({ ctrlKey: true }), 6000), true);
});

test('a glide under way as the page takes the focus goes on scrolling', () => {
  const zoom = createWheelZoom();
  run(zoom, 0, 5, { metaKey: true }).every(Boolean) || assert.fail('zooms');
  run(zoom, 1000, 5);
  zoom.arrive(1070);
  assert.deepEqual(run(zoom, 1080, 5, { ctrlKey: true }), Array(5).fill(false));
});

test('one event answers the same to every listener', () => {
  const zoom = createWheelZoom();
  const event = wheel({ ctrlKey: true });
  assert.equal(zoom.zooms(event, 0), true);
  assert.equal(zoom.zooms(event, 0), true);
});
