import assert from 'node:assert/strict';
import test from 'node:test';
import { barLabel, barMarks, barPaint, nookRows, projectsOf } from './projectBar.js';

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
  const shelf = { color: '#7ba26c', project: false };
  assert.deepEqual(barMarks({ kept: true, project_uuids: [] }, READING, projects), [shelf]);
  assert.deepEqual(barMarks({ kept: true, project_uuids: ['p1', 'p2'] }, READING, projects),
    [shelf, { color: '#c0623f', project: true }, { color: '#8463b8', project: true }]);
  assert.deepEqual(barMarks({ kept: false, project_uuids: ['p2'] }, undefined, projects), [{ color: '#8463b8', project: true }]);
  assert.deepEqual(barMarks({ kept: true }, undefined, projects), []);
});

test('a shelf paints its length whole and a project in bands, in equal lengths', () => {
  const shelf = { color: '#7ba26c', project: false };
  const project = { color: '#c0623f', project: true };
  const bands = 'repeating-linear-gradient(to bottom, #c0623f 0 3px, transparent 3px 5px)';
  assert.equal(barPaint([]), undefined);
  assert.equal(barPaint([shelf]), '#7ba26c');
  assert.equal(barPaint([project]), bands);
  assert.equal(barPaint([shelf, project]),
    `linear-gradient(#7ba26c, #7ba26c) 0 0% / 100% calc((100% - 2px) / 2) no-repeat, ${bands} 0 100% / 100% calc((100% - 2px) / 2) no-repeat`);
  assert.match(barPaint([shelf, project, project]), / 0 50% \/ 100% calc\(\(100% - 4px\) \/ 3\) no-repeat/);
});

test('the bar says where the paper is', () => {
  assert.equal(barLabel({ kept: true, project_uuids: ['p1'] }, READING, projects), 'On Reading · In Adaptive optics control');
  assert.equal(barLabel({ kept: false, project_uuids: ['p1', 'p2'] }, undefined, projects), 'In Adaptive optics control, Reading group');
  assert.equal(barLabel({ kept: true }, READING, projects), 'On Reading');
});
