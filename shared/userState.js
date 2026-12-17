// Where a user left each paper ('place', keyed by the paper's sha256),
// shared between their devices.
//
// Each device keeps the place itself where it always has (the viewer's
// position key), so it works at once and offline; a change is also put in
// the device outbox, stamped with when it was made, and sent when it can.
// Papol keeps the change made last. When a device opens a paper, it takes
// Papol's place unless it has a change of its own still waiting to go:
// that one is newer than anything Papol has seen from it, and goes next.
//
// The hints a user has answered are not kept on a device at all
// (featureStates.js).

import limits from './appLimits.js';
import { accountMark } from './activity.js';
import { currentCredential } from './credentials.js';
import { deviceOutbox } from './deviceOutbox.js';
import { getUserPlace, sendReadingPlaces, sendUserPreferences } from './api/userState.js';

const PREFIX = 'papol.state.change.';
const {
  changes_per_request: CHANGES_PER_REQUEST, age_days_max: AGE_DAYS_MAX, send_delay_ms: SEND_DELAY_MS,
} = limits.user_state;
const DAY_MS = 24 * 60 * 60 * 1000;

function storageOrNull() {
  try { return globalThis.localStorage ?? null; }
  catch { return null; }
}

function signedIn() {
  const credential = currentCredential();
  const storage = storageOrNull();
  return credential && storage ? { account: accountMark(credential), outbox: deviceOutbox(storage, PREFIX) } : null;
}

const id = (kind, key) => `${kind}:${key}`;

let timer = null;
let sending = null;

// A 'flag' is a hint as a build before user_preferences left it waiting on this
// device, its value the word that build kept in storage, or null for
// brought back: it goes to where hints are kept now.
async function send(changes) {
  const hints = [], places = [];
  for (const { kind, key, value, at } of changes) {
    if (kind === 'flag') hints.push({ name: key, value: value != null, at });
    else if (kind === 'place') places.push({ sha256: key, ...value, at });
  }
  if (places.length) await sendReadingPlaces(places);
  if (hints.length) await sendUserPreferences(hints);
}

// Send every change this device holds for the signed-in user, now.
export function sendUserStateNow() {
  if (timer != null) clearTimeout(timer);
  timer = null;
  const here = signedIn();
  if (!here) return Promise.resolve(0);
  if (sending) return sending.then(() => sendUserStateNow());
  const at = Date.now();
  sending = here.outbox.flush(here.account, send, {
    limit: CHANGES_PER_REQUEST,
    wire: ({ kind, key, value, at: made }) => ({ kind, key, value, at: made }),
    expired: (change) => !(Date.parse(change.at) > at - AGE_DAYS_MAX * DAY_MS),
  }).catch(() => 0).finally(() => { sending = null; });
  return sending;
}

// A change made on this device, sent once things have been still for a
// moment. Signed out, it is this device's alone.
export function rememberState(kind, key, value, at = new Date()) {
  const here = signedIn();
  if (!here) return;
  here.outbox.save(id(kind, key), { account: here.account, kind, key, value, at: at.toISOString() });
  if (timer != null) clearTimeout(timer);
  timer = setTimeout(sendUserStateNow, SEND_DELAY_MS);
}

// This device's change to `key`, still waiting to go, or null.
export function waitingState(kind, key) {
  const here = signedIn();
  return here ? here.outbox.pending(id(kind, key), here.account) : null;
}

// Which session this is, or null signed out.
export function sessionMark() {
  const credential = currentCredential();
  return credential ? accountMark(credential) : null;
}

// Papol's place for a paper, or null when it has none, cannot be asked,
// or this device has a newer one waiting to go.
export async function placeFromPapol(sha256) {
  if (!signedIn() || waitingState('place', sha256)) return null;
  let state;
  try { state = await getUserPlace(sha256); } catch { return null; }
  return state && !waitingState('place', sha256) ? state : null;
}

// Changes waiting go when the network comes back, and when a window is
// put away or closed, rather than after the pause.
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.addEventListener('online', () => { sendUserStateNow(); });
  window.addEventListener('pagehide', () => { sendUserStateNow(); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') sendUserStateNow();
  });
}
