import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { pdfHref } from '../../../shared/api/papers.js';
import { pagePiece, pieceBox } from '../pagePiece.js';

// How wide a whole page would stand in the peek, in CSS pixels, and the
// most room the peek takes whatever it shows.
const PAGE_WIDE = 720;
const MOST = { w: 560, h: 340 };
// How much of the page stands around an anchor, which is a point and
// covers nothing: a few lines above it and below.
const AROUND = 0.16;
// How long the pointer rests on the words before the peek comes up, so a
// pointer passing over a list reads no paper.
const REST = 140;

/*
 * The piece of its page a dig is on, for the words that say where it is
 * ("on page 2"): what a clip or ink covers (`subject.shows`), or the lines
 * around an anchor (`subject.down`), marked at its height. Null when the
 * dig says no place within its page.
 */
export function placeShown(subject) {
  if (!subject?.page) return null;
  if (subject.shows) return subject.shows;
  if (typeof subject.down !== 'number') return null;
  const y = Math.min(1 - AROUND, Math.max(0, subject.down - AROUND / 2));
  return { page: subject.page, x: 0, y, w: 1, h: AROUND, at: (subject.down - y) / AROUND };
}

// Where a paper's PDF is read from: the address it came with, or the one
// every paper's file is kept at, by its digest.
function fileOf(paper) {
  if (!paper) return null;
  if (paper.file_url || paper.file_path) return pdfHref(paper);
  return paper.sha256 ? pdfHref({ file_path: `${paper.sha256}.pdf` }) : null;
}

// How wide the window is within its scrollbar.
const wide = () => document.documentElement.clientWidth || window.innerWidth;

// The size the peek stands at: the piece as large as it reads on the
// page, made to fit the room the peek has and the window.
function sizeOf(box, shape) {
  const room = { w: Math.min(MOST.w, wide() - 24), h: Math.min(MOST.h, window.innerHeight * 0.5) };
  const w = Math.min(room.w, box.w * PAGE_WIDE, (room.h * shape.w) / shape.h);
  return { w: Math.round(w), h: Math.round((w * shape.h) / shape.w) };
}

/*
 * A peek at what a dig is on, brought up by resting on the words that say
 * its page, or by the keyboard coming to them. `usePagePeek` gives what
 * those words wear (`on`) and the peek itself (`peek`), which is drawn
 * over the page and under the pointer's reach: it is looked at, not
 * pressed, and the words lead where they led. Nothing comes up when the
 * dig names no place in its page or the paper cannot be read, and nothing
 * where no pointer can rest.
 */
export function usePagePeek(paper, subject) {
  const shows = placeShown(subject);
  const from = shows ? fileOf(paper) : null;
  const key = shows ? JSON.stringify(shows) : null;
  const [open, setOpen] = useState(null); // the words' box in the window
  const [failed, setFailed] = useState(false);
  const [shape, setShape] = useState(null);
  const frame = useRef(null);
  const wait = useRef(null);
  const close = () => { clearTimeout(wait.current); setOpen(null); };
  useEffect(() => close, []);
  useEffect(() => { setFailed(false); setShape(null); }, [from, key]);
  // The page moving under the peek leaves it pointing at nothing.
  useEffect(() => {
    if (!open) return undefined;
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => { window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close); };
  }, [Boolean(open)]);
  useEffect(() => {
    if (!open || !from) return undefined;
    let gone = false;
    pagePiece(from, shows, { wide: MOST.w }).then((canvas) => {
      if (gone) return;
      setShape({ w: canvas.width, h: canvas.height });
      frame.current?.replaceChildren(canvas);
    }).catch(() => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, [Boolean(open), from, key]);
  if (!from) return { on: {}, peek: null };
  const show = (event, after) => {
    const box = event.currentTarget.getBoundingClientRect();
    clearTimeout(wait.current);
    wait.current = setTimeout(() => setOpen({ left: box.left, top: box.top, bottom: box.bottom }), after);
  };
  const on = {
    onMouseEnter: (event) => { if (!window.matchMedia?.('(hover: none)').matches) show(event, REST); },
    onMouseLeave: close,
    onFocus: (event) => { if (event.currentTarget.matches(':focus-visible')) show(event, 0); },
    onBlur: close,
  };
  if (!open || failed) return { on, peek: null };
  // Until the page is read its shape is not known: a page of the usual
  // proportions stands in.
  const box = pieceBox(shows);
  const size = sizeOf(box, shape ?? { w: box.w * 8.5, h: box.h * 11 });
  // Under the words, or over them where the window ends first.
  const under = open.bottom + 8 + size.h + 2 <= window.innerHeight - 8 || open.top - 8 - size.h - 2 < 8;
  const style = {
    left: `${Math.max(8, Math.min(open.left, wide() - size.w - 10))}px`,
    top: `${under ? open.bottom + 8 : open.top - 8 - size.h - 2}px`,
    width: `${size.w}px`, height: `${size.h}px`,
  };
  const peek = createPortal(
    <span className={`page-peek${shows.ink ? ' is-ink' : ''}`} style={style} aria-hidden="true">
      <span className="page-peek-piece" ref={frame} />
      {typeof shows.at === 'number' && <span className="page-peek-at" style={{ top: `${shows.at * 100}%` }} />}
    </span>,
    document.body,
  );
  return { on, peek };
}

/*
 * The words that say where in its paper a dig is, with the peek on them:
 * a link where they lead there (`href`), else plain words.
 */
export default function PagePeek({ paper, subject, href = null, className = '', children, ...rest }) {
  const { on, peek } = usePagePeek(paper, subject);
  const Words = href ? 'a' : 'span';
  return (
    <>
      <Words className={`${className} page-peek-on`.trim()} href={href ?? undefined} {...rest} {...on}>{children}</Words>
      {peek}
    </>
  );
}
