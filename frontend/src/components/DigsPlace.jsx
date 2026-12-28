import React, { useEffect, useMemo, useState } from 'react';
import { EmptyBody } from './EmptyPlace';
import { forgetMyDigs, listMyDigs, onMyDigsChanged } from '../../../shared/api/projects.js';
import { oncePerReturn } from '../../../shared/onReturn.js';
import { digMatches, tagCounts, tagPieces, tagsIn } from '../../../shared/digTags.js';
import { paperName } from '../../../shared/paperName.js';
import { plainTitle } from '../../../shared/texTitle.js';
import { TalkGlyph } from '../../../shared/ui/Talk.jsx';
import { appPath } from '../base';
import { InWay } from './Way';

// Digs: every dig the member wrote, wherever it lives, gathered in one
// place and narrowed by the tags they typed in them. A tag is a "#word"
// in a dig's own words (shared/digTags.js); it is its writer's alone, so
// this place lists only their own digs. A row opens the dig where it
// lives: on its paper, at its mark in the viewer, or on its board.

const written = (at) => {
  const day = new Date(at);
  if (Number.isNaN(day.getTime())) return '';
  const sameYear = day.getFullYear() === new Date().getFullYear();
  return day.toLocaleDateString('en', sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', year: 'numeric' });
};

// The member's own digs, each with the tags in its words; asked for again
// when one of them is written, reworded or removed. Null until read.
export function useMyDigs(enabled = true) {
  const [state, setState] = useState({ digs: null, error: null });
  useEffect(() => {
    if (!enabled) { setState({ digs: null, error: null }); return undefined; }
    let active = true;
    const read = () => listMyDigs()
      .then((digs) => { if (active) setState({ digs: digs.map((dig) => ({ ...dig, tags: tagsIn(dig.text) })), error: null }); })
      .catch((err) => { if (active) setState((now) => ({ ...now, error: err.message })); });
    read();
    const stop = onMyDigsChanged(read);
    // A dig is written in the viewer or on a board's canvas, each a tab or
    // a window of its own: this one hears of it when it is come back to.
    const back = oncePerReturn(() => { if (document.visibilityState === 'visible') forgetMyDigs(); });
    window.addEventListener('focus', back);
    return () => { active = false; stop(); window.removeEventListener('focus', back); };
  }, [enabled]);
  return state;
}

// Where a dig lives, as its row says it, and the thing it is on by name.
export function digWhere(dig) {
  const { subject } = dig;
  if (subject.kind === 'card') return { on: 'On a card', name: subject.board_name ?? subject.label };
  if (subject.kind === 'annotation') return { on: subject.page ? `On page ${subject.page}` : 'On a mark', name: plainTitle(subject.paper_title ?? '') || 'A paper' };
  return { on: 'On the whole paper', name: plainTitle(subject.label ?? '') || 'A paper' };
}

// Where a dig opens: its paper's jacket, its mark in the viewer with the
// dig beside it, or the board its card is on. `leaves` says the link goes
// to an application of its own (the viewer, the canvas).
export function digHome(dig) {
  const { subject } = dig;
  if (subject.kind === 'card') return { href: appPath(`/boards/${subject.board_uuid}`), leaves: true };
  if (subject.kind === 'annotation') {
    return { href: appPath(`/viewer/?pdf=${subject.paper_sha256}&annotation=${subject.annotation_uuid}&dig=${dig.uuid}`), leaves: true };
  }
  return { href: appPath(`/paper/${paperName(subject.paper_sha256)}`), leaves: false };
}

// The tag the address asks for (?tag=), and a way to set it there, so a
// tag pressed in a dig lands here narrowed, and Back undoes a narrowing.
// The Mac app's list keeps its tag while a paper picked from it is open,
// whose address names no tag (`kept`).
const onDigs = () => /\/digs\/?$/.test(window.location.pathname);
export function useAskedTag({ kept = false } = {}) {
  const read = () => new URLSearchParams(window.location.search).get('tag');
  const [tag, setTag] = useState(read);
  useEffect(() => {
    const moved = () => { if (!kept || onDigs()) setTag(read()); };
    window.addEventListener('popstate', moved);
    return () => window.removeEventListener('popstate', moved);
  }, []);
  const pick = (next) => {
    const to = new URL(window.location.href);
    if (next) to.searchParams.set('tag', next); else to.searchParams.delete('tag');
    if (!kept || onDigs()) window.history.replaceState(window.history.state, '', `${to.pathname}${to.search}`);
    setTag(next);
  };
  return [tag, pick];
}

// A dig's words on its row, the tags in them tinted.
export function DigWords({ text }) {
  return tagPieces(text).map((piece, at) => (piece.key
    // eslint-disable-next-line react/no-array-index-key
    ? <span key={at} className="dig-row-tag">{piece.text}</span>
    // eslint-disable-next-line react/no-array-index-key
    : <React.Fragment key={at}>{piece.text}</React.Fragment>));
}

// The tags over the list, each with how many digs carry it; one pressed
// narrows the list to it, pressed again lets go.
export function DigTagChips({ tags, tag, onPick, className = 'desk-tags' }) {
  if (!tags.length) return null;
  return (
    <div className={className} role="group" aria-label="Tags in your digs">
      {tags.map((t) => (
        <button key={t.key} type="button" className={tag === t.key ? 'desk-tag is-on' : 'desk-tag'} aria-pressed={tag === t.key} onClick={() => onPick(tag === t.key ? null : t.key)}>
          <span aria-hidden="true">#</span>{t.name}<span className="desk-tag-count">{t.count}</span>
        </button>
      ))}
    </div>
  );
}

// What the list shows: the digs a tag and the typed filter leave.
export function shownDigs(digs, tag, search) {
  return (digs ?? []).filter((dig) => (!tag || dig.tags.some((t) => t.key === tag)) && digMatches(dig, search));
}

// The row in the nook's rail that leads here.
export function DigsRailRow({ on, count }) {
  return (
    <a className={on ? 'desk-row is-on' : 'desk-row'} href={appPath('/digs')} aria-current={on ? 'page' : undefined}>
      <span className="desk-mark desk-mark-dig"><TalkGlyph outline /></span>
      <span className="desk-row-name">Digs</span>
      {count != null && <span className="desk-count">{count}</span>}
    </a>
  );
}

export default function DigsPlace({ digs, error, bare = false }) {
  const [tag, setTag] = useAskedTag();
  const [search, setSearch] = useState('');
  const tags = useMemo(() => tagCounts(digs ?? []), [digs]);
  const shown = useMemo(() => shownDigs(digs, tag, search), [digs, tag, search]);
  // A tag asked for that no dig carries any more still shows as chosen,
  // so it can be let go.
  const chips = tag && !tags.some((t) => t.key === tag) ? [{ key: tag, name: tag, count: 0 }, ...tags] : tags;

  return (
    <>
      {!bare && <InWay><h2 id="desk-digs" className="desk-main-title">Digs<span className="desk-count">{digs ? shown.length : ''}</span></h2></InWay>}
      {digs?.length > 0 && (
        <div className="desk-filter">
          <input type="search" className="desk-search" value={search} placeholder="Filter digs" aria-label="Filter digs" onChange={(e) => setSearch(e.target.value)} />
          <div className="desk-chips"><DigTagChips tags={chips} tag={tag} onPick={setTag} /></div>
        </div>
      )}
      {digs == null ? (error && <p className="desk-none" role="alert">Your digs could not be read. {error}</p>)
          : shown.length === 0 && digs.length > 0 ? <p className="desk-none">No dig matches.</p> : (
            <table className="desk-table desk-digs-table">
              <thead>
                <tr>
                  <th scope="col" className="desk-col-title">Dig</th>
                  <th scope="col" className="desk-col-date">Written</th>
                </tr>
              </thead>
              {digs.length === 0 ? <EmptyBody columns={2} glyph="digs" label="No digs yet" /> : (
              <tbody>
                {shown.map((dig) => {
                  const where = digWhere(dig);
                  const home = digHome(dig);
                  return (
                    <tr key={dig.uuid}>
                      <td className="desk-col-title">
                        <a className="desk-dig-words" href={home.href} data-document={home.leaves ? '' : undefined}><DigWords text={dig.text} /></a>
                        <span className="desk-meta desk-dig-where">
                          <span className="desk-dig-on">{where.on}</span>
                          <span>{where.name}</span>
                          {dig.project && <span className="desk-dig-project">{dig.project.name}</span>}
                          {/* On a phone the row has no columns: when goes here. */}
                          <span className="desk-dig-when">{written(dig.created_at)}</span>
                        </span>
                      </td>
                      <td className="desk-col-date">{written(dig.created_at)}</td>
                    </tr>
                  );
                })}
              </tbody>
              )}
            </table>
          )}
    </>
  );
}
