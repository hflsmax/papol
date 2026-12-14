// Subscripts and superscripts of a selection, written as such.
//
// A PDF has no subscripts, only a smaller "2" set a little lower than the
// "r" before it, and copied text gave "r2". Each piece of a selection comes
// with the box of the span it is from, which pdf.js makes as tall as its
// type: a piece of smaller type, set lower or higher than the full-size
// piece it follows on its line, is that piece's subscript or superscript.
//
// Only in a TeX paper's mathematics (texText.js marks those spans): a
// raised number after a word is a footnote's, and "1st" is prose. One of
// the two pieces has to be from a mathematics font. The digit under a
// letter is usually from the text font.

// How much smaller than its base a script is at most, and how far its
// middle sits from the base's, in the base's size. Smaller type on the same
// baseline sits a little low by this measure (its box is shorter from the
// top down), which is the room left under SUB.
const SMALLER = 0.88;
const SUB = 0.14;
const SUPER = -0.08;
// How far past the end of what it follows a script may begin.
const REACH = 0.6;

const SUBSCRIPT = { ...'₀₁₂₃₄₅₆₇₈₉', '+': '₊', '-': '₋', '−': '₋', '=': '₌', '(': '₍', ')': '₎',
  a: 'ₐ', e: 'ₑ', h: 'ₕ', i: 'ᵢ', j: 'ⱼ', k: 'ₖ', l: 'ₗ', m: 'ₘ', n: 'ₙ', o: 'ₒ', p: 'ₚ', r: 'ᵣ', s: 'ₛ', t: 'ₜ', u: 'ᵤ', v: 'ᵥ', x: 'ₓ' };
const SUPERSCRIPT = { ...'⁰¹²³⁴⁵⁶⁷⁸⁹', '+': '⁺', '-': '⁻', '−': '⁻', '=': '⁼', '(': '⁽', ')': '⁾', i: 'ⁱ', n: 'ⁿ' };
// Marks that are raised wherever they are printed, and read as they are.
const RAISED_ALREADY = /^[′″‴∗*†‡§¶°]+$/u;

/**
 * A script's text as it is written after its base: in Unicode's own
 * subscript or superscript characters where it has one for every character
 * ("r₂", "x²"), and as TeX writes it where it has not ("pc_ε", "x^{n+1}").
 */
export function scriptText(text, kind) {
  const run = text.replace(/\s+/g, '');
  if (!run) return '';
  if (kind === 'super' && RAISED_ALREADY.test(run)) return run;
  const forms = kind === 'sub' ? SUBSCRIPT : SUPERSCRIPT;
  const characters = Array.from(run);
  if (characters.every((character) => Object.hasOwn(forms, character))) {
    return characters.map((character) => forms[character]).join('');
  }
  const mark = kind === 'sub' ? '_' : '^';
  return characters.length === 1 ? `${mark}${run}` : `${mark}{${run}}`;
}

// A box as a plain object: a DOMRect's sides are not its own to spread.
const boxOf = ({ left, right, top, bottom, width, height }) => ({ left, right, top, bottom, width, height });
const middle = (box) => (box.top + box.bottom) / 2;
const sizeOf = (box) => box.bottom - box.top;

/**
 * The selection's pieces with each script written as one. A piece is
 * `{ text, box, span, tex }`: `span` the box of the whole span the piece is
 * from, `tex` "math" or "text" for a span from a TeX font and nothing for
 * any other. A run of pieces that are one script becomes its first piece;
 * the rest are dropped.
 */
export function withScripts(pieces) {
  // Which pieces are scripts, each against the last full-size piece.
  let base = null;
  let last = null; // what the next script would follow: the base, or its script so far
  const bases = [];
  const kinds = pieces.map((piece, index) => {
    if (!piece.text.trim()) return 'blank';
    const kind = base ? scriptOf(piece, base, last) : null;
    if (kind) bases[index] = base;
    else base = piece;
    last = piece;
    return kind;
  });
  const out = [];
  for (let i = 0; i < pieces.length; i += 1) {
    const kind = kinds[i];
    if (kind !== 'sub' && kind !== 'super') {
      out.push(pieces[i]);
      continue;
    }
    // The whole script: its pieces, and any space between two of them
    // ("i, j"). A space after the last is the line's.
    let text = pieces[i].text;
    let end = i;
    for (let next = i + 1; next < pieces.length; next += 1) {
      if (kinds[next] === kind) {
        text += pieces[next].text;
        end = next;
      } else if (kinds[next] !== 'blank') break;
    }
    // On its base's line, for whoever tells lines apart by height
    // (joinTextPieces): a subscript after a superscript is not a new line.
    const { top, bottom, height } = bases[i].box;
    out.push({ ...pieces[i], text: scriptText(text, kind), box: { ...boxOf(pieces[i].box), top, bottom, height: height ?? bottom - top } });
    i = end;
    // A space before the base's other script ("x", "2", " ", "i" is how
    // x with both is read) is nobody's.
    let next = i + 1;
    while (kinds[next] === 'blank') next += 1;
    if (kinds[next] === 'sub' || kinds[next] === 'super') i = next - 1;
  }
  return out.filter((piece) => piece.text);
}

function scriptOf(piece, base, last) {
  if (!piece.tex || !base.tex || !(piece.tex === 'math' || base.tex === 'math')) return null;
  const size = sizeOf(base.span);
  if (!(size > 0) || sizeOf(piece.span) > size * SMALLER) return null;
  // On the base's line, and beginning where it or its script so far ends.
  if (piece.span.top > base.span.bottom || piece.span.bottom < base.span.top) return null;
  if (piece.box.left < base.box.left || piece.box.left - Math.max(last.box.right, base.box.right) > size * REACH) return null;
  const shift = (middle(piece.span) - middle(base.span)) / size;
  if (shift > SUB) return 'sub';
  if (shift < SUPER) return 'super';
  return null;
}
