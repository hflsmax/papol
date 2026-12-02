import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { insertMention, mentionQuery, mentionedIn } from '../mentions.js';
import Avatar from './Avatar.jsx';

/**
 * Naming a friend in a writing box: type "@" and pick.
 *
 * `field` is the ref of a MarkdownField, `people` the users who can be
 * named there, and `initial` whom the words name already ({ uuid, name }),
 * for words being reworded. It answers with:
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
export function useMentions(field, people = [], initial = []) {
  const [picked, setPicked] = useState(initial);
  const [asking, setAsking] = useState(null); // { at, query, people, rect }
  const [on, setOn] = useState(0);
  const asked = useRef(null);
  asked.current = asking;

  const look = useCallback(() => {
    const box = field.current;
    const caret = box?.selection;
    const found = caret && caret[0] === caret[1] && people.length ? mentionQuery(box.value, caret[0], people) : null;
    if (!found) { setAsking(null); return; }
    const rect = box.caretRect();
    setAsking({ ...found, end: caret[0], rect: rect && { left: rect.left, top: rect.top, bottom: rect.bottom } });
    setOn((now) => (asked.current?.query === found.query ? Math.min(now, found.people.length - 1) : 0));
  }, [field, people]);

  const pick = useCallback((person) => {
    const from = asked.current;
    if (!from || !person) return;
    setPicked((now) => [...now.filter((p) => p.uuid !== person.uuid), { uuid: person.uuid, name: person.display_name }]);
    setAsking(null);
    field.current?.edit((now) => insertMention(now, from.at, person));
  }, [field]);

  const keyDown = useCallback((event) => {
    const from = asked.current;
    if (!from || event.nativeEvent?.isComposing) return false;
    const count = from.people.length;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOn((now) => (now + (event.key === 'ArrowDown' ? 1 : count - 1)) % count);
      return true;
    }
    if ((event.key === 'Enter' || event.key === 'Tab') && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      pick(from.people[Math.min(on, count - 1)]);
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
    <MentionList asking={asking} on={Math.min(on, asking.people.length - 1)} onPick={pick} onOver={setOn} />, document.body,
  ) : null;

  return { keyDown, look, names, mentioned, reset, list, open: Boolean(asking) };
}

const WIDTH = 260;

function MentionList({ asking, on, onPick, onOver }) {
  const box = useRef(null);
  const { rect, people } = asking;
  // Under the caret, or over it where the window ends first.
  const room = window.innerHeight - rect.bottom;
  const tall = Math.min(people.length, 6) * 40 + 10;
  const above = room < tall + 12 && rect.top > room;
  const left = Math.max(8, Math.min(rect.left - 12, window.innerWidth - WIDTH - 8));
  useEffect(() => { box.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [on]);
  return (
    <ul
      ref={box} className="mention-list" role="listbox" aria-label="Friends to mention"
      style={{ left, width: WIDTH, ...(above ? { bottom: window.innerHeight - rect.top + 6 } : { top: rect.bottom + 6 }) }}
      // A press on the list must not take the caret out of the box.
      onMouseDown={(event) => event.preventDefault()}
    >
      {people.map((person, at) => (
        <li
          key={person.uuid} role="option" aria-selected={at === on} className={at === on ? 'is-on' : undefined}
          onMouseEnter={() => onOver(at)} onClick={() => onPick(person)}
        >
          <Avatar user={person} className="mini-avatar" />
          <span className="mention-list-name">{person.display_name}</span>
          {person.affiliation && <span className="mention-list-from">{person.affiliation}</span>}
        </li>
      ))}
    </ul>
  );
}
