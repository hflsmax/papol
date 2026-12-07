import test from 'node:test';
import assert from 'node:assert/strict';
import { ocrTextContent, ocrTextPages, withOcrText, OCR_TEXT_FONT } from '../../shared/ocrText.js';
import { itemLayout, itemTops } from './pdfSearch.js';

// A letter page's viewport at scale 1: PDF space runs up from the bottom.
const viewport = { width: 612, height: 792, transform: [1, 0, 0, -1, 0, 792] };
// Where pdf.js's TextLayer puts an item: its viewport's transform over the
// item's own.
const placed = (item, view = viewport) => {
  const [a, b, c, d, e, f] = view.transform;
  const t = item.transform;
  return {
    angle: Math.round((Math.atan2(b * t[0] + d * t[1], a * t[0] + c * t[1]) * 180) / Math.PI),
    x: a * t[4] + c * t[5] + e,
    y: b * t[4] + d * t[5] + f,
  };
};
const near = (actual, expected, message) => assert.ok(Math.abs(actual - expected) < 1e-6, `${message}: ${actual} is not ${expected}`);

const line = (words, box = [0.1, 0.2, 0.9, 0.21]) => ({ box, words });

test('a line is its words, the spaces between them, and its end', () => {
  const { items, styles } = ocrTextContent({
    number: 1,
    lines: [line([['Type', 0.1, 0.2], ['safety', 0.22, 0.3]]), line([['holds', 0.1, 0.18]], [0.1, 0.22, 0.9, 0.23])],
  }, viewport);
  assert.deepEqual(items.map((item) => [item.str, item.hasEOL]), [
    ['Type', false], [' ', false], ['safety', true], ['holds', true],
  ]);
  assert.ok(styles[OCR_TEXT_FONT]);
  assert.ok(items.every((item) => item.fontName === OCR_TEXT_FONT && item.dir === 'ltr'));
  // Each word is as wide as its box, and the space fills the gap.
  near(items[0].width, 0.1 * 612, 'word width');
  near(items[1].width, 0.02 * 612, 'space width');
  near(placed(items[2]).x, 0.22 * 612, 'second word starts at its box');
  // Search counts the same items: one span each.
  assert.deepEqual(itemLayout(items).map((entry) => entry.start), [0, 4, 5, 11]);
});

test('a word sits on the baseline its line\'s box implies', () => {
  // "Type": tall letters and a tail, so the box holds ascent and descent.
  const { items } = ocrTextContent({ lines: [line([['Type', 0.1, 0.2]], [0.1, 0.5, 0.2, 0.5 + 9.1 / 792])] }, viewport);
  near(items[0].height, 10, 'size');
  near(placed(items[0]).y, 0.5 * 792 + 9.1 - 2.1, 'baseline');
  assert.equal(placed(items[0]).angle, 0);
  // And search knows how far down the page it is.
  const [top] = itemTops(items, [0, 0, 612, 792]);
  assert.ok(top > 0.49 && top < 0.51);
});

test('words glued to each other are one item', () => {
  const { items } = ocrTextContent({
    lines: [line([['[', 0.1, 0.11, 1], ['12', 0.11, 0.13, 1], [']', 0.13, 0.14], ['Milner', 0.15, 0.22, 1], [',', 0.22, 0.225]])],
  }, viewport);
  assert.deepEqual(items.map((item) => item.str), ['[12]', ' ', 'Milner,']);
  near(items[0].width, 0.04 * 612, 'glued width');
});

test('a formula is read as text and stands alone', () => {
  const { items } = ocrTextContent({
    lines: [line([['where', 0.1, 0.16], ['\\alpha', 0.17, 0.19, 0, 0.2, 0.21], ['holds', 0.2, 0.26]])],
  }, viewport, { plain: (latex) => latex.replace('\\alpha', 'α') });
  assert.deepEqual(items.map((item) => item.str), ['where', ' ', 'α', ' ', 'holds']);
});

test('the text is normalized as pdf.js normalizes a page\'s', () => {
  const { items } = ocrTextContent({ lines: [line([['ﬁnd', 0.1, 0.16]])] }, viewport, { normalize: (s) => s.replace('ﬁ', 'fi') });
  assert.equal(items[0].str, 'find');
});

test('a page read turned upright has its words laid sideways', () => {
  // Turned left: the upright page's left edge is the paper's bottom, and
  // its words read up the paper.
  const left = ocrTextContent({ turned: 'left', lines: [line([['Table', 0.25, 0.35]], [0.25, 0.5, 0.35, 0.51])] }, viewport);
  const at = placed(left.items[0]);
  assert.equal(at.angle, -90);
  near(at.y, 792 * (1 - 0.25), 'a quarter along the upright page is a quarter up the paper');
  assert.ok(at.x > 0.5 * 612 && at.x < 0.52 * 612);
  near(left.items[0].width, 0.1 * 792, 'as wide as its share of the paper\'s height');

  const right = placed(ocrTextContent({ turned: 'right', lines: [line([['Table', 0.25, 0.35]], [0.25, 0.5, 0.35, 0.51])] }, viewport).items[0]);
  assert.equal(right.angle, 90);
  near(right.y, 792 * 0.25, 'reads down the paper');

  const down = placed(ocrTextContent({ turned: 'down', lines: [line([['Table', 0.25, 0.35]], [0.25, 0.5, 0.35, 0.51])] }, viewport).items[0]);
  assert.equal(Math.abs(down.angle), 180);
  near(down.x, 612 * 0.75, 'reads back across the paper');
});

test('a page the PDF itself turns is still placed by what is shown', () => {
  // /Rotate 90: pdf.js's viewport for it, 792 wide and 612 tall.
  const rotated = { width: 792, height: 612, transform: [0, 1, 1, 0, 0, 0] };
  const { items } = ocrTextContent({ lines: [line([['Type', 0.5, 0.6]], [0.5, 0.25, 0.6, 0.26])] }, rotated);
  const at = placed(items[0], rotated);
  near(at.x, 0.5 * 792, 'x');
  assert.ok(at.y > 0.25 * 612 && at.y <= 0.26 * 612 + 1e-9);
});

test('only the scans words were kept for take them', () => {
  const ocr = { pages: [{ number: 1, lines: [line([['a', 0, 1]])] }, { number: 2, lines: [] }, { number: 3, lines: [line([['b', 0, 1]])] }] };
  assert.deepEqual([...ocrTextPages(ocr, [1, 2]).keys()], [1]);
  assert.equal(ocrTextPages(ocr, []), null);
  assert.equal(ocrTextPages(null, [1]), null);
});

test('search reads a scan\'s kept words and every other page\'s own', async () => {
  const own = { view: [0, 0, 612, 792], getViewport: () => viewport, getTextContent: async () => ({ items: [{ str: 'own' }] }) };
  const doc = { numPages: 2, getPage: async () => own };
  assert.equal(withOcrText(doc, null), doc);
  const read = withOcrText(doc, new Map([[2, { lines: [line([['kept', 0.1, 0.2]])] }]]));
  assert.equal(read.numPages, 2);
  assert.equal((await (await read.getPage(1)).getTextContent()).items[0].str, 'own');
  const second = await read.getPage(2);
  assert.deepEqual(second.view, own.view);
  assert.equal((await second.getTextContent({ disableNormalization: true })).items[0].str, 'kept');
});
