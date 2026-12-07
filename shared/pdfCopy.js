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
  title: 'Download with Papol’s text?',
  message: 'This paper is a scan. Papol read its pages again, and can put those words in the PDF in place of the scanner’s own, so you can select, copy and search them in any reader.',
  original: 'Original file',
  withOcr: 'With Papol’s text',
});

/** Resolves to ORIGINAL or WITH_OCR, or to null when the reader backs out. */
export function whichPdfCopy() {
  return chooseAction(PDF_COPY_QUESTION.message, [
    { label: PDF_COPY_QUESTION.original, answer: ORIGINAL },
    { label: PDF_COPY_QUESTION.withOcr, answer: WITH_OCR, primary: true },
  ], { title: PDF_COPY_QUESTION.title });
}

/** Whether a kept reading (the file, or its pages) has any words to give. */
export function hasOcrWords(ocr) {
  const pages = Array.isArray(ocr) ? ocr : ocr?.pages;
  return Boolean(pages?.some((page) => page.lines?.some((line) => line.words?.length)));
}
