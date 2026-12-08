import assert from 'node:assert/strict';
import test from 'node:test';

import { hasStory, initials, partAt, partBands, spacedDown } from './storyMap.js';

const PARTS = [
  { title: 'The dance', page: 1, y: 0.3 },
  { title: 'The drive home', page: 2, y: 0.5 },
  { title: 'Breakfast', page: 4, y: 0 },
];

test('a text has a story to map only when its aids divide it', () => {
  assert.equal(hasStory(null), false);
  assert.equal(hasStory({ glosses: [] }), false);
  assert.equal(hasStory({ structure: { parts: [PARTS[0]], turns: [] } }), false);
  assert.equal(hasStory({ structure: { parts: PARTS, turns: [] } }), true);
});

test('each part tints its pages from the words it begins on to where the next begins', () => {
  const bands = partBands(PARTS, 5);
  // Above the story's first words, the title: in no part.
  assert.deepEqual(bands[0], [{ part: 0, from: 0.3, to: 1 }]);
  // A page two parts meet on wears both.
  assert.deepEqual(bands[1], [{ part: 0, from: 0, to: 0.5 }, { part: 1, from: 0.5, to: 1 }]);
  assert.deepEqual(bands[2], [{ part: 1, from: 0, to: 1 }]);
  // The last part runs to the end.
  assert.deepEqual(bands[3], [{ part: 2, from: 0, to: 1 }]);
  assert.deepEqual(bands[4], [{ part: 2, from: 0, to: 1 }]);
});

test('a place is in the part that began last before it', () => {
  assert.equal(partAt(PARTS, 0.1), -1);
  assert.equal(partAt(PARTS, 0.9), 0);
  assert.equal(partAt(PARTS, 1.5), 1);
  assert.equal(partAt(PARTS, 4.9), 2);
});

test('marks a line apart stand clear of each other', () => {
  const tops = spacedDown([{ y: 0.1 }, { y: 0.12 }, { y: 0.13 }, { y: 0.8 }], 200, 16).map((mark) => mark.top);
  assert.deepEqual(tops, [20, 36, 52, 160]);
});

test('a character is drawn as the letters of their name, not of their title', () => {
  assert.equal(initials('Bernice'), 'B');
  assert.equal(initials('Warren McIntyre'), 'WM');
  assert.equal(initials('Mrs. Harvey'), 'H');
  assert.equal(initials('Anna Maria van Dyke'), 'AD');
});
