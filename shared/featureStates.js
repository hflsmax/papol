// What Papol has already shown a user, or been told by them: its hints.
// Signed in, they are the account's and Papol's database is what decides
// (user_hints): a hint dismissed on one device is dismissed on every
// device, and a device new to the account shows none until it has asked.
// Signed out, there is no account, and they are this browser's.
//
// A device keeps a copy in its storage, under each state's key, so that
// what was answered is known at once and offline, and so the viewer, on
// the same origin as the app, and Admin read the same thing: the viewer
// sets these as they happen, and Admin can flip them to see a lesson
// again or bring back what was hidden. A new remembered state belongs
// here, so Admin lists it without changes.
//
// What belongs is a choice or a lesson: something a user said once, that goes
// on being true until they say otherwise, and that they must be able to take
// back. Three other things live in a browser's storage and none of them are
// that, which is the whole of the rule for deciding:
//
//   * A preference is the live state of a control, not an answer given once —
//     the ink width and colour, the tool in hand, the rail's width, the animal,
//     where a paper was left open (`papol_viewer_position_…`), where a board
//     was panned to (`papol_board_view_…`). Setting one again is how it is
//     undone, and the control that sets it is where that belongs.
//   * Anything in sessionStorage is one tab's memory, and this list is shown
//     in a different tab, which could neither read it nor clear it: the
//     handoff bar's "Not now", `papol.newBoardHint`, `papol.paperBrowserOpen`.
//     "Not now" is deliberately absent for that reason, and it is gone when
//     that tab closes anyway.
//   * Identity and machinery are not the user's answers to anything:
//     `papol_token`, `papol.localAccountUuid`, `papol.syncPreference`,
//     `papol.clientCompatibility`.
import { RETIRED_KEY } from './macHandoff.js';
import { hintsFromPapol, rememberState, sendUserStateNow, sessionMark, waitingState } from './userState.js';

export const LINK_NAVIGATION_TIP = {
  key: 'papol_learn_link_navigation',
  value: 'seen',
  name: 'Link navigation tip',
  description: 'The Learn Papol card that explains the return pill, shown the first time a user follows a link in the viewer.',
  setLabel: 'Shown',
  unsetLabel: 'Not shown',
};

export const LINK_CLIP_TIP = {
  key: 'papol_learn_link_clip',
  value: 'seen',
  name: 'Link clip tip',
  description: 'The Learn Papol card that says Cmd-click (Ctrl-click on Windows and Linux) keeps a figure or a table beside its link, shown under the link the first time a user presses a link to one in the viewer. That press shows the card and goes nowhere; every later press follows the link.',
  setLabel: 'Shown',
  unsetLabel: 'Not shown',
};

export const VISIBILITY_TIP = {
  key: 'papol_learn_visibility',
  value: 'seen',
  name: 'Visibility tip',
  description: 'The Learn Papol card that says each part of a paper in the nook can be private or public, shown the first time a user opens one of their own papers.',
  setLabel: 'Shown',
  unsetLabel: 'Not shown',
};

export const PROJECT_VISIBILITY_TIP = {
  key: 'papol_learn_project_visibility',
  value: 'seen',
  name: 'Project visibility tip',
  description: 'The Learn Papol card that says who in a project sees your digs and ink, shown when a user opens a paper with a project on, until they dismiss it with “Do not show again” ticked.',
  setLabel: 'Dismissed',
  unsetLabel: 'Not dismissed',
};

export const PROJECT_VIEW_TIP = {
  key: 'papol_learn_project_view',
  value: 'seen',
  name: 'Project view tip',
  description: 'The Learn Papol card under the viewer’s project button that says the button switches between the user’s own view of a paper and a project’s, shown the first time they open a paper one of their projects holds, until they dismiss it or press the button.',
  setLabel: 'Shown',
  unsetLabel: 'Not shown',
};

export const DARK_PAGES_TIP = {
  key: 'papol_learn_dark_pages',
  value: 'seen',
  name: 'Dark pages tip',
  description: 'The Learn Papol card under the viewer’s gear that says dark mode can be turned on there, shown until the user dismisses it, opens the gear or reads in dark mode.',
  setLabel: 'Shown',
  unsetLabel: 'Not shown',
};

export const LOUNGE_TIP = {
  key: 'papol_learn_lounge',
  value: 'seen',
  name: 'Lounge tip',
  description: 'The Learn Papol card under the way into the Lounge that says friends’ news is there, shown until the user dismisses it or goes to the Lounge.',
  setLabel: 'Shown',
  unsetLabel: 'Not shown',
};

export const NOOK_TIP = {
  key: 'papol_learn_nook_way',
  value: 'seen',
  name: 'Way back to the nook tip',
  description: 'The Learn Papol card under “My nook” on the website’s bar, shown while the user is in the Lounge, that says the button is the way back to their nook, until they dismiss it or press the button.',
  setLabel: 'Shown',
  unsetLabel: 'Not shown',
};

export const JACKET_TIP = {
  key: 'papol_learn_jacket_way',
  value: 'seen',
  name: 'Way back from a jacket tip',
  description: 'The Learn Papol card under Papol’s mark on the website’s bar, shown while the user is on a paper, board or thread opened from their nook or the Lounge, that says the mark is the way back there, until they dismiss it or press the mark.',
  setLabel: 'Shown',
  unsetLabel: 'Not shown',
};

export const RETURN_PILL_HIDDEN = {
  key: 'papol_link_return_pill',
  value: 'hidden',
  name: 'Return pill hidden',
  description: 'The user hid the viewer’s return pill; [ and ] still move through followed links.',
  setLabel: 'Hidden',
  unsetLabel: 'Visible',
};

export const ANNOTATION_STORAGE_NOTICE_HIDDEN = {
  key: 'papol_annotation_storage_notice',
  value: 'hidden',
  name: 'Annotation storage notice hidden',
  description: 'The user ticked “Don’t show again” on the viewer notice that annotations are kept apart from the PDF file.',
  setLabel: 'Hidden',
  unsetLabel: 'Shown',
};

export const MAC_HANDOFF_RETIRED = {
  key: RETIRED_KEY,
  value: '1',
  name: 'Papol for Mac offer retired',
  description: 'The user answered “Don’t ask again” to the bar offering to open this paper or board in Papol for Mac. Their profile offers the same undo.',
  setLabel: 'Retired',
  unsetLabel: 'Offered',
};

export const MACOS_DOWNLOAD_BANNER_DISMISSED = {
  key: 'papol.macosDownloadBannerDismissed',
  value: '1',
  name: 'macOS download banner dismissed',
  description: 'The user closed the banner announcing the Mac app. It advertises the app in general, unlike the handoff bar, which offers to open the document in front of them.',
  setLabel: 'Dismissed',
  unsetLabel: 'Shown',
};

export const FEATURE_STATES = [
  LINK_NAVIGATION_TIP,
  LINK_CLIP_TIP,
  VISIBILITY_TIP,
  PROJECT_VISIBILITY_TIP,
  PROJECT_VIEW_TIP,
  DARK_PAGES_TIP,
  LOUNGE_TIP,
  NOOK_TIP,
  JACKET_TIP,
  RETURN_PILL_HIDDEN,
  ANNOTATION_STORAGE_NOTICE_HIDDEN,
  MAC_HANDOFF_RETIRED,
  MACOS_DOWNLOAD_BANNER_DISMISSED,
];

// Storage can be unavailable in a locked-down browser; a state that cannot be
// read counts as not set, and one that cannot be written reports false.
export function isFeatureStateSet(state) {
  try { return localStorage.getItem(state.key) === state.value; }
  catch { return false; }
}

// Set here at once, and told to Papol, which keeps it for the account: a
// tip seen on the website is seen in the Mac app too (userState.js).
export function setFeatureState(state, on) {
  if (!writeFeatureState(state, on)) return false;
  rememberState('hint', state.key, on);
  return true;
}

function writeFeatureState(state, on) {
  try {
    if (on) localStorage.setItem(state.key, state.value);
    else localStorage.removeItem(state.key);
    return true;
  } catch {
    return false;
  }
}

// Whose hints this device's copy holds, and the session they were last
// taken in. A session that has taken them goes by the copy at once, and
// asks again only to hear what other devices did since.
const ACCOUNT_KEY = 'papol.hints.account';
const SESSION_KEY = 'papol.hints.session';

function kept(key) {
  try { return localStorage.getItem(key); }
  catch { return null; }
}

function keep(key, value) {
  try { localStorage.setItem(key, value); }
  catch { /* asked again next time */ }
}

// The session Papol has answered in this window, or could not be asked
// in: offline, the device's copy is all there is to go by.
let answeredFor = null;
let asking = null;

// Whether it is known which hints this user has answered. Signed out it
// always is. Signed in, it is once Papol's have been taken on this device
// in this session; until then they are asked for, and
// FEATURE_STATES_TAKEN says when they are here.
export function hintsKnown() {
  const session = sessionMark();
  if (!session || answeredFor === session || kept(SESSION_KEY) === session) return true;
  void takeFeatureStatesFromPapol().catch(() => {});
  return false;
}

// Whether a hint is to be shown: not answered, and that is known. The
// question every tip asks, so that one dismissed on another device is
// not shown again here while Papol is still being asked.
export function isHintDue(state) {
  return hintsKnown() && !isFeatureStateSet(state);
}

// Told on `window` when Papol's hints have been taken here, for a screen
// that is showing a tip, or holding one back, to look again.
export const FEATURE_STATES_TAKEN = 'papol:feature-states-taken';

// Papol's hints for the signed-in user, taken into this device's copy:
// asked as Papol opens, and whenever a hint is wanted before they are
// known. A hint this device changed and has not yet sent keeps its own.
//
// What the copy holds that Papol has no row for depends on whose it was.
// The same account's, or nobody's (answered signed out, or before Papol
// kept them): it is told to Papol now. Another account's: it is not this
// user's answer, and is cleared. Returns whether anything changed here.
export function takeFeatureStatesFromPapol() {
  asking ??= take().finally(() => { asking = null; });
  return asking;
}

async function take() {
  const session = sessionMark();
  if (!session) return false;
  const answer = await hintsFromPapol();
  if (sessionMark() !== session) return false;
  const wasKnown = answeredFor === session || kept(SESSION_KEY) === session;
  let changed = false;
  if (answer) {
    const before = kept(ACCOUNT_KEY);
    const anothers = before != null && before !== answer.account;
    const held = new Map(answer.hints.map((one) => [one.hint, one.dismissed === true]));
    for (const state of FEATURE_STATES) {
      if (waitingState('hint', state.key)) continue;
      const here = isFeatureStateSet(state);
      if (held.has(state.key)) {
        if (held.get(state.key) !== here) changed = writeFeatureState(state, held.get(state.key)) || changed;
      } else if (here && anothers) {
        changed = writeFeatureState(state, false) || changed;
      } else if (here) {
        rememberState('hint', state.key, true);
      }
    }
    keep(ACCOUNT_KEY, answer.account);
    keep(SESSION_KEY, session);
  }
  answeredFor = session;
  if ((changed || !wasKnown) && typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new Event(FEATURE_STATES_TAKEN));
  }
  return changed;
}

// As any part of Papol opens: send what this device changed while it was
// closed or offline, and take the account's hints.
export function startSharingUserState() {
  void sendUserStateNow();
  void takeFeatureStatesFromPapol().catch(() => {});
}
