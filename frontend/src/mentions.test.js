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

// ------------------------------------------------------------------ papers

import {
  insertPaperMention, isPaperMention, mentionDeletion, mentionInsertAt, mentionStep, mentionTitle, paperByline, paperMentionsIn, paperQuery,
} from '../../shared/mentions.js';
import { plainWords } from '../../shared/markdownFormat.js';

const sha = (n) => n.toString(16).padStart(2, '0').repeat(32);
const attention = { sha256: sha(1), title: 'Attention Is All You Need', authors: '["A. Vaswani", "N. Shazeer", "N. Parmar"]', year: 2017 };
const adam = { sha256: sha(2), title: 'Adam: A Method for Stochastic Optimization', authors: ['D. Kingma', 'J. Ba'], year: 2015 };
const need = { sha256: sha(3), title: 'What Readers Need from Attention', authors: null, year: null };
const papers = [attention, adam, need];

test('an @ that starts a word asks for the papers that answer to every word typed', () => {
  // Nothing typed: the first few as they came.
  assert.deepEqual(paperQuery('See @', 5, papers), { at: 4, query: '', papers });
  assert.deepEqual(paperQuery('See @', 5, papers, [], 2).papers, [attention, adam]);
  // A title that begins as typed is first; any word of it answers.
  assert.deepEqual(paperQuery('@att', 4, papers).papers, [attention, need]);
  assert.deepEqual(paperQuery('@need att', 9, papers).papers, [attention, need]);
  assert.deepEqual(paperQuery('@attention is', 13, papers).papers, [attention]);
  // By who wrote it, and when.
  assert.deepEqual(paperQuery('@kingma', 7, papers).papers, [adam]);
  assert.deepEqual(paperQuery('@vaswani 2017', 13, papers).papers, [attention]);
});

test('no paper is asked for in an address, after a name or a paper already written, or by a sign on its own', () => {
  assert.equal(paperQuery('a@att', 5, papers), null);
  assert.equal(paperQuery('@zzz', 4, papers), null);
  assert.equal(paperQuery('at @ att', 8, papers), null);
  assert.equal(paperQuery('@Adam Hall a', 12, papers, [{ uuid: 'x', display_name: 'Adam Hall' }]), null);
  const said = insertPaperMention({ text: '@att', end: 4 }, 0, attention).text;
  assert.equal(paperQuery(`${said}att`, said.length + 3, papers), null);
});

test('picking writes the paper as a link to it, its title after the sign', () => {
  const address = `/paper/${sha(1).slice(0, 32)}`;
  assert.deepEqual(insertPaperMention({ text: 'See @att now', end: 8 }, 4, attention),
    { text: `See [@Attention Is All You Need](${address}) now`, start: 35 + address.length, end: 35 + address.length });
  assert.equal(isPaperMention('@Attention', address), true);
  assert.equal(isPaperMention('Attention', address), false);
  assert.equal(isPaperMention('@Attention', 'https://example.org/paper/1'), false);
  // The words alone, as a one-line title has them.
  assert.equal(plainWords(`See [@Attention Is All You Need](${address}) now`), 'See @Attention Is All You Need now');
});

test('a title is carried on one line, without what would end the link, its math read out, and cut at a word', () => {
  assert.equal(mentionTitle('A* search [extended]\n and `more`'), 'A search extended and more');
  assert.equal(mentionTitle('$$\\mathsf {CoreFun}$$: A Typed Core'), 'CoreFun: A Typed Core');
  const long = mentionTitle('A survey of predictive control for telescopes and other large instruments of the next decade');
  assert.equal(long, 'A survey of predictive control for telescopes and other…');
  assert.equal(paperByline(attention), 'A. Vaswani et al. · 2017');
  assert.equal(paperByline(adam), 'D. Kingma, J. Ba · 2015');
  assert.equal(paperByline(need), '');
});

test('a paper named is drawn as its title, the rest of its link out of sight', () => {
  const address = `/paper/${sha(1).slice(0, 32)}`;
  assert.equal(styledMarkdown(`[@Attention](${address})`),
    `<span class="mdf-hid">[</span><span class="mdf-mention is-paper">@Attention</span><span class="mdf-hid">](${address})</span>`);
  // Any other link keeps its marks in sight.
  assert.match(styledMarkdown('[@Attention](https://example.org)'), /mdf-link/);
});

test('the writing box treats a paper named as one thing', () => {
  const text = `ab[@T](/paper/${sha(1).slice(0, 32)})cd`;
  const [m] = paperMentionsIn(text);
  assert.deepEqual(m, { start: 2, title: 3, titleEnd: 5, end: text.length - 2 });
  // Typed at its edges, the words go outside it.
  assert.equal(mentionInsertAt(text, 3), 2);
  assert.equal(mentionInsertAt(text, 5), m.end);
  assert.equal(mentionInsertAt(text, 20), m.end);
  assert.equal(mentionInsertAt(text, 4), 4);
  assert.equal(mentionInsertAt(text, 1), 1);
  // Backspace after it, or on its sign, takes it whole; before it, the letter before.
  assert.deepEqual(mentionDeletion(text, m.end, true), [2, m.end]);
  assert.deepEqual(mentionDeletion(text, 5, true), [2, m.end]);
  assert.deepEqual(mentionDeletion(text, 4, true), [2, m.end]);
  assert.deepEqual(mentionDeletion(text, 3, true), [1, 2]);
  assert.equal(mentionDeletion(text, 2, true), null);
  // Delete before it takes it whole; at its end, the letter after.
  assert.deepEqual(mentionDeletion(text, 2, false), [2, m.end]);
  assert.deepEqual(mentionDeletion(text, 5, false), [m.end, m.end + 1]);
  assert.equal(mentionDeletion(text, m.end, false), null);
  // An arrow is one step from being past what is out of sight.
  assert.equal(mentionStep(text, 2, true), 3);
  assert.equal(mentionStep(text, 5, true), m.end - 1);
  assert.equal(mentionStep(text, m.end, false), 6);
  assert.equal(mentionStep(text, 3, false), 2);
  assert.equal(mentionStep(text, 4, true), null);
});
