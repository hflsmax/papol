// A scanned page's text, as a better eye read it, in the shape pdf.js gives
// a page's own text.
//
// A scan's own text layer is whatever the scanner's OCR left over the
// picture: letters misread, words a size off their line, or nothing at all.
// A library paper that is a scan has its pages read again by Google
// (cloudflare/src/papers/ocr.ts), and the rules already read it from those
// words (analyzer/src/rules/ocr.ts). Here the same words become what a
// reader selects, copies and searches: one text item for each word, placed
// in its own box on the page, in place of the PDF's items. Everything after
// that is unchanged, since pdf.js's TextLayer and its find controller are
// handed items and never ask where they came from.
//
// A downloaded copy of the PDF is given the same items, as text in the
// file itself (ocrPdf.js), which is why this is shared and not the viewer's.

// A text face's proportions, near enough for Times and its kin, and which
// letters reach up or hang down: a line's box is drawn round its ink, so
// its size and baseline are worked back from what it spells (as
// analyzer/src/rules/ocr.ts works them, for the same boxes).
const ASCENT = 0.7;
const X_HEIGHT = 0.46;
const DESCENT = 0.21;
const TALL = /[A-Z0-9bdfhklt()[\]{}|/!?'"]/;
const TAILED = /[gjpqy()[\]{}|,;Q]/;
// How much taller than the text a line with a formula is to be a tall one,
// and how far under its middle, in the text's size, its words then sit.
const TALL_LINE = 1.6;
const MIDDLE = 0.3;

export const OCR_TEXT_FONT = 'papol-ocr';
const STYLES = Object.freeze({
  [OCR_TEXT_FONT]: Object.freeze({ fontFamily: 'serif', ascent: 0.89, descent: -0.22, vertical: false }),
});

// A formula is one word, its text LaTeX, and says where it reaches down the
// page with a fifth and sixth entry.
const isFormula = (word) => word.length >= 6;

const multiply = (m, n) => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

const inverse = (m) => {
  const d = m[0] * m[3] - m[1] * m[2];
  return [
    m[3] / d, -m[1] / d, -m[2] / d, m[0] / d,
    (m[2] * m[5] - m[4] * m[3]) / d,
    (m[4] * m[1] - m[5] * m[0]) / d,
  ];
};

// A page printed sideways is read turned upright, its boxes fractions of
// the page so turned. This is the way back: a point of the upright page, in
// its own pixels from its top-left, as a point of the page as it is.
function upright(turned, width, height) {
  if (turned === 'left') return { width: height, height: width, back: [0, -1, 1, 0, 0, height] };
  if (turned === 'right') return { width: height, height: width, back: [0, 1, -1, 0, width, 0] };
  if (turned === 'down') return { width, height, back: [-1, 0, 0, -1, width, height] };
  return { width, height, back: [1, 0, 0, 1, 0, 0] };
}

function lineSize(line, height, plain) {
  const text = line.words.map((word) => (isFormula(word) ? plain(word[0]) : word[0])).join('');
  const above = TALL.test(text) ? ASCENT : X_HEIGHT;
  const below = TAILED.test(text) ? DESCENT : 0;
  return { size: Math.max(0, (line.box[3] - line.box[1]) * height) / (above + below), below };
}

const median = (numbers) => {
  const sorted = numbers.filter((n) => n > 0).sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
};

/**
 * One page's words (`ocrPage`: { lines: [{ box, words }], turned? }) as
 * pdf.js text content: { items, styles, lang }.
 *
 * `viewport` is the page's at scale 1: its size, and its transform from PDF
 * space, which the items' transforms are given in. `plain` reads a
 * formula's LaTeX as text (analyzer/src/rules/latex.ts), and `normalize`
 * is pdf.js's normalizeUnicode, so the spans hold what search counts in.
 *
 * Words run together with no space between (a word and its comma, a
 * bracketed number) are one item, so a double click takes a word as it
 * does in any text; a space is an item of its own, as pdf.js makes it, and
 * a line's last item says the line ends.
 */
export function ocrTextContent(ocrPage, viewport, { plain = (s) => s, normalize = (s) => s } = {}) {
  const page = upright(ocrPage?.turned, viewport.width, viewport.height);
  const toPdf = multiply(inverse(viewport.transform), page.back);
  const lines = (ocrPage?.lines || [])
    .map((line) => ({ ...line, words: (line.words || []).filter((word) => word[0] && word[2] > word[1]) }))
    .filter((line) => line.words.length && line.box?.[3] > line.box[1]);
  // A formula's box says nothing of the size its line is set in: such a
  // line takes the size of the page's text.
  const body = median(lines.filter((line) => !line.words.some(isFormula)).map((line) => lineSize(line, page.height, plain).size));
  const items = [];
  for (const line of lines) {
    const read = lineSize(line, page.height, plain);
    const formal = line.words.some(isFormula);
    const size = (formal && body) || read.size;
    if (!(size > 0)) continue;
    const top = line.box[1] * page.height;
    const bottom = line.box[3] * page.height;
    const tall = formal && bottom - top > TALL_LINE * size;
    const baseline = tall ? (top + bottom) / 2 + MIDDLE * size : bottom - read.below * size;
    const place = (str, x0, x1) => ({
      str,
      dir: 'ltr',
      width: Math.max(0, x1 - x0),
      height: size,
      transform: multiply(toPdf, [size, 0, 0, -size, x0, baseline]),
      fontName: OCR_TEXT_FONT,
      hasEOL: false,
    });
    const first = items.length;
    let piece = null;
    const close = () => {
      if (!piece) return;
      const str = normalize(piece.text);
      if (str) items.push(place(str, piece.x0, piece.x1));
      piece = null;
    };
    line.words.forEach((word, n) => {
      const formula = isFormula(word);
      const text = formula ? plain(word[0]) || '·' : word[0];
      const x0 = word[1] * page.width;
      const x1 = word[2] * page.width;
      if (formula) close();
      if (piece) {
        piece.text += text;
        piece.x1 = Math.max(piece.x1, x1);
      } else {
        piece = { text, x0, x1 };
      }
      const next = line.words[n + 1];
      const glued = Boolean(word[3]) && next;
      if (formula || !glued || isFormula(next)) {
        const end = piece.x1;
        close();
        // The space reaches from this word's end to the next one's start.
        if (next && !word[3]) items.push(place(' ', end, Math.max(end, next[1] * page.width)));
      }
    });
    close();
    if (items.length > first) items[items.length - 1].hasEOL = true;
  }
  return { items, styles: STYLES, lang: null };
}

/**
 * The pages whose text is to come from the words kept for a scan: `ocr` is
 * the kept file, `scanned` the pages the rules took for scans. A page that
 * is no scan keeps its own text, and so does one nothing was read from.
 * Null when there is none.
 */
export function ocrTextPages(ocr, scanned) {
  const scans = new Set(scanned || []);
  const pages = new Map();
  for (const page of ocr?.pages || []) {
    if (scans.has(page.number) && page.lines?.some((line) => line.words?.length)) pages.set(page.number, page);
  }
  return pages.size ? pages : null;
}

/**
 * The document as search is to read it: a scanned page's text is its kept
 * words, and every other page's its own. Only what pdf.js's find
 * controller and pdfSearch.js ask of a document is here.
 */
export function withOcrText(doc, pages, helpers) {
  if (!pages?.size) return doc;
  return {
    numPages: doc.numPages,
    async getPage(number) {
      const page = await doc.getPage(number);
      const ocrPage = pages.get(number);
      if (!ocrPage) return page;
      return {
        view: page.view,
        getTextContent: async () => ocrTextContent(ocrPage, page.getViewport({ scale: 1 }), helpers),
      };
    },
  };
}
