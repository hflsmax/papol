import React, { useCallback, useEffect, useRef, useState } from 'react';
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
  choosePreferences, describeProject, markProjectItemRead, markProjectRead, renameProject, revokeInvitation, setKeeper, showBoards, showInLounge, showLounge, showInNook, showPrivateShelf, withdrawInvitation,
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
import PaperBrief, { PaperTakeOut, PaperWays } from './PaperBrief';
import BoardJacket from './BoardJacket';
import { keep, kept } from '../lastMember';
import ProjectAddPapers, { ArrivingPapers } from './ProjectAddPapers';
import ProjectLounge from './ProjectLounge';
import PaperQuick from './PaperQuick';
import DiscText from './DiscText.jsx';
import { digsInBrief, paperLastActive, paperOrder, papersBy, withStarted } from '../projectLounge.js';
import { addPaperToProject } from '../../../shared/api/projects.js';
import { getNook } from '../../../shared/api/people.js';
import { carriesFiles, isPdfFile } from '../../../shared/fileDrop.js';
import { droppedFolder } from '../agentFolder.js';
import { addPdfToProject } from '../projectDrop.js';
import { sendProjectAids } from '../shelfAids.js';
import { PaperPlaced } from '../usePaperDrop.jsx';
import { setDropTarget } from '../dropTarget.js';
import { useRowStays } from '../rowStays.js';
import { oncePerReturn } from '../../../shared/onReturn.js';

// Where the date a project's Library shows is kept: added, or last active.
const DATE_BY = 'papol:project-date';
const ORDER_BY = 'papol:project-order';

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
  const railed = useWide('(min-width: 761px)') && !DESKTOP;
  // Asked for from the rail: a new board's name, and the box that invites.
  const [namingBoard, setNamingBoard] = useState(0);
  const [inviting, setInviting] = useState(0);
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
    const refresh = oncePerReturn(() => {
      if (document.visibilityState !== 'visible') return;
      getProject(projectUuid).then((next) => { if (active) setProject(show(next)); }).catch(() => {});
    });
    // While it is the window in use, it is also read again every minute:
    // a window left open behind another asks nothing until it is come back to.
    const timer = window.setInterval(() => { if (document.hasFocus()) refresh(); }, 60_000);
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
      // Its name, its colour, who is in it: the lists that show the
      // project elsewhere are told.
      onChanged?.();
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
        sendProjectAids(next, sha256);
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
  const reload = () => getProject(project.uuid).then((next) => { setProject(show(next)); onChanged?.(); });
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
  const anyNews = newPapers || boards.some((b) => b.is_new) || newTalk || newThreads;
  // The Library says no number: its rows are there to be seen.
  const counts = { boards: boards.length };
  // The Mac's window has a sidebar of its own, and a phone has no room
  // beside the page: there the views are a strip over it.
  const tabs = project.is_member && !railed && (
    <div className="project-tabs-row">
      <DeskTabs views={views} view={view} onView={setView} counts={counts} fresh={fresh} />
      {anyNews ? (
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
  // On the web a project is laid out as the nook is: a rail that says
  // what it holds (its lounge and papers, its boards by name, its people)
  // beside the one of them that is open.
  const rail = project.is_member && railed && (
    <ProjectRail
      project={project} currentUser={currentUser} views={views} view={view} board={board} counts={counts} fresh={fresh}
      onView={setView} act={act}
      onOpenBoard={(uuid) => { chooseView('boards'); onOpenBoard(uuid, board ? { replace: true } : undefined); }}
      onNewBoard={() => { setView('boards'); setNamingBoard((n) => n + 1); }}
      onInvite={() => { setView('manage'); setInviting((n) => n + 1); }}
    />
  );
  // Over the page, the one switch between the project's two lists: what
  // is said in it and what it holds.
  const switcher = rail && (
    <div className={`project-switch-row${view === 'papers' ? ' has-add' : ''}`}>
      <DeskSwitch views={views} view={view} onView={setView} counts={counts} fresh={fresh} />
      {anyNews && (
        <button type="button" className="desk-quiet project-mark-all" disabled={markingAll} aria-busy={markingAll}
          title="Clear every news dot in this project" onClick={markAll}>
          {markingAll ? 'Marking as seen…' : 'Mark all as seen'}
        </button>
      )}
    </div>
  );
  const seats = project.is_member && railed ? null : project.is_member ? (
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
            <DiscText>{`+${people.length - 5}`}</DiscText>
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
    <div className={`project-page${project.is_member ? ' is-desk' : ''}${rail ? ' has-rail' : ''}`}>
      {rail}
      <div className="project-main">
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
      {switcher}
      {notice && <div className="error" role="alert">{notice}</div>}
      {readStatus && <span className="visually-hidden" role="status">{readStatus}</span>}

      <div className="project-desk" role={railed ? 'region' : 'tabpanel'} id="project-view" aria-labelledby={`project-tab-${view}`}>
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
            onReadDig={(d) => { void readItem('dig', d.uuid, d.news_through); }}
            adder={(
              <>
                <ProjectAddPapers
                  project={project} currentUser={currentUser}
                  onAdd={async (sha256) => {
                    const next = await act(() => addPaperToProject(project.uuid, sha256));
                    sendProjectAids(next, sha256);
                    return Boolean(next);
                  }}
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
            project={project} board={board} act={act} hasNews={hasNews} naming={namingBoard}
            onOpenBoard={onOpenBoard} onOpenCanvas={onOpenCanvas} onChanged={talked}
            onViewed={(b) => { if (b?.is_new) void readItem('board', b.uuid, b.news_through); }}
          />
        )}
        {view === 'manage' && (
          <ProjectManage
            project={project} currentUser={currentUser} act={act} inviting={inviting} asksInRail={railed}
            onRename={(name) => act(() => renameProject(project.uuid, name))}
            onDescribe={(text) => act(() => describeProject(project.uuid, text))}
            onLeft={onLeft}
            onDeleted={() => onLeft?.()}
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
            renderPaperWays={(sha256) => {
              const opened = project.papers.find((x) => x.sha256 === sha256);
              return opened && (
                <PaperWays
                  key={sha256} project={project} paper={opened} currentUser={currentUser} inLounge className="room-ways"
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
function ProjectManage({ project, currentUser, act, inviting = 0, asksInRail = false, onRename, onDescribe, onLeft, onDeleted }) {
  const keeper = project.is_keeper;
  // Invite, pressed in the rail, puts the caret in the box that invites.
  const page = useRef(null);
  useEffect(() => {
    if (!inviting) return;
    const field = page.current?.querySelector('.project-add-field');
    field?.scrollIntoView({ block: 'center' });
    field?.focus({ preventScroll: true });
  }, [inviting]);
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
    <div className="project-manage" ref={page}>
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
        {/* What the project has, its keeper's to choose and both on to
            begin with: off, the tab is gone for every member, and what it
            held is kept for when it is turned on again. */}
        {keeper && (
          <>
            <label className="project-manage-choice project-manage-shows">
              <input
                type="checkbox" checked={project.shows_boards !== false}
                onChange={(event) => act(() => showBoards(project.uuid, event.target.checked))}
              />
              <strong>Show Boards</strong>
            </label>
            <label className="project-manage-choice">
              <input
                type="checkbox" checked={project.shows_lounge !== false}
                onChange={(event) => act(() => showLounge(project.uuid, event.target.checked))}
              />
              <strong>Show Lounge</strong>
            </label>
          </>
        )}
      </section>
      <section className="project-manage-section" aria-labelledby="project-manage-members">
        {/* Beside a rail, whoever asks to join is answered there. */}
        {keeper && project.asks?.length > 0 && !asksInRail && <Asks project={project} act={act} />}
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

// The papers a project holds are its library: the view is named for it.
// (Its key stays `papers`.)
const VIEWS = [['papers', 'Library'], ['boards', 'Boards'], ['lounge', 'Lounge'], ['manage', 'Manage']];
// The project's digs had a tab of their own before its lounge listed
// them: an address or a visit that still names it opens the lounge.
const viewNamed = (name) => (name === 'digs' ? 'lounge' : name);
// The views a project has: all four, less the Boards and the Lounge its
// keeper turned off (shows_boards, shows_lounge).
export const viewsOf = (project) => VIEWS.filter(([v]) => !(v === 'boards' && project?.shows_boards === false) && !(v === 'lounge' && project?.shows_lounge === false));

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

// A project's rail on the web, the nook's own (NookDesk.jsx): its boards
// by name, as a nook lists its own; its people, with whoever asks to join
// on the card an invitation is in the nook, answered where it is read;
// and Manage last. Its lounge and its library are not here: they are the
// two halves of the switch over the page (DeskSwitch). What chooses a
// view keeps the id its tab has where there is no rail (DeskTabs).
const RAIL_MARKS = {
  lounge: <svg className="desk-mark project-rail-mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 4h8A2.500 2.500 0 0 1 16 6.500v4a2.500 2.500 0 0 1-2.500 2.500H9l-3.500 3v-3A2.500 2.500 0 0 1 3 10.500v-4A2.500 2.500 0 0 1 5.500 4Z" /><path d="M18.500 9.500A2.500 2.500 0 0 1 21 12v4a2.500 2.500 0 0 1-2.500 2.500v2.500l-3-2.500h-3.200a2.500 2.500 0 0 1-2.200-1.300" /></svg>,
  papers: <svg className="desk-mark" viewBox="0 0 16 16" aria-hidden="true"><rect x="5.5" y="2.5" width="8" height="9" rx="1" /><path d="M3 5v7.5a1 1 0 0 0 1 1h6.5" /></svg>,
  manage: <svg className="desk-mark" viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 5h6M11.500 5h2M2.500 11h2M7.500 11h6" /><circle cx="10" cy="5" r="1.500" /><circle cx="6" cy="11" r="1.500" /></svg>,
};
function ProjectRail({ project, currentUser, views, view, board, counts, fresh, onView, onOpenBoard, onNewBoard, onInvite, act }) {
  const has = (name) => views.some(([v]) => v === name);
  const [answering, setAnswering] = useState(null);
  const answer = async (user, call) => {
    if (answering) return;
    setAnswering(user.uuid);
    try { await act(() => call(project.uuid, user.uuid)); } finally { setAnswering(null); }
  };
  const row = (v, label) => (
    <li key={v}>
      <button
        type="button" id={`project-tab-${v}`} className={`desk-row project-tab${view === v ? ' is-on' : ''}`}
        aria-current={view === v ? 'page' : undefined} aria-controls="project-view"
        aria-label={v in counts ? `${label}, ${fresh[v] ? 'new activity, ' : ''}${counts[v]} total` : fresh[v] ? `${label}, new activity` : label}
        onClick={() => onView(v)}
      >
        {RAIL_MARKS[v]}
        <span className="desk-row-name">{label}{fresh[v] && v !== 'manage' && <NewsDot />}</span>
        {counts[v] > 0 && <span className="desk-count" aria-hidden="true">{counts[v]}</span>}
      </button>
    </li>
  );
  const boards = project.boards ?? [];
  return (
    <aside className="desk-rail project-rail">
      <nav className="desk-rail-body project-tabs" aria-label="Project">
        {has('boards') && (
          <section className="desk-rail-part" aria-labelledby="project-tab-boards">
            <div className="desk-rail-head">
              <h3>
                <button
                  type="button" id="project-tab-boards" className={`project-rail-heading${view === 'boards' && !board ? ' is-on' : ''}`}
                  aria-controls="project-view" aria-current={view === 'boards' && !board ? 'page' : undefined}
                  aria-label={`Boards, ${fresh.boards ? 'new activity, ' : ''}${counts.boards} total`}
                  onClick={() => onView('boards')}
                >
                  Boards
                </button>
              </h3>
              <button type="button" className="desk-quiet" onClick={onNewBoard}>New</button>
            </div>
            {boards.length > 0 && (
              <ul className="desk-rail-list">
                {boards.map((b) => (
                  <li key={b.uuid}>
                    <button
                      type="button" className={`desk-row${board === b.uuid ? ' is-on' : ''}`} data-rail-board={b.uuid}
                      aria-current={board === b.uuid ? 'page' : undefined} onClick={() => onOpenBoard(b.uuid)}
                    >
                      <span className="desk-dot is-project" style={project.color ? { color: project.color } : undefined} aria-hidden="true" />
                      <span className="desk-row-name">{b.name}{b.is_new && <NewsDot />}</span>
                      {b.item_count > 0 && <span className="desk-count">{b.item_count}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        <section className="desk-rail-part" aria-labelledby="project-rail-members">
          <div className="desk-rail-head">
            <h3 id="project-rail-members">Members</h3>
            {project.is_keeper && <button type="button" className="desk-quiet" onClick={onInvite}>Invite</button>}
          </div>
          {project.is_keeper && project.asks?.length > 0 && (
            <ul className="desk-rail-list desk-invitations" aria-label="Asking to join">
              {project.asks.map(({ user }) => (
                <li key={user.uuid} className="desk-invitation project-rail-ask">
                  <span className="desk-invitation-head">
                    <a className="desk-project-name" href={appPath(`/u/${user.uuid}`)}>{user.display_name}</a>
                  </span>
                  <span className="desk-invitation-by">{['Asks to join', user.affiliation].filter(Boolean).join(' · ')}</span>
                  <span className="friend-button">
                    <button type="button" className="primary friend-accept" disabled={answering === user.uuid} onClick={() => answer(user, acceptAsk)}>Accept</button>
                    <button type="button" className="friend-not-now" disabled={answering === user.uuid} onClick={() => answer(user, declineAsk)}>Not now</button>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <ul className="desk-rail-list">
            {project.members.map(({ user, is_keeper: keeper }) => (
              <li key={user.uuid}>
                <a className="desk-row project-rail-member" href={appPath(`/u/${user.uuid}`)}>
                  <Avatar user={user} className="desk-face" />
                  <span className="desk-row-name">{user.uuid === currentUser?.uuid ? 'You' : user.display_name}</span>
                  {keeper && <span className="desk-count">Keeper</span>}
                </a>
              </li>
            ))}
          </ul>
        </section>
        <section className="desk-rail-part desk-rail-marked" aria-label="Manage">
          <ul className="desk-rail-list">{row('manage', 'Manage')}</ul>
        </section>
      </nav>
    </aside>
  );
}

// The switch between a project's library and its lounge, over the page
// beside a rail: two halves of one control, the Library first as it is
// what a project opens on, the one that is on filled, each with the news
// dot when something in it is new. The Mac's own switch between My nook and
// Lounge is the same control (DesktopChrome.jsx).
function DeskSwitch({ views, view, onView, counts, fresh }) {
  const halves = [['papers', 'Library'], ['lounge', 'Lounge']].filter(([v]) => views.some(([name]) => name === v));
  if (halves.length < 2) return <span className="project-switch" />;
  return (
    <div className="project-switch" role="group" aria-label="Project">
      {halves.map(([v, label]) => (
        <button
          key={v} type="button" id={`project-tab-${v}`} className={`project-switch-half${view === v ? ' is-on' : ''}`}
          aria-pressed={view === v} aria-controls="project-view"
          aria-label={fresh[v] ? `${label}, new activity` : label}
          onClick={() => onView(v)}
        >
          {label}
          {fresh[v] && <NewsDot />}
        </button>
      ))}
    </div>
  );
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

// The project's papers as the nook lists its own: a table, a paper a
// row, with its title, who wrote it and where it appeared, how many digs
// it has in the project, how fond its members are of it, and who brought
// it in and when. Pressing a row unfolds the paper's brief under it, as a
// row of the project's lounge unfolds, and pressing it again folds it.
function ProjectPapers({ project, currentUser, hasNews, picked, onPick, onChanged, onRead, onReadDig, adder }) {
  const papers = project.papers;
  // An open brief shows the paper's digs, so they are read, as they are
  // unfolded under its row in the lounge, and read again as more is
  // written in them while the brief is open.
  const briefed = papers.some((p) => p.sha256 === picked) ? digsInBrief(project, picked).filter((d) => d.is_new) : [];
  const unreadBriefed = briefed.map((d) => `${d.uuid}:${d.news_through}`).join(' ');
  useEffect(() => {
    for (const d of briefed) onReadDig?.(d);
  }, [unreadBriefed]);
  const chosen = papers.find((p) => p.sha256 === picked) ?? null;
  // A row pressed stays where it is as the brief unfolded above it folds.
  const keepRow = useRowStays(chosen?.sha256 ?? '');
  // Which date the table's last column says, kept from one visit to the next.
  const [dateBy, setDateBy] = useState(() => {
    try { return localStorage.getItem(DATE_BY) === 'added' ? 'added' : 'active'; } catch { return 'active'; }
  });
  // What the papers are listed by, kept as the date is: that date, or
  // the digs or the fondness, chosen at their headings and given back to
  // the date by the heading pressed again or by the date's own.
  const [orderBy, setOrderBy] = useState(() => {
    try { return paperOrder(localStorage.getItem(ORDER_BY)); } catch { return 'date'; }
  });
  const chooseOrder = (next) => {
    setOrderBy(next);
    try { localStorage.setItem(ORDER_BY, next); } catch { /* not kept */ }
  };
  const chooseDate = (next) => {
    setDateBy(next);
    chooseOrder('date');
    try { localStorage.setItem(DATE_BY, next); } catch { /* not kept */ }
  };
  const orderHead = (value, label) => (
    <span>
      <button
        type="button" className={`project-table-order${orderBy === value ? ' is-chosen' : ''}`} aria-pressed={orderBy === value}
        aria-label={`Sort by ${label.toLowerCase()}`} onClick={() => chooseOrder(orderBy === value ? 'date' : value)}
      >{label}</button>
    </span>
  );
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
  // The viewer opened from a row's glyph, as the brief's Read opens it.
  const readHere = (href) => (e) => {
    if (!onRead || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onRead(href);
  };
  return (
    <section className="project-section project-papers-view" aria-label="Papers">
      <div className="project-papers-list">
        {adder}
        <div className="project-table">
        <div className="project-table-head">
          <span>Title</span>{orderHead('digs', 'Digs')}{orderHead('fondness', 'Fondness')}
          {/* One column of dates, and the reader says which. */}
          <select
            className={`project-table-date${orderBy === 'date' ? ' is-chosen' : ''}`} aria-label="Date shown" value={dateBy}
            onChange={(e) => chooseDate(e.target.value)} onClick={() => chooseOrder('date')}
          >
            <option value="added">Added</option>
            <option value="active">Last active</option>
          </select>
        </div>
        <ul className="project-papers project-rows" onClickCapture={keepRow}>
        {papersBy(project, dateBy, orderBy).map((paper) => {
          const where = [formatAuthors(paper.authors), paper.year, paper.journal].filter(Boolean).join(' · ');
          const selected = chosen?.sha256 === paper.sha256;
          const whys = (paper.users ?? []).filter((entry) => entry.thought);
          const choose = () => onPick(selected ? null : paper.sha256);
          const digs = digsInBrief(project, paper.sha256).length;
          const dated = dateBy === 'active' ? paperLastActive(project, paper) : paper.added_at;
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
                        aria-expanded={selected} onClick={choose}
                      >
                        <PaperTitle title={paper.title} />
                        {paper.is_new && <NewsDot />}
                      </button>
                    </h4>
                    <p className="project-card-authors">{where}</p>
                  </div>
                  {/* Read it, keep it or go to my copy, and say how fond I am
                      of it, from the row; unfolded, the row keeps its glyphs
                      and adds the bin that takes the paper out. */}
                  <PaperQuick
                    paper={paper} inNook={Boolean(paper.in_my_nook)} fondness={paper.fondness ?? null} onAdded={onChanged} onChanged={onChanged}
                    read={{ href: appPath(annotationViewerPath(project.uuid, paper.sha256)), onClick: readHere(appPath(annotationViewerPath(project.uuid, paper.sha256))) }}
                  >
                    {selected && <PaperTakeOut project={project} paper={paper} currentUser={currentUser} onChanged={onChanged} />}
                  </PaperQuick>
                </div>
                <span className="project-row-digs" aria-label={digs ? plural(digs, 'dig', 'digs') : undefined}>{digs || ''}</span>
                <span className="project-row-end">
                  <FondnessGroup entries={paper.users} of={['member', 'members']} you={currentUser?.uuid} faces />
                </span>
                <span className="project-row-added">
                  {dateBy === 'added' && paper.added_by && <Face user={paper.added_by} />}
                  <time dateTime={dated} title={when(dated, { time: true })}>{when(dated)}</time>
                </span>
                {/* Unfolded, why the paper matters to each member who said so. */}
                {selected && whys.length > 0 && (
                  <ul className="project-row-whys" aria-label="Why it matters">
                    {whys.map((entry) => (
                      <li key={entry.user.uuid}>
                        <Face user={entry.user} />
                        <span className="project-row-why"><span className="project-row-why-who">{entry.user.uuid === currentUser?.uuid ? 'You' : entry.user.display_name}</span> {entry.thought}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
              {selected && (
                <li className="project-paper-open">
                  <PaperBrief
                    key={paper.sha256} project={project} paper={paper} currentUser={currentUser}
                    unread={unreadOn(paper)} onChanged={onChanged} onRead={onRead}
                  />
                </li>
              )}
            </React.Fragment>
          );
        })}
        </ul>
        </div>
      </div>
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

// The project's boards, which every member arranges, as a table read like
// the papers: each board by its name and description, and how many cards
// it holds. A board picked here, or by its name in
// the rail, unfolds its jacket under its row and has an address of its
// own; the canvas is the jacket's way in. The last row makes one more.
function ProjectBoards({ project, board, act, hasNews, naming, onOpenBoard, onOpenCanvas, onChanged, onViewed }) {
  const boards = project.boards ?? [];
  const loaded = useRef(new Set());
  const chosen = boards.find((b) => b.uuid === board) ?? null;
  // A row pressed stays where it is as the jacket unfolded above it folds.
  const keepRow = useRowStays(chosen?.uuid ?? '');
  useEffect(() => {
    if (board && loaded.current.has(board) && chosen?.uuid === board) onViewed(chosen);
  }, [board, chosen?.uuid, chosen?.news_through]);
  // Moving from one board to the next replaces the address, so Back
  // leaves the tab rather than walking through every board looked at.
  const pick = (uuid) => onOpenBoard(uuid, board ? { replace: true } : undefined);
  return (
    <section className="project-section project-papers-view project-boards-view" aria-label="Boards">
      <div className="project-table">
      <div className="project-table-head is-boards" aria-hidden="true">
        <span>Title</span><span>Cards</span>
      </div>
      <ul className="project-papers project-boards project-rows" onClickCapture={keepRow}>
        {boards.map((b) => {
          const selected = chosen?.uuid === b.uuid;
          const choose = () => (selected ? onOpenBoard(null, { replace: true }) : pick(b.uuid));
          return (
            <React.Fragment key={b.uuid}>
              <li
                data-subject={`board:${b.uuid}`}
                className={`project-row project-board${selected ? ' is-selected' : ''}`}
                onClick={(e) => { if (!e.target.closest('a, button, input, textarea')) choose(); }}
              >
                <div className="project-row-text">
                  <div className="project-row-words">
                    <h4 className="project-card-title">
                      <button
                        type="button" className="project-row-open" data-board={b.uuid}
                        aria-expanded={selected} onClick={choose}
                      >
                        {b.name}
                        {b.is_new && <NewsDot />}
                      </button>
                    </h4>
                    {b.description && <p className="project-card-authors project-board-description">{b.description}</p>}
                  </div>
                </div>
                <span className="project-row-digs">{b.item_count || ''}</span>
              </li>
              {selected && (
                <li className="project-board-open">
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
                </li>
              )}
            </React.Fragment>
          );
        })}
        <NewBoard project={project} act={act} asked={naming} onMade={(uuid) => pick(uuid)} />
      </ul>
      </div>
    </section>
  );
}

// The last row of the Boards tab: pressed, it takes the new board's name
// in place, and Enter makes it and opens it. Escape, or leaving it empty,
// puts the row back.
function NewBoard({ project, act, asked = 0, onMade }) {
  const [naming, setNaming] = useState(false);
  // New, pressed in the rail, asks for the name here.
  useEffect(() => { if (asked) setNaming(true); }, [asked]);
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
