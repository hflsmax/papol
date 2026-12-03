import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { listTags } from '../api/papers.js';
import { listMyDigs, onMyDigsChanged } from '../api/projects.js';
import { insertTag, tagCounts, tagKey, tagQuery, tagsIn } from '../digTags.js';

/**
 * Tagging a dig in the box its own words are written in: type "#" and
 * pick one of your tags, or go on typing a new one. The list names the
 * tags and says nothing of how often each is used.
 *
 * Only a dig's own words take a tag, and only for their writer: a reply,
 * a post and a thread are talk with others, and offer none.
 *
 * `field` is the ref of a MarkdownField; with `enabled` false nothing is
 * ever offered. It answers with:
 *
 *   keyDown(event)  to call first from the box's onKeyDown; true when the
 *                   key was the list's (arrows, Enter, Tab, Escape)
 *   look()          to call after the words or the caret change
 *   list            the list itself, to render anywhere: it is drawn over
 *                   the page, under the caret
 *   hint(text)      the line under the box while the words hold a tag
 */

// The writer's tags, the most used first: those in their digs with how
// many digs carry each, then those on their papers that no dig has yet.
// One list by name: "#to-cite" in a dig is the paper tag "to cite".
export async function myTags() {
  const [digs, onPapers] = await Promise.all([listMyDigs().catch(() => []), Promise.resolve().then(listTags).catch(() => [])]);
  const tags = tagCounts(digs);
  const have = new Set(tags.map((tag) => tag.key));
  for (const tag of [...(onPapers ?? [])].sort((a, b) => String(a.name).localeCompare(String(b.name)))) {
    const key = tagKey(tag.name);
    if (!key || have.has(key)) continue;
    have.add(key);
    tags.push({ key, name: tag.name, count: 0 });
  }
  return tags;
}

export function useDigTags(field, enabled = true) {
  const [tags, setTags] = useState([]);
  const [asking, setAsking] = useState(null); // { at, query, tags, end, rect }
  const [on, setOn] = useState(0);
  const asked = useRef(null);
  asked.current = asking;

  // The writer's tags are asked for once a "#" is first typed here, and
  // again when one of their digs changes.
  const tagsNow = useRef(tags);
  tagsNow.current = tags;
  const loaded = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    const stop = onMyDigsChanged(() => { loaded.current = false; });
    return () => { alive.current = false; stop(); };
  }, []);

  const look = useCallback(() => {
    const box = field.current;
    if (!enabled) return;
    const caret = box?.selection;
    if (!loaded.current && box?.value.includes('#')) {
      loaded.current = true;
      myTags().then((next) => {
        if (!alive.current) return;
        tagsNow.current = next;
        setTags(next);
        if (field.current?.selection) look();
      }).catch(() => {});
    }
    const found = caret && caret[0] === caret[1] ? tagQuery(box.value, caret[0], tagsNow.current) : null;
    if (!found) { setAsking(null); return; }
    const rect = box.caretRect();
    setAsking({ ...found, end: caret[0], rect: rect && { left: rect.left, top: rect.top, bottom: rect.bottom } });
    setOn((now) => (asked.current?.query === found.query ? Math.min(now, found.tags.length - 1) : 0));
  }, [field, enabled]);

  const pick = useCallback((tag) => {
    const from = asked.current;
    if (!from || !tag) return;
    setAsking(null);
    field.current?.edit((now) => insertTag({ ...now, end: from.end }, from.at, tag));
  }, [field]);

  const keyDown = useCallback((event) => {
    const from = asked.current;
    if (!from || event.nativeEvent?.isComposing) return false;
    const count = from.tags.length;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOn((now) => (now + (event.key === 'ArrowDown' ? 1 : count - 1)) % count);
      return true;
    }
    if ((event.key === 'Enter' || event.key === 'Tab') && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      pick(from.tags[Math.min(on, count - 1)]);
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

  const list = asking?.rect ? createPortal(
    <TagList asking={asking} on={Math.min(on, asking.tags.length - 1)} onPick={pick} onOver={setOn} />, document.body,
  ) : null;

  return { keyDown, look, list, open: Boolean(asking), hint: tagHint };
}

// Said under the box while its words hold a tag: a tag is the writer's
// own, and whoever else reads the dig reads it as the words it is.
export function tagHint(text) {
  return tagsIn(text).length > 0 ? <p className="dig-tag-hint">Readers see your tags as plain text.</p> : null;
}

// As wide as its longest tag, within these, and a short row each.
const WIDTH = 200;
const ROW = 24;

function TagList({ asking, on, onPick, onOver }) {
  const box = useRef(null);
  const { rect, tags } = asking;
  // Under the caret, or over it where the window ends first.
  const room = window.innerHeight - rect.bottom;
  const tall = tags.length * ROW + 8;
  const above = room < tall + 12 && rect.top > room;
  const left = Math.max(8, Math.min(rect.left - 12, window.innerWidth - WIDTH - 8));
  useEffect(() => { box.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [on]);
  return (
    <ul
      ref={box} className="mention-list is-tags" role="listbox" aria-label="Your tags"
      style={{ left, maxWidth: WIDTH, ...(above ? { bottom: window.innerHeight - rect.top + 6 } : { top: rect.bottom + 6 }) }}
      // A press on the list must not take the caret out of the box.
      onMouseDown={(event) => event.preventDefault()}
    >
      {tags.map((tag, at) => (
        <li
          key={tag.key} role="option" aria-selected={at === on} className={`${at === on ? 'is-on' : ''}${tag.fresh ? ' is-fresh' : ''}`}
          onMouseEnter={() => onOver(at)} onClick={() => onPick(tag)}
        >
          {/* The mark stands a little apart from the word, as on a tag's chip. */}
          <span className="mention-list-name"><span className="mention-list-hash" aria-hidden="true">#</span>{tag.fresh ? tag.name : tag.name.replace(/\s+/g, '-')}</span>
          {tag.fresh && <span className="mention-list-from">New tag</span>}
        </li>
      ))}
    </ul>
  );
}
