import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Working } from '../../../shared/ui/Waiting.js';
import { getNook } from '../../../shared/api/people.js';
import PaperUpload from './PaperUpload';
import FolderImport from './FolderImport';
import PaperList from './PaperList';
import Avatar from './Avatar';
import { FondnessSaid } from './Fondness';
import BackLink from '../../../shared/ui/BackLink.jsx';
import NewsDot from '../../../shared/ui/NewsDot.jsx';
import NookManager from './NookManager';
import NookDesk from './NookDesk';
import BoardCreateForm from './BoardCreateForm';
import { appPath } from '../base';
import { DESKTOP } from '../../../shared/desktopShell';
import { paperName } from '../../../shared/paperName.js';
import { oncePerReturn } from '../../../shared/onReturn.js';
import PaperTitle from '../../../shared/ui/PaperTitle.jsx';
import { formatAuthors, newestFirst } from '../paperFormat';
import { keep, kept } from '../lastMember';
import { sendWantedAids } from '../shelfAids';
import FriendButton from './FriendButton';
import PaperQuick from './PaperQuick';

const sectionKey = (userUuid) => `papol_nook_section_${userUuid}`;
const storedSection = (userUuid) => {
  try { return sessionStorage.getItem(sectionKey(userUuid)) || 'papers'; }
  catch { return 'papers'; }
};

// Said on the window when a member presses a way home (App.jsx): an
// upload's form open over their nook is put away, as Cancel would.
export const GOING_HOME = 'papol:going-home';

// A nook seen before shows at once while it is fetched again (lastMember.js).
const lastSeen = (userUuid) => kept(`nook:${userUuid}`);

export default function Nook({ userUuid, currentUser, onSelectPaper, onSelectBoard, onBack, backHref, initialSection = null, onReportableError, board = null, shelf = null, marked = false, digs = false, project = null, renderProject, onOpenProject, paper = null, renderPaper, onOpenCanvas, incomingPaperFile = null, onIncomingPaperFileHandled, incomingPaperFolder = null, onIncomingPaperFolderHandled = () => {} }) {
  const [nook, setNook] = useState(() => lastSeen(userUuid));
  // A nook that had to be waited for comes in with one short fade; one
  // already seen is simply there, and quietly brought up to date.
  const waited = useRef(lastSeen(userUuid) == null);
  const [error, setError] = useState(null);
  const [selectedTag, setSelectedTag] = useState(null);
  // The shelf someone else's nook is narrowed to; none is all of them.
  const [theirShelf, setTheirShelf] = useState(null);
  const [reviewingUpload, setReviewingUpload] = useState(false);
  // Turned to start the upload afresh: the one put away lets go of its PDF.
  const [uploadTurn, setUploadTurn] = useState(0);
  // A folder, or several PDFs, being brought in (FolderImport) in place
  // of the upload box: `{}` when only opened, else what was handed over.
  const [folderRequest, setFolderRequest] = useState(null);
  const [managingShelves, setManagingShelves] = useState(false);
  const [creatingBoard, setCreatingBoard] = useState(false);
  const [section, setSection] = useState(() => initialSection || storedSection(userUuid));

  const isOwn = currentUser != null && currentUser.uuid === userUuid;
  const selectSection = (next) => {
    setSection(next);
    try { sessionStorage.setItem(sectionKey(userUuid), next); }
    catch { /* session storage may be disabled */ }
  };

  useEffect(() => {
    if (initialSection) selectSection(initialSection);
    else setSection(storedSection(userUuid));
  }, [userUuid, initialSection]);

  const loadNook = useCallback(() => {
    let active = true;
    setError(null);
    getNook(userUuid)
      .then((data) => {
        if (active) setNook(data);
        // The papers a shelf of theirs asked reading aids for: their text
        // is read and sent from here, behind the page.
        sendWantedAids(data);
      })
      .catch((err) => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [userUuid]);

  useEffect(() => {
    setNook(lastSeen(userUuid));
    return loadNook();
  }, [loadNook]);

  // A paper can be added from a viewer in another tab or window while this
  // nook remains mounted. Bring its list up to date when the user returns;
  // pageshow also covers a nook restored from the browser's back/forward
  // cache after adding and reading a paper.
  useEffect(() => {
    if (!isOwn) return undefined;
    const refresh = oncePerReturn(() => loadNook());
    const onShow = (event) => { if (event.persisted) refresh(); };
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    window.addEventListener('pageshow', onShow);
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('pageshow', onShow);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isOwn, loadNook]);

  // A folder, or several PDFs, dropped on the window: their review opens
  // here, where the papers go.
  useEffect(() => {
    if (!incomingPaperFolder) return;
    onIncomingPaperFolderHandled();
    setFolderRequest(incomingPaperFolder);
    setReviewingUpload(true);
  }, [incomingPaperFolder]);

  useEffect(() => {
    if (!reviewingUpload) return undefined;
    const home = () => {
      setFolderRequest(null);
      setReviewingUpload(false);
      setUploadTurn((turn) => turn + 1);
      loadNook();
    };
    window.addEventListener(GOING_HOME, home);
    return () => window.removeEventListener(GOING_HOME, home);
  }, [reviewingUpload, loadNook]);

  useEffect(() => {
    if (nook?.user?.uuid !== userUuid) return;
    keep(`nook:${userUuid}`, nook);
  }, [nook, userUuid]);

  if (error) return <div className="error" role="alert">{error}</div>;
  const ownDesk = isOwn && !DESKTOP;
  // Nothing but the page while the member's own nook comes: an outline
  // of it would only draw the eye to what is not there yet.
  if (!nook && ownDesk) return <div className="nook is-desk" />;
  if (!nook) return <div className="loading"><Working label="Loading nook…" /></div>;

  // Bringing papers in: the drop box, or a folder being brought in.
  const adding = folderRequest ? (
      <FolderImport
        currentUser={nook.user}
        incomingFolder={folderRequest.uuid ? folderRequest : null}
        onReportableError={onReportableError}
        onAdded={loadNook}
        onClose={() => { setFolderRequest(null); setReviewingUpload(false); loadNook(); }}
      />
    ) : (
      <PaperUpload
        key={uploadTurn}
        onReportableError={onReportableError}
        compact
        onAddFolder={(incoming) => {
          setFolderRequest(incoming ? { uuid: globalThis.crypto.randomUUID(), ...incoming } : {});
          setReviewingUpload(true);
        }}
        onPaperCreated={(paper) => {
          // The nook stays mounted under the new paper's page, so its
          // list and counts are brought up to date now, not on a reload.
          loadNook();
          if (paper?.sha256 != null && onSelectPaper) onSelectPaper(paper.sha256);
        }}
        onReviewChange={setReviewingUpload}
        incomingFile={incomingPaperFile}
        onIncomingFileHandled={onIncomingPaperFileHandled}
      />
  );

  const projectCards = nook.projects?.length > 0 && (
    // A member's own projects are where their shared work goes on:
    // each a card of its own, with what is new in it.
    <section className="nook-desk-projects" aria-label="My projects">
      <h3 className="nook-desk-projects-title">Projects</h3>
      <ul className="nook-desk-projects-grid">
        {nook.projects.map((project) => {
          const others = (project.members ?? []).filter((m) => m.user.uuid !== nook.user.uuid);
          return (
            <li key={project.uuid}>
              <a className="nook-project-card" href={appPath(`/project/${project.uuid}`)}>
                <span className="nook-project-card-name">{project.name}</span>
                <span className="nook-project-card-foot">
                  <span className="nook-projects-faces">
                    {others.slice(0, 4).map((m) => (
                      <Avatar key={m.user.uuid} user={m.user} className="nook-projects-avatar" />
                    ))}
                    {others.length > 4 && <span className="nook-projects-more">+{others.length - 4}</span>}
                    {others.length === 0 && <span className="nook-projects-more">Just you</span>}
                  </span>
                  {project.new_count > 0 && <NewsDot />}
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );

  // A member's own nook on the web: what they work in, not who they are.
  if (ownDesk) {
    const addingOnDesk = folderRequest ? adding : React.cloneElement(adding, { trigger: true, compact: false });
    return (
      <div className={`nook is-desk${waited.current ? ' is-arriving' : ''}${reviewingUpload ? ' upload-review-mode' : ''}`}>
        <NookDesk
          nook={nook}
          adding={addingOnDesk}
          reviewing={reviewingUpload}
          onSelectBoard={onSelectBoard}
          board={board}
          shelf={shelf}
          marked={marked}
          digs={digs}
          project={project}
          renderProject={renderProject}
          onOpenProject={onOpenProject}
          paper={paper}
          renderPaper={renderPaper}
          onOpenCanvas={onOpenCanvas}
          onChanged={loadNook}
          onManage={() => setManagingShelves(true)}
        />
        {managingShelves && (
          <NookManager
            nook={nook}
            setNook={setNook}
            onChanged={loadNook}
            onClose={() => setManagingShelves(false)}
          />
        )}
      </div>
    );
  }

  // Someone else's nook on the web: who they are and how much they keep,
  // the projects they are in as cards, then what they keep, newest first,
  // each paper with why it matters to them, and their boards. With more
  // than one shelf on display, the papers narrow to one of them.
  if (!isOwn && !DESKTOP) {
    const owner = nook.user;
    const projects = nook.projects ?? [];
    const shelves = nook.shelves.filter((s) => s.paper_count > 0);
    const shelfOf = new Map(nook.shelves.map((s) => [s.uuid, s]));
    const shown = shelves.some((s) => s.uuid === theirShelf) ? theirShelf : null;
    const papers = [...nook.papers].filter((p) => !shown || p.shelf_uuid === shown).sort(newestFirst);
    const counted = (n, one, many) => n > 0 && `${n} ${n === 1 ? one : many}`;
    const counts = [counted(nook.papers.length, 'paper', 'papers'), counted(nook.boards.length, 'board', 'boards'), counted(projects.length, 'project', 'projects')].filter(Boolean);
    return (
      <div className="nook their-nook">
        <header className="their-head">
          <Avatar user={owner} className="their-face" />
          <div className="their-who">
            <h1 className="their-name">{owner.display_name}</h1>
            {owner.affiliation && <p className="their-line">{owner.affiliation}</p>}
            {/* Only there when they chose to show it. */}
            {owner.email && <p className="their-line"><a href={`mailto:${owner.email}`}>{owner.email}</a></p>}
            {counts.length > 0 && <p className="their-line their-counts">{counts.join(' · ')}</p>}
          </div>
          <FriendButton user={owner} currentUser={currentUser} className="their-friend" />
        </header>
        {/* The projects they are in, each leading to it and showing who else is. */}
        {projects.length > 0 && (
          <section className="their-part" aria-labelledby="their-projects">
            <h2 className="their-label" id="their-projects">Projects</h2>
            <ul className="their-projects">
              {projects.map((project) => {
                const members = project.members ?? [];
                const others = members.filter((m) => m.user.uuid !== owner.uuid);
                return (
                  <li key={project.uuid}>
                    <a className="nook-project-card" href={appPath(`/project/${project.uuid}`)}>
                      <span className="nook-project-card-name">{project.name}</span>
                      <span className="nook-project-card-foot">
                        <span className="nook-projects-faces">
                          {others.slice(0, 4).map((m) => (
                            <Avatar key={m.user.uuid} user={m.user} className="nook-projects-avatar" />
                          ))}
                          {others.length > 4 && <span className="nook-projects-more">+{others.length - 4}</span>}
                        </span>
                        <span className="their-members">{members.length} {members.length === 1 ? 'member' : 'members'}</span>
                      </span>
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {nook.papers.length > 0 && (
          <section className="their-part" aria-labelledby="their-papers">
            <div className="their-part-head">
              <h2 className="their-label" id="their-papers">Papers</h2>
              {shelves.length > 1 && (
                <ul className="their-shelves" aria-label="Shelves">
                  {[{ uuid: null, name: 'All', paper_count: nook.papers.length }, ...shelves].map((shelf) => (
                    <li key={shelf.uuid ?? 'all'}>
                      <button type="button" className="their-shelf" aria-pressed={shown === shelf.uuid} onClick={() => setTheirShelf(shelf.uuid)}>
                        {shelf.color && <span className="their-shelf-dot" style={{ background: shelf.color }} aria-hidden="true" />}
                        <span>{shelf.name}</span>
                        <span className="their-shelf-count">{shelf.paper_count}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <ul className="their-list" aria-labelledby="their-papers">
              {papers.map((paper) => (
                <li key={paper.sha256} style={{ '--shelf-color': shelfOf.get(paper.shelf_uuid)?.color }}>
                  <a className="desk-title their-title" href={appPath(`/paper/${paperName(paper.sha256)}`)}><PaperTitle title={paper.title} /></a>
                  <span className="desk-meta their-meta">
                    {[formatAuthors(paper.authors), paper.year].filter(Boolean).join(' · ')}
                    {paper.journal && ` · ${paper.journal}`}
                  </span>
                  {/* Why it matters to them, where they let it be seen. */}
                  {paper.thought && <span className="their-thought">{paper.thought}</span>}
                  {/* Read it, and add it to my nook, from the row; then how fond they are of it. */}
                  <span className="their-end">
                    <PaperQuick paper={paper} inNook={paper.in_my_nook ?? null} read={{ href: appPath(`/viewer/?pdf=${paper.sha256}`) }} />
                    <FondnessSaid fondness={paper.fondness} className="their-fondness" />
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        {nook.boards.length > 0 && (
          <section className="their-part" aria-labelledby="their-boards">
            <h2 className="their-label" id="their-boards">Boards</h2>
            <ul className="their-list" aria-labelledby="their-boards">
              {nook.boards.map((board) => (
                <li key={board.uuid}>
                  <a
                    className="desk-title their-title"
                    href={appPath(`/boards/${board.uuid}`)}
                    onClick={(e) => { if (!e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); onSelectBoard(board.uuid); } }}
                  >{board.name}</a>
                  <span className="desk-meta their-meta">{board.item_count} {board.item_count === 1 ? 'card' : 'cards'}</span>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    );
  }

  return (
    <div className={reviewingUpload ? 'nook upload-review-mode' : 'nook'}>
      {onBack && (
        <BackLink className="back-button" href={backHref} onBack={onBack} />
      )}
      <div className="nook-header">
        <div className="nook-header-row">
          <Avatar user={nook.user} className="nook-avatar" />
          <div className="nook-profile-copy">
            {isOwn ? (
              <h2 className="nook-title-row">
                <span>My nook</span>
                <button
                  className="manage-nook-gear"
                  onClick={() => setManagingShelves(true)}
                  title="Manage nook"
                  aria-label="Manage nook"
                >
                  <span className="gear-symbol" aria-hidden="true">⚙</span>
                </button>
              </h2>
            ) : (
              <h2>{nook.user.display_name}'s nook</h2>
            )}
            {nook.user.affiliation && (
              <p className="nook-subtitle">{nook.user.affiliation}</p>
            )}
            {/* Only present when the user chose to show it. */}
            {nook.user.email && (
              <p className="nook-email">
                <a href={`mailto:${nook.user.email}`}>{nook.user.email}</a>
              </p>
            )}
          </div>
          {!isOwn && (
            <div className="nook-header-actions">
              <FriendButton user={nook.user} currentUser={currentUser} />
            </div>
          )}
          {isOwn && (
            <div className="nook-header-actions">
              <button className="new-board-button" type="button" onClick={() => setCreatingBoard(true)}>
                <span className="new-board-mark" aria-hidden="true"><i /><i /><i /><i /></span>
                <span>New board</span>
              </button>
              {adding}
            </div>
          )}
        </div>
        {isOwn && projectCards}
        {!isOwn && nook.projects?.length > 0 && (
          <nav className="nook-projects" aria-label="Projects">
            <span className="kicker nook-projects-label">Projects</span>
            <ul className="nook-projects-list">
              {nook.projects.map((project) => {
                const others = (project.members ?? []).filter((m) => m.user.uuid !== nook.user.uuid);
                return (
                  <li key={project.uuid}>
                    <a className="nook-projects-chip" href={appPath(`/project/${project.uuid}`)}>
                      <span className="nook-projects-name">{project.name}</span>
                      {others.length > 0 && (
                        <span className="nook-projects-faces" aria-label={`with ${others.length} more`}>
                          {others.slice(0, 3).map((m) => (
                            <Avatar key={m.user.uuid} user={m.user} className="nook-projects-avatar" />
                          ))}
                          {others.length > 3 && <span className="nook-projects-more">+{others.length - 3}</span>}
                        </span>
                      )}
                    </a>
                  </li>
                );
              })}
            </ul>
          </nav>
        )}
      </div>

      {isOwn && creatingBoard && (
        <BoardCreateForm
          className="nook-inline-board-create"
          shelves={nook.shelves}
          onCreated={(board) => { setCreatingBoard(false); onSelectBoard(board.uuid); }}
          onCancel={() => setCreatingBoard(false)}
        />
      )}

      {isOwn && managingShelves && (
        <NookManager
          nook={nook}
          setNook={setNook}
          onChanged={loadNook}
          onClose={() => setManagingShelves(false)}
        />
      )}

      <PaperList
          papers={nook.papers}
          boards={nook.boards}
          isOwn={isOwn}
          tags={isOwn ? nook.tags : []}
          shelves={nook.shelves}
          selectedTag={selectedTag}
          onSelectTag={setSelectedTag}
          onSelectPaper={onSelectPaper}
          onSelectBoard={onSelectBoard}
          onChanged={loadNook}
        />
    </div>
  );
}
