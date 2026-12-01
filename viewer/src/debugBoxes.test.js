import assert from 'node:assert/strict';
import { test } from 'node:test';
import { debugMarks, lineTo, litBy, markAt } from './debugBoxes.js';

const analysis = () => ({
  status: 'ready',
  references: [
    { uuid: 'b0', index: 0, raw: 'A. Author. The Cited Work.', page: 2, y: 0.5, boxes: [{ page: 2, x: 0.1, y: 0.5, w: 0.8, h: 0.04 }] },
    { uuid: 'b1', index: 1, raw: 'B. Author. Another.', page: 2, y: 0.9, boxes: [{ page: 2, x: 0.1, y: 0.9, w: 0.8, h: 0.04 }, { page: 3, x: 0.1, y: 0.1, w: 0.8, h: 0.02 }] },
    { uuid: 'b2', index: 2, raw: 'Kept before entries had boxes.', page: 3, y: 0.2 },
  ],
  citations: [
    { reference_uuids: ['b0', 'b1'], label: '[1, 2]', inferred: false, boxes: [{ page: 2, x: 0.3, y: 0.2, w: 0.05, h: 0.01 }] },
    { reference_uuids: ['b1'], label: '[2]', inferred: true, boxes: [{ page: 1, x: 0.3, y: 0.2, w: 0.02, h: 0.01 }] },
  ],
  floats: [
    { uuid: 'f1', kind: 'figure', label: '1', title: 'A plume', page: 1, x: 0.1, y: 0.5, w: 0.8, h: 0.3 },
    { uuid: 'r0', kind: 'rule', label: '(A3)', page: 1, x: 0.2, y: 0.6, w: 0.2, h: 0.05 },
    { uuid: 'd0', kind: 'definition', label: 'Definition 2', page: 2, x: 0.1, y: 0.1, w: 0.3, h: 0.01, whole: { x: 0.1, y: 0.1, w: 0.8, h: 0.05 } },
    { uuid: 'p0', kind: 'proposition', label: 'Proposition 1', page: 2, x: 0.1, y: 0.3, w: 0.3, h: 0.01 },
  ],
  links: [
    { float_uuid: 'f1', label: '1', page: 1, x: 0.4, y: 0.1, w: 0.05, h: 0.01 },
    { float_uuid: 'r0', label: '(A3)', page: 2, x: 0.4, y: 0.7, w: 0.05, h: 0.01 },
    { float_uuid: 'gone', label: '9', page: 1, x: 0.4, y: 0.3, w: 0.05, h: 0.01 },
  ],
  headings: [{ number: '1', title: 'Introduction', level: 0, page: 1, top: 0.08 }],
});

test('every thing found and every link to one is a mark on its page', () => {
  const { byPage, counts } = debugMarks(analysis());
  assert.deepEqual(counts.figure, { found: 1, links: 1 });
  assert.deepEqual(counts.rule, { found: 1, links: 1 });
  assert.deepEqual(counts.statement, { found: 2, links: 0 });
  assert.deepEqual(counts.reference, { found: 3, links: 2 });
  assert.deepEqual(counts.heading, { found: 1, links: 0 });
  const first = byPage.get(1);
  assert.deepEqual(first.map((m) => [m.kind, m.role, m.tag]), [
    ['figure', 'found', 'Fig. 1'],
    ['rule', 'found', '(A3)'],
    ['figure', 'link', '→ Fig. 1'],
    ['reference', 'link', '→ #2'],
    ['heading', 'heading', 'H1 1 Introduction'],
  ]);
  // A definition read whole is drawn twice: its line, and all of it.
  assert.deepEqual(byPage.get(2).filter((m) => m.id === 'f:d0').map((m) => m.role), ['found', 'whole']);
  // An entry carried over a page is a box on each; one kept without boxes is a stroke where it begins.
  assert.deepEqual(byPage.get(3).map((m) => [m.id, m.role, m.tag]), [['b:b1', 'found', null], ['b:b2', 'heading', '#3']]);
});

test('a link says where it leads, and is drawn to a target on its own page', () => {
  const { byPage } = debugMarks(analysis());
  const figure = byPage.get(1).find((m) => m.role === 'link' && m.kind === 'figure');
  assert.deepEqual(figure.to, [{ x: 0.1, y: 0.5, w: 0.8, h: 0.3 }]);
  const rule = byPage.get(2).find((m) => m.role === 'link' && m.kind === 'rule');
  assert.equal(rule.tag, '→ (A3) p.1');
  assert.deepEqual(rule.to, []);
  const cite = byPage.get(2).find((m) => m.role === 'link' && m.kind === 'reference');
  assert.equal(cite.tag, '→ #1 #2');
  assert.equal(cite.to.length, 2);
  assert.equal(byPage.get(1).find((m) => m.kind === 'reference').guessed, true);
});

test('what is under the pointer lights what it leads to and what leads to it', () => {
  const { byPage } = debugMarks(analysis());
  const [figure, rule, link] = byPage.get(1);
  assert.equal(litBy(figure, link), true);
  assert.equal(litBy(link, figure), true);
  assert.equal(litBy(rule, link), false);
  assert.equal(litBy(byPage.get(2).find((m) => m.kind === 'rule'), rule), true);
  assert.equal(litBy(figure, null), false);
});

test('the smallest mark that holds the pointer is the one meant', () => {
  const marks = debugMarks(analysis()).byPage.get(1);
  assert.equal(markAt(marks, 0.3, 0.62).kind, 'rule');
  assert.equal(markAt(marks, 0.7, 0.62).kind, 'figure');
  assert.equal(markAt(marks, 0.7, 0.08).kind, 'heading');
  assert.equal(markAt(marks, 0.7, 0.4), null);
});

test('a line runs from the middle of a link to the nearest edge of its target', () => {
  const line = lineTo({ x: 0.4, y: 0.1, w: 0.1, h: 0.02 }, { x: 0.1, y: 0.5, w: 0.8, h: 0.3 });
  assert.ok(Math.abs(line.x1 - 0.45) < 1e-9 && Math.abs(line.y1 - 0.11) < 1e-9);
  assert.ok(Math.abs(line.x2 - 0.45) < 1e-9 && line.y2 === 0.5);
});
