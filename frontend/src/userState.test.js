// The small things a user's devices share (shared/userState.js), on the
// device outbox (shared/deviceOutbox.js): a change is kept until Papol has
// it, and a change still waiting wins over what Papol says.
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
  LINK_NAVIGATION_TIP, LOUNGE_TIP, hintsKnown, isFeatureStateSet, isHintDue, setFeatureState, takeFeatureStatesFromPapol,
} = await import('../../shared/featureStates.js');

// Papol, as these tests need it: it keeps the change made last, a hint
// under `hint:<name>` with `value` whether it is dismissed.
const papol = new Map();
let account = 'user-one';
let offline = false;
const sent = [];
function respond(status, body) {
  return Promise.resolve({ ok: status < 400, status, headers: new Headers({ 'content-type': 'application/json' }), json: async () => body, text: async () => JSON.stringify(body) });
}
function fakePapol(url, options = {}) {
  if (offline) return Promise.reject(new TypeError('Failed to fetch'));
  const path = new URL(String(url), 'https://papol.test').pathname.replace(/^.*\/api/, '');
  if ((options.method || 'GET') === 'POST' && path === '/user-state') {
    const { changes } = JSON.parse(options.body);
    sent.push(changes);
    for (const change of changes) {
      const kept = papol.get(`${change.kind}:${change.key}`);
      if (!kept || Date.parse(change.at) > Date.parse(kept.at)) papol.set(`${change.kind}:${change.key}`, change);
    }
    return respond(200, { recorded: changes.length, skipped: 0 });
  }
  if ((options.method || 'GET') === 'POST' && path === '/user-hints') {
    const { changes } = JSON.parse(options.body);
    sent.push(changes);
    for (const { hint, dismissed, at } of changes) {
      const kept = papol.get(`hint:${hint}`);
      if (!kept || Date.parse(at) > Date.parse(kept.at)) papol.set(`hint:${hint}`, { kind: 'hint', key: hint, value: dismissed, at });
    }
    return respond(200, { recorded: changes.length, skipped: 0 });
  }
  if (path === '/user-hints') {
    return respond(200, {
      user_uuid: account,
      hints: [...papol.values()].filter((s) => s.kind === 'hint').map(({ key, value, at }) => ({ hint: key, dismissed: value, at })),
    });
  }
  const place = path.match(/^\/user-state\/place\/(\w+)$/);
  if (place) {
    const kept = papol.get(`place:${place[1]}`);
    return respond(200, { state: kept ? { key: kept.key, value: kept.value, at: kept.at } : null });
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

test('a tip dismissed on one device is dismissed on the others', async () => {
  setFeatureState(LINK_NAVIGATION_TIP, true);
  await sendUserStateNow();
  assert.equal(papol.get(`hint:${LINK_NAVIGATION_TIP.key}`).value, true);
  // Another device, which has never seen it.
  localStorage.removeItem(LINK_NAVIGATION_TIP.key);
  assert.equal(await takeFeatureStatesFromPapol(), true);
  assert.equal(isFeatureStateSet(LINK_NAVIGATION_TIP), true);
  // And brought back there, it comes back here.
  papol.set(`hint:${LINK_NAVIGATION_TIP.key}`, { kind: 'hint', key: LINK_NAVIGATION_TIP.key, value: false, at: new Date(Date.now() + 1000).toISOString() });
  assert.equal(await takeFeatureStatesFromPapol(), true);
  assert.equal(isFeatureStateSet(LINK_NAVIGATION_TIP), false);
});

test('a tip answered here that Papol has no row for is told to Papol', async () => {
  papol.delete(`hint:${LINK_NAVIGATION_TIP.key}`);
  localStorage.setItem(LINK_NAVIGATION_TIP.key, LINK_NAVIGATION_TIP.value);
  await takeFeatureStatesFromPapol();
  await sendUserStateNow();
  assert.equal(papol.get(`hint:${LINK_NAVIGATION_TIP.key}`).value, true);
});

test('a hint left waiting by a build before user_hints still reaches Papol', async () => {
  papol.delete(`hint:${LOUNGE_TIP.key}`);
  rememberState('flag', LOUNGE_TIP.key, 'seen');
  await sendUserStateNow();
  assert.equal(papol.get(`hint:${LOUNGE_TIP.key}`).value, true);
  papol.delete(`hint:${LOUNGE_TIP.key}`);
});

// The account decides, not the browser: a device that has not yet heard
// from Papol in this session shows no hint, and what another account
// answered in this browser is not this account's answer.
test('no hint is due on a device until Papol has said which were answered', async () => {
  // A new session on this device: nothing taken in it yet.
  localStorage.setItem('papol_token', 'token-two');
  await hydrateCredential();
  localStorage.removeItem(LINK_NAVIGATION_TIP.key);
  papol.set(`hint:${LINK_NAVIGATION_TIP.key}`, { kind: 'hint', key: LINK_NAVIGATION_TIP.key, value: true, at: new Date().toISOString() });
  assert.equal(isHintDue(LINK_NAVIGATION_TIP), false, 'held back while Papol is asked');
  assert.equal(isHintDue(LOUNGE_TIP), false);
  await takeFeatureStatesFromPapol();
  assert.equal(hintsKnown(), true);
  assert.equal(isHintDue(LINK_NAVIGATION_TIP), false, 'dismissed on another device');
  assert.equal(isHintDue(LOUNGE_TIP), true, 'never answered');
});

test('offline on a device new to the session, its own copy is gone by', async () => {
  localStorage.setItem('papol_token', 'token-three');
  await hydrateCredential();
  offline = true;
  assert.equal(hintsKnown(), false);
  await takeFeatureStatesFromPapol();
  offline = false;
  assert.equal(hintsKnown(), true);
  assert.equal(isHintDue(LINK_NAVIGATION_TIP), false);
  assert.equal(isHintDue(LOUNGE_TIP), true);
});

test('what another account answered in this browser is not taken as this one\'s', async () => {
  await takeFeatureStatesFromPapol();
  setFeatureState(LOUNGE_TIP, true);
  await sendUserStateNow();
  // Someone else signs in here: Papol holds nothing of theirs.
  for (const key of [...papol.keys()]) if (key.startsWith('hint:')) papol.delete(key);
  account = 'user-two';
  localStorage.setItem('papol_token', 'token-four');
  await hydrateCredential();
  await takeFeatureStatesFromPapol();
  await sendUserStateNow();
  assert.equal(isFeatureStateSet(LOUNGE_TIP), false);
  assert.equal(isHintDue(LOUNGE_TIP), true);
  assert.equal(papol.has(`hint:${LOUNGE_TIP.key}`), false, 'and is not told to Papol as theirs');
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
