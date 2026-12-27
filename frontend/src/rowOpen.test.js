import test from 'node:test';
import assert from 'node:assert/strict';
import { marksWords, opensRow } from './rowOpen.js';

const press = (inside = null, more = {}) => ({
  button: 0, defaultPrevented: false,
  target: { closest: (selector) => (inside && selector.split(', ').includes(inside) ? {} : null) },
  ...more,
});

test('a press on the row itself opens its paper', () => {
  assert.equal(opensRow(press()), true);
});

test('what has a press of its own keeps it', () => {
  for (const inside of ['a', 'button', '.desk-grip', '.desk-tools', '[role="dialog"]', '.hint-pop']) {
    assert.equal(opensRow(press(inside)), false, inside);
  }
});

test('marking words, another button, or a press already answered opens nothing', () => {
  assert.equal(opensRow(press(), 'Attention is all'), false);
  assert.equal(opensRow(press(null, { button: 1 })), false);
  assert.equal(opensRow(press(null, { defaultPrevented: true })), false);
});

test('a press that ends words being marked is told from one that does not', () => {
  assert.equal(marksWords({ detail: 1 }, 'Error dynamics'), true);
  assert.equal(marksWords({ detail: 1 }, ''), false);
  // A key on the row's title, with words marked somewhere on the page.
  assert.equal(marksWords({ detail: 0 }, 'Error dynamics'), false);
});
