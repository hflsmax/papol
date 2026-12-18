import assert from 'node:assert/strict';
import test from 'node:test';

import {
  KINDS_KEY, aidKinds, anyAidKind, findNames, findPhrase, foldAidText, keptAidKinds, linesOf,
  paragraphEnd, plainAidText, showAidKind, subscribeAidKinds,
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

test('a phrase is found as a word of its own, not inside another', () => {
  const text = 'She poured the coffee, then sprayed her ankles with Off! and sat by the stag-line, terrify- ing.';
  const fold = foldAidText(text);
  const off = findPhrase(fold, 'Off');
  assert.equal(text.slice(off.index, off.index + off.length), 'Off');
  assert.equal(off.index, text.indexOf('Off!'));
  assert.equal(findPhrase(fold, 'Off', [], 'the coffee, then').index, text.indexOf('Off!'));
  assert.equal(findPhrase(fold, 'fee'), null);
  // A hyphen inside a line parts two words; one at a line's end does not.
  assert.equal(findPhrase(fold, 'stag').index, text.indexOf('stag'));
  assert.equal(findPhrase(fold, 'line').index, text.indexOf('line'));
  assert.equal(findPhrase(fold, 'ing'), null);
  assert.equal(findPhrase(fold, 'terrify'), null);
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

test('the reader has every kind of aid until they choose, each kind on its own, and the choice is kept on the device', (t) => {
  const kept = withStorage(t);
  assert.deepEqual(aidKinds(), { glosses: true, cards: true, characters: true });
  assert.equal(anyAidKind(), true);
  let heard = 0;
  const stop = subscribeAidKinds(() => { heard += 1; });
  showAidKind('cards');
  assert.deepEqual(aidKinds(), { glosses: true, cards: false, characters: true });
  assert.equal(kept.get(KINDS_KEY), 'glosses,characters');
  showAidKind('glosses', false);
  showAidKind('characters', false);
  assert.equal(anyAidKind(), false);
  assert.equal(kept.get(KINDS_KEY), 'none');
  assert.equal(heard, 3);
  // Not a kind, or as it stands already: nothing changes and nobody is told.
  showAidKind('everything');
  showAidKind('glosses', false);
  assert.equal(heard, 3);
  stop();
  showAidKind('characters');
  assert.equal(heard, 3);
  assert.equal(kept.get(KINDS_KEY), 'characters');

  // With none kept, a choice made when it was one of three levels stands.
  assert.deepEqual(keptAidKinds('cards', 'none'), { glosses: false, cards: true, characters: false });
  assert.deepEqual(keptAidKinds(null, 'glosses'), { glosses: true, cards: false, characters: true });
  assert.deepEqual(keptAidKinds(null, 'cards'), { glosses: true, cards: true, characters: true });
  assert.equal(anyAidKind(keptAidKinds(null, 'none')), false);
  assert.equal(anyAidKind(keptAidKinds('none', 'cards')), false);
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
