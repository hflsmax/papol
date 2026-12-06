import test from 'node:test';
import assert from 'node:assert/strict';
import { carriedPaper, carriesPaper, carryPaper, dropEffectOn, placePaper } from './paperDrag.js';

const transfer = () => {
  const held = new Map();
  return {
    get types() { return [...held.keys()]; },
    setData: (type, value) => held.set(type, value),
    getData: (type) => held.get(type) ?? '',
  };
};
const recording = () => {
  const calls = [];
  return {
    calls,
    updatePaper: async (...sent) => { calls.push(['updatePaper', ...sent]); },
    addPaperToProject: async (...sent) => { calls.push(['addPaperToProject', ...sent]); },
    listProjects: async () => [{ uuid: 'p1', has_paper: false }, { uuid: 'p2', has_paper: true }],
  };
};

test('a row hands over its paper and the shelf it is on', () => {
  const data = transfer();
  assert.equal(carriesPaper(data), false);
  carryPaper(data, { sha256: 'ab', shelf_uuid: 's1', title: 'On $x^2$' });
  assert.equal(carriesPaper(data), true);
  assert.deepEqual(carriedPaper(data), { sha256: 'ab', shelfUuid: 's1' });
  assert.equal(data.effectAllowed, 'copyMove');
});

test('a drop of something else carries no paper', () => {
  assert.equal(carriedPaper(transfer()), null);
});

test('a shelf moves the paper and says so', async () => {
  const api = recording();
  const place = { kind: 'shelf', uuid: 's2', name: 'Drafts' };
  assert.equal(dropEffectOn(place), 'move');
  assert.deepEqual(await placePaper({ sha256: 'ab', shelfUuid: 's1' }, place, api), { changed: true, text: 'Moved to Drafts' });
  assert.deepEqual(api.calls, [['updatePaper', 'ab', { shelf_uuid: 's2' }]]);
});

test('the shelf a paper is already on asks nothing of the server', async () => {
  const api = recording();
  assert.deepEqual(
    await placePaper({ sha256: 'ab', shelfUuid: 's1' }, { kind: 'shelf', uuid: 's1', name: 'Reading' }, api),
    { changed: false, text: 'Already on Reading' },
  );
  assert.deepEqual(api.calls, []);
});

test('a project is added to, and the paper keeps its shelf', async () => {
  const api = recording();
  const place = { kind: 'project', uuid: 'p1', name: 'Reading group' };
  assert.equal(dropEffectOn(place), 'copy');
  assert.deepEqual(await placePaper({ sha256: 'ab', shelfUuid: 's1' }, place, api), { changed: true, text: 'Added to Reading group' });
  assert.deepEqual(api.calls, [['addPaperToProject', 'p1', 'ab']]);
});

test('a refusal is thrown for the page to show', async () => {
  const api = { ...recording(), addPaperToProject: async () => { throw new Error('Only members can open this project'); } };
  await assert.rejects(placePaper({ sha256: 'ab' }, { kind: 'project', uuid: 'p1', name: 'X' }, api), /Only members/);
});

test('a project that already holds the paper says so and is not added to', async () => {
  const api = recording();
  assert.deepEqual(
    await placePaper({ sha256: 'ab', shelfUuid: 's1' }, { kind: 'project', uuid: 'p2', name: 'Adaptive optics control' }, api),
    { changed: false, text: 'Already in Adaptive optics control' },
  );
  assert.deepEqual(api.calls, []);
});

test('a project is still added to when its papers cannot be asked for', async () => {
  const api = { ...recording(), listProjects: async () => { throw new Error('offline'); } };
  assert.equal((await placePaper({ sha256: 'ab' }, { kind: 'project', uuid: 'p1', name: 'X' }, api)).text, 'Added to X');
});
