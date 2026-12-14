import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Working } from '../../../shared/ui/Waiting.js';
import BackLink from '../../../shared/ui/BackLink.jsx';
import ActionGlyph from '../../../shared/ui/ActionGlyph.jsx';
import { DigThread, when } from '../../../shared/ui/Talk.jsx';
import NewsDot from '../../../shared/ui/NewsDot.jsx';
import { confirmAction } from '../../../shared/confirmAction';
import { useModalDialog } from '../../../shared/useModalDialog.js';
import {
  acceptAsk, acceptProjectInvitation, annotationViewerPath, createProjectBoard,
  declineAsk, declineProjectInvitation, deleteProject, findPeople, getProject, invitationPath, inviteMember, openInvitation, removeMember,
  choosePreferences, describeProject, markProjectItemRead, markProjectRead, renameProject, revokeInvitation, setKeeper, showBoards, showFondness, showInLounge, showLounge, showInNook, showPrivateShelf, withdrawInvitation,
} from '../../../shared/api/projects.js';
import appLimits from '../../../shared/appLimits.js';
import { appPath, backendPath } from '../base';
import { DESKTOP } from '../../../shared/desktopShell';
import { copyText } from '../../../shared/nativeData.js';
import { InToolbar } from './DesktopChrome';
import { InWay } from './Way';
import { formatAuthors } from '../paperFormat.js';
import Avatar from './Avatar';
import { FondnessGroup } from './Fondness';
import DigShown from './DigShown.jsx';
import Face from '../../../shared/ui/Face.jsx';
import ProjectDoor, { JOINING_CHOICES, JoinPreferences, keepersOf } from './ProjectDoor';
import { askToJoinProject } from '../../../shared/api/friends.js';
import PaperTitle from '../../../shared/ui/PaperTitle.jsx';
import { paperName } from '../../../shared/paperName.js';
import PaperBrief from './PaperBrief';
import BoardJacket from './BoardJacket';
import { keep, kept } from '../lastMember';
import ProjectAddPapers, { ArrivingPapers } from './ProjectAddPapers';
import ProjectLounge from './ProjectLounge';
import PaperQuick from './PaperQuick';
import { withStarted } from '../projectLounge.js';
import { addPaperToProject } from '../../../shared/api/projects.js';
import { getNook } from '../../../shared/api/people.js';
import { carriesFiles, isPdfFile } from '../../../shared/fileDrop.js';
import { droppedFolder } from '../agentFolder.js';
import { addPdfToProject } from '../projectDrop.js';
import { PaperPlaced } from '../usePaperDrop.jsx';
import { setDropTarget } from '../dropTarget.js';

// How long the page says the project already holds a dropped PDF.
const HELD_TOLD_MS = 4000;

// Kept for the projects-list cache boundary. Read state now lives on the
// server, per item, rather than in one module-global visit snapshot.
export function forgetArrivals() {}

// A cached project is shown at once while its server-authoritative read state
// is fetched again. Cache writes below omit transient news marks.
const lastSeen = (projectUuid) => kept(`project:${projectUuid}`);
const settled = (project) => (project.papers ? {
  ...project,
  papers: project.papers.map((paper) => ({ ...paper, is_new: false })),
  boards: (project.boards ?? []).map((board) => ({ ...board, is_new: false })),
  digs: (project.digs ?? []).map((d) => ({ ...d, unread: 0, is_new: false })),
  threads: (project.threads ?? []).map((t) => ({ ...t, is_new: false })),
} : project);

// Overlapping faces, a few then a count: who is here without a row of
// chips. Each leads to its person's nook.
export function Faces({ users, max = 4 }) {
  const shown = users.slice(0, max);
  const more = users.length - shown.length;
  return (
    <span className="project-faces">
      {shown.map((user) => <Face key={user.uuid} user={user} />)}
      {more > 0 && <span className="project-faces-more">+{more}</span>}
    </span>
  );
}

// One project. Its members see its papers, discussions and boards; anyone
// else sees who is in it, and whom to ask to be let in.
export default function ProjectPage({ projectUuid, board = null, paper = null, thread = null, onOpenThread, currentUser, onBack, backHref, onChanged, onLeft, onRead, onOpenBoard, onOpenPaper, onOpenCanvas }) {
  const [project, setProject] = useState(() => lastSeen(projectUuid));
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [readStatus, setReadStatus] = useState('');
  const [markingAll, setMarkingAll] = useState(false);
  const acknowledging = useRef(new Set());
  const [chosenView, chooseView] = useView(projectUuid);
  // A board's jacket opens in the Boards tab, and a thread's in the
  // Lounge tab; another tab leaves it for the project's own address.
  // What the keeper turned off is not a view: its tab is gone, and an
  // address or a visit that names it opens the papers.
  const views = viewsOf(project);
  const has = (name) => views.some(([v]) => v === name);
  const asked = board && has('boards') ? 'boards' : paper ? 'papers' : thread && has('lounge') ? 'lounge' : chosenView;
  const view = has(asked) ? asked : 'papers';
  const hiddenBoard = Boolean(board && project?.is_member && !has('boards'));
  const hiddenThread = Boolean(thread && project?.is_member && !has('lounge'));
  useEffect(() => {
    if (hiddenBoard) onOpenBoard?.(null, { replace: true });
    if (hiddenThread) onOpenThread?.(null, { replace: true });
  }, [hiddenBoard, hiddenThread]);
  const setView = (next) => {
    chooseView(next);
    if (thread && next !== 'lounge') onOpenThread?.(null, { replace: true });
    if (board && next !== 'boards') onOpenBoard(null, { replace: true });
    if (paper && next !== 'papers') onOpenPaper(null, { replace: true });
  };
  const [picked, pick] = usePicked(projectUuid);
  // Someone who has just joined is asked their preferences; put away
  // unanswered, the question waits for their next visit.
  const [askedLater, setAskedLater] = useState(false);
  useEffect(() => setAskedLater(false), [projectUuid]);
  const focusedPaper = paper
    ? project?.papers?.find((candidate) => paperName(candidate.sha256) === paper)?.sha256 ?? paper
    : picked;
  const show = useCallback((next) => next, []);

  const load = useCallback(() => {
    let active = true;
    setProject(lastSeen(projectUuid));
    setError(null);
    getProject(projectUuid)
      .then((next) => { const shown = show(next); if (active) { setProject(shown); onChanged?.(); } })
      .catch((err) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [projectUuid]);

  useEffect(() => load(), [load]);
  // A dig written in the viewer reaches this page only when it is fetched
  // again: on the Mac the viewer is a window of its own, and this one stays
  // as it was while it sits behind it. Fetch in place when it comes back.
  useEffect(() => {
    let active = true;
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      getProject(projectUuid).then((next) => { if (active) setProject(show(next)); }).catch(() => {});
    };
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [projectUuid, show]);
  useEffect(() => {
    if (project?.uuid === projectUuid) keep(`project:${projectUuid}`, settled(project));
  }, [project, projectUuid]);

  const act = async (work) => {
    setNotice(null);
    try {
      const next = await work();
      if (next?.uuid === projectUuid) setProject(show(next));
      return next;
    } catch (err) {
      setNotice(err.message);
      return null;
    }
  };

  // PDFs dropped on the page, or chosen in Add papers, one line each while
  // they go to the nook and into the project. An added one's line goes as
  // its card lands in the list, picked, so the paper is not shown twice; a
  // failed one stays until dismissed.
  const [arriving, setArriving] = useState([]);
  const takeFiles = useRef(null);
  const [held, setHeld] = useState(null);
  const heldTimer = useRef(null);
  useEffect(() => () => window.clearTimeout(heldTimer.current), []);
  takeFiles.current = async (files) => {
    chooseView('papers');
    const rows = files.map((file) => ({ key: globalThis.crypto.randomUUID(), name: file.name, state: 'waiting' }));
    setArriving((current) => [...current, ...rows]);
    let nookShas = new Set();
    try {
      nookShas = new Set(((await getNook(currentUser.uuid)).papers ?? []).map((p) => p.sha256));
    } catch { /* each PDF is sent, and the server says if it is already there */ }
    // What the project holds, kept up as each PDF lands: one already there
    // is said to be, in the window's corner as a paper dragged from the
    // nook is (usePaperDrop.jsx), and is neither sent nor put in the nook.
    const projectShas = new Set((project?.papers ?? []).map((p) => p.sha256));
    for (const [i, file] of files.entries()) {
      const { key } = rows[i];
      const set = (patch) => setArriving((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
      try {
        const { project: next, sha256, already } = await addPdfToProject(projectUuid, file, { nookShas, projectShas, onState: (state) => set({ state }) });
        if (already) {
          setArriving((current) => current.filter((row) => row.key !== key));
          pick(sha256);
          setHeld({ text: 'Already in this project', plain: true });
          window.clearTimeout(heldTimer.current);
          heldTimer.current = window.setTimeout(() => setHeld(null), HELD_TOLD_MS);
          // The paper it is, brought into sight in the list.
          requestAnimationFrame(() => document.querySelector(`.project-paper [data-paper="${sha256}"]`)?.scrollIntoView({ block: 'nearest' }));
          continue;
        }
        projectShas.add(sha256);
        if (next?.uuid === projectUuid) setProject(show(next));
        setArriving((current) => current.filter((row) => row.key !== key));
        pick(sha256);
        onChanged?.();
      } catch (err) {
        set({ state: 'failed', error: err?.message || String(err) });
      }
    }
  };
  // A PDF dropped anywhere on a project a member is in goes into it. The
  // window's own handler (App) sees the drop already taken and leaves it;
  // a folder is left to it, for the nook's folder review.
  const member = Boolean(project?.is_member);
  useEffect(() => {
    if (!member) return undefined;
    setDropTarget('project');
    const drop = (event) => {
      if (!carriesFiles(event.dataTransfer) || event.defaultPrevented) return;
      if (droppedFolder(event.dataTransfer)) return;
      event.preventDefault();
      const all = Array.from(event.dataTransfer.files || []);
      const pdfs = all.filter(isPdfFile);
      if (!pdfs.length) {
        setNotice('Only PDF files can be added to a project.');
        return;
      }
      setNotice(pdfs.length < all.length ? 'Only the PDFs were added.' : null);
      void takeFiles.current(pdfs);
    };
    document.addEventListener('drop', drop);
    return () => {
      document.removeEventListener('drop', drop);
      setDropTarget(null);
    };
  }, [member, projectUuid]);

  if (error) {
    return (
      <div className="panel">
        <div className="error" role="alert">{error}</div>
        <BackLink href={backHref} onBack={onBack}>Back</BackLink>
      </div>
    );
  }
  if (!project) return <div className="loading"><Working label="Loading project…" /></div>;
  // Someone not in it sees its door, not its desk.
  if (!project.is_member) return <ProjectOutside project={project} currentUser={currentUser} onAsked={() => setProject((p) => ({ ...p, asked: true }))}
    onAnswered={(joined) => { setProject((p) => joined ?? { ...p, invitation: null }); onChanged?.(); }} />;

  // How a dig card or a brief tells the page it changed something.
  const reload = () => getProject(project.uuid).then((next) => setProject(show(next)));
  const talked = () => { reload().catch(() => {}); };
  const openPaper = (sha256) => {
    pick(sha256);
    chooseView('papers');
    onOpenPaper?.(sha256);
    // Opened from its row in the lounge, where its news is said: read.
    const opened = project.papers.find((x) => x.sha256 === sha256);
    if (opened?.is_new) void readItem('paper', sha256, opened.news_through);
  };
  // Anything new in the project, a new paper or a dig someone else moved
  // on, is the one news dot on whatever it concerns.
  const readItem = async (kind, item, through) => {
    const key = `${kind}:${item}:${through}`;
    if (!through || acknowledging.current.has(key)) return;
    acknowledging.current.add(key);
    try {
      await markProjectItemRead(project.uuid, kind, item, through);
      setProject((p) => ({
        ...p,
        papers: kind === 'paper' ? p.papers.map((x) => (x.sha256 === item && x.news_through <= through ? { ...x, is_new: false } : x)) : p.papers,
        boards: kind === 'board' ? p.boards.map((x) => (x.uuid === item && x.news_through <= through ? { ...x, is_new: false } : x)) : p.boards,
        digs: kind === 'dig' ? p.digs.map((x) => (x.uuid === item && x.news_through <= through ? { ...x, unread: 0, is_new: false } : x)) : p.digs,
        threads: kind === 'thread' ? (p.threads ?? []).map((x) => (x.thread.uuid === item && x.news_through <= through ? { ...x, is_new: false } : x)) : p.threads,
      }));
      onChanged?.();
    } catch {
      setNotice("Couldn’t mark project news as seen. Try again.");
    } finally {
      acknowledging.current.delete(key);
    }
  };
  const hasNews = (about) => (project.digs ?? []).some((d) => d.is_new && about(d.subject));
  // Entering a project shows its work. Each face leads to its person's
  // nook; who is in it, and inviting someone, are in Manage.
  const people = project.members.map((m) => m.user);
  const count = plural(people.length, 'member', 'members');

  const talkedAbout = project.digs ?? [];
  const boards = project.boards ?? [];
  const newPapers = project.papers.some((p) => p.is_new);
  const newTalk = talkedAbout.some((d) => d.is_new);
  // The lounge is where the project's news is said, all of it. A paper
  // or a board that is itself new also wears the dot in its own tab, on
  // the tab and on its row; what was dug or said about one is news in
  // the lounge alone.
  const threads = project.threads ?? [];
  const newThreads = threads.some((t) => t.is_new);
  const fresh = {
    lounge: newThreads || newTalk || newPapers || boards.some((b) => b.is_new),
    papers: newPapers,
    boards: boards.some((b) => b.is_new),
    // Someone waits for the keeper's answer, in Manage.
    manage: project.asks?.length > 0,
  };
  const markAll = async () => {
    const items = [
      ...project.papers.filter((x) => x.is_new).map((x) => ({ kind: 'paper', item: x.sha256, through: x.news_through })),
      ...boards.filter((x) => x.is_new).map((x) => ({ kind: 'board', item: x.uuid, through: x.news_through })),
      ...talkedAbout.filter((x) => x.is_new).map((x) => ({ kind: 'dig', item: x.uuid, through: x.news_through })),
      ...threads.filter((x) => x.is_new).map((x) => ({ kind: 'thread', item: x.thread.uuid, through: x.news_through })),
    ];
    setMarkingAll(true);
    setNotice(null);
    setReadStatus('');
    try {
      await markProjectRead(project.uuid, items);
      const through = new Map(items.map((x) => [`${x.kind}:${x.item}`, x.through]));
      setProject((current) => ({
        ...current,
        papers: current.papers.map((x) => x.news_through <= through.get(`paper:${x.sha256}`) ? { ...x, is_new: false } : x),
        boards: current.boards.map((x) => x.news_through <= through.get(`board:${x.uuid}`) ? { ...x, is_new: false } : x),
        digs: current.digs.map((x) => x.news_through <= through.get(`dig:${x.uuid}`) ? { ...x, unread: 0, is_new: false } : x),
        threads: (current.threads ?? []).map((x) => x.news_through <= through.get(`thread:${x.thread.uuid}`) ? { ...x, is_new: false } : x),
      }));
      setReadStatus('All project news marked as seen.');
      onChanged?.();
      requestAnimationFrame(() => document.querySelector(`#project-tab-${view}`)?.focus());
    } catch {
      setNotice("Couldn’t mark project news as seen. Try again.");
    } finally {
      setMarkingAll(false);
    }
  };

  const title = <ProjectTitle project={project} onRename={(name) => act(() => renameProject(project.uuid, name))} />;
  const about = project.is_member && (
    <ProjectDescription project={project} onDescribe={(text) => act(() => describeProject(project.uuid, text))} />
  );
  const tabs = project.is_member && (
    <div className="project-tabs-row">
      <DeskTabs
        views={views} view={view} onView={setView}
        counts={{ papers: project.papers.length, boards: boards.length }}
        fresh={fresh}
      />
      {newPapers || boards.some((b) => b.is_new) || newTalk || newThreads ? (
        <button type="button" className="project-quiet project-mark-all" disabled={markingAll} aria-busy={markingAll}
          title="Clear every news dot in this project" aria-label={markingAll ? 'Marking all as seen' : 'Mark all as seen'}
          onClick={markAll}>
          {/* The same dot the news wears: pressed, every one of them goes,
              and this button with them. */}
          <NewsDot />
          <span className="project-mark-all-label">{markingAll ? 'Marking as seen…' : 'Mark all as seen'}</span>
        </button>
      ) : null}
    </div>
  );
  const seats = project.is_member ? (
    <div className="project-seats">
      <div className="project-seat-row" aria-label={`${count}: ${people.map((u) => u.display_name).join(', ')}`}>
        {people.slice(0, 5).map((user) => (
          <a className="project-seat" key={user.uuid} href={appPath(`/u/${user.uuid}`)}
            title={user.display_name}
            aria-label={user.display_name}
          >
            <Avatar user={user} className="mini-avatar" />
            <small>{user.uuid === currentUser?.uuid ? 'You' : firstName(user)}</small>
          </a>
        ))}
        {people.length > 5 && (
          <button type="button" className="project-seat-more" aria-label={`All ${count}, in Manage`} onClick={() => setView('manage')}>
            +{people.length - 5}
          </button>
        )}
      </div>
    </div>
  ) : (
    <p className="project-crowd"><Faces users={people} /><span>{count}</span></p>
  );

  // In the Mac app a member's desk has no header: its name and its people
  // sit in the window's toolbar, and the sidebar is the way back. Its three
  // views stay with the page they change, over the list, as on the web.
  const inToolbar = DESKTOP && project.is_member;

  return (
    <div className={`project-page${project.is_member ? ' is-desk' : ''}`}>
      {project.asks_preferences && !askedLater && (
        <JoinedPreferences project={project} act={act} onLater={() => setAskedLater(true)} />
      )}
      {inToolbar ? (
        <>
          <InToolbar>
            <div className="project-toolbar talk-host" data-toolbar-title>
              <div className="project-title-line">
                {title}
              </div>
              {about}
            </div>
            {seats}
          </InToolbar>
          {tabs}
        </>
      ) : (
        <>
          <header className="project-head talk-host">
            <InWay>
              <div className="project-title-row">
                <div className="project-title-line">
                  {title}
                </div>
                {about}
              </div>
              {seats}
            </InWay>
            {tabs}
          </header>
        </>
      )}
      {notice && <div className="error" role="alert">{notice}</div>}
      {readStatus && <span className="visually-hidden" role="status">{readStatus}</span>}

      <div className="project-desk" role="tabpanel" id="project-view" aria-labelledby={`project-tab-${view}`}>
        {view === 'papers' && (
          <ProjectPapers
            project={project}
            hasNews={hasNews}
            currentUser={currentUser}
            picked={focusedPaper}
            onPick={(sha256) => {
              pick(sha256);
              if (paper) onOpenPaper(sha256, { replace: true });
              const selectedPaper = project.papers.find((x) => x.sha256 === sha256);
              if (selectedPaper?.is_new) void readItem('paper', sha256, selectedPaper.news_through);
            }}
            onChanged={reload}
            onRead={onRead}
            adder={(
              <>
                <ProjectAddPapers
                  project={project} currentUser={currentUser}
                  onAdd={async (sha256) => Boolean(await act(() => addPaperToProject(project.uuid, sha256)))}
                  onFiles={(files) => { void takeFiles.current(files); }}
                />
                <ArrivingPapers rows={arriving} onDismiss={(key) => setArriving((current) => current.filter((row) => row.key !== key))} />
                <PaperPlaced notice={held} />
              </>
            )}
          />
        )}
        {view === 'boards' && (
          <ProjectBoards
            project={project} board={board} act={act} hasNews={hasNews}
            onOpenBoard={onOpenBoard} onOpenCanvas={onOpenCanvas} onChanged={talked}
            onViewed={(b) => { if (b?.is_new) void readItem('board', b.uuid, b.news_through); }}
          />
        )}
        {view === 'manage' && (
          <ProjectManage
            project={project} currentUser={currentUser} act={act}
            onRename={(name) => act(() => renameProject(project.uuid, name))}
            onDescribe={(text) => act(() => describeProject(project.uuid, text))}
            onLeft={onLeft}
            onDeleted={() => { onChanged?.(); onLeft?.(); }}
          />
        )}
        {view === 'lounge' && (
          <ProjectLounge
            project={project} currentUser={currentUser} thread={thread}
            onOpenThread={(uuid, options) => { chooseView('lounge'); onOpenThread?.(uuid, options); }}
            onUnfolded={(row) => {
              const opened = row.kind === 'paper' ? project.papers.find((x) => x.sha256 === row.paper.sha256) : boards.find((b) => b.uuid === row.board.uuid);
              if (opened?.is_new) void readItem(row.kind, row.kind === 'paper' ? opened.sha256 : opened.uuid, opened.news_through);
            }}
            renderPaper={(sha256) => {
              const opened = project.papers.find((x) => x.sha256 === sha256);
              return opened && (
                <PaperBrief
                  key={sha256} project={project} paper={opened} currentUser={currentUser} underRow inLounge plain
                  onChanged={reload} onRead={onRead}
                />
              );
            }}
            renderBoard={(uuid) => (
              <BoardJacket key={uuid} boardUuid={uuid} onOpen={onOpenCanvas} hideBack held noPapers onChanged={talked} onDeleted={talked} />
            )}
            onStarted={(started) => setProject((current) => withStarted(current, started))}
            onRead={(row) => { void readItem('thread', row.thread.uuid, row.news_through); }}
            onReadDig={(d) => { void readItem('dig', d.uuid, d.news_through); }}
            renderDig={(d) => <ProjectDig project={project} dig={d} currentUser={currentUser} onTalked={talked} onOpenPaper={openPaper} />}
            onChanged={talked}
          />
        )}
      </div>
    </div>
  );
}

// What a project asks someone who joined it without seeing its card (an
// Accept pressed in their inbox or nook, or a keeper letting them in): the
// three choices the card would have shown, theirs to change before saving.
function JoinedPreferences({ project, act, onLater }) {
  const [choices, setChoices] = useState(JOINING_CHOICES);
  const [saving, setSaving] = useState(false);
  const dialogRef = useModalDialog(true, onLater);
  const save = async () => {
    setSaving(true);
    const saved = await act(() => choosePreferences(project.uuid, choices));
    // Refused, it is put away for now, so the page can say why.
    if (!saved) onLater();
  };
  return (
    <div className="modal-overlay">
      <div ref={dialogRef} className="modal-box project-joined" role="dialog" aria-modal="true" aria-labelledby="project-joined-title" tabIndex="-1">
        <div className="panel">
          <p className="kicker">You joined {project.name}</p>
          <h3 id="project-joined-title">My preferences</h3>
          <JoinPreferences project={project} choices={choices} onChoose={setChoices} disabled={saving} />
          <p className="meta project-join-note">You can change these any time under Manage.</p>
          <div className="form-actions">
            <button type="button" className="primary" onClick={save} disabled={saving} aria-busy={saving}>
              {saving ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Who is in the project, each with what can be done about them: you can
// leave, and the keeper hands keeping to someone else or removes them. A
// project has one keeper, so making someone keeper is handing it on,
// asked first. In Manage.
export function MemberList({ project, currentUser, act, onLeave }) {
  const stuck = keeperStays(project);
  const handOn = async (user) => {
    const ok = await confirmAction(
      `Make ${user.display_name} the keeper of ${project.name}?\n\nA project has one keeper. You stay a member, and only ${firstName(user)} can rename it, invite people or delete it.`,
      { confirmLabel: 'Make keeper' },
    );
    if (ok) await act(() => setKeeper(project.uuid, user.uuid, true));
  };
  return (
    <ul className="project-people-list">
      {project.members.map((member) => {
        const me = member.user.uuid === currentUser?.uuid;
        return (
          <li key={member.user.uuid} className="project-person">
            <Avatar user={member.user} className="mini-avatar" />
            <a className="project-person-name" href={appPath(`/u/${member.user.uuid}`)}>
              {member.user.display_name}
            </a>
            {member.is_keeper && <span className="project-person-role">Keeper</span>}
            {me ? (
              <span className="project-person-actions">
                {/* Not red: leaving takes nothing from the others. */}
                <button type="button" className="project-quiet" onClick={onLeave}
                  disabled={stuck} title={stuck ? 'Make another member keeper first' : undefined}>Leave</button>
              </span>
            ) : project.is_keeper && (
              <span className="project-person-actions">
                <button type="button" className="project-quiet" onClick={() => handOn(member.user)}>
                  Make keeper
                </button>
                <button type="button" className="project-quiet project-danger" onClick={() => act(async () => { await removeMember(project.uuid, member.user.uuid); return getProject(project.uuid); })}>
                  Remove
                </button>
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// The project to someone not in it: its door, and asking to be let in.
// Asking is once; after it the card says who has the ask and where the
// answer will come. Someone the keeper invited answers the invitation here
// instead, as in their inbox.
function ProjectOutside({ project, currentUser, onAsked, onAnswered }) {
  const [asking, setAsking] = useState(false);
  const [choices, setChoices] = useState(JOINING_CHOICES);
  const answer = async (call) => {
    setAsking(true);
    setError(null);
    try {
      let answered = await call(project.uuid);
      // What they ticked on the card goes with them. Not kept, the project
      // asks again as it opens.
      if (answered.asks_preferences) answered = await choosePreferences(project.uuid, choices).catch(() => answered);
      // Accepted, the answer is the project as a member sees it.
      onAnswered(answered.is_member ? answered : null);
    } catch (err) { setError(err.message); } finally { setAsking(false); }
  };
  const [error, setError] = useState(null);
  const keepers = project.members.filter((m) => m.is_keeper).length;
  const ask = async () => {
    setAsking(true);
    setError(null);
    try {
      await askToJoinProject(project.uuid);
      onAsked();
    } catch (err) { setError(err.message); } finally { setAsking(false); }
  };
  return (
    <ProjectDoor kicker="Project" project={project} currentUser={currentUser}>
      {error && <div className="error" role="alert">{error}</div>}
      {project.invitation ? (
        <>
          <JoinPreferences project={project} choices={choices} onChoose={setChoices} disabled={asking} headed />
          <div className="project-door-answer">
            <button type="button" className="primary project-door-ask" onClick={() => answer(acceptProjectInvitation)} disabled={asking} aria-busy={asking}>
              {asking ? 'Joining…' : 'Accept'}
            </button>
            <button type="button" onClick={() => answer(declineProjectInvitation)} disabled={asking}>Not now</button>
          </div>
        </>
      ) : project.asked ? (
        <div className="project-door-asked" role="status">
          <ActionGlyph name="seen" />
          <p>
            <strong>You asked to join</strong>
            {keepersOf(project)} {keepers === 1 ? 'has' : 'have'} your ask. If you’re let in, your Inbox will say so.
          </p>
        </div>
      ) : (
        <>
          <p className="project-door-note">
            Its papers, boards and digs are for members. Your ask goes to {keepersOf(project)}, who can let you in.
          </p>
          <button type="button" className="primary full-width project-door-ask" onClick={ask} disabled={asking} aria-busy={asking}>
            {asking ? 'Asking…' : 'Ask to join'}
          </button>
        </>
      )}
    </ProjectDoor>
  );
}

// Those who asked to join and wait for the keeper's answer, over the
// members they would join. Accept lets one in at once; Not now is quiet,
// and the keeper can still invite them by name.
function Asks({ project, act }) {
  const [answering, setAnswering] = useState(null);
  const answer = async (user, call) => {
    if (answering) return;
    setAnswering(user.uuid);
    try { await act(() => call(project.uuid, user.uuid)); } finally { setAnswering(null); }
  };
  return (
    <div className="project-asks">
      <h3 id="project-manage-asks">Asking to join <span className="project-manage-count">{project.asks.length}</span></h3>
      <ul className="project-people-list" aria-labelledby="project-manage-asks">
        {project.asks.map(({ user, asked_at }) => (
          <li key={user.uuid} className="project-person project-ask">
            <Face user={user} />
            <a className="project-person-name" href={appPath(`/u/${user.uuid}`)}>{user.display_name}</a>
            {user.affiliation && <span className="project-person-role">{user.affiliation}</span>}
            <time className="project-person-role project-ask-when" dateTime={asked_at} title={when(asked_at, { time: true })}>asked {when(asked_at)}</time>
            {/* Accept is the tab's one filled button, the answer someone
                waits for; Not now is quiet, as a row's other choices are. */}
            <span className="project-person-actions">
              <button type="button" className="primary" disabled={answering === user.uuid} onClick={() => answer(user, acceptAsk)}>Accept</button>
              <button type="button" className="project-quiet" disabled={answering === user.uuid} onClick={() => answer(user, declineAsk)}>Not now</button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// Those the keeper invited who have not joined yet, each with the way to
// take the invitation back. One who answered Not now still reads
// Invited: the keeper is never told.
function Invited({ project, act }) {
  return (
    <>
      <h4 id="project-manage-invited">Invited <span className="project-manage-count">{project.invitations.length}</span></h4>
      <ul className="project-people-list project-invited" aria-labelledby="project-manage-invited">
        {project.invitations.map(({ user, invited_at }) => (
          <li key={user.uuid} className="project-person">
            <Face user={user} />
            <a className="project-person-name" href={appPath(`/u/${user.uuid}`)}>{user.display_name}</a>
            {user.affiliation && <span className="project-person-role">{user.affiliation}</span>}
            <time className="project-person-role project-ask-when" dateTime={invited_at} title={when(invited_at, { time: true })}>invited {when(invited_at)}</time>
            <span className="project-person-actions">
              <button type="button" className="project-quiet" onClick={() => act(() => withdrawInvitation(project.uuid, user.uuid))}>Take back</button>
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}

// The keeper of a project others are in leaves only after handing it on.
function keeperStays(project) {
  return Boolean(project.is_keeper) && project.members.length > 1;
}

// Leaving, asked first. The last member to leave ends the project.
export async function leaveProject({ project, currentUser, act, onLeft }) {
  const alone = project.members.length === 1;
  const ok = await confirmAction(
    alone ? `Leave ${project.name}? It ends when its last member leaves.` : `Leave ${project.name}?`,
    { confirmLabel: 'Leave', destructive: true },
  );
  if (ok && await act(() => removeMember(project.uuid, currentUser.uuid))) {
    forgetLeft(project.uuid);
    onLeft?.();
  }
}

// What this browser kept of a project just left goes with the leaving, so
// the page as a member last saw it is not shown again, to someone no
// longer in it, while the server is asked.
export function forgetLeft(projectUuid) {
  keep(`project:${projectUuid}`, null);
}

// Someone already in Papol, found by name or by their whole address, is
// invited the moment a keeper picks them: told in their inbox and by
// email, and a member once they accept.
function InvitePerson({ project, act }) {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState([]);
  const input = useRef(null);
  useEffect(() => {
    const asked = query.trim();
    if (!asked) { setFound([]); return undefined; }
    let live = true;
    const timer = setTimeout(() => {
      findPeople(project.uuid, asked).then((people) => { if (live) setFound(people); }).catch(() => { if (live) setFound([]); });
    }, 150);
    return () => { live = false; clearTimeout(timer); };
  }, [project.uuid, project.members.length, project.invitations?.length, query]);
  const add = async (user) => {
    if (await act(() => inviteMember(project.uuid, user.uuid))) {
      setQuery('');
      input.current?.focus();
    }
  };
  return (
    <div className="project-add">
      <input
        ref={input} type="search" className="project-add-field" value={query} aria-label="Name or email" placeholder="Name or email"
        autoComplete="off" spellCheck={false}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && found.length === 1) { e.preventDefault(); add(found[0]); } }}
      />
      {found.length > 0 && (
        <ul className="project-people-list project-add-found">
          {found.map((user) => (
            <li key={user.uuid} className="project-person">
              <Face user={user} />
              <span className="project-person-name">{user.display_name}</span>
              {user.affiliation && <span className="project-person-role">{user.affiliation}</span>}
              <span className="project-person-actions">
                <button type="button" onClick={() => add(user)}>Invite</button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// The one invitation link a project has, for a keeper to hand out or stop.
function Invitation({ project, act, plain = false }) {
  const [copied, setCopied] = useState(false);
  // On the service's address, not this window's, which on the Mac is the app's.
  const linkFor = (code) => new URL(backendPath(invitationPath(code)), window.location.origin).toString();
  const link = project.invite_code ? linkFor(project.invite_code) : null;
  const copy = async (text) => {
    try { await copyText(text); setCopied(true); } catch { /* the link can be selected by hand */ }
  };
  if (!link) {
    return (
      <div className="project-invite">
        <button
          type="button" className={plain ? undefined : 'primary'}
          onClick={() => act(async () => {
            await openInvitation(project.uuid);
            const next = await getProject(project.uuid);
            if (next.invite_code) copy(linkFor(next.invite_code));
            return next;
          })}
        >
          Create link
        </button>
      </div>
    );
  }
  return (
    <div className="project-invite">
      <code className="project-invite-link" title={link} tabIndex={0}>{link}</code>
      <button type="button" onClick={() => copy(link)}>{copied ? 'Copied' : 'Copy link'}</button>
      <button type="button" className="project-quiet" onClick={() => act(async () => { setCopied(false); await revokeInvitation(project.uuid); return getProject(project.uuid); })}>
        Stop link
      </button>
    </div>
  );
}

// Everything about the project itself in one place: its name and what it
// is about, who is in it and how others get in, and, for its keeper,
// deleting it. Leaving is on your own row among the members, so a member
// who is not a keeper has only that Leave to press. Deleting a project takes away its boards and digs with it; the
// papers in it are each member's own and stay in their nooks.
function ProjectManage({ project, currentUser, act, onRename, onDescribe, onLeft, onDeleted }) {
  const keeper = project.is_keeper;
  const remove = async () => {
    const others = project.members.length - 1;
    const ok = await confirmAction(
      `Delete ${project.name}?\n\nIts boards and digs go with it${others > 0 ? `, for all ${plural(project.members.length, 'member', 'members')}` : ''}. `
        + 'The papers in it stay in each member\u2019s nook.',
      { confirmLabel: 'Delete project', destructive: true },
    );
    if (!ok) return;
    if (await act(async () => { await deleteProject(project.uuid); return { deleted: true }; })) onDeleted?.();
  };
  return (
    <div className="project-manage">
      <section className="project-manage-section" aria-labelledby="project-manage-about">
        <h3 id="project-manage-about">About</h3>
        <ManageField
          label="Name" value={project.name} editable={keeper} required maxLength={80}
          onKeep={onRename}
        />
        <ManageField
          label="Description" value={project.description ?? ''} editable={keeper} long
          maxLength={appLimits.text.project_description} placeholder="What the project is about"
          onKeep={onDescribe}
        />
        {/* The project's own choice, its keeper's to make and off to
            begin with: until it is on, nobody's fondness is shown here. */}
        {keeper ? (
          <label className="project-manage-choice project-manage-fondness">
            <input
              type="checkbox" checked={Boolean(project.shows_fondness)}
              onChange={(event) => act(() => showFondness(project.uuid, event.target.checked))}
            />
            <strong>Share members&rsquo; fondness with each other</strong>
          </label>
        ) : (
          <div className="project-manage-field">
            <span className="project-manage-label">Fondness</span>
            <p className="project-manage-value">{project.shows_fondness ? 'Members’ fondness is shared with each other.' : 'Not shared in this project.'}</p>
          </div>
        )}
        {/* What the project has, its keeper's to choose and both on to
            begin with: off, the tab is gone for every member, and what it
            held is kept for when it is turned on again. */}
        {keeper && (
          <>
            <label className="project-manage-choice">
              <input
                type="checkbox" checked={project.shows_boards !== false}
                onChange={(event) => act(() => showBoards(project.uuid, event.target.checked))}
              />
              <strong>Show Boards in this project</strong>
            </label>
            <label className="project-manage-choice">
              <input
                type="checkbox" checked={project.shows_lounge !== false}
                onChange={(event) => act(() => showLounge(project.uuid, event.target.checked))}
              />
              <strong>Show the Lounge in this project</strong>
            </label>
            {hiddenViews(project) && (
              <p className="meta project-manage-hidden" role="status">
                {hiddenViews(project)} hidden from every member. Nothing is deleted: turn it back on and it is as it was.
              </p>
            )}
          </>
        )}
      </section>
      <section className="project-manage-section" aria-labelledby="project-manage-members">
        {keeper && project.asks?.length > 0 && <Asks project={project} act={act} />}
        <h3 id="project-manage-members">Members <span className="project-manage-count">{project.members.length}</span></h3>
        <MemberList project={project} currentUser={currentUser} act={act} onLeave={() => leaveProject({ project, currentUser, act, onLeft })} />
        {keeper && (
          <div className="project-manage-invite">
            <h4>Invite someone</h4>
            <InvitePerson project={project} act={act} />
            {project.invitations?.length > 0 && <Invited project={project} act={act} />}
            <h4>Invitation link</h4>
            {/* Outlined here: Manage keeps its filled button for Accept. */}
            <Invitation project={project} act={act} plain />
          </div>
        )}
      </section>
      {/* Each member's own choices, for this project alone. Whether its
          papers and boards are listed in their nook beside what they
          keep: off until they say so. Whether what is done in it is
          listed in their own Lounge too: the same, and only they see it
          there. And a private shelf keeps what
          they wrote on a paper from the project unless they say here
          that it reads it; their friends are kept out either way. */}
      <section className="project-manage-section" aria-labelledby="project-manage-yours">
        <h3 id="project-manage-yours">My preferences</h3>
        <label className="project-manage-choice">
          <input
            type="checkbox" checked={Boolean(project.shows_in_nook)}
            onChange={(event) => act(() => showInNook(project.uuid, event.target.checked))}
          />
          <strong>Show this project&rsquo;s content in my Nook</strong>
        </label>
        {project.shows_lounge !== false && (
          <label className="project-manage-choice">
            <input
              type="checkbox" checked={Boolean(project.shows_in_lounge)}
              onChange={(event) => act(() => showInLounge(project.uuid, event.target.checked))}
            />
            <strong>Show this project&rsquo;s activity in my Lounge</strong>
          </label>
        )}
        <label className="project-manage-choice">
          <input
            type="checkbox" checked={Boolean(project.shows_private_shelf)}
            onChange={(event) => act(() => showPrivateShelf(project.uuid, event.target.checked))}
          />
          <strong>Let this project&rsquo;s members see my digs on papers in my private shelves</strong>
        </label>
      </section>
      {keeper && (
        <section className="project-manage-section project-manage-danger" aria-labelledby="project-manage-end">
          <h3 id="project-manage-end">Delete project</h3>
          <div className="project-manage-row">
            <p>The papers stay in each member&rsquo;s nook.</p>
            <button type="button" className="danger project-manage-delete" onClick={remove}>Delete project</button>
          </div>
        </section>
      )}
    </div>
  );
}

// One of the project's own words in Manage: kept when left, taken back with
// Escape, as the name and description in the bar are.
function ManageField({ label, value, editable, required = false, long = false, maxLength, placeholder, onKeep }) {
  const [text, setText] = useState(value);
  const [kept, setKept] = useState(false);
  const reverting = useRef(false);
  useEffect(() => setText(value), [value]);
  const id = `project-manage-${label.toLowerCase()}`;
  if (!editable) {
    return (
      <div className="project-manage-field">
        <span className="project-manage-label">{label}</span>
        <p className="project-manage-value">{value || <span className="project-manage-none">None</span>}</p>
      </div>
    );
  }
  // Words that run long are shown whole, on as many lines as they take;
  // they are still one line of text, so Enter keeps them.
  const Field = long ? 'textarea' : 'input';
  const keep = async () => {
    if (reverting.current) { reverting.current = false; return; }
    const next = text.trim();
    if (next === value || (required && !next)) { setText(value); return; }
    if (await onKeep(next)) { setKept(true); window.setTimeout(() => setKept(false), 2000); } else setText(value);
  };
  return (
    <div className={`project-manage-field${long ? ' is-long' : ''}`}>
      <label className="project-manage-label" htmlFor={id}>{label}</label>
      <Field
        id={id} rows={long ? 3 : undefined} className="project-manage-input" value={text} maxLength={maxLength} placeholder={placeholder}
        onChange={(e) => setText(long ? e.target.value.replace(/\s*\n\s*/g, ' ') : e.target.value)}
        onBlur={keep}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); }
          if (e.key === 'Escape') { reverting.current = true; setText(value); e.currentTarget.blur(); }
        }}
      />
      <span className="project-manage-kept" role="status">{kept ? 'Saved' : ''}</span>
    </div>
  );
}

const VIEWS = [['papers', 'Papers'], ['boards', 'Boards'], ['lounge', 'Lounge'], ['manage', 'Manage']];
// The project's digs had a tab of their own before its lounge listed
// them: an address or a visit that still names it opens the lounge.
const viewNamed = (name) => (name === 'digs' ? 'lounge' : name);
// The views a project has: all four, less the Boards and the Lounge its
// keeper turned off (shows_boards, shows_lounge).
export const viewsOf = (project) => VIEWS.filter(([v]) => !(v === 'boards' && project?.shows_boards === false) && !(v === 'lounge' && project?.shows_lounge === false));
// What the keeper turned off, said in Manage: "Boards are", "The Lounge
// is", "Boards and the Lounge are"; nothing while both are on.
export const hiddenViews = (project) => {
  const boards = project?.shows_boards === false, lounge = project?.shows_lounge === false;
  return boards && lounge ? 'Boards and the Lounge are' : boards ? 'Boards are' : lounge ? 'The Lounge is' : null;
};

// The desk shows one of its things at a time. The view is kept for
// the visit, so coming back from the viewer or a board lands where you were.
function useView(projectUuid) {
  const key = `papol:project-view:${projectUuid}`;
  const [view, setView] = useState(() => {
    // An address that names a view (the viewer's tip leads to #manage)
    // opens on it.
    const named = viewNamed(window.location.hash.slice(1));
    if (VIEWS.some(([v]) => v === named)) return named;
    try { return viewNamed(sessionStorage.getItem(key)) || 'papers'; } catch { return 'papers'; }
  });
  const choose = (next) => {
    setView(next);
    try { sessionStorage.setItem(key, next); } catch { /* the view lasts until the page is left */ }
  };
  return [VIEWS.some(([v]) => v === view) ? view : 'papers', choose];
}

const pickedKey = (projectUuid) => `papol:project-paper:${projectUuid}`;

// The paper whose brief is open in the Papers tab, kept for the visit like
// the tab. Picking a paper is not a place of its own: the address stays
// the project's, as picking a dig does.
function usePicked(projectUuid) {
  const [picked, setPicked] = useState(() => {
    try { return sessionStorage.getItem(pickedKey(projectUuid)); } catch { return null; }
  });
  const choose = (sha256) => {
    setPicked(sha256);
    try {
      if (sha256) sessionStorage.setItem(pickedKey(projectUuid), sha256);
      else sessionStorage.removeItem(pickedKey(projectUuid));
    } catch { /* the pick lasts until the page is left */ }
  };
  return [picked, choose];
}

// Papers and Boards: each with its count, and the news dot when
// something in it is new since the last visit. The Lounge has the dot and
// no count: it is not a list of things the project holds. Manage, last,
// has neither.
function DeskTabs({ views, view, onView, counts, fresh }) {
  const move = (e) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    const at = views.findIndex(([v]) => v === view);
    const next = views[(at + step + views.length) % views.length][0];
    onView(next);
    e.currentTarget.parentElement.querySelector(`#project-tab-${next}`)?.focus();
  };
  // On a phone the tabs are wider than the page and scroll sideways: the
  // one that is on is brought into the strip, wherever it was chosen from.
  const strip = useRef(null);
  useEffect(() => {
    const nav = strip.current;
    const tab = nav?.querySelector(`#project-tab-${view}`);
    if (!tab || nav.scrollWidth <= nav.clientWidth) return;
    if (tab.offsetLeft < nav.scrollLeft) nav.scrollLeft = tab.offsetLeft;
    else if (tab.offsetLeft + tab.offsetWidth > nav.scrollLeft + nav.clientWidth) nav.scrollLeft = tab.offsetLeft + tab.offsetWidth - nav.clientWidth;
  }, [view]);
  return (
    <nav className="project-tabs" role="tablist" aria-label="Project" ref={strip}>
      {views.map(([v, label]) => (
        <button
          key={v} type="button" role="tab" id={`project-tab-${v}`} aria-controls="project-view"
          aria-selected={view === v} tabIndex={view === v ? 0 : -1}
          aria-label={v in counts ? `${label}, ${fresh[v] ? 'new activity, ' : ''}${counts[v]} total` : v === 'manage' && fresh[v] ? `${label}, someone asks to join` : fresh[v] ? `${label}, new activity` : label}
          className={`project-tab${view === v ? ' is-on' : ''}${v === 'manage' ? ' project-tab-manage' : ''}`}
          onClick={() => onView(v)} onKeyDown={move}
        >
          <span className="project-tab-label">{label}</span>
          {counts[v] > 0 && <span className="project-tab-count project-tab-label" aria-hidden="true">{counts[v]}</span>}
          {fresh[v] && <NewsDot />}
        </button>
      ))}
    </nav>
  );
}

// Each paper is a row of a list, the way a bibliography reads: its title
// and authors, where it appeared, who brought it in, and
// what is unread about it. Picking a row shows the paper's brief: beside
// the list on a wide window, and under the
// row on a narrow one.
function ProjectPapers({ project, currentUser, hasNews, picked, onPick, onChanged, onRead, adder }) {
  const isMe = (user) => user.uuid === currentUser?.uuid;
  const wide = useWide();
  const panes = usePanes(wide);
  const papers = project.papers;
  // Beside the list there is always a brief: the one picked, else the first
  // new paper, else the top one. Under a row it is only the one picked.
  const chosen = papers.find((p) => p.sha256 === picked)
    ?? (wide ? papers.find((p) => p.is_new) ?? papers[0] : null);
  // With no papers yet, the way to add them, and what it will hold.
  if (!project.papers.length) {
    return (
      <section className="project-section project-papers-empty" aria-label="Papers">
        <div className="project-papers-list">
          {adder}
          <p className="project-papers-none">No papers yet. Add one from your nook, or drop PDFs on this page; everyone in the project reads them here.</p>
        </div>
      </section>
    );
  }
  // What is new in each of the paper's digs, by dig.
  const unreadOn = (paper) => Object.fromEntries((project.digs ?? [])
    .filter((d) => d.subject.key === `paper:${paper.sha256}`)
    .map((d) => [d.uuid, Number(d.unread ?? 0)]));
  const brief = (paper) => (
    <PaperBrief
      key={paper.sha256} project={project} paper={paper} currentUser={currentUser} underRow={!wide}
      unread={unreadOn(paper)} onChanged={onChanged} onRead={onRead}
    />
  );
  // The viewer opened from a row's glyph, as the brief's Read opens it.
  const readHere = (href) => (e) => {
    if (!onRead || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onRead(href);
  };
  const move = (e) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!step || !chosen || e.target.closest('input, textarea, [contenteditable]:not([contenteditable="false"])')) return;
    e.preventDefault();
    const at = papers.findIndex((p) => p.sha256 === chosen.sha256);
    const next = papers[Math.max(0, Math.min(papers.length - 1, at + step))];
    onPick(next.sha256);
    e.currentTarget.querySelector(`[data-paper="${next.sha256}"]`)?.focus();
  };
  return (
    <section ref={panes} className={`project-section project-papers-view${wide ? ' is-wide' : ''}`} aria-label="Papers">
      <div className="project-papers-list">
        {adder}
        <ul className="project-papers project-rows" onKeyDown={wide ? move : undefined}>
        {papers.map((paper) => {
          const where = [paper.journal, paper.year].filter(Boolean).join(' · ');
          const selected = chosen?.sha256 === paper.sha256;
          // A narrow window folds the brief away again on a second press.
          const choose = () => onPick(selected && !wide ? null : paper.sha256);
          return (
            <React.Fragment key={paper.sha256}>
              <li
                data-subject={`paper:${paper.sha256}`}
                className={`project-row project-paper${selected ? ' is-selected' : ''}`}
                onClick={(e) => { if (!e.target.closest('a, button, input, textarea')) choose(); }}
              >
                <div className="project-row-text">
                  <div className="project-row-words">
                    <h4 className="project-card-title">
                      <button
                        type="button" className="project-row-open" data-paper={paper.sha256}
                        aria-expanded={wide ? undefined : selected} aria-pressed={wide ? selected : undefined}
                        onClick={choose}
                      >
                        <PaperTitle title={paper.title} />
                      </button>
                    </h4>
                    <p className="project-card-authors">{formatAuthors(paper.authors)}</p>
                  </div>
                  {/* Read it, and add it to my nook, from the row. */}
                  <PaperQuick
                    paper={paper} inNook={Boolean(paper.in_my_nook)} onAdded={onChanged}
                    read={{ href: appPath(annotationViewerPath(project.uuid, paper.sha256)), onClick: readHere(appPath(annotationViewerPath(project.uuid, paper.sha256))) }}
                  />
                </div>
                <span className="project-row-facts">
                  <span className="project-row-cite">{where}</span>
                </span>
                <span className="project-row-end">
                  <FondnessGroup entries={paper.users} of={['member', 'members']} you={currentUser?.uuid} />
                  {/* The dot has a place of its own, there or not, so that the hearts stand in one line down the rows. */}
                  <span className="project-row-dot">{paper.is_new && <NewsDot />}</span>
                </span>
              </li>
              {!wide && selected && <li className="project-paper-open">{brief(paper)}</li>}
            </React.Fragment>
          );
        })}
        </ul>
      </div>
      {wide && chosen && <div key={chosen.sha256} className="project-papers-panel">{brief(chosen)}</div>}
    </section>
  );
}

// Every dig, latest first. Each is a card that opens its dig right there.
export const SUBJECT_WORDS = { paper: 'Paper', card: 'Card', annotation: 'Annotation' };
// How a dig's subject reads over the dig opened in the lounge: a small word for what it is,
// then its name. A dig at a place in a paper is named by the paper, and
// says its page (`place`) on the line with who and when, as a dig does in
// a paper's brief and on its jacket.
function subjectWords(subject) {
  if (subject.kind === 'annotation' && subject.page && subject.paper_title) return { kind: SUBJECT_WORDS.paper, name: subject.paper_title, place: `on page ${subject.page}` };
  return { kind: SUBJECT_WORDS[subject.kind], name: subject.label, place: null };
}

// One dig, opened in the project's lounge (ProjectLounge.jsx): what it is
// about, leading there, then the dig read as a conversation with the box
// to post in.
function ProjectDig({ project, dig: d, currentUser, onTalked, onOpenPaper }) {
  // A card's dig says its card beside who wrote it, "on …", as a mark's
  // dig says its page, in place of a line of its own.
  const card = d.subject.kind === 'card';
  const home = subjectHome(project, d.subject, d.uuid);
  return (
    <>
      {!card && <h3 className="project-talk-subject-line">
        <span className="project-card-kind">{subjectWords(d.subject).kind}</span>
        {d.subject.kind === 'paper' ? (
          <button type="button" className="project-talk-subject-open" onClick={() => onOpenPaper(d.subject.paper_sha256)}>
            <PaperTitle title={d.subject.label} />
          </button>
        ) : subjectHome(project, d.subject, d.uuid)
          ? <a href={appPath(subjectHome(project, d.subject, d.uuid))} data-document={d.subject.kind === 'annotation' || undefined}><PaperTitle title={subjectWords(d.subject).name} /></a>
          : <span><PaperTitle title={subjectWords(d.subject).name} /></span>}
      </h3>}
      <DigThread
        key={d.uuid}
        projectUuid={project.uuid} subject={d.subject.key} label={d.subject.label} dig={d.uuid} currentUser={currentUser} onChanged={onTalked}
        about={card ? (
          <span className="friend-dig-focus is-card">
            {home
              ? <a className="friend-dig-focus-on" href={appPath(home)}>on <PaperTitle title={d.subject.label} /></a>
              : <span className="friend-dig-focus-on">on <PaperTitle title={d.subject.label} /></span>}
          </span>
        ) : subjectWords(d.subject).place && (
          <span className="friend-dig-focus is-page">
            <a className="friend-dig-focus-on" href={appPath(subjectHome(project, d.subject, d.uuid))} data-document>{subjectWords(d.subject).place}</a>
          </span>
        )}
        lead={d.subject.shows && (
          <DigShown paper={project.papers.find((p) => p.sha256 === d.subject.paper_sha256)} shows={d.subject.shows} href={appPath(subjectHome(project, d.subject, d.uuid))} />
        )}
      />
    </>
  );
}

// Where a card's or an annotation's dig subject lives: the board a card is
// on, the viewer at an annotation with the dig open. A paper's is its
// brief, on this page.
function subjectHome(project, subject, dig) {
  if (subject.kind === 'annotation') return annotationViewerPath(project.uuid, subject.paper_sha256, { annotation: subject.annotation_uuid, dig });
  if (subject.board_uuid) return `/boards/${subject.board_uuid}`;
  return null;
}

// Whether the window is wide enough for a list and a dig side by side.
function useWide(query = '(min-width: 1000px)') {
  const [wide, setWide] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setWide(media.matches);
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);
  return wide;
}

// The room a list and what is open beside it have on a wide window: from
// where they start down to the foot of the window, less whatever the page
// keeps under them. Each of the two is held to that height and scrolls on
// its own, so the page itself stays still: a long brief is read to its end
// with the list where it was, and the list is looked through with the
// brief where it was. Kept on the section as `--project-panes-height`; on
// a narrow window there is none, and the page is the one scroller.
function usePanes(wide) {
  const section = useRef(null);
  useLayoutEffect(() => {
    const view = section.current;
    if (!wide || !view) return undefined;
    // The Mac shell scrolls its pane, the web the window.
    const pane = view.closest('.desktop-scroll');
    const measure = () => {
      const scroller = pane ?? document.scrollingElement;
      const top = pane ? pane.getBoundingClientRect().top : 0;
      // A page shorter than its window is stretched to it, and that slack
      // would be counted as kept under the panes: for the measuring the
      // section is padded until the page is surely the longer.
      view.style.paddingBottom = `${scroller.clientHeight}px`;
      const at = view.getBoundingClientRect();
      const above = at.top - top + scroller.scrollTop;
      const below = scroller.scrollHeight - above - at.height;
      view.style.paddingBottom = '';
      const room = Math.max(PANES_LEAST, Math.floor(scroller.clientHeight - above - below));
      view.style.setProperty('--project-panes-height', `${room}px`);
    };
    measure();
    // Measured again on the next frame, not as the page reports its new
    // size: the measuring changes that size, and an observer answered
    // within its own turn is reported as a loop.
    let frame = 0;
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const watch = new ResizeObserver(later);
    watch.observe(view.closest('.project-page') ?? view);
    window.addEventListener('resize', later);
    return () => {
      cancelAnimationFrame(frame);
      watch.disconnect();
      window.removeEventListener('resize', later);
      view.style.removeProperty('--project-panes-height');
    };
  }, [wide]);
  return section;
}
// On a window too short for it, the panes keep this much and the page
// scrolls for the rest.
const PANES_LEAST = 320;

// The project's boards, which every member arranges, as a list read like
// the papers: each board by its name and description. A board picked here
// opens its jacket beside the list on a wide window, under its row on a
// narrow one, and has the address of its
// own; the canvas is the jacket's way in. On a wide window there is always
// a jacket beside the list: the one picked, else the first new board,
// else the latest. The last row makes one more.
function ProjectBoards({ project, board, act, hasNews, onOpenBoard, onOpenCanvas, onChanged, onViewed }) {
  const wide = useWide();
  const panes = usePanes(wide);
  const boards = project.boards ?? [];
  const loaded = useRef(new Set());
  const chosen = boards.find((b) => b.uuid === board)
    ?? (wide ? boards.find((b) => b.is_new) ?? boards[0] : null);
  useEffect(() => {
    if (board && loaded.current.has(board) && chosen?.uuid === board) onViewed(chosen);
  }, [board, chosen?.uuid, chosen?.news_through]);
  // Moving from one board to the next replaces the address, so Back
  // leaves the tab rather than walking through every board looked at.
  const pick = (uuid) => onOpenBoard(uuid, board ? { replace: true } : undefined);
  const jacket = (b) => (
    <BoardJacket
      key={b.uuid}
      boardUuid={b.uuid}
      onOpen={onOpenCanvas}
      hideBack
      held
      onChanged={onChanged}
      onLoaded={() => {
        loaded.current.add(b.uuid);
        if (board === b.uuid) onViewed(b);
      }}
      onDeleted={() => { onChanged(); onOpenBoard(null, { replace: true }); }}
    />
  );
  const move = (e) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!step || !chosen || e.target.closest('input, textarea, [contenteditable]:not([contenteditable="false"])')) return;
    e.preventDefault();
    const at = boards.findIndex((b) => b.uuid === chosen.uuid);
    const next = boards[Math.max(0, Math.min(boards.length - 1, at + step))];
    pick(next.uuid);
    e.currentTarget.querySelector(`[data-board="${next.uuid}"]`)?.focus();
  };
  return (
    <section ref={panes} className={`project-section project-papers-view project-boards-view${wide ? ' is-wide' : ''}`} aria-label="Boards">
      <ul className="project-papers project-boards project-rows" onKeyDown={wide ? move : undefined}>
        {boards.map((b) => {
          const selected = chosen?.uuid === b.uuid;
          // A narrow window folds the jacket away again on a second press.
          const choose = () => (selected && !wide ? onOpenBoard(null, { replace: true }) : pick(b.uuid));
          return (
            <React.Fragment key={b.uuid}>
              <li
                data-subject={`board:${b.uuid}`}
                className={`project-row project-board${selected ? ' is-selected' : ''}`}
                onClick={(e) => { if (!e.target.closest('a, button, input, textarea')) choose(); }}
              >
                <div className="project-row-text">
                  <h4 className="project-card-title">
                    <button
                      type="button" className="project-row-open" data-board={b.uuid}
                      aria-expanded={wide ? undefined : selected} aria-pressed={wide ? selected : undefined}
                      onClick={choose}
                    >
                      {b.name}
                    </button>
                  </h4>
                  {b.description && <p className="project-card-authors project-board-description">{b.description}</p>}
                </div>
                <span className="project-row-end">
                  {b.is_new && <NewsDot />}
                </span>
              </li>
              {!wide && selected && <li className="project-board-open">{jacket(b)}</li>}
            </React.Fragment>
          );
        })}
        <NewBoard project={project} act={act} onMade={(uuid) => pick(uuid)} />
      </ul>
      {wide && chosen && <div key={chosen.uuid} className="project-papers-panel project-boards-panel">{jacket(chosen)}</div>}
    </section>
  );
}

// The last row of the Boards tab: pressed, it takes the new board's name
// in place, and Enter makes it and opens it. Escape, or leaving it empty,
// puts the row back.
function NewBoard({ project, act, onMade }) {
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const stop = () => { setNaming(false); setName(''); };
  const create = async (e) => {
    e.preventDefault();
    const next = name.trim();
    if (!next || busy) return;
    setBusy(true);
    const made = await act(() => createProjectBoard(project.uuid, next));
    setBusy(false);
    if (made) { stop(); onMade(made.uuid); }
  };
  return (
    <li className="project-row project-board-new">
      {naming ? (
        <form className="project-board-new-form" onSubmit={create}>
          <ActionGlyph name="plus" />
          <input
            className="project-board-name" autoFocus value={name} maxLength={200} placeholder="Board name" aria-label="Board name"
            disabled={busy}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => { if (!name.trim()) stop(); }}
            onKeyDown={(e) => { if (e.key === 'Escape') stop(); }}
          />
        </form>
      ) : (
        <button type="button" className="project-board-add" onClick={() => setNaming(true)}>
          <ActionGlyph name="plus" />New board
        </button>
      )}
    </li>
  );
}

// What the project is about, one quiet line in the bar under its name: a
// keeper writes it in place, kept when left, taken back with Escape; the
// whole of a long one shows on pointing at it. With none, a member who is
// not a keeper sees nothing.
function ProjectDescription({ project, onDescribe }) {
  const saved = project.description ?? '';
  const [text, setText] = useState(saved);
  const reverting = useRef(false);
  useEffect(() => setText(saved), [saved]);
  if (!project.is_keeper) return saved ? <p className="project-description" title={saved}>{saved}</p> : null;
  const keep = async () => {
    if (reverting.current) { reverting.current = false; return; }
    if (text.trim() === saved) { setText(saved); return; }
    if (!(await onDescribe(text))) setText(saved);
  };
  return (
    <input
      className="project-description project-description-input" value={text} title={saved || undefined}
      maxLength={appLimits.text.project_description} placeholder="Description" aria-label="Project description"
      onChange={(e) => setText(e.target.value)}
      onBlur={keep}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') { reverting.current = true; setText(saved); e.currentTarget.blur(); }
      }}
    />
  );
}

// The name, which a keeper renames in place: kept when left, taken back
// with Escape. There is no Save.
function ProjectTitle({ project, onRename }) {
  const [name, setName] = useState(project.name);
  const reverting = useRef(false);
  useEffect(() => setName(project.name), [project.name]);
  if (!project.is_keeper) return <h2 className="project-title">{project.name}</h2>;
  const keep = async () => {
    if (reverting.current) { reverting.current = false; return; }
    const next = name.trim();
    if (!next || next === project.name) { setName(project.name); return; }
    if (!(await onRename(next))) setName(project.name);
  };
  return (
    <h2 className="project-title project-title-sizer" data-value={name}>
      <input
        className="project-title-input" value={name} size={1} maxLength={80} aria-label="Project name"
        onChange={(e) => setName(e.target.value)}
        onBlur={keep}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
          if (e.key === 'Escape') { reverting.current = true; setName(project.name); e.currentTarget.blur(); }
        }}
      />
    </h2>
  );
}

export function firstName(user) {
  return (user.display_name || '').split(/\s+/)[0] || user.display_name;
}

export function plural(count, one, many) {
  return `${count} ${count === 1 ? one : many}`;
}
