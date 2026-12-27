import assert from 'node:assert/strict';
import test from 'node:test';

import { askedStore } from './aidsAsked.js';

// A store whose service answers, in turn, what is given; waits are run by hand.
function with_(answers, { prepared = { status: 'pending' } } = {}) {
  const did = { asks: 0, read: [], prepared: [], kept: [], waits: [] };
  const store = askedStore({
    ask: async () => { did.asks += 1; const answer = answers.shift(); if (answer instanceof Error) throw answer; return answer; },
    read: async (paper) => { did.read.push(paper); return [{ page: 1, text: 'Words.' }]; },
    prepare: async (sha256, pages) => { did.prepared.push([sha256, pages]); if (prepared instanceof Error) throw prepared; return prepared; },
    kept: (sha256) => did.kept.push(sha256),
    wait: (again) => did.waits.push(again),
  });
  return { store, did };
}

test('a paper without aids has its text sent, and is asked after until they are kept', async () => {
  const { store, did } = with_([{ status: 'none', can_prepare: true }, { status: 'pending' }, { status: 'ready', url: '/x' }]);
  let tellings = 0;
  store.subscribe(() => { tellings += 1; });
  await store.start('a1', { sha256: 'a1', file_path: 'a1.pdf' });
  assert.deepEqual(did.prepared, [['a1', [{ page: 1, text: 'Words.' }]]]);
  assert.equal(store.preparing().has('a1'), true);
  // Pressed again while they are written, nothing more is sent.
  await store.start('a1');
  assert.equal(did.prepared.length, 1);
  await did.waits.shift()();
  assert.equal(store.preparing().has('a1'), true);
  await did.waits.shift()();
  assert.deepEqual(did.kept, ['a1']);
  assert.equal(store.preparing().has('a1'), false);
  assert.ok(tellings >= 2);
});

test('aids kept or being written already are not asked for again', async () => {
  const { store, did } = with_([{ status: 'ready', url: '/x' }, { status: 'pending' }]);
  await store.start('a1');
  assert.deepEqual(did.kept, ['a1']);
  assert.equal(store.preparing().has('a1'), false);
  await store.start('b2');
  assert.equal(store.preparing().has('b2'), true);
  assert.deepEqual(did.read, []);
  assert.deepEqual(did.prepared, []);
});

test('for a reader who may not have them prepared nothing is read, and the glyph is as it was', async () => {
  const { store, did } = with_([{ status: 'off' }, { status: 'none', can_prepare: false, why: 'Add this paper to your nook to prepare its reading aids.' }]);
  await store.start('a1');
  await store.start('b2');
  assert.equal(store.preparing().size, 0);
  assert.deepEqual(did.read, []);
  assert.deepEqual(did.kept, []);
});

test('what the service refuses when the text is sent leaves the glyph as it was', async () => {
  const month = with_([{ status: 'none', can_prepare: true }], { prepared: { status: 'none', can_prepare: false, why: 'Papol has prepared all the reading aids it can this month.' } });
  await month.store.start('a1');
  assert.equal(month.store.preparing().size, 0);
  const empty = with_([{ status: 'failed' }], { prepared: Object.assign(new Error('pages'), { status: 422 }) });
  await empty.store.start('a1');
  assert.equal(empty.did.prepared.length, 1);
  assert.equal(empty.store.preparing().size, 0);
});

test('a writing that fails frees the glyph to be pressed again', async () => {
  const { store, did } = with_([{ status: 'none', can_prepare: true }, new Error('offline'), { status: 'failed' }]);
  await store.start('a1');
  await did.waits.shift()();
  assert.equal(store.preparing().has('a1'), true);
  await did.waits.shift()();
  assert.equal(store.preparing().has('a1'), false);
});
