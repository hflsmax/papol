import assert from 'node:assert/strict';
import test from 'node:test';
import { paperText, runningText } from '../../shared/paperText.js';
import { sendOne, sendProjectAids, sendWantedAids } from './shelfAids.js';

test("a paper's text is its pages' running text, each with its number", async () => {
  const pages = [[{ str: 'The stags lined', hasEOL: true }, { str: 'the walls.' }], [{ str: 'terrify-', hasEOL: true }, { str: 'ing' }]];
  const doc = { numPages: 2, getPage: async (n) => ({ getTextContent: async () => ({ items: pages[n - 1] }) }) };
  assert.deepEqual(await paperText(doc), [{ page: 1, text: 'The stags lined the walls.' }, { page: 2, text: 'terrify-ing' }]);
  assert.equal(runningText(pages[0]).text, 'The stags lined the walls.');
});

test('a waiting paper has its text sent only while the service says it waits', async () => {
  const calls = [];
  const with_ = (asked, answer = { status: 'pending' }) => ({
    ask: async () => asked,
    read: async (paper) => { calls.push(['read', paper.file_path]); return [{ page: 1, text: 'Words.' }]; },
    prepare: async (sha256, pages) => { calls.push(['prepare', sha256, pages.length]); if (answer instanceof Error) throw answer; return answer; },
    forget: async (sha256) => { calls.push(['forget', sha256]); },
  });
  assert.equal(await sendOne('a1', null, with_({ status: 'none', can_prepare: true, auto: true })), true);
  assert.deepEqual(calls.splice(0), [['read', 'a1.pdf'], ['prepare', 'a1', 1]]);
  // Kept already, being written, or asked for by hand only: nothing is read.
  for (const asked of [{ status: 'ready', url: '/x' }, { status: 'pending' }, { status: 'off' }, { status: 'none', can_prepare: true }]) {
    assert.equal(await sendOne('b2', null, with_(asked)), true);
    assert.deepEqual(calls.splice(0), [['forget', 'b2']]);
  }
  // The day's count reached: the rest wait.
  assert.equal(await sendOne('c3', { file_path: 'c3.pdf' }, with_({ status: 'none', can_prepare: true, auto: true }, { status: 'none', can_prepare: false, why: 'Papol has prepared all the reading aids it can this month.' })), false);
  // No text in it: on to the next.
  assert.equal(await sendOne('d4', null, with_({ status: 'none', can_prepare: true, auto: true }, Object.assign(new Error('pages'), { status: 422 }))), true);
});

test('the papers a nook says wait are each tried once, in turn, until no more can be prepared', async () => {
  const sent = [];
  const send = async (sha256, paper) => { sent.push([sha256, paper?.title]); if (sha256 === 'bad') throw new Error('offline'); return sha256 !== 'last'; };
  const nook = { aids: { wanted: ['one', 'bad', 'last', 'after'] }, papers: [{ sha256: 'one', title: 'One' }] };
  await sendWantedAids(nook, send);
  assert.deepEqual(sent, [['one', 'One'], ['bad', undefined], ['last', undefined]]);
  // The nook read again names them still: none is tried a second time.
  await sendWantedAids({ aids: { wanted: ['one', 'after', 'new'] }, papers: [] }, send);
  assert.deepEqual(sent.slice(3), [['new', undefined]]);
  await sendWantedAids({ papers: [] }, send);
  assert.equal(sent.length, 4);
});

test('a paper put in a project that asks has its text sent then, and in no other project', async () => {
  const sent = [];
  const send = async (sha256) => { sent.push(sha256); return true; };
  await sendProjectAids({ uuid: 'p1' }, 'plain', send);
  await sendProjectAids(null, 'failed', send);
  assert.deepEqual(sent, []);
  await sendProjectAids({ uuid: 'p1', aids_wanted: true }, 'asked', send);
  assert.deepEqual(sent, ['asked']);
});

