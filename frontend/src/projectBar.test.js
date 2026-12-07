import assert from 'node:assert/strict';
import test from 'node:test';
import { barColors, barLabel, barPaint, nookRows, projectsOf } from './projectBar.js';

const READING = { uuid: 's1', name: 'Reading', color: '#7ba26c' };
const OPTICS = { uuid: 'p1', name: 'Adaptive optics control', color: '#c0623f' };
const GROUP = { uuid: 'p2', name: 'Reading group', color: '#8463b8' };
const projects = [OPTICS, GROUP];

test('a nook lists its own papers, then the papers of its projects it does not keep', () => {
  const nook = {
    papers: [{ sha256: 'a', shelf_uuid: 's1', tags: [], pinned: true, created_at: '2026-12-01', project_uuids: ['p1'] }],
    project_papers: [{ sha256: 'b', title: 'Theirs', added_at: '2026-12-03', project_uuids: ['p2'], effort: null }],
  };
  const rows = nookRows(nook);
  assert.deepEqual(rows.map((r) => [r.sha256, r.kept, r.shelf_uuid, r.pinned, r.created_at]), [
    ['a', true, 's1', true, '2026-12-01'],
    ['b', false, null, false, '2026-12-03'],
  ]);
  assert.deepEqual(rows[1].tags, []);
  // A nook read from the device names no projects' papers.
  assert.equal(nookRows({ papers: [] }).length, 0);
});

test('a row is in the projects the nook names, in the nook\'s order', () => {
  assert.deepEqual(projectsOf({ project_uuids: ['p2', 'p1', 'gone'] }, projects), [OPTICS, GROUP]);
  assert.deepEqual(projectsOf({}, projects), []);
});

test('the bar wears the shelf of a kept paper, then each of its projects', () => {
  assert.deepEqual(barColors({ kept: true, project_uuids: [] }, READING, projects), ['#7ba26c']);
  assert.deepEqual(barColors({ kept: true, project_uuids: ['p1', 'p2'] }, READING, projects), ['#7ba26c', '#c0623f', '#8463b8']);
  assert.deepEqual(barColors({ kept: false, project_uuids: ['p2'] }, undefined, projects), ['#8463b8']);
  assert.deepEqual(barColors({ kept: true }, undefined, projects), []);
});

test('one colour paints the bar whole, several share it in equal lengths', () => {
  assert.equal(barPaint([]), undefined);
  assert.equal(barPaint(['#7ba26c']), '#7ba26c');
  assert.equal(barPaint(['#7ba26c', '#c0623f']),
    'linear-gradient(to bottom, #7ba26c 0% calc(50% - 1px), transparent calc(50% - 1px) calc(50% + 1px), #c0623f calc(50% + 1px) 100%)');
  assert.match(barPaint(['#111111', '#222222', '#333333']), /#222222 calc\(33\.333% \+ 1px\) calc\(66\.667% - 1px\)/);
});

test('the bar says where the paper is', () => {
  assert.equal(barLabel({ kept: true, project_uuids: ['p1'] }, READING, projects), 'On Reading · In Adaptive optics control');
  assert.equal(barLabel({ kept: false, project_uuids: ['p1', 'p2'] }, undefined, projects), 'In Adaptive optics control, Reading group');
  assert.equal(barLabel({ kept: true }, READING, projects), 'On Reading');
});
