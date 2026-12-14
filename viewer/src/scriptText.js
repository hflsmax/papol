// Subscripts and superscripts of a selection, written as such.
//
// A PDF has no subscripts, only a smaller "2" set a little lower than the
// "r" before it, and copied text gave "r2". Each span of a page's text is
// remembered with its type's size and the height of its baseline, as the
// PDF sets them (`spanType`, filled where the text layer is built): a piece
// of smaller type, on a lower or higher baseline than the full-size piece
// it follows, is that piece's subscript or superscript.
//
// Only in mathematics: a raised number after a word is a footnote's, and
// "1st" is prose. One of the two pieces has to be from a mathematics font
// (texText.js marks those spans). The digit under a letter is usually from
// the text font, and so is the "max" a subscript hangs from. A lowered
// piece is a subscript between two of TeX's text fonts as well, and after
// a piece in its own font.

/** Each text-layer span's type: `{ baseline, size, font }`, in the layer's pixels, the baseline measured downward, the font by pdf.js's name for it. */
export const spanType = new WeakMap();

// How much smaller than its base a script is at most, and how far below or
// above the base's baseline its own is, in the base's size. TeX lowers a
// subscript by 0.15 of the size at least and raises a superscript by 0.36.
const SMALLER = 0.88;
const SUB = 0.07;
const SUPER = -0.15;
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

/**
 * The selection's pieces with each script written as one. A piece is
 * `{ text, box, span, type, tex }`: `span` the box of its whole span, `type`
 * that span's (spanType), `tex` "math" for a span from a mathematics font. A run of pieces that are one script becomes its first piece;
 * the rest are dropped.
 */
export function withScripts(pieces) {
  // Which pieces are scripts, each against the last full-size piece.
  let base = null;
  let last = null; // what the next script would follow: the base, or its script so far
  let lastKind = null; // and which script that is, where it is one
  const bases = [];
  const kinds = [];
  pieces.forEach((piece, index) => {
    if (!piece.text.trim()) {
      kinds[index] = 'blank';
      return;
    }
    let kind = base ? scriptOf(piece, base, last) : null;
    // A script's own script ("d" raised, "model" under it) is neither by
    // the base's measure: it goes on with the script it hangs from.
    if (!kind && lastKind && piece.type && last.type
      && piece.type.size <= last.type.size * 1.02 && piece.type.size <= base.type.size * SMALLER
      && follows(piece, base, last)) kind = lastKind;
    if (kind) bases[index] = base;
    else base = piece;
    last = piece;
    lastKind = kind;
    kinds[index] = kind;
  });
  const out = [];
  for (let i = 0; i < pieces.length; i += 1) {
    const kind = kinds[i];
    if (kind !== 'sub' && kind !== 'super') {
      // A space before a script is nobody's: the sliver TeX leaves after a
      // slanted letter, which pdf.js reads as one ("W", " ", "O").
      let next = i;
      while (kinds[next] === 'blank') next += 1;
      if (kind !== 'blank' || (kinds[next] !== 'sub' && kinds[next] !== 'super')) out.push(pieces[i]);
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
    // It also begins where its base ends: the sliver TeX leaves after a
    // slanted letter is not a space.
    const { top, bottom, height, right } = bases[i].box;
    const own = boxOf(pieces[i].box);
    out.push({
      ...pieces[i],
      text: scriptText(text, kind),
      box: { ...own, left: Math.min(own.left, right), top, bottom, height: height ?? bottom - top },
    });
    i = end;
  }
  return out.filter((piece) => piece.text);
}

// Whether a piece begins where its base, or the base's script so far, ends.
function follows(piece, base, last) {
  const reach = (base.span.bottom - base.span.top) * REACH;
  return piece.box.left >= base.box.left - 1 && piece.box.left - Math.max(last.box.right, base.box.right) <= reach;
}

function scriptOf(piece, base, last) {
  const math = piece.tex === 'math' || base.tex === 'math';
  if (!piece.type || !base.type) return null;
  // Without mathematics on either side, only a subscript, in TeX's own type
  // ("head" and a lowered "1") or in its base's font (a typewriter "e" and
  // its "1"): nothing in prose is lowered.
  if (!math && !(piece.tex && base.tex) && !(piece.type.font && piece.type.font === base.type.font)) return null;
  if (!(base.type.size > 0)) return null;
  if (piece.type.size > base.type.size * SMALLER) return null;
  if (!follows(piece, base, last)) return null;
  const drop = (piece.type.baseline - base.type.baseline) / base.type.size;
  // Further than a line away is another line.
  if (Math.abs(drop) > 1) return null;
  if (drop > SUB) return 'sub';
  if (drop < SUPER && math) return 'super';
  return null;
}
