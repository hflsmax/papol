// Where a user left each paper (shared/userState.js), on the device outbox
// (shared/deviceOutbox.js): a change is kept until Papol has it, and a
// change still waiting wins over what Papol says. And their hints
// (shared/featureStates.js), which signed in are kept by Papol alone.
import test from 'node:test';
import assert from 'node:assert/strict';

function memoryStorage() {
  const stored = new Map();
  return {
    get length() { return stored.size; },
    key: (i) => [...stored.keys()][i] ?? null,
    getItem: (key) => stored.get(key) ?? null,
    setItem: (key, value) => stored.set(key, String(value)),
    removeItem: (key) => stored.delete(key),
    stored,
  };
}

global.localStorage = memoryStorage();
global.window = { location: new URL('https://papol.test/'), addEventListener: () => {}, dispatchEvent: () => {} };
global.location = global.window.location;
localStorage.setItem('papol_token', 'token-one');

const { configureNetworkFetch } = await import('../../shared/connectivity.js');
const { hydrateCredential } = await import('../../shared/credentials.js');
const { deviceOutbox } = await import('../../shared/deviceOutbox.js');
const { placeFromPapol, rememberState, sendUserStateNow, waitingState } = await import('../../shared/userState.js');
const {
  LINK_NAVIGATION_TIP, LOUNGE_TIP, featureStatesVersion, hintsKnown, isFeatureStateSet, isHintDue, setFeatureState,
  takeFeatureStatesFromPapol, watchFeatureStates,
} = await import('../../shared/featureStates.js');

// Papol, as these tests need it: it keeps the change made last, a hint
// under `hint:<name>` with `value` whether it is dismissed.
const papol = new Map();
const account = 'user-one';
let offline = false;
const sent = [];
function respond(status, body) {
  return Promise.resolve({ ok: status < 400, status, headers: new Headers({ 'content-type': 'application/json' }), json: async () => body, text: async () => JSON.stringify(body) });
}
function fakePapol(url, options = {}) {
  if (offline) return Promise.reject(new TypeError('Failed to fetch'));
  const path = new URL(String(url), 'https://papol.test').pathname.replace(/^.*\/api/, '');
  if ((options.method || 'GET') === 'POST' && path === '/reading-places') {
    const changes = JSON.parse(options.body).changes.map(({ sha256, at, ...value }) => ({ kind: 'place', key: sha256, value, at }));
    sent.push(changes);
    for (const change of changes) {
      const kept = papol.get(`${change.kind}:${change.key}`);
      if (!kept || Date.parse(change.at) > Date.parse(kept.at)) papol.set(`${change.kind}:${change.key}`, change);
    }
    return respond(200, { recorded: changes.length, skipped: 0 });
  }
  if ((options.method || 'GET') === 'POST' && path === '/user-preferences') {
    const { changes } = JSON.parse(options.body);
    sent.push(changes);
    for (const { name: hint, value: dismissed, at } of changes) {
      const kept = papol.get(`hint:${hint}`);
      if (!kept || Date.parse(at) > Date.parse(kept.at)) papol.set(`hint:${hint}`, { kind: 'hint', key: hint, value: dismissed, at });
    }
    return respond(200, { recorded: changes.length, skipped: 0 });
  }
  if (path === '/user-preferences') {
    return respond(200, {
      user_uuid: account,
      preferences: [...papol.values()].filter((s) => s.kind === 'hint').map(({ key, value, at }) => ({ name: key, value, at })),
    });
  }
  const place = path.match(/^\/reading-places\/(\w+)$/);
  if (place) {
    const kept = papol.get(`place:${place[1]}`);
    return respond(200, { place: kept ? { sha256: kept.key, ...kept.value, at: kept.at } : null });
  }
  return respond(404, { error: 'Not found' });
}
configureNetworkFetch(fakePapol);
globalThis.fetch = fakePapol;
await hydrateCredential();

const PAPER = 'a'.repeat(64);

test('a place goes to Papol and is forgotten here once Papol has it', async () => {
  rememberState('place', PAPER, { page: 7, x: 0.5, y: 0.3, scale: 1.2 });
  assert.equal(waitingState('place', PAPER)?.value.page, 7);
  assert.equal(await placeFromPapol(PAPER), null, 'a change waiting here wins over Papol');
  await sendUserStateNow();
  assert.equal(waitingState('place', PAPER), null);
  assert.equal((await placeFromPapol(PAPER)).value.page, 7);
});

test('offline, a change is kept and goes when it can', async () => {
  offline = true;
  rememberState('place', PAPER, { page: 9, x: 0.5, y: 0.1, scale: 1 });
  await sendUserStateNow();
  assert.equal(waitingState('place', PAPER)?.value.page, 9, 'kept while offline');
  offline = false;
  await sendUserStateNow();
  assert.equal(waitingState('place', PAPER), null);
  assert.equal(papol.get(`place:${PAPER}`).value.page, 9);
});

test('a change made earlier does not undo a later one from another device', async () => {
  rememberState('place', PAPER, { page: 2, x: 0.5, y: 0.1, scale: 1 }, new Date(Date.now() - 60_000));
  papol.set(`place:${PAPER}`, { kind: 'place', key: PAPER, value: { page: 11, x: 0.5, y: 0.2, scale: 1 }, at: new Date().toISOString() });
  await sendUserStateNow();
  assert.equal((await placeFromPapol(PAPER)).value.page, 11);
});

const settle = () => new Promise((done) => setTimeout(done, 5));
const hintKeys = () => [...localStorage.stored.keys()].filter((key) => key.startsWith('papol_learn'));

test('signed in, no hint is due until Papol has said which were answered', async () => {
  papol.set(`hint:${LINK_NAVIGATION_TIP.key}`, { kind: 'hint', key: LINK_NAVIGATION_TIP.key, value: true, at: new Date().toISOString() });
  assert.equal(hintsKnown(), false);
  assert.equal(isHintDue(LINK_NAVIGATION_TIP), false, 'held back while Papol is asked');
  assert.equal(isHintDue(LOUNGE_TIP), false);
  assert.equal(await takeFeatureStatesFromPapol(), true);
  assert.equal(hintsKnown(), true);
  assert.equal(isHintDue(LINK_NAVIGATION_TIP), false, 'dismissed on another device');
  assert.equal(isHintDue(LOUNGE_TIP), true, 'never answered');
});

test('signed in, a hint dismissed is told to Papol and kept nowhere in the browser', async () => {
  assert.equal(setFeatureState(LOUNGE_TIP, true), true);
  assert.equal(isFeatureStateSet(LOUNGE_TIP), true, 'known here at once');
  await settle();
  assert.equal(papol.get(`hint:${LOUNGE_TIP.key}`).value, true);
  assert.deepEqual(hintKeys(), []);
  assert.equal(waitingState('hint', LOUNGE_TIP.key), null, 'and not left in the outbox');
  // Brought back, as Admin does.
  setFeatureState(LOUNGE_TIP, false);
  await settle();
  assert.equal(papol.get(`hint:${LOUNGE_TIP.key}`).value, false);
  assert.equal(isHintDue(LOUNGE_TIP), true);
});

test('what the browser holds from before is not what a signed-in user answered', async () => {
  localStorage.setItem(LOUNGE_TIP.key, LOUNGE_TIP.value);
  await takeFeatureStatesFromPapol();
  assert.equal(isFeatureStateSet(LOUNGE_TIP), false);
  localStorage.removeItem(LOUNGE_TIP.key);
});

test('a hint set in this window is not undone by an answer asked for before it', async () => {
  const asked = takeFeatureStatesFromPapol();
  setFeatureState(LOUNGE_TIP, true);
  await asked;
  assert.equal(isFeatureStateSet(LOUNGE_TIP), true);
  await settle();
  papol.delete(`hint:${LOUNGE_TIP.key}`);
});

test('whoever watches is told of Papol\'s answer and of each hint set here, and reads it at once', async () => {
  const seen = [];
  const stop = watchFeatureStates(() => seen.push([featureStatesVersion(), isFeatureStateSet(LOUNGE_TIP)]));
  const before = featureStatesVersion();
  setFeatureState(LOUNGE_TIP, true);
  assert.deepEqual(seen, [[before + 1, true]], 'told as it is set, and it reads as set');
  await settle();
  await takeFeatureStatesFromPapol();
  assert.deepEqual(seen.at(-1), [before + 2, true], 'told as the answer is taken');
  // A screen drawn before the answer and watching only after it missed
  // nothing: the count it compares has moved, and what it reads is current.
  stop();
  setFeatureState(LOUNGE_TIP, false);
  assert.equal(seen.length, 2, 'not told once it stops watching');
  assert.equal(featureStatesVersion(), before + 3);
  await settle();
  papol.delete(`hint:${LOUNGE_TIP.key}`);
});

test('a hint left waiting by a build before user_preferences still reaches Papol', async () => {
  rememberState('flag', LOUNGE_TIP.key, 'seen');
  await sendUserStateNow();
  assert.equal(papol.get(`hint:${LOUNGE_TIP.key}`).value, true);
  papol.delete(`hint:${LOUNGE_TIP.key}`);
});

test('another session starts from what Papol holds for it, and offline shows no hint', async () => {
  localStorage.setItem('papol_token', 'token-two');
  await hydrateCredential();
  offline = true;
  assert.equal(isFeatureStateSet(LINK_NAVIGATION_TIP), false, 'nothing carried over from the last session');
  assert.equal(hintsKnown(), false);
  assert.equal(await takeFeatureStatesFromPapol(), false);
  assert.equal(isHintDue(LOUNGE_TIP), false, 'Papol cannot be asked');
  offline = false;
  assert.equal(await takeFeatureStatesFromPapol(), true);
  assert.equal(isHintDue(LOUNGE_TIP), true);
  assert.equal(isHintDue(LINK_NAVIGATION_TIP), false);
});

test('signed out, hints are this browser\'s', async () => {
  localStorage.removeItem('papol_token');
  await hydrateCredential();
  assert.equal(hintsKnown(), true);
  assert.equal(isHintDue(LOUNGE_TIP), true);
  setFeatureState(LOUNGE_TIP, true);
  assert.equal(localStorage.getItem(LOUNGE_TIP.key), LOUNGE_TIP.value);
  assert.equal(isHintDue(LOUNGE_TIP), false);
  assert.equal(papol.has(`hint:${LOUNGE_TIP.key}`), false);
});

test('signed out, a hint the browser will not keep still holds for the visit', () => {
  const setItem = localStorage.setItem;
  localStorage.setItem = () => { throw new Error('storage is full'); };
  try {
    assert.equal(setFeatureState(LINK_NAVIGATION_TIP, true), false, 'not kept');
    assert.equal(isFeatureStateSet(LINK_NAVIGATION_TIP), true, 'but held here');
  } finally { localStorage.setItem = setItem; }
  assert.equal(setFeatureState(LINK_NAVIGATION_TIP, false), true);
  assert.equal(isFeatureStateSet(LINK_NAVIGATION_TIP), false);
});

test('what one account kept is never sent as another', async () => {
  const storage = memoryStorage();
  const outbox = deviceOutbox(storage, 'p.');
  outbox.save('x', { account: 'one', n: 1 });
  outbox.save('y', { account: 'two', n: 2 });
  const got = [];
  await outbox.flush('two', async (batch) => { got.push(...batch); }, { limit: 10, wire: (r) => r.n });
  assert.deepEqual(got, [2]);
  assert.equal(outbox.pending('x', 'one').n, 1);
  assert.equal(outbox.pending('y', 'two'), null);
});

test('a record changed while it was being sent is kept for next time', async () => {
  const storage = memoryStorage();
  const outbox = deviceOutbox(storage, 'p.');
  outbox.save('x', { account: 'a', n: 1 });
  await outbox.flush('a', async () => { outbox.save('x', { account: 'a', n: 2 }); }, { limit: 10, wire: (r) => r });
  assert.equal(outbox.pending('x', 'a').n, 2);
});

test('refused outright, a record is not kept to be refused again', async () => {
  const storage = memoryStorage();
  const outbox = deviceOutbox(storage, 'p.');
  outbox.save('x', { account: 'a' });
  await outbox.flush('a', async () => { throw Object.assign(new Error('bad'), { status: 422 }); }, { limit: 10, wire: (r) => r });
  assert.equal(outbox.pending('x', 'a'), null);
});
