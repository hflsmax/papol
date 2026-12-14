import test from 'node:test';
import assert from 'node:assert/strict';
import { scriptText, withScripts } from './scriptText.js';

// A piece of a line of 10px type whose top is at 100: `size` its own type,
// `drop` how far its box's top is below a full-size one's. pdf.js hangs a
// span's box from its font's ascent, about three quarters of its size above
// the baseline, so 7px type on the same baseline begins 2.25px lower.
const piece = (text, left, { size = 10, drop = 0, tex = 'math', width = text.length * size * 0.5 } = {}) => {
  const box = { left, right: left + width, top: 100 + drop, bottom: 100 + drop + size, width, height: size };
  return { text, box, span: box, tex };
};
const sub = (text, left, more = {}) => piece(text, left, { size: 7, drop: 4.25, ...more });
const sup = (text, left, more = {}) => piece(text, left, { size: 7, drop: -1.35, ...more });
const text = (pieces) => withScripts(pieces).map((p) => p.text).join('');

test('a script is written in Unicode where every character has a form', () => {
  assert.equal(scriptText('2', 'sub'), '₂');
  assert.equal(scriptText('n+1', 'sub'), 'ₙ₊₁');
  assert.equal(scriptText('i, j', 'sub'), '_{i,j}');
  assert.equal(scriptText('2', 'super'), '²');
  assert.equal(scriptText('−1', 'super'), '⁻¹');
  assert.equal(scriptText('ε', 'sub'), '_ε');
  assert.equal(scriptText('ℓ', 'super'), '^ℓ');
  assert.equal(scriptText('n+k', 'super'), '^{n+k}');
  // A prime is raised wherever it is printed.
  assert.equal(scriptText('′', 'super'), '′');
  assert.equal(scriptText(' ', 'sub'), '');
});

test('a smaller, lower piece after a letter of mathematics is its subscript', () => {
  // "⊔ r2 ≤ ⊓ r1": the digits are the text font's, at the index size.
  assert.equal(text([
    piece('⊔ ', 0), piece('r', 10), sub('2', 15, { tex: 'text' }), piece(' ≤ ⊓ ', 19), piece('r', 44), sub('1', 49, { tex: 'text' }),
  ]), '⊔ r₂ ≤ ⊓ r₁');
});

test('both scripts of one base, and a script of several pieces', () => {
  // x with a superscript and a subscript is read "x", "2", " ", "i".
  assert.equal(text([piece('x', 0), sup('2', 5), piece(' ', 9, { size: 7 }), sub('i', 5)]), 'x²ᵢ');
  assert.equal(text([piece('e', 0), sub('n', 5), sub('+', 9), sub('1', 13), piece(' ≤ t', 18)]), 'eₙ₊₁ ≤ t');
  assert.equal(text([piece('pc', 0), sub('ε', 10), piece(' ', 14), piece('and', 18, { tex: 'text' })]), 'pc_ε and');
});

test('a script is put on its base\'s line', () => {
  const [, raised, lowered] = withScripts([piece('x', 0), sup('2', 5), sub('i', 5)]);
  for (const script of [raised, lowered]) {
    assert.equal(script.box.top, 100);
    assert.equal(script.box.bottom, 110);
  }
});

test('what is not mathematics is left as it is', () => {
  // A footnote's number after a word: neither is from a mathematics font.
  assert.equal(text([piece('note.', 0, { tex: 'text' }), sup('3', 25, { tex: 'text' })]), 'note.3');
  // A paper not set in TeX's fonts at all.
  assert.equal(text([piece('H', 0, { tex: null }), sub('2', 5, { tex: null }), piece('O', 9, { tex: null })]), 'H2O');
  // Smaller type on the same baseline is no script.
  assert.equal(text([piece('x', 0), piece('y', 5, { size: 7, drop: 2.25 })]), 'xy');
  // Nor is small type far along the line, or on another line.
  assert.equal(text([piece('x', 0), sub('2', 40)]), 'x2');
  assert.equal(text([piece('x', 0), piece('2', 5, { size: 7, drop: 30 })]), 'x2');
  // A selection that begins in a script has no base for it.
  assert.equal(text([sub('2', 0), piece(' ≤', 4)]), '2 ≤');
});
