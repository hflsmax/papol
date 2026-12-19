import test from 'node:test';
import assert from 'node:assert/strict';

import { openShelf, setOpenShelf, shelfDroppedOn, startingShelf } from './openShelf.js';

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

test('a PDF dropped on a jacket starts on its paper\'s shelf', () => {
  const within = (shelf) => ({ closest: (selector) => (selector === '[data-shelf]' && shelf ? { dataset: { shelf } } : null) });
  setOpenShelf({ uuid: 'a', name: 'Reading' });
  assert.deepEqual(shelfDroppedOn(within('b')), { uuid: 'b' });
  assert.deepEqual(shelfDroppedOn(within(null)), { uuid: 'a', name: 'Reading' });
  assert.deepEqual(shelfDroppedOn(null), { uuid: 'a', name: 'Reading' });
  setOpenShelf(null);
  assert.equal(shelfDroppedOn(within(null)), null);
  assert.deepEqual(shelfDroppedOn(within('b')), { uuid: 'b' });
});
