import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Browser, checker } from '../../scripts/share-e2e/cdp.mjs';
import { PAPER, viewerServer } from './fixtures/projectViewer.mjs';

// A dig being written is kept by a press anywhere else, as its button
// would keep it: started on paint nobody had dug, or its own words being
// reworded. Left with no words it is dropped, as it always was. The mouse
// and the keys are Chrome's own, so the page sees a real press and real
// typing.
//
//   node scripts/dig-away-smoke.mjs [out dir for pictures]
const [outDir] = process.argv.slice(2);
const server = await viewerServer();
const browser = new Browser();
const checks = checker(browser);
const { check } = checks;
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const UNDUG = 'd1b2c3d4-0000-4000-8000-000000000002';
const DUG = 'd1b2c3d4-0000-4000-8000-000000000001';
try {
  await server.listen();
  await browser.start();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  const writes = () => browser.evaluate(`return fetch('/api/dig-writes').then((r) => r.json());`);
  const shot = async (name) => {
    if (!outDir) return;
    await pause(500);
    await mkdir(outDir, { recursive: true });
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(resolve(outDir), `${name}.png`), Buffer.from(data, 'base64'));
  };
  const middle = (selector) => browser.evaluate(`const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null;
    const box = el.getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 };`);
  const click = async (at) => {
    await browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
    await browser.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'left', clickCount: 1 });
    await browser.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button: 'left', clickCount: 1 });
  };
  const press = async (selector, what) => {
    await browser.waitFor(`document.querySelector(${JSON.stringify(selector)})`, { what });
    await click(await middle(selector));
  };
  // Elsewhere: the blank foot of the first page, far from the card.
  const elsewhere = async () => {
    const at = await browser.evaluate(`const box = document.querySelector('.pdf-page[data-page="1"]').getBoundingClientRect();
      return { x: box.left + box.width * 0.5, y: Math.min(window.innerHeight - 30, box.bottom - 30) };`);
    await click(at);
  };
  // The box is woken by its focus, then written in as typing would.
  const field = (within) => `const f = document.querySelector('${within} .md-field'); f.blur(); f.focus();`;
  const type = (within, text) => browser.evaluate(`${field(within)} document.execCommand('insertText', false, ${JSON.stringify(text)}); return true;`);
  // The words in the box taken out. The box is there before it holds its
  // words and before it takes typing: cleared then, it kept them, and what
  // was typed next came after them. So it is cleared once it holds them,
  // and again until it holds nothing.
  const clear = async (within) => {
    await browser.waitFor(`document.querySelector('${within} .md-field')?.textContent.trim()`, { timeout: 4000, what: 'the words in the box' }).catch(() => {});
    for (let tries = 0; tries < 20; tries++) {
      const left = await browser.evaluate(`${field(within)} document.execCommand('selectAll'); document.execCommand('delete'); return f.textContent.trim();`);
      if (!left) return;
      await pause(100);
    }
    throw new Error(`The box in ${within} could not be cleared`);
  };
  const open = async () => {
    await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: outDir ? 2 : 1, mobile: false, width: 1440, height: 900 });
    await browser.navigate(`${origin}/viewer/?pdf=${PAPER}`);
    await browser.waitFor(`document.querySelector('.pdf-page[data-page="1"] canvas') && document.querySelector('[data-ink] .ink-grab')`,
      { timeout: 60_000, what: 'the paper and its paint' });
    await pause(600);
  };
  const box = '.talk-dig-new .md-field';
  const startOn = async (ink) => {
    await press(`[data-ink="${ink}"] .ink-grab`, 'the paint');
    await press('.ink-actions .talk-pin', 'the spade on its bar');
    await browser.waitFor(`document.querySelector(${JSON.stringify(box)})`, { what: 'the box a dig is started in' });
  };

  // Started and left with no words, or with spaces alone: nothing is dug.
  await open();
  await startOn(UNDUG);
  await elsewhere();
  await browser.waitFor(`!document.querySelector(${JSON.stringify(box)})`, { what: 'the empty box to close' });
  await startOn(UNDUG);
  await type('.talk-dig-new', '   ');
  await elsewhere();
  await browser.waitFor(`!document.querySelector(${JSON.stringify(box)})`, { what: 'the blank box to close' });
  await pause(600);
  let kept = await writes();
  check('a dig left empty is not dug', kept.length === 0, JSON.stringify(kept));

  // Started and left with words: dug.
  await startOn(UNDUG);
  await type('.talk-dig-new', 'Compare with the recurrent baseline before we cite this.');
  await shot('1-writing');
  await elsewhere();
  await browser.waitFor(`!document.querySelector(${JSON.stringify(box)})`, { what: 'the box to close on a press elsewhere' });
  await pause(600);
  kept = await writes();
  check('a dig left with words is dug', kept.length === 1 && kept[0].method === 'POST' && kept[0].subject === `annotation:${UNDUG}`
    && kept[0].text === 'Compare with the recurrent baseline before we cite this.', JSON.stringify(kept));
  await shot('2-pressed-elsewhere');
  await press(`[data-ink="${UNDUG}"] .ink-grab`, 'the paint again');
  const back = "[...document.querySelectorAll('.talk-post-body')].some((el) => el.textContent.includes('recurrent baseline'))";
  const cameBack = await browser.waitFor(back, { timeout: 4000, what: 'the dig on the paint' }).catch(() => false);
  check('the paint then shows its dig', Boolean(cameBack));
  await shot('3-paint-pressed-again');

  // Its own words reworded and left: saved.
  await open();
  await press(`[data-ink="${DUG}"] .ink-grab`, 'the dug paint');
  await press('.talk-card .talk-post-actions button[aria-label="Edit"]', 'Edit on the dig');
  await browser.waitFor("document.querySelector('.talk-post-edit .md-field')", { what: 'the box the dig is reworded in' });
  await clear('.talk-post-edit');
  await type('.talk-post-edit', 'Checked against the bench: it holds.');
  await shot('4-rewording');
  await elsewhere();
  await pause(800);
  kept = await writes();
  check('a dig reworded and left is saved', kept.length === 2 && kept[1].method === 'PUT' && kept[1].text === 'Checked against the bench: it holds.', JSON.stringify(kept));
  await press(`[data-ink="${DUG}"] .ink-grab`, 'the dug paint again');
  const reworded = await browser.waitFor("[...document.querySelectorAll('.talk-post-body')].some((el) => el.textContent.includes('it holds'))",
    { timeout: 4000, what: 'the reworded dig' }).catch(() => false);
  check('the paint then shows the new words', Boolean(reworded));
  await shot('5-reworded-paint-pressed-again');

  // Reworded to nothing and left: the words stay as they were.
  await press('.talk-card .talk-post-actions button[aria-label="Edit"]', 'Edit on the dig');
  await browser.waitFor("document.querySelector('.talk-post-edit .md-field')", { what: 'the box the dig is reworded in' });
  await clear('.talk-post-edit');
  await elsewhere();
  await pause(800);
  kept = await writes();
  check('a dig emptied and left keeps its words', kept.length === 2, JSON.stringify(kept));
  await checks.settle();
} finally {
  await browser.stop();
  await server.close();
}
if (checks.failures) process.exit(1);
