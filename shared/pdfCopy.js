// Which copy of a scan's PDF to leave with: the file as it was uploaded,
// or one with the words Papol read on its pages in it (ocrPdf.js).
//
// Asked where a PDF is downloaded, of a paper whose pages Papol had read
// again: a scan's own text is whatever the scanner's OCR made of it, and
// the copy with Papol's words is the one that can be searched and copied
// from in any reader. The original stays a press away, since it is the
// paper as its uploader gave it, byte for byte.

import { chooseAction } from './confirmAction.js';

export const ORIGINAL = 'original';
export const WITH_OCR = 'ocr';

export const PDF_COPY_QUESTION = Object.freeze({
  message: 'This paper is a scan. Papol ran OCR on it and produced higher-quality embedded text than the text that came with the paper.',
  original: 'Download original PDF',
  withOcr: 'Embed Papol’s OCR',
});

/** Resolves to ORIGINAL or WITH_OCR, or to null when the reader backs out
    (Escape, or a press outside the sheet). */
export function whichPdfCopy() {
  return chooseAction(PDF_COPY_QUESTION.message, [
    { label: PDF_COPY_QUESTION.original, answer: ORIGINAL },
    { label: PDF_COPY_QUESTION.withOcr, answer: WITH_OCR, primary: true },
  ]);
}

// Turning downloads off for a PDF is for everyone, its uploader
// included, and one-way: nobody can turn them back on, so that nobody who
// gets at the switch can let the file out. Whoever ticks the box is told so before it is
// ticked, on the upload form and in the paper's details alike.
export const NO_DOWNLOAD_QUESTION = Object.freeze({
  title: 'This can’t be undone',
  message: 'Once this is saved, nobody can download this PDF or turn downloads back on, not even you.',
  confirm: 'Forbid download',
  cancel: 'Cancel',
});

// What a reader is told where the file would have been offered: the
// Download button stays in its place, greyed, and says this.
export const DOWNLOAD_FORBIDDEN = 'Download forbidden by the uploader';

/** Resolves to true when the uploader goes on, false when they back out. */
export async function confirmNoDownload() {
  const answer = await chooseAction(NO_DOWNLOAD_QUESTION.message,
    [{ label: NO_DOWNLOAD_QUESTION.confirm, answer: true, primary: true }],
    { title: NO_DOWNLOAD_QUESTION.title, cancelLabel: NO_DOWNLOAD_QUESTION.cancel });
  return answer === true;
}

/** Whether a kept reading (the file, or its pages) has any words to give. */
export function hasOcrWords(ocr) {
  const pages = Array.isArray(ocr) ? ocr : ocr?.pages;
  return Boolean(pages?.some((page) => page.lines?.some((line) => line.words?.length)));
}
