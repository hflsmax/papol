import test from 'node:test';
import assert from 'node:assert/strict';
import { continueLine, linkSelection, plainWords, prefixLines, shortLink, unmarkLine, wrapSelection } from '../../shared/markdownFormat.js';

test('a mark wraps the selection, and comes off when pressed again', () => {
  const bold = wrapSelection({ text: 'the gain halves', start: 4, end: 8 }, '**');
  assert.deepEqual(bold, { text: 'the **gain** halves', start: 6, end: 10 });
  assert.deepEqual(wrapSelection(bold, '**'), { text: 'the gain halves', start: 4, end: 8 });
  assert.deepEqual(wrapSelection({ text: 'the **gain** halves', start: 4, end: 12 }, '**'), { text: 'the gain halves', start: 4, end: 8 });
});

test('with nothing selected a mark goes around a word to write over', () => {
  assert.deepEqual(wrapSelection({ text: 'so ', start: 3, end: 3 }, '`', 'code'), { text: 'so `code`', start: 4, end: 8 });
});

test('a list mark starts every line the selection touches, and comes off again', () => {
  const text = 'first\nsecond\nthird';
  const list = prefixLines({ text, start: 2, end: 9 }, 'bullet');
  assert.deepEqual(list, { text: '- first\n- second\nthird', start: 0, end: 16 });
  assert.equal(prefixLines(list, 'bullet').text, text);
  assert.equal(prefixLines({ text, start: 0, end: text.length }, 'number').text, '1. first\n2. second\n3. third');
  // One kind of line turns into another rather than stacking.
  assert.equal(prefixLines({ text: '- first', start: 0, end: 7 }, 'quote').text, '> first');
});

test('a link takes the selection as its words, or as its address when it is one', () => {
  assert.deepEqual(linkSelection({ text: 'see the paper', start: 8, end: 13 }), { text: 'see the [paper](https://)', start: 16, end: 24 });
  assert.deepEqual(linkSelection({ text: 'https://papol.io', start: 0, end: 16 }), { text: '[link](https://papol.io)', start: 1, end: 5 });
});

test('a title is the words with their marks off', () => {
  assert.equal(plainWords('Split a **poster session**? See [the call](https://x.test/a_b).\n\n- one\n- *two*\n> `three` ~~four~~'), 'Split a poster session? See the call. one two three four');
  assert.equal(plainWords('snake_case_name and 2 * 3 * 4'), 'snake_case_name and 2 * 3 * 4');
});

test('an address may hold brackets of its own, and ends where they close', () => {
  assert.equal(plainWords('[faces on mars](https://en.wikipedia.org/wiki/Cydonia_(Mars))'), 'faces on mars');
  assert.equal(plainWords('[faces on mars](https://en.wikipedia.org/wiki/Cydonia_(Mars)) and more'), 'faces on mars and more');
  assert.equal(plainWords('(as at https://en.wikipedia.org/wiki/Cydonia_(Mars))'), '(as at en.wikipedia.org/…)');
  assert.equal(plainWords('(see https://example.org/a_b).'), '(see example.org/…).');
});

test('an address in a title is written short, as it is in the words once it has a card', () => {
  assert.equal(plainWords('Worth a look: https://www.youtube.com/watch?v=dQw4w9WgXcQ, and https://arxiv.org/abs/1706.03762.'), 'Worth a look: youtube.com/…, and arxiv.org/….');
  assert.equal(plainWords('https://github.com/some_org/some_repo/blob/main/a_long_file_name.py'), 'github.com/…');
  assert.equal(plainWords('See https://example.org/ and [https://example.org/a_b](https://example.org/a_b)'), 'See example.org and example.org/…');
});

test('a link with a card is written as its site, marked as cut short where it goes on', () => {
  assert.equal(shortLink('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), 'youtube.com/…');
  assert.equal(shortLink('https://x.com/txyyss/status/2128019908831359211'), 'x.com/…');
  assert.equal(shortLink('https://papol.io/projects/join/e1FDVpCujW'), 'papol.io/…');
  assert.equal(shortLink('http://localhost:8787/paper/abc'), 'localhost:8787/…');
  assert.equal(shortLink('https://example.org/?q=1'), 'example.org/…');
  // Nothing was cut from a site's own address.
  assert.equal(shortLink('https://example.org/'), 'example.org');
  assert.equal(shortLink('not a link'), 'not a link');
});

const at = (text) => ({ text: text.replace('|', ''), start: text.indexOf('|'), end: text.indexOf('|') });
const shown = (next) => next && `${next.text.slice(0, next.start)}|${next.text.slice(next.end)}`;

test('Return goes on with the list or the quote it is in', () => {
  assert.equal(shown(continueLine(at('- one|'))), '- one\n- |');
  assert.equal(shown(continueLine(at('  * one|'))), '  * one\n  * |');
  assert.equal(shown(continueLine(at('- one| two'))), '- one\n- | two');
  assert.equal(shown(continueLine(at('> said|'))), '> said\n> |');
  // A number is counted up, and the numbers under it with it.
  assert.equal(shown(continueLine(at('1. one|\n2. two\n3. three\nafter'))), '1. one\n2. |\n3. two\n4. three\nafter');
  assert.equal(shown(continueLine(at('9) nine|'))), '9) nine\n10) |');
});

test('Return on an item with nothing in it leaves the list', () => {
  assert.equal(shown(continueLine(at('- one\n- |'))), '- one\n|');
  assert.equal(shown(continueLine(at('1. one\n2. |'))), '1. one\n|');
  assert.equal(shown(continueLine(at('> said\n> |'))), '> said\n|');
});

test('Return anywhere else is a new line and no more', () => {
  assert.equal(continueLine(at('plain words|')), null);
  assert.equal(continueLine(at('|- one')), null);
  assert.equal(continueLine(at('*bold* words|')), null);
  assert.equal(continueLine(at('---|')), null);
  assert.equal(continueLine(at('```\n- in code|\n```')), null);
  // A selection that runs past the line is typed over as anywhere.
  assert.equal(continueLine({ text: '- one\n- two', start: 3, end: 9 }), null);
});

test('Backspace just after the mark that opens a line takes the mark', () => {
  assert.equal(shown(unmarkLine(at('- |one'))), '|one');
  assert.equal(shown(unmarkLine(at('a\n  2. |two'))), 'a\n  |two');
  assert.equal(shown(unmarkLine(at('> |said'))), '|said');
  assert.equal(unmarkLine(at('- o|ne')), null);
  assert.equal(unmarkLine(at('|plain')), null);
});
