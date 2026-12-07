import React, { useLayoutEffect, useRef, useState } from 'react';
import { appPath } from './base';
import { useDismiss } from '../../shared/useDismiss.js';
import { paperName } from '../../shared/paperName.js';
import PaperTitle from '../../shared/ui/PaperTitle.jsx';
import { PAGES_ZOOMED } from './pinchZoom.js';

/**
 * What a citation turns out to be, shown beside the marker that was
 * clicked.
 *
 * The card is deliberately willing to be thin. A reference that could not
 * be matched still shows the line exactly as the author printed it, with a
 * way to go and search for it — which is more than the user had before
 * clicking, and honest about what is known.
 */

// Wide enough that its text, a step larger than the interface's, still runs
// to a comfortable line.
const WIDTH = 480;
const MARGIN = 12;

export default function ReferenceCard({
  anchor, reference, error, requiresNook = false, onClose,
  position = 0, count = 1, onPrevious, onNext, onReportProblem,
  places = null, exploring = false, onPreviousPlace, onNextPlace, backTo = null, onBack,
}) {
  const cardRef = useRef(null);
  const bodyRef = useRef(null);
  // Where the card last sat across the window. While the reader steps
  // through the places a work is cited, each marker is brought to where the
  // last one was, so the card keeps its height by itself; it keeps this too,
  // or a marker in the other column would carry it — and the button under
  // the pointer — half a page sideways.
  const heldLeft = useRef(null);
  const holding = exploring;
  const [showAll, setShowAll] = useState(false);

  // Placed after measuring: whether the card fits below the marker depends
  // on how tall it turned out to be, which depends on what came back.
  //
  // The card opens at the height its content needs, so nothing in it has to
  // be scrolled to on arrival: it goes below the marker when it fits there,
  // above when it fits there, and otherwise the paper is moved just enough
  // to make room on the roomier side. Only what grows after it opened — an
  // abstract read in full — may run past that height, and then it scrolls
  // inside itself, never taller than about two thirds of the window (or
  // the height it opened at, if that was more): the card is an aside about
  // the page, not a replacement for it.
  //
  // On a narrow screen the card is wider than the window, so its width is
  // what the window can spare, set before it is measured; and a window too
  // short for the content still caps the card to the side it sits on.
  //
  // A zoom moves the marker, and the card goes with it as it sat: on the
  // side it opened on, as far across from the marker, at the height it
  // had, in the frame the pages are resized. Placed afresh at each step of
  // a zoom it would swap sides as the room either side of the marker came
  // and went, and left until the zoom settled it would sail off with the
  // page and jump back.
  const opened = useRef({ reference: null, height: 0 });
  const sat = useRef(null);
  useLayoutEffect(() => {
    const el = cardRef.current;
    const body = bodyRef.current;
    if (!el || !anchor) return undefined;

    const place = () => {
      if (!anchor.isConnected) return;
      const scroller = anchor.closest('.pages');
      if (!scroller) return;
      const width = Math.min(WIDTH, window.innerWidth - 2 * MARGIN);
      el.style.width = `${width}px`;
      el.style.maxHeight = 'none';
      const natural = el.offsetHeight;
      // What the card opened to holds while its content is expanded, so
      // reading the abstract in full does not flip it to the marker's
      // other side.
      if (!showAll || opened.current.reference !== reference) {
        opened.current = { reference, height: natural };
      }
      const fit = opened.current.height;

      let box = anchor.getBoundingClientRect();
      const scrollerBox = scroller.getBoundingClientRect();
      const room = () => ({
        below: Math.min(window.innerHeight, scrollerBox.bottom) - box.bottom - 2 * MARGIN,
        above: box.top - Math.max(0, scrollerBox.top) - 2 * MARGIN,
      });
      let { below: roomBelow, above: roomAbove } = room();
      let below = fit <= roomBelow || (fit > roomAbove && roomBelow >= roomAbove);
      // Neither side holds it: bring the marker away from the window's edge
      // by what is missing, as far as the paper can scroll. Not while the
      // reader steps through the places a work is cited, where the paper
      // has already been brought to where the card last fit.
      if (!holding && fit > Math.max(roomBelow, roomAbove)) {
        const missing = fit - (below ? roomBelow : roomAbove);
        const before = scroller.scrollTop;
        scroller.scrollTop = before + (below ? missing : -missing);
        if (scroller.scrollTop !== before) {
          box = anchor.getBoundingClientRect();
          ({ below: roomBelow, above: roomAbove } = room());
          below = fit <= roomBelow || (fit > roomAbove && roomBelow >= roomAbove);
        }
      }
      const side = below ? roomBelow : roomAbove;
      const cap = Math.max(
        160,
        Math.min(side, Math.max(fit, window.innerHeight * 0.62))
      );
      const height = Math.min(natural, cap);
      const viewportLeft = Math.min(
        Math.max(MARGIN, holding && heldLeft.current != null
          ? heldLeft.current
          : box.left + box.width / 2 - width / 2),
        Math.max(MARGIN, window.innerWidth - width - MARGIN)
      );
      heldLeft.current = viewportLeft;
      const viewportTop = below
        ? box.bottom + MARGIN
        : Math.max(MARGIN, box.top - MARGIN - height);
      sat.current = {
        below,
        across: viewportLeft - (box.left + box.width / 2),
        gap: below ? MARGIN : box.top - (viewportTop + height),
      };

      el.style.maxHeight = `${cap}px`;
      put(scroller, scrollerBox, viewportLeft, viewportTop);
    };

    // The card lives in the same scroll container as the PDF. Convert its
    // viewport placement into that container's content coordinates once;
    // after that the browser scrolls marker and card in one operation.
    const put = (scroller, scrollerBox, viewportLeft, viewportTop) => {
      el.style.transform = `translate3d(${
        viewportLeft - scrollerBox.left + scroller.scrollLeft
      }px, ${viewportTop - scrollerBox.top + scroller.scrollTop}px, 0)`;
    };

    // The marker has moved or changed size under a card already placed.
    const follow = () => {
      const held = sat.current;
      const scroller = anchor.isConnected && anchor.closest('.pages');
      if (!held || !scroller) return;
      const box = anchor.getBoundingClientRect();
      const viewportLeft = box.left + box.width / 2 + held.across;
      heldLeft.current = viewportLeft;
      put(scroller, scroller.getBoundingClientRect(), viewportLeft, held.below
        ? box.bottom + held.gap
        : box.top - held.gap - el.offsetHeight);
    };

    let frame = null;
    const schedulePlace = () => {
      if (frame == null) frame = requestAnimationFrame(() => {
        frame = null;
        place();
      });
    };

    sat.current = null;
    place();
    // A zoom says so on the scroller as it resizes the pages; the marker's
    // own box changing covers whatever else moves it without the window
    // changing.
    const scroller = anchor.closest('.pages');
    window.addEventListener('resize', schedulePlace);
    scroller?.addEventListener(PAGES_ZOOMED, follow);
    const moved = new ResizeObserver(follow);
    moved.observe(anchor);
    // The content can settle after it rendered — a font arriving, a title's
    // mathematics typeset — and the card follows it rather than opening
    // short of it.
    const observer = new ResizeObserver(schedulePlace);
    if (body) observer.observe(body);
    return () => {
      window.removeEventListener('resize', schedulePlace);
      scroller?.removeEventListener(PAGES_ZOOMED, follow);
      moved.disconnect();
      observer.disconnect();
      if (frame != null) cancelAnimationFrame(frame);
    };
  }, [anchor, reference, error, requiresNook, showAll, holding]);

  // A press anywhere else puts the card away; Escape is the viewer's
  // central keyboard business.
  useDismiss(true, cardRef, onClose, { escape: false });

  const work = reference?.resolution;
  const raw = reference?.raw;
  const looking = !reference || (!work && !reference.resolved_status && !error);
  const status = reference?.resolved_status;
  const waiting = !requiresNook && (
    looking || status === 'reading' || status === 'resolving'
  );
  const waitingMessage = status === 'reading'
    ? 'Preparing this reference’s details…'
    : status === 'resolving'
      ? 'Looking up abstract and citation data…'
      : 'Looking this reference up…';
  const showRaw = raw && (
    requiresNook || looking || status === 'resolving' || status === 'pdf_text'
  );

  // A wrong match, a wrong reference behind the marker, a card that never
  // finishes: the reader is the one who can tell. It sits at the end of
  // the links row when the card has one.
  const report = onReportProblem && (
    <button type="button" className="link-button ref-report-button" onClick={onReportProblem}>
      Report a problem
    </button>
  );
  const linksRow = (!looking && work)
    || (!requiresNook && !waiting && !work && status !== 'pdf_text' && raw);

  // Where else the paper cites this work, and the way through them. From
  // the first step it is an exploration, and says so, and where it has got
  // to; Back ends it where it began, as [ does. A work cited only here has
  // nowhere else to go, and no row.
  //
  // A press does not take the focus: the reader goes on with ↑ and ↓ on the
  // keyboard, and a button left focused would light up as the keyboard's.
  const keepFocus = (e) => e.preventDefault();
  const placesRow = places?.count > 1 && (
    <div className={`ref-places${holding ? ' exploring' : ''}`}>
      <div className="ref-places-row">
        <span className="ref-places-what" aria-live="polite">
          {holding ? (
            <>
              <strong>Exploring</strong>
              {` ${places.at + 1} of ${places.count} · page ${places.page}${places.exact ? '' : ' · guessed'}`}
            </>
          ) : `Cited ${places.count} times in this paper`}
        </span>
        <nav className="ref-places-nav" aria-label="Places this paper cites it">
          {holding && onBack && (
            <button
              type="button"
              className="ref-places-home"
              onMouseDown={keepFocus}
              onClick={onBack}
              title={`Back to ${backTo ? `page ${backTo}` : 'where you were'} ([)`}
            >
              <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3.25 5.25 8 10 12.75" /></svg>
              Back
            </button>
          )}
          <button type="button" onMouseDown={keepFocus} onClick={onPreviousPlace} aria-label="Previous place it is cited" title={`Previous place it is cited${holding ? ' (↑)' : ''}`}>
            ↑
          </button>
          <button type="button" onMouseDown={keepFocus} onClick={onNextPlace} aria-label="Next place it is cited" title={`Next place it is cited${holding ? ' (↓)' : ''}`}>
            ↓
          </button>
        </nav>
      </div>
    </div>
  );

  return (
    <div
      ref={cardRef}
      className="ref-card"
      style={{
        width: WIDTH,
        left: 0,
        top: 0,
        transform: 'translate3d(-9999px, 0, 0)',
        visibility: anchor ? undefined : 'hidden',
      }}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button className="dismiss-button card-x" onClick={onClose} aria-label="Close" title="Close">
        ×
      </button>

      <div className="ref-card-body" ref={bodyRef}>
      {count > 1 && (
        <div className="ref-card-header">
          <nav className="ref-range-nav" aria-label="References in citation range">
            <button type="button" onClick={onPrevious} disabled={!onPrevious} aria-label="Previous reference">
              ←
            </button>
            <span>{position + 1}/{count}</span>
            <button type="button" onClick={onNext} disabled={!onNext} aria-label="Next reference">
              →
            </button>
          </nav>
        </div>
      )}

      {requiresNook && (
        <p className="ref-unmatched">
          Add this paper to your nook to enable citation lookup feature.
        </p>
      )}

      {waiting && <p className="ref-looking">{waitingMessage}</p>}

      {showRaw && (
        <>
          <p className="ref-raw">{raw}</p>
          <div className="ref-links">
            <a
              className="ref-link"
              href={scholarSearch(raw)}
              target="_blank"
              rel="noreferrer"
            >
              {status === 'pdf_text' ? 'Search for it' : 'Open on Google Scholar'}
            </a>
          </div>
        </>
      )}

      {!looking && work && (
        <>
          <h3 className="ref-title">
            {work.url ? (
              <a href={work.url} target="_blank" rel="noreferrer">
                <PaperTitle title={work.title || raw} />
              </a>
            ) : (
              <PaperTitle title={work.title || raw} />
            )}
          </h3>

          {!!(work.authors || []).length && (
            <p className="ref-authors">{authorLine(work.authors)}</p>
          )}

          <p className="ref-where">
            {[work.venue, work.year].filter(Boolean).join(' · ')}
            {typeof work.citations === 'number' && (
              <span className="ref-cited">
                Cited by {work.citations.toLocaleString()}
              </span>
            )}
          </p>

          {work.abstract && (
            <p className={`ref-abstract${showAll ? ' full' : ''}`}>
              {work.abstract}
            </p>
          )}
          {work.abstract && work.abstract.length > 280 && (
            <button className="link-button ref-more" onClick={() => setShowAll((v) => !v)}>
              {showAll ? 'less' : 'more'}
            </button>
          )}

          <div className="ref-links">
            {reference.papol_paper_sha256 && (
              // Papol already holds this paper: the user can go to it
              // rather than out to a publisher.
              <a className="ref-link here" href={appPath(`/paper/${paperName(reference.papol_paper_sha256)}`)}>
                In Papol
              </a>
            )}
            {work.pdf_url && (
              <a className="ref-link" href={work.pdf_url} target="_blank" rel="noreferrer">
                PDF
              </a>
            )}
            {work.url && (
              <a className="ref-link" href={work.url} target="_blank" rel="noreferrer">
                {work.doi ? 'DOI' : 'Page'}
              </a>
            )}
            {raw && (
              // "Sharp 2015" finds nothing: a work named by the text
              // alone is searched for by the title that was found.
              <a
                className="ref-link"
                href={scholarSearch(reference.unlisted ? [work.title, ...(work.authors || []).slice(0, 1)].filter(Boolean).join(' ') : raw)}
                target="_blank"
                rel="noreferrer"
              >
                Scholar
              </a>
            )}
            {report}
          </div>
        </>
      )}

      {!requiresNook && !waiting && !work && status !== 'pdf_text' && (
        <>
          <p className="ref-unmatched">
            {error || reference?.resolved_status === 'error'
              ? 'Could not look this up just now — try again in a moment.'
              : reference?.unlisted
                ? 'This file has no reference list, and Papol could not find this work in the one its publisher keeps.'
                : 'No match found for this reference.'}
          </p>
          {raw && <p className="ref-raw">{raw}</p>}
          {raw && (
            <div className="ref-links">
              <a
                className="ref-link"
                href={scholarSearch(raw)}
                target="_blank"
                rel="noreferrer"
              >
                Search for it
              </a>
              {report}
            </div>
          )}
        </>
      )}

      {/* Without a row of links, the report stands on its own. */}
      {report && !linksRow && <div className="ref-report">{report}</div>}

      {placesRow}
      </div>
    </div>
  );
}

// Long author lists are a wall of names; the first few say who wrote it.
function authorLine(authors) {
  if (authors.length <= 4) return authors.join(', ');
  return `${authors.slice(0, 3).join(', ')}, and ${authors.length - 3} others`;
}

function scholarSearch(raw) {
  return `https://scholar.google.com/scholar?q=${encodeURIComponent(raw.slice(0, 250))}`;
}
