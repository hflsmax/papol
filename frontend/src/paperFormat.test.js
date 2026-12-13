import test from 'node:test';
import assert from 'node:assert/strict';
import { fondnessOf, formatAuthors, newestFirst } from './paperFormat.js';

test('names up to two authors and abbreviates longer lists', () => {
  assert.equal(formatAuthors('["Gordon D. Plotkin"]'), 'Gordon D. Plotkin');
  assert.equal(formatAuthors('["Whitfield Diffie","Martin E. Hellman"]'), 'Whitfield Diffie, Martin E. Hellman');
  assert.equal(formatAuthors('["Ashish Vaswani","Noam Shazeer","Niki Parmar"]'), 'Ashish Vaswani et al.');
});

test('shows nothing for no authors', () => {
  assert.equal(formatAuthors(null), '');
  assert.equal(formatAuthors(''), '');
});

test('orders the most recently added paper first', () => {
  const papers = [
    { title: 'old', created_at: '2026-01-01T00:00:00Z' },
    { title: 'new', created_at: '2026-09-01T00:00:00Z' },
  ];
  assert.deepEqual([...papers].sort(newestFirst).map((paper) => paper.title), ['new', 'old']);
});

test('a group\'s fondness is one heart: the mean of what was said, by those who said it', () => {
  const who = (name, fondness) => ({ user: { uuid: name }, fondness });
  assert.equal(fondnessOf([]), null);
  assert.equal(fondnessOf(undefined), null);
  // Whoever said nothing is not counted.
  assert.equal(fondnessOf([who('a', null), who('b', undefined)]), null);
  const group = fondnessOf([who('a', 3), who('b', null), who('c', 5), who('d', 4)]);
  assert.equal(group.count, 3);
  assert.equal(group.mean, 4);
  assert.equal(group.level, 4);
  // Fondest first, and as listed among the equally fond.
  assert.deepEqual(fondnessOf([who('a', 3), who('c', 5), who('d', 3)]).said.map((s) => s.user.uuid), ['c', 'a', 'd']);
  // The glyph is the step nearest the mean.
  assert.equal(fondnessOf([who('a', 4), who('b', 3)]).level, 4);
  assert.equal(fondnessOf([who('a', 1), who('b', 2), who('c', 1)]).level, 1);
  assert.equal(fondnessOf([who('a', 5)]).mean.toFixed(1), '5.0');
});
