import assert from 'node:assert/strict';
import test from 'node:test';

import { aidedStore } from './aided.js';

test('rows asking in the same moment are asked about together, and each paper once', async () => {
  const requests = [];
  let send;
  const store = aidedStore({ ask: async (digests) => { requests.push(digests); return { sha256s: digests.filter((digest) => digest.startsWith('a')) }; }, wait: (go) => { send = go; } });
  let tellings = 0;
  store.subscribe(() => { tellings += 1; });
  store.want(['a1']);
  store.want(['b1', 'a1', null]);
  await send();
  assert.deepEqual(requests, [['a1', 'b1']]);
  assert.deepEqual([...store.have()], ['a1']);
  assert.equal(tellings, 1);
  send = null;
  store.want(['a1', 'b1']);
  assert.equal(send, null);
  store.want(['a2']);
  await send();
  assert.deepEqual([...store.have()].sort(), ['a1', 'a2']);
});

test('a paper that could not be asked about may be asked about again', async () => {
  let fail = true;
  let send;
  const store = aidedStore({ ask: async (digests) => { if (fail) throw new Error('offline'); return { sha256s: digests }; }, wait: (go) => { send = go; } });
  store.want(['a1']);
  await send();
  assert.equal(store.have().size, 0);
  fail = false;
  store.want(['a1']);
  await send();
  assert.deepEqual([...store.have()], ['a1']);
});
