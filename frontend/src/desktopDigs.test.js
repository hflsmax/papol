import test from 'node:test';
import assert from 'node:assert/strict';
import { ACCOUNT, installNativeHarness } from '../../shared/testing/nativeHarness.js';

const native = await installNativeHarness();
const { enterOfflineMode } = await import('../../shared/connectivity.js');
const {
  editDig, findDigs, getDig, listMyDigs, markDigsOn, personalDigsOn, postInDig, removeDig, setDigFiles, startDig,
} = await import('../../shared/api/projects.js');

// On the Mac a dig of one's own is kept in the nook's replica: read and
// written there, and sent at the next sync. Nothing here routes a request
// unless the test means the service to be asked, and the harness fails a
// test that reaches a network nobody answered for.

const PAPER = 'cd'.repeat(32);
const DIG = '11111111-1111-4111-8111-111111111111';
const AT_MARK = '22222222-2222-4222-8222-222222222222';
const MARK = '33333333-3333-4333-8333-333333333333';
const FRIENDS = '44444444-4444-4444-8444-444444444444';

const mark = { uuid: MARK, user_uuid: ACCOUNT, kind: 'anchor', paper_sha256: PAPER, page: 3, body: { anchor: { type: 'point', x: 0.4, y: 0.25 } }, deleted_at: null };
const row = (values = {}) => ({
  uuid: DIG, user_uuid: ACCOUNT, paper_sha256: PAPER, annotation_uuid: null, text: 'Why I keep it',
  edited_at: null, created_at: '2026-12-03T10:00:00Z', updated_at: '2026-12-03T10:00:00Z', revision: 1, deleted_at: null,
  paper_title: 'Bernice Bobs Her Hair', annotation: null, ...values,
});
const atMark = (values = {}) => row({ uuid: AT_MARK, annotation_uuid: MARK, annotation: mark, text: 'At the lemma', created_at: '2026-12-03T11:00:00Z', ...values });

// The replica as these tests leave it: what was written is what is read.
function replica(rows = []) {
  const held = [...rows];
  native.query('account', { uuid: ACCOUNT, display_name: 'Cong', email: 'c@example.test', email_public: 0 });
  native.query('digs', ({ paper_sha256: paper }) => held.filter((dig) => !dig.deleted_at && (!paper || dig.paper_sha256 === paper || dig.paper_sha256.startsWith(paper))));
  native.query('annotation', ({ uuid }) => (uuid === MARK ? mark : null));
  native.on('data_mutate', ({ changes }) => {
    for (const change of changes) {
      const at = held.findIndex((dig) => dig.uuid === change.uuid);
      if (change.operation === 'delete') held[at] = { ...held[at], deleted_at: 'now' };
      else if (at >= 0) held[at] = { ...held[at], ...change.values, revision: held[at].revision + 1 };
      else held.push(row({ uuid: change.uuid, ...change.values, annotation: change.values.annotation_uuid ? mark : null }));
    }
    return { client_uuid: 'c', mutation_uuid: 'm', local_sequence: 1, rows: [] };
  });
  return held;
}
const written = () => native.argsOf('data_mutate').flatMap(({ changes }) => changes);
const asked = () => native.requests().map(({ method, url }) => `${method} ${new URL(url).pathname}`);

test('the dig on a paper added a moment ago is read from the nook, and the service is not asked', async () => {
  replica();
  const found = await findDigs(null, { paper: PAPER });
  assert.equal(found.mine, null);
  assert.deepEqual(found.digs, []);
  assert.deepEqual(found.subject, { key: `paper:${PAPER}`, kind: 'paper', paper_sha256: PAPER, label: 'A paper' });
  assert.deepEqual(asked(), []);
});

test('a dig is written into the nook before the service has heard of its paper', async () => {
  replica();
  const dig = await startDig(null, `paper:${PAPER}`, '  Why I keep it  ');
  assert.deepEqual(written().map(({ table, operation, values }) => ({ table, operation, values })), [
    { table: 'digs', operation: 'upsert', values: { paper_sha256: PAPER, annotation_uuid: null, text: 'Why I keep it' } },
  ]);
  assert.equal(dig.uuid, written()[0].uuid);
  assert.deepEqual(
    { text: dig.text, is_mine: dig.is_mine, project: dig.project, posts: dig.posts, owner: dig.owner.display_name, subject: dig.subject.key },
    { text: 'Why I keep it', is_mine: true, project: null, posts: [], owner: 'Cong', subject: `paper:${PAPER}` },
  );
  // Just written, it is the service's to post in once it is sent there.
  assert.equal(dig.can_post, true);
  assert.equal((await findDigs(null, { paper: PAPER })).mine, dig.uuid);
  // A thing holds one dig per person, here as on the service.
  await assert.rejects(startDig(null, { paper: PAPER }, 'twice'), /dug this already/);
  assert.deepEqual(asked(), []);
});

test('a dig at a mark of one\'s own is written with the paper the mark is on', async () => {
  replica();
  const dig = await startDig(null, { annotation: MARK }, 'At the lemma');
  assert.deepEqual(written()[0].values, { paper_sha256: PAPER, annotation_uuid: MARK, text: 'At the lemma' });
  assert.deepEqual(
    { kind: dig.subject.kind, page: dig.subject.page, down: dig.subject.down, label: dig.subject.label },
    { kind: 'annotation', page: 3, down: 0.75, label: 'On page 3' },
  );
});

test('a mark the nook does not hold is the service\'s to answer for', async () => {
  replica();
  const elsewhere = '55555555-5555-4555-8555-555555555555';
  native.route('GET /api/digs', { json: { mine: null, digs: [], project: null } });
  native.route('POST /api/digs', ({ json }) => ({ json: { uuid: 'd1', text: json().text } }));
  await findDigs(null, { annotation: elsewhere });
  assert.equal((await startDig(null, { annotation: elsewhere }, 'On a paper not in my nook')).uuid, 'd1');
  assert.deepEqual(asked(), ['GET /api/digs', 'POST /api/digs']);
  assert.deepEqual(written(), []);
});

test('a dig is read with what the service has posted in it, and alone when the service cannot say', async () => {
  replica([row()]);
  const posts = [{ uuid: 'p1', body: 'Agreed.' }];
  native.route(`GET /api/digs/${DIG}`, { json: { uuid: DIG, revision: 1, text: 'Why I keep it', posts, can_post: true } });
  assert.deepEqual((await getDig(DIG)).posts, posts);

  // Not sent yet: the service knows no such dig, and the nook's stands.
  // Its writer can post in it all the same: posting sends it first.
  replica([row({ uuid: AT_MARK })]);
  native.route(`GET /api/digs/${AT_MARK}`, { status: 404, json: { detail: 'Dig not found' } });
  const alone = await getDig(AT_MARK);
  assert.deepEqual({ text: alone.text, posts: alone.posts, files: alone.files, can_post: alone.can_post }, { text: 'Why I keep it', posts: [], files: [], can_post: true });
});

test('words reworded here and not yet sent are the ones shown, over the service\'s', async () => {
  replica([row({ text: 'Reworded on the Mac', revision: 3 })]);
  native.route(`GET /api/digs/${DIG}`, { json: { uuid: DIG, revision: 2, text: 'As the service has it', posts: [{ uuid: 'p1' }], can_post: true } });
  const dig = await getDig(DIG);
  assert.deepEqual({ text: dig.text, posts: dig.posts.length, can_post: dig.can_post }, { text: 'Reworded on the Mac', posts: 1, can_post: true });
});

test('offline, a dig is read, reworded and removed with no network', async () => {
  const held = replica([row()]);
  enterOfflineMode();
  // Nothing is posted with no service to keep it.
  assert.deepEqual((({ text, can_post, files }) => ({ text, can_post, files }))(await getDig(DIG)), { text: 'Why I keep it', can_post: false, files: [] });
  const reworded = await editDig(DIG, 'Why I keep it, again');
  assert.equal(reworded.text, 'Why I keep it, again');
  assert.ok(reworded.edited_at);
  assert.deepEqual(written()[0].values, { paper_sha256: PAPER, annotation_uuid: null, text: 'Why I keep it, again' });
  assert.equal(await removeDig(DIG), null);
  assert.deepEqual(written()[1], { table: 'digs', uuid: DIG, operation: 'delete', values: {} });
  assert.equal(held[0].deleted_at, 'now');
  assert.equal((await findDigs(null, { paper: PAPER })).mine, null);
  assert.deepEqual(asked(), []);
});

test('a dig the nook does not hold is read, reworded and removed on the service', async () => {
  replica([row()]);
  native.route(`GET /api/digs/${FRIENDS}`, { json: { uuid: FRIENDS, text: 'A friend\'s' } });
  native.route(`PUT /api/digs/${FRIENDS}`, ({ json }) => ({ json: { uuid: FRIENDS, text: json().text } }));
  native.route(`DELETE /api/digs/${FRIENDS}`, { status: 204 });
  assert.equal((await getDig(FRIENDS)).text, 'A friend\'s');
  assert.equal((await editDig(FRIENDS, 'On a card')).text, 'On a card');
  await removeDig(FRIENDS);
  assert.deepEqual(written(), []);
});

test('the viewer\'s pins and the jacket\'s list are read from the nook', async () => {
  const gone = '66666666-6666-4666-8666-666666666666';
  replica([row(), atMark(), atMark({ uuid: gone, annotation_uuid: gone, annotation: { ...mark, uuid: gone, deleted_at: 'then' } })]);
  const pins = await personalDigsOn(PAPER);
  assert.deepEqual(Object.keys(pins.digs), [MARK]);
  assert.deepEqual(
    { uuid: pins.digs[MARK].uuid, mine: pins.digs[MARK].mine, dig_count: pins.digs[MARK].dig_count, excerpt: pins.digs[MARK].lead.excerpt },
    { uuid: AT_MARK, mine: AT_MARK, dig_count: 1, excerpt: 'At the lemma' },
  );
  assert.equal(pins.paper_digs.uuid, DIG);
  // The jacket lists the digs at marks; one whose mark was removed is kept, unshown.
  assert.deepEqual((await markDigsOn(PAPER.slice(0, 32))).digs.map((dig) => dig.uuid), [AT_MARK]);
  assert.deepEqual(asked(), []);
});

test('the Digs place lists the nook\'s digs with the ones on project cards the service has', async () => {
  replica([row(), atMark()]);
  native.route('GET /api/my/digs', { json: [
    { uuid: 'card-dig', text: 'Thursday?', created_at: '2026-12-03T10:30:00Z', subject: { kind: 'card' }, project: { uuid: 'p1', name: 'Plan' } },
    // Its own digs come from the nook, which may hold later words.
    { uuid: DIG, text: 'As the service has it', created_at: '2026-12-03T10:00:00Z', subject: { kind: 'paper' }, project: null },
  ] });
  assert.deepEqual((await listMyDigs()).map((dig) => [dig.uuid, dig.text]), [
    [AT_MARK, 'At the lemma'], ['card-dig', 'Thursday?'], [DIG, 'Why I keep it'],
  ]);
});

test('a post in a dig the service has not been sent waits for the nook to send it', async () => {
  replica([row()]);
  let sent = false;
  native.on('sync_now', () => { sent = true; return { pushed: 1, pulled: 0, cursor: 1 }; });
  native.route(`POST /api/digs/${DIG}/posts`, () => (sent ? { json: { uuid: DIG, posts: [{ body: 'First' }] } } : { status: 404, json: { detail: 'Dig not found' } }));
  assert.equal((await postInDig(DIG, 'First')).posts.length, 1);
  assert.equal(native.argsOf('sync_now').filter(({ request }) => request.mode === 'push').length, 1);
});

test('what a dig\'s own words carry is kept by the service, which is sent the dig first', async () => {
  replica([row({ text: 'Reworded on the Mac', revision: 3 })]);
  let sent = false;
  native.on('sync_now', () => { sent = true; return { pushed: 1, pulled: 0, cursor: 1 }; });
  const files = [{ uuid: 'f1', name: 'notes.pdf', is_picture: false }];
  native.route(`PUT /api/digs/${DIG}/files`, () => (sent ? { json: { uuid: DIG, revision: 2, text: 'As the service has it', posts: [], files } } : { status: 404, json: { detail: 'Dig not found' } }));
  const dig = await setDigFiles(DIG, [{ sha256: 'ab'.repeat(32), name: 'notes.pdf', mime: 'application/pdf', size: 5 }]);
  // The files are the service's; the words are the nook's while it holds the later ones.
  assert.deepEqual({ text: dig.text, files: dig.files }, { text: 'Reworded on the Mac', files });
  assert.equal(native.argsOf('sync_now').filter(({ request }) => request.mode === 'push').length, 1);
  assert.deepEqual(written(), []);
});
