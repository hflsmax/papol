import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { glyphEdges, measureTextWith } from './glyphEdges.js';
import { itemBox } from './references.js';

// A font of three widths, at the 100px it is measured at: thin letters,
// wide ones, and a space.
const ADVANCE = { i: 20, l: 20, m: 80, w: 80, ' ': 25 };
const fake = (text) => [...text].reduce((sum, char) => sum + (ADVANCE[char] ?? 50), 0);
const item = (str, ems, size = 10) => ({ str, width: ems * size, transform: [size, 0, 0, size, 100, 500] });
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);

afterEach(() => measureTextWith(null));

test('where text cannot be measured there are no edges, and a box shares the width out evenly', () => {
  measureTextWith(() => null);
  const line = item('illm', 1.4);
  assert.equal(glyphEdges(line, 'serif'), null);
  const viewport = { transform: [1, 0, 0, -1, 0, 800], width: 600, height: 800, scale: 1 };
  near(itemBox(line, viewport, 3, 4, 'serif').x, (100 + 14 * 0.75) / 600);
});

test('a character begins where the letters before it end, not a share of the line along', () => {
  measureTextWith(fake);
  // "ill" is 0.6em and "mmm" 2.4em of a 3em line: "mmm" begins a fifth of the way, not half.
  const edges = glyphEdges(item('illmmm', 3), 'serif');
  assert.equal(edges.length, 7);
  near(edges[0], 0);
  near(edges[3], 0.2);
  near(edges[6], 1);
  const viewport = { transform: [1, 0, 0, -1, 0, 800], width: 600, height: 800, scale: 1 };
  const box = itemBox(item('illmmm', 3), viewport, 3, 6, 'serif');
  near(box.x, (100 + 30 * 0.2) / 600);
  near(box.w, (30 * 0.8) / 600);
});

test('a justified line is spread at its spaces, and its letters keep their measure', () => {
  measureTextWith(fake);
  // "mm ii mm": letters 3.6em, two spaces of 0.25em. Printed 4.6em wide, each space is 0.5em.
  const edges = glyphEdges(item('mm ii mm', 4.6), 'serif');
  near(edges[2], 1.6 / 4.6);
  near(edges[3], 2.1 / 4.6);
  near(edges[5], 2.5 / 4.6);
  near(edges[6], 3.0 / 4.6);
  near(edges[8], 1);
});

test('a font wider or narrower than the one measured in is scaled alike throughout', () => {
  measureTextWith(fake);
  // Printed narrower than its letters alone: no space is left to spread.
  const edges = glyphEdges(item('mm ii mm', 2.05), 'serif');
  near(edges[2], 1.6 / 4.1);
  near(edges[3], 1.85 / 4.1);
  near(edges[8], 1);
});

test('an item with nothing to measure has no edges', () => {
  measureTextWith(fake);
  assert.equal(glyphEdges({ str: '', width: 0, transform: [10, 0, 0, 10, 0, 0] }, 'serif'), null);
  assert.equal(glyphEdges({ str: 'abc', width: 0, transform: [10, 0, 0, 10, 0, 0] }, 'serif'), null);
  assert.equal(glyphEdges({ str: 'abc', width: 15 }, 'serif'), null);
});
