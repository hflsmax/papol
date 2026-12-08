import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { askEdit, takeEditAsked } from './editAsked.js';

const desk = readFileSync(new URL('./components/NookDesk.jsx', import.meta.url), 'utf8');
const jacket = readFileSync(new URL('./components/PaperJacket.jsx', import.meta.url), 'utf8');

test('an ask to edit a paper is taken once, by that paper alone', () => {
  assert.equal(takeEditAsked('aa'), false);
  askEdit('aa');
  assert.equal(takeEditAsked('bb'), false);
  assert.equal(takeEditAsked('aa'), true);
  assert.equal(takeEditAsked('aa'), false);
});

test('the pencil on a row asks, and the jacket of a kept paper answers', () => {
  assert.match(desk, /onClick=\{\(\) => askEdit\(paper\.sha256\)\}/);
  assert.match(jacket, /hasEntry && takeEditAsked\(paper\.sha256\)\) startMetadataEdit\(\)/);
});

test('the bin on a row asks before it removes, in the jacket\'s words, then reads the nook again', () => {
  const remove = desk.slice(desk.indexOf('const removePaper'), desk.indexOf('const removePaper') + 700);
  assert.match(remove, /confirmAction\(REMOVE_PAPER_ASK, \{ confirmLabel: 'Remove', destructive: true \}\)/);
  assert.match(remove, /await deletePaper\(paper\.sha256\);[\s\S]*onChanged\?\.\(\);/);
  assert.match(jacket, /confirmAction\(REMOVE_PAPER_ASK, \{ confirmLabel: 'Remove', destructive: true \}\)/);
});
