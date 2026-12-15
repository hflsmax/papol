import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SHELF, installNativeHarness, sha256Hex } from '../../shared/testing/nativeHarness.js';

const native = await installNativeHarness();
const { enterOfflineMode } = await import('../../shared/connectivity.js');
const {
  addToNook, awaitPaperReading, createPaper, LOOKUP_GRACE_MS, uploadPaper,
} = await import('../../shared/api/papers.js');

const pdf = (text) => new File([`%PDF-1.4\n${text}\n%%EOF`], `${text}.pdf`, { type: 'application/pdf' });
const digestOf = async (file) => sha256Hex(new Uint8Array(await file.arrayBuffer()));

// The server holds the bytes already, so there is no PUT; being told
// they are in, it queues the reading.
// The indexes know no paper unless told one: the upload's job reads it.
function serverReadsUploads({ uploaded = null, known = null } = {}) {
  native.route('POST /api/files/upload-address', ({ json }) => ({
    json: { stored: true, file_path: `${json().sha256}.pdf` },
  }));
  native.route('POST /api/papers/lookup', () => (known
    ? { json: known }
    : { status: 404, json: { detail: 'No index knows this identifier' } }));
  native.route('POST /api/papers/uploaded', uploaded ?? (({ json }) => ({
    json: json().doi
      ? { job: null, file_path: json().file_path, sha256: json().file_path.slice(0, 64) }
      : { job: 'reading-job', file_path: json().file_path, sha256: json().file_path.slice(0, 64) },
  })));
}

test('a desktop PDF is kept in the nook and sent to be read, as a web upload is', async () => {
  serverReadsUploads();
  const file = pdf('sent');
  const uploaded = await uploadPaper(file, { identifier: { doi: '10.1145/3526113.3545636' } });

  const digest = await digestOf(file);
  assert.equal(uploaded.job, 'reading-job');
  assert.equal(uploaded.sha256, digest);
  assert.equal(uploaded.sendFailure, undefined);
  assert.equal(uploaded.offline, undefined);
  assert.ok(native.blobs.has(digest), 'the nook holds the bytes');
  const commands = native.commandNames();
  const kept = commands.indexOf('blob_import');
  const told = native.calls.findIndex(([command, request]) => (
    command === 'network_fetch' && request.url.endsWith('/papers/uploaded')));
  assert.ok(kept >= 0 && told > kept, 'kept first, then sent');
  assert.deepEqual(native.calls[told][1].json().identifier, { doi: '10.1145/3526113.3545636' });
});

test('a desktop PDF the indexes know is read by them while it is sent, and no job is waited for', async () => {
  const known = { doi: '10.1145/3526113.3545636', title: 'Known to the indexes', authors: '["Ada Lovelace"]', journal: 'UIST', year: 2022 };
  serverReadsUploads({ known });
  const uploaded = await uploadPaper(pdf('known'), { identifier: { doi: '10.1145/3526113.3545636' } });
  assert.equal(uploaded.job, null);
  assert.deepEqual(uploaded.reading, { ...known, file_path: `${uploaded.sha256}.pdf` });
  assert.deepEqual(await awaitPaperReading(uploaded), uploaded.reading);
  const told = native.calls.find(([command, request]) => (
    command === 'network_fetch' && request.url.endsWith('/papers/uploaded')));
  assert.equal(told[1].json().doi, '10.1145/3526113.3545636');
});

test('indexes still silent once the bytes are in are left to the job', async () => {
  serverReadsUploads();
  native.route('POST /api/papers/lookup', () => new Promise(() => {}));
  const started = Date.now();
  const uploaded = await uploadPaper(pdf('slow indexes'), { identifier: { doi: '10.1145/3526113.3545636' } });
  assert.equal(uploaded.job, 'reading-job');
  assert.equal(uploaded.reading, undefined);
  assert.ok(Date.now() - started < LOOKUP_GRACE_MS + 1000, 'the wait is bounded');
  const told = native.calls.find(([command, request]) => (
    command === 'network_fetch' && request.url.endsWith('/papers/uploaded')));
  assert.equal(told[1].json().doi, undefined);
});

test('a desktop PDF whose send fails is kept, and says why rather than that it could not be read', async () => {
  // What the Tauri HTTP plugin rejects with for a host outside its scope:
  // the command's Err string, not an Error.
  native.route(/./, () => { throw 'url not allowed on the configured scope: https://papol.test/api'; });
  const uploaded = await uploadPaper(pdf('refused'));
  assert.ok(native.blobs.has(uploaded.sha256), 'the nook has it all the same');
  assert.equal(uploaded.job, null);
  assert.match(String(uploaded.sendFailure?.message ?? uploaded.sendFailure), /not allowed on the configured scope/);
  assert.equal(await awaitPaperReading(uploaded), null);
});

test('a desktop PDF the server refuses to read is kept, and the refusal is what it says', async () => {
  // An answer, not a thrown error: the server was reached and failed.
  serverReadsUploads({ uploaded: { status: 503, json: { detail: 'The reader is resting' } } });
  const uploaded = await uploadPaper(pdf('unread'));
  assert.ok(native.blobs.has(uploaded.sha256));
  assert.equal(uploaded.job, null);
  assert.equal(uploaded.sendFailure.status, 503);
  assert.equal(uploaded.sendFailure.message, 'The reader is resting');
});

test('a PDF the nook cannot keep is not sent anywhere', async () => {
  serverReadsUploads();
  native.on('blob_import', () => { throw 'No space left on device'; });
  await assert.rejects(uploadPaper(pdf('full')), (failure) => failure === 'No space left on device');
  assert.deepEqual(native.requests(), [], 'nothing leaves for a file the nook does not hold');
});

test('a PDF added offline is named by its file, and its first thought is kept in the nook with it', async () => {
  // A paper is its PDF on this side of the wire too. Naming the row anything
  // else is refused by the replica before it is refused by the service, so
  // the import simply never lands.
  const file = pdf('offline');
  const digest = await digestOf(file);
  enterOfflineMode();
  const extracted = await uploadPaper(file);
  assert.equal(extracted.sha256, digest);
  assert.equal(extracted.offline, true);
  assert.equal(extracted.job, null, 'offline, it is not sent to be read');
  assert.deepEqual(native.requests(), []);
  assert.equal(await awaitPaperReading(extracted), null, 'and there is no reading to wait for');

  native.query('paper', { sha256: digest, copy_uuid: '22222222-2222-4222-8222-222222222222' });
  await createPaper({
    ...extracted, title: 'Added while offline',
    shelf_uuid: DEFAULT_SHELF,
    initial_comment: 'Worth a second read',
  });

  const [mutation] = native.argsOf('data_mutate');
  const byTable = Object.fromEntries(mutation.changes.map((change) => [change.table, change]));
  assert.equal(byTable.papers.uuid, digest, 'the paper is named by its file');
  assert.equal(byTable.copies.values.paper_sha256, digest);
  assert.equal(byTable.annotations, undefined);
  assert.equal(byTable.comments, undefined);
  // A first thought is the reader's own dig on the paper, kept in the nook
  // with it: offline it is written all the same, and sent with the paper.
  const dug = native.argsOf('data_mutate').flatMap(({ changes }) => changes).filter((change) => change.table === 'digs');
  assert.deepEqual(dug.map((change) => change.values), [{ paper_sha256: digest, annotation_uuid: null, text: 'Worth a second read' }]);
  assert.deepEqual(native.requests(), []);
});

test('a PDF added on the Mac while online has its first thought dug in the nook, and nothing waits for the server', async () => {
  const file = pdf('dug');
  const digest = await digestOf(file);
  serverReadsUploads();
  const extracted = await uploadPaper(file);
  native.query('paper', { sha256: digest, copy_uuid: '22222222-2222-4222-8222-222222222222' });
  const before = native.requests().length;
  await createPaper({ ...extracted, title: 'Added online', shelf_uuid: DEFAULT_SHELF, initial_comment: '  Worth a second read ' });

  const changes = native.argsOf('data_mutate').flatMap((mutation) => mutation.changes);
  assert.ok(!changes.some((change) => change.table === 'annotations'));
  // The paper is in the nook first, so the dig has a paper to be about;
  // both are sent at the next sync, and neither is asked of the server here.
  assert.deepEqual(changes.map((change) => change.table).filter((table) => table !== 'copy_tags'), ['papers', 'copies', 'digs']);
  assert.deepEqual(changes.at(-1).values, { paper_sha256: digest, annotation_uuid: null, text: 'Worth a second read' });
  assert.equal(native.requests().length, before);
});

test('a first thought that cannot be dug does not undo adding the paper', async () => {
  const file = pdf('undug');
  const digest = await digestOf(file);
  serverReadsUploads();
  const extracted = await uploadPaper(file);
  native.route('POST /api/digs', { status: 502, body: 'Bad gateway' });
  native.query('paper', { sha256: digest, copy_uuid: '22222222-2222-4222-8222-222222222222' });
  const paper = await createPaper({ ...extracted, title: 'Added anyway', shelf_uuid: DEFAULT_SHELF, initial_comment: 'Worth a read' });
  assert.equal(paper.sha256, digest);
});

test('adding a paper from another nook directly downloads it without running manual sync', async () => {
  const bytes = new TextEncoder().encode('%PDF-1.4\nready\n%%EOF');
  const digest = sha256Hex(bytes);
  const paper = {
    title: 'Ready to read', file_path: 'ready.pdf', sha256: digest,
    created_at: '2026-09-14T00:00:00Z',
  };
  native.route('GET /uploads/ready.pdf', { body: bytes, headers: { 'Content-Type': 'application/pdf' } });
  native.query('paper', { ...paper, copy_uuid: '33333333-3333-4333-8333-333333333333' });

  const added = await addToNook(paper);

  assert.ok(native.argsOf('sync_now').every(({ request }) => request.mode === 'pull'));
  const commands = native.commandNames();
  assert.ok(commands.indexOf('network_fetch') < commands.indexOf('blob_import'));
  assert.ok(commands.indexOf('blob_import') < commands.indexOf('data_mutate'));
  const [download] = native.requests('plugin');
  assert.deepEqual(download.options.headers, { Authorization: 'Bearer secret-token' }, 'the PDF is asked for with the session, as its route requires');
  assert.ok(native.blobs.has(digest));
  assert.ok(added.copy_uuid);
});

test('a PDF that is not the paper it claims to be is not kept', async () => {
  const paper = { title: 'Swapped', file_path: 'swapped.pdf', sha256: 'e'.repeat(64) };
  native.route('GET /uploads/swapped.pdf', { body: 'not those bytes' });
  await assert.rejects(addToNook(paper), /did not match the paper it was added as/);
  assert.equal(native.blobs.size, 0, 'the wrong bytes are discarded');
  assert.equal(native.argsOf('data_mutate').length, 0);
});

// ---- the upload form's parity with the web's (PaperUpload.jsx)

const PUBLIC_SHELF = '99999999-9999-4999-8999-999999999999';
const twoShelves = () => [
  { uuid: DEFAULT_SHELF, name: 'Reading', is_default: 1, is_public: 0, position: 0 },
  { uuid: PUBLIC_SHELF, name: 'On display', is_default: 0, is_public: 1, position: 1 },
];
// The paper's own address on the service, by the name its file gives it.
const SAID = /\/api\/papers\/[0-9a-f]{32}$/;
const copyWritten = () => native.argsOf('data_mutate').flatMap(({ changes }) => changes).find((change) => change.table === 'copies');

test('a PDF added on the Mac goes on the public shelf chosen for it, as on the web', async () => {
  const file = pdf('displayed');
  serverReadsUploads();
  native.query('shelves', twoShelves);
  const extracted = await uploadPaper(file);
  native.query('paper', { sha256: extracted.sha256, copy_uuid: '22222222-2222-4222-8222-222222222222' });
  await createPaper({ ...extracted, title: 'On display', shelf_uuid: PUBLIC_SHELF });
  assert.equal(copyWritten().values.shelf_uuid, PUBLIC_SHELF);
});

test('offline, a PDF is not put on display: it is kept on a private shelf', async () => {
  const file = pdf('kept back');
  native.query('shelves', twoShelves);
  enterOfflineMode();
  const extracted = await uploadPaper(file);
  native.query('paper', { sha256: extracted.sha256, copy_uuid: '22222222-2222-4222-8222-222222222222' });
  await createPaper({ ...extracted, title: 'Kept back', shelf_uuid: PUBLIC_SHELF });
  assert.equal(copyWritten().values.shelf_uuid, DEFAULT_SHELF);
  assert.deepEqual(native.requests(), []);
});

test('why it matters and being an author are said to the service once the Mac has added the paper', async () => {
  const file = pdf('mine');
  const digest = await digestOf(file);
  serverReadsUploads();
  native.route(SAID, ({ json }) => ({ json: { sha256: digest, ...json() } }));
  const extracted = await uploadPaper(file);
  native.query('paper', { sha256: digest, copy_uuid: '22222222-2222-4222-8222-222222222222' });
  const paper = await createPaper({
    ...extracted, title: 'Mine', shelf_uuid: DEFAULT_SHELF, thought: ' It started the field ', is_author: true,
  });

  const commands = native.commandNames();
  const told = native.calls.findIndex(([command, request]) => (
    command === 'network_fetch' && request.method === 'PUT' && SAID.test(request.url)));
  assert.ok(told > commands.indexOf('data_mutate'), 'the nook has the paper first');
  assert.ok(commands.slice(0, told).includes('sync_now'), 'and the service is sent it before it is told about it');
  assert.deepEqual(native.calls[told][1].json(), { thought: 'It started the field', is_author: true });
  // Neither is the replica's to write.
  assert.equal(copyWritten().values.thought, undefined);
  assert.equal(copyWritten().values.is_author, undefined);
  assert.equal(paper.thought, 'It started the field');
  assert.equal(paper.is_author, true);
  assert.equal(paper.unsaid, undefined);
});

test('a paper is added on the Mac even when the service could not be told why it matters', async () => {
  const file = pdf('untold');
  const digest = await digestOf(file);
  serverReadsUploads();
  native.route(SAID, { status: 502, body: 'Bad gateway' });
  const extracted = await uploadPaper(file);
  native.query('paper', { sha256: digest, copy_uuid: '22222222-2222-4222-8222-222222222222' });
  const paper = await createPaper({ ...extracted, title: 'Untold', shelf_uuid: DEFAULT_SHELF, thought: 'Worth it' });
  assert.equal(paper.sha256, digest);
  assert.ok(paper.unsaid, 'and says what it could not do');
});

test('nothing is said to the service for a paper with no thought and no author', async () => {
  const file = pdf('plain');
  serverReadsUploads();
  const extracted = await uploadPaper(file);
  const before = native.requests().length;
  native.query('paper', { sha256: extracted.sha256, copy_uuid: '22222222-2222-4222-8222-222222222222' });
  await createPaper({ ...extracted, title: 'Plain', shelf_uuid: DEFAULT_SHELF, thought: null, is_author: false });
  assert.equal(native.requests().length, before);
});

test('the version Papol already holds is saved on the service after the nook is pushed, and pulled back', async () => {
  const file = pdf('newer');
  serverReadsUploads();
  const known = 'c'.repeat(64);
  native.route('POST /api/papers', ({ json }) => ({ json: { sha256: known, ...json() } }));
  const extracted = await uploadPaper(file);
  await createPaper({ title: 'Known', file_path: `${known}.pdf`, discard_file_path: extracted.file_path, shelf_uuid: DEFAULT_SHELF });
  const commands = native.commandNames();
  const posted = native.calls.findIndex(([command, request]) => (
    command === 'network_fetch' && request.method === 'POST' && request.url.endsWith('/api/papers')));
  assert.ok(posted >= 0);
  const pushed = native.calls.findIndex(([command, args]) => command === 'sync_now' && args.request.mode === 'push');
  assert.ok(pushed >= 0 && pushed < posted, 'the shelf and tags it names are on the service first');
  assert.equal(commands.includes('data_mutate'), false, 'the nook writes no paper it holds no file for');
});
