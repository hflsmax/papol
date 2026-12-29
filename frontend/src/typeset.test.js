import test from 'node:test';
import assert from 'node:assert/strict';
import { typeset } from '../../shared/typeset.js';

test('quotation marks and apostrophes curl', () => {
  assert.equal(typeset('"Attention Is All You Need" is short, and it\'s ours.'), '“Attention Is All You Need” is short, and it’s ours.');
  assert.equal(typeset("the authors' claim ('scaled' dot product)"), 'the authors’ claim (‘scaled’ dot product)');
  assert.equal(typeset("back in the '90s"), 'back in the ’90s');
});

test('three full stops are an ellipsis, and no other run is', () => {
  assert.equal(typeset('and so on...'), 'and so on…');
  assert.equal(typeset('wait.... what'), 'wait.... what');
  assert.equal(typeset('v1.2'), 'v1.2');
});

test('a mark after a digit is left as typed', () => {
  assert.equal(typeset('a 5\'10" frame'), 'a 5\'10" frame');
});

test('a mark at the start of text that follows a set run closes', () => {
  assert.equal(typeset('" he said', { afterMark: true }), '” he said');
  assert.equal(typeset("'s own", { afterMark: true }), '’s own');
  assert.equal(typeset('"quoted'), '“quoted');
});

test('words with nothing to set come back as they were', () => {
  assert.equal(typeset('x_i = y'), 'x_i = y');
  assert.equal(typeset(null), '');
});
