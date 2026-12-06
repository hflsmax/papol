import assert from 'node:assert/strict';
import test from 'node:test';
import { digMatches, insertTag, tagCounts, tagKey, tagPieces, tagQuery, tagsIn } from '../../shared/digTags.js';
import { styledMarkdown } from '../../shared/markdownStyled.js';

const mine = [{ key: 'loop-delay', name: 'loop-delay', count: 3 }, { key: 'todo', name: 'todo', count: 2 }, { key: 'to-cite', name: 'to-cite', count: 1 }];

test('a # that starts a word, anywhere in a dig, is a tag', () => {
  assert.deepEqual(tagsIn('#todo Their #loop-delay is half ours (#Thesis), see #to_cite.'), [
    { key: 'todo', name: 'todo' }, { key: 'loop-delay', name: 'loop-delay' }, { key: 'thesis', name: 'Thesis' }, { key: 'to-cite', name: 'to_cite' },
  ]);
  // Each once, whatever its case.
  assert.deepEqual(tagsIn('#todo and #TODO'), [{ key: 'todo', name: 'todo' }]);
});

test('a number, a heading, an address, code and a # inside a word are not tags', () => {
  assert.deepEqual(tagsIn('# Heading\nissue #3, C#sharp, a#b, https://x.org/#frag [see #this](https://x.org) `#code`\n```\n#fenced\n```'), []);
});

test('a dig tag is one tag whatever its case and however its words are joined', () => {
  assert.equal(tagKey('#To_Cite'), 'to-cite');
  assert.equal(tagKey('#to-cite'), 'to-cite');
});

test('tags are counted by the digs that carry them, the most used first', () => {
  const digs = [{ text: '#b #a' }, { text: '#a again #a' }, { text: 'none' }];
  assert.deepEqual(tagCounts(digs).map((t) => [t.key, t.count]), [['a', 2], ['b', 1]]);
});

test('typing # offers my tags, then those that answer what follows, and a new one', () => {
  assert.deepEqual(tagQuery('See #', 5, mine), { at: 4, query: '', tags: mine });
  assert.deepEqual(tagQuery('See #to', 7, mine).tags.map((t) => t.key), ['todo', 'to-cite', 'to']);
  assert.equal(tagQuery('See #to', 7, mine).tags.at(-1).fresh, true);
  // By any part of the name, after those that begin with it.
  assert.deepEqual(tagQuery('#delay', 6, mine).tags.map((t) => t.key), ['loop-delay', 'delay']);
  // A tag nobody has yet is offered as new.
  assert.deepEqual(tagQuery('#zebra', 6, mine).tags, [{ key: 'zebra', name: 'zebra', fresh: true }]);
});

test('nothing is offered inside a word, for a number, or for a tag already written out', () => {
  assert.equal(tagQuery('a#to', 4, mine), null);
  assert.equal(tagQuery('#3', 2, mine), null);
  assert.equal(tagQuery('#loop-delay', 11, mine), null);
  assert.equal(tagQuery('#todo more', 3, mine), null);
  assert.equal(tagQuery('no tag here', 5, mine), null);
});

test('a tag picked is written where it was asked for, its spaces joined', () => {
  assert.deepEqual(insertTag({ text: 'See #to now', end: 7 }, 4, mine[2]), { text: 'See #to-cite now', start: 13, end: 13 });
});

test('a tag is drawn as one in the box only where the box says so', () => {
  assert.match(styledMarkdown('Their #loop-delay', [], { tags: true }), /<span class="mdf-tag">#loop-delay<\/span>/);
  assert.doesNotMatch(styledMarkdown('Their #loop-delay'), /mdf-tag/);
  assert.doesNotMatch(styledMarkdown('issue #3 and a#b', [], { tags: true }), /mdf-tag/);
});

test('a row lists a dig as one line, its tags apart', () => {
  assert.deepEqual(tagPieces('**Their** #loop-delay is\n\nhalf [ours](https://x.org). #todo'), [
    { text: 'Their ' }, { text: '#loop-delay', key: 'loop-delay' }, { text: ' is half ours. ' }, { text: '#todo', key: 'todo' },
  ]);
});

test('the filter looks in a dig\'s words and in what it is on', () => {
  const dig = { text: 'Half ours', subject: { label: 'An anchor on page 3', paper_title: 'Error dynamics' }, project: { name: 'Adaptive optics' } };
  assert.equal(digMatches(dig, ' error '), true);
  assert.equal(digMatches(dig, 'optics'), true);
  assert.equal(digMatches(dig, 'zebra'), false);
  assert.equal(digMatches(dig, ''), true);
});
