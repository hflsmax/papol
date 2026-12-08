import React, { useEffect, useMemo, useState } from 'react';
import BackLink from '../../../shared/ui/BackLink.jsx';
import NewsDot from '../../../shared/ui/NewsDot.jsx';
import PaperTitle from '../../../shared/ui/PaperTitle.jsx';
import { startThread } from '../../../shared/api/friends.js';
import { plainWords } from '../../../shared/markdownFormat.js';
import { FacesLead } from '../../../shared/ui/Face.jsx';
import { when } from '../../../shared/ui/Talk.jsx';
import ThreadComposer from '../../../shared/ui/ThreadComposer.jsx';
import { appPath } from '../base';
import { loungeRows } from '../projectLounge.js';
import { BoardRow, PaperRow, RoomLinks, Said, ThreadRow, Who } from './Room';
import ThreadJacket from './ThreadJacket';

/**
 * A project's lounge: what its members did in the project, newest first,
 * and the threads they start here and reply in. It is the Lounge's own
 * card, rows and box (Room.jsx, ThreadComposer.jsx), for the project's
 * members in place of a member's friends: only they see it.
 *
 * A row leads into the project: a paper to its brief in Papers, a board
 * to its jacket in Boards, and a thread to its jacket here, in the rows'
 * place, where it is read and replied in.
 *
 * The project's digs are rows here too, and this is the one list of them
 * the desk has: a dig opens in the rows' place as a thread does (`renderDig`
 * draws it, with its subject and the box to post in), and is read once
 * opened. A dig is not a place of its own, so it has no address.
 */

// A dig: its words, as a thread's row says its own, then what it is
// about and how much was posted in it.
function DigRow({ row, onOpenDig }) {
  const { dig } = row;
  const { subject } = dig;
  const about = subject.kind === 'annotation' && subject.paper_title ? subject.paper_title : subject.label;
  const place = subject.kind === 'annotation' && subject.page ? `, page ${subject.page}` : '';
  const what = subject.kind === 'card' ? 'Card' : 'Paper';
  return (
    <li className={`room-row is-dig${row.is_new ? ' is-new' : ''}`}>
      <div className="room-row-head">
        <div className="room-row-text">
          <a className="room-thread-open" href="#dig" data-dig={dig.uuid} onClick={(event) => { event.preventDefault(); onOpenDig(dig.uuid); }}>
            <span className="room-kind">Dig</span>
            <span className="desk-title room-title room-thread-about">{dig.excerpt || plainWords(dig.text ?? '') || 'A dig'}</span>
            {row.is_new && <NewsDot />}
          </a>
          <span className="desk-meta room-meta">
            {dig.post_count > 0 && `${dig.post_count} ${dig.post_count === 1 ? 'post' : 'posts'} · `}
            {what}: <PaperTitle title={about} />{place}
          </span>
        </div>
        <span className="room-faces">
          {row.lines.map((line) => (
            <Who key={line.user.uuid} user={line.user}>
              <Said at={line.at}>{line.said}</Said>
            </Who>
          ))}
        </span>
        <time className="room-when" dateTime={row.at} title={when(row.at, { time: true })}>{when(row.at)}</time>
      </div>
    </li>
  );
}

// Someone who started the project or joined it.
function MemberRow({ row }) {
  const did = row.did === 'started' ? 'started the project' : 'joined the project';
  return (
    <li className="room-row is-member">
      <div className="room-row-head">
        <div className="room-row-text">
          <span className="room-kind">Member</span>
          <a className="desk-title room-title" href={appPath(`/u/${row.user.uuid}`)}>{row.user.display_name} {did}</a>
        </div>
        <span className="room-faces">
          <Who user={row.user}>
            <Said at={row.at}>{did[0].toUpperCase() + did.slice(1)}</Said>
          </Who>
        </span>
        <time className="room-when" dateTime={row.at} title={when(row.at, { time: true })}>{when(row.at)}</time>
      </div>
    </li>
  );
}

const ROWS = { paper: PaperRow, board: BoardRow, thread: ThreadRow, member: MemberRow, dig: DigRow };

// How many rows the lounge shows before Show more, as the Lounge does.
const PAGE = 50;

export default function ProjectLounge({ project, currentUser, thread = null, onOpenThread, onOpenPaper, onStarted, onRead, onReadDig, renderDig, onChanged }) {
  const rows = useMemo(() => loungeRows(project), [project]);
  const [upTo, setUpTo] = useState(PAGE);
  // The dig opened in the rows' place, kept for the visit as the tab is.
  const [pickedDig, setPickedDig] = useState(null);
  const dig = thread ? null : (project.digs ?? []).find((d) => d.uuid === pickedDig) ?? null;
  // A dig opened is read, and read again as more is written while it is open.
  useEffect(() => {
    if (dig?.is_new) onReadDig?.(dig);
  }, [dig?.uuid, dig?.is_new, dig?.news_through]);
  const others = project.members.map((m) => m.user).filter((user) => user.uuid !== currentUser.uuid);
  const here = `/project/${project.uuid}`;

  // A thread opened is read: its dot goes, here and on the project.
  const opened = thread ? rows.find((row) => row.kind === 'thread' && row.thread.uuid === thread) : null;
  useEffect(() => {
    if (opened?.is_new) onRead?.(opened);
  }, [opened?.thread.uuid, opened?.is_new, opened?.news_through]);
  // What was said in the jacket (a reply, a thread removed) changes its
  // row: the project is read again on stepping back to the rows.
  useEffect(() => {
    if (!thread) return undefined;
    return () => { onChanged?.(); };
  }, [thread]);

  const links = useMemo(() => {
    // A paper opens on its brief in the Papers tab, which is not a place
    // of its own in every frame: the link is pressed, not followed.
    const paper = (sha256) => ({
      href: '#papers',
      onClick: (event) => { event.preventDefault(); onOpenPaper?.(sha256); },
    });
    return {
      paper,
      dig: (sha256) => paper(sha256),
      board: (uuid) => ({ href: appPath(`${here}/board/${uuid}`) }),
      thread: (uuid) => ({ href: appPath(`${here}/thread/${uuid}`) }),
    };
  }, [here, onOpenPaper]);

  if (thread) {
    return (
      <section className="project-lounge has-thread" aria-label="Lounge">
        <ThreadJacket
          key={thread} threadUuid={thread} currentUser={currentUser}
          backLabel="Lounge" backHref={appPath(here)} onBack={() => onOpenThread(null)}
          onRemoved={() => onOpenThread(null, { replace: true })}
        />
      </section>
    );
  }

  if (dig) {
    return (
      <section className="project-lounge has-dig" aria-label="Lounge">
        <BackLink className="back-button" href={appPath(here)} onBack={() => setPickedDig(null)}>&larr; Lounge</BackLink>
        <div className="project-talk-panel">{renderDig(dig)}</div>
      </section>
    );
  }

  return (
    <FacesLead.Provider value>
      <RoomLinks.Provider value={links}>
        <section className="project-lounge" aria-label="Lounge">
          <ThreadComposer
            currentUser={currentUser} people={others} mentionLabel="Mention a member"
            onSend={async ({ words, files, mentions }) => onStarted(await startThread(words, files, mentions, project.uuid))}
          />
          <div className="room-card">
            <div className="room-head" aria-hidden="true"><span>Title</span><span>Members</span><span>Latest</span></div>
            <ul className="room-rows">
              {rows.slice(0, upTo).map((row) => {
                const Row = ROWS[row.kind];
                return Row ? <Row key={row.key} row={row} currentUser={currentUser} onOpenDig={setPickedDig} /> : null;
              })}
            </ul>
            {rows.length > upTo && (
              <button type="button" className="room-more" onClick={() => setUpTo(upTo + PAGE)}>
                Show more <span className="room-more-left">{rows.length - upTo} older</span>
              </button>
            )}
          </div>
          {others.length === 0 && (
            <p className="room-note project-lounge-note">Only members see this lounge. Invite someone in Manage to talk here together.</p>
          )}
        </section>
      </RoomLinks.Provider>
    </FacesLead.Provider>
  );
}
