import test from 'node:test';
import assert from 'node:assert/strict';
import { scriptText, withScripts } from './scriptText.js';

// A piece of a line of 10px type whose baseline is at 100: `size` its own
// type, `drop` how far below that its own baseline is.
const piece = (text, left, { size = 10, drop = 0, tex = 'math', font, width = text.length * size * 0.5 } = {}) => {
  const top = 100 + drop - size * 0.75;
  const box = { left, right: left + width, top, bottom: top + size, width, height: size };
  return { text, box, span: box, type: { baseline: 100 + drop, size, font }, tex };
};
const sub = (text, left, more = {}) => piece(text, left, { size: 7, drop: 1.5, ...more });
const sup = (text, left, more = {}) => piece(text, left, { size: 7, drop: -3.6, ...more });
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
    assert.equal(script.box.top, 92.5);
    assert.equal(script.box.bottom, 102.5);
  }
});

test('a script begins where its base ends, and takes its own script with it', () => {
  // The sliver after a slanted letter is no space between it and its index.
  const [, index] = withScripts([piece('W', 0), sup('Q', 7)]);
  assert.equal(index.box.left, 5);
  // "d" raised with "model" under it, then more of the superscript.
  assert.equal(text([
    piece('ℝ', 0), sup('d', 5), piece('model', 9, { size: 5, drop: -2.6, tex: 'text' }), sup('×d', 22),
  ]), 'ℝ^{dmodel×d}');
});

test('what is not mathematics is left as it is', () => {
  // A footnote's number after a word: neither is from a mathematics font.
  assert.equal(text([piece('note.', 0, { tex: 'text' }), sup('3', 25, { tex: 'text' })]), 'note.3');
  assert.equal(text([piece('H', 0, { tex: null }), sub('2', 5, { tex: null }), piece('O', 9, { tex: null })]), 'H2O');
  // A word of the text with an index from a mathematics font is one.
  assert.equal(text([piece('max', 0, { tex: null }), sub('i', 15)]), 'maxᵢ');
  // Smaller type on the same baseline is no script.
  assert.equal(text([piece('x', 0), piece('y', 5, { size: 7 })]), 'xy');
  // Nor is small type far along the line, or on another line.
  assert.equal(text([piece('x', 0), sub('2', 40)]), 'x2');
  assert.equal(text([piece('x', 0), piece('2', 5, { size: 7, drop: 30 })]), 'x2');
  // A span whose type is not known (set at an angle) is left alone.
  assert.equal(text([piece('x', 0), { ...sub('2', 5), type: undefined }]), 'x2');
  // A selection that begins in a script has no base for it.
  assert.equal(text([sub('2', 0), piece(' ≤', 4)]), '2 ≤');
});

test('the space pdf.js reads between a slanted letter and its script is dropped', () => {
  assert.equal(text([piece('W', 0), piece(' ', 9), sup('O', 10), piece(' where', 16, { tex: 'text' })]), 'W^O where');
  assert.equal(text([piece('L', 0), piece(' ', 6), sub('1', 7, { tex: 'text' }), piece(' ', 11), piece('may', 14, { tex: null })]), 'L₁ may');
});

test('a lowered piece is a subscript in TeX\'s text fonts and in its base\'s font', () => {
  // "head" and its "1", both upright; a raised one would be a footnote's.
  assert.equal(text([piece('head', 0, { tex: 'text' }), sub('1', 20, { tex: 'text' })]), 'head₁');
  // A typewriter "e" and its "1", from a font that is not TeX's.
  assert.equal(text([piece('e', 0, { tex: null, font: 'f1' }), sub('1', 5, { tex: null, font: 'f1' })]), 'e₁');
  assert.equal(text([piece('e', 0, { tex: null, font: 'f1' }), sub('1', 5, { tex: null, font: 'f2' })]), 'e1');
  assert.equal(text([piece('e', 0, { tex: null, font: 'f1' }), sup('1', 5, { tex: null, font: 'f1' })]), 'e1');
});
