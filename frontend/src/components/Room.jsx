import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import ShownButton from './ShownButton';
import EmptyPlace from './EmptyPlace';
import { Working } from '../../../shared/ui/Waiting.js';
import {
  askToJoinProject, findPeople, friendDigsOn, getProjectSuggestions, getRoom, getSuggestions, hideProjectSuggestion, hideSuggestion, markRoomSeen, startThread,
} from '../../../shared/api/friends.js';
import { acceptProjectInvitation, annotationViewerPath, declineProjectInvitation, listProjects, markDigsOn, showInLounge } from '../../../shared/api/projects.js';
import { plainWords } from '../../../shared/markdownFormat.js';
import { paperName } from '../../../shared/paperName.js';
import NewsDot from '../../../shared/ui/NewsDot.jsx';
import { FondnessGroup } from './Fondness';
import PaperQuick from './PaperQuick';
import PaperTitle from '../../../shared/ui/PaperTitle.jsx';
import Face, { FacesLead } from '../../../shared/ui/Face.jsx';
import { when } from '../../../shared/ui/Talk.jsx';
import { ReactionTally } from '../../../shared/ui/Reactions.jsx';
import { appPath } from '../base';
import { formatAuthors } from '../paperFormat';
import { keep, kept } from '../lastMember';
import { friendActs, loadFriends, useFriends } from '../friendsStore';
import { InWay, WayShown } from './Way';
import FriendButton from './FriendButton';
import { friendsFolded, rememberFriendsFolded } from '../friendsFold.js';
import { useNarrow } from '../useNarrow.js';
import ThreadComposer from '../../../shared/ui/ThreadComposer.jsx';
import { DESKTOP } from '../../../shared/desktopShell';
import { narrowed, setLounge, useLounge } from '../loungeStore';
import { inLounge } from '../projectLounge.js';
import { useProjectRead } from '../projectReads.js';
import { openRow } from '../rowOpen.js';
import { useRowStays } from '../rowStays.js';
import { useKept } from '../useKept.js';
import BoardJacket from './BoardJacket';
import { PaperWays } from './PaperBrief';
import ProjectDig from './ProjectDig';
import FriendDig from './FriendDig.jsx';
import { RowUnfolded, ThreadUnfolded } from './RowUnfolded';

const first = (user) => user?.display_name?.split(' ')[0] ?? 'Someone';

// Where a row's things open, each as what its link is given. The link on
// a row's title is spread over its mark and the title's column
// (.room-row-text in applicationStyles.js), which are pressed anywhere. A
// lounge's rows are given links that unfold them where they are
// (Unfolding); these are where the things themselves live.
export const RoomLinks = createContext({
  paper: (sha256) => ({ href: appPath(`/paper/${paperName(sha256)}`) }),
  // The viewer, from the glyph on a paper's row. A project's rows open it
  // with the project on, and say what follows a paper added to my nook
  // from its row (`added`).
  read: (sha256) => READ(sha256),
  dig: (sha256, dig) => ({ href: appPath(`/paper/${paperName(sha256)}#dig-${dig.uuid}`) }),
  board: (uuid) => ({ href: appPath(`/board/${uuid}`) }),
  thread: (uuid) => ({ href: appPath(`/thread/${uuid}`) }),
});
const READ = (sha256) => ({ href: appPath(`/viewer/?pdf=${sha256}`) });
const metaOf = (paper) => [formatAuthors(paper.authors), paper.year, paper.journal].filter(Boolean).join(' · ');

// What someone did with a paper, in a line: their face, the act, their
// words if they wrote any, and when. A dig or a post in one leads to that
// dig on the paper's jacket, where it is read whole and posted in; the
// card a face brings out says what was done and holds no dig.
function Line({ line, paper, currentUser }) {
  const links = useContext(RoomLinks);
  const whose = line.dig?.owner?.uuid === currentUser.uuid ? 'your' : line.dig?.owner?.uuid === line.user.uuid ? 'their' : `${first(line.dig?.owner)}’s`;
  const place = line.dig?.page ? ` on page ${line.dig.page}` : '';
  const did = line.did === 'added' ? 'added it'
      : line.did === 'dug' ? `dug${place}`
        : `posted in ${whose} dig${place}`;
  const words = line.words && (
    <span className="room-words">“{line.words}”</span>
  );
  return (
    <li className={`room-line is-${line.did}`}>
      <span className="room-said">
        <span className="room-did">{did[0].toUpperCase() + did.slice(1)}</span>
        <time dateTime={line.at} title={when(line.at, { time: true })}>{when(line.at)}</time>
        {line.dig ? (
          <a className="room-dig-open" {...links.dig(paper.sha256, line.dig)}>
            {words}
            {line.dig.post_count > 0 && <span className="room-posts">{line.dig.post_count} {line.dig.post_count === 1 ? 'post' : 'posts'}</span>}
          </a>
        ) : words}
      </span>
    </li>
  );
}

// A face in a row leads to its person's nook, and resting on it brings up
// what they did. Where nothing can rest, the first press brings that up
// and the next one leads.
export function Who({ user, children }) {
  const shown = useRef(false);
  const press = (event) => {
    if (shown.current || !window.matchMedia?.('(hover: none)').matches) return;
    event.preventDefault();
    shown.current = true;
    event.currentTarget.focus();
  };
  return (
    <span className="room-who">
      <a
        className="room-who-face" href={appPath(`/u/${user.uuid}`)} aria-label={`${user.display_name}’s nook`}
        onClick={press} onBlur={() => { shown.current = false; }}
      >
        <FacesLead.Provider value={false}><Face user={user} /></FacesLead.Provider>
      </a>
      <div className="room-pop">
        <div className="room-pop-who">
          <Face user={user} />
          <a className="room-person" href={appPath(`/u/${user.uuid}`)}>{user.display_name}</a>
        </div>
        {children}
      </div>
    </span>
  );
}

// One plain line of what someone did, for a row that is not a paper.
export function Said({ at, children }) {
  return (
    <div className="room-line">
      <span className="room-said">
        <span className="room-did">{children}</span>
        <time dateTime={at} title={when(at, { time: true })}>{when(at)}</time>
      </span>
    </div>
  );
}

function PaperWho({ user, lines, paper, currentUser }) {
  return (
    <Who user={user}>
      <ul className="room-lines">
        {lines.map((line) => (
          <Line key={`${line.did}:${line.dig?.uuid ?? ''}`} line={line} paper={paper} currentUser={currentUser} />
        ))}
      </ul>
    </Who>
  );
}

// Each person once, in the order their newest line came, with their lines.
function byPerson(lines) {
  const people = new Map();
  for (const line of lines) {
    if (!people.has(line.user.uuid)) people.set(line.user.uuid, { user: line.user, lines: [] });
    people.get(line.user.uuid).lines.push(line);
  }
  return [...people.values()];
}

// What a row is about, said by one mark at its head, the same place on
// every row: a page for a paper, a spade for a dig, two bubbles, one answering the other, for a
// thread, cards for a board, a folder for a project. The spade is the dig's mark
// wherever a dig is (Talk.jsx), and the folder is the one the paper's jacket
// uses.
const MARKS = {
  paper: ['Paper', <><path d="M7 3h7l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z" /><path d="M14 3v4h4M9 12h6M9 16h6" /></>],
  dig: ['Dig', <g transform="rotate(32 12 12)"><path d="M6.8 10.5h10.4v4.6c0 3-2.4 5.6-5.2 7.1-2.8-1.5-5.2-4.1-5.2-7.1Z" /><path d="M12 10.5V4.2M9.6 2.2h4.8v2H9.6Z" /></g>],
  thread: ['Thread', <><path d="M5.5 4h8A2.5 2.5 0 0 1 16 6.5v4a2.5 2.5 0 0 1-2.5 2.5H9l-3.5 3v-3A2.5 2.5 0 0 1 3 10.5v-4A2.5 2.5 0 0 1 5.5 4Z" /><path d="M18.5 9.5A2.5 2.5 0 0 1 21 12v4a2.5 2.5 0 0 1-2.5 2.5v2.5l-3-2.5h-3.2a2.5 2.5 0 0 1-2.2-1.3" /></>],
  board: ['Board', <><rect x="3.5" y="4" width="7.5" height="9" rx="1" /><rect x="13" y="4" width="7.5" height="5.5" rx="1" /><rect x="13" y="11.5" width="7.5" height="8.5" rx="1" /><rect x="3.5" y="15" width="7.5" height="5" rx="1" /></>],
  project: ['Project', <path d="M3.5 7a1 1 0 0 1 1-1H9l2 2h8.5a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1Z" />],
};
// A row that comes from a project wears the colour that project has for
// its reader, down its left edge and on its mark: the rows of one project
// are told from the friends' rows, and from another project's, before a
// word of them is read.
const fromStyle = (color) => (color ? { '--from-project': color } : undefined);

export function RowMark({ kind }) {
  const [name, paths] = MARKS[kind];
  return <span className={`room-mark is-${kind}`} role="img" aria-label={name} title={name}><svg viewBox="0 0 24 24" aria-hidden="true">{paths}</svg></span>;
}

// How many digs a row's paper or board has, said in its line of small
// words. One dig that leads its row is not counted aloud: the row is it.
function DigCount({ uuids, quiet = false }) {
  const count = uuids.length;
  if (!count) return null;
  const said = quiet && count === 1 ? '' : `${count} ${count === 1 ? 'dig' : 'digs'}`;
  return <>{said && ' · '}<span className="room-digs-said" data-dig-count={count} data-digs={uuids.join(' ')}>{said}</span></>;
}

// A row whose latest news is a dig is the dig's row: the spade at its
// head, the words last written there where a title would be, and under
// them what it is on (the paper or board, said and not a link of its own:
// the row has one thing to press) and how many digs that has. A row with no dig, or with something later than its
// digs, is the paper's or the board's own. `link` is the way to the dig.
function DigLed({ words, isNew, link, name, uuids, tail }) {
  return (
    <>
      <RowMark kind="dig" />
      <a className="room-thread-open" {...link}>
        <span className="desk-title room-title room-thread-about">{words || 'A dig'}</span>
        {isNew && <NewsDot />}
      </a>
      <span className="desk-meta room-meta"><span className="room-dig-on">{name}</span><DigCount uuids={uuids} quiet />{tail}</span>
    </>
  );
}

// The digs on a row's paper, and the one that leads the row when a dig is
// the latest thing done with it. A project's lounge says which
// (projectLounge.js, dig_line); the friends' Lounge sends its lines the
// newest first.
function dugOn(row) {
  const said = row.lines.filter((line) => line.dig);
  return {
    lead: row.dig_line !== undefined ? row.dig_line : (row.lines[0]?.dig ? row.lines[0] : null),
    uuids: row.digs ? row.digs.map((each) => each.dig.uuid) : [...new Set(said.map((line) => line.dig.uuid))],
  };
}

// In a project's lounge a row unfolds the digs gathered under it (`open`).
// Unfolded, it is the paper's own row whatever led it, since the digs are
// whole just below, and it carries the paper's ways in (`ways`) where its
// glyphs were: the same things to do, said in words.
export function PaperRow({ row, currentUser, tail = null, open = false, ways = null, from = null }) {
  const links = useContext(RoomLinks);
  const dug = dugOn(row);
  const led = !open && dug.lead;
  const text = (
    <div className="room-row-text">
      {led ? (
        <DigLed
          words={led.words && plainWords(led.words)} isNew={row.is_new} link={links.dig(row.paper.sha256, led.dig)}
          name={<PaperTitle title={row.paper.title} />} uuids={dug.uuids} tail={tail}
        />
      ) : (
        <>
          {/* A dig's row keeps its spade unfolded: the mark does not change under the pointer. */}
          <RowMark kind={dug.lead ? 'dig' : 'paper'} />
          <a className="desk-title room-title" {...links.paper(row.paper.sha256)}><PaperTitle title={row.paper.title} /></a>
          {row.is_new && <NewsDot />}
          <span className="desk-meta room-meta">{metaOf(row.paper)}<DigCount uuids={dug.uuids} />{tail}</span>
        </>
      )}
    </div>
  );
  return (
    <li className={`room-row is-paper${row.is_new ? ' is-new' : ''}${led ? ' is-dig-led' : ''}${open ? ' is-open' : ''}${from ? ' is-from-project' : ''}`} style={fromStyle(from)} onClick={openRow}>
      <div className="room-row-head">
        {/* Unfolded, the ways in are part of the title's column: the row folds
            from the room beside them as it unfolds from there. */}
        {ways ? <div className="room-row-lead">{text}{ways}</div> : text}
        {/* Read it, and add it to my nook, without opening its jacket first. */}
        {!ways && <PaperQuick paper={row.paper} inNook={row.in_my_nook} read={(links.read ?? READ)(row.paper.sha256)} onAdded={links.added} className="room-quick" />}
        {/* The reader's own is among them when they said it: then they are people, not all friends. */}
        <FondnessGroup
          entries={row.fondness} you={currentUser?.uuid} className="room-fondness"
          of={(row.fondness ?? []).some((said) => said.user.uuid === currentUser?.uuid) ? ['person', 'people'] : ['friend', 'friends']}
        />
        <span className="room-faces">
          {byPerson(row.lines).map(({ user, lines }) => (
            <PaperWho key={user.uuid} user={user} lines={lines} paper={row.paper} currentUser={currentUser} />
          ))}
        </span>
        <time className="room-when" dateTime={row.at} title={when(row.at, { time: true })}>{when(row.at)}</time>
      </div>
    </li>
  );
}

// A board says who put it on a public shelf; in a project's lounge its row
// carries lines of its own (`said`): who made it and who last added a card.
// There a dig on one of its cards leads the row as it does a paper's.
export function BoardRow({ row, tail = null, open = false, from = null }) {
  const links = useContext(RoomLinks);
  const uuids = (row.digs ?? []).map((each) => each.dig.uuid);
  const led = !open && row.dig_line;
  return (
    <li className={`room-row is-board${row.is_new ? ' is-new' : ''}${led ? ' is-dig-led' : ''}${open ? ' is-open' : ''}${from ? ' is-from-project' : ''}`} style={fromStyle(from)} onClick={openRow}>
      <div className="room-row-head">
        <div className="room-row-text">
          {led ? (
            <DigLed
              words={led.words && plainWords(led.words)} isNew={row.is_new} link={links.board(row.board.uuid)}
              name={row.board.name} uuids={uuids} tail={tail}
            />
          ) : (
            <>
              <RowMark kind={row.dig_line ? 'dig' : 'board'} />
              <a className="desk-title room-title" {...links.board(row.board.uuid)}>{row.board.name}</a>
              {row.is_new && <NewsDot />}
              <span className="desk-meta room-meta">{row.board.item_count} {row.board.item_count === 1 ? 'card' : 'cards'}{row.board.description ? ` · ${row.board.description}` : ''}<DigCount uuids={uuids} />{tail}</span>
            </>
          )}
        </div>
        <span className="room-faces">
          {row.lines ? byPerson(row.lines).map(({ user, lines }) => (
            <Who key={user.uuid} user={user}>
              {lines.map((line) => <Said key={`${line.did}:${line.at}`} at={line.at}>{line.said}</Said>)}
            </Who>
          )) : (
            <Who user={row.user}>
              <Said at={row.at}>Put a board on a public shelf</Said>
            </Who>
          )}
        </span>
        <time className="room-when" dateTime={row.at} title={when(row.at, { time: true })}>{when(row.at)}</time>
      </div>
    </li>
  );
}

// A project I am in opens on its desk; one I am not in opens on its door,
// where asking to join is.
function ProjectRow({ row }) {
  return (
    <li className={`room-row is-project${row.is_new ? ' is-new' : ''}`} onClick={openRow}>
      <div className="room-row-head">
        <div className="room-row-text">
          <RowMark kind="project" />
          <a className="desk-title room-title" href={appPath(`/project/${row.project.uuid}`)}>{row.project.name}</a>
          {row.is_new && <NewsDot />}
          {row.project.description && <span className="desk-meta room-meta">{row.project.description}</span>}
        </div>
        <span className="room-faces">
          {row.lines.map((l) => (
            <Who key={`${l.user.uuid}:${l.did}`} user={l.user}>
              <Said at={l.at}>{l.did === 'started' ? 'Started the project' : l.did === 'keeps' ? 'Keeps the project' : 'Joined the project'}</Said>
            </Who>
          ))}
        </span>
        <time className="room-when" dateTime={row.at} title={when(row.at, { time: true })}>{when(row.at)}</time>
      </div>
    </li>
  );
}

// A thread: something a friend, or I, sent to the Lounge from a paper,
// and what was replied to it. The row says what it is about, in the
// sender's words if they wrote any, and opens its thread under itself
// (`open`), where it is read and replied in.
export function ThreadRow({ row, open = false, tail = null, from = null }) {
  const links = useContext(RoomLinks);
  const { thread, paper } = row;
  const replies = thread.replies.length;
  // The starter's words are Markdown; the row is one plain line of them.
  const about = (thread.words && plainWords(thread.words)) || thread.excerpt;
  // With no words, what was attached says what the thread is.
  const attached = thread.files ?? [];
  const carried = attached.length === 0 ? '' : attached.length === 1 ? attached[0].name
    : attached.every((f) => f.is_picture) ? `${attached.length} pictures` : attached.every((f) => f.is_video) ? `${attached.length} videos` : `${attached.length} files`;
  return (
    <li className={`room-row is-thread${row.is_new ? ' is-new' : ''}${open ? ' is-open' : ''}${from ? ' is-from-project' : ''}`} style={fromStyle(from)} onClick={openRow}>
      <div className="room-row-head">
        <div className="room-row-text">
          <RowMark kind="thread" />
          <a className="room-thread-open" {...links.thread(thread.uuid)}>
            <span className={`desk-title room-title room-thread-about${thread.words ? '' : ' is-quote'}`}>
              {about ? (thread.words ? about : `“${about}”`) : (carried || 'A clip')}
            </span>
            {row.is_new && <NewsDot />}
          </a>
          <span className="desk-meta room-meta">
            {replies > 0 && `${replies} ${replies === 1 ? 'reply' : 'replies'}${paper || (about && carried) ? ' · ' : ''}`}
            {paper ? <><PaperTitle title={paper.title} />, page {thread.page}</> : [replies > 0 ? null : 'No replies yet', about && carried].filter(Boolean).join(' · ')}
            {/* The emoji set on the thread itself, to read; they are set on its jacket. */}
            <ReactionTally reactions={thread.reactions} className="room-reactions" />
            {tail}
          </span>
        </div>
        <span className="room-faces">
          {row.lines.map((line) => (
            <Who key={line.user.uuid} user={line.user}>
              <Said at={line.at}>{line.did === 'started' ? 'Started the thread' : 'Replied'}</Said>
            </Who>
          ))}
        </span>
        <time className="room-when" dateTime={row.at} title={when(row.at, { time: true })}>{when(row.at)}</time>
      </div>
    </li>
  );
}

// Someone to ask, found by name: who they are, and the friend button.
function Finder({ currentUser, onDone }) {
  const [query, setQuery] = useState('');
  const [people, setPeople] = useState(null);
  const [error, setError] = useState(null);
  const asked = query.trim();

  useEffect(() => {
    setError(null);
    if (asked.length < 2) { setPeople(null); return undefined; }
    let active = true;
    // A pause in the typing asks; each letter does not.
    const wait = setTimeout(() => {
      findPeople(asked)
        .then((found) => { if (active) setPeople(found); })
        .catch((err) => { if (active) setError(err.message); });
    }, 200);
    return () => { active = false; clearTimeout(wait); };
  }, [asked]);

  return (
    <div className="desk-new room-finder">
      <input
        type="search" className="room-finder-box" value={query} autoFocus
        placeholder="Name or email" aria-label="Find someone by name or email"
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => { if (event.key === 'Escape') onDone(); }}
      />
      {error && <div className="error" role="alert">{error}</div>}
      {people && people.length === 0 && <p className="room-finder-none">Nobody by that name.</p>}
      {people && people.length > 0 && (
        <ul className="room-found">
          {people.map((user) => (
            <li key={user.uuid}>
              <Face user={user} />
              <span className="room-found-who">
                <a className="room-found-name" href={appPath(`/u/${user.uuid}`)}>{user.display_name}</a>
                {user.affiliation && <span className="room-found-where">{user.affiliation}</span>}
              </span>
              <FriendButton user={user} currentUser={currentUser} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// Why someone is suggested, in a line: the project we are both in, then
// how many friends we both have.
export function suggestionReason(suggestion) {
  const parts = [];
  const more = suggestion.project_count - 1;
  if (suggestion.project_count > 0) parts.push(`in ${suggestion.projects[0].name}${more > 0 ? ` and ${more} more ${more === 1 ? 'project' : 'projects'}` : ''} with you`);
  if (suggestion.mutual_count > 0) parts.push(`${suggestion.mutual_count} ${suggestion.mutual_count === 1 ? 'friend' : 'friends'} in common`);
  const said = parts.join(', and ');
  return said ? said[0].toUpperCase() + said.slice(1) : '';
}

// What a request's card asks, said first and in its own words so the
// card is not taken for one more suggested person.
export function requestAsk(request) {
  return `${first(request.user)} wants to be friends`;
}

// What we both keep on show, so the asked can tell who is asking: how
// many papers, and which, for whoever rests on the count.
export function requestReason(request) {
  const count = request.common?.length ?? 0;
  return count ? `${count} ${count === 1 ? 'paper' : 'papers'} in common` : '';
}

// What the row is called: by who and what is in it.
export function peopleHeading(requests, suggested, projects = 0, invitations = 0) {
  const may = suggested && projects ? 'people and projects you may like' : suggested ? 'people you may know' : projects ? 'projects you may like' : '';
  const owed = requests && invitations ? 'Friend requests and project invitations' : requests ? 'Friend requests' : invitations ? 'Project invitations' : '';
  if (requests && invitations && may) return 'Requests, invitations and suggestions';
  if (owed && suggested && projects) return `${owed} and suggestions`;
  if (owed) return may ? `${owed} and ${may}` : owed;
  return may[0].toUpperCase() + may.slice(1);
}

// Someone who asked, as a card in the row: laid out and sized as a
// suggested person's is, with the two answers where that one has its
// friend button and its cross. Accept is said in a word; Not now is the
// cross, since it does here what the cross does beside it: takes the
// card away and tells them nothing. It is an answer owed, not a
// suggestion, so the card alone is tinted and edged in the accent, and
// its line says what is asked, behind the gold dot that the way into
// the Lounge wears until the request is answered.
function Request({ request, onError }) {
  const { user } = request;
  const [busy, setBusy] = useState(false);
  const answer = (act) => async () => {
    if (busy) return;
    setBusy(true);
    onError(null);
    // Answered, the card is gone with the request; only a refusal leaves it to be pressed again.
    try { await act(user.uuid); } catch (err) { onError(err.message); setBusy(false); }
  };
  const reason = requestReason(request);
  return (
    <li className="room-suggestion room-request">
      <Face user={user} />
      <span className="room-suggestion-who">
        <a className="room-found-name" href={appPath(`/u/${user.uuid}`)}>{user.display_name}</a>
        {user.affiliation && <span className="room-found-where">{user.affiliation}</span>}
      </span>
      <span className="friend-button" data-relation="asked">
        <button type="button" className="primary friend-accept" disabled={busy} onClick={answer(friendActs.accept)}>Accept</button>
      </span>
      <button type="button" className="room-suggestion-hide room-request-not-now" disabled={busy} title={`Not now: ${first(user)} is not told`} aria-label={`Not now: do not accept ${user.display_name}`} onClick={answer(friendActs.decline)}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m6 6 8 8M14 6l-8 8" /></svg>
      </button>
      <span className="room-suggestion-why room-request-ask">
        {/* The dot the Lounge wears for a request, on the card it is for. */}
        <NewsDot /> <strong>{requestAsk(request)}</strong>
        {reason && <span title={request.common.map((paper) => paper.title).join('\n')}> · {reason}</span>}
      </span>
    </li>
  );
}

// A project a keeper invited me to, which waits for my answer: a card in
// the row beside whoever asked to be friends, tinted and edged as theirs
// is, with the project's mark for a face, its name (which leads to its
// door) over who invites me, and the two answers my Inbox has too. Accept
// makes me a member and opens the project; Not now, the cross, takes the
// card away and tells nobody.
function ProjectInvitation({ invitation, onAnswered, onOpenProject, onError }) {
  const { project, invited_by: by } = invitation;
  const [busy, setBusy] = useState(false);
  const answer = (act, then) => async () => {
    if (busy) return;
    setBusy(true);
    onError(null);
    try { await act(project.uuid); onAnswered(project.uuid); then?.(); } catch (err) { onError(err.message); setBusy(false); }
  };
  return (
    <li className="room-suggestion room-request room-invitation">
      <span className="room-suggestion-mark" aria-hidden="true"><svg viewBox="0 0 24 24">{MARKS.project[1]}</svg></span>
      <span className="room-suggestion-who">
        <a className="room-found-name" href={appPath(`/project/${project.uuid}`)} title={project.name}>{project.name}</a>
      </span>
      <span className="friend-button" data-relation="asked">
        <button type="button" className="primary friend-accept" disabled={busy} onClick={answer(acceptProjectInvitation, () => onOpenProject?.(project.uuid))}>Accept</button>
      </span>
      <button type="button" className="room-suggestion-hide room-request-not-now" disabled={busy} title={`Not now: ${first(by)} is not told`} aria-label={`Not now: do not join ${project.name}`} onClick={answer(declineProjectInvitation)}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m6 6 8 8M14 6l-8 8" /></svg>
      </button>
      <span className="room-suggestion-why room-request-ask">
        <NewsDot /> <strong>{by.display_name} invites you</strong>
      </span>
    </li>
  );
}

// A project to join, as a card in the row among the people, laid out
// as theirs is: the project's mark for a face, its name (which leads to
// its door) over what it is about, where a person's affiliation is, Join
// where the friend button is and Not interested, which takes it out for
// good. Join is the ask
// its door makes (the keeper lets me in). One asked from here stays
// until the Lounge is next opened, its button saying so.
function ProjectSuggestion({ project, onHide, onError }) {
  const [state, setState] = useState('open');
  const ask = async () => {
    if (state !== 'open') return;
    setState('asking');
    onError(null);
    try {
      await askToJoinProject(project.uuid);
      setState('asked');
    } catch (err) { onError(err.message); setState('open'); }
  };
  const asked = state === 'asked';
  return (
    <li className="room-suggestion">
      <span className="room-suggestion-mark" aria-hidden="true"><svg viewBox="0 0 24 24">{MARKS.project[1]}</svg></span>
      <span className="room-suggestion-who">
        <a className="room-found-name" href={appPath(`/project/${project.uuid}`)}>{project.name}</a>
        {project.description && <span className="room-found-where" title={project.description}>{project.description}</span>}
      </span>
      <span className="friend-button">
        <button type="button" className={asked ? undefined : 'primary'} disabled={state !== 'open'} aria-busy={state === 'asking'} title={asked ? undefined : `Ask to join ${project.name}`} onClick={ask}>
          {asked ? 'Asked' : 'Join'}
        </button>
      </span>
      {!asked && (
        <button type="button" className="room-suggestion-hide" title={`Not interested: stop suggesting ${project.name}`} aria-label={`Not interested: stop suggesting ${project.name}`} onClick={() => onHide(project)}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m6 6 8 8M14 6l-8 8" /></svg>
        </button>
      )}
    </li>
  );
}

// How many people the row holds; the next come up as these go.
const SUGGESTED = 3;

// People, above the news, in one row. First whoever asked me to be
// friends and still waits: the page about friends is where an answer is
// looked for, and theirs is the two buttons their nook and the Inbox
// give, so an answer here is the same answer there and takes the card
// with it. Then people to ask, in the places left: who they are, what we
// share if anything, the friend button, and Not interested, which takes
// them out for good.
// Those are drawn afresh (the server's weighted lot) each time the Lounge
// is opened, so nothing is shown from the last visit. Someone asked from
// here leaves the row as someone sent away does, and the next comes up in
// their place: the row is of people yet to ask, and a request is taken
// back on their nook. Their card stays, and takes no press, while the
// pointer that asked is still on it: nothing else is brought under a
// pointer that may press again.
//
// On a phone those who asked stand apart, over the whole page
// (`Requests`): `apart` leaves them out of this row, which still keeps
// their places, so no more are suggested than beside them on a wide window.
function Suggestions({ currentUser, requests, invitations, onAnswered, onOpenProject, sent, apart = false }) {
  const [people, setPeople] = useState(null);
  const [projects, setProjects] = useState([]);
  const [error, setError] = useState(null);
  // Whose card the pointer is on.
  const [over, setOver] = useState(null);
  // Another draw, of which only who is not here yet comes up behind
  // those who are, so the others stay where they are.
  const fill = (drawn) => setPeople((now) => [...(now ?? []), ...drawn.filter((s) => !(now ?? []).some((have) => have.user.uuid === s.user.uuid))]);

  useEffect(() => {
    let active = true;
    getSuggestions().then((next) => { if (active) setPeople(next); }).catch(() => {});
    getProjectSuggestions().then((next) => { if (active) setProjects(next); }).catch(() => {});
    return () => { active = false; };
  }, []);

  const hideProject = async (project) => {
    setError(null);
    setProjects((now) => now.filter((each) => each.uuid !== project.uuid));
    try { await hideProjectSuggestion(project.uuid); } catch (err) { setError(err.message); }
  };

  const hide = async (user) => {
    setError(null);
    const without = (list) => list.filter((s) => s.user.uuid !== user.uuid);
    // Gone at once, and the others stay where they are: the answer is
    // another draw.
    setPeople(without);
    try { fill(without(await hideSuggestion(user.uuid))); } catch (err) { setError(err.message); }
  };

  // Whoever I asked from here is gone as soon as the request is sent and
  // the pointer is off their card, and another draw fills the place they left.
  const waiting = (s) => !sent.includes(s.user.uuid) || s.user.uuid === over;
  const asked = (people ?? []).filter((s) => !waiting(s)).map((s) => s.user.uuid).join(' ');
  useEffect(() => {
    if (!asked) return undefined;
    let active = true;
    setPeople((now) => now.filter(waiting));
    getSuggestions().then((drawn) => { if (active) fill(drawn.filter(waiting)); }).catch(() => {});
    return () => { active = false; };
  }, [asked]);

  // Everyone who asked is shown, however many, and so is each project
  // suggested, after the people; the people suggested take what is left
  // of the row, and nobody is in it twice.
  const suggested = (people ?? [])
    .filter((s) => !requests.some((r) => r.user.uuid === s.user.uuid) && waiting(s))
    .slice(0, Math.max(0, SUGGESTED - requests.length - invitations.length - projects.length));
  const asking = apart ? [] : requests;
  const invited = apart ? [] : invitations;
  if (!asking.length && !invited.length && !suggested.length && !projects.length) return null;
  return (
    <section className="room-suggested" aria-labelledby="room-suggested">
      <h3 id="room-suggested" className="room-suggested-head">{peopleHeading(asking.length, suggested.length, projects.length, invited.length)}</h3>
      {error && <div className="error" role="alert">{error}</div>}
      <ul className="room-suggestions">
        {asking.map((request) => <Request key={request.user.uuid} request={request} onError={setError} />)}
        {invited.map((invitation) => <ProjectInvitation key={invitation.project.uuid} invitation={invitation} onAnswered={onAnswered} onOpenProject={onOpenProject} onError={setError} />)}
        {suggested.map((suggestion) => {
          const { user } = suggestion;
          return (
            <li
              key={user.uuid} className={sent.includes(user.uuid) ? 'room-suggestion is-asked' : 'room-suggestion'}
              onPointerEnter={(event) => { if (event.pointerType === 'mouse') setOver(user.uuid); }}
              onPointerLeave={() => setOver((now) => (now === user.uuid ? null : now))}
            >
              <Face user={user} />
              <span className="room-suggestion-who">
                <a className="room-found-name" href={appPath(`/u/${user.uuid}`)}>{user.display_name}</a>
                {user.affiliation && <span className="room-found-where">{user.affiliation}</span>}
              </span>
              <FriendButton user={user} currentUser={currentUser} />
              <button type="button" className="room-suggestion-hide" title={`Not interested: stop suggesting ${first(user)}`} aria-label={`Not interested: stop suggesting ${user.display_name}`} onClick={() => hide(user)}>
                <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m6 6 8 8M14 6l-8 8" /></svg>
              </button>
              {suggestionReason(suggestion) && <span className="room-suggestion-why">{suggestionReason(suggestion)}</span>}
            </li>
          );
        })}
        {projects.map((project) => <ProjectSuggestion key={project.uuid} project={project} onHide={hideProject} onError={setError} />)}
      </ul>
    </section>
  );
}

// On a phone, whoever asked me to be friends comes first on the page, over
// the folded Friends and the box to start a thread: an answer owed is not
// left under what can wait. The cards are the row's own.
function Requests({ requests, invitations, onAnswered, onOpenProject }) {
  const [error, setError] = useState(null);
  if (!requests.length && !invitations.length) return null;
  return (
    <section className="room-requests" aria-labelledby="room-requests">
      <h3 id="room-requests" className="room-suggested-head">{peopleHeading(requests.length, 0, 0, invitations.length)}</h3>
      {error && <div className="error" role="alert">{error}</div>}
      <ul className="room-suggestions">
        {requests.map((request) => <Request key={request.user.uuid} request={request} onError={setError} />)}
        {invitations.map((invitation) => <ProjectInvitation key={invitation.project.uuid} invitation={invitation} onAnswered={onAnswered} onOpenProject={onOpenProject} onError={setError} />)}
      </ul>
    </section>
  );
}

const ROWS = { paper: PaperRow, board: BoardRow, project: ProjectRow, thread: ThreadRow };

// The digs a paper's row names, read whole once the row is unfolded: my
// friends' on the paper and my own at places in it, as its jacket lists
// them. One the lists do not hold (my own on the whole paper) is read by
// itself, from what the row says of it.
function useDigsNamed(row, open) {
  const sha256 = row.paper?.sha256;
  const [found, setFound] = useState(null);
  useEffect(() => {
    if (!open || !sha256) return undefined;
    let active = true;
    Promise.all([friendDigsOn(paperName(sha256)).catch(() => ({})), markDigsOn(sha256).catch(() => ({}))])
      .then((lists) => { if (active) setFound(new Map(lists.flatMap((list) => list.digs ?? []).map((dig) => [dig.uuid, dig]))); });
    return () => { active = false; };
  }, [open, sha256]);
  return useMemo(() => {
    if (!open || !found || !sha256) return [];
    const said = new Map(row.lines.filter((line) => line.dig).map((line) => [line.dig.uuid, line.dig]));
    return [...said.values()].map(({ uuid, page }) => ({
      key: uuid,
      dig: found.get(uuid) ?? { uuid, subject: page ? { kind: 'annotation', page } : { kind: 'paper' } },
    }));
  }, [open, found, row]);
}

// A row of a lounge pressed: it unfolds where it is, and pressed again it
// folds. A paper's ways in stand on its row with its digs under it, each
// whole and with its box to post in; a board shows its jacket; a thread is
// read and replied in.
//
// The row is a friend's or mine, or a project's (`project`): in the
// project's own lounge, or in the member's Lounge when they listed the
// project there (the project's Manage; projectLounge.js, inLounge), where
// the row says which project and its name leads into it. A project's row
// carries the project's own ways in and digs, and is read once unfolded
// (`onRead`); the Lounge's own shows the digs its row names.
function Unfolding({ row, project = null, currentUser, open, onToggle, onRead, onReadPaper, onChanged, onOpenCanvas }) {
  const links = useMemo(() => {
    const press = (href) => ({ href, 'aria-expanded': open, onClick: (event) => { event.preventDefault(); onToggle(); } });
    return {
      paper: () => press('#paper'),
      read: project ? (sha256) => ({ href: appPath(annotationViewerPath(project.uuid, sha256)) }) : READ,
      added: onChanged,
      dig: () => press('#dig'),
      board: () => press('#board'),
      thread: () => press('#thread'),
    };
  }, [project?.uuid, open, onToggle, onChanged]);
  const named = useDigsNamed(row, open && !project && row.kind === 'paper');
  const digs = project ? row.digs ?? [] : named;
  // A project's row unfolded is read: the paper or the board itself, a
  // thread, and the digs under the row, which are all shown; and read
  // again as more is written while it is unfolded.
  const item = !project ? null
    : row.kind === 'paper' ? project.papers.find((x) => x.sha256 === row.paper.sha256)
      : row.kind === 'board' ? project.boards.find((x) => x.uuid === row.board.uuid) : row;
  const unread = open && project ? digs.filter((each) => each.dig.is_new).map((each) => `${each.dig.uuid}:${each.dig.news_through}`).join(' ') : '';
  useEffect(() => {
    if (open && item?.is_new) onRead(project.uuid, row.kind, row.kind === 'paper' ? item.sha256 : row.kind === 'board' ? item.uuid : row.thread.uuid, item.news_through);
  }, [open, item?.is_new, item?.news_through]);
  useEffect(() => {
    if (!unread) return;
    for (const each of digs) if (each.dig.is_new) onRead(project.uuid, 'dig', each.dig.uuid, each.dig.news_through);
  }, [unread]);
  // What was said in a thread changes its row: the Lounge is read again
  // once the thread is folded.
  const thread = open && row.kind === 'thread';
  useEffect(() => {
    if (!thread) return undefined;
    return () => { onChanged(); };
  }, [thread]);
  const Row = ROWS[row.kind];
  // The paper as its ways in need it: the project's own, or the row's.
  const paper = row.kind !== 'paper' ? null : project ? item : { ...row.paper, in_my_nook: row.in_my_nook };
  return (
    <RoomLinks.Provider value={links}>
      <Row
        row={row} currentUser={currentUser} open={open} from={row.project ? project.color : null}
        tail={row.project && <span className="visually-hidden"> in {project.name}</span>}
        ways={open && paper ? <PaperWays project={project} paper={paper} currentUser={currentUser} inLounge className="room-ways" onChanged={onChanged} onRead={onReadPaper} /> : null}
      />
      {open && row.kind !== 'thread' && (
        <RowUnfolded
          row={{ ...row, digs }}
          renderBoard={(uuid) => <BoardJacket key={uuid} boardUuid={uuid} onOpen={onOpenCanvas} hideBack held noPapers onChanged={onChanged} onDeleted={() => { onToggle(); onChanged(); }} />}
          renderDig={(dig) => (project
            ? <ProjectDig project={project} dig={dig} currentUser={currentUser} onTalked={onChanged} />
            : <FriendDig dig={dig} paper={row.paper} currentUser={currentUser} />)}
        />
      )}
      {thread && <ThreadUnfolded thread={row.thread.uuid} currentUser={currentUser} onRemoved={onToggle} />}
    </RoomLinks.Provider>
  );
}

// How many rows a lounge shows before Show more.
const PAGE = 50;

// A row come to by an address, and what the address names in it: a reply
// in a thread (#reply-<uuid>), as a line of the Inbox does. It is read
// while the address still stands, which is let go once the row unfolds.
export const arrivedAt = (key) => ({ key, part: window.location.hash.match(/^#(reply-[0-9a-f-]{36})$/i)?.[1].toLowerCase() ?? null });

// What a link led to is marked for a moment, and the mark fades
// (.is-pointed in applicationStyles.js): the reply the link names, or
// else what unfolded under the row, or the row when nothing did. A
// thread is still being read when its row unfolds, so it is looked for
// until it is there, and gone to.
function point(list, part) {
  let at = null;
  let done = null;
  let again = [];
  let tries = 0;
  const look = setInterval(() => {
    const row = list.current?.querySelector('.room-row.is-open');
    const under = row?.nextElementSibling?.matches('.room-row-open') ? row.nextElementSibling : null;
    const reading = under?.querySelector('.loading');
    tries += 1;
    if (!row || (reading && tries < 60)) return;
    clearInterval(look);
    const named = part ? document.getElementById(part) : null;
    at = named ?? under ?? row;
    // What is over it is still filling (pictures, the pages links lead
    // to), which moves it down the page: it is gone to again as that settles.
    const go = () => (named ?? row).scrollIntoView({ block: named ? 'center' : 'start' });
    go();
    again = [300, 900].map((after) => setTimeout(go, after));
    at.classList.add('is-pointed');
    done = setTimeout(() => at.classList.remove('is-pointed'), 2700);
  }, 100);
  return () => { clearInterval(look); [...again, done].forEach(clearTimeout); at?.classList.remove('is-pointed'); };
}

// The rows of a lounge in their card: the member's Lounge, and a
// project's own (ProjectLounge.jsx). One row is unfolded at a time, and
// which is kept for the visit (`keptAs`): coming back from the paper a dig
// is on finds it still unfolded. A row come to by an address (`arrived`,
// arrivedAt) is unfolded and brought into view once, however far down, and
// the page is told (`onArrived`), which lets the address go: the row says
// what is open from there on.
//
//   who         what the faces' column is headed: Friends, or Members
//   projectOf   the project a row is of, or nothing for a row of the Lounge's own
//   onRead      a project's thing read (projectReads.js)
//   onReadPaper how Read opens a paper, where the page has a way of its own
//   onChanged   what was done under a row changes the rows: they are read again
export function LoungeRows({ rows, who, keptAs, arrived = null, onArrived, projectOf, currentUser, onRead, onReadPaper, onChanged, onOpenCanvas }) {
  const [opened, setOpened] = useKept(keptAs);
  // A row pressed stays where it is as the one unfolded above it folds.
  const keepRow = useRowStays(opened ?? '');
  const [upTo, setUpTo] = useState(PAGE);
  const shownTo = Math.max(upTo, rows.findIndex((row) => row.key === opened) + 1);
  const list = useRef(null);
  // The mark on what a link led to outlives the address, which is let go
  // at once: it is taken off when it has faded, or with the list.
  const pointing = useRef(null);
  useEffect(() => () => pointing.current?.(), []);
  useEffect(() => {
    if (!arrived) return;
    setOpened(arrived.key);
    onArrived?.();
    pointing.current?.();
    pointing.current = point(list, arrived.part);
  }, [arrived]);
  return (
    <div className="room-card">
      <div className="room-head" aria-hidden="true"><span>Title</span><span>{who}</span><span>Latest</span></div>
      <ul className="room-rows" ref={list} onClickCapture={keepRow}>
        {rows.slice(0, shownTo).map((row) => {
          const Row = ROWS[row.kind];
          if (!Row) return null;
          // A project started or joined is not unfolded: its row leads to it.
          if (row.kind === 'project') return <Row key={row.key} row={row} currentUser={currentUser} />;
          return (
            <Unfolding
              key={row.key} row={row} project={projectOf(row)} currentUser={currentUser} open={opened === row.key}
              onToggle={() => setOpened(opened === row.key ? null : row.key)}
              onRead={onRead} onReadPaper={onReadPaper} onChanged={onChanged} onOpenCanvas={onOpenCanvas}
            />
          );
        })}
      </ul>
      {rows.length > shownTo && (
        <button type="button" className="room-more" onClick={() => setUpTo(shownTo + PAGE)}>
          Show more <span className="room-more-left">{rows.length - shownTo} older</span>
        </button>
      )}
    </div>
  );
}

// The Lounge: what the member's friends are reading and what they make of
// it, and what the member did themselves as those friends see it, a paper
// to a row, newest first, and nobody else's. It is laid out as
// the nook is: a rail that says whose news, as the nook's
// says which shelf, and the rows in the nook's own card beside it. In the
// Mac app that rail is the window's sidebar, in Lounge mode
// (DesktopChrome.jsx), and the page is the card alone.
//
// A row is unfolded where it is (Unfolding), and nothing in the Lounge is
// a page of its own. A thread has an address, which the mail and the Inbox
// lead to (`thread`): it opens the Lounge with that thread's row unfolded
// and in view, and the address is then the Lounge's own (`onArrived`). One
// of a project's is read in the project (`onProjectThread`). The Lounge's
// email names a paper's row and a board's the same way (`paper`, `board`).
export default function Room({ currentUser, onSeen, thread = null, paper = null, board = null, onArrived, onProjectThread, onOpenProject, onOpenCanvas }) {
  const [room, setRoom] = useState(() => kept('room'));
  const [error, setError] = useState(null);
  const friends = useFriends();
  const titled = useContext(WayShown);
  // What the room is narrowed to lives beside the page, so the Mac's
  // sidebar can narrow it too.
  const { who: pickedWho, finding } = useLounge();
  const setFinding = (next) => setLounge({ finding: next });
  const setWho = (next) => {
    setLounge({ who: next });
    // On a phone the rail is at the foot of the page: the news it has
    // just narrowed starts at the top.
    if (window.matchMedia('(max-width: 760px)').matches) window.scrollTo(0, 0);
  };
  // The room is marked seen once per visit: what was new when it opened
  // keeps its dot until the member comes back.
  const marked = useRef(false);
  // Whether the rows have been read on this visit, not only remembered.
  const [fresh, setFresh] = useState(false);
  // Read again each visit: a friend may have accepted since.
  useEffect(() => { loadFriends().catch(() => {}); }, []);

  // The row to unfold for a thread come to by its address, once its row
  // is among the rows.
  const [arrived, setArrived] = useState(null);
  // What the address names in that row, read as the address is come to:
  // the rows may be asked for more than once before it is let go.
  const part = useMemo(() => arrivedAt(null).part, [thread]);
  useEffect(() => {
    let active = true;
    setError(null);
    setRoom(kept('room'));
    getRoom(thread)
      .then((next) => {
        if (!active) return;
        if (thread && next.thread_project) { onProjectThread?.(next.thread_project, thread); return; }
        keep('room', next);
        setRoom(next);
        setFresh(true);
        if (!thread && !paper && !board) return;
        // Its row is shown whoever the Lounge was narrowed to. One that is
        // gone, or not mine to see, leaves the Lounge as it is. A paper is
        // named by the first half of its digest (shared/paperName.js).
        const named = next.rows.find((row) => !row.project && (thread ? row.key === `thread:${thread}`
          : board ? row.kind === 'board' && row.board.uuid === board : row.kind === 'paper' && row.paper.sha256.startsWith(paper)));
        if (named) { setLounge({ who: '', finding: false }); setArrived({ key: named.key, part: thread ? part : null }); } else onArrived?.();
      })
      .catch((err) => { if (active) setError(err.message); });
    return () => { active = false; };
    // Friends made or ended here change who the room is made from.
  }, [friends?.friends.length, thread, paper, board]);

  // Seen means the rows were shown.
  useEffect(() => {
    if (!fresh || marked.current) return;
    marked.current = true;
    markRoomSeen().then(() => onSeen?.()).catch(() => {});
  }, [fresh]);

  // A thread I started here: the room's newest row, at once.
  const onStarted = (thread) => {
    const row = {
      kind: 'thread', key: `thread:${thread.uuid}`, at: thread.created_at, is_new: false, thread, paper: thread.paper ?? null,
      lines: [{ user: thread.user, did: 'started', at: thread.created_at }],
    };
    const changed = { ...(room ?? {}), rows: [row, ...(room?.rows ?? [])] };
    keep('room', changed);
    setRoom(changed);
  };

  // What was done under an unfolded row (a post in a dig, a paper added to
  // my nook, a card on a board) changes the rows: they are read again.
  const reload = useCallback(() => getRoom().then((next) => { keep('room', next); setRoom(next); }).catch(() => {}), []);
  // Something of a project's read here loses its dot, as it does there.
  const readItem = useProjectRead(
    (uuid, change) => setRoom((current) => current && { ...current, projects: (current.projects ?? []).map((each) => (each.uuid === uuid ? change(each) : each)) }),
    { onFailed: setError },
  );

  // The friends' news, and with it what was done in each project the
  // member listed here, in one order.
  const rows = useMemo(() => {
    const own = room?.rows ?? [];
    const theirs = (room?.projects ?? []).flatMap((project) => inLounge(project, room?.since ?? ''));
    return theirs.length ? [...own, ...theirs].sort((a, b) => b.at.localeCompare(a.at) || a.key.localeCompare(b.key)) : own;
  }, [room]);
  // My projects that have a lounge, for the rail: which of them are listed
  // here is mine to tick, and the room is read again with the choice.
  const [projects, setProjects] = useState(() => kept('room-projects') ?? []);
  useEffect(() => {
    let live = true;
    listProjects().then((all) => {
      if (!live) return;
      const have = all.filter((p) => p.is_member && p.shows_lounge);
      keep('room-projects', have);
      setProjects(have);
    }).catch(() => {});
    return () => { live = false; };
  }, []);
  const listProject = async (uuid, shows) => {
    const set = (value) => setProjects((now) => now.map((p) => (p.uuid === uuid ? { ...p, shows_in_lounge: value } : p)));
    set(shows);
    setError(null);
    try {
      await showInLounge(uuid, shows);
      await reload();
    } catch (failed) {
      set(!shows);
      setError(failed.message);
    }
  };
  // The projects I am invited to and have not answered; one answered is
  // gone at once.
  const [answeredTo, setAnsweredTo] = useState([]);
  const invitations = (room?.project_invitations ?? []).filter((i) => !answeredTo.includes(i.project.uuid));
  const answered = (uuid) => setAnsweredTo((now) => [...now, uuid]);
  const mine = friends?.friends ?? [];
  const waiting = friends?.sent_people ?? [];
  // A friend who has since left the list is no longer narrowed to. The
  // member themselves can be: "You" in the rail.
  const isMe = pickedWho === currentUser.uuid;
  const who = isMe || mine.some((f) => f.user.uuid === pickedWho) ? pickedWho : '';
  const chosen = isMe ? currentUser : mine.find((f) => f.user.uuid === who)?.user;
  const shown = narrowed(rows, who);
  // On a phone the rail stands in the one column, over the news: the
  // Friends heading folds its list, and the requests sent under it, away,
  // and stays folded or open as the member left it (friendsFold.js). Beside
  // the news on a wide window the list is always there. Find stays beside
  // the heading either way.
  const narrow = useNarrow();
  const [folded, setFolded] = useState(friendsFolded);
  const friendsShown = !narrow || !folded;
  // On a phone those who asked come first on the page, wherever the
  // request cards would be shown at all: not
  // while the news is narrowed to one friend.
  const requestsApart = narrow && Boolean(room) && !chosen;
  const foldFriends = () => { rememberFriendsFolded(!folded); setFolded(!folded); };

  // The rail: whose news. Beside the news on a wide window; on a phone it
  // comes after the news, at the foot of the page, so the news starts as
  // high as it can.
  const rail = DESKTOP ? null : (
        <aside className="desk-rail">
          <div className="desk-rail-body">
            <section className="desk-rail-part" aria-labelledby="room-friends">
              <div className="desk-rail-head">
                <h3 id="room-friends">
                  {narrow ? (
                    <button type="button" className="desk-fold" aria-expanded={!folded} aria-controls="room-friends-list" onClick={foldFriends}>
                      <span className="desk-fold-mark" aria-hidden="true"><svg viewBox="0 0 12 12"><path d="M4.5 2.5 8 6l-3.5 3.5" /></svg></span>
                      Friends
                      <span className="desk-count">{mine.length}</span>
                    </button>
                  ) : 'Friends'}
                </h3>
                <button type="button" className="desk-quiet room-add" aria-expanded={finding} onClick={() => setFinding(!finding)}>{finding ? 'Done' : 'Find'}</button>
              </div>
              {finding && <Finder currentUser={currentUser} onDone={() => setFinding(false)} />}
              {friendsShown && (
              <ul className="desk-rail-list" id="room-friends-list">
                <li>
                  <button type="button" className={who ? 'desk-row' : 'desk-row is-on'} aria-pressed={!who} onClick={() => setWho('')}>
                    <span className="desk-row-name">All friends</span>
                    <span className="desk-count">{mine.length}</span>
                  </button>
                </li>
                {/* The member's own: what they did, as their friends see it. */}
                <li className="room-friend-item">
                  <Face user={currentUser} />
                  <button type="button" className={isMe ? 'desk-row room-friend room-me is-on' : 'desk-row room-friend room-me'} aria-pressed={isMe} onClick={() => setWho(isMe ? '' : currentUser.uuid)}>
                    <span className="room-friend-gap" aria-hidden="true" />
                    <span className="desk-row-name">You</span>
                  </button>
                </li>
                {mine.map(({ user }) => (
                  <li key={user.uuid} className="room-friend-item">
                    {/* The face leads to their nook; the name narrows the news to them. */}
                    <Face user={user} />
                    <button type="button" className={who === user.uuid ? 'desk-row room-friend is-on' : 'desk-row room-friend'} aria-pressed={who === user.uuid} onClick={() => setWho(who === user.uuid ? '' : user.uuid)}>
                      <span className="room-friend-gap" aria-hidden="true" />
                      <span className="desk-row-name">{user.display_name}</span>
                    </button>
                  </li>
                ))}
              </ul>
              )}
            </section>
            {/* My projects that have a lounge, each with my colour for it,
                which its rows wear here. Pressing one is my own choice to have
                what is done in it listed here (the one in its Manage): the
                eye my nook's rail has for it too. Its name leads into it. */}
            {projects.length > 0 && friendsShown && (
              <section className="desk-rail-part room-projects" aria-labelledby="room-projects">
                <div className="desk-rail-head">
                  <h3 id="room-projects">Projects</h3>
                </div>
                <ul className="desk-rail-list">
                  {projects.map((p) => (
                    <li key={p.uuid} className="room-project-item">
                      <a className="desk-row room-project" href={appPath(`/project/${p.uuid}`)}>
                        <span className="room-project-mark" style={{ color: p.color }} aria-hidden="true" />
                        <span className="desk-row-name">{p.name}</span>
                      </a>
                      <ShownButton shown={Boolean(p.shows_in_lounge)} label={p.shows_in_lounge ? `Stop listing ${p.name} in my Lounge` : `List ${p.name} in my Lounge`} onPress={() => listProject(p.uuid, !p.shows_in_lounge)} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {/* Whom I asked and who has not accepted: each leads to their
                nook, and the button beside them takes the request back. */}
            {waiting.length > 0 && friendsShown && (
              <section className="desk-rail-part room-sent" aria-labelledby="room-sent">
                <div className="desk-rail-head">
                  <h3 id="room-sent">Requests sent</h3>
                  <span className="desk-count">{waiting.length}</span>
                </div>
                <ul className="room-found">
                  {waiting.map(({ user }) => (
                    <li key={user.uuid}>
                      <Face user={user} />
                      <span className="room-found-who">
                        <a className="room-found-name" href={appPath(`/u/${user.uuid}`)}>{user.display_name}</a>
                        {user.affiliation && <span className="room-found-where">{user.affiliation}</span>}
                      </span>
                      <FriendButton user={user} currentUser={currentUser} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </aside>
  );

  return (
    <FacesLead.Provider value>
      <div className={`nook-desk room${DESKTOP ? ' is-railless' : ''}`}>
        {requestsApart && <Requests requests={friends?.requests ?? []} invitations={invitations} onAnswered={answered} onOpenProject={onOpenProject} />}
        {!narrow && rail}

        <section className="desk-main" aria-label="The Lounge">
          {DESKTOP && finding && <Finder currentUser={currentUser} onDone={() => setFinding(false)} />}
          {titled && (
            <InWay><h2 className="desk-main-title">{chosen ? (isMe ? 'You' : chosen.display_name) : 'Lounge'}{chosen && !isMe && <a className="room-nook-link" href={appPath(`/u/${chosen.uuid}`)}>{first(chosen)}’s nook</a>}</h2></InWay>
          )}
          {error && <div className="error" role="alert">{error}</div>}
          {room && room.friend_count > 0 && !chosen && <ThreadComposer currentUser={currentUser} people={(friends?.friends ?? []).map((f) => f.user)} onSend={async ({ words, files, mentions }) => onStarted(await startThread(words, files, mentions))} />}
          {room && !chosen && <Suggestions currentUser={currentUser} requests={friends?.requests ?? []} invitations={invitations} onAnswered={answered} onOpenProject={onOpenProject} sent={friends?.sent ?? []} apart={narrow} />}
          {!room && !error && <div className="loading"><Working label="Loading the Lounge…" /></div>}
          {room && room.friend_count === 0 && rows.length === 0 && (
            <EmptyPlace glyph="room" label="No friends yet" />
          )}
          {room && room.friend_count > 0 && rows.length === 0 && (
            <EmptyPlace glyph="room" label="Quiet this month" />
          )}
          {rows.length > 0 && (
            <>
              {shown.length === 0 ? (
                <EmptyPlace glyph="room" label="Nothing here yet" />
              ) : (
                // Narrowed, the rows start from the top again.
                <LoungeRows
                  key={who} rows={shown} who="Friends" keptAs="papol:lounge-open" currentUser={currentUser}
                  arrived={arrived} onArrived={() => { setArrived(null); onArrived?.(); }}
                  projectOf={(row) => (row.project && row.kind !== 'project' ? room.projects.find((each) => each.uuid === row.project.uuid) : null)}
                  onRead={readItem} onChanged={reload} onOpenCanvas={onOpenCanvas}
                />
              )}
            </>
          )}
        </section>
        {narrow && rail}
      </div>
    </FacesLead.Provider>
  );
}
