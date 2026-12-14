import assert from 'node:assert/strict';
import test from 'node:test';

import { STORY_KEY, hasStory, partAt, partBands, showStory, storyMarks, storyShown, storyStops } from './storyMap.js';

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

test('the parts are the bar\'s stops, each to where the next begins, and nothing stands before the first', () => {
  const stops = storyStops(PARTS.map((part, index) => ({ ...part, n: index + 1 })), 5);
  assert.deepEqual(stops.map((stop) => [stop.id, stop.at, stop.span]), [
    ['part-1', 0.3, 1.2], ['part-2', 1.5, 1.5], ['part-3', 3, 2],
  ]);
  assert.deepEqual(stops.map((stop) => stop.colour), [1, 2, 3]);
  assert.equal(stops[0].number, undefined);
  assert.deepEqual(storyStops([], 5), []);
});

test('turning points and comings-in are marked over the bar in the story\'s order', () => {
  const marks = storyMarks({
    turns: [{ title: 'The dare', page: 2, y: 0.5 }],
    entrances: [{ id: 'tom', name: 'Tom', page: 3, y: 0.1 }, { id: 'ann', name: 'Ann', page: 1, y: 0.2 }],
  });
  assert.deepEqual(marks.map((mark) => [mark.kind, mark.name, mark.at]), [
    ['entrance', 'Ann comes in', 0.2], ['turn', 'Turning point: The dare', 1.5], ['entrance', 'Tom comes in', 2.1],
  ]);
});

test('the story map is off until the reader turns it on, and the choice is kept on the device', (t) => {
  const kept = new Map();
  const had = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key) => kept.get(key) ?? null,
      setItem: (key, value) => { kept.set(key, String(value)); },
      removeItem: (key) => { kept.delete(key); },
    },
  });
  t.after(() => {
    if (had) Object.defineProperty(globalThis, 'localStorage', had);
    else delete globalThis.localStorage;
  });
  assert.equal(storyShown(), false);

  showStory(true);
  assert.equal(storyShown(), true);
  assert.equal(localStorage.getItem(STORY_KEY), 'on');

  showStory();
  assert.equal(storyShown(), false);
  assert.equal(localStorage.getItem(STORY_KEY), 'off');
});
