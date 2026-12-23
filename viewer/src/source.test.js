import assert from 'node:assert/strict';
import test from 'node:test';

import { keptAids } from './source.js';

const PAPER = 'ab'.repeat(32);

// A paper's aids as the viewer's own asking would give them, and what was asked.
const asking = (standing) => {
  const asked = [];
  return {
    asked,
    of: (sha256) => ({
      ask: async () => { asked.push(sha256); return standing; },
      fetch: async (url) => ({ from: url, of: sha256 }),
    }),
  };
};

test('a shared paper with aids kept shows them, asked by the paper the link opens', async () => {
  const kept = asking({ status: 'ready', url: '/uploads/aids.json' });
  let read = 0;
  const aids = keptAids(async () => { read += 1; return PAPER; }, kept.of);
  assert.deepEqual(await aids.ask(), { status: 'ready', url: '/uploads/aids.json' });
  assert.deepEqual(await aids.fetch('/uploads/aids.json'), { from: '/uploads/aids.json', of: PAPER });
  assert.deepEqual(kept.asked, [PAPER]);
  assert.equal(read, 1);
});

test('a shared paper with none kept offers none, and none to prepare', async () => {
  for (const standing of [{ status: 'off' }, { status: 'none', can_prepare: true }, { status: 'pending' }, { status: 'failed' }]) {
    assert.equal(await keptAids(async () => PAPER, asking(standing).of).ask(), null);
  }
});
