import assert from 'node:assert/strict';
import test from 'node:test';
import { insertMention, mentionPattern, mentionQuery, mentionedIn } from '../../shared/mentions.js';
import { styledMarkdown } from '../../shared/markdownStyled.js';

const ana = { uuid: 'a', display_name: 'Ana Reyes' };
const ben = { uuid: 'b', display_name: 'Ben Hall' };
const anabel = { uuid: 'c', display_name: 'Anabel' };
const people = [ana, ben, anabel];

test('an @ that starts a word asks for the friends who answer to what follows', () => {
  assert.deepEqual(mentionQuery('Hi @', 4, people), { at: 3, query: '', people });
  assert.deepEqual(mentionQuery('Hi @an', 6, people).people, [ana, anabel]);
  // By any word of the name, the names that begin with it first.
  assert.deepEqual(mentionQuery('@re', 3, people).people, [ana]);
  assert.deepEqual(mentionQuery('@ana r', 6, people).people, [ana]);
  // Only up to the caret.
  assert.deepEqual(mentionQuery('@be and more', 3, people).people, [ben]);
});

test('nothing is asked for in an address, by a name nobody has, or by one already written', () => {
  assert.equal(mentionQuery('ana@an', 6, people), null);
  assert.equal(mentionQuery('@zed', 4, people), null);
  assert.equal(mentionQuery('@Ben Hall', 9, people), null);
  assert.equal(mentionQuery('@Ben Hall said', 14, people), null);
  assert.equal(mentionQuery('@an\nmore', 8, people), null);
  assert.equal(mentionQuery('no sign', 7, people), null);
});

test('picking writes the name where it was asked for, a space after, the caret past it', () => {
  assert.deepEqual(insertMention({ text: 'Hi @an there', end: 6 }, 3, ana), { text: 'Hi @Ana Reyes there', start: 14, end: 14 });
  assert.deepEqual(insertMention({ text: '@', end: 1 }, 0, ben), { text: '@Ben Hall ', start: 10, end: 10 });
});

test('those the words still name are the ones sent', () => {
  const picked = [{ uuid: 'a', name: 'Ana Reyes' }, { uuid: 'b', name: 'Ben Hall' }, { uuid: 'a', name: 'Ana Reyes' }];
  assert.deepEqual(mentionedIn('@Ana Reyes, look', picked), [picked[0]]);
  assert.deepEqual(mentionedIn('Ana Reyes, look', picked), []);
});

test('a name is found whole, the longest first, and drawn as a mention as it is typed', () => {
  assert.equal(mentionPattern([]), null);
  assert.equal('@Ana Reyes'.match(new RegExp(mentionPattern(['Ana', 'Ana Reyes', 'A. (B)'])))[0], '@Ana Reyes');
  assert.equal(styledMarkdown('Hi **@Ana Reyes** & @Ben', ['Ana Reyes']),
    'Hi <span class="mdf-mark">**</span><span class="mdf-b"><span class="mdf-mention">@Ana Reyes</span></span><span class="mdf-mark">**</span> &amp; @Ben');
  assert.equal(styledMarkdown('@Ana Reyes'), '@Ana Reyes');
});
