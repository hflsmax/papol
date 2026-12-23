import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Browser } from '../../scripts/share-e2e/cdp.mjs';
import { PAPER, PROJECT, viewerServer } from './fixtures/projectViewer.mjs';

// Pictures of the box a dig is written in beside its paint in the viewer:
// reading with no project on, and with one, where it opens in the margin.
//
//   node scripts/dig-tools-shots.mjs <out dir> [before|after]
const [out, stage = 'after'] = process.argv.slice(2);
const server = await viewerServer();
const browser = new Browser();
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const UNDUG = 'd1b2c3d4-0000-4000-8000-000000000002';
const box = '.talk-dig-new .md-field';
try {
  await server.listen();
  await browser.start();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  const shot = async (name) => {
    await pause(500);
    await mkdir(resolve(out), { recursive: true });
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(resolve(out), `${stage}-${name}.png`), Buffer.from(data, 'base64'));
  };
  const press = async (selector, what) => {
    await browser.waitFor(`document.querySelector(${JSON.stringify(selector)})`, { what });
    const at = await browser.evaluate(`const b = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 };`);
    await browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
    await browser.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'left', clickCount: 1 });
    await browser.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button: 'left', clickCount: 1 });
  };
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 2, mobile: false, width: 1440, height: 900 });
  for (const [name, query] of [['viewer-yours', ''], ['viewer-project', `&project=${PROJECT}`]]) {
    await browser.navigate(`${origin}/viewer/?pdf=${PAPER}${query}`);
    await browser.waitFor(`document.querySelector('.pdf-page[data-page="1"] canvas') && document.querySelector('[data-ink] .ink-grab')`,
      { timeout: 60_000, what: 'the paper and its paint' });
    await pause(600);
    await press(`[data-ink="${UNDUG}"] .ink-grab`, 'the paint');
    await press('.ink-actions .talk-pin', 'the spade on its bar');
    await browser.waitFor(`document.querySelector(${JSON.stringify(box)})`, { what: 'the box a dig is started in' });
    await browser.evaluate(`const f = document.querySelector(${JSON.stringify(box)}); f.blur(); f.focus(); return true;`);
    await browser.send('Input.insertText', { text: 'Compare with the **baseline** in section 4' });
    await shot(name);
    if (await browser.evaluate("return Boolean(document.querySelector('.talk-dig-new button[aria-label=\"Formatting\"]'));")) {
      await press('.talk-dig-new button[aria-label="Formatting"]', 'the button the bar is folded behind');
      await shot(`${name}-expanded`);
    }
  }
} finally {
  await browser.stop();
  await server.close();
}
