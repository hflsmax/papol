// Where each character of a text item begins, across the item's width.
//
// pdf.js hands a page's text over a line at a time: the words, and how
// wide the whole line is printed, but not where each letter falls. Sharing
// the width out evenly between the characters puts a mark over "ill" as
// wide as one over "mow", and by the end of a line of proportional type a
// box sits a few characters from its words. So the line is measured as the
// page's text layer sets it, in the browser's own font of the same family
// (`serif`, `sans-serif`, `monospace`), and fitted to the printed width.
//
// A justified line is wider than its letters by what was added to its
// spaces, and only to them. Where the letters as measured leave a
// believable space, the letters keep their measure and the spaces take
// up the rest; otherwise the printed font is simply wider or narrower
// than the browser's, and every character is scaled alike.

const SIZE = 100;
const SPACE = /[  ]/u;
// A space as printed, against the font's own: closer than this and a
// justified line is tight, wider and it is spread.
const TIGHTEST = 0.5;
const WIDEST = 5;

let context;
const canvasMeasure = (text, family) => {
  if (context === undefined) {
    try {
      const canvas = typeof OffscreenCanvas === 'function'
        ? new OffscreenCanvas(1, 1)
        : globalThis.document?.createElement('canvas');
      context = canvas?.getContext('2d') ?? null;
    } catch { context = null; }
  }
  if (!context) return null;
  context.font = `${SIZE}px ${family}`;
  return context.measureText(text).width;
};

let measure = canvasMeasure;
let measured = new WeakMap();

/** Measure text another way: `(text, family) => width at 100px`, or null where it cannot be. For tests. */
export function measureTextWith(other) {
  measure = other ?? canvasMeasure;
  measured = new WeakMap();
}

/**
 * The edges of an item's characters, as fractions of its width: one for
 * each character's left edge and a last for the right edge of the item,
 * from 0 to 1. Null where text cannot be measured here (no canvas), or
 * the item has no width to share.
 */
export function glyphEdges(item, family) {
  const text = item?.str;
  if (typeof text !== 'string' || !text.length || !Array.isArray(item.transform) || !(item.width > 0)) return null;
  const font = family || 'sans-serif';
  const kept = measured.get(item);
  if (kept && kept.font === font) return kept.edges;
  const edges = edgesOf(text, font, item.width / (Math.hypot(item.transform[0], item.transform[1]) || 1));
  measured.set(item, { font, edges });
  return edges;
}

// `width` is the item's printed width in ems.
function edgesOf(text, family, width) {
  // Each prefix measured whole, so a kern or a ligature is where the font puts it.
  const upTo = [0];
  for (let end = 1; end <= text.length; end += 1) {
    const wide = measure(text.slice(0, end), family);
    if (typeof wide !== 'number' || !Number.isFinite(wide)) return null;
    upTo.push(Math.max(upTo[end - 1], wide / SIZE));
  }
  let letters = 0;
  let spaces = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (SPACE.test(text[i])) spaces += upTo[i + 1] - upTo[i];
    else letters += upTo[i + 1] - upTo[i];
  }
  if (!(letters + spaces > 0)) return null;
  const spread = spaces > 0 ? (width - letters) / spaces : 0;
  const stretched = spread >= TIGHTEST && spread <= WIDEST;
  const all = width / (letters + spaces);
  const edges = [0];
  for (let i = 0; i < text.length; i += 1) {
    const advance = upTo[i + 1] - upTo[i];
    const scale = stretched ? (SPACE.test(text[i]) ? spread : 1) : all;
    edges.push(edges[i] + (advance * scale) / width);
  }
  // Rounding aside, the last edge is the item's own.
  const end = edges[text.length];
  return end > 0 ? edges.map((edge) => edge / end) : null;
}
