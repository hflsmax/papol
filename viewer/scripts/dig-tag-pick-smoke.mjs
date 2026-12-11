import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Browser, checker } from '../../scripts/share-e2e/cdp.mjs';
import { PAPER, viewerServer } from './fixtures/projectViewer.mjs';

// A tag picked with the mouse from the list under a "#" is written into
// the dig, and the dig stays open to go on being written. The mouse and
// the keys are Chrome's own, so the page sees a real press.
//
//   node scripts/dig-tag-pick-smoke.mjs [out dir for pictures]
const [outDir] = process.argv.slice(2);
const server = await viewerServer();
const browser = new Browser();
const checks = checker(browser);
const { check } = checks;
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const UNDUG = 'd1b2c3d4-0000-4000-8000-000000000002';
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
  const press = async (selector, what) => {
    await browser.waitFor(`document.querySelector(${JSON.stringify(selector)})`, { what });
    const at = await middle(selector);
    await browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
    await browser.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'left', clickCount: 1 });
    await browser.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button: 'left', clickCount: 1 });
  };
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: outDir ? 2 : 1, mobile: false, width: 1440, height: 900 });
  await browser.navigate(`${origin}/viewer/?pdf=${PAPER}`);
  await browser.waitFor(`document.querySelector('.pdf-page[data-page="1"] canvas') && document.querySelector('[data-ink] .ink-grab')`,
    { timeout: 60_000, what: 'the paper and its paint' });
  await pause(600);
  const box = '.talk-dig-new .md-field';
  await press(`[data-ink="${UNDUG}"] .ink-grab`, 'the paint');
  await press('.ink-actions .talk-pin', 'the spade on its bar');
  await browser.waitFor(`document.querySelector(${JSON.stringify(box)})`, { what: 'the box a dig is started in' });
  await browser.evaluate(`const f = document.querySelector(${JSON.stringify(box)}); f.blur(); f.focus(); return true;`);
  await browser.send('Input.insertText', { text: 'Compare with the baseline #todo' });
  await browser.waitFor("document.querySelector('.mention-list.is-tags li')", { what: 'the list of tags under the #' });
  await shot('1-tag-list');
  await press('.mention-list.is-tags li', 'a tag on the list');
  await pause(600);
  await shot('2-tag-picked');
  const words = await browser.evaluate(`return document.querySelector(${JSON.stringify(box)})?.textContent ?? null;`);
  check('the dig stays open once a tag is picked', words !== null, String(words));
  check('the tag picked is written into it', /#todo\s$/.test(words ?? ''), JSON.stringify(words));
  check('the list is put away', !(await browser.evaluate("return Boolean(document.querySelector('.mention-list'));")));
  // The same of a paper named with "@": its list is drawn over the page too.
  await browser.send('Input.insertText', { text: 'see @' });
  await browser.waitFor("document.querySelector('.mention-list:not(.is-tags) li')", { what: 'the list of papers under the @' });
  await shot('3-paper-list');
  await press('.mention-list:not(.is-tags) li', 'a paper on the list');
  await pause(600);
  await shot('4-paper-picked');
  const named = await browser.evaluate(`const f = document.querySelector(${JSON.stringify(box)}); return f ? f.textContent : null;`);
  check('the dig stays open once a paper is named', named !== null && named.length > (words ?? '').length + 4, JSON.stringify(named));
  const kept = await writes();
  check('nothing is dug by picking a tag', kept.length === 0, JSON.stringify(kept));
  await checks.settle();
} finally {
  await browser.stop();
  await server.close();
}
if (checks.failures) process.exit(1);
