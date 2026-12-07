// A scanned paper's PDF with the words a better eye read in it.
//
// A scan Papol holds has its pages read again by Google
// (cloudflare/src/papers/ocr.ts), and in the viewer those words are what a
// reader selects, copies and searches (ocrText.js). A downloaded PDF had
// none of that: it is the file as it was uploaded, with whatever text the
// scanner's own OCR left over the pictures. Here a copy is made that has
// Papol's words instead, so they are there in any reader.
//
// On each page that was read, the scanner's text is taken out and the
// better words are put in, each over its own ink, as text that is not
// painted (text rendering mode 3, which is how a scanner leaves its own).
// The pictures and everything else on the page are untouched, and so is
// every page that was not read. The words are placed by ocrTextContent,
// the same that places them in the viewer.
//
// What is taken out is the text the page's own content shows unpainted: a
// scanner's layer. Text that is painted stays (a stamp in a margin, a
// library's line across the foot), as does any inside a form the page
// draws, which no scanner Papol has met uses for its words.
//
// The work is pdf-lib's, which the caller hands over: it is a large
// library, loaded only when a copy is asked for (ocrPdfBytes below).

import { ocrTextContent } from './ocrText.js';

// The font the words are set in: Tesseract's "glyphless" font, pdf.ttf,
// 572 bytes (Apache License 2.0, github.com/tesseract-ocr/tesseract). It
// has one glyph, which is empty and half an em wide; every character is
// that glyph, and what each one is is told by the font's ToUnicode map.
// Text that is never painted needs no shapes, and a font inside the file
// is what every reader's selection and search can be counted on to follow.
const GLYPHLESS_TTF = 'AAEAAAAKAIAAAwAgT1MvMlbeyJQAAAEoAAAAYGNtYXAACgA0AAABkAAAAB5nbHlmFSJBJAAAAbgAAAAYaGVhZAt48WUAAACsAAAANmhoZWEMAgQCAAAA5AAAACRobXR4BAAAAAAAAYgAAAAIbG9jYQAMAAAAAAGwAAAABm1heHAABAAFAAABCAAAACBuYW1l8usW2gAAAdAAAABLcG9zdAABAAEAAAIcAAAAIAABAAAAAQAAsJRxEF8PPPUEBwgAAAAAAM+a/G4AAAAA1MOn8gAAAAAEAAgAAAAAEAACAAAAAAAAAAEAAAgA//8AAAQAAAAAAAQAAAEAAAAAAAAAAAAAAAAAAAACAAEAAAACAAQAAQAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAwAAAZAABQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAUAAQABAAAAAAAAAAAAAAAAAAAAAAAAAAAAR09PRwBAAAAAAAAB//8AAAABAAGAAAAAAAAAAAAAAAAAAAABAAAAAAAABAAAAAAAAAIAAQAAAAAAFAADAAAAAAAUAAYACgAAAAAAAAAAAAAAAAAMAAAAAQAAAAAEAAgAAAMAADEhESEEAPwACAAAAAADACoAAAADAAAABQAWAAAAAQAAAAAABQALABYAAwABBAkABQAWAAAAVgBlAHIAcwBpAG8AbgAgADEALgAwVmVyc2lvbiAxLjAAAAEAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAA=';
// Each character's advance, in parts of the font's size.
const ADVANCE = 0.5;
const FONT_TAG = 'PapolOcr';

// What each code stands for. A code is two bytes, and a character of the
// basic plane is its own code. One from beyond it (a script capital in
// mathematics) has no code of its own in two bytes: each such character a
// document uses is given one from the surrogates' range, which no
// character has, and the map says which it is.
const ASTRAL_FROM = 0xd800;
const ASTRAL_CODES = 0x800;
const code = (n) => n.toString(16).padStart(4, '0').toUpperCase();
function toUnicode(astral) {
  const given = [...astral].map(([point, at]) => {
    const high = 0xd800 + ((point - 0x10000) >> 10), low = 0xdc00 + ((point - 0x10000) & 0x3ff);
    return `<${code(at)}> <${code(high)}${code(low)}>`;
  });
  const blocks = [];
  for (let from = 0; from < given.length; from += 100) {
    const block = given.slice(from, from + 100);
    blocks.push(`${block.length} beginbfchar\n${block.join('\n')}\nendbfchar\n`);
  }
  return `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<0000> <FFFF>
endcodespacerange
2 beginbfrange
<0000> <D7FF> <0000>
<E000> <FFFF> <E000>
endbfrange
${blocks.join('')}endcmap
CMapName currentdict /CMap defineresource pop
end
end
`;
}

const bytesOf = (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

// ------------------------------------------------- the scanner's own text

const WHITE = new Set([0, 9, 10, 12, 13, 32]);
const DELIMITER = new Set([40, 41, 60, 62, 91, 93, 123, 125, 47, 37]);
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;
const SHOWS = new Set(['Tj', 'TJ', "'", '"']);
const INVISIBLE = 3;

const ascii = (bytes, from, to) => String.fromCharCode(...bytes.subarray(from, to));
const encode = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0));

/**
 * A page's content with the text it shows unpainted taken out: every
 * text-showing operator given while the text rendering mode is 3, with its
 * operands. Everything else is kept byte for byte. An operator that also
 * moves to the next line (' and ") still does that. Null when there was
 * none to take out, or the content could not be followed to its end.
 */
export function withoutUnpaintedText(bytes) {
  const out = [];
  let kept = 0; // Everything before here is written or dropped.
  let at = 0;
  let mode = 0;
  const saved = [];
  // Where the operands of the operator to come begin, and the numbers
  // among them.
  let operands = -1;
  let numbers = [];
  let depth = 0; // Inside an array or a dictionary, nothing is an operator.
  let removed = false;
  const drop = (from, to, instead = '') => {
    out.push(bytes.subarray(kept, from));
    if (instead) out.push(encode(instead));
    kept = to;
    removed = true;
  };
  const operand = (start) => { if (operands < 0) operands = start; };
  while (at < bytes.length) {
    const c = bytes[at];
    if (WHITE.has(c)) { at += 1; continue; }
    const start = at;
    if (c === 37) { // % a comment, to the line's end
      while (at < bytes.length && bytes[at] !== 10 && bytes[at] !== 13) at += 1;
      continue;
    }
    if (c === 40) { // ( a string ), which may hold strings
      let open = 1;
      at += 1;
      while (at < bytes.length && open) {
        if (bytes[at] === 92) at += 1;
        else if (bytes[at] === 40) open += 1;
        else if (bytes[at] === 41) open -= 1;
        at += 1;
      }
      if (open) return null;
      operand(start);
      continue;
    }
    if (c === 60 && bytes[at + 1] === 60) { depth += 1; at += 2; operand(start); continue; }
    if (c === 62 && bytes[at + 1] === 62) { depth -= 1; at += 2; continue; }
    if (c === 60) { // <a hex string>
      while (at < bytes.length && bytes[at] !== 62) at += 1;
      if (at >= bytes.length) return null;
      at += 1;
      operand(start);
      continue;
    }
    if (c === 91) { depth += 1; at += 1; operand(start); continue; }
    if (c === 93) { depth -= 1; at += 1; continue; }
    if (c === 62 || c === 41 || c === 123 || c === 125) return null;
    at += 1;
    while (at < bytes.length && !WHITE.has(bytes[at]) && !DELIMITER.has(bytes[at])) at += 1;
    if (c === 47) { operand(start); continue; } // /a name
    const word = ascii(bytes, start, at);
    if (depth > 0 || NUMBER.test(word) || word === 'true' || word === 'false' || word === 'null') {
      if (depth === 0 && NUMBER.test(word)) numbers.push(Number(word));
      operand(start);
      continue;
    }
    // An operator.
    if (word === 'q') saved.push(mode);
    else if (word === 'Q') mode = saved.length ? saved.pop() : mode;
    else if (word === 'Tr' && numbers.length) mode = numbers[numbers.length - 1];
    else if (SHOWS.has(word) && mode === INVISIBLE && operands >= 0) {
      // " sets the two spacings and moves on a line before it shows.
      const spacing = word === '"' && numbers.length >= 2 ? `${numbers[0]} Tw ${numbers[1]} Tc ` : '';
      drop(operands, at, word === "'" || word === '"' ? `${spacing}T*` : '');
    } else if (word === 'BI') {
      // A picture written into the content: its bytes are not content, and
      // run from ID to an EI that stands alone.
      while (at < bytes.length && !(bytes[at] === 73 && bytes[at + 1] === 68 && WHITE.has(bytes[at - 1]) && WHITE.has(bytes[at + 2]))) at += 1;
      at += 3;
      while (at < bytes.length && !(bytes[at] === 69 && bytes[at + 1] === 73 && WHITE.has(bytes[at - 1]) && (at + 2 >= bytes.length || WHITE.has(bytes[at + 2])))) at += 1;
      if (at >= bytes.length) return null;
      at += 2;
    }
    operands = -1;
    numbers = [];
  }
  if (!removed || depth !== 0) return null;
  out.push(bytes.subarray(kept));
  const whole = new Uint8Array(out.reduce((sum, part) => sum + part.length, 0));
  let to = 0;
  for (const part of out) { whole.set(part, to); to += part.length; }
  return whole;
}

// ------------------------------------------------------- the better words

// A page as pdf.js sees it at scale 1: its size, and the way from PDF
// space to it. The same as pdf.js's own PageViewport makes of a page's
// box, its turn and its unit, since the words were placed for that.
export function viewportOf({ box, rotation = 0, userUnit = 1 }) {
  const [x0, y0, x1, y1] = box;
  const turn = ((rotation % 360) + 360) % 360;
  const [a, b, c, d] = turn === 90 ? [0, 1, 1, 0] : turn === 180 ? [-1, 0, 0, 1] : turn === 270 ? [0, -1, -1, 0] : [1, 0, 0, -1];
  const centerX = (x0 + x1) / 2, centerY = (y0 + y1) / 2;
  const sideways = a === 0;
  const width = (sideways ? y1 - y0 : x1 - x0) * userUnit;
  const height = (sideways ? x1 - x0 : y1 - y0) * userUnit;
  return {
    width, height,
    transform: [
      a * userUnit, b * userUnit, c * userUnit, d * userUnit,
      width / 2 - a * userUnit * centerX - c * userUnit * centerY,
      height / 2 - b * userUnit * centerX - d * userUnit * centerY,
    ],
  };
}

const number = (n) => {
  const text = (Math.round(n * 10000) / 10000).toString();
  return text.includes('e') ? n.toFixed(4) : text;
};

// A run of text as the codes that show it. `astral` is the document's
// characters from beyond the basic plane, each with the code it was given;
// one more than there are codes for is left out.
function codesOf(text, astral) {
  const codes = [];
  for (const character of text) {
    const point = character.codePointAt(0);
    // What cannot be said in a line of text is left out, and so is half a
    // pair on its own.
    if (point < 32 && point !== 9) continue;
    if (point >= 0xd800 && point <= 0xdfff) continue;
    if (point < 0x10000) { codes.push(code(point)); continue; }
    if (!astral.has(point) && astral.size < ASTRAL_CODES) astral.set(point, ASTRAL_FROM + astral.size);
    if (astral.has(point)) codes.push(code(astral.get(point)));
  }
  return codes;
}

/**
 * One page's words as content: each item ocrTextContent places, shown
 * unpainted in the font named, stretched to reach from where it begins to
 * where it ends. Empty when the page has no words. `astral` is kept
 * across a document's pages (codesOf).
 */
export function textLayer(ocrPage, viewport, fontName, { plain, astral = new Map() } = {}) {
  // A space is shown with the word it follows, reaching to the next: one
  // run for a word and its space, as a reader that copies them expects.
  const items = [];
  for (const item of ocrTextContent(ocrPage, viewport, { plain }).items) {
    const last = items[items.length - 1];
    if (item.str === ' ' && last && !last.hasEOL) items[items.length - 1] = { ...last, str: `${last.str} `, width: last.width + item.width };
    else items.push(item);
  }
  const lines = [];
  for (const item of items) {
    const codes = codesOf(item.str, astral);
    if (!codes.length || !(item.height > 0)) continue;
    const natural = codes.length * ADVANCE * item.height;
    const stretch = item.width > 0 ? Math.max(1, (100 * item.width) / natural) : 100;
    lines.push(`${item.transform.map(number).join(' ')} Tm ${number(stretch)} Tz <${codes.join('')}> Tj`);
  }
  if (!lines.length) return '';
  return `q BT ${INVISIBLE} Tr /${fontName} 1 Tf\n${lines.join('\n')}\nET Q\n`;
}

// The font, written into the document once. What its codes stand for is
// written last, at `map`, when every page's words have been set.
function glyphlessFont(pdfLib, context, map) {
  const { PDFName, PDFString } = pdfLib;
  const file = bytesOf(GLYPHLESS_TTF);
  const fontFile = context.register(context.flateStream(file, { Length1: file.length }));
  const descriptor = context.register(context.obj({
    Type: 'FontDescriptor', FontName: 'GlyphLessFont', Flags: 5, FontBBox: [0, 0, 1000 * ADVANCE, 1000],
    ItalicAngle: 0, Ascent: 1000, Descent: -1, CapHeight: 1000, StemV: 80, FontFile2: fontFile,
  }));
  // Every character is the font's one glyph.
  const everyGlyph = new Uint8Array(2 * 65536);
  for (let i = 1; i < everyGlyph.length; i += 2) everyGlyph[i] = 1;
  const system = context.obj({ Supplement: 0 });
  system.set(PDFName.of('Registry'), PDFString.of('Adobe'));
  system.set(PDFName.of('Ordering'), PDFString.of('Identity'));
  const descendant = context.register(context.obj({
    Type: 'Font', Subtype: 'CIDFontType2', BaseFont: 'GlyphLessFont', CIDSystemInfo: system,
    FontDescriptor: descriptor, DW: 1000 * ADVANCE, CIDToGIDMap: context.register(context.flateStream(everyGlyph)),
  }));
  return context.register(context.obj({
    Type: 'Font', Subtype: 'Type0', BaseFont: 'GlyphLessFont', Encoding: 'Identity-H',
    DescendantFonts: [descendant], ToUnicode: map,
  }));
}

// The page's box as pdf.js takes it: the crop box where it lies in the
// media box, and has a size.
function viewOf(page) {
  const media = page.getMediaBox(), crop = page.getCropBox();
  const box = [
    Math.max(media.x, crop.x), Math.max(media.y, crop.y),
    Math.min(media.x + media.width, crop.x + crop.width), Math.min(media.y + media.height, crop.y + crop.height),
  ];
  return box[2] > box[0] && box[3] > box[1] ? box : [media.x, media.y, media.x + media.width, media.y + media.height];
}

// The streams a page's content is written in, in order, each with the
// reference that names it. Null when one is not a stream.
function contentOf(pdfLib, page) {
  const { PDFArray, PDFName, PDFRef, PDFStream } = pdfLib;
  const { context } = page.doc;
  const given = page.node.get(PDFName.of('Contents'));
  if (!given) return [];
  const found = context.lookup(given);
  const entries = found instanceof PDFArray ? found.asArray() : [given];
  const streams = entries.map((entry) => ({ ref: entry instanceof PDFRef ? entry : null, stream: context.lookup(entry) }));
  return streams.every(({ stream }) => stream instanceof PDFStream) ? streams : null;
}

function decoded(pdfLib, stream) {
  const { PDFRawStream, decodePDFRawStream } = pdfLib;
  if (stream instanceof PDFRawStream) return decodePDFRawStream(stream).decode();
  return stream.getUnencodedContents();
}

// Take the scanner's text out of a page's content. The content is one
// stream afterwards: the state it is followed by (the rendering mode, what
// q saved) runs on from one stream into the next. A page whose content
// cannot be read keeps it as it is, and has both texts.
function takeOutScannerText(pdfLib, page, replaced) {
  const { PDFName } = pdfLib;
  const { context } = page.doc;
  let streams;
  let whole;
  try {
    streams = contentOf(pdfLib, page);
    if (!streams?.length) return;
    const parts = streams.map(({ stream }) => decoded(pdfLib, stream));
    whole = new Uint8Array(parts.reduce((sum, part) => sum + part.length + 1, 0));
    let at = 0;
    for (const part of parts) { whole.set(part, at); at += part.length; whole[at] = 10; at += 1; }
  } catch {
    return;
  }
  const without = withoutUnpaintedText(whole);
  if (!without) return;
  page.node.set(PDFName.of('Contents'), context.register(context.flateStream(without)));
  for (const { ref } of streams) if (ref) replaced.add(ref);
}

/**
 * The PDF in `bytes` with the words kept for its scanned pages in it.
 * `pages` are those pages as they are kept ({ number, lines, turned? });
 * `pdfLib` is the pdf-lib module, and `plain` reads a formula's LaTeX as
 * text (analyzer/src/rules/latex.ts). Answers the new file's bytes.
 * Throws when the PDF cannot be opened (one locked with a password).
 */
export async function pdfWithOcrText(pdfLib, bytes, pages, { plain } = {}) {
  const { PDFDocument, PDFName, PDFRef } = pdfLib;
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const { context } = doc;
  const pdfPages = doc.getPages();
  let font = null;
  const map = context.nextRef();
  const astral = new Map();
  const replaced = new Set();
  for (const ocrPage of pages) {
    const page = pdfPages[ocrPage.number - 1];
    if (!page || !ocrPage.lines?.some((line) => line.words?.length)) continue;
    const userUnit = page.node.lookup(PDFName.of('UserUnit'))?.asNumber?.() || 1;
    const viewport = viewportOf({ box: viewOf(page), rotation: page.getRotation().angle, userUnit });
    takeOutScannerText(pdfLib, page, replaced);
    // Set round what is there (q … Q), so nothing it left set reaches the
    // words; and the font goes among the page's own.
    page.node.normalize();
    font ??= glyphlessFont(pdfLib, context, map);
    const name = page.node.newFontDictionary(FONT_TAG, font);
    const layer = textLayer(ocrPage, viewport, name.asString().slice(1), { plain, astral });
    if (layer) page.node.addContentStream(context.register(context.flateStream(layer)));
  }
  if (font) context.assign(map, context.flateStream(toUnicode(astral)));
  // The content that was replaced goes, unless a page still draws from it.
  const inUse = new Set();
  for (const page of pdfPages) {
    const given = page.node.get(PDFName.of('Contents'));
    const found = given && context.lookup(given);
    for (const entry of found?.asArray?.() ?? [given]) if (entry instanceof PDFRef) inUse.add(entry);
  }
  for (const ref of replaced) if (!inUse.has(ref)) context.delete(ref);
  return doc.save();
}

/**
 * The same, for an app: pdf-lib and the reading of formulas are fetched
 * when a copy is first asked for. `ocr` is the kept file, or its pages.
 */
export async function ocrPdfBytes(bytes, ocr) {
  const [pdfLib, { plain }] = await Promise.all([import('pdf-lib'), import('../analyzer/src/rules/latex.ts')]);
  return pdfWithOcrText(pdfLib, bytes, Array.isArray(ocr) ? ocr : ocr?.pages ?? [], { plain });
}
