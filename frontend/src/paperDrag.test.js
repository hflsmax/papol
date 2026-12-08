import test from 'node:test';
import assert from 'node:assert/strict';
import { carriedPapers, carriesPaper, carryPaper, carryPapers, dropEffectOn, placePaper, placePapers } from './paperDrag.js';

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
  assert.deepEqual(carriedPapers(data), [{ sha256: 'ab', shelfUuid: 's1' }]);
  assert.equal(data.effectAllowed, 'copyMove');
});

test('a drop of something else carries no paper', () => {
  assert.equal(carriedPapers(transfer()), null);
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

test('the papers picked together are handed over together, as listed', () => {
  const data = transfer();
  carryPapers(data, [{ sha256: 'ab', shelf_uuid: 's1', title: 'One' }, { sha256: 'cd', shelf_uuid: null, title: 'Two' }]);
  assert.deepEqual(carriedPapers(data), [{ sha256: 'ab', shelfUuid: 's1' }, { sha256: 'cd', shelfUuid: null }]);
  assert.equal(data.getData('text/plain'), 'One\nTwo');
});

test('one paper dropped alone is told as it always was', async () => {
  const api = recording();
  assert.deepEqual(
    await placePapers([{ sha256: 'ab', shelfUuid: 's1' }], { kind: 'shelf', uuid: 's2', name: 'Drafts' }, api),
    { changed: true, text: 'Moved to Drafts' },
  );
});

test('several papers move to a shelf and are counted once', async () => {
  const api = recording();
  const carried = [{ sha256: 'ab', shelfUuid: 's1' }, { sha256: 'cd', shelfUuid: 's1' }, { sha256: 'ef', shelfUuid: 's3' }];
  assert.deepEqual(await placePapers(carried, { kind: 'shelf', uuid: 's2', name: 'Drafts' }, api), { changed: true, text: 'Moved 3 papers to Drafts' });
  assert.deepEqual(api.calls.map((call) => call[1]), ['ab', 'cd', 'ef']);
});

test('those already on the shelf are left and said', async () => {
  const api = recording();
  const carried = [{ sha256: 'ab', shelfUuid: 's1' }, { sha256: 'cd', shelfUuid: 's2' }, { sha256: 'ef', shelfUuid: 's1' }];
  assert.deepEqual(
    await placePapers(carried, { kind: 'shelf', uuid: 's2', name: 'Drafts' }, api),
    { changed: true, text: 'Moved 2 papers to Drafts; 1 was already there' },
  );
  assert.deepEqual(api.calls.map((call) => call[1]), ['ab', 'ef']);
  assert.deepEqual(
    await placePapers(carried.map((p) => ({ ...p, shelfUuid: 's2' })), { kind: 'shelf', uuid: 's2', name: 'Drafts' }, recording()),
    { changed: false, text: 'All 3 already on Drafts' },
  );
});

test('several papers are added to a project', async () => {
  const api = recording();
  const carried = [{ sha256: 'ab', shelfUuid: 's1' }, { sha256: 'cd', shelfUuid: 's1' }];
  assert.deepEqual(await placePapers(carried, { kind: 'project', uuid: 'p1', name: 'Reading group' }, api), { changed: true, text: 'Added 2 papers to Reading group' });
  assert.deepEqual(api.calls, [['addPaperToProject', 'p1', 'ab'], ['addPaperToProject', 'p1', 'cd']]);
});

test('a paper refused among several does not stop the rest, and is said', async () => {
  const api = recording();
  api.updatePaper = async (sha256) => { if (sha256 === 'cd') throw new Error('That shelf is gone'); };
  const carried = [{ sha256: 'ab', shelfUuid: 's1' }, { sha256: 'cd', shelfUuid: 's1' }, { sha256: 'ef', shelfUuid: 's1' }];
  assert.deepEqual(
    await placePapers(carried, { kind: 'shelf', uuid: 's2', name: 'Drafts' }, api),
    { changed: true, text: 'Moved 2 of 3 papers to Drafts. That shelf is gone', failed: true },
  );
  api.updatePaper = async () => { throw new Error('That shelf is gone'); };
  assert.deepEqual(
    await placePapers(carried, { kind: 'shelf', uuid: 's2', name: 'Drafts' }, api),
    { changed: false, text: 'That shelf is gone', failed: true },
  );
});
