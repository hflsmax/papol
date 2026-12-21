import test from 'node:test';
import assert from 'node:assert/strict';

import { openShelf, setJacketShelf, setOpenShelf, startingShelf } from './openShelf.js';

const shelves = [
  { uuid: 'a', name: 'Reading', is_default: false },
  { uuid: 'b', name: 'Kept', is_default: true },
];

test('a new paper starts on the shelf that is open', () => {
  assert.equal(startingShelf(shelves, { uuid: 'a', name: 'Reading' }), 'a');
});

test('with no shelf open a new paper starts on the default shelf', () => {
  assert.equal(startingShelf(shelves, null), 'b');
  assert.equal(startingShelf([{ uuid: 'a' }, { uuid: 'c' }]), 'a');
  assert.equal(startingShelf([]), '');
});

test('a shelf the nook no longer has gives way to the default', () => {
  assert.equal(startingShelf(shelves, { uuid: 'gone', name: 'Gone' }), 'b');
});

test('the open shelf is kept as its uuid and name, and cleared', () => {
  setOpenShelf({ uuid: 'a', name: 'Reading', color: '#000', is_public: true });
  assert.deepEqual(openShelf(), { uuid: 'a', name: 'Reading' });
  setOpenShelf(null);
  assert.equal(openShelf(), null);
});

test('a paper brought in while a jacket is open starts on its paper\'s shelf', () => {
  setOpenShelf({ uuid: 'a', name: 'Reading' });
  setJacketShelf('b');
  assert.deepEqual(openShelf(), { uuid: 'b' });
  setJacketShelf(null);
  assert.deepEqual(openShelf(), { uuid: 'a', name: 'Reading' });
  setOpenShelf(null);
  setJacketShelf('b');
  assert.deepEqual(openShelf(), { uuid: 'b' });
  setJacketShelf(null);
  assert.equal(openShelf(), null);
});
