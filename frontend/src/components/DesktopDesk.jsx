import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Working } from '../../../shared/ui/Waiting.js';
import { getNook } from '../../../shared/api/people.js';
import { paperName } from '../../../shared/paperName.js';
import { paperHref } from '../../../shared/api/papers.js';
import { appPath } from '../base';
import {
  PAPER_DRAG_TYPE, matchesSearch, papersInListing,
  rememberListing, shelfOf, listingPath, tagOf,
} from '../desktopListings';
import { formatAuthors } from '../paperFormat';
import { PinGlyph } from './PinButton';
import PaperJacket from './PaperJacket';
import BoardJacket from './BoardJacket';
import ErrorBoundary from '../../../shared/ui/ErrorBoundary.jsx';
import PaperUpload from './PaperUpload';
import FolderImport from './FolderImport';
import BoardCreateForm from './BoardCreateForm';
import Glyph from './DesktopGlyph';
import { DigTagChips, DigWords, digHome, digWhere, shownDigs, useAskedTag } from './DigsPlace';
import { tagCounts } from '../../../shared/digTags.js';
import { openDesktopDocumentWindow } from '../../../shared/desktopShell';
import {
  nativeSyncInProgress, subscribeNativeData,
} from '../../../shared/nativeData.js';
import PaperTitle from '../../../shared/ui/PaperTitle.jsx';
import { setOpenShelf } from '../openShelf.js';
import { plainTitle } from '../../../shared/texTitle.js';

// Papol macOS's three-pane browser (DESIGN.md, "Desktop shell"): the
// sidebar picks a source, the list pane shows what is in it, and the chosen
// paper opens beside the list instead of replacing it. What a source means
// and lists is decided in desktopListings.js.

// The user's nook, kept loaded for the sidebar and the list. Reloaded on
// every navigation and whenever the window comes back to the front, since
// the paper pane edits it underneath.
export function useNook(userUuid, refreshKey) {
  const [nook, setNook] = useState(null);
  const [nativeSyncing, setNativeSyncing] = useState(nativeSyncInProgress);
  const currentUserUuid = useRef(userUuid);
  currentUserUuid.current = userUuid;

  const reload = useCallback(() => {
    if (!userUuid) return;
    getNook(userUuid)
      .then((data) => { if (currentUserUuid.current === userUuid) setNook(data); })
      .catch(() => {});
  }, [userUuid]);

  useEffect(() => {
    setNook(null);
    setNativeSyncing(nativeSyncInProgress());
  }, [userUuid]);
  useEffect(() => { reload(); }, [reload, refreshKey]);
  useEffect(() => {
    const refresh = () => {
      setNativeSyncing(nativeSyncInProgress());
      reload();
    };
    window.addEventListener('focus', refresh);
    window.addEventListener('papol-offline-status', refresh);
    const unsubscribeNative = subscribeNativeData((status) => {
      if (typeof status?.syncing === 'boolean') setNativeSyncing(status.syncing);
      reload();
    });
    return () => {
      unsubscribeNative();
      window.removeEventListener('focus', refresh);
      window.removeEventListener('papol-offline-status', refresh);
    };
  }, [reload]);

  return {
    nook, setNook, reload,
    syncing: Boolean(userUuid) && nativeSyncing,
  };
}

const written = (at) => {
  const day = new Date(at);
  if (Number.isNaN(day.getTime())) return '';
  return day.toLocaleDateString('en', day.getFullYear() === new Date().getFullYear() ? { month: 'short', day: 'numeric' } : { month: 'short', year: 'numeric' });
};

export function DesktopBrowser({
  listing, route, currentUser, nookState, myDigs = { digs: null, error: null }, onNavigate, onOpenBoard, onSyncRefresh,
  incomingPaperFile, onIncomingPaperFileHandled, onReportableError,
  incomingPaperFolder = null, onIncomingPaperFolderHandled = () => {},
}) {
  const { nook, setNook, reload, syncing } = nookState;
  const [search, setSearch] = useState('');
  const [composer, setComposer] = useState(null); // null | 'paper' | 'folder' | 'board'
  // What the paper composer's upload box handed to the folder's: a folder
  // or several PDFs dropped or chosen there.
  const [folderRequest, setFolderRequest] = useState(null);
  const [draggingSha256, setDraggingSha256] = useState(null);
  const [selectedBoardUuid, setSelectedBoardUuid] = useState(null);
  // Digs: the member's own digs, narrowed by a tag in them; the one picked
  // stays picked while what it is on is open beside the list.
  const [selectedDigUuid, setSelectedDigUuid] = useState(null);
  const [digTag, setDigTag] = useAskedTag({ kept: true });
  const listRef = useRef(null);
  const paperSha256 = route.page === 'paper' ? route.uuid : null;
  const selectedKey = listing === 'boards' ? selectedBoardUuid : listing === 'digs' ? selectedDigUuid : paperSha256;
  const isSelected = (paper) => paperSha256 != null && paper.sha256 === paperSha256;

  useEffect(() => {
    if (route.page !== 'paper') rememberListing(listing);
  }, [route.page, listing]);

  useEffect(() => {
    setSearch('');
    if (listing !== 'boards') setSelectedBoardUuid(null);
    if (listing !== 'digs') setSelectedDigUuid(null);
  }, [listing]);
  useEffect(() => { setComposer(null); }, [paperSha256, listing]);
  useEffect(() => {
    if (incomingPaperFile) setComposer('paper');
  }, [incomingPaperFile]);
  useEffect(() => {
    if (incomingPaperFolder) setComposer('folder');
  }, [incomingPaperFolder]);

  const openUser = (href) => openDesktopDocumentWindow(href, 'popup,width=1100,height=820');

  // Keep the selection in view, and keep keyboard focus on it while the
  // user is moving through the list with the arrow keys.
  useEffect(() => {
    const row = listRef.current?.querySelector('.desktop-row.selected');
    if (!row) return;
    row.scrollIntoView({ block: 'nearest' });
    if (listRef.current.contains(document.activeElement)) row.focus({ preventScroll: true });
  }, [selectedKey]);

  const shelves = nook?.shelves ?? [];
  const shelf = shelfOf(listing, nook);
  // A paper brought in while a shelf is listed starts on it (openShelf.js).
  useEffect(() => {
    setOpenShelf(shelf);
    return () => setOpenShelf(null);
  }, [shelf?.uuid, shelf?.name]);
  const tag = tagOf(listing, nook);
  const boardsView = listing === 'boards';
  const digsView = listing === 'digs';
  const loading = digsView ? myDigs.digs == null && !myDigs.error : nook == null;
  const digs = digsView ? shownDigs(myDigs.digs, digTag, search) : [];
  const digTags = digsView ? tagCounts(myDigs.digs ?? []) : [];

  const shownPapers = papersInListing(listing, { nook })
    .filter((paper) => matchesSearch(search, [paper.title, paper.authors, paper.journal]));
  const shownBoards = boardsView
    ? (nook?.boards ?? [])
      .filter((board) => matchesSearch(search, [board.name, board.description]))
      .sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at))
    : [];
  const selectedBoard = boardsView
    ? (nook?.boards ?? []).find((board) => board.uuid === selectedBoardUuid) || null
    : null;

  useEffect(() => {
    if (selectedBoardUuid && nook && !selectedBoard) setSelectedBoardUuid(null);
  }, [nook, selectedBoard, selectedBoardUuid]);

  const title = digsView ? 'Digs' : boardsView ? 'Boards' : shelf ? shelf.name : tag ? `#${tag.name}` : 'All papers';
  const total = digsView ? digs.length : boardsView ? shownBoards.length : shownPapers.length;
  const canCompose = Boolean(nook);
  const listingHome = () => onNavigate(listingPath(listing));
  const moveSelection = (event) => {
    if (digsView || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
    const entries = boardsView ? shownBoards : shownPapers;
    if (event.target.closest?.('input, textarea') || entries.length === 0) return;
    event.preventDefault();
    // A board is named by its UUID and a paper by its file, so the list
    // being shown decides which name to look for.
    const keyOf = (entry) => (boardsView ? entry.uuid : entry.sha256);
    const index = entries.findIndex((entry) => keyOf(entry) === selectedKey);
    const step = event.key === 'ArrowDown' ? 1 : -1;
    const next = index < 0 ? 0 : Math.min(entries.length - 1, Math.max(0, index + step));
    if (next === index) return;
    if (boardsView) {
      setComposer(null);
      setSelectedBoardUuid(entries[next].uuid);
    } else {
      onNavigate(`/paper/${paperName(entries[next].sha256)}`, { replace: route.page === 'paper' });
    }
  };

  let emptyList = null;
  if (loading) emptyList = <Working label="Loading…" />;
  else if (digsView && myDigs.digs == null) emptyList = `Your digs could not be read. ${myDigs.error}`;
  else if (total === 0 && (search.trim() || (digsView && digTag))) emptyList = digsView ? 'No dig matches.' : 'Nothing matches your search.';
  else if (digsView && total === 0) emptyList = 'Nothing yet. A dig you write on a paper, a mark or a card shows up here. Type # in one to tag it.';
  else if (total === 0 && syncing) {
    emptyList = boardsView
      ? 'Syncing your nook… Boards will appear here as they arrive.'
      : 'Syncing your nook… Papers will appear here as they arrive.';
  }
  else if (total === 0) {
    emptyList = boardsView ? 'You have no boards yet.'
        : shelf ? 'Nothing is on this shelf yet.'
          : tag ? 'None of your papers carry this tag.'
            : 'Your nook has no papers yet.';
  }

  let detail;
  if (composer === 'paper') {
    detail = (
      <div className="desktop-scroll">
        <div className="desktop-content">
          <div className="desktop-composer-head">
            <h2>Add a paper</h2>
            <button type="button" onClick={() => setComposer(null)}>Cancel</button>
          </div>
          <PaperUpload
            onReportableError={onReportableError}
            onPaperCreated={(paper) => {
              setComposer(null);
              reload();
              if (paper?.sha256 != null) {
                rememberListing(listing);
                onNavigate(`/paper/${paperName(paper.sha256)}`);
              }
            }}
            incomingFile={incomingPaperFile}
            onIncomingFileHandled={onIncomingPaperFileHandled}
            onAddFolder={(incoming) => {
              setFolderRequest(incoming && { uuid: globalThis.crypto.randomUUID(), ...incoming });
              setComposer('folder');
            }}
          />
        </div>
      </div>
    );
  } else if (composer === 'folder') {
    detail = (
      <div className="desktop-scroll">
        <div className="desktop-content">
          <FolderImport
            currentUser={currentUser}
            incomingFolder={incomingPaperFolder ?? folderRequest}
            onIncomingFolderHandled={onIncomingPaperFolderHandled}
            onReportableError={onReportableError}
            onAdded={reload}
            onClose={() => {
              setComposer(null);
              setFolderRequest(null);
              reload();
            }}
          />
        </div>
      </div>
    );
  } else if (composer === 'board') {
    detail = (
      <div className="desktop-scroll">
        <div className="desktop-content">
          <BoardCreateForm
            shelves={shelves}
            onCreated={(board) => {
              // Creation belongs to the Desk workflow: put the new board
              // into the list immediately and focus its overview. Opening the
              // separate canvas is the user's next, explicit action.
              setComposer(null);
              setSearch('');
              setNook((current) => current ? {
                ...current,
                boards: [board, ...(current.boards || []).filter((item) => item.uuid !== board.uuid)],
              } : current);
              setSelectedBoardUuid(board.uuid);
              reload();
            }}
            onCancel={() => setComposer(null)}
          />
        </div>
      </div>
    );
  } else if (paperSha256 != null) {
    detail = (
      <div className="desktop-scroll">
        <div className="desktop-content">
          <PaperJacket
            // Moving the paper to another shelf from the sidebar reloads it,
            // so its own shelf control never shows the old shelf.
            key={`${paperSha256}:${(nook?.papers ?? []).find((paper) => isSelected(paper))?.shelf_uuid ?? ''}`}
            paperSha256={paperSha256}
            currentUser={currentUser}
            hideBack
            onBack={listingHome}
            onChanged={reload}
            onRead={openUser}
            onSelectPaper={(sha256) => onNavigate(`/paper/${paperName(sha256)}`)}
            onReportableError={onReportableError}
          />
        </div>
      </div>
    );
  } else if (boardsView && selectedBoard) {
    detail = (
      <div className="desktop-scroll">
        <div className="desktop-content">
          <BoardJacket
            boardUuid={selectedBoard.uuid}
            hideBack
            // A sync, or a change made from the list (its shelf, from the
            // context menu), is read again in place.
            refreshKey={`${selectedBoard.updated_at}:${selectedBoard.shelf_uuid}:${onSyncRefresh}`}
            onOpen={onOpenBoard}
            onChanged={reload}
            onDeleted={() => {
              setSelectedBoardUuid(null);
              reload();
            }}
          />
        </div>
      </div>
    );
  } else {
    detail = (
      <div className="desktop-empty">
        <Glyph name={digsView ? 'digs' : boardsView ? 'boards' : 'document'} />
        <strong>{digsView ? 'No dig selected' : boardsView ? 'No board selected' : 'No paper selected'}</strong>
        <span>
          {digsView ? 'Choose a dig to open what it is on.' : boardsView
            ? 'Choose a board to see its details and continue where you left off.'
            : 'Choose a paper from the list.'}
        </span>
      </div>
    );
  }

  return (
    <div className="desktop-browser">
      <section className="desktop-list-pane" aria-label={title}>
        {/* No title row: the sidebar already names the source and counts
            it, so the search field leads the pane, in the toolbar's own
            52px band beside the add buttons. */}
        <header className="desktop-toolbar desktop-list-header" data-tauri-drag-region="deep">
          <label className="desktop-search">
            <Glyph name="search" />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={`Search ${title}`}
              aria-label={`Search ${title}`}
            />
          </label>
          {canCompose && !boardsView && !digsView && (
            <button
              type="button"
              className="desktop-toolbar-button"
              onClick={() => setComposer('folder')}
              title="Add a folder"
              aria-label="Add a folder"
            >
              <Glyph name="folder" />
            </button>
          )}
          {canCompose && !digsView && (
            <button
              type="button"
              className="desktop-toolbar-button"
              onClick={() => setComposer(boardsView ? 'board' : 'paper')}
              title={boardsView ? 'New board' : 'Add a paper'}
              aria-label={boardsView ? 'New board' : 'Add a paper'}
            >
              <Glyph name="plus" />
            </button>
          )}
        </header>
        {digsView && digTags.length > 0 && <DigTagChips tags={digTags} tag={digTag} onPick={setDigTag} className="desktop-dig-tags" />}
        <div className="desktop-list" ref={listRef} onKeyDown={moveSelection}>
          {emptyList ? (
            <p className="desktop-list-empty">{emptyList}</p>
          ) : digsView ? (
            digs.map((dig) => {
              const where = digWhere(dig);
              const home = digHome(dig);
              const onCard = dig.subject.kind === 'card';
              const selected = selectedDigUuid === dig.uuid;
              return (
                <a
                  key={dig.uuid}
                  className={`desktop-row desktop-dig-row${selected ? ' selected' : ''}`}
                  // A dig on a paper or a mark opens its paper beside the
                  // list, where the dig is read; one on a card, its board.
                  href={onCard ? home.href : appPath(`/paper/${paperName(dig.subject.paper_sha256)}`)}
                  data-document={onCard ? '' : undefined}
                  draggable="false"
                  aria-current={selected ? 'true' : undefined}
                  onClick={(event) => {
                    setComposer(null);
                    setSelectedDigUuid(dig.uuid);
                    if (onCard) { event.preventDefault(); onOpenBoard(dig.subject.board_uuid); }
                  }}
                >
                  <span className="desktop-row-body">
                    <span className="desktop-row-title desktop-dig-words"><DigWords text={dig.text} /></span>
                    <span className="desktop-row-meta">{[where.on, written(dig.created_at), dig.post_count > 0 && `${dig.post_count} ${dig.post_count === 1 ? 'reply' : 'replies'}`].filter(Boolean).join(' · ')}</span>
                    <span className="desktop-row-sub">{[where.name, dig.project?.name].filter(Boolean).join(' · ')}</span>
                  </span>
                </a>
              );
            })
          ) : boardsView ? (
            shownBoards.map((board) => (
              <a
                key={board.uuid}
                className={`desktop-row${selectedBoardUuid === board.uuid ? ' selected' : ''}`}
                href={appPath(`/boards/${board.uuid}`)}
                data-document
                draggable="false"
                aria-current={selectedBoardUuid === board.uuid ? 'true' : undefined}
                onClick={(event) => {
                  event.preventDefault();
                  setComposer(null);
                  setSelectedBoardUuid(board.uuid);
                }}
                onDoubleClick={(event) => { event.preventDefault(); onOpenBoard(board.uuid); }}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter') return;
                  event.preventDefault();
                  onOpenBoard(board.uuid);
                }}
              >
                <span
                  className="desktop-row-swatch"
                  style={{ background: shelves.find((item) => item.uuid === board.shelf_uuid)?.color || 'var(--line-strong)' }}
                  aria-hidden="true"
                />
                <span className="desktop-row-body">
                  <span className="desktop-row-title">{board.name}</span>
                  {board.description && <span className="desktop-row-meta">{board.description}</span>}
                  <span className="desktop-row-sub">
                    {board.item_count} {board.item_count === 1 ? 'card' : 'cards'}
                  </span>
                </span>
              </a>
            ))
          ) : (
            shownPapers.map((paper) => {
              const selected = isSelected(paper);
              const shelfColor = shelves.find((item) => item.uuid === paper.shelf_uuid)?.color;
              return (
                <a
                  key={paper.sha256}
                  className={`desktop-row${selected ? ' selected' : ''}${draggingSha256 === paper.sha256 ? ' dragging' : ''}`}
                  href={paperHref(paper)}
                  aria-current={selected ? 'true' : undefined}
                  // A paper in the user's own nook can be dropped on one of
                  // the sidebar's shelves to move it there.
                  draggable="true"
                  onDragStart={(event) => {
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData(PAPER_DRAG_TYPE, JSON.stringify({ sha256: paper.sha256, shelfUuid: paper.shelf_uuid }));
                    event.dataTransfer.setData('text/plain', plainTitle(paper.title));
                    setDraggingSha256(paper.sha256);
                  }}
                  onDragEnd={() => setDraggingSha256(null)}
                >
                  {shelfColor && (
                    <span className="desktop-row-swatch" style={{ background: shelfColor }} aria-hidden="true" />
                  )}
                  <span className="desktop-row-body">
                    <span className="desktop-row-title"><PaperTitle title={paper.title} /></span>
                    <span className="desktop-row-meta">
                      {[formatAuthors(paper.authors), paper.year].filter(Boolean).join(' · ')}
                    </span>
                    {paper.journal && (
                      <span className="desktop-row-sub">{paper.journal}</span>
                    )}
                    {paper.tags?.length > 0 && (
                      <span className="desktop-row-sub desktop-row-tags">
                        {paper.tags.map((t) => <span key={t.uuid}><span aria-hidden="true">#</span>{t.name}</span>)}
                      </span>
                    )}
                  </span>
                  {/* Pinned from the paper's own pane, beside the list. */}
                  {paper.pinned && (
                    <span className="desktop-row-pin" role="img" aria-label="Pinned" title="Pinned to the top of my nook"><PinGlyph filled /></span>
                  )}
                </a>
              );
            })
          )}
        </div>
      </section>
      <section className="desktop-detail-pane">
        {/* The rest of the unified toolbar: nothing to press, but it moves
            the window like the title bar it stands in for. */}
        <div className="desktop-toolbar" data-tauri-drag-region="deep" />
        {/* Keyed by what the pane shows, so a crash stays in this pane and
            choosing anything else starts it clean. */}
        <ErrorBoundary
          key={paperSha256 ?? selectedBoardUuid ?? listing}
          area="the desk's detail pane"
        >
          {detail}
        </ErrorBoundary>
      </section>
    </div>
  );
}
