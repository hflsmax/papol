import React, { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  aidLevel, subscribeAidLevel, openNote, openCard, readCards, markCardRead, subscribeReadCards,
  pageAids, placeSpot, markHolds,
} from './readingAids.js';

/**
 * The reading aids on one page (readingAids.js): the marks under its
 * glossed words and context phrases, the strip that names a context's
 * card, and the one note showing.
 *
 * Nothing here sits between the pointer and the words: the marks let it
 * through, and what is under it is found by where it is, as a citation
 * is, so marked words are still selected, copied and searched as any
 * others. Each mark also has a key of its own for the keyboard: Tab
 * reaches it, which shows a gloss's note; Enter opens a context's card;
 * Escape puts either away.
 */

const NOTHING = Object.freeze({ glosses: [], contexts: [] });
// How long a note outlives the pointer leaving its word, so the pointer
// can cross to the note itself.
const NOTE_GRACE_MS = 140;

const boxStyle = (box) => ({
  left: `${box.x * 100}%`,
  top: `${box.y * 100}%`,
  width: `${box.w * 100}%`,
  height: `${box.h * 100}%`,
});

// A mark's box, let down a little: an item's box ends on the line the
// letters stand on, and the rule under them goes below their tails.
const markStyle = (box) => ({ ...boxStyle(box), height: `${box.h * 114}%` });

const cardOf = (aids, id) => aids.data.cards.find((card) => card.id === id) ?? null;

const sameCard = (card, page, context) => card && card.cardId === context.cardId && card.page === page && card.place === context.place;

export function AidLayer({ doc, pageNumber, near, aids, holderRef, tool, slice = null, onFollowLink }) {
  const level = useSyncExternalStore(subscribeAidLevel, aidLevel, () => 'none');
  const note = useSyncExternalStore(openNote.subscribe, openNote.get, () => null);
  const card = useSyncExternalStore(openCard.subscribe, openCard.get, () => null);
  const read = useSyncExternalStore(subscribeReadCards, () => readCards(aids.sha), () => readCards(aids.sha));
  const [found, setFound] = useState(NOTHING);
  const foundFor = useRef(null);
  const wanted = level !== 'none' && (near || card?.page === pageNumber);

  useEffect(() => {
    if (!wanted) return undefined;
    const done = foundFor.current;
    if (done?.doc === doc && done.aids === aids) return undefined;
    let gone = false;
    pageAids(doc, pageNumber, aids.data).then((next) => {
      if (gone) return;
      foundFor.current = { doc, aids };
      setFound(next);
    }).catch(() => {});
    return () => { gone = true; };
  }, [doc, pageNumber, aids, wanted]);

  // What is shown of them: glosses at either level that shows any; a
  // context whole where its card is unread or was read here, and as a
  // pointer back ("earlier") where it was read somewhere else.
  const marks = useMemo(() => {
    if (level === 'none') return [];
    const part = (mark) => !slice || (slice.part === 'head' ? mark.boxes[0].y < slice.cut : mark.boxes[0].y >= slice.cut);
    const glosses = found.glosses.map((gloss) => ({ ...gloss, kind: 'gloss' }));
    const contexts = level !== 'cards' ? [] : found.contexts.map((context) => {
      const where = read[context.cardId];
      const earlier = Boolean(where) && !(where.page === pageNumber && where.place === context.place);
      return { ...context, kind: earlier ? 'earlier' : 'context', title: cardOf(aids, context.cardId)?.title ?? '' };
    });
    return [...contexts, ...glosses].filter(part).sort((a, b) => a.boxes[0].y - b.boxes[0].y || a.boxes[0].x - b.boxes[0].x);
  }, [found, level, read, slice, aids, pageNumber]);

  // A card opened from elsewhere (a way back to an earlier note) names
  // its place and not how far down the page it opens: this page says.
  useEffect(() => {
    if (!card || card.page !== pageNumber || slice?.part === 'tail') return;
    if (level !== 'cards') { openCard.set(null); return; }
    if (card.cut != null || foundFor.current?.aids !== aids) return;
    const context = found.contexts.find((one) => one.cardId === card.cardId && one.place === card.place);
    openCard.set(context ? { ...card, cut: context.cut } : null);
  }, [card, found, level, pageNumber, aids, slice]);

  const toggleCard = (context) => {
    openNote.set(null);
    if (sameCard(openCard.get(), pageNumber, context)) { openCard.set(null); return; }
    openCard.set({ cardId: context.cardId, page: pageNumber, place: context.place, cut: context.cut });
    markCardRead(aids.sha, context.cardId, { page: pageNumber, place: context.place });
  };

  // Back to where a card was read, with the card open there.
  const goEarlier = (cardId) => {
    const where = readCards(aids.sha)[cardId];
    if (!where) return;
    openNote.set(null);
    openCard.set({ cardId, page: where.page, place: where.place, cut: null });
    placeSpot(doc, aids.data, cardId, where.place).then((spot) => { if (spot) onFollowLink?.({ page: spot.page, y: spot.y }); }).catch(() => {});
  };

  const marksRef = useRef(marks);
  marksRef.current = marks;
  const hideTimer = useRef(null);
  const keep = () => { if (hideTimer.current != null) window.clearTimeout(hideTimer.current); hideTimer.current = null; };
  const letGo = () => {
    keep();
    hideTimer.current = window.setTimeout(() => {
      hideTimer.current = null;
      const showing = openNote.get();
      if (showing?.page === pageNumber && !showing.pinned) openNote.set(null);
    }, NOTE_GRACE_MS);
  };
  useEffect(() => keep, []);

  const toggleRef = useRef(toggleCard);
  toggleRef.current = toggleCard;

  // The pointer over the words: which mark it is on, found by where it is.
  useEffect(() => {
    const holder = holderRef.current;
    if (!holder || !marks.length || tool !== 'arrow') return undefined;
    const under = (event) => {
      if (event.target.closest?.('.aid-note, .aid-strip, .aid-card, .paper-clip, .pin, .thing-bar')) return null;
      const box = holder.getBoundingClientRect();
      if (!box.width || !box.height) return null;
      const x = (event.clientX - box.left) / box.width;
      const y = (event.clientY - box.top) / box.height;
      for (const mark of marksRef.current) {
        const piece = markHolds(mark, x, y);
        if (piece >= 0) return { mark, piece };
      }
      return null;
    };
    const move = (event) => {
      // A finger taps; a pointer dragging is selecting words, not asking about one.
      if (event.pointerType === 'touch' || event.buttons) return;
      if (event.target.closest?.('.aid-note')) { keep(); return; }
      const over = under(event);
      if (over?.mark.kind === 'context') holder.dataset.overAid = 'context';
      else delete holder.dataset.overAid;
      const showing = openNote.get();
      if (!over || over.mark.kind === 'context') {
        if (showing?.page === pageNumber && !showing.pinned) letGo();
        return;
      }
      keep();
      if (showing?.page === pageNumber && showing.key === over.mark.key) return;
      // A note pinned by a tap or the keyboard gives way to the word the
      // pointer comes to rest on: one note at a time.
      openNote.set({ page: pageNumber, key: over.mark.key, piece: over.piece, pinned: false });
    };
    const leave = () => {
      delete holder.dataset.overAid;
      const showing = openNote.get();
      if (showing?.page === pageNumber && !showing.pinned) letGo();
    };
    const click = (event) => {
      if (event.button !== 0 || !window.getSelection()?.isCollapsed) return;
      const over = under(event);
      if (!over) return;
      if (over.mark.kind === 'context') { toggleRef.current(over.mark); return; }
      const showing = openNote.get();
      const pinnedHere = showing?.pinned && showing.page === pageNumber && showing.key === over.mark.key;
      keep();
      openNote.set(pinnedHere ? null : { page: pageNumber, key: over.mark.key, piece: over.piece, pinned: true });
    };
    holder.addEventListener('pointermove', move);
    holder.addEventListener('pointerleave', leave);
    holder.addEventListener('click', click);
    return () => {
      holder.removeEventListener('pointermove', move);
      holder.removeEventListener('pointerleave', leave);
      holder.removeEventListener('click', click);
      delete holder.dataset.overAid;
    };
  }, [holderRef, marks.length > 0, tool, pageNumber]);

  const shown = note?.page === pageNumber ? marks.find((mark) => mark.key === note.key) ?? null : null;

  // A note this page shows goes at a press anywhere else, and at Escape.
  useEffect(() => {
    if (!shown) return undefined;
    const press = (event) => {
      if (event.target.closest?.('.aid-note')) return;
      const showing = openNote.get();
      if (showing?.pinned && showing.page === pageNumber) {
        // A press on the same word is its own click's to answer.
        const holder = holderRef.current;
        const box = holder?.getBoundingClientRect();
        const mark = marksRef.current.find((one) => one.key === showing.key);
        if (box?.width && mark && holder.contains(event.target)
          && markHolds(mark, (event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height) >= 0) return;
        openNote.set(null);
      }
    };
    const key = (event) => {
      if (event.key !== 'Escape') return;
      const showing = openNote.get();
      if (showing?.page !== pageNumber) return;
      event.stopPropagation();
      openNote.set(null);
    };
    document.addEventListener('pointerdown', press, true);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', press, true);
      document.removeEventListener('keydown', key, true);
    };
  }, [Boolean(shown), pageNumber, holderRef]);

  if (!marks.length) return null;

  const noteId = `aid-note-${pageNumber}`;
  // Beside the line the pointer is on, and under the phrase's last line:
  // a note never covers the words it is about.
  const beside = shown ? shown.boxes[Math.min(note.piece ?? 0, shown.boxes.length - 1)] : null;
  const under = shown ? shown.boxes[shown.boxes.length - 1] : null;
  const noteBox = shown ? { x: beside.x, w: beside.w, y: shown.boxes[0].y, h: under.y + under.h - shown.boxes[0].y } : null;

  // Above the words where there is no room under them: at the page's foot,
  // and just over the line an open card cuts the page on.
  const floor = slice?.part === 'head' ? slice.cut : 1;
  const above = Boolean(noteBox) && noteBox.y + noteBox.h > floor - 0.09 && noteBox.y > 0.12;

  return (
    <div className="aid-layer">
      {marks.map((mark) => {
        const open = mark.kind === 'context' && sameCard(card, pageNumber, mark);
        return (
          <React.Fragment key={mark.key}>
            {mark.boxes.map((box, i) => (
              <span key={i} className={`aid-mark is-${mark.kind}${open ? ' is-open' : ''}`} style={markStyle(box)} aria-hidden="true" />
            ))}
            {/* The mark's key: for the keyboard and for what reads the page
                aloud. The pointer goes through it to the words. */}
            <button
              type="button"
              className="aid-key"
              style={boxStyle(mark.boxes[0])}
              data-aid-key={mark.key}
              aria-label={mark.kind === 'gloss' ? mark.phrase : mark.kind === 'context' ? `Context: ${mark.title}` : `${mark.title}: see earlier note`}
              aria-describedby={shown?.key === mark.key ? noteId : undefined}
              aria-expanded={mark.kind === 'context' ? open : undefined}
              onFocus={(event) => {
                if (mark.kind === 'context' || !event.currentTarget.matches(':focus-visible')) return;
                openNote.set({ page: pageNumber, key: mark.key, piece: 0, pinned: true });
              }}
              onBlur={(event) => {
                if (event.relatedTarget?.closest?.('.aid-note')) return;
                if (openNote.get()?.key === mark.key && openNote.get()?.page === pageNumber) openNote.set(null);
              }}
              onClick={(event) => {
                event.stopPropagation();
                if (mark.kind === 'context') toggleCard(mark);
                else if (mark.kind === 'earlier') goEarlier(mark.cardId);
                else openNote.set(shown?.key === mark.key ? null : { page: pageNumber, key: mark.key, piece: 0, pinned: true });
              }}
            />
            {mark.kind === 'context' && (
              <button
                type="button"
                tabIndex={-1}
                className={`aid-strip${mark.strip.margin ? ' in-margin' : ''}${open ? ' is-open' : ''}`}
                style={{
                  left: `${mark.strip.x * 100}%`,
                  top: `${mark.strip.y * 100}%`,
                  height: `${mark.strip.h * 100}%`,
                  maxWidth: `${mark.strip.room * 100}%`,
                  '--line': mark.strip.h,
                }}
                title={`Context: ${mark.title}`}
                aria-hidden="true"
                onClick={(event) => { event.stopPropagation(); toggleCard(mark); }}
              >
                <span className="aid-strip-kind">Context</span>
                <span className="aid-strip-title">{mark.title}</span>
              </button>
            )}
          </React.Fragment>
        );
      })}
      {shown && noteBox && (
        <span
          id={noteId}
          role="note"
          className={`aid-note${above ? ' is-above' : ''}`}
          style={{
            ...(noteBox.x + noteBox.w / 2 > 0.55
              ? { right: `${Math.max(0, 1 - noteBox.x - noteBox.w) * 100}%` }
              : { left: `${noteBox.x * 100}%` }),
            ...(above ? { bottom: `${(1 - noteBox.y) * 100}%` } : { top: `${(noteBox.y + noteBox.h) * 100}%` }),
          }}
          onPointerEnter={keep}
          onPointerLeave={() => { if (!openNote.get()?.pinned) letGo(); }}
        >
          {shown.kind === 'gloss' ? shown.note : (
            <>
              See earlier note:{' '}
              <button
                type="button"
                className="aid-note-link"
                onClick={(event) => { event.stopPropagation(); goEarlier(shown.cardId); }}
                onBlur={() => { if (openNote.get()?.key === shown.key) openNote.set(null); }}
              >
                {shown.title}
              </button>
            </>
          )}
        </span>
      )}
    </div>
  );
}

/**
 * A context card, open under its paragraph. It lives in the lower half
 * of a page cut in two (AidedPage): its foot sits on the cut, and the
 * half below is moved down by its height, so nothing covers the passage
 * above. Always the same shape: a title, the explanation, the line on why
 * it matters here, sometimes a picture, Collapse, and the other scenes
 * that lean on the same custom.
 */
export function ContextCard({ doc, aids, slice, onFollowLink }) {
  const card = cardOf(aids, slice.cardId);
  const place = card?.places[slice.place];
  const ref = useRef(null);
  const [pictured, setPictured] = useState(true);

  // The half below moves down by as much as the card is tall.
  useLayoutEffect(() => {
    // The page's own element: its ref is not set yet when this first runs.
    const element = ref.current;
    const holder = element?.closest('.pdf-page');
    if (!holder) return undefined;
    const tell = () => holder.style.setProperty('--card-h', `${element.offsetHeight}px`);
    tell();
    const observer = new ResizeObserver(tell);
    observer.observe(element);
    return () => { observer.disconnect(); holder.style.removeProperty('--card-h'); };
  }, []);

  const collapse = (focusBack = false) => {
    const key = `c:${slice.cardId}:${slice.place}`;
    openCard.set(null);
    if (focusBack) window.requestAnimationFrame(() => document.querySelector(`[data-aid-key="${key}"]`)?.focus());
  };

  useEffect(() => { ref.current?.focus({ preventScroll: true }); }, [slice.cardId, slice.place]);

  if (!card || !place) return null;
  const others = card.places.map((other, index) => ({ ...other, index })).filter((other) => other.index !== slice.place);
  const goTo = (other) => {
    placeSpot(doc, aids.data, card.id, other.index).then((spot) => {
      if (!spot) return;
      onFollowLink?.({ page: spot.page, y: spot.y });
      // Which of the page's phrases it is: its own small note says.
      openNote.set({ page: spot.page, key: spot.key, piece: 0, pinned: true });
    }).catch(() => {});
  };
  const titleId = `aid-card-${card.id}`;

  return (
    <section
      ref={ref}
      className="aid-card"
      style={{ bottom: `${(1 - slice.cut) * 100}%` }}
      role="region"
      aria-labelledby={titleId}
      tabIndex={-1}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.stopPropagation();
        collapse(true);
      }}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div className="aid-card-body">
        <p className="aid-card-kind">Context</p>
        <h3 className="aid-card-title" id={titleId}>{card.title}</h3>
        {card.picture && pictured && (
          <figure className="aid-card-picture">
            <img
              src={aids.resolve(card.picture.url)}
              alt={card.picture.caption}
              width={card.picture.width || undefined}
              height={card.picture.height || undefined}
              loading="lazy"
              onError={() => setPictured(false)}
            />
            <figcaption>
              <a href={card.picture.source} target="_blank" rel="noreferrer noopener">{card.picture.caption}, from Wikipedia</a>
            </figcaption>
          </figure>
        )}
        {card.body.map((paragraph, i) => <p key={i}>{paragraph}</p>)}
        <p className="aid-card-why"><strong>Why it matters here</strong> {place.why}</p>
        <div className="aid-card-foot">
          <button type="button" className="aid-card-collapse" onClick={() => collapse(true)}>Collapse</button>
          {others.length > 0 && (
            <span className="aid-card-others">
              <span className="aid-card-others-name">Also on</span>
              {others.map((other) => (
                <button key={other.index} type="button" className="aid-card-other" title={`Go to this scene on page ${other.page}`} onClick={() => goTo(other)}>
                  page {other.page}
                </button>
              ))}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}

/**
 * A page, and the context card open on it. With one open, the page is
 * shown as two halves of itself: the first down to the end of the card's
 * paragraph, the second from there on, moved down by the card's height.
 * Each half is the whole page, cut off at the line (styles.js, "A page cut
 * in two"), so everything on it, its words, ink and anchors, is where it
 * always is on its own half and works as it always does.
 */
export function AidedPage({ Page, ...props }) {
  const card = useSyncExternalStore(openCard.subscribe, openCard.get, () => null);
  const level = useSyncExternalStore(subscribeAidLevel, aidLevel, () => 'none');
  const mine = props.aids && level === 'cards' && card?.page === props.pageNumber && card.cut != null ? card : null;
  const cardId = mine?.cardId, place = mine?.place, cut = mine?.cut;
  const head = useMemo(() => (cardId ? { part: 'head', cardId, place, cut } : null), [cardId, place, cut]);
  const tail = useMemo(() => (cardId ? { part: 'tail', cardId, place, cut } : null), [cardId, place, cut]);
  return (
    <>
      <Page key="page" {...props} slice={head} />
      {tail && <Page key="tail" {...props} initiallyNear slice={tail} />}
    </>
  );
}
