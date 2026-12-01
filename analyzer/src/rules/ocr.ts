// A scanned page's words as a better eye read them (cloudflare/src/papers/ocr.ts):
// Google's lines, each a box and its words, as fractions of the page. Here
// they become the runs every rule reads, in place of the runs the scanner's
// own OCR laid over the picture.
//
// A line's box is drawn round its ink, so how tall it is depends on what
// the line spells: one with a capital and a "g" stands taller than one all
// in "a"s and "n"s. The size and the baseline are worked back from the box
// by which letters the line has.

import { scannedPage } from "./layout";
import type { Page, Run } from "./page";

export type OcrWord = [text: string, x0: number, x1: number];
export interface OcrLine { box: [x0: number, y0: number, x1: number, y1: number]; words: OcrWord[] }
export interface OcrPage { number: number; lines: OcrLine[] }
export interface Ocr { version: number; engine: string; pages: OcrPage[] }

// A text face's proportions, near enough for Times and its kin: how far
// above the baseline a tall letter and a short one reach, and how far
// below it a tail hangs, as parts of the size.
const ASCENT = 0.7, X_HEIGHT = 0.46, DESCENT = 0.21;
const TALL = /[A-Z0-9bdfhklt()[\]{}|/!?'"]/;
const TAILED = /[gjpqy()[\]{}|,;Q]/;

export const OCR_FONT = "OCR";

// One line's words as runs, in the page's points from its top-left.
export function lineRuns(line: OcrLine, page: { width: number; height: number }): Run[] {
  const text = line.words.map((w) => w[0]).join("");
  const above = TALL.test(text) ? ASCENT : X_HEIGHT;
  const below = TAILED.test(text) ? DESCENT : 0;
  const height = (line.box[3] - line.box[1]) * page.height;
  if (!(height > 0)) return [];
  const size = height / (above + below);
  const baseline = line.box[3] * page.height - below * size;
  return line.words.filter((w) => w[0] && w[2] > w[1]).map(([word, x0, x1]) => {
    const width = (x1 - x0) * page.width;
    return {
      text: word, x: x0 * page.width, baseline, width, size, font: OCR_FONT, bold: false, italic: false,
      offsets: Array.from({ length: word.length + 1 }, (_, i) => (i * width) / word.length),
    };
  });
}

// The pages with their scanned ones read from the words kept for them. A
// page that is no scan keeps its own text, and so does a scan nothing was
// read from.
export function withOcr(pages: Page[], ocr: Ocr | null | undefined): Page[] {
  if (!ocr?.pages?.length) return pages;
  const read = new Map(ocr.pages.map((page) => [page.number, page]));
  return pages.map((page) => {
    const found = read.get(page.number);
    if (!found || !scannedPage(page)) return page;
    const runs = found.lines.flatMap((line) => lineRuns(line, page));
    return runs.length ? { ...page, runs } : page;
  });
}

// The pages that are scans, when the paper is one: at least half of it.
// A printed paper with a photograph filling a page is not sent anywhere.
export function scannedPages(pages: Page[]): number[] {
  const scanned = pages.filter((page) => scannedPage(page)).map((page) => page.number);
  return scanned.length * 2 >= pages.length ? scanned : [];
}
