import React, { useEffect, useMemo, useRef, useState } from 'react';
import NewsDot from '../../../shared/ui/NewsDot.jsx';
import PaperTitle from '../../../shared/ui/PaperTitle.jsx';
import { startThread } from '../../../shared/api/friends.js';
import { annotationViewerPath } from '../../../shared/api/projects.js';
import { appPath } from '../base';
import { plainWords } from '../../../shared/markdownFormat.js';
import { FacesLead } from '../../../shared/ui/Face.jsx';
import { when } from '../../../shared/ui/Talk.jsx';
import ThreadComposer from '../../../shared/ui/ThreadComposer.jsx';
import { loungeRows } from '../projectLounge.js';
import { BoardRow, PaperRow, RoomLinks, RowMark, Said, ThreadRow, Who } from './Room';
import ThreadJacket from './ThreadJacket';
import { openRow } from '../rowOpen.js';
import { useRowStays } from '../rowStays.js';

/**
 * A project's lounge: what its members did in the project, newest first,
 * and the threads they start here and reply in. It is the Lounge's own
 * card, rows and box (Room.jsx, ThreadComposer.jsx), for the project's
 * members in place of a member's friends: only they see it.
 *
 * A row leads into the project: a paper to its brief in Papers, a board
 * to its jacket in Boards. A thread opens under its own row, where it is
 * read and replied in, and the row pressed again folds it: the list is
 * never left, so the lounge has no step back.
 *
 * The project's digs are here too, and this is the one list of them the
 * desk has. So that a paper much dug on stays one row, its digs are
 * gathered under it, and a card's under its board: the row says how many,
 * and is the dig's own row while a dig is its latest news (Room.jsx, DigLed).
 * A paper's row or a board's is pressed on its mark or anywhere in its
 * title's column (the title's link is spread over them): it unfolds the row where it is,
 * and pressed again folds it. A board's
 * jacket comes first under its row (`renderBoard`). A paper's is only its
 * ways in, and the row has room for them: they stand on the row itself,
 * straight after its words (`renderPaperWays`), and nothing of the
 * jacket stands under it. Then the digs when there are any, each shown whole. A dig opens under its own row as a thread does
 * (`renderDig` draws it, with its subject and the box to post in), and is
 * read once opened. A dig is not a place of its own, so it has no address. One
 * thing is open at a time.
 */

// A dig: its words, as a thread's row says its own, then what it is
// about and how much was posted in it.
//
// Under its paper's row or its board's (`under`) it does not name them
// again: it says where in the paper it is, or which card it is on.
// An opened dig folds when its own ground is pressed: not a link, a
// button or a box to write in, and not at the end of selecting words.
const foldOn = (fold) => (event) => {
  if (event.target.closest('a, button, input, textarea, select, label, summary, [contenteditable], [role="button"], .talk-reply-box, img')) return;
  if (String(window.getSelection?.() ?? '')) return;
  fold();
};

// A dig opened under its row. It folds back to its row from the mark in
// its corner, which says so, and from its own ground.
function OpenDig({ className = '', onFold, children }) {
  return (
    <li className={`room-row-open${className}`}>
      <div className="project-talk-panel is-folding" onClick={foldOn(onFold)}>
        {children}
        {/* Last, so that the dig is still the panel's first thing. */}
        <button type="button" className="room-fold" aria-label="Fold this dig" title="Fold" onClick={onFold}>
          <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 7.5 6 4l3.5 3.5" /></svg>
        </button>
      </div>
    </li>
  );
}

function DigRow({ row, onOpenDig, open = false, under = false }) {
  const { dig } = row;
  const { subject } = dig;
  const about = subject.kind === 'annotation' && subject.paper_title ? subject.paper_title : subject.label;
  const place = subject.kind === 'annotation' && subject.page ? `, page ${subject.page}` : '';
  const what = subject.kind === 'card' ? 'Card' : 'Paper';
  const where = subject.kind === 'card' ? <>On the card “<PaperTitle title={subject.label} />”</>
    : subject.kind === 'annotation' && subject.page ? `On page ${subject.page}` : 'On the paper';
  // Opened, the dig says its own words and what it is on just below, so
  // the row is not drawn over it: it stays only for the keyboard and for
  // readers of the page aloud, and the dig folds when its own ground is
  // pressed (foldOn).
  return (
    <li className={`room-row is-dig${row.is_new ? ' is-new' : ''}${open ? ' is-open visually-hidden' : ''}`} onClick={openRow}>
      <div className="room-row-head">
        <div className="room-row-text">
          <RowMark kind="dig" />
          <a className="room-thread-open" href="#dig" data-dig={dig.uuid} aria-expanded={open} onClick={(event) => { event.preventDefault(); onOpenDig(dig.uuid); }}>
            {!open && <span className="desk-title room-title room-thread-about">{dig.excerpt || plainWords(dig.text ?? '') || 'A dig'}</span>}
            {row.is_new && <NewsDot />}
          </a>
          {!open && (
            <span className="desk-meta room-meta">
              {under ? where : <>{what}: <PaperTitle title={about} />{place}</>}
            </span>
          )}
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

const ROWS = { paper: PaperRow, board: BoardRow, thread: ThreadRow, dig: DigRow };

// How many rows the lounge shows before Show more, as the Lounge does.
const PAGE = 50;

// What is open in the lounge is kept for the visit, as the tab is
// (ProjectPage.jsx): coming back from the paper a dig is on finds the dig
// still open.
function useKept(key) {
  const [value, setValue] = useState(() => {
    try { return sessionStorage.getItem(key); } catch { return null; }
  });
  const keep = (next) => {
    setValue(next);
    try {
      if (next) sessionStorage.setItem(key, next);
      else sessionStorage.removeItem(key);
    } catch { /* it lasts until the page is left */ }
  };
  return [value, keep];
}

export default function ProjectLounge({ project, currentUser, thread = null, onOpenThread, onStarted, onRead, onReadDig, onUnfolded, renderDig, renderPaperWays, renderBoard, onChanged }) {
  const rows = useMemo(() => loungeRows(project), [project]);
  const [upTo, setUpTo] = useState(PAGE);
  // The dig opened under its row, kept for the visit as the tab is, and
  // the paper or board whose digs are unfolded.
  const [pickedDig, setPickedDig] = useKept(`papol:project-dig:${project.uuid}`);
  const [group, setGroup] = useKept(`papol:project-digs:${project.uuid}`);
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

  // One thing is open at a time: a dig opened folds the thread, and a
  // thread opened folds the dig.
  const openDig = (uuid) => {
    if (thread) onOpenThread(null, { replace: true });
    setPickedDig(pickedDig === uuid && !thread ? null : uuid);
  };
  useEffect(() => { if (thread) setPickedDig(null); }, [thread]);
  // A paper's row or a board's unfolds under it, and folds again with
  // whichever of its digs was open. Unfolded, it is read.
  const toggle = (key) => {
    const row = rows.find((each) => each.key === key);
    if (group === key && row?.digs?.some((each) => each.dig.uuid === pickedDig)) setPickedDig(null);
    if (group !== key && row) onUnfolded?.(row);
    setGroup(group === key ? null : key);
  };
  // The digs under an unfolded row are all shown, so all are read, and
  // read again as more is written in them while the row is unfolded.
  const shown = rows.find((row) => row.key === group)?.digs ?? [];
  const unreadShown = shown.filter((each) => each.dig.is_new).map((each) => `${each.dig.uuid}:${each.dig.news_through}`).join(' ');
  useEffect(() => {
    for (const each of shown) if (each.dig.is_new) onReadDig?.(each.dig);
  }, [unreadShown]);
  const links = {
    // A paper's title unfolds its row, where its digs and its brief are:
    // the list is not left, so the link is pressed, not followed.
    paper: (sha256) => ({
      href: '#paper', 'aria-expanded': group === sha256,
      onClick: (event) => { event.preventDefault(); toggle(sha256); },
    }),
    // The glyphs on a paper's row: it is read with the project on, and one
    // added to my nook is said so in its brief too.
    read: (sha256) => ({ href: appPath(annotationViewerPath(project.uuid, sha256)) }),
    added: onChanged,
    // A dig named on a face's card: its paper's row unfolds, with it open.
    // The same from the words of a dig that leads its paper's row, which
    // pressed again fold the row as its title does.
    dig: (sha256, named) => ({
      href: '#dig', 'aria-expanded': group === sha256,
      onClick: (event) => {
        event.preventDefault();
        if (group === sha256) { toggle(sha256); return; }
        if (thread) onOpenThread(null, { replace: true });
        const row = rows.find((each) => each.key === sha256);
        if (row) onUnfolded?.(row);
        setGroup(sha256); setPickedDig(named.uuid);
      },
    }),
    // And a board's title its row, where its jacket is.
    board: (uuid) => ({
      href: '#board', 'aria-expanded': group === `board:${uuid}`,
      onClick: (event) => { event.preventDefault(); toggle(`board:${uuid}`); },
    }),
    // A thread opens under its own row, at its own address, and the row
    // pressed again folds it away: the list is never left, so there is
    // nothing to step back from.
    thread: (uuid) => ({
      href: '#thread', 'aria-expanded': thread === uuid,
      onClick: (event) => { event.preventDefault(); onOpenThread(thread === uuid ? null : uuid, { replace: true }); },
    }),
  };
  // A thread arrived at by its address may be far down the list: its row
  // is shown, and brought into view once.
  const at = thread ? rows.findIndex((row) => row.kind === 'thread' && row.thread.uuid === thread) : -1;
  const shownTo = Math.max(upTo, at + 1);
  const arrived = useRef(thread);
  const list = useRef(null);
  // A row pressed stays where it is as the one unfolded above it folds.
  const keepRow = useRowStays(`${group ?? ''} ${thread ?? ''} ${dig?.uuid ?? ''}`);
  useEffect(() => {
    if (!arrived.current) return;
    list.current?.querySelector('.room-row.is-open')?.scrollIntoView({ block: 'nearest' });
    arrived.current = null;
  }, []);

  return (
    <FacesLead.Provider value>
      <RoomLinks.Provider value={links}>
        <section className="project-lounge" aria-label="Lounge">
          <ThreadComposer
            currentUser={currentUser} people={others} mentionLabel="Mention a member" papers={project.papers}
            onSend={async ({ words, files, mentions }) => onStarted(await startThread(words, files, mentions, project.uuid))}
          />
          {/* With nothing done in the project yet there is only the box above. */}
          {rows.length > 0 && <div className="room-card">
            <div className="room-head" aria-hidden="true"><span>Title</span><span>Members</span><span>Latest</span></div>
            <ul className="room-rows" ref={list} onClickCapture={keepRow}>
              {rows.slice(0, shownTo).map((row) => {
                const Row = ROWS[row.kind];
                if (!Row) return null;
                const openThread = row.kind === 'thread' && row.thread.uuid === thread;
                const openedDig = row.kind === 'dig' && row.dig.uuid === dig?.uuid;
                const unfolded = (row.kind === 'paper' || row.kind === 'board') && group === row.key;
                const hasDigs = row.digs?.length > 0;
                return (
                  <React.Fragment key={row.key}>
                    <Row
                      row={row} currentUser={currentUser} onOpenDig={openDig} open={openThread || openedDig || unfolded}
                      ways={unfolded && row.kind === 'paper' ? renderPaperWays(row.paper.sha256) : null}
                    />
                    {/* A paper with no digs has nothing under its row: its ways in are on it. */}
                    {unfolded && (row.kind === 'board' || hasDigs) && (
                      <li className="room-row-open is-unfolded">
                        {row.kind === 'board' && <div className="room-jacket is-board">{renderBoard(row.board.uuid)}</div>}
                        {hasDigs && (
                          <ul className="room-rows room-digs" aria-label="Digs">
                            {/* Every dig is shown whole: the row was unfolded to read them. */}
                            {row.digs.map((each) => (
                              <li key={each.key} className={`room-row-open is-shown${row.kind === 'paper' ? ' of-paper' : ''}`} data-dig={each.dig.uuid}>
                                <div className="project-talk-panel">{renderDig(each.dig)}</div>
                              </li>
                            ))}
                          </ul>
                        )}
                      </li>
                    )}
                    {openThread && (
                      <li className="room-row-open">
                        <ThreadJacket
                          key={thread} threadUuid={thread} currentUser={currentUser} hideBack
                          onRemoved={() => onOpenThread(null, { replace: true })}
                        />
                      </li>
                    )}
                    {openedDig && <OpenDig onFold={() => openDig(dig.uuid)}>{renderDig(dig)}</OpenDig>}
                  </React.Fragment>
                );
              })}
            </ul>
            {rows.length > shownTo && (
              <button type="button" className="room-more" onClick={() => setUpTo(shownTo + PAGE)}>
                Show more <span className="room-more-left">{rows.length - shownTo} older</span>
              </button>
            )}
          </div>}
        </section>
      </RoomLinks.Provider>
    </FacesLead.Provider>
  );
}
