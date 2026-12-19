import test from 'node:test';
import assert from 'node:assert/strict';
import { oncePerReturn } from './onReturn.js';

test('a return that says so twice refreshes once', () => {
  let at = 0, runs = 0;
  const refresh = oncePerReturn(() => { runs += 1; }, { now: () => at });
  refresh(); at = 5; refresh();
  assert.equal(runs, 1);
});

test('the next return refreshes again', () => {
  let at = 0, runs = 0;
  const refresh = oncePerReturn(() => { runs += 1; }, { now: () => at });
  refresh(); at = 60_000; refresh();
  assert.equal(runs, 2);
});
