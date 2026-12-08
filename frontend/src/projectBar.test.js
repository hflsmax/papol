import assert from 'node:assert/strict';
import test from 'node:test';
import { barColors, barLabel, barPaint, projectsOf } from './projectBar.js';

const READING = { uuid: 's1', name: 'Reading', color: '#7ba26c' };
const OPTICS = { uuid: 'p1', name: 'Adaptive optics control', color: '#c0623f' };
const GROUP = { uuid: 'p2', name: 'Reading group', color: '#8463b8' };
const projects = [OPTICS, GROUP];

test('a paper is in the projects the nook names, in the nook\'s order', () => {
  assert.deepEqual(projectsOf({ project_uuids: ['p2', 'p1', 'gone'] }, projects), [OPTICS, GROUP]);
  assert.deepEqual(projectsOf({}, projects), []);
});

test('the bar wears the paper\'s shelf, then each of its projects', () => {
  assert.deepEqual(barColors({ project_uuids: [] }, READING, projects), ['#7ba26c']);
  assert.deepEqual(barColors({ project_uuids: ['p1', 'p2'] }, READING, projects), ['#7ba26c', '#c0623f', '#8463b8']);
  assert.deepEqual(barColors({}, undefined, projects), []);
});

test('one colour paints the bar whole, several share it in equal lengths', () => {
  assert.equal(barPaint([]), undefined);
  assert.equal(barPaint(['#7ba26c']), '#7ba26c');
  assert.equal(barPaint(['#7ba26c', '#c0623f']),
    'linear-gradient(to bottom, #7ba26c 0% calc(50% - 1px), transparent calc(50% - 1px) calc(50% + 1px), #c0623f calc(50% + 1px) 100%)');
  assert.match(barPaint(['#111111', '#222222', '#333333']), /#222222 calc\(33\.333% \+ 1px\) calc\(66\.667% - 1px\)/);
});

test('the bar says where the paper is', () => {
  assert.equal(barLabel({ project_uuids: ['p1'] }, READING, projects), 'On Reading · In Adaptive optics control');
  assert.equal(barLabel({ project_uuids: ['p1', 'p2'] }, READING, projects), 'On Reading · In Adaptive optics control, Reading group');
  assert.equal(barLabel({}, READING, projects), 'On Reading');
});
