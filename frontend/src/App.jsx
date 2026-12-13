import React, { useCallback, useState, useEffect, useLayoutEffect, useRef } from 'react';
import { Working } from '../../shared/ui/Waiting.js';
import {
  getMe, getToken, logout, pendingLocalChanges,
  refreshStartupUser,
} from '../../shared/api/account.js';
import { getNotifications, getPendingAdminMessages } from '../../shared/api/notifications.js';
import AuthPage from './components/AuthPage';
import ErrorBoundary from '../../shared/ui/ErrorBoundary.jsx';
import Nook, { GOING_HOME } from './components/Nook';
import { forgetLastMember, lastMember, rememberLastMember } from './lastMember';
import BoardJacket from './components/BoardJacket';
import ThreadJacket from './components/ThreadJacket';
import PaperJacket from './components/PaperJacket';
import { storeCredential } from '../../shared/credentials.js';
import ProfilePage from './components/ProfilePage';
import Room from './components/Room';
import InboxPage from './components/InboxPage';
import AdminPage from './components/AdminPage';
import HomePage from './components/HomePage';
import AboutPage from './components/AboutPage';
import LearnPage from './components/LearnPage';
import ProjectsPage from './components/ProjectsPage';
import YouPage from './components/YouPage';
import ProjectPage from './components/ProjectPage';
import InvitationPage from './components/InvitationPage';
import { invitationPath, listProjects, markPresent } from '../../shared/api/projects.js';
import { ROOM, ROOM_PATH, WayBar, WayFoot, WayShown } from './components/Way';
import { getRoomNews } from '../../shared/api/friends.js';
import { forgetFriends, useFriends } from './friendsStore.js';
import { forgetLounge, setLounge, useLounge } from './loungeStore.js';
import FeedbackDialog from '../../shared/ui/FeedbackDialog.jsx';
import { submitFeedback } from '../../shared/api/feedback.js';
import AdminMessageDialog from './components/AdminMessageDialog';
import CompatibilityGate from '../../shared/ui/CompatibilityGate.jsx';
import {
  DesktopSidebar, DesktopToolbar, desktopModes, desktopNavigation, desktopTitle,
  useDesktopShortcuts,
} from './components/DesktopChrome';
import { DesktopBrowser, useNook } from './components/DesktopDesk';
import { useMyDigs } from './components/DigsPlace';
import { forgetMyDigs } from '../../shared/api/projects.js';
import { isBrowsing, lastShownListing, listingPath, rememberListing, resolveListing } from './desktopListings';
import {
  FEATURE_STATES_TAKEN, MACOS_DOWNLOAD_BANNER_DISMISSED, isHintDue, setFeatureState,
} from '../../shared/featureStates.js';
import NookManager from './components/NookManager';
import SyncAttention from './components/SyncAttention';
import { appPath, stripAppBase } from './base';
import { parseRoute, returnAfterSignIn, SIGN_IN_PAGES } from './routes';
import {
  originAfterMove, jacketBackTarget, readJacketOrigin, writeJacketOrigin,
} from './jacketOrigin';
import { paperName } from '../../shared/paperName.js';
import { subscribeUnauthenticated } from '../../shared/httpClient.js';
import { DESKTOP, openDesktopDocumentWindow } from '../../shared/desktopShell';
import { confirmAction } from '../../shared/confirmAction';
import DeskFileDropFeedback from '../../shared/ui/FileDropFeedback.jsx';
import { dropTarget } from './dropTarget.js';
import { openShelf } from './openShelf.js';
import { handOverDroppedPdfs, takeDroppedPdfs } from '../../shared/droppedPapers.js';
import { carriesFiles, isPdfFile, deskFileDragState } from '../../shared/fileDrop.js';
import { droppedFolder, severalPdfs } from './agentFolder.js';
import {
  nativeCompatibilityVerdict, openDroppedPdf, recordDiagnosticEvent,
  setNativeAccount, subscribeNativeData, subscribeShowPaperRequests, subscribeSignInRequests,
  subscribeNativeHandoffs, scheduleAutomaticNativeSync,
  REPORTABLE_NATIVE_ERROR_EVENT,
} from '../../shared/nativeData.js';
import {
  checkClientCompatibility, setClientCompatibility,
} from '../../shared/clientCompatibility.js';
import { unexpectedDesktopErrorReport } from '../../shared/errorReport.js';
// The macOS application is signed, notarized, and attached to this project's
// GitHub releases by .github/workflows/desktop-macos.yml.
import { MAC_DOWNLOAD_URL as MACOS_DOWNLOAD_URL } from '../../shared/macDownload.js';

// Where a member works inside one project.
export const PROJECT_PAGES = new Set(['project']);

// Closing this is one of the things Papol remembers about a user, so it
// is named in shared/featureStates.js rather than here, and Admin can bring
// the banner back without knowing anything about this file.
const macosBannerIsDue = () => isHintDue(MACOS_DOWNLOAD_BANNER_DISMISSED);

// A path as the address bar spells it: under the base the app is served from.
const mountedPath = (path) => appPath(path);

// Told of a move to a path no page answers; App offers the report.
let reportUnknownPage = () => {};

function navigate(path, { replace = false } = {}) {
  const mountedDestination = mountedPath(path);
  // A move to nowhere is the app's own bug: it is reported, and the page
  // stays where it is rather than showing another in its place.
  const destination = parseRoute(new URL(mountedDestination, window.location.origin).pathname);
  if (destination.page === 'unknown') {
    reportUnknownPage(destination.path);
    return;
  }
  // Don't push a history entry when already there; otherwise Back appears
  // to do nothing.
  if (`${window.location.pathname}${window.location.search}` === mountedDestination) return;
  // A jacket's Back leads to the nook or Desk it was opened from,
  // and this is the one door every in-app move goes through.
  writeJacketOrigin(originAfterMove(readJacketOrigin(), window.location.pathname, mountedDestination));
  if (replace) {
    // Moving a selection through a list is not a step worth a Back.
    window.history.replaceState(
      { ...(window.history.state || {}), papolNavigation: true },
      '',
      mountedDestination,
    );
  } else {
    // Back returns to this page as it was left, scrolled where it was. In
    // the Mac app a page scrolls in its pane, not the window.
    keepScroll();
    window.history.pushState(
      { papolNavigation: true, papolBackHref: `${window.location.pathname}${window.location.search}` },
      '',
      mountedDestination,
    );
  }
  window.dispatchEvent(new PopStateEvent('popstate'));
  if (!replace) {
    window.scrollTo(0, 0);
    const pane = pageScroller();
    if (pane) pane.scrollTop = 0;
  }
}

// Where the page is scrolled to, kept on its entry in the history, so that
// Back returns to it there.
function keepScroll() {
  try {
    window.history.replaceState({ ...(window.history.state || {}), papolScroll: pageScroller()?.scrollTop ?? window.scrollY }, '');
  } catch { /* the page is then returned to at its top */ }
}

// A page come back to from another application (the viewer, a canvas) is
// loaded again, and is not as tall as it was until what it lists has been
// read: it is scrolled to where it was left once it is tall enough. A
// reader who moves the page first is left where they went.
function returnToScroll(top) {
  let frame = 0;
  const events = ['wheel', 'touchstart', 'keydown', 'mousedown'];
  const stop = () => {
    window.cancelAnimationFrame(frame);
    window.clearTimeout(limit);
    events.forEach((name) => window.removeEventListener(name, stop, true));
  };
  const limit = window.setTimeout(stop, 5000);
  events.forEach((name) => window.addEventListener(name, stop, { capture: true, passive: true }));
  const attempt = () => {
    const pane = pageScroller();
    const room = pane ? pane.scrollHeight - pane.clientHeight : document.documentElement.scrollHeight - window.innerHeight;
    if (room >= top) {
      if (pane) pane.scrollTop = top;
      else window.scrollTo(0, top);
      stop();
      return;
    }
    frame = window.requestAnimationFrame(attempt);
  };
  attempt();
  return stop;
}

// Where a page scrolls in the Mac app when it stands alone (the Lounge, a
// paper opened from it): its pane. The nook's panes keep their own.
function pageScroller() {
  return DESKTOP ? document.querySelector('.desktop-pane > .desktop-scroll') : null;
}

// Whether Escape is free to leave the page: not taken by a field being
// typed in, a menu or a dialog that is open, or a handler of its own.
function escapeIsFree(event) {
  if (event.key !== 'Escape' || event.defaultPrevented) return false;
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return false;
  const target = event.target;
  if (target?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return false;
  return !document.querySelector('[aria-expanded="true"], [role="dialog"], dialog[open], [aria-modal="true"]');
}

// A board row opens the board's jacket, as a paper row opens a paper's: the
// The Desk shows what it holds, and opening the work itself is the next step.
function openBoard(uuid) {
  navigate(`/board/${uuid}`);
}

// A board picked in a project opens its jacket in the project's frame,
// under the project's tabs; none picked is the project's Boards again.
const openProjectBoard = (projectUuid) => (boardUuid, options) => {
  navigate(boardUuid ? `/project/${projectUuid}/board/${boardUuid}` : `/project/${projectUuid}`, options);
};
// A thread picked in a project's lounge opens its jacket there; none
// picked is the project's lounge again.
const openProjectThread = (projectUuid) => (threadUuid, options) => {
  navigate(threadUuid ? `/project/${projectUuid}/thread/${threadUuid}` : `/project/${projectUuid}`, options);
};
const openProjectPaper = (projectUuid) => (paper, options) => {
  navigate(paper ? `/project/${projectUuid}/paper/${paperName(paper)}` : `/project/${projectUuid}`, options);
};

// Paths served by the board canvas and the PDF viewer, not by this app.
const OTHER_APPLICATIONS = ['/boards/', '/viewer/'];

// On the web every thing has one path (frontend/DESIGN.md, Navigation), and
// a signed-in member sees these ones inside their nook, beside its rail.
const NOOK_PAGES = new Set(['home', 'shelf', 'marked', 'digs', 'board', 'project', 'paper']);

// Where a PDF dropped on the window is taken in: the member's own nook,
// whose papers it joins, straight into its upload (in the Mac app, All
// papers).
const DROP_PLACE = '/';

// With a shelf open, the drop is taken in there instead: the shelf stays
// open under the upload, which starts on it (openShelf.js).
const dropPlace = (shelf) => {
  if (!shelf) return DROP_PLACE;
  return DESKTOP ? listingPath(`shelf:${shelf.uuid}`) : `/shelf/${shelf.uuid}`;
};

// Links from before things had paths: /?shelf=…&paper=… and the like.
function nookPathFromQuery(search) {
  const query = new URLSearchParams(search);
  const [shelf, board, project, paper] = ['shelf', 'board', 'project', 'paper'].map((key) => query.get(key));
  if (project) return `/project/${project}`;
  const place = board ? `/board/${board}` : shelf ? `/shelf/${shelf}` : '';
  if (paper) return `${place}/paper/${paper}`;
  return place || null;
}

// The way in, from the jacket. The canvas is a separate application, so this
// leaves the Desk — on the desktop into a document window beside it, on
// the web by going there.
function openBoardCanvas(uuid) {
  const path = appPath(`/boards/${uuid}`);
  if (DESKTOP) {
    openDesktopDocumentWindow(path, 'popup,width=1200,height=820');
    return;
  }
  window.location.assign(path);
}

export default function App({ startupUser = null, startupError = null }) {
  // A member coming back on the web opens the app as they left it, while
  // the sign-in is checked in the background.
  const [returning] = useState(() => (!DESKTOP && !startupUser && getToken() ? lastMember() : null));
  const [user, setUser] = useState(startupUser ?? returning);
  // Desktop hydrates its trusted local account before React mounts. On the
  // web, a visitor with no token is already known to be a guest. Only a web
  // credential or a first desktop sign-in still needs to gate the shell.
  const [authChecked, setAuthChecked] = useState(() => DESKTOP || Boolean(startupUser || returning) || !getToken());
  const [route, setRoute] = useState(parseRoute());
  const [unreadCount, setUnreadCount] = useState(0);
  const [roomNews, setRoomNews] = useState(false);
  const [projectsRevision, setProjectsRevision] = useState(0);
  const [myProjects, setMyProjects] = useState([]);
  const [adminMessages, setAdminMessages] = useState([]);
  const [feedbackRequest, setFeedbackRequest] = useState(null);
  const [deskFileDrag, setDeskFileDrag] = useState(null);
  const [deskDropNotice, setDeskDropNotice] = useState(null);
  const [incomingPaperFile, setIncomingPaperFile] = useState(null);
  const [incomingPaperFolder, setIncomingPaperFolder] = useState(null);
  const deskDragDepth = useRef(0);
  const deskDropNoticeTimer = useRef(null);
  const offeredErrorReports = useRef(new Set());
  const [showMacosDownloadBanner, setShowMacosDownloadBanner] = useState(
    () => !DESKTOP && macosBannerIsDue(),
  );
  // Papol's answer, heard after this window opened: closed on another
  // device, or never closed and held back until that was known.
  useEffect(() => {
    const look = () => setShowMacosDownloadBanner(!DESKTOP && macosBannerIsDue());
    window.addEventListener(FEATURE_STATES_TAKEN, look);
    return () => window.removeEventListener(FEATURE_STATES_TAKEN, look);
  }, []);

  // An authenticated user is signed in; guest is the public fallback.
  const mode = user ? 'signed-in' : 'guest';

  const offerErrorReport = useCallback((error, area) => {
    const report = unexpectedDesktopErrorReport(error, area, {
      runtime: DESKTOP ? 'desktop' : 'web',
      surface: window.__PAPOL_ENV__?.surface,
      platform: navigator.platform,
    });
    if (offeredErrorReports.current.has(report.signature)) return;
    offeredErrorReports.current.add(report.signature);
    void recordDiagnosticEvent({
      level: 'error', component: 'frontend', event: 'unexpected_error',
      message: error?.message || String(error),
      fields: { error_type: error?.name || typeof error, operation: area },
    });
    setFeedbackRequest((current) => current || ({
      key: `error:${report.signature}`,
      content: report.content,
      reportError: true,
    }));
  }, []);

  // A path no page answers, moved to in the app or arrived at from outside,
  // is offered as a report.
  useEffect(() => {
    reportUnknownPage = (path) => offerErrorReport(new Error(`No page at ${path}`), 'navigation');
    return () => { reportUnknownPage = () => {}; };
  }, [offerErrorReport]);

  // Every runtime offers to report an unexpected error: an error nobody
  // hears about is an error that stays.
  useEffect(() => {
    const onError = (event) => offerErrorReport(event.error || event.message, 'JavaScript runtime');
    const onRejection = (event) => offerErrorReport(event.reason, 'unhandled promise');
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, [offerErrorReport]);

  useEffect(() => {
    if (!DESKTOP) return undefined;
    if (startupError) offerErrorReport(startupError, 'desktop startup');
    void recordDiagnosticEvent({
      component: 'frontend', event: 'mounted', fields: { surface: 'desk' },
    });
    // What the synchronizer already learned comes first, so a window opened
    // without a network still carries yesterday's answer; then ask, because
    // the user may have just installed the version that fixes it.
    void (async () => {
      const remembered = await nativeCompatibilityVerdict();
      if (remembered) setClientCompatibility({ verdict: remembered });
      await checkClientCompatibility();
    })();
    const onNativeError = (event) => offerErrorReport(
      event.detail?.error || 'Unknown native command error',
      event.detail?.area || 'native command',
    );
    window.addEventListener(REPORTABLE_NATIVE_ERROR_EVENT, onNativeError);
    return () => {
      window.removeEventListener(REPORTABLE_NATIVE_ERROR_EVENT, onNativeError);
    };
  }, [offerErrorReport, startupError]);

  useEffect(() => {
    const importIntoDesk = mode === 'signed-in';
    const openInViewer = DESKTOP && mode === 'guest';
    // A visitor on the web: the PDFs are kept for the nook they are about
    // to sign in to, and its upload takes them once they have.
    const keepForSignIn = !DESKTOP && mode === 'guest';
    const resetDrag = () => {
      deskDragDepth.current = 0;
      setDeskFileDrag(null);
    };
    const showNotice = (message) => {
      setDeskDropNotice(message);
      window.clearTimeout(deskDropNoticeTimer.current);
      deskDropNoticeTimer.current = window.setTimeout(
        () => setDeskDropNotice(null), 4000,
      );
    };
    const dragEnter = (event) => {
      if (!carriesFiles(event.dataTransfer) || event.defaultPrevented) return;
      event.preventDefault();
      deskDragDepth.current += 1;
      setDeskFileDrag(deskFileDragState(event.dataTransfer));
    };
    const dragOver = (event) => {
      if (!carriesFiles(event.dataTransfer) || event.defaultPrevented) return;
      event.preventDefault();
      const state = deskFileDragState(event.dataTransfer);
      event.dataTransfer.dropEffect = state === 'reject' ? 'none' : 'copy';
      setDeskFileDrag(state);
    };
    const dragLeave = (event) => {
      if (!carriesFiles(event.dataTransfer)) return;
      deskDragDepth.current = Math.max(0, deskDragDepth.current - 1);
      if (deskDragDepth.current === 0) setDeskFileDrag(null);
    };
    const drop = async (event) => {
      if (!carriesFiles(event.dataTransfer)) return;
      resetDrag();
      if (event.defaultPrevented) return;
      event.preventDefault();
      // A folder is one an agent gathered (USER_STORIES.md §2c): it opens
      // the folder's review. Its entry is read now, while the drop lasts.
      if (keepForSignIn) {
        const pdfs = Array.from(event.dataTransfer.files || []).filter(isPdfFile);
        if (!pdfs.length) {
          showNotice('Papol’s Desk only supports PDF files.');
          return;
        }
        if (await handOverDroppedPdfs(pdfs)) navigate('/signin');
        else showNotice('Sign in to add papers.');
        return;
      }
      // Read now: the shelf open when the files were let go, not whatever
      // the nook shows once they have been read.
      const shelf = openShelf();
      const folder = droppedFolder(event.dataTransfer);
      if (folder) {
        if (openInViewer) {
          showNotice('Sign in to add a folder of papers.');
          return;
        }
        setDeskDropNotice(null);
        setIncomingPaperFolder({ uuid: globalThis.crypto.randomUUID(), entry: folder, shelf });
        navigate(dropPlace(shelf));
        return;
      }
      const files = Array.from(event.dataTransfer.files || []);
      // Several PDFs are a batch: the folder's review takes them, as it
      // takes a folder with no manifest.
      const several = severalPdfs(files);
      if (several.length) {
        if (openInViewer) {
          showNotice('Sign in to add several papers at once.');
          return;
        }
        setDeskDropNotice(null);
        setIncomingPaperFolder({ uuid: globalThis.crypto.randomUUID(), files: several, shelf });
        navigate(dropPlace(shelf));
        return;
      }
      if (files.length !== 1) {
        showNotice(files.length ? 'Papol’s Desk only supports PDF files.' : 'Drop a PDF to import.');
        return;
      }
      if (!isPdfFile(files[0])) {
        showNotice('Papol’s Desk only supports PDF files.');
        return;
      }
      setDeskDropNotice(null);
      if (openInViewer) {
        try {
          await openDroppedPdf(files[0]);
        } catch (error) {
          showNotice(error instanceof Error ? error.message : String(error));
        }
        return;
      }
      setIncomingPaperFile({ uuid: globalThis.crypto.randomUUID(), file: files[0], shelf });
      navigate(dropPlace(shelf));
    };
    window.addEventListener('dragenter', dragEnter);
    window.addEventListener('dragover', dragOver);
    window.addEventListener('dragleave', dragLeave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', dragEnter);
      window.removeEventListener('dragover', dragOver);
      window.removeEventListener('dragleave', dragLeave);
      window.removeEventListener('drop', drop);
      window.clearTimeout(deskDropNoticeTimer.current);
    };
  }, [mode]);

  // PDFs dropped in the viewer, handed over on the way here: the nook's
  // upload takes them as if they had been dropped on it. On the web they
  // come with the page load; in the Mac app the viewer window raises this
  // one, so they are looked for each time it comes forward, and with no
  // account the one PDF opens in a viewer of its own, as a drop here does.
  useEffect(() => {
    if (!DESKTOP && mode !== 'signed-in') return undefined;
    let taking = false;
    const take = async () => {
      if (taking) return;
      taking = true;
      const files = await takeDroppedPdfs();
      taking = false;
      if (!files.length) return;
      if (DESKTOP && mode !== 'signed-in') {
        if (files.length === 1) {
          try {
            await openDroppedPdf(files[0]);
          } catch {
            // The viewer that was dropped on is still open; nothing is lost.
          }
        } else {
          setDeskDropNotice('Sign in to add several papers at once.');
          window.clearTimeout(deskDropNoticeTimer.current);
          deskDropNoticeTimer.current = window.setTimeout(() => setDeskDropNotice(null), 4000);
        }
        return;
      }
      const uuid = globalThis.crypto.randomUUID();
      // Dropped in a viewer, where no shelf is open: the default shelf.
      if (files.length > 1) setIncomingPaperFolder({ uuid, files, shelf: null });
      else setIncomingPaperFile({ uuid, file: files[0], shelf: null });
      navigate(DROP_PLACE, { replace: !DESKTOP });
    };
    void take();
    if (!DESKTOP) return undefined;
    window.addEventListener('focus', take);
    return () => window.removeEventListener('focus', take);
  }, [mode]);

  // Back and Forward return a page scrolled where it was left; a move
  // within the app (navigate) starts the next page at its top.
  const restoreScroll = useRef(null);
  useEffect(() => {
    if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
    const onRouteChange = (event) => {
      restoreScroll.current = event.isTrusted ? window.history.state?.papolScroll ?? 0 : null;
      setRoute(parseRoute());
    };
    window.addEventListener('popstate', onRouteChange);
    return () => window.removeEventListener('popstate', onRouteChange);
  }, []);
  // Back from the viewer or a canvas loads this page anew: it is scrolled
  // to where it was when the link was pressed (routeAppLinks).
  useEffect(() => {
    const top = window.history.state?.papolScroll;
    const arrival = window.performance?.getEntriesByType?.('navigation')[0]?.type;
    if (!top || arrival !== 'back_forward') return undefined;
    return returnToScroll(top);
  }, []);
  useLayoutEffect(() => {
    if (restoreScroll.current == null) return;
    window.scrollTo(0, restoreScroll.current);
    const pane = pageScroller();
    if (pane) pane.scrollTop = restoreScroll.current;
    restoreScroll.current = null;
  }, [route]);
  // A jacket opened from the Lounge or someone's nook is left for it with
  // Escape, and in the Mac app with Cmd-[ as well, as Back does.
  const leaveJacket = useRef(null);
  useEffect(() => {
    const onKey = (event) => {
      if (!leaveJacket.current) return;
      const macBack = DESKTOP && event.metaKey && event.key === '[' && !event.shiftKey && !event.altKey && !event.ctrlKey;
      if (!macBack && !escapeIsFree(event)) return;
      event.preventDefault();
      leaveJacket.current();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // One arrived at leaves for the nook, whose path replaces it; this runs
  // after the Back listener above is in place, so the move is heard.
  useEffect(() => {
    if (route.page !== 'unknown') return;
    reportUnknownPage(route.path);
    navigate('/', { replace: true });
  }, [route]);
  useEffect(() => {
    if (route.page !== 'home') return;
    const path = nookPathFromQuery(window.location.search);
    if (path) navigate(path, { replace: true });
  }, [route]);

  useEffect(() => {
    const initialRoute = parseRoute();
    if (startupUser) {
      // The local desktop identity is already on screen. Server auth now
      // refreshes network capability and profile data in the background.
      if (getToken()) {
        refreshStartupUser(startupUser).then(setUser).catch(() => {});
      }
      return;
    }
    if (initialRoute.page === 'paper') {
      if (getToken()) {
        getMe().then(setUser).catch(() => { forgetLastMember(); setUser(null); return storeCredential(null); }).finally(() => setAuthChecked(true));
      } else {
        setAuthChecked(true);
      }
      return;
    }
    if (!getToken()) {
      setUser(null);
      setAuthChecked(true);
      return;
    }
    getMe()
      .then(setUser)
      .catch(async () => {
        // A stale session becomes an ordinary guest session, and what was
        // kept of the member goes with it.
        forgetLastMember();
        await storeCredential(null);
        setUser(null);
      })
      .finally(() => setAuthChecked(true));
  }, []);

  useEffect(() => {
    if (user && !DESKTOP) rememberLastMember(user);
  }, [user]);

  // Presence is a renewable hint, not a promise that a browser closed
  // cleanly. A hidden window goes quiet and naturally becomes offline.
  useEffect(() => {
    if (!user) return undefined;
    const heartbeat = () => {
      if (document.visibilityState === 'visible' && navigator.onLine !== false) markPresent().catch(() => {});
    };
    heartbeat();
    const timer = window.setInterval(heartbeat, 60_000);
    document.addEventListener('visibilitychange', heartbeat);
    window.addEventListener('focus', heartbeat);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', heartbeat);
      window.removeEventListener('focus', heartbeat);
    };
  }, [user?.uuid]);

  useEffect(() => {
    if (!user) {
      setUnreadCount(0);
      return;
    }
    // The Inbox reads its own lines by showing them, and says so itself:
    // a count asked for here could come back after and undo it.
    if (route.page === 'inbox') return;
    getNotifications()
      .then((d) => setUnreadCount(d.notifications.filter((n) => !n.read).length))
      .catch(() => {});
  }, [user, route]);

  // Whether the Lounge has anything I have not seen, or a friend request
  // I have not answered, asked as I move about. Opening the room answers
  // the first: the room says so itself. A request goes on lighting the
  // dot each time I leave the room, until it is answered.
  useEffect(() => {
    if (!user) {
      setRoomNews(false);
      forgetFriends();
      forgetLounge();
      return;
    }
    if (route.page === 'room') return;
    getRoomNews()
      .then((d) => setRoomNews(Boolean(d.news)))
      .catch(() => {});
  }, [user?.uuid, route]);

  // The projects I am in, for the Mac app's sidebar.
  useEffect(() => {
    if (!user) {
      setMyProjects([]);
      return;
    }
    listProjects()
      .then((projects) => {
        const mine = projects.filter((project) => project.is_member);
        setMyProjects(mine);
      })
      .catch(() => {});
  }, [user, route, projectsRevision]);

  useEffect(() => {
    let cancelled = false;
    if (mode !== 'signed-in' || !getToken()) {
      setAdminMessages([]);
      return undefined;
    }
    getPendingAdminMessages()
      .then((messages) => {
        if (!cancelled) setAdminMessages(messages);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [user?.uuid, mode]);

  // The server refused a request for want of a session: a visitor opened a
  // link to something that needs one, or a session this Papol still held
  // has ended. Either way the answer is the sign-in page, not an error where
  // the page should be, and it leads back here once they have signed in.
  //
  // The desktop's synchronizer hears the same refusal on its own requests;
  // it is answered the same way, from the sync prompt below.
  const askToSignIn = useCallback(() => {
    void storeCredential(null);
    // The desktop keeps the owner's local identity and work through a
    // rejected credential; only network access is gone until they sign in.
    if (!DESKTOP) setUser(null);
    const { page } = parseRoute();
    if (page === 'signin' || page === 'join') return;
    const here = `${stripAppBase(window.location.pathname)}${window.location.search}`;
    navigate(here === '/' ? '/signin' : `/signin?next=${encodeURIComponent(here)}`);
  }, []);
  useEffect(() => subscribeUnauthenticated(askToSignIn), [askToSignIn]);

  // A document window asked for an account: a PDF opened from disk is being
  // added to a nook. Signing in happens here, in the Desk window.
  const signedInUser = useRef(user);
  signedInUser.current = user;
  useEffect(() => subscribeSignInRequests((request) => {
    if (!signedInUser.current) navigate(request?.register ? '/join' : '/signin');
  }), []);

  // Viewer and board windows have separate WebKit storage. Adopt an account
  // signed in there so the permanent Desk reflects it immediately.
  useEffect(() => subscribeNativeData((payload) => {
    if (!payload?.accountUuid || !payload.profile) return;
    setNativeAccount(payload.accountUuid);
    setUser(payload.profile);
    setAuthChecked(true);
  }), []);

  // A browser handoff is also a freshness boundary: reconcile account data
  // while the handed-off PDF is being opened.
  useEffect(() => subscribeNativeHandoffs(() => {
    void scheduleAutomaticNativeSync();
  }), []);

  // A document user can reveal its paper in the permanent Desk window.
  // Use the complete nook rather than whichever shelf or tag happened to be
  // open, so the selected row is always present in the list.
  useEffect(() => subscribeShowPaperRequests((paperSha256) => {
    rememberListing('all');
    const path = `/paper/${paperName(paperSha256)}`;
    const mountedPath = appPath(path);
    if (`${window.location.pathname}${window.location.search}` === mountedPath) {
      setRoute(parseRoute());
    } else {
      navigate(path);
    }
  }), []);

  const [managingNook, setManagingNook] = useState(false);
  const [desktopNotice, setDesktopNotice] = useState(null);
  const [syncRefresh, setSyncRefresh] = useState(0);
  // The desktop sidebar lists the user's shelves and tags, so the desktop
  // app keeps their nook loaded beside whatever is open.
  const nookState = useNook(DESKTOP && user ? user.uuid : null, route);
  const desktopListing = resolveListing(route, user, {
    search: window.location.search,
    lastShown: lastShownListing(),
  });
  // The Mac window's mode (DesktopChrome.jsx, desktopModes): the Lounge
  // turns it on, the nook's own lists turn it off, and every other page
  // keeps the mode it was opened in.
  const [loungeMode, setLoungeMode] = useState(() => DESKTOP && (route.page === 'room' || route.page === 'thread'));
  useEffect(() => {
    if (!DESKTOP) return;
    if (route.page === 'room' || route.page === 'thread') setLoungeMode(true);
    else if (isBrowsing(route, user) && route.page !== 'paper') setLoungeMode(false);
  }, [route, user?.uuid]);
  const lounge = useLounge();
  const friends = useFriends(DESKTOP && Boolean(user));
  const pickLounge = (patch) => {
    setLounge(patch);
    if (route.page !== 'room') navigate(ROOM_PATH);
  };
  const desktopModeItems = user ? desktopModes({
    mode: loungeMode ? 'lounge' : 'nook',
    nookPath: listingPath(lastShownListing() || 'all'),
    roomNews,
  }) : [];
  // Another member signed in: the digs kept for the last one are not theirs.
  useEffect(() => { forgetMyDigs(); }, [user?.uuid]);
  const myDigs = useMyDigs(DESKTOP && Boolean(user));
  const desktopGroups = desktopNavigation({
    user, route, unreadCount, projects: myProjects, nook: nookState.nook, listing: desktopListing, digCount: myDigs.digs?.length ?? null,
    mode: loungeMode ? 'lounge' : 'nook', lounge, friends: friends?.friends ?? [], sent: friends?.sent_people ?? [], onPickLounge: pickLounge,
  });
  useDesktopShortcuts({ groups: desktopGroups, modes: desktopModeItems, onNavigate: navigate });

  const handleAuth = ({ token, user }) => {
    const requestedPage = new URLSearchParams(window.location.search).get('next');
    const currentPath = stripAppBase(window.location.pathname || '/');
    const candidate = requestedPage || currentPath;
    // Only our own pages, and only ones worth being returned to. A
    // visitor who signed in to keep a paper somebody shared with them is
    // brought back to the link they were reading, where the paper is
    // still theirs to add; one who followed an email to their Inbox lands
    // in it.
    const returnTo = returnAfterSignIn(candidate);
    // login/register already persisted the credential for this account.
    setUser(user);
    // Surfaces of their own, built and served separately from this one:
    // reaching them is a navigation, not a route change.
    if (returnTo.startsWith('/boards/') || returnTo.startsWith('/viewer/')) {
      window.location.replace(appPath(returnTo));
      return;
    }
    navigate(returnTo);
  };

  const handleLogout = async () => {
    // In the browser there is nothing local to lose: no downloaded papers, no
    // offline changes. Only the desktop app, which keeps both on the machine,
    // has to ask before throwing them away.
    if (DESKTOP) {
      let pending = null;
      try { pending = await pendingLocalChanges(); } catch { /* still allow sign-out */ }
      const warning = pending > 0
        ? `Signing out deletes this account's downloaded data and local changes from this Mac. ` +
          `${pending} unsynced ${pending === 1 ? 'change will' : 'changes will'} be permanently lost. Sign out?`
        : `Signing out deletes this account's downloaded data and local changes from this Mac. ` +
          'Any unsynced changes will be permanently lost. Sign out?';
      const leave = await confirmAction(warning, { confirmLabel: 'Sign out' });
      if (!leave) return;
    }
    try {
      await logout(user?.uuid);
    } catch (error) {
      const message = `Could not delete local account data: ${error.message}`;
      if (DESKTOP) {
        setDesktopNotice(message);
        window.setTimeout(() => setDesktopNotice(null), 5000);
      } else {
        window.alert(message);
      }
      return;
    }
    forgetLastMember();
    setUser(null);
    navigate('/');
  };

  if (!authChecked && !DESKTOP && NOOK_PAGES.has(route.page)) {
    // A member coming back to their nook: the bar alone while the sign-in
    // is checked, as it stays while the nook comes.
    return (
      <>
        <div className="app has-way" data-page={route.page}>
          <WayBar route={route} />
          <main className="main-content"><div className="nook is-desk" /></main>
          <WayFoot macDownloadUrl={MACOS_DOWNLOAD_URL} />
        </div>
      </>
    );
  }

  if (!authChecked) {
    return (
      <>
        <div className="loading"><Working label="Loading…" /></div>
      </>
    );
  }

  const goBack = () => {
    if (window.history.length > 1) {
      window.history.back();
    } else {
      navigate('/');
    }
  };
  const backHref = window.history.state?.papolBackHref || appPath('/');

  // A jacket always has a Back, and it always leads to a place works
  // are kept: the nook or Desk this one was opened from, or — for a link
  // someone was sent, with no such place behind it — the user's own nook,
  // and the Desk for a visitor. It used to be hidden whenever the page
  // was not reached by an in-app click, which includes every return from
  // the viewer: the most travelled road onto this page had no way off it.
  const jacketBack = jacketBackTarget({ origin: readJacketOrigin(), userUuid: user?.uuid });
  const goBackFromJacket = () => {
    // When that place is the entry just behind this one, step back onto it
    // rather than stacking a second copy of it on top.
    if (window.history.state?.papolBackHref === mountedPath(jacketBack.path)) window.history.back();
    else navigate(jacketBack.path);
  };
  // The step back a jacket shows when it was opened from somewhere other
  // than the member's own nook: the Lounge, or someone else's nook. From
  // their own nook the list is beside it already, and Papol leads there.
  const onJacket = route.page === 'paper' || route.page === 'board';
  // A thread lives in the Lounge alone, so its jacket always steps back
  // there, wherever it was opened from.
  const goBackFromThread = () => {
    if (window.history.state?.papolBackHref === mountedPath(ROOM_PATH)) window.history.back();
    else navigate(ROOM_PATH);
  };
  // One started in a project's lounge is read there, in the project's frame.
  const toProjectThread = (thread) => navigate(`/project/${thread.project.uuid}/thread/${thread.uuid}`, { replace: true });
  const threadFrom = { path: ROOM_PATH, label: ROOM, href: mountedPath(ROOM_PATH), onBack: goBackFromThread };
  const jacketFrom = route.page === 'thread' && user ? threadFrom
    : onJacket && user && jacketBack.path !== '/'
      ? { ...jacketBack, href: mountedPath(jacketBack.path), onBack: goBackFromJacket }
      : null;
  leaveJacket.current = jacketFrom ? jacketFrom.onBack : null;

  const guestNeedsSignIn = mode === 'guest' && SIGN_IN_PAGES.has(route.page);

  const routeAppLinks = (event) => {
    const anchor = event.target.closest?.('a[href^="/"]');
    const href = anchor?.getAttribute('href');
    // A control inside a link is its own action. This runs on the way down, before
    // that control's handler could stop the click, so it has to step aside.
    const control = event.target.closest?.('button, input, select, textarea');
    if (control && anchor?.contains(control)) return;
    // A link that leaves for the viewer or a canvas is followed by the
    // browser, and Back from there returns this page where it was.
    if (anchor) keepScroll();
    if (
      // Cmd-, Ctrl-, Shift- or middle-click: the browser opens a tab.
      event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
      !href ||
      // A place on this page: the browser scrolls to it.
      href.startsWith('#') ||
      anchor.hasAttribute('download') ||
      // A Back link steps back itself, onto the entry behind when it can.
      anchor.hasAttribute('data-back') ||
      anchor.hasAttribute('data-document') ||
      (anchor.target && anchor.target !== '_self')
    ) return;
    const destination = new URL(href, window.location.origin);
    if (destination.origin !== window.location.origin) return;
    const routePath = stripAppBase(destination.pathname);
    // The canvas and the viewer are applications of their own: the browser
    // goes there, as it would from any page.
    if (OTHER_APPLICATIONS.some((prefix) => routePath.startsWith(prefix))) return;
    event.preventDefault();
    // Papol's mark, or any other way home, pressed: whatever stands over
    // the nook (an upload's form) is put away, even when the address is
    // the nook's already and the move itself would change nothing.
    if (routePath === '/' && !destination.search) window.dispatchEvent(new Event(GOING_HOME));
    // A place named on the page it leads to (a dig on a jacket) goes with it.
    navigate(`${routePath}${destination.search}${destination.hash}`);
  };

  // The page a visitor lands on offers Papol to try and nothing else: no
  // announcement over it, and no Feedback button over its text.
  const onLanding = route.page === 'home' && !user && !DESKTOP;

  const macosDownloadBanner = showMacosDownloadBanner && !onLanding && (
    <div className="macos-download-banner" role="status">
      <span>Papol for Mac: read your papers offline.</span>
      <a href={MACOS_DOWNLOAD_URL} target="_blank" rel="noreferrer">
        Download
      </a>
      <button
        type="button"
        className="dismiss-button macos-download-banner-dismiss"
        aria-label="Dismiss macOS app announcement"
        onClick={() => {
          // The banner can still be dismissed for this visit when storage
          // is unavailable, which is what a refused write reports.
          setFeatureState(MACOS_DOWNLOAD_BANNER_DISMISSED, true);
          setShowMacosDownloadBanner(false);
        }}
      >
        ×
      </button>
    </div>
  );

  const feedbackDialog = feedbackRequest && (
    <FeedbackDialog
      key={feedbackRequest.key}
      submit={submitFeedback}
      initialContent={feedbackRequest.content}
      reportError={feedbackRequest.reportError}
      onClose={() => setFeedbackRequest(null)}
    />
  );

  const adminMessageDialog = adminMessages.length > 0 && (
    <AdminMessageDialog
      key={adminMessages[0].uuid}
      message={adminMessages[0]}
      onDismissed={(uuid) => {
        setAdminMessages((messages) => messages.filter((message) => message.uuid !== uuid));
      }}
    />
  );

  // A signed-in member on the web finds their way by one bar over every
  // page (Way.jsx), which carries each page's way back as well.
  const hasWay = Boolean(user) && !DESKTOP;
  // Those pages all draw the one nook, kept mounted as a member moves
  // through it so its list, filters and scroll are there on the way Back.
  // A paper or board opened from the Lounge is still in the Lounge: its
  // jacket is drawn there, beside the Lounge's rail and over its rows, not
  // in the nook beside the member's shelves.
  // A thread lives in the Lounge alone, so it is always drawn there.
  const inLounge = hasWay && (route.page === 'room' || route.page === 'thread' || (onJacket && jacketBack.path === ROOM_PATH));
  const inNook = hasWay && NOOK_PAGES.has(route.page) && !inLounge;

  // Keyed by identity: changing accounts remounts every page so no nook or
  // private paper state can survive an identity boundary.
  // The boundary is keyed by the route, so a crash stays on the page that
  // raised it and leaving that page starts clean.
  const pages = (
    <ErrorBoundary
      key={inNook ? 'nook' : inLounge ? 'lounge' : `${route.page}:${route.uuid ?? ''}`}
      area={`the ${route.page} page`}
    >
    <main className="main-content" key={`${mode}:${user?.uuid ?? 'none'}`}>
      {guestNeedsSignIn ? (
        <AuthPage onAuth={handleAuth} initialMode="login" />
      ) : (
      <>
      {inNook ? (
          <Nook
            userUuid={user.uuid}
            currentUser={user}
            onSelectPaper={(sha256) => navigate(`/paper/${paperName(sha256)}`)}
            onSelectBoard={(uuid) => navigate(uuid ? `/board/${uuid}` : '/')}
            shelf={route.page === 'shelf' ? route.uuid : route.shelf ?? null}
            marked={route.page === 'marked' || Boolean(route.marked)}
            digs={route.page === 'digs'}
            board={route.page === 'board' ? route.uuid : route.page === 'paper' ? route.board ?? null : null}
            project={route.page === 'project' ? route.uuid : null}
            paper={route.page === 'paper' ? route.uuid : null}
            renderPaper={(name, refreshNook, { handle = null, filed = null } = {}) => (
              <PaperJacket
                key={name}
                handle={handle}
                filed={filed}
                paperSha256={name}
                currentUser={user}
                hideBack
                onChanged={refreshNook}
                onSelectPaper={(sha256) => navigate(`/paper/${paperName(sha256)}`)}
                onReportableError={offerErrorReport}
              />
            )}
            renderProject={(uuid, refreshNook) => (
              <ProjectPage
                key={uuid}
                projectUuid={uuid}
                board={route.board ?? null}
                thread={route.thread ?? null}
                onOpenThread={openProjectThread(uuid)}
                currentUser={user}
                onChanged={() => setProjectsRevision((r) => r + 1)}
                // The nook lists the projects its member is in: asked again
                // on leaving, so the one just left is not still a card there.
                onLeft={() => { refreshNook?.(); navigate('/', { replace: true }); }}
                onOpenBoard={openProjectBoard(uuid)}
                onOpenCanvas={openBoardCanvas}
              />
            )}
            onOpenProject={(uuid) => {
              setProjectsRevision((r) => r + 1);
              navigate(`/project/${uuid}`);
            }}
            onOpenCanvas={openBoardCanvas}
            incomingPaperFile={incomingPaperFile}
            onIncomingPaperFileHandled={() => setIncomingPaperFile(null)}
            incomingPaperFolder={incomingPaperFolder}
            onIncomingPaperFolderHandled={() => setIncomingPaperFolder(null)}
          />
      ) : route.page === 'home' &&
        (user ? (
          <Nook
            userUuid={user.uuid}
            currentUser={user}
            onSelectPaper={(sha256) => navigate(`/paper/${paperName(sha256)}`)}
            onSelectBoard={openBoard}
          />
        ) : DESKTOP ? (
          // The desktop app opens on signing in, not on a pitch for Papol.
          <AuthPage onAuth={handleAuth} initialMode="login" />
        ) : (
          <HomePage currentUser={user} />
        ))}
      {route.page === 'nook' && (
        <Nook
          onReportableError={offerErrorReport}
          userUuid={route.uuid}
          currentUser={user}
          onSelectPaper={(sha256) => navigate(`/paper/${paperName(sha256)}`)}
          onSelectBoard={openBoard}
          initialSection={route.section}
          onBack={hasWay ? undefined : goBack}
          backHref={backHref}
        />
      )}
      {!inNook && !inLounge && route.page === 'paper' && (
        <PaperJacket
          paperSha256={route.uuid}
          currentUser={user}
          onRead={DESKTOP ? (href) => openDesktopDocumentWindow(href, 'popup,width=1100,height=820') : undefined}
          hideBack={hasWay}
          onBack={goBackFromJacket}
          backHref={mountedPath(jacketBack.path)}
          backLabel={jacketBack.label}
          onSelectPaper={(sha256) => navigate(`/paper/${paperName(sha256)}`)}
          onReportableError={offerErrorReport}
        />
      )}
      {!inNook && !inLounge && route.page === 'board' && (
        <BoardJacket
          boardUuid={route.uuid}
          onOpen={openBoardCanvas}
          hideBack={hasWay}
          onBack={goBackFromJacket}
          onDeleted={() => navigate(jacketBack.path, { replace: true })}
          backHref={mountedPath(jacketBack.path)}
          backLabel={jacketBack.label}
        />
      )}
      {!inLounge && route.page === 'thread' && (
        <ThreadJacket
          threadUuid={route.uuid}
          currentUser={user}
          hideBack={hasWay || DESKTOP}
          onBack={goBackFromThread}
          backHref={mountedPath(ROOM_PATH)}
          backLabel={ROOM}
          onRemoved={() => navigate(ROOM_PATH, { replace: true })}
          onProject={toProjectThread}
        />
      )}
      {(route.page === 'room' || inLounge) && (
        <Room
          currentUser={user}
          onSeen={() => setRoomNews(false)}
          onLeave={route.page === 'thread' ? goBackFromThread : goBackFromJacket}
          jacketTitled={route.page !== 'thread'}
          jacket={!inLounge || route.page === 'room' ? null : route.page === 'thread' ? (
            <ThreadJacket
              key={route.uuid}
              threadUuid={route.uuid}
              currentUser={user}
              hideBack
              onBack={goBackFromThread}
              onRemoved={() => navigate(ROOM_PATH, { replace: true })}
              onProject={toProjectThread}
            />
          ) : route.page === 'paper' ? (
            <PaperJacket
              key={route.uuid}
              paperSha256={route.uuid}
              currentUser={user}
              hideBack
              onBack={goBackFromJacket}
              onSelectPaper={(sha256) => navigate(`/paper/${paperName(sha256)}`)}
              onReportableError={offerErrorReport}
            />
          ) : (
            <BoardJacket
              key={route.uuid}
              boardUuid={route.uuid}
              onOpen={openBoardCanvas}
              hideBack
              onDeleted={() => navigate(ROOM_PATH, { replace: true })}
            />
          )}
        />
      )}
      {route.page === 'projects' && (
        <ProjectsPage
          currentUser={user}
          onOpenProject={(uuid) => navigate(`/project/${uuid}`)}
          onChanged={() => setProjectsRevision((r) => r + 1)}
        />
      )}
      {!inNook && route.page === 'project' && (
        <ProjectPage
          key={route.uuid}
          projectUuid={route.uuid}
          board={route.board ?? null}
          paper={route.paper ?? null}
          thread={route.thread ?? null}
          onOpenThread={openProjectThread(route.uuid)}
          currentUser={user}
          onBack={goBack}
          backHref={backHref}
          onChanged={() => setProjectsRevision((r) => r + 1)}
          onLeft={() => navigate('/projects', { replace: true })}
          onOpenBoard={openProjectBoard(route.uuid)}
          onOpenPaper={openProjectPaper(route.uuid)}
          onOpenCanvas={openBoardCanvas}
          onRead={DESKTOP ? (href) => openDesktopDocumentWindow(href, 'popup,width=1100,height=820') : undefined}
        />
      )}
      {route.page === 'invitation' && (
        <InvitationPage
          code={route.code}
          currentUser={user}
          onOpenProject={(uuid, options) => navigate(`/project/${uuid}`, options)}
          onChanged={() => setProjectsRevision((r) => r + 1)}
        />
      )}
      {!hasWay && route.page === 'inbox' && (
        <InboxPage onUnread={setUnreadCount} />
      )}
      {route.page === 'admin' &&
        (user && user.is_admin ? (
          <AdminPage />
        ) : (
          <div className="panel">
            <p className="panel-note">Admin access only.</p>
          </div>
        ))}
      {route.page === 'about' && <AboutPage />}
      {route.page === 'learn' && <LearnPage />}
      {route.page === 'join' && (
        <AuthPage onAuth={handleAuth} initialMode="register" />
      )}
      {route.page === 'signin' && (
        <AuthPage onAuth={handleAuth} initialMode="login" />
      )}
      {route.page === 'reset-password' && (
        <AuthPage onAuth={handleAuth} initialMode="reset" resetToken={route.token} />
      )}
      {hasWay && (route.page === 'profile' || route.page === 'inbox') && (
        <YouPage
          key={route.page}
          initialView={route.page === 'inbox' ? 'inbox' : 'activity'}
          user={user}
          unreadCount={unreadCount}
          onUnread={setUnreadCount}
          onUserUpdated={setUser}
          onLogout={handleLogout}
          onSync={() => {
            nookState.reload();
            setSyncRefresh((revision) => revision + 1);
          }}
        />
      )}
      {!hasWay && route.page === 'profile' &&
        (user ? (
          <ProfilePage
            user={user}
            onUserUpdated={setUser}
            onLogout={handleLogout}
            onSync={() => {
              nookState.reload();
              setSyncRefresh((revision) => revision + 1);
            }}
          />
        ) : null)}
      </>
      )}
    </main>
    </ErrorBoundary>
  );

  // Papol macOS: a sidebar of listings in place of the website masthead.
  // Reading happens in a three-pane browser — listing, list, paper — and every
  // other page fills the space beside the sidebar.
  if (DESKTOP) {
    return (
      <>
        <DeskFileDropFeedback
          state={deskFileDrag}
          message={deskDropNotice}
          opensViewer={mode === 'guest'}
          into={mode === 'signed-in' ? dropTarget() : null}
        />
        <CompatibilityGate />
        <SyncAttention onSignedOut={askToSignIn} onDetails={() => navigate('/profile')} />
        {adminMessageDialog}
        {feedbackDialog}
        {managingNook && nookState.nook && (
          <NookManager
            nook={nookState.nook}
            setNook={nookState.setNook}
            onChanged={nookState.reload}
            onClose={() => setManagingNook(false)}
            onTagDeleted={(tagUuid) => { if (desktopListing === `tag:${tagUuid}`) navigate('/'); }}
          />
        )}
        <div className={`desktop-app${loungeMode ? ' is-lounge' : ''}`} onClickCapture={routeAppLinks}>
          <DesktopSidebar
            groups={desktopGroups}
            modes={user ? desktopModeItems : null}
            finding={lounge.finding}
            onFind={() => pickLounge({ finding: !(lounge.finding && route.page === 'room') })}
            user={user}
            profileActive={route.page === 'profile'}
            onFeedback={() => setFeedbackRequest({ key: `manual:${Date.now()}`, content: '', reportError: false })}
            onManageNook={nookState.nook ? () => setManagingNook(true) : undefined}
            onPaperPlaced={nookState.nook ? nookState.reload : undefined}
            onNavigate={navigate}
            onReportableError={(report) => setFeedbackRequest((current) => current || ({
              key: `error:${report.signature}`,
              content: report.content,
              reportError: true,
            }))}
            onSync={() => {
              nookState.reload();
              setSyncRefresh((revision) => revision + 1);
            }}
            notice={desktopNotice}
          />
          {/* In Lounge mode a paper opens on its own, as other pages do,
              rather than beside the nook's list. */}
          {isBrowsing(route, user) && !(loungeMode && route.page === 'paper') ? (
            <DesktopBrowser
              key={`${mode}:${user.uuid}`}
              listing={desktopListing}
              route={route}
              currentUser={user}
              nookState={nookState}
              myDigs={myDigs}
              onNavigate={navigate}
              onOpenBoard={openBoardCanvas}
              onSyncRefresh={syncRefresh}
              incomingPaperFile={incomingPaperFile}
              onIncomingPaperFileHandled={() => setIncomingPaperFile(null)}
              incomingPaperFolder={incomingPaperFolder}
              onIncomingPaperFolderHandled={() => setIncomingPaperFolder(null)}
              onReportableError={offerErrorReport}
            />
          ) : (
            <div className="desktop-pane">
              <DesktopToolbar title={desktopTitle(route, user, myProjects)} back={jacketFrom} />
              <div className="desktop-scroll">
                <div className="desktop-content">{pages}</div>
              </div>
            </div>
          )}
        </div>
      </>
    );
  }

  // The pages inside a project fill the window: a member at work in a
  // project is not browsing Papol.
  const insideProject = user && PROJECT_PAGES.has(route.page) && !inNook;
  const askFeedback = () => setFeedbackRequest({ key: `manual:${Date.now()}`, content: '', reportError: false });
  return (
    <>
      <DeskFileDropFeedback state={deskFileDrag} message={deskDropNotice} folders={mode === 'signed-in'} into={mode === 'signed-in' ? dropTarget() : null} />
      {adminMessageDialog}
      {macosDownloadBanner}
      {!onLanding && (
        <button
          type="button"
          className="feedback-button"
          onClick={askFeedback}
          title="Report a bug or ask for a feature"
        >
          Feedback
        </button>
      )}
      {feedbackDialog}
      {/* Which page this URL opened, said out loud. The browser smoke
          test and the health probe read it to tell a link that arrived
          from one that quietly fell through to the home page. */}
      <div className={`app${insideProject ? ' is-project' : ''}${hasWay ? ' has-way' : ''}`} data-page={route.page} onClickCapture={routeAppLinks}>
        {hasWay && (
          <WayBar
            user={user}
            route={route}
            // Papol's mark leads back to the Lounge from what was opened
            // there, so only another place is named beside it.
            from={jacketFrom?.path === ROOM_PATH ? null : jacketFrom}
            inLounge={inLounge || (route.page === 'nook' && route.uuid !== user.uuid)}
            onJacket={onJacket || route.page === 'thread'}
            unreadCount={unreadCount}
            roomNews={roomNews}
          />
        )}
        {!hasWay && <header className="topnav">
          <a className="brand" href={appPath('/')}>Papol</a>
          <nav>
            <a href={appPath('/about')} className={route.page === 'about' ? 'active' : ''}>
              About
            </a>
          </nav>
          {/* From an invitation, signing in leads back to it. */}
          {mode === 'guest' && (
            <button className="primary" onClick={() => navigate(route.page === 'invitation' ? `/signin?next=${encodeURIComponent(invitationPath(route.code))}` : '/signin')}>
              Sign in
            </button>
          )}
        </header>}
        <WayShown.Provider value={hasWay}>{pages}</WayShown.Provider>
        {hasWay && !insideProject && <WayFoot macDownloadUrl={MACOS_DOWNLOAD_URL} onFeedback={onLanding ? null : askFeedback} />}
      </div>
    </>
  );
}
