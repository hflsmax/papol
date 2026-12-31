import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  deletePost, editDig, editPost, findDigs, getDig, markProjectItemRead, postInDig, removeDig, setDigFiles, startDig, subjectKey,
} from '../api/projects.js';
import appLimits from '../appLimits.js';
import { confirmAction } from '../confirmAction';
import { AttachedDraft, AttachTools, useAttaching } from './Attaching.jsx';
import { useDigTags } from './DigTagPicker.jsx';
import { useMentions } from './MentionPicker.jsx';
import Face from './Face.jsx';
import { formatKey, FormatToggle, FormatTools, MentionTool } from './FormatTools.jsx';
import MarkdownField from './MarkdownField.jsx';
import PaperTitle from './PaperTitle.jsx';
import { Said } from './Said.jsx';
import ThreadComposer from './ThreadComposer.jsx';
import { when } from './when.js';
import { plainTitle } from '../texTitle.js';
import { useDismiss } from '../useDismiss.js';

// A dig: one member's writing about one thing the project holds, which
// anyone in the project can post in. A thing holds one dig per member who
// dug it. Digging and posting are two acts: a dig is written as its own
// text, and a post is added to a dig that is there. The pin opens the
// card, drawn like a card on a board, right where you are, on your own dig
// if you have one. The same pin and card serve a paper, a card on a board
// and an annotation; never the project, a board as a whole, or another
// dig. (In code the pin and card keep their first name, Talk.)
// With no project (`projectUuid` null) the dig is personal: its writer's
// own. Their friends read it and post in it while the paper is on a
// public shelf, and its writer posts in it from the start, with nobody
// else there too (`can_post` is false only where the service that keeps
// posts cannot be reached: the Mac, offline).
// A dig's own words carry pictures and files, attached as they are
// written or reworded (Attaching.jsx) and kept by the service
// (`discussion.files`).
// A post is written as a reply in a thread is, in the same box
// (ThreadComposer.jsx): words with the bar's marks, pictures and files
// attached, and someone who sees the dig named with "@". It is read as a
// reply is, in the same row (Said.jsx).

const POST_LIMIT = appLimits.text.dig_post;
const NOBODY = [];

export { when };

export function kindOf(subject) {
  return subjectKey(subject).split(':')[0];
}

// The dig mark: a spade, tipped as if in use. Its blade takes the accent
// wash once there is a dig to open.
export function TalkGlyph({ outline = false }) {
  return (
    <svg className={`talk-glyph${outline ? ' is-outline' : ''}`} viewBox="0 0 24 24" aria-hidden="true">
      <g transform="rotate(32 12 12)"><path className="talk-glyph-blade" d="M6.8 10.5h10.4v4.6c0 3-2.4 5.6-5.2 7.1-2.8-1.5-5.2-4.1-5.2-7.1Z" /><path d="M12 10.5V4.2M9.6 2.2h4.8v2H9.6Z" /></g>
    </svg>
  );
}

function plural(count, one, many) {
  return `${count} ${count === 1 ? one : many}`;
}

// The pin: the one mark for a dig, and the one way to attach a dig to
// anything. Every thing that can hold a dig wears one, at the right end of
// its header line. Empty, it is a faint outline with a plus that shows when
// you reach for its thing; with a dig, it is filled and carries the count,
// and a gold dot when others have written since you looked. Pressing it
// opens the dig card beside it. Anything else that opens a dig (a row in a
// list, the latest words on a card) opens the same card, with no mark of
// its own.
// A pin can arrive open on one of its digs (`openOn`): a link to that dig
// lands on its thing with the dig already showing. Where the dig is shown
// somewhere else already (the viewer's margin), `onPress` takes the press
// instead of opening a card of the pin's own.
export function TalkPin({
  projectUuid, subject, label, summary, currentUser, onChanged, size = 'md', className = '', title, openOn = null, onPress = null, startOpen = false, reopen = null, unnamed = false, quiet = false,
}) {
  const [open, setOpen] = useState(Boolean(openOn) || startOpen);
  const [asked, setAsked] = useState(openOn);
  const [local, setLocal] = useState(null);
  const pin = useRef(null);
  const host = useTalkHost(pin, open);
  const key = subjectKey(subject);
  const state = local ?? summary ?? null;
  // Every dig on the thing and every post in them.
  const count = (state?.dig_count ?? (state?.uuid ? 1 : 0)) + (state?.post_count ?? 0);
  const dug = count > 0;
  // In the viewer the pin wears no dot (`quiet`): what is new is told in
  // the project, not over the page being read. A dig opened is read all the same.
  const fresh = !quiet && Boolean(state?.is_new);

  useEffect(() => { setLocal(null); }, [summary?.post_count, summary?.uuid]);
  // A dig read in the card is read on the pin, and wherever else it shows.
  const read = useCallback((uuid) => {
    const next = pinRead(state, uuid);
    setLocal(next);
    onChanged?.(key, next);
  }, [state, key, onChanged]);
  // `reopen` is a value that changes when the pin's thing is reached for
  // again (a paint pressed once more): a card that was closed comes back.
  const reopened = useRef(reopen);
  useEffect(() => {
    if (reopened.current === reopen) return;
    reopened.current = reopen;
    if (reopen != null && !onPress) setOpen(true);
  }, [reopen, onPress]);

  const changed = useCallback((discussion, total) => {
    const next = discussion
      ? { uuid: discussion.uuid, dig_count: total?.digs ?? 1, post_count: total?.posts ?? discussion.posts.length, is_new: false, voices: uniqueVoices([{ user: discussion.owner }, ...discussion.posts]), digs: total?.list }
      : { uuid: null, post_count: 0, is_new: false, voices: [] };
    setLocal(next);
    onChanged?.(key, next, discussion);
  }, [key, onChanged]);

  const words = dug
    ? `${plural(count, 'piece', 'pieces')} of writing about ${plainTitle(label)}${fresh ? ', new' : ''}. Open the dig`
    : `Dig ${plainTitle(label)}`;
  return (
    <span className={`talk-pin-wrap talk-${size} ${className}`}>
      <button
        ref={pin}
        type="button"
        className={`talk-pin${dug ? '' : ' is-empty'}${fresh ? ' is-new' : ''}${open ? ' is-open' : ''}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={words}
        title={title ?? 'Dig'}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); if (onPress) onPress(); else setOpen(!open); }}
      >
        <TalkGlyph outline={!dug} />
        {count > 0 && <span className="talk-count">{count > 99 ? '99+' : count}</span>}
      </button>
      {host && createPortal(
        <TalkCard
          anchor={pin}
          projectUuid={projectUuid}
          subject={key}
          label={label}
          dig={asked}
          currentUser={currentUser}
          unnamed={unnamed}
          news={newDigs(state)}
          onRead={read}
          onChanged={changed}
          onClose={() => { setOpen(false); setAsked(null); pin.current?.focus({ preventScroll: true }); }}
        />,
        host,
      )}
    </span>
  );
}

// Anything can open a talk card, not only a pin: a row in a list of what
// is being said opens the same card beside itself.
export function TalkOpener({ projectUuid, subject, label, dig, currentUser, onChanged, onClosed, className = '', title, children }) {
  const [open, setOpen] = useState(false);
  const self = useRef(null);
  const key = subjectKey(subject);
  const changed = useCallback((discussion) => { onChanged?.(key, null, discussion); }, [key, onChanged]);
  return (
    <>
      <button
        ref={self} type="button" className={className} title={title} aria-expanded={open} aria-haspopup="dialog"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); setOpen(!open); }}
      >
        {children}
      </button>
      {open && createPortal(
        <TalkCard
          anchor={self} projectUuid={projectUuid} subject={key} label={label} dig={dig} currentUser={currentUser}
          onChanged={changed} onClose={() => { setOpen(false); self.current?.focus({ preventScroll: true }); onClosed?.(); }}
        />,
        document.body,
      )}
    </>
  );
}

function uniqueVoices(posts) {
  const seen = new Map();
  posts.forEach((post) => { if (!seen.has(post.user.uuid)) seen.set(post.user.uuid, post.user); });
  return [...seen.values()];
}

// The card is drawn in a portal, but React still passes its events up to
// whatever holds the pin: a paper row that selects itself on focus, a board
// card that drags on pointerdown. They stop at the card.
const stop = (e) => e.stopPropagation();
const CONTAINED = {
  onPointerDown: stop, onMouseDown: stop, onClick: stop, onDoubleClick: stop, onFocus: stop, onBlur: stop,
  onKeyDown: stop, onKeyUp: stop, onWheel: stop, onTouchStart: stop,
};

const CARD_WIDTH = 360;
const GAP = 10;

// Where the card goes: beside the pin, below it when there is room and
// above it when not, and never off the screen. On a phone it is a sheet.
function place(anchor, card) {
  const pin = anchor.getBoundingClientRect();
  const width = Math.min(CARD_WIDTH, window.innerWidth - 16);
  if (window.innerWidth <= 560) return { sheet: true, width: window.innerWidth };
  const height = card?.offsetHeight ?? 320;
  // Opened from a list at the side, the card sits beside the list, not over it.
  if (anchor.closest('.project-talk') && pin.left - width - GAP >= 8) {
    const left = pin.left - width - GAP;
    const top = Math.max(8, Math.min(pin.top, window.innerHeight - height - 8));
    return { sheet: false, width, left, top, originX: width, originY: 0 };
  }
  const left = Math.max(8, Math.min(pin.left + pin.width / 2 - 28, window.innerWidth - width - 8));
  const below = pin.bottom + GAP;
  const above = pin.top - GAP - height;
  const top = below + height <= window.innerHeight - 8 || above < 8 ? Math.max(8, Math.min(below, window.innerHeight - height - 8)) : above;
  return {
    sheet: false, width, left, top,
    originX: pin.left + pin.width / 2 - left, originY: top >= pin.bottom ? 0 : height,
  };
}

// Where a card opened from an element goes: into the scrolling page that
// holds it, when that page asks for its cards (data-talk-host), so the card
// scrolls with what it is about in the same frame; else over everything.
// On a phone the card is a sheet over everything.
function talkHost(element) {
  if (window.innerWidth <= 560) return document.body;
  return element?.closest?.('[data-talk-host]') ?? document.body;
}
// The host for a card opened from `ref`, known once that element is laid
// (a card can open on the first render, before it is).
export function useTalkHost(ref, open) {
  const [host, setHost] = useState(null);
  useLayoutEffect(() => { if (open) setHost(talkHost(ref.current)); }, [open, ref]);
  return open ? host : null;
}

// Digs seen in this tab, by where they were opened, so opening one again
// shows it at once while it is fetched again.
const seenTalk = new Map();

// Every card now shown, told of a press before anything else hears it.
// The press that keeps a card's words is often the one that takes the
// card away (the thing it stands by is let go), and what takes it away
// runs between one listener and the next: a listener of the card's own
// would be gone before its turn. This one is the window's first.
const openCards = new Set();
if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', (e) => { [...openCards].forEach((leaving) => leaving.current(e)); }, true);
}
const talkKey = (projectUuid, topic) => `${projectUuid}|${topic.subject}|${topic.dig ?? ''}`;

// Inline, the card is part of a page (a paper's brief) rather than a
// popover: it is not placed, closes on nothing, and opens at its first post,
// the one that says what the dig is about.
// With conversation dates name only the day (the time shows on hover).
// The box that posts comes when Reply is pressed, wherever a dig shows:
// a word on the top line of the last thing said in it, beside the emoji button.
// `prompt` is what the box that starts my dig says while it is empty.
// `about` is drawn on the dig's own line, after its date: what the dig is on.
// `lead` is drawn under that line, over the dig's words: the piece of the
// page it is on, as a thread shows the passage it started from.
// With tucked, the box that starts your dig and the box that posts are each
// one thin line with a send button at its end, opening downward when pressed.
// What a change leaves on the thing: how many digs and posts it holds, and
// each dig, oldest first, whose it is.
function tally(next, all) {
  const others = all.filter((d) => d.uuid !== next.uuid);
  const list = [...others, { uuid: next.uuid, owner: next.owner, created_at: next.created_at, is_mine: next.is_mine }]
    .map((d) => ({ uuid: d.uuid, owner: d.owner, created_at: d.created_at, is_new: false }))
    .sort((a, b) => String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')));
  return { digs: others.length + 1, posts: others.reduce((n, d) => n + Number(d.post_count ?? 0), next.posts.length), list };
}

// The digs on a thing that hold news for the reader, from its pin: each
// dig says so itself, and a pin from before the server listed them says
// it of the one it opens.
export function newDigs(pin) {
  if (pin?.digs?.length) return pin.digs.filter((d) => d.is_new).map((d) => d.uuid);
  return pin?.is_new && pin.uuid ? [pin.uuid] : [];
}

// A pin once one of its digs is read: new only while another still is.
export function pinRead(pin, uuid) {
  if (!pin) return pin;
  const digs = pin.digs?.map((d) => (d.uuid === uuid ? { ...d, is_new: false } : d));
  const left = Boolean(digs?.some((d) => d.is_new));
  return { ...pin, digs, is_new: left, unread: left ? pin.unread : 0 };
}

// One dig read as a conversation: the dig's words, its posts a step in,
// Edit and Delete on each of your
// own. The same in a paper's brief, the Digs tab and the viewer's margin.
export function DigThread(props) {
  return <TalkCard inline single conversation tucked {...props} />;
}

export function TalkCard({
  anchor, projectUuid, subject, label, dig = null, currentUser, onChanged, onClose, inline = false, askBeforeRemoving = true, focus = false, unread = 0, seekUnread = () => true,
  single = false, conversation = false, tucked = false, only = false, about = null, lead = null, prompt = 'Your dig', unnamed = false,
  // What the page has read for the card, where it reads the digs of many
  // cards in one go (PaperBrief.jsx): `{ digs, discussion }`, or null while
  // it is on its way. The card then asks for nothing itself.
  given,
  // Where whoever shows the card keeps which dig is open (the viewer's
  // margin, whose faces say so too): a chip pressed is handed to it.
  onPick = null,
  // The digs here that hold news for the reader (`news`, their uuids),
  // where the card is what reads them: one shown is marked read in its
  // project, through the last thing it shows, and `onRead` is told.
  news = null, onRead = null,
}) {
  const [topic, setTopic] = useState({ subject, label, dig });
  const [digs, setDigs] = useState(() => given?.digs ?? seenTalk.get(talkKey(projectUuid, topic))?.digs ?? []);
  const [discussion, setDiscussion] = useState(() => (given ? given.discussion : seenTalk.get(talkKey(projectUuid, topic))?.discussion));
  const [error, setError] = useState(null);
  const [body, setBody] = useState('');
  // The box that posts is not there until Reply is pressed, under the
  // last thing said in the dig; it folds away again once it has posted, or when left empty. A dig shows as what was said, not as a
  // box to fill, and a page of many digs is not a page of many boxes.
  const [replying, setReplying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(false);
  // The buttons that format are folded away until asked for.
  const [formatting, setFormatting] = useState(false);
  // Another dig brought into the card starts at the word again.
  useEffect(() => { setReplying(false); }, [discussion?.uuid]);
  // The box comes where Reply was pressed, and is brought
  // into sight where the page ends short of it.
  useEffect(() => {
    if (replying) card.current?.querySelector('.talk-reply-box')?.scrollIntoView({ block: 'nearest' });
  }, [replying]);
  const [spot, setSpot] = useState(null);
  const [editing, setEditing] = useState(null);
  const card = useRef(null);
  const list = useRef(null);
  const box = useRef(null);
  // "#" in the box a dig is started in offers its writer's tags. The box
  // that posts in a dig offers none: a tag is its writer's own.
  const tagging = useDigTags(box);
  // A dig's own words name nobody, and name a paper with "@".
  const naming = useMentions(box, NOBODY, NOBODY, { me: currentUser?.uuid });
  const look = () => { tagging.look(); naming.look(); };
  // What the dig being started will carry; and what the open dig's own
  // words carry while they are reworded, as their box now has it (Said.jsx).
  const attaching = useAttaching({ noun: 'A dig', setError, onPicked: () => box.current?.focus() });
  const rewording = useRef(null);
  const onHome = topic.subject === subject;
  const shownSubject = useRef(topic.subject);
  // Where the dig open is kept outside the card (`onPick`), the card
  // follows it: another dig asked for is brought into this same card.
  const askedDig = useRef(dig);
  useEffect(() => {
    if (!onPick || askedDig.current === dig) return;
    askedDig.current = dig;
    setTopic((now) => (now.dig === dig ? now : { ...now, dig }));
  }, [dig, onPick]);
  const personal = !projectUuid;

  useEffect(() => {
    if (given !== undefined) {
      if (given) {
        setDigs(given.digs);
        // What was read before something was written here does not land over it.
        setDiscussion((now) => (now && given.discussion && now.uuid === given.discussion.uuid && String(now.updated_at) > String(given.discussion.updated_at) ? now : given.discussion));
      }
      return undefined;
    }
    let active = true;
    const last = seenTalk.get(talkKey(projectUuid, topic));
    // Another dig on the same thing, not yet read: the one showing stays
    // until it comes, so the card does not blink out between the two.
    const sameThing = shownSubject.current === topic.subject;
    shownSubject.current = topic.subject;
    if (last || !sameThing) {
      setDigs(last?.digs ?? []);
      setDiscussion(last?.discussion);
    }
    // The dig asked for, else the reader's own, else the latest; a thing
    // nobody has dug opens on the reader's own, to be written. A dig asked
    // for by name is read alongside the list.
    const named = topic.dig && topic.dig !== 'mine' ? topic.dig : null;
    // A friend's dig (`only`) is read by its name alone: the thing it is on
    // is not the reader's to list the digs of.
    Promise.all([only ? { digs: [] } : findDigs(projectUuid, topic.subject, { whole: !named }), named ? getDig(named) : null])
      .then(([found, fetched]) => {
        if (active) setDigs(found.digs ?? []);
        if (named) return fetched;
        const open = topic.dig === 'mine' ? found.mine : found.mine ?? found.digs?.[0]?.uuid ?? null;
        // The list carries the dig it opens on, where the service sent it.
        if (open && found.whole?.uuid === open) return found.whole;
        return open ? getDig(open) : null;
      })
      .then((next) => { if (active) setDiscussion(next); })
      .catch((err) => { if (active) { setError(err.message); setDiscussion(null); } });
    return () => { active = false; };
  }, [projectUuid, topic.subject, topic.dig, given]);

  useEffect(() => {
    if (discussion !== undefined) seenTalk.set(talkKey(projectUuid, topic), { digs, discussion });
  }, [discussion, digs]);

  const reading = useRef({ news, onRead, told: new Set() });
  reading.current.news = news;
  reading.current.onRead = onRead;
  useEffect(() => {
    const { told } = reading.current;
    if (!projectUuid || !discussion?.uuid || !reading.current.news?.includes(discussion.uuid)) return;
    const through = [discussion.created_at, ...(discussion.posts ?? []).map((post) => post.created_at)]
      .reduce((latest, at) => (String(at ?? '') > latest ? String(at) : latest), '');
    const key = `${discussion.uuid}:${through}`;
    if (!through || told.has(key)) return;
    told.add(key);
    const { uuid } = discussion;
    markProjectItemRead(projectUuid, 'dig', uuid, through)
      .then(() => reading.current.onRead?.(uuid))
      .catch(() => { told.delete(key); });
  }, [projectUuid, discussion]);

  const reposition = useCallback(() => {
    if (inline || !anchor.current) return;
    const next = place(anchor.current, card.current);
    // Hosted in a scrolling page, the card stands in the page's own terms.
    const host = card.current?.parentElement;
    if (!next.sheet && host && host !== document.body && host.matches('[data-talk-host]')) {
      const box = host.getBoundingClientRect();
      next.left += host.scrollLeft - box.left;
      next.top += host.scrollTop - box.top;
      // Never past the page's own edge, which stops short of its scroll bar.
      next.left = Math.min(next.left, host.scrollLeft + host.clientWidth - next.width - 8);
      next.hosted = true;
    }
    setSpot(next);
  }, [anchor, inline]);
  useLayoutEffect(() => { reposition(); }, [reposition, discussion]);
  useEffect(() => {
    if (inline) return undefined;
    // A hosted card scrolls with its page by itself; only a card over
    // everything follows its anchor on a scroll.
    const follow = () => { if (!card.current?.parentElement?.matches?.('[data-talk-host]')) reposition(); };
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', follow, true);
    return () => { window.removeEventListener('resize', reposition); window.removeEventListener('scroll', follow, true); };
  }, [reposition, inline]);

  useEffect(() => {
    if (inline) return undefined;
    const away = (e) => {
      if (card.current?.contains(e.target) || anchor.current?.contains(e.target)) return;
      // Answering "Delete this?" is not leaving the card.
      // Nor is picking whom to name, from the list drawn over the page.
      if (e.target.closest?.('.papol-confirm-overlay, .mention-list')) return;
      onClose();
    };
    // Escape while rewording drops the edit, not the card.
    const escape = (e) => {
      // Nor, while someone is being picked to name, the list they are picked from.
      if (e.key !== 'Escape' || e.target.closest?.('.talk-post-edit') || document.querySelector('.mention-list')) return;
      e.stopPropagation();
      onClose();
    };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', escape, true);
    return () => { document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', escape, true); };
  }, [anchor, onClose, inline]);

  // A press anywhere else keeps what is being written: a dig being
  // started is dug, and its own words being reworded are saved, as their
  // buttons would. With no words there is nothing to keep, and it is
  // dropped as before. In a page as over one.
  const leaving = useRef(null);
  leaving.current = (e) => {
    if (card.current?.contains(e.target)) return;
    // Nor is answering a question asked over the page, or picking a tag
    // from the list drawn over it.
    if (e.target.closest?.('.papol-confirm-overlay, .mention-list')) return;
    if (discussion === null && currentUser) { if (body.trim()) send(); return; }
    if (!discussion || editing?.uuid !== discussion.uuid) return;
    if (editing.body.trim() && (editing.body.trim() !== discussion.text || rewording.current?.changed)) save();
    else setEditing(null);
  };
  useEffect(() => {
    openCards.add(leaving);
    return () => { openCards.delete(leaving); };
  }, []);

  useLayoutEffect(() => {
    if (discussion === undefined) return;
    const field = box.current;
    // The box a dig is started in; the one that posts takes the caret itself (ThreadComposer.jsx).
    if (!discussion && (!inline || body || focus)) field?.focus({ preventScroll: true });
    if (!discussion) field?.setSelectionRange(field.value.length, field.value.length);
    if (list.current && !inline) list.current.scrollTop = list.current.scrollHeight;
    // In a page, the reader lands on the first post they have not read,
    // unless the page says to stay where it opened.
    if (inline && discussion && unread > 0 && seekUnread()) {
      const fresh = list.current?.querySelector('.talk-post.is-new');
      if (fresh && fresh.getBoundingClientRect().top > window.innerHeight) fresh.scrollIntoView({ block: 'center' });
    }
  }, [discussion]);
  const toEnd = () => requestAnimationFrame(() => { if (list.current) list.current.scrollTop = list.current.scrollHeight; });

  // Asked for by its button, a dig waits for what is still uploading.
  // Kept by a press elsewhere (no event), it goes with what has arrived.
  const send = async (e) => {
    e?.preventDefault();
    const text = body.trim();
    if (!text || busy || (e && (attaching.storing || attaching.failed))) return;
    setBusy(true);
    setError(null);
    try {
      let next = await startDig(projectUuid, topic.subject, text);
      const files = attaching.sent();
      attaching.clear();
      // The dig is written whatever becomes of what it carries.
      if (files.length) next = await setDigFiles(next.uuid, files).catch((err) => { setError(`Your dig is written, but nothing was attached to it: ${err.message}`); return next; });
      setDiscussion(next);
      const listed = digs.some((d) => d.uuid === next.uuid) ? digs : [...digs, { uuid: next.uuid, owner: next.owner, is_mine: next.is_mine }];
      setDigs(listed);
      // Remembered here too: dug by a press elsewhere, the card may have
      // closed before the dig came back, and opens on it next time.
      seenTalk.set(talkKey(projectUuid, topic), { digs: listed, discussion: next });
      setBody('');
      toEnd();
      // The pin counts every dig on its thing and every post, this dig as
      // it now stands.
      if (onHome) onChanged?.(next, tally(next, digs));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  // A post in the open dig, as its box hands it over: words, what is
  // attached and whom the words name. The box says what went wrong.
  const reply = async ({ words, files, mentions }) => {
    setError(null);
    const next = await postInDig(discussion.uuid, words ?? '', files, mentions);
    setDiscussion(next);
    // The box goes with what it posted: the next post starts at Reply again.
    setReplying(false);
    toEnd();
    if (onHome) onChanged?.(next, tally(next, digs));
  };

  // The pin counts every dig on its thing and every post, this dig as it
  // now stands.
  const report = (next, all = digs) => {
    if (!onHome) return;
    onChanged?.(next, next ? tally(next, all) : undefined);
  };

  // Its writer rewords a post, or its owner the dig's own words. A post's
  // words can be emptied where what it carries is left to read.
  // `files` are what a post now carries, where that changed.
  const save = async (mentions = [], mayBeEmpty = false, files = undefined) => {
    const text = editing?.body.trim();
    if ((!text && !mayBeEmpty && !files?.length) || busy) return;
    setBusy(true);
    setError(null);
    try {
      // A dig's own words, and what they carry where that changed.
      const own = editing.uuid === discussion.uuid;
      const attached = own && rewording.current?.changed ? rewording.current.sent() : null;
      let next = !own ? await editPost(editing.uuid, text, mentions, files) : text !== discussion.text || !attached ? await editDig(editing.uuid, text) : discussion;
      if (attached) next = await setDigFiles(editing.uuid, attached);
      setDiscussion(next);
      seenTalk.set(talkKey(projectUuid, topic), { digs, discussion: next });
      setEditing(null);
      report(next);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  // Taking back a post leaves the dig; removing the dig takes its posts,
  // and the card moves on to the next dig on the thing, if any.
  const remove = async (post) => {
    const whole = post.uuid === discussion.uuid;
    // The viewer's margin removes a dig at once (askBeforeRemoving off).
    if ((!whole || askBeforeRemoving) && !(await confirmAction(whole ? (personal && !discussion.posts.length ? 'Remove this dig?' : 'Remove this dig and its posts?') : 'Delete this post?', { confirmLabel: 'Delete', destructive: true }))) return;
    setError(null);
    try {
      if (!whole) {
        const next = await deletePost(post.uuid);
        setDiscussion(next);
        report(next);
        return;
      }
      await removeDig(post.uuid);
      const rest = digs.filter((d) => d.uuid !== post.uuid);
      setDigs(rest);
      // A card for one dig alone, once yours is gone, is the line to write
      // it again, in the same place.
      if (single && post.is_mine) {
        setDiscussion(null);
        report(null, rest);
        return;
      }
      const after = rest.length ? await getDig(rest[rest.length - 1].uuid) : null;
      // Shown at once, not left to the topic's reload: a card already on
      // the reader's own ('mine', as a freshly dropped anchor opens) keeps
      // its topic, nothing reloads, and the removed dig stayed on screen.
      setDiscussion(after);
      report(after, rest);
      if (onPick) onPick(after ? after.uuid : 'mine');
      else setTopic({ ...topic, dig: after ? after.uuid : 'mine' });
    } catch (err) {
      setError(err.message);
    }
  };

  // The dig's own words come first, then every post in it.
  const posts = discussion
    ? [{ uuid: discussion.uuid, user: discussion.owner, body: discussion.text, created_at: discussion.created_at, edited_at: discussion.edited_at, is_mine: discussion.is_mine, reactions: discussion.reactions, files: discussion.files }, ...discussion.posts]
    : [];
  // Whom the reader can name in a post here: whoever else sees the dig
  // and is a friend of theirs, or in the project with them.
  const people = discussion?.mentionable ?? [];
  // The rewording of one thing said, for its row.
  const editOf = (post) => {
    if (editing?.uuid !== post.uuid) return null;
    const own = post.uuid === discussion.uuid;
    return {
      // A post's words can be emptied where what it carries is left to read.
      body: editing.body, ready: (files) => !busy && (Boolean(editing.body.trim()) || (!own && files > 0)),
      // A dig's own words are reworded with what they carry: its box adds
      // to it and takes from it, and says here how it stands. A post is
      // reworded in the box it was written in, with its bar.
      ...(own ? (discussion.is_mine ? { files: post.files ?? [], attached: rewording, fail: setError } : {})
        : { files: post.files ?? [], noun: 'A reply', fail: setError, bar: true, mentionLabel: 'Mention someone or a paper' }),
      change: (next) => setEditing({ uuid: post.uuid, body: next }),
      cancel: () => setEditing(null),
      // Whether it may be empty is for what it carries once saved to say.
      save: (mentions, files) => save(mentions, !own && (files ? files.length > 0 : (post.files ?? []).length > 0), files),
    };
  };
  // The emoji set on the dig's own words or on one post, as they now
  // stand. Nothing a pin counts: a reaction is nothing said.
  const reacted = (post, reactions) => setDiscussion((now) => (!now || now.uuid !== discussion.uuid ? now
    : post.uuid === now.uuid ? { ...now, reactions }
      : { ...now, posts: now.posts.map((p) => (p.uuid === post.uuid ? { ...p, reactions } : p)) }));
  const reactionsOf = (post) => ({
    kind: post.uuid === discussion.uuid ? 'dig' : 'post', uuid: post.uuid, reactions: post.reactions ?? [], onChanged: (next) => reacted(post, next),
  });
  const style = spot && !spot.sheet
    ? { left: spot.left, top: spot.top, width: spot.width, transformOrigin: `${spot.originX}px ${spot.originY}px` }
    : undefined;

  // Whose dig this is, when there is a choice, it is not yours, or yours is
  // still to be written: starting a dig always happens on your own chip. A
  // card opened on one dig alone (single) shows only that one.
  const owners = !single && !personal && discussion !== undefined && (digs.length > 1 || !digs.some((d) => d.is_mine));
  // A dig is started in the body, where its words will stand; the box at
  // the foot only ever adds a post to the dig that is open.
  const writing = discussion === null && currentUser;
  const whose = discussion && (discussion.is_mine ? 'your' : `${discussion.owner?.display_name?.split(' ')[0]}'s`);
  // Nothing to show yet: the dig is still being read. Said on the card
  // itself, not left for a stylesheet to find with :has(:empty), which
  // WebKit (the Mac app) does not look at again once the words arrive.
  const blank = !error && !discussion && !writing;
  // A dig is its words: what is attached goes with them, once it has arrived.
  const diggable = !busy && Boolean(body.trim()) && !attaching.storing && !attaching.failed;
  // At rest the box is one line; with the caret in it, or holding
  // anything, the bar that formats is under it, as under a reply.
  const open = active || Boolean(body) || attaching.files.length > 0;
  return (
    <section
      ref={card}
      className={`talk-card${inline ? ' is-inline' : ''}${conversation ? ' is-conversation' : ''}${spot?.sheet ? ' is-sheet' : ''}${spot?.hosted ? ' is-hosted' : ''}${spot ? ' is-placed' : ''}`}
      style={style}
      data-blank={blank || undefined}
      role={inline ? 'region' : 'dialog'}
      aria-label={`Digs on ${plainTitle(topic.label)}`}
      {...CONTAINED}
    >
      {/* Over the page, the card has no bar of its own: what it is about
          and the way to close it share one line. */}
      {/* `unnamed`: the card stands by the very thing it is about (an
          annotation picked out on its page), so it does not say where
          that is, and there is no line at all: a press anywhere else, or
          Escape, closes the card. */}
      {!inline && unnamed ? null : !inline ? (
        <div className="talk-card-top">
          <p className="talk-card-subject"><PaperTitle title={topic.label} /></p>
          <button type="button" className="talk-card-close" aria-label="Close" onClick={onClose}>×</button>
        </div>
      ) : !onHome && <p className="talk-card-subject"><PaperTitle title={topic.label} /></p>}
      {owners && (
        <nav className="talk-card-owners" aria-label="Whose dig">
          {digs.map((d) => (
            <button
              key={d.uuid} type="button" aria-pressed={discussion?.uuid === d.uuid}
              className={discussion?.uuid === d.uuid ? 'is-on' : ''}
              onClick={() => (onPick ? onPick(d.uuid) : setTopic({ ...topic, dig: d.uuid }))}
            >
              {d.owner && <Face user={d.owner} />}<span className="cap-text">{d.is_mine ? 'You' : d.owner?.display_name}</span>
            </button>
          ))}
          {/* Yours, not yet written: the same chip as the others', marked
              only by its dashed edge. */}
          {!digs.some((d) => d.is_mine) && currentUser && (
            <button
              type="button" className={`talk-card-yours${!discussion ? ' is-on' : ''}`} aria-pressed={!discussion}
              onClick={() => (onPick ? onPick('mine') : setTopic({ ...topic, dig: 'mine' }))}
            >
              <Face user={currentUser} /><span className="cap-text">You</span>
            </button>
          )}
        </nav>
      )}

      <div className="talk-card-body" ref={list}>
        {discussion === undefined ? null : writing ? (
          <form
            className={`talk-dig-new${tucked ? ' is-tucked' : ''}${open ? ' is-open' : ''}${attaching.over ? ' is-over' : ''}`} onSubmit={send}
            onFocus={() => setActive(true)} onBlur={(e) => { if (!attaching.picking.current && !e.currentTarget.contains(e.relatedTarget)) setActive(false); }} {...attaching.drop}
          >
            <Face user={currentUser} />
            <MarkdownField
              ref={box} rows={1} value={body} maxLength={POST_LIMIT} placeholder={prompt} aria-label={prompt}
              tags onChange={(e) => { setBody(e.target.value); look(); }} onKeyUp={look} onClick={look} onPaste={attaching.pasted}
              onKeyDown={(e) => { if (naming.keyDown(e) || tagging.keyDown(e) || formatKey(e, box)) return; if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send(e); }}
            />
            {/* Pressing a button must not take the caret out of the box. */}
            {open && formatting && (
              <span className="talk-dig-new-tools talk-dig-new-format" role="toolbar" aria-label="Formatting" onMouseDown={(e) => e.preventDefault()}>
                <FormatTools field={box} />
              </span>
            )}
            <span className="talk-dig-new-foot">
              <span className="talk-dig-new-tools" onMouseDown={(e) => e.preventDefault()}>
                {open && <FormatToggle on={formatting} onToggle={() => { setFormatting(!formatting); box.current?.focus(); }} />}
                {open && <MentionTool field={box} label="Mention a paper" look={look} />}
                <AttachTools attaching={attaching} filesOnly />
              </span>
              {tucked ? (
                <button type="submit" className="talk-send" disabled={!diggable} aria-label="Dig" title={attaching.storing ? 'Uploading…' : 'Dig (⌘↩)'}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6" /></svg>
                </button>
              ) : <button type="submit" className="primary" disabled={!diggable} title={attaching.storing ? 'Uploading…' : 'Dig (⌘↩)'}>Dig</button>}
            </span>
            <AttachedDraft attaching={attaching} />
            {tagging.list}
            {naming.list}
          </form>
        ) : posts.length === 0 ? null : (
          <>
            <ol className="talk-posts">
              {posts.map((post, index) => (
                <Said
                  key={post.uuid} user={post.user} at={post.created_at} mine={post.is_mine} words={post.body}
                  files={post.files} mentions={post.mentions} people={index === 0 ? [] : people} limit={POST_LIMIT} tagged={index === 0 && Boolean(post.is_mine)}
                  isNew={unread > 0 && index >= posts.length - unread} dateOnly={conversation} afterTime={index === 0 ? about : null} lead={index === 0 ? lead : null}
                  actionsLabel={index === 0 ? 'Dig actions' : 'Post actions'} react={currentUser ? reactionsOf(post) : null}
                  onReply={index === posts.length - 1 && !replying && (!personal || discussion.can_post) ? () => setReplying(true) : null}
                  editLabel="Edit" onEdit={() => setEditing({ uuid: post.uuid, body: post.body })} edit={editOf(post)}
                  removeLabel="Delete" onRemove={() => remove(post)}
                />
              ))}
            </ol>
          </>
        )}
      </div>

      {error && <p className="talk-card-error" role="alert">{error}</p>}
      {/* The box a reply in a thread is written in. It comes when Reply
          is pressed, under the last thing said (Said.jsx), and goes
          when it has posted or is left empty. */}
      {discussion && (!personal || discussion.can_post) && replying && (
        <ThreadComposer
          key={discussion.uuid} className={`talk-reply-box is-reply${tucked ? ' is-tucked' : ''}`} currentUser={currentUser} people={people} onSend={reply}
          label={`Reply to ${whose} dig`} placeholder="Reply" sendLabel="Reply" filesNoun="A reply" mentionLabel="Mention someone"
          autoFocus onLeft={(empty) => { if (empty) setReplying(false); }}
        />
      )}
    </section>
  );
}
