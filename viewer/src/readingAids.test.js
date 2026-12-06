import assert from 'node:assert/strict';
import test from 'node:test';

import {
  LEVEL_KEY, aidLevel, chooseAidLevel, findNames, findPhrase, foldAidText, linesOf,
  paragraphEnd, plainAidText, subscribeAidLevel,
} from './readingAids.js';

const withStorage = (t) => {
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
  return kept;
};

test('a phrase is found whatever the page does with spacing, case, quotes and a broken word', () => {
  assert.equal(plainAidText('  The “Stag”  Line '), 'the "stag" line');
  assert.equal(plainAidText('terrify- ing'), 'terrifying');
  assert.equal(plainAidText('terrify‐ ing'), 'terrifying');
  assert.equal(plainAidText('cut-in'), 'cutin');

  const text = 'It was a terrify- ing dance; the  Stags\ncut in on Bernice.';
  const fold = foldAidText(text);
  const broken = findPhrase(fold, 'terrifying');
  assert.equal(text.slice(broken.index, broken.index + broken.length), 'terrify- ing');
  const stags = findPhrase(fold, 'stags cut in');
  assert.equal(text.slice(stags.index, stags.index + stags.length), 'Stags\ncut in');
  assert.equal(findPhrase(fold, 'wallflower'), null);
  assert.equal(findPhrase(fold, '  '), null);
});

test('a phrase printed twice is found again past the place already taken', () => {
  const text = 'bobbed hair and bobbed hair';
  const fold = foldAidText(text);
  const first = findPhrase(fold, 'bobbed hair');
  const second = findPhrase(fold, 'bobbed hair', [first]);
  assert.equal(first.index, 0);
  assert.equal(second.index, 16);
  assert.equal(findPhrase(fold, 'bobbed hair', [first, second]), null);
});

test('the words around a phrase say which of its uses is meant', () => {
  const text = 'The stags stood by the wall. Warren, one of the unfortunate stags, felt for a cigarette.';
  const fold = foldAidText(text);
  assert.equal(findPhrase(fold, 'stags').index, 4);
  const second = findPhrase(fold, 'stags', [], 'the unfortunate stags, felt');
  assert.equal(second.index, text.lastIndexOf('stags'));
  assert.equal(second.length, 5);
  // Words that are not on the page: the first use.
  assert.equal(findPhrase(fold, 'stags', [], 'the lonely stags').index, 4);
});

test('a paragraph ends before an indented line, a wider gap, or after a short line', () => {
  const line = (y, x = 0.1, w = 0.8) => ({ x, y, w, h: 0.02 });
  // Two paragraphs, the second begun with an indent.
  const indented = [line(0.10), line(0.13), line(0.16, 0.1, 0.5), line(0.19, 0.14, 0.76), line(0.22), line(0.25)];
  assert.equal(paragraphEnd(indented, 0), 2);
  assert.equal(paragraphEnd(indented, 3), 5);
  // Two paragraphs parted by room.
  const spaced = [line(0.10), line(0.13), line(0.20), line(0.23)];
  assert.equal(paragraphEnd(spaced, 0), 1);
  assert.equal(paragraphEnd(spaced, 2), 3);
  assert.equal(paragraphEnd([], 0), -1);
});

test('items on one line are one line', () => {
  const lines = linesOf([
    { x: 0.5, y: 0.1, w: 0.3, h: 0.02 },
    { x: 0.1, y: 0.101, w: 0.35, h: 0.02 },
    { x: 0.1, y: 0.14, w: 0.7, h: 0.02 },
  ]);
  assert.equal(lines.length, 2);
  assert.ok(Math.abs(lines[0].x - 0.1) < 1e-9 && Math.abs(lines[0].w - 0.7) < 1e-9);
});

test('the reader gets glosses and cards until they choose less, and the choice is kept on the device', (t) => {
  const kept = withStorage(t);
  assert.equal(aidLevel(), 'cards');
  let heard = 0;
  const stop = subscribeAidLevel(() => { heard += 1; });
  chooseAidLevel('glosses');
  assert.equal(aidLevel(), 'glosses');
  assert.equal(kept.get(LEVEL_KEY), 'glosses');
  chooseAidLevel('none');
  assert.equal(aidLevel(), 'none');
  assert.equal(heard, 2);
  chooseAidLevel('everything');
  assert.equal(aidLevel(), 'none');
  stop();
  chooseAidLevel('cards');
  assert.equal(heard, 2);
});

test('a character is found wherever the text prints one of their names, as a word of its own', () => {
  const bernice = { id: 'bernice', name: 'Bernice', names: ['Bernice'] };
  const marjorie = { id: 'marjorie', name: 'Marjorie', names: ['Marjorie', 'Miss Harvey'] };
  const mother = { id: 'mrs-harvey', name: 'Mrs. Harvey', names: ['Mrs. Harvey'] };
  const rose = { id: 'rose', name: 'Rose', names: ['Rose', 'Tom'] };
  const text = 'Bernice rose. “Tomorrow,” said Mrs. Harvey, “Bernice’s cousin, Miss  Harvey, and Rose will go.” MARJORIE laughed with Mar- jorie.';
  const fold = foldAidText(text);
  const found = findNames(fold, [bernice, marjorie, mother, rose]);
  assert.deepEqual(
    found.map((at) => [text.slice(at.index, at.index + at.length), at.character.id]),
    [['Bernice', 'bernice'], ['Mrs. Harvey', 'mrs-harvey'], ['Bernice', 'bernice'], ['Miss  Harvey', 'marjorie'], ['Rose', 'rose'], ['MARJORIE', 'marjorie'], ['Mar- jorie', 'marjorie']],
  );
  // Not inside what a gloss or a context has already.
  const taken = [{ index: 0, length: 12 }];
  assert.equal(findNames(fold, [bernice], taken).length, 1);
  assert.deepEqual(findNames(fold, []), []);
});
