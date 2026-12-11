import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { getNook } from '../api/people.js';
import { insertMention, insertPaperMention, mentionQuery, mentionedIn, paperByline, paperQuery } from '../mentions.js';
import { plainTitle } from '../texTitle.js';
import Avatar from './Avatar.jsx';

// The papers a member can name anywhere: those in their nook, the newest
// first, and those of their projects that the nook lists. Asked for when
// an "@" is first typed, and kept a minute, so every box on a page asks once.
const KEPT_MS = 60_000;
let kept = null; // { me, at, papers }
export function myPapers(me) {
  if (kept && kept.me === me && Date.now() - kept.at < KEPT_MS) return kept.papers;
  const papers = getNook(me).then((nook) => [...(nook.papers ?? []), ...(nook.project_papers ?? [])]
    .filter((paper) => paper?.sha256 && paper.title)
    .sort((a, b) => String(b.created_at ?? b.added_at ?? '').localeCompare(String(a.created_at ?? a.added_at ?? ''))));
  kept = { me, at: Date.now(), papers };
  papers.catch(() => { if (kept?.papers === papers) kept = null; });
  return papers;
}

const NONE = [];

/**
 * Naming a friend or a paper in a writing box: type "@" and pick.
 *
 * `field` is the ref of a MarkdownField, `people` the users who can be
 * named there, and `initial` whom the words name already ({ uuid, name }),
 * for words being reworded. With `me`, the writer's uuid, their papers are
 * offered under the people, and before them any `papers` the place itself
 * holds (a project's). A person picked is written as their name and sent
 * beside the words; a paper picked is written as a link to it, and is the
 * words' own (mentions.js). It answers with:
 *
 *   keyDown(event)  to call first from the box's onKeyDown; true when the
 *                   key was the list's (arrows, Enter, Tab, Escape)
 *   look()          to call after the words or the caret change
 *   names           for the box's mentionNames, so a name is drawn as one
 *   mentioned(text) the uuids of those the words still name, to send
 *   reset()         once the words are sent
 *   list            the list itself, to render anywhere: it is drawn over
 *                   the page, under the caret
 */
export function useMentions(field, people = [], initial = [], { me = null, papers: here = NONE } = {}) {
  const [picked, setPicked] = useState(initial);
  const [asking, setAsking] = useState(null); // { at, query, items: [{ person } | { paper }], end, rect }
  const [mine, setMine] = useState(NONE);
  const papers = useMemo(() => {
    const seen = new Set();
    return [...here, ...mine].filter((paper) => paper?.sha256 && !seen.has(paper.sha256) && seen.add(paper.sha256));
  }, [here, mine]);
  const papersNow = useRef(papers);
  papersNow.current = papers;
  const loaded = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const [on, setOn] = useState(0);
  const asked = useRef(null);
  asked.current = asking;

  const look = useCallback(() => {
    const box = field.current;
    const caret = box?.selection;
    // The writer's papers are asked for once an "@" is first typed here.
    if (me && !loaded.current && box?.value.includes('@')) {
      loaded.current = true;
      myPapers(me).then((next) => {
        if (!alive.current) return;
        papersNow.current = [...papersNow.current, ...next];
        setMine(next);
        if (field.current?.selection) look();
      }).catch(() => { loaded.current = false; });
    }
    const flat = caret && caret[0] === caret[1];
    const who = flat && people.length ? mentionQuery(box.value, caret[0], people) : null;
    const what = flat && papersNow.current.length ? paperQuery(box.value, caret[0], papersNow.current, people) : null;
    if (!who && !what) { setAsking(null); return; }
    const { at, query } = who ?? what;
    const items = [...(who?.people ?? []).map((person) => ({ person })), ...(what?.papers ?? []).map((paper) => ({ paper }))];
    const rect = box.caretRect();
    setAsking({ at, query, items, end: caret[0], rect: rect && { left: rect.left, top: rect.top, bottom: rect.bottom } });
    setOn((now) => (asked.current?.query === query ? Math.min(now, items.length - 1) : 0));
  }, [field, people, me]);

  const pick = useCallback((item) => {
    const from = asked.current;
    if (!from || !item) return;
    const { person, paper } = item;
    if (person) setPicked((now) => [...now.filter((p) => p.uuid !== person.uuid), { uuid: person.uuid, name: person.display_name }]);
    setAsking(null);
    field.current?.edit((now) => (person ? insertMention({ ...now, end: from.end }, from.at, person) : insertPaperMention({ ...now, end: from.end }, from.at, paper)));
  }, [field]);

  const keyDown = useCallback((event) => {
    const from = asked.current;
    if (!from || event.nativeEvent?.isComposing) return false;
    const count = from.items.length;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOn((now) => (now + (event.key === 'ArrowDown' ? 1 : count - 1)) % count);
      return true;
    }
    if ((event.key === 'Enter' || event.key === 'Tab') && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      pick(from.items[Math.min(on, count - 1)]);
      return true;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      setAsking(null);
      return true;
    }
    return false;
  }, [on, pick]);

  // The list follows the caret, not the page: it goes when either moves away.
  useEffect(() => {
    if (!asking) return undefined;
    const close = () => setAsking(null);
    const moved = () => { if (!field.current?.selection) close(); };
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    document.addEventListener('selectionchange', moved);
    return () => {
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
      document.removeEventListener('selectionchange', moved);
    };
  }, [Boolean(asking), field]);

  const names = useMemo(() => picked.map((p) => p.name), [picked]);
  const mentioned = useCallback((text) => mentionedIn(text, picked).map((p) => p.uuid), [picked]);
  const reset = useCallback((to = []) => { setPicked(to); setAsking(null); }, []);

  const list = asking?.rect ? createPortal(
    <MentionList asking={asking} on={Math.min(on, asking.items.length - 1)} onPick={pick} onOver={setOn} />, document.body,
  ) : null;

  return { keyDown, look, names, mentioned, reset, list, open: Boolean(asking) };
}

const WIDTH = 260;
// A title needs more room than a name.
const WIDTH_PAPERS = 340;

const PAPER_GLYPH = (
  <svg className="mention-list-glyph" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10.5a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5Z" /><path d="M14 3.5V8h4M9.5 12.5h5M9.5 16h5" />
  </svg>
);

function MentionList({ asking, on, onPick, onOver }) {
  const box = useRef(null);
  const { rect, items } = asking;
  const firstPaper = items.findIndex((item) => item.paper);
  const width = Math.min(firstPaper === -1 ? WIDTH : WIDTH_PAPERS, window.innerWidth - 16);
  // Under the caret, or over it where the window ends first.
  const room = window.innerHeight - rect.bottom;
  const tall = Math.min(items.length, 6) * 40 + 10;
  const above = room < tall + 12 && rect.top > room;
  const left = Math.max(8, Math.min(rect.left - 12, window.innerWidth - width - 8));
  useEffect(() => { box.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [on]);
  return (
    <ul
      ref={box} className="mention-list" role="listbox" aria-label={firstPaper === -1 ? 'Friends to mention' : firstPaper === 0 ? 'Papers to mention' : 'Friends and papers to mention'}
      style={{ left, width, ...(above ? { bottom: window.innerHeight - rect.top + 6 } : { top: rect.bottom + 6 }) }}
      // A press on the list must not take the caret out of the box.
      onMouseDown={(event) => event.preventDefault()}
    >
      {items.map((item, at) => (item.person ? (
        <li
          key={item.person.uuid} role="option" aria-selected={at === on} className={at === on ? 'is-on' : undefined}
          onMouseEnter={() => onOver(at)} onClick={() => onPick(item)}
        >
          <Avatar user={item.person} className="mini-avatar" />
          <span className="mention-list-name">{item.person.display_name}</span>
          {item.person.affiliation && <span className="mention-list-from">{item.person.affiliation}</span>}
        </li>
      ) : (
        <li
          key={item.paper.sha256} role="option" aria-selected={at === on}
          className={`is-paper${at === firstPaper ? ' is-first' : ''}${at === on ? ' is-on' : ''}`}
          onMouseEnter={() => onOver(at)} onClick={() => onPick(item)}
        >
          {PAPER_GLYPH}
          <span className="mention-list-paper">
            <span className="mention-list-name">{plainTitle(item.paper.title)}</span>
            {paperByline(item.paper) && <span className="mention-list-from">{paperByline(item.paper)}</span>}
          </span>
        </li>
      )))}
    </ul>
  );
}
