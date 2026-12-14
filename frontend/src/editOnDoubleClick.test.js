import test from 'node:test';
import assert from 'node:assert/strict';
import { asksEdit, editOnDoubleClick } from '../../shared/ui/editOnDoubleClick.js';

const on = (within) => ({ nodeType: 1, closest: (selector) => (within && selector.includes(within) ? {} : null) });
const click = (over = {}) => ({ button: 0, target: on(null), preventDefault() {}, ...over });

test('a plain double-click on the words asks to reword them', () => {
  assert.equal(asksEdit(click()), true);
  // On the text itself, the target is its text node's element.
  assert.equal(asksEdit(click({ target: { nodeType: 3, parentElement: on(null) } })), true);
});

test('a double-click on what acts by itself, or with a key held, is left alone', () => {
  assert.equal(asksEdit(click({ target: on('a,') })), false);
  assert.equal(asksEdit(click({ target: on('button') })), false);
  assert.equal(asksEdit(click({ target: { nodeType: 3, parentElement: on('textarea') } })), false);
  assert.equal(asksEdit(click({ shiftKey: true })), false);
  assert.equal(asksEdit(click({ metaKey: true })), false);
  assert.equal(asksEdit(click({ button: 2 })), false);
});

test('words that are not the reader\'s take no handler', () => {
  assert.deepEqual(editOnDoubleClick(null), {});
  assert.deepEqual(editOnDoubleClick(false), {});
  let started = 0;
  const { onDoubleClick } = editOnDoubleClick(() => { started += 1; });
  onDoubleClick(click({ target: on('a,') }));
  assert.equal(started, 0);
  onDoubleClick(click());
  assert.equal(started, 1);
});
