import React, { useEffect, useMemo, useRef, useState } from 'react';
import { EmptyBody } from './EmptyPlace';
import { paperName } from '../../../shared/paperName.js';
import { plainTitle } from '../../../shared/texTitle.js';
import RowGlyph from './RowGlyph';
import PaperQuick from './PaperQuick';
import ReadGlyph from './ReadGlyph';
import Avatar from './Avatar';
import NewsDot from '../../../shared/ui/NewsDot.jsx';
import BoardJacket from './BoardJacket';
import DigsPlace, { DigsRailRow, useMyDigs } from './DigsPlace';
import { acceptProjectInvitation, annotationViewerPath, createProject, declineProjectInvitation, showInNook } from '../../../shared/api/projects.js';
import { createBoard } from '../../../shared/api/boards.js';
import appLimits from '../../../shared/appLimits.js';
import Effort from './EffortPop';
import Fondness from './Fondness';
import { appPath } from '../base';
import { formatAuthors } from '../paperFormat';
import { Select } from '../../../shared/ui/Select.jsx';
import { byNookColumn, nookCell, nookColumnsFor, nookColumnChosen, rememberNookColumn } from '../nookColumn.js';
import PinButton from './PinButton';
import { deletePaper } from '../../../shared/api/papers.js';
import { confirmAction } from '../../../shared/confirmAction';
import { askEdit } from '../editAsked.js';
import { REMOVE_PAPER_ASK } from '../removePaperAsk.js';
import PaperTitle from '../../../shared/ui/PaperTitle.jsx';
import { InWay } from './Way';
import { readAge, readAgeLabel } from '../readAge';
import { setOpenShelf } from '../openShelf.js';
import { projectsFolded, rememberProjectsFolded } from '../projectsFold.js';
import { useNarrow } from '../useNarrow.js';
import { carryPapers } from '../paperDrag.js';
import { NOTHING_PICKED, papersTaken, pickPaper, togglesPick } from '../paperSelection.js';
import { PaperPlaced, usePaperDrop } from '../usePaperDrop.jsx';
import { barLabel, barMarks, nookRows, projectsOf } from '../projectBar.js';
import { openRow } from '../rowOpen.js';

// The key that picks one more paper: Cmd on a Mac, Ctrl elsewhere.
const MORE_KEY = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? '') ? '⌘' : 'Ctrl';

const added = (at) => {
  const day = new Date(at);
  if (Number.isNaN(day.getTime())) return '';
  const sameYear = day.getFullYear() === new Date().getFullYear();
  return day.toLocaleDateString('en', sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', year: 'numeric' });
};

// Where a paper opens beside the rail, the shelf or board it came from kept
// in front of it (frontend/DESIGN.md, Navigation).
const paperPlace = (sha256, { shelf = null, board = null, marked = false }) =>
  appPath(`${board ? `/board/${board}` : marked ? '/passing' : shelf ? `/shelf/${shelf}` : ''}/paper/${paperName(sha256)}`);


// A paper's bar, inside its handle: its shelf's colour in one whole
// length, then each of its projects' hollow (projectBar.js).
function BarMarks({ marks }) {
  return (
    <span className="bar-marks" aria-hidden="true">
      {(marks.length ? marks : [{ color: undefined, project: false }]).map((mark, i) => (
        <span key={i} className={mark.project ? 'bar-mark is-project' : 'bar-mark'} style={mark.color ? { color: mark.color } : undefined} />
      ))}
    </span>
  );
}

// The glyphs beside a row's pin, drawn as the pin is: a book to read the
// paper, solid and in the accent as Read is on the jacket, a pencil to
// edit its details, a bin to remove it.
// Who else is in a project, inside its card's link, the one way in.
function Faces({ users, max }) {
  return (
    <span className="desk-faces">
      {users.slice(0, max).map((u) => <Avatar key={u.uuid} user={u} className="desk-face" />)}
      {users.length > max && <span className="desk-more">+{users.length - max}</span>}
    </span>
  );
}

// A project or a board begins with only its name, typed in place in the
// rail, and opens at once: a project's members, papers and boards come
// afterwards from inside it; a board lands on the default shelf and moves
// from its jacket. A project also says, as it begins, whether it is
// private (`choosesPrivate`).
function DeskNew({ label, maxLength, create, onCreated, onCancel, choosesPrivate = false }) {
  const [name, setName] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (event) => {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      onCreated(await create(name.trim(), { isPrivate }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <form className="desk-new" onSubmit={submit}>
      <input
        autoFocus
        value={name}
        maxLength={maxLength}
        placeholder={label}
        aria-label={label}
        disabled={busy}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Escape') onCancel(); }}
        onBlur={(e) => { if (!name.trim() && !e.currentTarget.form.contains(e.relatedTarget)) onCancel(); }}
      />
      {choosesPrivate && (
        <label className="project-private-choice">
          <input
            type="checkbox" checked={isPrivate} disabled={busy}
            onChange={(e) => setIsPrivate(e.target.checked)}
            onKeyDown={(e) => { if (e.key === 'Escape') onCancel(); }}
          />
          Private
        </label>
      )}
      {error && <div className="error" role="alert">{error}</div>}
    </form>
  );
}

// Everyone in a project, the member among them and first, so their own face
// is never the one cut off.
const youFirst = (users, me) => [...users.filter((u) => u.uuid === me), ...users.filter((u) => u.uuid !== me)];

// Whether a project's Library is listed in my nook, said from the nook's
// own rail: a small button at the end of the project's row, its eye whole
// while its papers and boards are listed here and struck through while they
// are not. It is
// the choice in the project's Manage (Show in my Nook). The press shows at
// once and is taken back if it could not be kept.
function ProjectShown({ project, onChanged }) {
  const [shown, setShown] = useState(Boolean(project.shows_in_nook));
  const [busy, setBusy] = useState(false);
  useEffect(() => { setShown(Boolean(project.shows_in_nook)); }, [project.shows_in_nook]);
  const label = shown ? `Stop listing ${project.name} in my nook` : `List ${project.name} in my nook`;
  const press = async () => {
    if (busy) return;
    const next = !shown;
    setShown(next);
    setBusy(true);
    try {
      await showInNook(project.uuid, next);
      onChanged?.();
    } catch {
      setShown(!next);
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" className={`desk-project-shown${shown ? ' is-on' : ''}`} aria-pressed={shown} aria-label={label} title={label} onClick={press}>
      <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M1.8 8S4 3.9 8 3.9 14.2 8 14.2 8 12 12.1 8 12.1 1.8 8 1.8 8z" />
        <circle cx="8" cy="8" r="1.9" />
        {!shown && <path d="M3 13 13 3" />}
      </svg>
    </button>
  );
}

// A member's own nook on the web: a rail of places beside the main area.
// The projects a keeper invited the member to, which wait for their
// answer: at the head of Projects in the rail, never folded away, each
// with who asked and the two answers their Inbox has too. Accepted, the
// project opens; Not now takes the card away and tells nobody.
function ProjectInvitations({ invitations, onChanged, onOpenProject }) {
  const [answering, setAnswering] = useState(null);
  const [error, setError] = useState(null);
  const answer = async (project, call, then) => {
    if (answering) return;
    setAnswering(project.uuid);
    setError(null);
    try {
      await call(project.uuid);
      onChanged?.();
      then?.();
    } catch (err) { setError({ uuid: project.uuid, message: err.message }); } finally { setAnswering(null); }
  };
  return (
    <ul className="desk-rail-list desk-invitations" aria-label="Project invitations">
      {invitations.map(({ project, invited_by: by }) => (
        <li key={project.uuid} className="desk-invitation">
          <span className="desk-invitation-head">
            <a className="desk-project-name" href={appPath(`/project/${project.uuid}`)}>{project.name}</a>
          </span>
          <span className="desk-invitation-by">{by.display_name} invites you</span>
          <span className="friend-button">
            <button type="button" className="primary friend-accept" disabled={answering === project.uuid}
              onClick={() => answer(project, acceptProjectInvitation, () => onOpenProject?.(project.uuid))}>Accept</button>
            <button type="button" className="friend-not-now" disabled={answering === project.uuid}
              onClick={() => answer(project, declineProjectInvitation)}>Not now</button>
          </span>
          {error?.uuid === project.uuid && <span className="desk-invitation-error" role="alert">{error.message}</span>}
        </li>
      ))}
    </ul>
  );
}

// Every place in the rail opens in the main area: a project its desk, a
// shelf (or all papers) its papers, a board its jacket; and a paper picked
// from a shelf's papers or a board's jacket its jacket, the shelf or board
// still chosen. Search and tags narrow what the main area shows. Every place
// is a link the app follows without reloading; the papers stay mounted
// behind whatever opens, so Back finds them filtered and scrolled as left.
export default function NookDesk({ nook, adding, reviewing, onSelectBoard, onManage, board: boardAsked = null, shelf: shelfAsked = null, marked: markedAsked = false, digs: digsAsked = false, project = null, renderProject, paper = null, renderPaper, onOpenCanvas, onChanged, onOpenProject }) {
  const board = project ? null : boardAsked;
  const shelf = nook.shelves.some((s) => s.uuid === shelfAsked) ? shelfAsked : null;
  // Passing: what the member read or wrote on that is not in their nook.
  const marked = !project && !board && markedAsked;
  const markedPapers = nook.unkept ?? [];
  // Digs: every dig the member wrote, gathered by the tags in them.
  const digging = !project && !board && !marked && digsAsked;
  const myDigs = useMyDigs();
  const [tag, setTag] = useState(null);
  const [search, setSearch] = useState('');
  // The column heads stick just under the filter bar, whose height changes
  // as its tags wrap.
  const papersRef = useRef(null);
  const filterRef = useRef(null);
  useEffect(() => {
    const filter = filterRef.current;
    if (!filter || typeof ResizeObserver === 'undefined') return undefined;
    let frame = null;
    let measuredHeight = null;
    const observer = new ResizeObserver(([entry]) => {
      const borderBox = Array.isArray(entry.borderBoxSize) ? entry.borderBoxSize[0] : entry.borderBoxSize;
      const height = borderBox?.blockSize ?? filter.getBoundingClientRect().height;
      if (height === measuredHeight) return;
      measuredHeight = height;
      // Writing a style while ResizeObserver is delivering can resize the
      // observed filter again in WebKit. Move the write to the next frame so
      // each delivery remains read-only and cannot form an observer loop.
      if (frame != null) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = null;
        papersRef.current?.style.setProperty('--desk-filter-h', `${height}px`);
      });
    });
    observer.observe(filter);
    return () => {
      observer.disconnect();
      if (frame != null) cancelAnimationFrame(frame);
    };
  }, []);
  const [creatingBoard, setCreatingBoard] = useState(false);
  const [naming, setNaming] = useState(false);
  // On a phone the rail's parts stand in the one column and Projects comes
  // over the papers: its heading folds the list away, and stays folded or
  // open as the member left it (projectsFold.js). Beside the papers on a
  // wide window the list is always there.
  const narrow = useNarrow();
  const [folded, setFolded] = useState(projectsFolded);
  const foldable = narrow && nook.projects?.length > 0;
  const projectsShown = !foldable || !folded;
  const foldProjects = () => { rememberProjectsFolded(!folded); setFolded(!folded); };
  const me = nook.user.uuid;
  // A paper taken by its row's bar and carried to a shelf or a project in
  // the rail (paperDrag.js).
  const [carrying, setCarrying] = useState(null);
  // The papers picked by their bars, which go together when one of them
  // is taken (paperSelection.js). Escape, or a press anywhere but a bar,
  // lets them go; so does their landing somewhere.
  const [selection, setSelection] = useState(NOTHING_PICKED);
  const { dropProps, isOver, notice: placed } = usePaperDrop({ onChanged: () => { setSelection(NOTHING_PICKED); onChanged?.(); } });
  const anyPicked = selection.picked.size > 0;
  useEffect(() => {
    if (!anyPicked) return undefined;
    const letGo = (event) => {
      if (event.type === 'keydown' ? event.key === 'Escape' : !event.target.closest?.('.desk-grip')) setSelection(NOTHING_PICKED);
    };
    document.addEventListener('keydown', letGo);
    document.addEventListener('mousedown', letGo);
    return () => {
      document.removeEventListener('keydown', letGo);
      document.removeEventListener('mousedown', letGo);
    };
  }, [anyPicked]);
  const shelfOf = (uuid) => nook.shelves.find((s) => s.uuid === uuid);

  // The papers the member pinned lead whatever is listed: all their papers,
  // a shelf's, or what a tag or the filter leaves.
  // The papers of the projects the member chose to list in their nook
  // stand with their own (projectBar.js): on no shelf, so under All
  // papers alone.
  const rows = useMemo(() => nookRows(nook), [nook.papers, nook.project_papers]);
  // The last column says one thing of each paper, chosen in its head, and
  // the papers are listed by it (nookColumn.js).
  const columns = useMemo(() => nookColumnsFor(rows), [rows]);
  // What was chosen here stands over what the nook says when it is read
  // again, which may be from before the choice reached Papol.
  const [columnPicked, setColumnPicked] = useState(null);
  const columnAsked = columnPicked ?? nookColumnChosen(nook);
  const column = columns.some((c) => c.value === columnAsked) ? columnAsked : columns[0].value;
  const chooseColumn = (value) => { rememberNookColumn(value); setColumnPicked(value); };
  const papers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((p) =>
      (shelf == null || p.shelf_uuid === shelf) &&
      (tag == null || p.tags.some((t) => t.uuid === tag)) &&
      (!q || [p.title, p.authors, p.journal].some((v) => v && v.toLowerCase().includes(q)))).sort(byNookColumn(column));
  }, [rows, shelf, tag, search, column]);

  // Only a paper the member keeps has a handle, and only one in sight is
  // picked: a paper the filter took away does not go along unseen.
  const kept = useMemo(() => papers.filter((p) => p.kept), [papers]);
  const picked = useMemo(() => new Set(kept.filter((p) => selection.picked.has(p.sha256)).map((p) => p.sha256)), [kept, selection]);

  // The bin on a row: asked first, in the words the jacket's bin asks in,
  // then the paper leaves the nook and the list is read again.
  const [removeError, setRemoveError] = useState(null);
  const removePaper = async (paper) => {
    if (!(await confirmAction(REMOVE_PAPER_ASK, { confirmLabel: 'Remove', destructive: true }))) return;
    setRemoveError(null);
    try {
      await deletePaper(paper.sha256);
    } catch (err) {
      setRemoveError(err?.message || String(err));
      return;
    }
    onChanged?.();
  };

  // The paper open on its jacket, when the member keeps it: its jacket has
  // a handle that is the bar of its row, in the same colours, and carries
  // the paper to a shelf or a project in the rail as the row's does.
  const opened = paper ? rows.find((p) => p.kept && p.sha256.startsWith(paper)) : null;
  const openedShelf = opened && shelfOf(opened.shelf_uuid);
  const jacketHandle = opened && (
    <span
      className="jacket-grip"
      draggable="true"
      title={[barLabel(opened, openedShelf, nook.projects), 'Drag to a shelf or a project'].filter(Boolean).join('\n')}
      onDragStart={(event) => {
        carryPapers(event.dataTransfer, [opened]);
        // It goes under the pointer as its title.
        const name = document.createElement('div');
        name.className = 'desk-carry-count';
        name.textContent = plainTitle(opened.title);
        document.body.append(name);
        event.dataTransfer.setDragImage(name, 12, 12);
        setTimeout(() => name.remove());
      }}
    ><BarMarks marks={barMarks(opened, openedShelf, nook.projects)} /></span>
  );
  // The shelf the open paper is on, as the nook has it: its jacket reads
  // the paper again when a drop moved it.
  const jacketFiled = opened?.shelf_uuid ?? null;

  const chosen = shelfOf(shelf);
  // A paper brought in while a shelf is open starts on it (openShelf.js).
  const shelfOpen = chosen && !(project || board || marked || digging) ? chosen : null;
  useEffect(() => {
    setOpenShelf(shelfOpen);
    return () => setOpenShelf(null);
  }, [shelfOpen?.uuid, shelfOpen?.name]);

  // Inside a project there is no rail: the project takes the whole width,
  // and Papol's mark in the bar over it is the way back to the nook.
  const inProject = Boolean(project);

  return (
    <div className={`nook-desk${reviewing ? ' is-reviewing' : ''}${inProject ? ' is-project' : ''}`}>
      {!inProject && <aside className="desk-rail">
        <div className="desk-rail-body">
          <section className="desk-rail-part" aria-labelledby="desk-projects">
            <div className="desk-rail-head">
              <h3 id="desk-projects">
                {foldable ? (
                  <button type="button" className="desk-fold" aria-expanded={!folded} aria-controls="desk-projects-list" onClick={foldProjects}>
                    <span className="desk-fold-mark" aria-hidden="true"><svg viewBox="0 0 12 12"><path d="M4.5 2.5 8 6l-3.5 3.5" /></svg></span>
                    Projects
                    <span className="desk-count">{nook.projects.length}</span>
                    {folded && nook.projects.some((p) => p.new_count > 0) && <NewsDot />}
                  </button>
                ) : 'Projects'}
              </h3>
              {!naming && <button type="button" className="desk-quiet" onClick={() => setNaming(true)}>New</button>}
            </div>
            {naming && (
              <DeskNew
                label="Project name"
                maxLength={appLimits.text.project_name}
                create={createProject}
                choosesPrivate
                onCreated={(p) => { setNaming(false); onChanged?.(); onOpenProject?.(p.uuid); }}
                onCancel={() => setNaming(false)}
              />
            )}
            {nook.project_invitations?.length > 0 && (
              <ProjectInvitations invitations={nook.project_invitations} onChanged={onChanged} onOpenProject={onOpenProject} />
            )}
            {nook.projects?.length > 0 && projectsShown && (
              <ul className="desk-rail-list" id="desk-projects-list">
                {nook.projects.map((p) => (
                  <li key={p.uuid} className="desk-project-item">
                    <a
                      className={`desk-project${p.uuid === project ? ' is-on' : ''}${isOver({ kind: 'project', uuid: p.uuid }) ? ' is-drop' : ''}`}
                      href={appPath(`/project/${p.uuid}`)}
                      aria-current={p.uuid === project ? 'page' : undefined}
                      {...dropProps({ kind: 'project', uuid: p.uuid, name: p.name })}
                    >
                      {/* The member's own colour for it: what the papers of
                          theirs that it holds wear on their bars. */}
                      <span className="desk-project-name"><span className="desk-dot is-project" style={{ color: p.color }} aria-hidden="true" />{p.name}{p.new_count > 0 && <NewsDot />}</span>
                      <span className="desk-project-foot">
                        <Faces users={youFirst((p.members ?? []).map((m) => m.user), me)} max={4} />
                      </span>
                    </a>
                    <ProjectShown project={p} onChanged={onChanged} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="desk-rail-part" aria-labelledby="desk-shelves">
            <div className="desk-rail-head">
              <h3 id="desk-shelves">Shelves</h3>
              <button type="button" className="desk-quiet" onClick={onManage}>Manage</button>
            </div>
            <ul className="desk-rail-list">
              {[{ uuid: null, name: 'All papers', paper_count: rows.length, is_public: true }, ...nook.shelves].map((s) => {
                const on = !board && !project && !marked && !digging && shelf === s.uuid;
                return (
                  <li key={s.uuid ?? 'all'}>
                    <a
                      className={`desk-row${on ? ' is-on' : ''}${s.uuid && isOver({ kind: 'shelf', uuid: s.uuid }) ? ' is-drop' : ''}`}
                      href={appPath(s.uuid ? `/shelf/${s.uuid}` : '/')}
                      aria-current={on ? 'page' : undefined}
                      {...(s.uuid ? dropProps({ kind: 'shelf', uuid: s.uuid, name: s.name }) : {})}
                    >
                      {/* A shelf wears a bar in its colour, as a project
                          does. All papers is no shelf: it wears sheets
                          one on another. */}
                      {s.uuid ? <span className="desk-dot" style={s.color ? { color: s.color } : undefined} aria-hidden="true" /> : (
                        <svg className="desk-mark" viewBox="0 0 16 16" aria-hidden="true">
                          <rect x="5.5" y="2.5" width="8" height="9" rx="1" />
                          <path d="M3 5v7.5a1 1 0 0 0 1 1h6.5" />
                        </svg>
                      )}
                      <span className="desk-row-name">{s.name}</span>
                      {!s.is_public && (
                        <svg className="desk-lock" viewBox="0 0 16 16" aria-label="Private">
                          <rect x="3.5" y="7" width="9" height="6.5" rx="1.5" />
                          <path d="M5.5 7V5.5a2.5 2.5 0 0 1 5 0V7" />
                        </svg>
                      )}
                      <span className="desk-count">{s.paper_count}</span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>

          {/* Not a shelf: what the member wrote on, wherever it is kept. */}
          <section className="desk-rail-part desk-rail-marked" aria-label="Passing">
            <ul className="desk-rail-list">
              <li>
                <a className={marked ? 'desk-row is-on' : 'desk-row'} href={appPath('/passing')} aria-current={marked ? 'page' : undefined}>
                  <svg className="desk-mark" viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M8 4.2C6.4 3.2 4.2 3 2 3.4v8.8c2.2-.4 4.4-.2 6 .8 1.6-1 3.8-1.2 6-.8V3.4c-2.2-.4-4.4-.2-6 .8z" />
                    <path d="M8 4.2V13" />
                  </svg>
                  <span className="desk-row-name">Passing</span>
                  <span className="desk-count">{markedPapers.length}</span>
                </a>
              </li>
              {/* Nor a shelf: what the member wrote, wherever it lives. */}
              <li><DigsRailRow on={digging} count={myDigs.digs?.length} /></li>
            </ul>
          </section>

          <section className="desk-rail-part" aria-labelledby="desk-boards">
            <div className="desk-rail-head">
              <h3 id="desk-boards">Boards</h3>
              {!creatingBoard && <button type="button" className="desk-quiet" onClick={() => setCreatingBoard(true)}>New</button>}
            </div>
            {creatingBoard && (
              <DeskNew
                label="Board name"
                maxLength={appLimits.text.board_name}
                create={(name) => createBoard({ name })}
                onCreated={(b) => { setCreatingBoard(false); onChanged?.(); onSelectBoard(b.uuid); }}
                onCancel={() => setCreatingBoard(false)}
              />
            )}
            {(nook.boards.length > 0 || nook.project_boards?.length > 0) && (
              <ul className="desk-rail-list">
                {nook.boards.map((b) => (
                  <li key={b.uuid}>
                    <a
                      className={b.uuid === board ? 'desk-row is-on' : 'desk-row'}
                      href={appPath(`/board/${b.uuid}`)}
                      aria-current={b.uuid === board ? 'page' : undefined}
                    >
                      <span className="desk-dot" style={{ color: shelfOf(b.shelf_uuid)?.color }} aria-hidden="true" />
                      <span className="desk-row-name">{b.name}</span>
                      <span className="desk-count">{b.item_count}</span>
                    </a>
                  </li>
                ))}
                {/* The boards of the projects the member chose to list,
                    after their own: under each project's name, in its
                    colour, set in from the member's own. One opens on
                    its jacket here, as the member's own do. */}
                {(nook.projects ?? []).map((p) => {
                  const its = (nook.project_boards ?? []).filter((b) => b.project_uuid === p.uuid);
                  if (!its.length) return null;
                  return (
                    <li key={p.uuid} className="desk-row-group">
                      <a className="desk-row desk-row-group-name" href={appPath(`/project/${p.uuid}`)}>
                        <span className="desk-dot is-project" style={{ color: p.color }} aria-hidden="true" />
                        <span className="desk-row-name">{p.name}</span>
                      </a>
                      <ul className="desk-rail-list" aria-label={`Boards in ${p.name}`}>
                        {its.map((b) => (
                          <li key={b.uuid}>
                            <a
                              className={b.uuid === board ? 'desk-row is-nested is-on' : 'desk-row is-nested'}
                              href={appPath(`/board/${b.uuid}`)}
                              aria-current={b.uuid === board ? 'page' : undefined}
                            >
                              <span className="desk-row-name">{b.name}</span>
                              <span className="desk-count">{b.item_count}</span>
                            </a>
                          </li>
                        ))}
                      </ul>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </aside>}

      {project && <section className="desk-main desk-project-view">{renderProject(project, onChanged)}</section>}
      {!project && paper && <section className="desk-main desk-paper-view">{renderPaper(paper, onChanged, { handle: jacketHandle, filed: jacketFiled })}</section>}
      {board && (
        <section className="desk-main desk-board" hidden={Boolean(paper)}>
          <BoardJacket
            key={board}
            boardUuid={board}
            onOpen={onOpenCanvas}
            paperLink={(p) => paperPlace(p.sha256, { board })}
            hideBack
            held={Boolean(paper)}
            onChanged={onChanged}
            onDeleted={() => { onChanged?.(); onSelectBoard(null); }}
          />
        </section>
      )}
      {marked && (
        <section className="desk-main desk-marked" aria-labelledby="desk-marked" hidden={Boolean(paper)}>
          {!(paper || reviewing) && (
            <InWay><h2 id="desk-marked" className="desk-main-title">Passing<span className="desk-count">{markedPapers.length}</span></h2></InWay>
          )}
          <table className="desk-table">
              <thead>
                <tr>
                  <th scope="col" className="desk-col-title">Title</th>
                  <th scope="col" className="desk-col-effort">Effort</th>
                  <th scope="col" className="desk-col-date">Last read</th>
                </tr>
              </thead>
              {markedPapers.length === 0 ? <EmptyBody columns={3} glyph="document" label="Nothing passing" /> : (
              <tbody>
                {markedPapers.map((p) => (
                  <tr key={p.sha256} className="opens" onClick={openRow}>
                    <td className="desk-col-title">
                      {/* Read it again, and keep it after all. */}
                      <span className="desk-tools">
                        <PaperQuick paper={p} inNook={false} onAdded={onChanged} className="desk-quick" read={{ href: appPath(`/viewer/?pdf=${p.sha256}`) }} />
                      </span>
                      <a className="desk-title" href={paperPlace(p.sha256, { marked: true })}><PaperTitle title={p.title} /></a>
                      <span className="desk-meta">
                        {[formatAuthors(p.authors), p.year].filter(Boolean).join(' · ')}
                        {p.journal && ` · ${p.journal}`}
                      </span>
                    </td>
                    <td className="desk-col-effort"><Effort effort={p.effort} subject={p.sha256} compact /></td>
                    <td className="desk-col-date">{p.effort ? added(p.effort.last_at) : '—'}</td>
                  </tr>
                ))}
              </tbody>
              )}
          </table>
        </section>
      )}
      {digging && (
        <section className="desk-main desk-digs" aria-labelledby="desk-digs" hidden={Boolean(paper)}>
          <DigsPlace digs={myDigs.digs} error={myDigs.error} bare={Boolean(paper || reviewing)} />
        </section>
      )}
      <section ref={papersRef} className="desk-main" aria-labelledby="desk-papers" hidden={Boolean(project || paper || board || marked || digging)}>
        {!(project || paper || board || marked || digging || reviewing) && (
          <InWay><h2 id="desk-papers" className="desk-main-title">{chosen ? chosen.name : 'Papers'}<span className="desk-count">{papers.length}</span></h2></InWay>
        )}
        <div ref={filterRef} className="desk-filter">
          {rows.length > 0 && (
            <input
              type="search"
              className="desk-search"
              value={search}
              placeholder="Filter papers"
              aria-label="Filter papers"
              onChange={(e) => setSearch(e.target.value)}
            />
          )}
          <div className="desk-chips">
            {nook.tags.length > 0 && (
              <div className="desk-tags" role="group" aria-label="Tags">
                {nook.tags.map((t) => (
                  <button key={t.uuid} type="button" className={tag === t.uuid ? 'desk-tag is-on' : 'desk-tag'} aria-pressed={tag === t.uuid} onClick={() => setTag(tag === t.uuid ? null : t.uuid)}>
                    <span aria-hidden="true">#</span>{t.name}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="desk-actions">{adding}</div>
        </div>
        {removeError && <div className="error" role="alert">{removeError}</div>}
        {rows.length > 0 && (
          <table className={papers.length ? 'desk-table' : 'desk-table is-empty'}>
            <thead>
              <tr>
                <th scope="col" className="desk-col-title">Title</th>
                <th scope="col" className="desk-col-effort">Effort</th>
                <th scope="col" className="desk-col-date is-chosen" aria-sort="descending">
                  <Select value={column} options={columns} onChange={chooseColumn} buttonClassName="desk-col-pick" listClassName="desk-col-list" aria-label="Sort by" />
                </th>
              </tr>
            </thead>
            <tbody>
              {papers.map((paper) => {
                // The bar wears the shelf of a paper the member keeps, then
                // the colour of each of their projects that holds it.
                const itsShelf = shelfOf(paper.shelf_uuid);
                const where = barLabel(paper, itsShelf, nook.projects);
                const marks = barMarks(paper, itsShelf, nook.projects);
                return (
                <tr
                  key={paper.sha256}
                  className={['opens', readAge(paper.effort) && `read-age-${readAge(paper.effort)}`, paper.pinned && 'is-pinned', !paper.kept && 'is-project', carrying?.has(paper.sha256) && 'is-carried', picked.has(paper.sha256) && 'is-picked'].filter(Boolean).join(' ')}
                  title={readAgeLabel(paper.effort)}
                  onClick={openRow}
                >
                  <td className="desk-col-title">
                    {/* The row's bar is its handle: taken there, a paper
                        the member keeps goes to a shelf or a project in
                        the rail. A project's paper they do not keep stays. */}
                    {paper.kept ? <span
                      className="desk-grip"
                      draggable="true"
                      role="checkbox"
                      aria-checked={picked.has(paper.sha256)}
                      aria-label={`Select ${plainTitle(paper.title)}`}
                      title={[where, 'Drag to a shelf or a project', `Click to select, ${MORE_KEY}-click to select more`].filter(Boolean).join('\n')}
                      onClick={(event) => {
                        // Shift pressed on a row would mark its words too.
                        if (event.shiftKey) window.getSelection()?.removeAllRanges();
                        setSelection((now) => pickPaper(
                          { ...now, picked },
                          paper.sha256,
                          { toggle: togglesPick(event), range: event.shiftKey },
                          kept.map((p) => p.sha256),
                        ));
                      }}
                      onDragStart={(event) => {
                        const taken = papersTaken(picked, paper, kept);
                        carryPapers(event.dataTransfer, taken);
                        if (taken.length > 1) {
                          // Several go as a count; one goes as its row.
                          const count = document.createElement('div');
                          count.className = 'desk-carry-count';
                          count.textContent = `${taken.length} papers`;
                          document.body.append(count);
                          event.dataTransfer.setDragImage(count, 12, 12);
                          setTimeout(() => count.remove());
                        } else {
                          const row = event.currentTarget.closest('tr');
                          const box = row.getBoundingClientRect();
                          event.dataTransfer.setDragImage(row, event.clientX - box.left, event.clientY - box.top);
                        }
                        setCarrying(new Set(taken.map((p) => p.sha256)));
                      }}
                      onDragEnd={() => setCarrying(null)}
                    ><BarMarks marks={marks} /></span> : <span className="desk-bar-tip" title={where}><BarMarks marks={marks} /></span>}
                    {/* What can be done with a paper the member keeps, at the
                        end of its row: read it, say how fond of it they
                        are, edit its details, remove it, pin it. The pin
                        of a pinned paper and the heart of one they said
                        their fondness of stay; the rest are there under
                        the pointer or with focus. */}
                    {paper.kept && (
                      <span className="desk-tools">
                        <ReadGlyph paper={paper} className="desk-tool" href={appPath(`/viewer/?pdf=${paper.sha256}`)} />
                        <a className="desk-tool" href={paperPlace(paper.sha256, { shelf })} aria-label={`Edit details of ${plainTitle(paper.title)}`} title="Edit details" onClick={() => askEdit(paper.sha256)}><RowGlyph name="edit" /></a>
                        <button type="button" className="desk-tool is-danger" aria-label={`Remove ${plainTitle(paper.title)} from my nook`} title="Remove this paper from my nook — my annotations go with it" onClick={() => removePaper(paper)}><RowGlyph name="remove" /></button>
                        {/* How fond the member is of it: its glyph stays
                            once they have said, as a pin that is on does. */}
                        <Fondness sha256={paper.sha256} fondness={paper.fondness} className="desk-fondness" size={16} onChanged={onChanged} />
                        <PinButton sha256={paper.sha256} pinned={Boolean(paper.pinned)} className="desk-pin" onChanged={onChanged} />
                      </span>
                    )}
                    {/* A project's paper they do not keep: read it, with
                        its project on, and add it to their nook. */}
                    {!paper.kept && (
                      <span className="desk-tools">
                        <PaperQuick
                          paper={paper} inNook={false} onAdded={onChanged} className="desk-quick"
                          read={{ href: appPath(projectsOf(paper, nook.projects)[0] ? annotationViewerPath(projectsOf(paper, nook.projects)[0].uuid, paper.sha256) : `/viewer/?pdf=${paper.sha256}`) }}
                        />
                      </span>
                    )}
                    <a
                      className="desk-title"
                      href={paperPlace(paper.sha256, { shelf })}
                    ><PaperTitle title={paper.title} /></a>
                    <span className="desk-meta">
                      {[formatAuthors(paper.authors), paper.year].filter(Boolean).join(' · ')}
                      {paper.journal && ` · ${paper.journal}`}
                    </span>
                    {/* Why a paper the member does not keep is here. */}
                    {!paper.kept && (
                      <span className="desk-row-projects">
                        {projectsOf(paper, nook.projects).map((p) => (
                          <a key={p.uuid} className="desk-row-project" href={appPath(`/project/${p.uuid}`)}>{p.name}</a>
                        ))}
                      </span>
                    )}
                    {paper.tags.length > 0 && (
                      <span className="desk-row-tags">
                        {paper.tags.map((t) => (
                          <button key={t.uuid} type="button" className={tag === t.uuid ? 'desk-row-tag is-on' : 'desk-row-tag'} aria-pressed={tag === t.uuid} onClick={() => setTag(tag === t.uuid ? null : t.uuid)}>
                            <span aria-hidden="true">#</span>{t.name}
                          </button>
                        ))}
                      </span>
                    )}
                  </td>
                  <td className="desk-col-effort"><Effort effort={paper.effort} subject={paper.sha256} compact /></td>
                  <td className="desk-col-date">{nookCell(paper, column)}</td>
                </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
      <PaperPlaced notice={placed} />
    </div>
  );
}
