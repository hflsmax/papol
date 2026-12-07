import React, { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  aidKinds, anyAidKind, subscribeAidKinds, openNote, openCard,
  pageAids, markHolds,
} from './readingAids.js';

/**
 * The reading aids on one page (readingAids.js): the marks under its
 * glossed words and context phrases, and the one note showing. A
 * character's name wears no mark at all: a press on it shows who that
 * is, in the same note.
 *
 * Nothing here sits between the pointer and the words: the marks let it
 * through, and what is under it is found by where it is, as a citation
 * is, so marked words are still selected, copied and searched as any
 * others. Each mark also has a key of its own for the keyboard: Tab
 * reaches it, which shows a gloss's note; Enter opens a context's card;
 * Escape puts either away.
 */

const NOTHING = Object.freeze({ glosses: [], contexts: [], people: [] });
const NO_KINDS = Object.freeze({ glosses: false, cards: false, characters: false });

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
  const kinds = useSyncExternalStore(subscribeAidKinds, aidKinds, () => NO_KINDS);
  const note = useSyncExternalStore(openNote.subscribe, openNote.get, () => null);
  const card = useSyncExternalStore(openCard.subscribe, openCard.get, () => null);
  const [found, setFound] = useState(NOTHING);
  const foundFor = useRef(null);
  const wanted = anyAidKind(kinds) && (near || card?.page === pageNumber);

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

  // What is shown of them, each kind where the reader has it shown: a
  // gloss (a word underlined, its note under the pointer); a context (a
  // phrase tinted, a press opening its card where the reader is), every
  // place the text leans on it alike; and a character's name, with
  // nothing drawn and nothing under the pointer, where a press says who
  // it is.
  const marks = useMemo(() => {
    const part = (mark) => !slice || (slice.part === 'head' ? mark.boxes[0].y < slice.cut : mark.boxes[0].y >= slice.cut);
    const glosses = !kinds.glosses ? [] : found.glosses.map((gloss) => ({ ...gloss, kind: 'gloss' }));
    const contexts = !kinds.cards ? [] : found.contexts.map((context) => {
      return { ...context, kind: 'context', title: cardOf(aids, context.cardId)?.title ?? '' };
    });
    const people = !kinds.characters ? [] : (found.people || []).map((person) => ({ ...person, kind: 'person', phrase: person.name, note: person.who }));
    return [...contexts, ...glosses, ...people].filter(part).sort((a, b) => a.boxes[0].y - b.boxes[0].y || a.boxes[0].x - b.boxes[0].x);
  }, [found, kinds, slice, aids]);

  // A card opened by its place alone does not say how far down the page
  // it opens: this page says.
  useEffect(() => {
    if (!card || card.page !== pageNumber || slice?.part === 'tail') return;
    if (!kinds.cards) { openCard.set(null); return; }
    if (card.cut != null || foundFor.current?.aids !== aids) return;
    const context = found.contexts.find((one) => one.cardId === card.cardId && one.place === card.place);
    openCard.set(context ? { ...card, cut: context.cut } : null);
  }, [card, found, kinds, pageNumber, aids, slice]);

  const toggleCard = (context) => {
    openNote.set(null);
    if (sameCard(openCard.get(), pageNumber, context)) { openCard.set(null); return; }
    openCard.set({ cardId: context.cardId, page: pageNumber, place: context.place, cut: context.cut });
  };

  const marksRef = useRef(marks);
  marksRef.current = marks;
  // A note under the pointer comes with the pointer and goes with it, at
  // once: only one pinned by a tap or the keyboard stays to be read into.
  const letGo = () => {
    const showing = openNote.get();
    if (showing?.page === pageNumber && !showing.pinned) openNote.set(null);
  };

  const toggleRef = useRef(toggleCard);
  toggleRef.current = toggleCard;

  // The pointer over the words: which mark it is on, found by where it is.
  useEffect(() => {
    const holder = holderRef.current;
    if (!holder || !marks.length || tool !== 'arrow') return undefined;
    const under = (event) => {
      if (event.target.closest?.('.aid-note, .aid-card, .paper-clip, .pin, .thing-bar')) return null;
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
      if (event.target.closest?.('.aid-note')) return;
      const over = under(event);
      if (over?.mark.kind === 'context') holder.dataset.overAid = 'context';
      else delete holder.dataset.overAid;
      const showing = openNote.get();
      // A character's name is as any other word under the pointer.
      if (over?.mark.kind === 'person') {
        if (showing?.page === pageNumber && !showing.pinned) letGo();
        return;
      }
      if (!over || over.mark.kind === 'context') {
        if (showing?.page === pageNumber && !showing.pinned) letGo();
        return;
      }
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
            {mark.kind !== 'person' && mark.boxes.map((box, i) => (
              <span key={i} className={`aid-mark is-${mark.kind}${open ? ' is-open' : ''}`} style={markStyle(box)} aria-hidden="true" />
            ))}
            {/* The mark's key: for the keyboard and for what reads the page
                aloud. The pointer goes through it to the words. A
                character has one on a page, where the page first names
                them. */}
            {(mark.kind !== 'person' || mark.first) && <button
              type="button"
              className="aid-key"
              style={boxStyle(mark.boxes[0])}
              data-aid-key={mark.key}
              aria-label={mark.kind === 'gloss' ? mark.phrase : mark.kind === 'person' ? `Who is ${mark.name}` : `Context: ${mark.title}`}
              aria-describedby={shown?.key === mark.key ? noteId : undefined}
              aria-expanded={mark.kind === 'context' ? open : undefined}
              onFocus={(event) => {
                if (mark.kind !== 'gloss' || !event.currentTarget.matches(':focus-visible')) return;
                openNote.set({ page: pageNumber, key: mark.key, piece: 0, pinned: true });
              }}
              onBlur={(event) => {
                if (event.relatedTarget?.closest?.('.aid-note')) return;
                if (openNote.get()?.key === mark.key && openNote.get()?.page === pageNumber) openNote.set(null);
              }}
              onClick={(event) => {
                event.stopPropagation();
                if (mark.kind === 'context') toggleCard(mark);
                else openNote.set(shown?.key === mark.key ? null : { page: pageNumber, key: mark.key, piece: 0, pinned: true });
              }}
            />}
          </React.Fragment>
        );
      })}
      {shown && noteBox && (
        <span
          id={noteId}
          role="note"
          className={`aid-note${above ? ' is-above' : ''}${note.pinned ? '' : ' is-passing'}`}
          style={{
            ...(noteBox.x + noteBox.w / 2 > 0.55
              ? { right: `${Math.max(0, 1 - noteBox.x - noteBox.w) * 100}%` }
              : { left: `${noteBox.x * 100}%` }),
            ...(above ? { bottom: `${(1 - noteBox.y) * 100}%` } : { top: `${(noteBox.y + noteBox.h) * 100}%` }),
          }}
          onPointerLeave={() => { if (!openNote.get()?.pinned) letGo(); }}
        >
          {shown.kind === 'person' && <strong className="aid-note-name">{shown.name}</strong>}
          {shown.note}
        </span>
      )}
    </div>
  );
}

/**
 * A context card, open a line over its phrase. It lives in the lower half
 * of a page cut in two (AidedPage): its foot sits on the cut, and the
 * half below, its phrase with it, is moved down by its height, so nothing
 * of the page is covered. Always the same shape: a title and the
 * explanation. It is closed as it was opened, by a press on its phrase,
 * by a press anywhere else outside it, or with Escape.
 */
export function ContextCard({ doc, aids, slice, onFollowLink }) {
  const card = cardOf(aids, slice.cardId);
  const place = card?.places[slice.place];
  const ref = useRef(null);

  // The half below moves down by as much as the card is tall, and the
  // window goes down the page with it: the phrase stays where it was
  // pressed, and what is over the card moves up to make its room. Where
  // that would put the card's head out of sight, the window stops short.
  useLayoutEffect(() => {
    // The page's own element: its ref is not set yet when this first runs.
    const element = ref.current;
    const holder = element?.closest('.pdf-page');
    if (!holder) return undefined;
    const scroller = holder.closest('.pages');
    let held = 0;
    // Only what is under the card moves; a card under the window moves nothing in it.
    const inWindow = () => scroller && element.getBoundingClientRect().bottom < scroller.getBoundingClientRect().bottom;
    const tell = () => {
      const height = element.offsetHeight;
      const first = held === 0;
      holder.style.setProperty('--card-h', `${height}px`);
      if (height !== held && inWindow()) scroller.scrollTop += height - held;
      held = height;
      if (first && scroller) {
        const over = scroller.getBoundingClientRect().top + 12 - element.getBoundingClientRect().top;
        if (over > 0) scroller.scrollTop -= over;
      }
    };
    tell();
    const observer = new ResizeObserver(tell);
    observer.observe(element);
    return () => {
      observer.disconnect();
      if (held && inWindow()) scroller.scrollTop -= held;
      holder.style.removeProperty('--card-h');
    };
  }, []);

  const collapse = (focusBack = false) => {
    const key = `c:${slice.cardId}:${slice.place}`;
    openCard.set(null);
    if (focusBack) window.requestAnimationFrame(() => document.querySelector(`[data-aid-key="${key}"]`)?.focus());
  };

  useEffect(() => { ref.current?.focus({ preventScroll: true }); }, [slice.cardId, slice.place]);

  // A click anywhere else closes it, unless that click is selecting
  // words or was answered by a phrase (its own, which closes it, or
  // another, whose card is open by then).
  useEffect(() => {
    const click = (event) => {
      if (event.button !== 0 || event.target.closest?.('.aid-card')) return;
      if (!window.getSelection()?.isCollapsed) return;
      const open = openCard.get();
      window.setTimeout(() => { if (open && openCard.get() === open) openCard.set(null); }, 0);
    };
    document.addEventListener('click', click, true);
    return () => document.removeEventListener('click', click, true);
  }, []);

  if (!card || !place) return null;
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
        {card.body.map((paragraph, i) => <p key={i}>{paragraph}</p>)}
      </div>
    </section>
  );
}

/**
 * A page, and the context card open on it. With one open, the page is
 * shown as two halves of itself: the first down to the line over the
 * card's phrase, the second from there on, moved down by the card's height.
 * Each half is the whole page, cut off at the line (styles.js, "A page cut
 * in two"), so everything on it, its words, ink and anchors, is where it
 * always is on its own half and works as it always does.
 */
export function AidedPage({ Page, ...props }) {
  const card = useSyncExternalStore(openCard.subscribe, openCard.get, () => null);
  const kinds = useSyncExternalStore(subscribeAidKinds, aidKinds, () => NO_KINDS);
  const mine = props.aids && kinds.cards && card?.page === props.pageNumber && card.cut != null ? card : null;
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
