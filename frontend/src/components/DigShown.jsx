import React, { useEffect, useRef, useState } from 'react';
import { pdfHref } from '../../../shared/api/papers.js';
import { pagePiece, pieceBox } from '../pagePiece.js';

// How wide a whole page would stand here, in CSS pixels: a piece is shown
// at that size, so words read as large in one dig as in the next.
const PAGE_WIDE = 720;

/*
 * What a dig on a clip or on ink is written about: that piece of the page,
 * drawn under the line that says who wrote it, where a thread shows the
 * passage it started from. Pressing it opens the paper there, as "on page N"
 * does. It holds its place while the page is read, and shows nothing when
 * the paper cannot be.
 */
export default function DigShown({ paper, shows, href, onOpen }) {
  const frame = useRef(null);
  const [failed, setFailed] = useState(false);
  const from = paper && (paper.file_url || paper.file_path) ? pdfHref(paper) : null;
  const key = shows ? JSON.stringify(shows) : null;
  useEffect(() => {
    if (!from || !shows) return undefined;
    let gone = false;
    setFailed(false);
    pagePiece(from, shows).then((canvas) => {
      if (gone || !frame.current) return;
      frame.current.style.aspectRatio = `${canvas.width} / ${canvas.height}`;
      frame.current.replaceChildren(canvas);
    }).catch(() => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, [from, key]);
  if (!from || !shows || failed) return null;
  // Until the page is read its shape is not known: a page of the usual
  // proportions stands in, so little moves when the piece arrives.
  const box = pieceBox(shows);
  return (
    <figure className="dig-shown">
      <a
        ref={frame} className={`dig-shown-piece${shows.ink ? ' is-ink' : ''}`} href={href} data-document onClick={onOpen}
        aria-label={`What this dig is on, on page ${shows.page}. Open it in the paper`} title="Open in the paper"
        style={{ aspectRatio: `${box.w * 8.5} / ${box.h * 11}`, width: `${Math.round(box.w * PAGE_WIDE)}px` }}
      />
    </figure>
  );
}
