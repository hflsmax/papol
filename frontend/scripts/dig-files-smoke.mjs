import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { Browser } from '../../scripts/share-e2e/cdp.mjs';
import { P_SURVEY, projectServer, undug } from './fixtures/projectPages.mjs';

// A dig of one's own, on a paper's jacket: its writer posts in it from the
// start, with nobody else there, and its own words carry pictures and
// files, attached as the dig is written and as it is reworded.
//
//   node scripts/dig-files-smoke.mjs [out dir [before|after]]
//
// With an out dir, pictures of each step are kept there, named by the
// second word. "before" takes only the pictures a build without this has
// something to show for, and checks nothing.
const [out, stage = 'after'] = process.argv.slice(2);
const checked = stage === 'after';
// The dig on the paper itself: the first of those the jacket lists.
const CARD = '#your-dig > .talk-card';
const PDF = fileURLToPath(new URL('./fixtures/attention.pdf', import.meta.url));
// A picture to attach: a small square of bands, as a PNG.
function bandsPng(size = 96) {
  const crc = (bytes) => { let c = ~0; for (const b of bytes) { c ^= b; for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (kind, data) => {
    const body = Buffer.concat([Buffer.from(kind), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head.set([8, 2, 0, 0, 0], 8);
  const rows = Buffer.alloc(size * (1 + size * 3));
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) rows.set([[31, 78, 121], [181, 85, 45], [240, 236, 226]][Math.floor((x + y) / 16) % 3], y * (1 + size * 3) + 1 + x * 3);
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}
const PNG = bandsPng();
const server = await projectServer();
const browser = new Browser();
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const count = (selector) => browser.evaluate(`return document.querySelectorAll(${JSON.stringify(selector)}).length;`);
const click = (selector) => browser.evaluate(`const at = document.querySelector(${JSON.stringify(selector)}); at?.scrollIntoView({ block: 'center' }); at?.click(); return Boolean(at);`);
const type = async (selector, text) => {
  await browser.evaluate(`document.querySelector(${JSON.stringify(selector)}).focus(); return true;`);
  await browser.send('Input.insertText', { text });
  await pause(150);
};
const shot = async (name) => {
  if (!out) return;
  await mkdir(resolve(out), { recursive: true });
  // The dig on the paper itself, in the middle of the window.
  await browser.evaluate(`document.querySelector('${CARD}').scrollIntoView({ block: 'center' }); return true;`);
  await pause(200);
  const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(resolve(out), `${stage}-${name}.png`), Buffer.from(data, 'base64'));
};
const jacket = async (origin, ready, what) => {
  await browser.navigate(`${origin}/paper/${P_SURVEY.slice(0, 32)}?shell=web`);
  await browser.waitFor(`document.querySelector(${JSON.stringify(ready)})`, { timeout: 40_000, what });
  await pause(800);
  // A tip shown on a first visit stands over the dig: it is read and put away.
  await browser.evaluate("[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); return true;");
  await pause(200);
};
try {
  await server.listen();
  await browser.start();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: out ? 2 : 1, mobile: false, width: 1100, height: 640 });
  const scratch = await mkdtemp(join(tmpdir(), 'papol-dig-files-'));
  const picture = join(scratch, 'bench-trace.png');
  await writeFile(picture, PNG);

  // Their dig on the paper, with nobody else in it: Reply is there.
  await jacket(origin, '#your-dig > .talk-card .talk-post.is-mine .talk-post-body', 'their dig on the paper');
  await shot('dig');
  if (checked) {
    assert.equal(await count('#your-dig > .talk-card .talk-post.is-mine .talk-post-reply'), 1, 'their own dig, with no posts yet, has Reply');
    await click('#your-dig > .talk-card .talk-post.is-mine .talk-post-reply');
    await browser.waitFor("document.querySelector('#your-dig > .talk-card .talk-reply-box .md-field')", { what: 'the box that posts' });
    await type('#your-dig > .talk-card .talk-reply-box .md-field', 'Reread it on the train: section 2 holds up.');
    await shot('reply');
    await click('#your-dig > .talk-card .talk-reply-box .talk-send');
    await browser.waitFor("document.querySelectorAll('#your-dig > .talk-card .talk-post').length === 2", { what: 'their post in their own dig' });
  }

  // Reworded, the dig's own words take pictures and files.
  await click('#your-dig > .talk-card .talk-post.is-mine button[aria-label="Edit"]');
  await browser.waitFor("document.querySelector('#your-dig > .talk-card .talk-post-edit')", { what: "the box the dig's words are reworded in" });
  await pause(300);
  await shot('reword');
  if (checked) {
    assert.equal(await count('#your-dig > .talk-card .talk-post-edit button[aria-label="Attach files"]'), 1, 'the box a dig is reworded in attaches files');
    assert.equal(await count('#your-dig > .talk-card .talk-post-edit button[aria-label="Attach pictures or videos"]'), 0, 'one button attaches, pictures too');
    assert.equal(await count('#your-dig > .talk-card .talk-post-edit button[aria-label="Bold"]'), 0, 'the bar that formats is folded away to begin with');
    await click('#your-dig > .talk-card .talk-post-edit button[aria-label="Formatting"]');
    await pause(150);
    assert.equal(await count('#your-dig > .talk-card .talk-post-edit [role=toolbar] button[aria-label="Bold"]'), 1, 'the box a dig is reworded in has the bar that formats, once asked for');
    await click('#your-dig > .talk-card .talk-post-edit button[aria-label="Formatting"]');
    await pause(150);
    await browser.setFiles('#your-dig > .talk-card .talk-post-edit input[type=file]', [PDF, picture]);
    await browser.waitFor("document.querySelectorAll('#your-dig > .talk-card .talk-post-edit .thread-composer-files li.is-stored').length === 2", { what: 'a file and a picture uploaded' });
    await pause(300);
    await shot('reword-attached');
    await click('#your-dig > .talk-card .talk-post-edit button[type=submit]');
    await browser.waitFor("!document.querySelector('#your-dig > .talk-card .talk-post-edit') && document.querySelector('#your-dig > .talk-card .talk-post .thread-attached-files a')", { what: 'the dig with what it carries' });
    assert.equal(await browser.evaluate("return document.querySelector('#your-dig > .talk-card .talk-post .thread-attached-name').textContent;"), 'attention.pdf');
    assert.equal(await count('#your-dig > .talk-card .talk-post:first-child .thread-attached-pictures img'), 1, "the picture is shown under the dig's own words");
    await pause(300);
    await shot('dig-files');

    // Taken away as it was added: reworded again, the file is removed and the picture stays.
    await click('#your-dig > .talk-card .talk-post.is-mine button[aria-label="Edit"]');
    await browser.waitFor("document.querySelectorAll('#your-dig > .talk-card .talk-post-edit .thread-composer-files li').length === 2", { what: 'what the dig carries, in the box' });
    assert.equal(await count('#your-dig > .talk-card .talk-post:first-child .thread-attached'), 0, 'while reworded, what the dig carries is shown once, in the box');
    await click('#your-dig > .talk-card .talk-post-edit button[aria-label="Remove attention.pdf"]');
    await click('#your-dig > .talk-card .talk-post-edit button[type=submit]');
    await browser.waitFor("!document.querySelector('#your-dig > .talk-card .talk-post-edit')", { what: 'the dig saved' });
    await browser.waitFor("!document.querySelector('#your-dig > .talk-card .talk-post .thread-attached-files') && document.querySelector('#your-dig > .talk-card .talk-post:first-child .thread-attached-pictures img')", { what: 'the file gone and the picture kept' });
  }

  // A dig still to be written takes them as it is written.
  undug.yes = true;
  await jacket(origin, '#your-dig > .talk-card .talk-dig-new .md-field', 'the box their dig is written in');
  await type('#your-dig > .talk-card .talk-dig-new .md-field', 'The taxonomy in section 2 is the one to use. #thesis');
  await shot('new');
  if (checked) {
    assert.equal(await count('#your-dig > .talk-card .talk-dig-new button[aria-label="Attach files"]'), 1, 'the box a dig is written in attaches files');
    // The bar that formats is folded behind one button once the box is written in, and its buttons put the marks in.
    assert.equal(await count('#your-dig > .talk-card .talk-dig-new button[aria-label="Bold"]'), 0, 'the bar that formats is folded away to begin with');
    await click('#your-dig > .talk-card .talk-dig-new button[aria-label="Formatting"]');
    await pause(150);
    await click('#your-dig > .talk-card .talk-dig-new button[aria-label="Bold"]');
    await pause(150);
    assert.match(await browser.evaluate("return document.querySelector('#your-dig > .talk-card .talk-dig-new .cm-content').textContent;"), /\*\*bold\*\*$/, 'Bold writes its marks into the dig');
    await browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 2 });
    await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'z', code: 'KeyZ', windowsVirtualKeyCode: 90, modifiers: 2 });
    await pause(150);
    await browser.setFiles('#your-dig > .talk-card .talk-dig-new input[type=file]', [PDF]);
    await browser.waitFor("document.querySelector('#your-dig > .talk-card .talk-dig-new .thread-composer-attached li.is-stored')", { what: 'a file uploaded' });
    await pause(300);
    await shot('new-attached');
    await click('#your-dig > .talk-card .talk-dig-new button[type=submit]');
    await browser.waitFor("document.querySelector('#your-dig > .talk-card .talk-post.is-mine .thread-attached-files a')", { what: 'the new dig with its file' });
    assert.equal(await count('#your-dig > .talk-card .talk-post.is-mine .talk-post-reply'), 1, 'a dig just written has Reply');
    await pause(300);
    await shot('new-dug');
  }
} finally {
  undug.yes = false;
  await browser.stop();
  await server.close();
}
console.log(checked
  ? "a dig of one's own: its writer posts in it from the start, and its own words carry pictures and files, attached as it is written and reworded"
  : 'a dig of one\'s own: pictures taken');
