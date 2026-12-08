import test from 'node:test';
import assert from 'node:assert/strict';
import { NOTHING_PICKED, papersTaken, pickPaper, togglesPick } from './paperSelection.js';

const order = ['a', 'b', 'c', 'd', 'e'];
const shas = (selection) => [...selection.picked].sort();

test('a bar pressed picks its paper alone, and pressed again lets it go', () => {
  const one = pickPaper(NOTHING_PICKED, 'b', {}, order);
  assert.deepEqual(shas(one), ['b']);
  assert.deepEqual(shas(pickPaper(one, 'c', {}, order)), ['c']);
  assert.deepEqual(shas(pickPaper(one, 'b', {}, order)), []);
});

test('a plain press among several picked keeps only that one', () => {
  const two = pickPaper(pickPaper(NOTHING_PICKED, 'b', {}, order), 'd', { toggle: true }, order);
  assert.deepEqual(shas(pickPaper(two, 'b', {}, order)), ['b']);
});

test('Cmd adds a paper to those picked, and takes it out again', () => {
  let selection = pickPaper(NOTHING_PICKED, 'b', { toggle: true }, order);
  selection = pickPaper(selection, 'd', { toggle: true }, order);
  assert.deepEqual(shas(selection), ['b', 'd']);
  assert.deepEqual(shas(pickPaper(selection, 'b', { toggle: true }, order)), ['d']);
});

test('Shift picks every row from the last one pressed, either way', () => {
  const from = pickPaper(NOTHING_PICKED, 'd', {}, order);
  assert.deepEqual(shas(pickPaper(from, 'b', { range: true }, order)), ['b', 'c', 'd']);
  assert.deepEqual(shas(pickPaper(pickPaper(from, 'b', { range: true }, order), 'e', { range: true }, order)), ['d', 'e']);
  const apart = pickPaper(pickPaper(NOTHING_PICKED, 'a', {}, order), 'c', { toggle: true }, order);
  assert.deepEqual(shas(pickPaper(apart, 'e', { range: true, toggle: true }, order)), ['a', 'c', 'd', 'e']);
});

test('Shift with nothing to stretch from picks the one paper', () => {
  assert.deepEqual(shas(pickPaper(NOTHING_PICKED, 'c', { range: true }, order)), ['c']);
  assert.deepEqual(shas(pickPaper({ picked: new Set(['z']), anchor: 'z' }, 'c', { range: true }, order)), ['c']);
});

test('a picked row taken brings the others, as listed; another row goes alone', () => {
  const listed = order.map((sha256) => ({ sha256 }));
  const picked = new Set(['d', 'b']);
  assert.deepEqual(papersTaken(picked, listed[3], listed).map((p) => p.sha256), ['b', 'd']);
  assert.deepEqual(papersTaken(picked, listed[0], listed).map((p) => p.sha256), ['a']);
});

test('the key that adds is Cmd on a Mac and Ctrl elsewhere', () => {
  assert.equal(togglesPick({ metaKey: true, ctrlKey: false }, 'MacIntel'), true);
  assert.equal(togglesPick({ metaKey: false, ctrlKey: true }, 'MacIntel'), false);
  assert.equal(togglesPick({ metaKey: false, ctrlKey: true }, 'Win32'), true);
});
