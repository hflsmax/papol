import React, { useEffect, useMemo, useState } from 'react';
import { startThread } from '../../../shared/api/friends.js';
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
 */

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

const ROWS = { paper: PaperRow, board: BoardRow, thread: ThreadRow, member: MemberRow };

// How many rows the lounge shows before Show more, as the Lounge does.
const PAGE = 50;

export default function ProjectLounge({ project, currentUser, thread = null, onOpenThread, onOpenPaper, onStarted, onRead, onChanged }) {
  const rows = useMemo(() => loungeRows(project), [project]);
  const [upTo, setUpTo] = useState(PAGE);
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
                return Row ? <Row key={row.key} row={row} currentUser={currentUser} /> : null;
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
