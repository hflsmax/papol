import test from 'node:test';
import assert from 'node:assert/strict';
import { installNativeHarness } from '../../shared/testing/nativeHarness.js';

const native = await installNativeHarness();
const { findDigs, startDig } = await import('../../shared/api/projects.js');

const PAPER = 'cd'.repeat(32);
const NOT_FOUND = { status: 404, json: { detail: 'Paper not found' } };
const pushes = () => native.calls.filter(([command, args]) => command === 'sync_now' && args.request.mode === 'push').length;

// A paper added on the Mac is in the nook at once and on the server at the
// next sync. Until then the server knows no such paper.
function serverLearnsAtSync(answers) {
  let sent = false;
  native.on('sync_now', () => { sent = true; return { pushed: 1, pulled: 0, cursor: 1 }; });
  for (const [route, answer] of Object.entries(answers)) {
    native.route(route, (asked) => (sent ? answer(asked) : NOT_FOUND));
  }
}

test('the dig on a paper added a moment ago is read once the nook has sent the paper', async () => {
  serverLearnsAtSync({ 'GET /api/digs': () => ({ json: { mine: null, digs: [], project: null } }) });
  assert.deepEqual(await findDigs(null, { paper: PAPER }), { mine: null, digs: [], project: null });
  assert.equal(pushes(), 1);
});

test('a dig written on a paper added a moment ago is kept once the nook has sent the paper', async () => {
  serverLearnsAtSync({ 'POST /api/digs': ({ json }) => ({ json: { uuid: 'd1', text: json().text } }) });
  assert.equal((await startDig(null, { paper: PAPER }, 'Why I keep it')).text, 'Why I keep it');
  assert.equal(pushes(), 1);
});

test('a paper the server knows is asked about once, with nothing sent first', async () => {
  native.route('GET /api/digs', { json: { mine: 'd1', digs: [], project: null } });
  assert.equal((await findDigs(null, { paper: PAPER })).mine, 'd1');
  assert.equal(pushes(), 0);
});

test('a paper the server still does not know after the nook is sent is not found', async () => {
  native.route('GET /api/digs', NOT_FOUND);
  await assert.rejects(findDigs(null, { paper: PAPER }), /Paper not found/);
  assert.equal(pushes(), 1);
});
