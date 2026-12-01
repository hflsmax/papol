// A scanned page's words as a better eye read them (cloudflare/src/papers/ocr.ts):
// Google's lines, each a box and its words, as fractions of the page. Here
// they become the runs every rule reads, in place of the runs the scanner's
// own OCR laid over the picture: a line's runs are one line, since
// Google's line is a line of one column and never runs over a gutter
// (layout.ts keeps two such lines level with each other apart). Google
// says nothing of bold or italic; each word takes that from the scanner's
// own layer under it (facesOf), and a line is cut into runs where the
// face changes, so a caption's bold "Table 1" and a statement's italic
// "Definition:" are set apart as in a printed paper.
//
// A line's box is drawn round its ink, so how tall it is depends on what
// the line spells: one with a capital and a "g" stands taller than one all
// in "a"s and "n"s. The size and the baseline are worked back from the box
// by which letters the line has, and the sizes are then settled across the
// paper (sizesOf), a box being drawn none too exactly.

import { plain } from "./latex";
import { scannedPage } from "./layout";
import { readDrawn, type Page, type PdfDocument, type PdfPage, type Run, type Turn } from "./page";

// A word the next follows with no space between says so with a fourth
// entry. A formula is one word, its text the LaTeX Google's math OCR read
// it as, and says where it reaches down the page with a fifth and sixth.
export type OcrWord = [text: string, x0: number, x1: number, glued?: 0 | 1, y0?: number, y1?: number];
const formula = (word: OcrWord) => word.length >= 6;
export interface OcrLine { box: [x0: number, y0: number, x1: number, y1: number]; words: OcrWord[] }
// A page printed sideways says so: Google reads it turned upright, and its
// boxes are fractions of the page so turned.
export interface OcrPage { number: number; lines: OcrLine[]; turned?: Turn }
export interface Ocr { version: number; engine: string; pages: OcrPage[] }

// A text face's proportions, near enough for Times and its kin: how far
// above the baseline a tall letter and a short one reach, and how far
// below it a tail hangs, as parts of the size.
const ASCENT = 0.7, X_HEIGHT = 0.46, DESCENT = 0.21;
const TALL = /[A-Z0-9bdfhklt()[\]{}|/!?'"]/;
const TAILED = /[gjpqy()[\]{}|,;Q]/;

export const OCR_FONT = "OCR";
// How much taller than its size a line with a formula is to be a tall
// one, and how far under its middle, in its size, its words then sit.
const TALL_LINE = 1.6, MIDDLE = 0.3;

// What a line's box says of its size, and how far under the baseline the
// box reaches, as a part of that size.
function boxSize(line: OcrLine, page: { height: number }): { size: number; below: number } {
  const text = line.words.map((w) => (formula(w) ? plain(w[0]) : w[0])).join("");
  const above = TALL.test(text) ? ASCENT : X_HEIGHT;
  const below = TAILED.test(text) ? DESCENT : 0;
  return { size: Math.max(0, (line.box[3] - line.box[1]) * page.height) / (above + below), below };
}

// One line as its runs, in the page's points from its top-left: its words
// with the spaces Google read between them, and each character placed
// inside its own word's box. A formula is read as text (latex.ts), and
// the run says where it and its line reach down the page. `settled` is the size the paper's lines gave
// this one together (sizesOf); without it the line's own box is believed.
export function lineRuns(line: OcrLine, page: { width: number; height: number }, settled?: number, faceOf?: (x0: number, x1: number, top: number, bottom: number) => Face): Run[] {
  const words = line.words.filter((w) => w[0] && w[2] > w[1]);
  const read = boxSize(line, page);
  if (!words.length || !(read.size > 0)) return [];
  const size = settled ?? read.size;
  // A line a formula stands tall in (a fraction, a stack of scripts) has
  // its words level with the formula's middle, not sat on the box's foot.
  const top = line.box[1] * page.height, bottom = line.box[3] * page.height;
  const tall = words.some(formula) && bottom - top > TALL_LINE * size;
  const baseline = tall ? (top + bottom) / 2 + MIDDLE * size : bottom - read.below * size;
  const x = words[0][1] * page.width;
  let text = "";
  const offsets: number[] = [];
  // Where each word's characters start, and the face it is set in.
  const starts: number[] = [], faces: Face[] = [];
  words.forEach((entry, n) => {
    const [, x0, x1, glued] = entry;
    const word = formula(entry) ? plain(entry[0]) || "·" : entry[0];
    const from = x0 * page.width - x, width = (x1 - x0) * page.width;
    starts.push(text.length);
    faces.push(faceOf?.(x0 * page.width, x1 * page.width, top, bottom) ?? PLAIN);
    for (let i = 0; i < word.length; i += 1) offsets.push(from + (i * width) / word.length);
    text += word;
    // The space reaches from this word's end to the next one's start.
    if (n < words.length - 1 && !glued) { offsets.push(from + width); text += " "; }
  });
  offsets.push(words[words.length - 1][2] * page.width - x);
  // Boxes drawn a hair into each other set no character before the last.
  for (let i = 1; i < offsets.length; i += 1) offsets[i] = Math.max(offsets[i], offsets[i - 1]);
  const formulas = words.filter(formula).map((w) => ({ x0: w[1] * page.width, x1: w[2] * page.width, top: w[4]! * page.height, bottom: w[5]! * page.height }));
  // One run for each stretch of words in one face, each with the space
  // after it, so the next starts where it ends.
  const runs: Run[] = [];
  for (let n = 0; n < words.length;) {
    let end = n + 1;
    while (end < words.length && faces[end].bold === faces[n].bold && faces[end].italic === faces[n].italic) end += 1;
    const a = starts[n], b = end < words.length ? starts[end] : text.length;
    const from = x + offsets[a], to = x + offsets[b];
    const inside = formulas.filter((f) => (f.x0 + f.x1) / 2 >= from && (f.x0 + f.x1) / 2 < to + (end < words.length ? 0 : 1));
    runs.push({ text: text.slice(a, b), x: from, baseline, width: offsets[b] - offsets[a], size, font: `${OCR_FONT}${faces[n].bold || faces[n].italic ? "-" : ""}${faces[n].bold ? "Bold" : ""}${faces[n].italic ? "Italic" : ""}`, bold: faces[n].bold, italic: faces[n].italic,
      offsets: offsets.slice(a, b + 1).map((o) => o - offsets[a]), whole: true, top, bottom, ...(inside.length ? { formulas: inside } : {}) });
    n = end;
  }
  return runs;
}

// A better eye reads the words and says nothing of the face they are set
// in. The scanner's own reading does: its words are poor, but it laid
// each where it saw it and in the face it saw, bold or italic. A word
// takes the face most of its width lies under in that layer, and its
// run is named for it ("OCR-Bold"), as a printed paper's faces are named
// apart: a heading's style is its face and its size.
export interface Face { bold: boolean; italic: boolean }
const PLAIN: Face = { bold: false, italic: false };
export function facesOf(own: Run[]): (x0: number, x1: number, top: number, bottom: number) => Face {
  const styled = own.filter((r) => (r.bold || r.italic) && r.width > 0 && /\S/.test(r.text));
  return (x0, x1, top, bottom) => {
    if (!styled.length) return PLAIN;
    let bold = 0, italic = 0;
    for (const r of styled) {
      const up = r.baseline - 0.7 * r.size, down = r.baseline + 0.2 * r.size;
      if (Math.min(down, bottom) - Math.max(up, top) <= 0.5 * Math.min(down - up, bottom - top)) continue;
      const over = Math.min(x1, r.x + r.width) - Math.max(x0, r.x);
      if (over <= 0) continue;
      if (r.bold) bold += over;
      if (r.italic) italic += over;
    }
    return { bold: bold > 0.5 * (x1 - x0), italic: italic > 0.5 * (x1 - x0) };
  };
}

// A box is no measure of a size to trust line by line: it is drawn a
// little clear of the ink, by more in running text than round a line
// alone, and two lines of one paragraph come out a tenth apart. So the
// paper's lines are sized together. The text's size is the one most of
// its characters read at, and no more than its leading allows (text is
// not set solid: SOLID of the leading at most); every size is scaled as
// the text's was. A line within NEAR of the text's size is set in it, and
// so is one within LOOSE of it stacked between lines that are: a short
// last line, a line of capitals and figures. What is left different is
// different: a title, a heading set large, a note in small print.
const SOLID = 1 / 1.1, NEAR = 0.2, LOOSE = 0.4;
function sizesOf(pages: { page: Page; lines: OcrLine[] }[]): Map<OcrLine, number> {
  const read = new Map<OcrLine, number>();
  for (const { page, lines } of pages) for (const line of lines) read.set(line, boxSize(line, page).size);
  // A formula's box says nothing of the size it is set in: a line with
  // one is neither weighed nor believed, and is set in the text's size.
  const formal = (line: OcrLine) => line.words.some(formula);
  const weighed = [...read].filter(([line, size]) => size > 0 && !formal(line)).map(([line, size]) => [size, line.words.reduce((n, w) => n + w[0].length, 0)]).sort((a, b) => a[0] - b[0]);
  const settled = new Map<OcrLine, number>();
  if (!weighed.length) return settled;
  let half = weighed.reduce((n, s) => n + s[1], 0) / 2, text = weighed[weighed.length - 1][0];
  for (const [size, weight] of weighed) { half -= weight; if (half <= 0) { text = size; break; } }
  // The lines set in a stack with each one: the line before it and the
  // line after, as Google read them, where they share its column and sit
  // a line's step away.
  const stacked = (a: OcrLine, b: OcrLine | undefined, height: number): b is OcrLine => Boolean(b)
    && Math.min(a.box[2], b!.box[2]) - Math.max(a.box[0], b!.box[0]) > 0.5 * Math.min(a.box[2] - a.box[0], b!.box[2] - b!.box[0])
    && Math.abs(a.box[3] - b!.box[3]) * height > 0.5 * text && Math.abs(a.box[3] - b!.box[3]) * height < 1.5 * text;
  const steps: number[] = [];
  for (const { page, lines } of pages) lines.forEach((line, i) => { if (stacked(line, lines[i - 1], page.height)) steps.push((line.box[3] - lines[i - 1].box[3]) * page.height); });
  steps.sort((a, b) => a - b);
  const leading = steps.length >= 3 ? steps[Math.floor(steps.length / 2)] : Infinity;
  const scale = Math.min(1, (SOLID * leading) / text);
  const body = Math.round(text * scale * 100) / 100;
  const within = (line: OcrLine, share: number) => Math.abs(read.get(line)! - text) <= share * text;
  for (const { page, lines } of pages) lines.forEach((line, i) => {
    const beside = [lines[i - 1], lines[i + 1]].filter((other) => stacked(line, other, page.height));
    const set = within(line, NEAR) || (within(line, LOOSE) && beside.length > 0 && beside.every((other) => within(other, NEAR)));
    settled.set(line, set || formal(line) ? body : read.get(line)! * scale);
  });
  return settled;
}

// The pages with their scanned ones read from the words kept for them. A
// page that is no scan keeps its own text, and so does a scan nothing was
// read from.
export function withOcr(pages: Page[], ocr: Ocr | null | undefined): Page[] {
  if (!ocr?.pages?.length) return pages;
  const read = new Map(ocr.pages.map((page) => [page.number, page]));
  // A page printed sideways is read turned upright: as wide as the paper
  // is tall, one picture, with no layer of the scanner's under its words.
  // What is found on it is turned back at the end (paper.ts, unturned).
  const upright = (page: Page, turned: Turn | undefined): Page => {
    if (!turned) return page;
    const [width, height] = turned === "down" ? [page.width, page.height] : [page.height, page.width];
    return { ...page, width, height, runs: [], drawn: [{ x: 0, y: 0, w: width, h: height, image: true }], turned };
  };
  const found = pages.flatMap((page) => {
    const kept = scannedPage(page) ? read.get(page.number) : undefined;
    return kept ? [{ from: page, page: upright(page, kept.turned), lines: kept.lines }] : [];
  });
  const sizes = sizesOf(found);
  const runs = new Map(found.map(({ from, page, lines }) => { const faceOf = facesOf(page.runs); return [from, { page, runs: lines.flatMap((line) => lineRuns(line, page, sizes.get(line), faceOf)) }]; }));
  return pages.map((page) => { const read = runs.get(page); return read?.runs.length ? { ...read.page, runs: read.runs } : page; });
}

// A box found on a page read turned upright, as a box of the paper as it
// is: fractions of the one become fractions of the other.
export function unturned<B extends { x: number; y: number; w: number; h: number }>(box: B, turned: Turn | undefined): B {
  if (turned === "left") return { ...box, x: box.y, y: 1 - box.x - box.w, w: box.h, h: box.w };
  if (turned === "right") return { ...box, x: 1 - box.y - box.h, y: box.x, w: box.h, h: box.w };
  if (turned === "down") return { ...box, x: 1 - box.x - box.w, y: 1 - box.y - box.h };
  return box;
}

// The pages that are scans, when the paper is one: at least half of it.
// A printed paper with a photograph filling a page is not sent anywhere.
export function scannedPages(pages: Page[]): number[] {
  const scanned = pages.filter((page) => scannedPage(page)).map((page) => page.number);
  return scanned.length * 2 >= pages.length ? scanned : [];
}

// The same, asked of a PDF before it is sent (shared/printed.js), so its
// better words can be sent for the moment it is: only what each page
// draws is read. A paper whose first pages are no scans is none, and is
// left at that. One whose reading runs past `budgetMs` is taken to go on
// as it began, the pages not reached being scans too.
export async function scannedPagesIn(doc: PdfDocument, OPS: Record<string, number>, { first = 3, budgetMs = 6000, most = 300, now = () => Date.now() } = {}): Promise<number[]> {
  const count = doc.numPages;
  if (!count || count > most) return [];
  const started = now();
  const scanned: number[] = [];
  const isScan = async (number: number) => scannedPage(await readDrawn(await doc.getPage(number) as PdfPage, OPS));
  for (let number = 1; number <= count; number += 1) {
    if (number === Math.min(first, count) + 1 && scanned.length * 2 < number - 1) return [];
    if (number > first && now() - started > budgetMs) { for (let rest = number; rest <= count; rest += 1) scanned.push(rest); break; }
    if (await isScan(number)) scanned.push(number);
  }
  return scanned.length * 2 >= count ? scanned : [];
}
