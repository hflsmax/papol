// What Papol has already shown a user, or been told by them: its hints.
//
// Signed in, they are the account's and are kept in Papol's database and
// nowhere else (user_preferences): a window asks for them as it opens, holds the
// answer while it is open, and tells Papol of each change as it is made.
// So a hint dismissed on one device is dismissed on every device, and no
// hint is shown before Papol has answered. Signed out there is no account
// to keep them with, and they are this browser's, in its storage under
// each state's key.
//
// This file is the one place a window holds them. A screen keeps no copy
// of its own: it reads here and is told here of every change, Papol's
// answer arriving and a hint set in this window alike (watchFeatureStates;
// useFeatureState.js is that for a component). So a screen cannot hold an
// answer older than this one, whenever it was drawn.
//
// Admin can flip them to see a lesson again or bring back what was
// hidden. A new remembered state belongs here, so Admin lists it without
// changes, and its key in config/user_preferences.json, where Papol reads
// which names it keeps.
//
// What belongs is a choice or a lesson: something a user said once, that goes
// on being true until they say otherwise, and that they must be able to take
// back. Three other things live in a browser's storage and none of them are
// that, which is the whole of the rule for deciding:
//
//   * A device's setting is the live state of a control, not an answer given
//     once — the ink width and colour, the tool in hand, the rail's width, the animal,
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
import { getUserPreferences, sendUserPreferences } from './api/userState.js';
import { sendUserStateNow, sessionMark } from './userState.js';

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

export const AIDS_TIP = {
  key: 'papol_learn_reading_aids',
  value: 'seen',
  name: 'Reading aids tip',
  description: 'The Learn Papol card beside the Aids section under the viewer’s gear, which opens by itself to show it, the first time a user opens a paper that has reading aids. Not shown again once it has been, or once they open the gear on such a paper themselves.',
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

export const FORBID_DOWNLOAD_TIP = {
  key: 'papol_learn_forbid_download',
  value: 'seen',
  name: 'Forbid download tip',
  description: 'The Learn Papol card under “Forbid download” on the upload form that says what the box does and what it is for, shown until the user dismisses it or ticks the box.',
  setLabel: 'Shown',
  unsetLabel: 'Not shown',
};

export const ANNOUNCEMENTS_NEW = {
  key: 'papol_learn_announcements',
  value: 'seen',
  name: 'Announcements dot',
  description: 'The gold dot on the Announcements tab of a user’s own page, shown until they open the tab.',
  setLabel: 'Opened',
  unsetLabel: 'Not opened',
};

export const RETURN_PILL_HIDDEN = {
  key: 'papol_link_return_pill',
  value: 'hidden',
  name: 'Return pill hidden',
  description: 'The user hid the viewer’s return pill; [ and ] still move through followed links.',
  setLabel: 'Hidden',
  unsetLabel: 'Visible',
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
  PROJECT_VISIBILITY_TIP,
  PROJECT_VIEW_TIP,
  DARK_PAGES_TIP,
  AIDS_TIP,
  LOUNGE_TIP,
  NOOK_TIP,
  JACKET_TIP,
  FORBID_DOWNLOAD_TIP,
  ANNOUNCEMENTS_NEW,
  RETURN_PILL_HIDDEN,
  MAC_HANDOFF_RETIRED,
  MACOS_DOWNLOAD_BANNER_DISMISSED,
];

// The signed-in user's hints as Papol gave them, and the session they
// were given in: null until Papol has answered. `changed` is what this
// window has set since it opened, which Papol's answer does not undo.
let held = null;
let heldFor = null;
let changed = new Map();
let asking = null;
let askedAt = 0;
const ASK_AGAIN_MS = 30_000;
// Signed out, what this window was told and the browser's storage would
// not take: it holds for the visit.
const unkept = new Map();

// Who is told when what is held here changes, and how many times it has:
// a number that is different after every change, for a screen to compare.
const watching = new Set();
let version = 0;

// Call `told` on every change to what is held here: Papol's answer taken,
// or a state set in this window. Returns how to stop.
export function watchFeatureStates(told) {
  watching.add(told);
  return () => { watching.delete(told); };
}

export function featureStatesVersion() {
  return version;
}

function tellWatching() {
  version += 1;
  for (const told of [...watching]) told();
}

function forSession(session) {
  if (heldFor !== session) { held = null; changed = new Map(); heldFor = session; askedAt = 0; }
}

// Whether a state is set. Signed in, as Papol said and this window has
// changed since; not set while Papol has yet to answer. Signed out, as
// this browser's storage has it: storage can be unavailable in a
// locked-down browser, and a state that cannot be read counts as not set,
// unless this window set it and storage would not take it.
export function isFeatureStateSet(state) {
  const session = sessionMark();
  if (session) {
    forSession(session);
    return changed.get(state.key) ?? held?.get(state.key) ?? false;
  }
  if (unkept.has(state.key)) return unkept.get(state.key);
  try { return localStorage.getItem(state.key) === state.value; }
  catch { return false; }
}

// Signed in, held here and told to Papol at once; signed out, written to
// this browser's storage, and false if it would not take it: the change
// then holds in this window only. Either way every watcher is told.
export function setFeatureState(state, on) {
  const kept = keep(state, on);
  tellWatching();
  return kept;
}

function keep(state, on) {
  const session = sessionMark();
  if (session) {
    forSession(session);
    changed.set(state.key, on);
    void sendUserPreferences([{ name: state.key, value: on, at: new Date().toISOString() }]).catch(() => {});
    return true;
  }
  try {
    if (on) localStorage.setItem(state.key, state.value);
    else localStorage.removeItem(state.key);
    unkept.delete(state.key);
    return true;
  } catch {
    unkept.set(state.key, on);
    return false;
  }
}

// Whether it is known which hints this user has answered. Signed out it
// always is. Signed in, it is once Papol has answered in this window.
// Only a reading: it asks nothing.
export function hintsHeld() {
  const session = sessionMark();
  if (!session) return true;
  forSession(session);
  return held != null;
}

// The same, and where it is not known Papol is asked: the watchers are
// told when the answer is here.
export function hintsKnown() {
  if (hintsHeld()) return true;
  if (Date.now() - askedAt > ASK_AGAIN_MS) void takeFeatureStatesFromPapol().catch(() => {});
  return false;
}

// Whether a hint is to be shown: not answered, and that is known. The
// question every tip asks, so that one dismissed on another device is
// never shown here, and none is shown while Papol cannot be asked.
export function isHintDue(state) {
  return hintsKnown() && !isFeatureStateSet(state);
}

// Papol's hints for the signed-in user, taken into this window: asked as
// Papol opens, and again whenever a hint is wanted and Papol has not yet
// answered. Returns whether they were taken.
export function takeFeatureStatesFromPapol() {
  asking ??= take().finally(() => { asking = null; });
  return asking;
}

async function take() {
  const session = sessionMark();
  if (!session) return false;
  forSession(session);
  askedAt = Date.now();
  let answer;
  try { answer = await getUserPreferences(); } catch { return false; }
  if (sessionMark() !== session || !Array.isArray(answer?.preferences)) return false;
  held = new Map(answer.preferences.map((one) => [one.name, one.value === true]));
  tellWatching();
  return true;
}

// As any part of Papol opens: send what this device changed while it was
// closed or offline, and take the account's hints.
export function startSharingUserState() {
  void sendUserStateNow();
  void takeFeatureStatesFromPapol().catch(() => {});
}
