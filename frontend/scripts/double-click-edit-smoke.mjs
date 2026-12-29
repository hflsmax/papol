import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Browser } from '../../scripts/share-e2e/cdp.mjs';
import { P_ERROR, P_SURVEY, projectServer } from './fixtures/projectPages.mjs';

// A double-click on the reader's own words opens them to be reworded,
// where the pencil or the word "edit" would: a reply of theirs in a
// thread, what they dug in a paper, why the paper matters to them. On
// another's words it picks out a word, as it does anywhere. A double-click
// on a link in their own words is the link's.
//
//   node scripts/double-click-edit-smoke.mjs [out dir [before|after]]
//
// With an out dir, pictures of each place after the double-click are kept
// there, named by the second word.
const [out, stage = 'after'] = process.argv.slice(2);
const THREAD = 'e2b2c3d4-0000-4000-8000-000000000078';
const server = await projectServer();
const browser = new Browser();
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const doubleClick = async (x, y) => {
  await browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  for (const clickCount of [1, 2]) {
    for (const type of ['mousePressed', 'mouseReleased']) {
      await browser.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount });
    }
  }
  await pause(300);
};
// The middle of the first word of what `selector` finds, brought into
// sight; or of the first thing `within` it finds there. Read once the
// page has come to rest: a link's card arrives after the words that
// carry it and moves whatever is under it, and a word read before then
// is no longer where the double-click lands.
const wordOf = (selector, within = null) => browser.evaluate(`return (async () => {
  const words = document.querySelector(${JSON.stringify(selector)});
  if (!words) return null;
  words.scrollIntoView({ block: 'center' });
  const place = () => { const b = words.getBoundingClientRect(); return [b.left, b.top, b.width, b.height, document.documentElement.scrollHeight].join(); };
  for (let last = '', held = 0, tries = 0; held < 6 && tries < 100; tries++) {
    await new Promise((done) => setTimeout(done, 50));
    const now = place();
    if (now !== last) words.scrollIntoView({ block: 'center' });
    held = now === last ? held + 1 : 0;
    last = now;
  }
  const inner = ${within ? `words.querySelector(${JSON.stringify(within)})` : 'null'};
  if (${JSON.stringify(within)} && !inner) return null;
  let r;
  if (inner) r = inner.getBoundingClientRect();
  else {
    const walk = document.createTreeWalker(words, NodeFilter.SHOW_TEXT);
    let node = walk.nextNode();
    while (node && (!node.data.trim() || node.parentElement.closest('a, button'))) node = walk.nextNode();
    const range = document.createRange();
    const start = node.data.search(/\\S/);
    range.setStart(node, start); range.setEnd(node, start + node.data.slice(start).search(/\\s|$/));
    r = range.getBoundingClientRect();
  }
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
})();`);
const count = (selector) => browser.evaluate(`return document.querySelectorAll(${JSON.stringify(selector)}).length;`);
const shot = async (name) => {
  if (!out) return;
  await mkdir(resolve(out), { recursive: true });
  const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(resolve(out), `${stage}-${name}.png`), Buffer.from(data, 'base64'));
};
const expectEdit = stage === 'after';
try {
  await server.listen();
  await browser.start();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: out ? 2 : 1, mobile: false, width: 1280, height: 860 });

  // A post on X is drawn by X, in a frame that takes its card's place
  // when X has answered, whenever that is: X is kept out, so the page
  // comes to rest with the card.
  await browser.send('Network.enable');
  await browser.send('Network.setBlockedURLs', { urls: ['*://platform.twitter.com/*'] });

  // A thread: another's reply, then the reader's own, with the cards of the links in it.
  await browser.navigate(`${origin}/thread/${THREAD}?shell=web`);
  await browser.waitFor("document.querySelectorAll('.thread-jacket .talk-post').length === 4 && document.querySelector('.thread-jacket .talk-post.is-mine .talk-post-body')", { timeout: 40_000, what: 'the thread' });
  await browser.waitFor("document.querySelector('.thread-jacket .talk-post.is-mine .link-card')", { timeout: 20_000, what: "the cards of the thread's links" });
  await pause(800);
  const theirs = await wordOf('.thread-jacket-replies .talk-post:not(.is-mine) .talk-post-body');
  await doubleClick(theirs.x, theirs.y);
  assert.equal(await count('.thread-jacket .talk-post-edit'), 0, "a double-click on another's reply opens nothing");
  assert.notEqual(await browser.evaluate('return String(getSelection()).trim();'), '', "a double-click on another's reply picks out a word");
  await browser.evaluate('getSelection().removeAllRanges(); return true;');

  if (expectEdit) {
    const link = await wordOf('.thread-jacket-replies .talk-post.is-mine .talk-post-body', 'a');
    if (link) {
      // The link is kept from opening; only where the double-click lands matters.
      await browser.evaluate("document.querySelector('.thread-jacket-replies .talk-post.is-mine .talk-post-body a').addEventListener('click', (e) => e.preventDefault()); return true;");
      await doubleClick(link.x, link.y);
      assert.equal(await count('.thread-jacket .talk-post-edit'), 0, 'a double-click on a link in their own reply leaves it as it is');
    }
  }
  const mine = await wordOf('.thread-jacket-replies .talk-post.is-mine .talk-post-body');
  await doubleClick(mine.x, mine.y);
  await shot('thread-reply');
  if (expectEdit) {
    assert.equal(await count('.thread-jacket .talk-post.is-mine .talk-post-edit'), 1, 'a double-click on their own reply opens it to be reworded');
    assert.equal(await browser.evaluate("return Boolean(document.activeElement.closest('.md-field')) && Boolean(document.activeElement.closest('.talk-post.is-mine'));"), true, 'with the caret in its box');
    assert.equal(await browser.evaluate("return document.activeElement.innerText.trim().length > 0;"), true, 'and its words in the box');
    // Escape leaves the words as they were.
    await browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await browser.waitFor("!document.querySelector('.thread-jacket .talk-post-edit')", { what: 'Escape to leave the rewording' });
  }

  // A paper of theirs: why it matters.
  await browser.navigate(`${origin}/paper/${P_ERROR.slice(0, 32)}?shell=web`);
  await browser.waitFor("document.querySelector('.paper-jacket .inline-thought-text')", { timeout: 40_000, what: "the paper's jacket" });
  await pause(1200);
  const thought = await wordOf('.paper-jacket .inline-thought-text');
  await doubleClick(thought.x, thought.y);
  await shot('paper-why-it-matters');
  if (expectEdit) {
    assert.equal(await count('.paper-jacket .inline-thought .inline-edit-box'), 1, 'a double-click on why the paper matters opens it to be reworded');
    assert.equal(await browser.evaluate("return document.activeElement.matches('.inline-thought .inline-edit-box') && document.activeElement.value.length > 0;"), true, 'with the caret in its box and its words there');
    await browser.evaluate("[...document.querySelectorAll('.inline-thought .inline-edit-actions button')].find((b) => b.textContent.trim() === 'Cancel').click(); return true;");
  }
  // Its summary, once it has one.
  await browser.evaluate("[...document.querySelectorAll('.summary-block button')].find((b) => b.textContent.trim() === 'Add a summary').click(); return true;");
  await browser.waitFor("document.activeElement.closest('.summary-block .inline-edit')", { what: "the summary's box" });
  await browser.send('Input.insertText', { text: 'Models the residual error of a lagging loop and fits the delay per night.' });
  await browser.evaluate("document.querySelector('.summary-block .inline-edit-actions .primary').click(); return true;");
  await browser.waitFor("document.querySelector('.paper-jacket .summary-text')", { what: 'the summary saved' });
  const summary = await wordOf('.paper-jacket .summary-text');
  await doubleClick(summary.x, summary.y);
  await shot('paper-summary');
  if (expectEdit) assert.equal(await count('.paper-jacket .summary-block .inline-edit'), 1, "a double-click on the paper's summary opens it to be reworded");

  // What they dug in a paper.
  await browser.navigate(`${origin}/paper/${P_SURVEY.slice(0, 32)}?shell=web`);
  await browser.waitFor("document.querySelector('#your-dig .talk-post.is-mine .talk-post-body')", { timeout: 40_000, what: 'their dig on the paper' });
  await pause(1200);
  const dug = await wordOf('#your-dig .talk-post.is-mine .talk-post-body');
  await doubleClick(dug.x, dug.y);
  await shot('paper-dig');
  if (expectEdit) assert.equal(await count('#your-dig .talk-post.is-mine .talk-post-edit'), 1, 'a double-click on their own dig opens it to be reworded');
} finally {
  await browser.stop();
  await server.close();
}
console.log("double-click to edit: their own reply, dig, summary and why a paper matters open to be reworded; another's words and a link are left as they are");
