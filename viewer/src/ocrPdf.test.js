import test from 'node:test';
import assert from 'node:assert/strict';
import * as pdfLib from 'pdf-lib';
import { pdfWithOcrText, textLayer, viewportOf, withoutUnpaintedText } from '../../shared/ocrPdf.js';

const bytes = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0));
const text = (found) => (found ? String.fromCharCode(...found) : found);

test('the text a scanner left unpainted is taken out, and nothing else', () => {
  const content = 'q 612 0 0 792 0 0 cm /Im Do Q\nBT /F1 10 Tf 3 Tr 72 700 Td (Smokc riscs) Tj 0 -12 Td [(fr0m) -20 (cvery)] TJ ET\nBT 0 Tr 72 40 Td (Downloaded from a library) Tj ET\n';
  assert.equal(
    text(withoutUnpaintedText(bytes(content))),
    'q 612 0 0 792 0 0 cm /Im Do Q\nBT /F1 10 Tf 3 Tr 72 700 Td  0 -12 Td  ET\nBT 0 Tr 72 40 Td (Downloaded from a library) Tj ET\n',
  );
});

test('content with no unpainted text is left alone', () => {
  assert.equal(withoutUnpaintedText(bytes('BT /F1 10 Tf 72 700 Td (Painted) Tj ET')), null);
  assert.equal(withoutUnpaintedText(bytes('q 1 0 0 1 0 0 cm /Im Do Q')), null);
});

test('the rendering mode is what q saved once Q gives it back', () => {
  const content = 'BT /F1 10 Tf q 3 Tr (hidden) Tj Q (shown) Tj 3 Tr q 0 Tr (shown too) Tj Q (hidden too) Tj ET';
  assert.equal(text(withoutUnpaintedText(bytes(content))), 'BT /F1 10 Tf q 3 Tr  Q (shown) Tj 3 Tr q 0 Tr (shown too) Tj Q  ET');
});

test("an operator that moves on a line before it shows still moves on", () => {
  assert.equal(text(withoutUnpaintedText(bytes("BT 3 Tr (a) ' 2 1 (b) \" ET"))), 'BT 3 Tr T* 2 Tw 1 Tc T* ET');
});

test('a string may hold what looks like an operator, and a picture bytes that do', () => {
  const content = 'BT 3 Tr (a \\) Tj \\( (nested Tj) b) Tj <54 6A> Tj ET BI /W 1 /H 1 /BPC 8 /CS /G ID \x00 Tj\x28 EI BT 0 Tr (kept) Tj ET';
  assert.equal(text(withoutUnpaintedText(bytes(content))), 'BT 3 Tr   ET BI /W 1 /H 1 /BPC 8 /CS /G ID \x00 Tj\x28 EI BT 0 Tr (kept) Tj ET');
});

test('content that cannot be followed to its end is left alone', () => {
  assert.equal(withoutUnpaintedText(bytes('BT 3 Tr (never closed Tj ET')), null);
});

test('a page is seen as pdf.js sees it, whichever way it is turned', async () => {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const { PDFDocument, PDFName } = pdfLib;
  const cases = [];
  for (const rotation of [0, 90, 180, 270]) {
    for (const box of [[0, 0, 612, 792], [20, 30, 500, 700]]) {
      for (const userUnit of [1, 2]) cases.push({ box, rotation, userUnit });
    }
  }
  const made = await PDFDocument.create();
  for (const { box, rotation, userUnit } of cases) {
    const page = made.addPage([612, 792]);
    page.setCropBox(box[0], box[1], box[2] - box[0], box[3] - box[1]);
    page.node.set(PDFName.of('Rotate'), made.context.obj(rotation));
    page.node.set(PDFName.of('UserUnit'), made.context.obj(userUnit));
  }
  const doc = await pdfjs.getDocument({ data: await made.save(), verbosity: 0 }).promise;
  for (const [index, given] of cases.entries()) {
    const theirs = (await doc.getPage(index + 1)).getViewport({ scale: 1 });
    const ours = viewportOf(given);
    assert.deepEqual([ours.width, ours.height, ...ours.transform], [theirs.width, theirs.height, ...theirs.transform], JSON.stringify(given));
  }
});

test('a word is stretched from where it begins to where it ends', () => {
  const layer = textLayer(
    { lines: [{ box: [0.1, 0.2, 0.9, 0.2 + 7 / 792], words: [['Smoke', 0.1, 0.2]] }] },
    { width: 612, height: 792, transform: [1, 0, 0, -1, 0, 792] },
    'F9',
  );
  // "Smoke" has a capital and no tail: the box is 0.7 of the size, 10.
  // Five characters at half an em each are 25 wide, and the word is 61.2.
  assert.equal(layer, 'q BT 3 Tr /F9 1 Tf\n10 0 0 10 61.2 626.6 Tm 244.8 Tz <0053006D006F006B0065> Tj\nET Q\n');
});

// A scan of two pages: the first has the scanner's misread words over its
// picture, unpainted, and a library's stamp, painted; the second is not
// read again.
async function scan() {
  const { PDFDocument, PDFName, StandardFonts } = pdfLib;
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = (content, rotation) => {
    const added = doc.addPage([612, 792]);
    added.node.set(PDFName.of('Resources'), doc.context.obj({ Font: { F1: font.ref } }));
    added.node.set(PDFName.of('Contents'), doc.context.register(doc.context.stream(content)));
    if (rotation) added.node.set(PDFName.of('Rotate'), doc.context.obj(rotation));
  };
  page('q 0.9 g 0 0 612 792 re f Q\nBT /F1 10 Tf 3 Tr 72 700 Td (Smokc riscs fr0m cvery flre) Tj ET\nBT /F1 8 Tf 0 Tr 72 40 Td (Downloaded from a library) Tj ET\n');
  page('BT /F1 10 Tf 3 Tr 72 700 Td (Left as it is) Tj ET\n');
  page('BT /F1 10 Tf 3 Tr 72 700 Td (Sideways, misread) Tj ET\n', 90);
  return doc.save();
}

async function textOf(pdf) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: pdf.slice(), verbosity: 0 }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n += 1) {
    const page = await doc.getPage(n);
    const viewport = page.getViewport({ scale: 1 });
    const { items } = await page.getTextContent();
    pages.push(items.filter((item) => item.str).map((item) => {
      // Where the item begins as the page is seen, and how far it runs.
      const [a, b, c, d, e, f] = viewport.transform;
      const [px, py] = [item.transform[4], item.transform[5]];
      return { str: item.str, x: a * px + c * py + e, y: b * px + d * py + f, width: item.width };
    }));
  }
  return pages;
}

const WORDS = {
  number: 1,
  lines: [{
    box: [0.1, 0.1, 0.5, 0.1 + 7 / 792],
    words: [['Smoke', 0.1, 0.16], ['rises', 0.17, 0.22], ['from', 0.23, 0.28], ['every', 0.29, 0.35], ['fire', 0.36, 0.4, 1], ['.', 0.4, 0.405]],
  }, {
    box: [0.1, 0.13, 0.5, 0.13 + 7 / 792],
    words: [['Γ', 0.1, 0.12], ['⊢', 0.13, 0.15], ['𝒜', 0.16, 0.18]],
  }],
};

test('a scan is given the better words in place of the scanner\'s, where they are printed', async () => {
  const made = await pdfWithOcrText(pdfLib, await scan(), [WORDS]);
  const [first, second, third] = await textOf(made);
  const said = first.map((item) => item.str).join('');
  assert.match(said, /Smoke rises from every fire\./);
  assert.match(said, /Γ ⊢ 𝒜/, 'letters beyond Latin, and beyond the basic plane, are themselves');
  assert.doesNotMatch(said, /Smokc/, "the scanner's words are gone");
  assert.match(said, /Downloaded from a library/, 'what was painted stays');
  const smoke = first.find((item) => item.str.startsWith('Smoke'));
  assert.ok(Math.abs(smoke.x - 0.1 * 612) < 0.5, `begins where its ink does: ${smoke.x}`);
  // The line has a capital and a tail: its box is 0.91 of its size, and
  // the tail hangs 0.21 of it under the baseline.
  assert.ok(Math.abs(smoke.y - (0.1 * 792 + 7 - 0.21 * (7 / 0.91))) < 0.5, `sits on its line: ${smoke.y}`);
  const fire = first.find((item) => item.str.includes('fire'));
  assert.ok(Math.abs(fire.x + fire.width - 0.405 * 612) < 1.5, `ends where its ink does: ${fire.x + fire.width}`);
  assert.equal(second.map((item) => item.str).join(''), 'Left as it is', 'a page not read again is as it was');
  assert.equal(third.map((item) => item.str).join(''), 'Sideways, misread');
});

test('a page set on its side has its words where the reader sees them', async () => {
  const made = await pdfWithOcrText(pdfLib, await scan(), [{ ...WORDS, number: 3 }]);
  const [, , third] = await textOf(made);
  assert.doesNotMatch(third.map((item) => item.str).join(''), /misread/);
  // The page is seen 792 wide and 612 tall, and the boxes are parts of that.
  const smoke = third.find((item) => item.str.startsWith('Smoke'));
  assert.ok(Math.abs(smoke.x - 0.1 * 792) < 0.5, `${smoke.x}`);
  const tall = 7 * (612 / 792);
  assert.ok(Math.abs(smoke.y - (0.1 * 612 + tall - 0.21 * (tall / 0.91))) < 0.5, `${smoke.y}`);
});

test('the copy is the same paper otherwise: its pages, and nothing left of what was replaced', async () => {
  const original = await scan();
  const made = await pdfWithOcrText(pdfLib, original, [WORDS]);
  const doc = await pdfLib.PDFDocument.load(made);
  assert.equal(doc.getPageCount(), 3);
  assert.ok(!Buffer.from(made).toString('latin1').includes('Smokc'), "the scanner's words are not kept in the file");
  // Made twice, it is made the same.
  assert.deepEqual(Buffer.from(await pdfWithOcrText(pdfLib, original, [WORDS])), Buffer.from(made));
});
