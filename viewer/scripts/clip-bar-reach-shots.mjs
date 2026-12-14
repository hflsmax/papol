import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Browser } from '../../scripts/share-e2e/cdp.mjs';
import { PAPER, viewerServer } from './fixtures/projectViewer.mjs';

// Pictures of a clip with the pointer brought to where its bar stands, over
// its top edge at its right, without crossing the clip on the way: the bar
// is there to be met. Headless Chrome draws no pointer, so an arrow is
// drawn where it is.
//
//   node scripts/clip-bar-reach-shots.mjs <out dir> [locked | floating ...]
//
// Each picture's line says whether the bar showed, and the run fails when
// one did not.
const settled = "document.fonts.ready.then(() => new Promise((done) => setTimeout(done, 700)))";
const size = { width: 1440, height: 900 };
const ready = `document.querySelector('.pdf-page[data-page="1"] canvas') && document.querySelector('.paper-clip canvas')`;
const middle = (selector) => `const el = document.querySelector('${selector}'); if (!el) return null;
  const box = el.getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 };`;
const NAMES = ['locked', 'floating'];

const [outDir, ...asked] = process.argv.slice(2);
if (!outDir) {
  console.error(`usage: node scripts/clip-bar-reach-shots.mjs <out dir> [${NAMES.join(' | ')} ...]`);
  process.exit(2);
}
const names = asked.length ? asked : NAMES;

const server = await viewerServer();
const browser = new Browser();
const mouse = (type, at, more = {}) => browser.send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, pointerType: 'mouse', ...more });
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
let missed = 0;
try {
  await server.listen();
  await browser.start();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await mkdir(outDir, { recursive: true });
  for (const name of names) {
    await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 2, mobile: false, ...size });
    await browser.navigate(`${origin}/viewer/?pdf=${PAPER}`);
    await browser.waitFor(ready, { timeout: 60_000, what: `${name} to be ready` });
    await browser.evaluate(`document.querySelector('.paper-clip').scrollIntoView({ block: 'center' }); return ${settled};`);
    const floats = await browser.evaluate(`return Boolean(document.querySelector('.paper-clip[data-float]'));`);
    if ((name === 'floating') !== floats) {
      // Rest on the clip for its bar, and change its hold.
      await mouse('mouseMoved', await browser.evaluate(middle('.paper-clip')));
      await pause(300);
      const hold = await browser.evaluate(middle(`.clip-bar [aria-label="${floats ? 'Lock clip to paper' : 'Let clip float with the viewport'}"]`));
      if (!hold) throw new Error('the clip does not offer to change its hold');
      await mouse('mouseMoved', hold);
      await mouse('mousePressed', hold, { button: 'left', clickCount: 1 });
      await mouse('mouseReleased', hold, { button: 'left', clickCount: 1 });
      await pause(1500);
    }
    // Away from the clip, then down from above it to where its bar stands.
    await mouse('mouseMoved', { x: 20, y: 300 });
    await pause(300);
    const spot = await browser.evaluate(`const b = document.querySelector('.paper-clip').getBoundingClientRect();
      return { x: b.right - 40, y: b.top - 22 };`);
    for (let step = 0; step <= 6; step += 1) {
      await mouse('mouseMoved', { x: spot.x, y: spot.y - 120 + step * 20 });
      await pause(20);
    }
    await pause(400);
    await browser.evaluate(`return ${settled};`);
    const shown = await browser.evaluate(`return Boolean(document.querySelector('.clip-bar'));`);
    if (!shown) missed += 1;
    console.log(name, shown ? 'the bar shows' : 'NO BAR', JSON.stringify(spot));
    await browser.evaluate(`const arrow = document.createElement('div');
      arrow.innerHTML = '<svg width="20" height="26" viewBox="0 0 20 26"><path d="M2 1.5v19l4.6-4.3 3 7.2 3.1-1.3-3-7.1h6.4z" fill="#111" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>';
      arrow.style.cssText = 'position:fixed;z-index:99999;pointer-events:none;left:${spot.x - 2}px;top:${spot.y - 1.5}px';
      document.body.append(arrow); return ${settled};`);
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
    const file = join(resolve(outDir), `${name}.png`);
    await writeFile(file, Buffer.from(data, 'base64'));
    console.log(file);
  }
} finally {
  await browser.stop();
  await server.close();
}
if (missed) process.exit(1);
