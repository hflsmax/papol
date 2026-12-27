import test from 'node:test';
import assert from 'node:assert/strict';
import known from '../../config/user_preferences.json' with { type: 'json' };
import { FEATURE_STATES } from '../../shared/featureStates.js';
import { NOOK_COLUMNS, byNookColumn, nookCell, nookColumn, nookColumnsFor, nookColumnChosen } from './nookColumn.js';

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
});

test('last activity is the later of a paper added and a paper read', () => {
  const papers = [...PAPERS, paper('late', '2026-11-01T10:00:00Z', '2026-12-16T18:00:00Z', 2020)];
  assert.deepEqual(papers.sort(byNookColumn('activity')).map((p) => p.sha256), ['pin', 'late', 'new', 'old', 'mid']);
  assert.equal(nookCell(PAPERS[0], 'activity', NOW), 'Dec 16');
  assert.equal(nookCell(PAPERS[1], 'activity', NOW), 'Dec 16');
  assert.equal(nookCell(PAPERS[2], 'activity', NOW), 'Dec 3');
});

test('papers the column says the same of stand newest in the nook first', () => {
  const same = [paper('a', '2026-01-01T00:00:00Z', null, 2024), paper('b', '2026-02-01T00:00:00Z', null, 2024)];
  assert.deepEqual(same.sort(byNookColumn('read')).map((p) => p.sha256), ['b', 'a']);
});

test('a cell reads what its column says of the paper', () => {
  assert.equal(nookCell(PAPERS[0], 'added', NOW), 'Oct 30');
  assert.equal(nookCell(PAPERS[3], 'added', NOW), 'Jan 2025');
  assert.equal(nookCell(PAPERS[0], 'read', NOW), 'Dec 16');
  assert.equal(nookCell(PAPERS[1], 'read', NOW), '—');
});

test('a column no longer known is Last activity', () => {
  assert.equal(nookColumn('published').value, 'activity');
});

test('What turns on reading is offered only where the nook says how its papers were read', () => {
  assert.deepEqual(nookColumnsFor(PAPERS).map((c) => c.value), ['activity', 'added', 'read']);
  assert.deepEqual(nookColumnsFor([{ sha256: 'mac', created_at: '2026-01-01T00:00:00Z', year: 2020 }]).map((c) => c.value), ['added']);
});

test('a nook opens on the column it says, or on Last activity', () => {
  assert.equal(nookColumnChosen({ column: 'read' }), 'read');
  assert.equal(nookColumnChosen({ column: 'published' }), 'activity');
  assert.equal(nookColumnChosen({}), 'activity');
});

test('Papol keeps every hint and every column this build can send', () => {
  assert.deepEqual(known.hints, FEATURE_STATES.map((state) => state.key));
  assert.deepEqual(known.choices['nook.column'], NOOK_COLUMNS.map((column) => column.value));
});
