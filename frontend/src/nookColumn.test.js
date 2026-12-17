import test from 'node:test';
import assert from 'node:assert/strict';
import { byNookColumn, nookCell, nookColumn, nookColumnsFor, rememberNookColumn, rememberedNookColumn } from './nookColumn.js';

const NOW = Date.parse('2026-12-17T12:00:00Z');
const paper = (sha256, created_at, last_at, year, pinned = false) => ({ sha256, created_at, effort: last_at ? { seconds: 60, last_at } : null, year, pinned });
const PAPERS = [
  paper('old', '2026-10-30T10:00:00Z', '2026-12-16T10:00:00Z', 2019),
  paper('new', '2026-12-16T10:00:00Z', null, 2026),
  paper('mid', '2026-12-03T10:00:00Z', '2026-12-01T10:00:00Z', null),
  paper('pin', '2025-01-05T10:00:00Z', '2026-11-01T10:00:00Z', 2021, true),
];
const order = (value) => [...PAPERS].sort(byNookColumn(value)).map((p) => p.sha256);

test('the nook lists its papers by the column chosen, the pinned first', () => {
  assert.deepEqual(order('added'), ['pin', 'new', 'mid', 'old']);
  assert.deepEqual(order('read'), ['pin', 'old', 'mid', 'new']);
  assert.deepEqual(order('published'), ['pin', 'new', 'old', 'mid']);
});

test('papers the column says the same of stand newest in the nook first', () => {
  const same = [paper('a', '2026-01-01T00:00:00Z', null, 2024), paper('b', '2026-02-01T00:00:00Z', null, 2024)];
  assert.deepEqual(same.sort(byNookColumn('published')).map((p) => p.sha256), ['b', 'a']);
  assert.deepEqual(same.sort(byNookColumn('read')).map((p) => p.sha256), ['b', 'a']);
});

test('a cell reads what its column says of the paper', () => {
  assert.equal(nookCell(PAPERS[0], 'added', NOW), 'Oct 30');
  assert.equal(nookCell(PAPERS[3], 'added', NOW), 'Jan 2025');
  assert.equal(nookCell(PAPERS[0], 'read', NOW), 'Dec 16');
  assert.equal(nookCell(PAPERS[1], 'read', NOW), '—');
  assert.equal(nookCell(PAPERS[0], 'published', NOW), '2019');
  assert.equal(nookCell(PAPERS[2], 'published', NOW), '—');
});

test('a column no longer known is Added', () => {
  assert.equal(nookColumn('fondness').value, 'added');
});

test('Last read is offered only where the nook says how its papers were read', () => {
  assert.deepEqual(nookColumnsFor(PAPERS).map((c) => c.value), ['added', 'read', 'published']);
  assert.deepEqual(nookColumnsFor([{ sha256: 'mac', created_at: '2026-01-01T00:00:00Z', year: 2020 }]).map((c) => c.value), ['added', 'published']);
});

test('the column chosen is kept in this browser', () => {
  const kept = new Map();
  const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) } });
  try {
    assert.equal(rememberedNookColumn(), 'added');
    rememberNookColumn('read');
    assert.equal(rememberedNookColumn(), 'read');
    rememberNookColumn('added');
    assert.equal(kept.size, 0);
  } finally {
    if (before) Object.defineProperty(globalThis, 'localStorage', before); else delete globalThis.localStorage;
  }
});
