// A piece of a paper's page, drawn here in the browser: what a clip shows,
// or the words ink was painted over, with the ink on them.
//
// A dig on a clip or on ink says where it is (`subject.shows`: a page and a
// box on it, in screen-space fractions), not what is there, and the page is
// the only place that is kept. So the piece is drawn off the PDF with the
// PDF.js the upload already reads title blocks with (pdfIdentifier.js),
// loaded when the first piece is asked for.

import { pdfjs } from './pdfIdentifier.js';
import { fileHeaders } from '../../shared/api/papers.js';
import { pdfFetchCredentials } from './pdfFetch.js';
import { STRIP_RATIO } from '../../shared/ink.js';
import { paintedSpan, sweptOutlines } from './paintedSpan.js';

// Papers opened for their pieces, by where they are fetched from: the last
// few are kept, so the digs of one paper open it once.
const KEPT = 3;
const opened = new Map();

function documentAt(href) {
  const known = opened.get(href);
  if (known) {
    opened.delete(href);
    opened.set(href, known);
    return known.promise;
  }
  const entry = {};
  entry.promise = pdfjs().then(({ lib, worker }) => {
    // Its fonts and character maps are served beside the page, as the
    // viewer's are beside it; a paper that needs one this build does not
    // carry is drawn in the browser's own faces.
    entry.task = lib.getDocument({ url: href, httpHeaders: fileHeaders(), worker, withCredentials: pdfFetchCredentials(href) === 'include', isEvalSupported: false, verbosity: 0 });
    return entry.task.promise;
  });
  entry.promise.catch(() => { if (opened.get(href) === entry) opened.delete(href); });
  opened.set(href, entry);
  for (const [old, was] of opened) {
    if (opened.size <= KEPT) break;
    opened.delete(old);
    was.promise.then(() => was.task?.destroy()).catch(() => {});
  }
  return entry.promise;
}

// Room left around ink, as a fraction of the page. Ink as tall as a line,
// painted over its words, covers them and needs little; a thin stroke
// drawn under or beside something says less of where its subject ends, and
// is given more.
const INK_ROOM = 0.016;

// The box a piece covers on its page, ink with room around it.
export function pieceBox(shows) {
  const thick = Math.max(0, ...(shows.ink ?? []).map((stroke) => stroke.width));
  const room = shows.ink ? { x: 0.008, y: Math.max(0.004, INK_ROOM - thick) } : { x: 0, y: 0 };
  const x = Math.max(0, shows.x - room.x), y = Math.max(0, shows.y - room.y);
  return { x, y, w: Math.min(1, shows.x + shows.w + room.x) - x, h: Math.min(1, shows.y + shows.h + room.y) - y };
}

// The piece as a canvas `wide` CSS pixels across at most, sharp on this
// screen. Rejects when the paper cannot be fetched or read.
export async function pagePiece(href, shows, { wide = 640 } = {}) {
  const pdf = await documentAt(href);
  const page = await pdf.getPage(Math.min(pdf.numPages, shows.page));
  const whole = page.getViewport({ scale: 1 });
  const box = pieceBox(shows);
  // Never smaller than the page reads at 1.5 times its size, never more
  // than four times it: a few words still fill their line.
  const scale = Math.min(4, Math.max(1.5, wide / (box.w * whole.width))) * Math.min(2, window.devicePixelRatio || 1);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(box.w * whole.width * scale));
  canvas.height = Math.max(1, Math.round(box.h * whole.height * scale));
  const viewport = page.getViewport({ scale, offsetX: -box.x * whole.width * scale, offsetY: -box.y * whole.height * scale });
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: context, canvas, viewport }).promise;
  const span = paintedSpan(shows);
  if (span) {
    const left = Math.floor((span.left - box.x) * whole.width * scale), right = Math.ceil((span.right - box.x) * whole.width * scale);
    context.fillRect(0, 0, Math.max(0, left), canvas.height);
    context.fillRect(right, 0, Math.max(0, canvas.width - right), canvas.height);
  }
  // Ink is laid over the words as the viewer lays it: its own colour and
  // thickness, the page showing through, and the shape its nib leaves. A
  // round nib is a line of one thickness with round ends; a flat one is
  // the outline it swept, which reaches past the stroke's first and last
  // points by half the nib's width.
  context.globalCompositeOperation = 'multiply';
  context.lineCap = 'round';
  context.lineJoin = 'round';
  for (const stroke of shows.ink ?? []) {
    const points = stroke.points.map(([x, y]) => [(x - box.x) * whole.width * scale, (y - box.y) * whole.height * scale]);
    const thick = stroke.width * whole.width * scale;
    context.globalAlpha = stroke.opacity ?? 1;
    context.beginPath();
    if (stroke.shape === 'round') {
      context.strokeStyle = stroke.color;
      context.lineWidth = thick;
      for (const [index, [x, y]] of (points.length > 1 ? points : [points[0], points[0]]).entries()) { if (index) context.lineTo(x, y); else context.moveTo(x, y); }
      context.stroke();
      continue;
    }
    context.fillStyle = stroke.color;
    for (const outline of sweptOutlines(points, Math.max(thick / STRIP_RATIO, 0.2), thick)) {
      for (const [index, [x, y]] of outline.entries()) { if (index) context.lineTo(x, y); else context.moveTo(x, y); }
      context.closePath();
    }
    context.fill();
  }
  return canvas;
}
