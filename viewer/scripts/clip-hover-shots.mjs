import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Browser } from '../../scripts/share-e2e/cdp.mjs';
import { PAPER, viewerServer } from './fixtures/projectViewer.mjs';

// Pictures of a clip under a resting mouse, on the fixture paper: the
// pointer on the clip, which brings its bar and its resize handle, and the
// pointer crossed to each. The mouse is Chrome's own, so the page sees a real hover.
//
//   node scripts/clip-hover-shots.mjs <out dir> [name ...]
const settled = "document.fonts.ready.then(() => new Promise((done) => setTimeout(done, 700)))";
const size = { width: 1440, height: 900 };
const ready = `document.querySelector('.pdf-page[data-page="1"] canvas') && document.querySelector('.paper-clip canvas')`;
const middle = (selector) => `const el = document.querySelector('${selector}'); if (!el) return null;
  const box = el.getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 };`;
const SHOTS = {
  // The pointer resting on the clip.
  rest: ['.paper-clip'],
  // …and crossed over the gap to the bar it brought.
  'on-bar': ['.paper-clip', '.clip-bar .item-action, .clip-bar button'],
  // …or to the handle at its corner.
  'on-handle': ['.paper-clip', '.clip-resize'],
};

const [outDir, ...asked] = process.argv.slice(2);
if (!outDir) {
  console.error(`usage: node scripts/clip-hover-shots.mjs <out dir> [${Object.keys(SHOTS).join(' | ')} ...]`);
  process.exit(2);
}
const names = asked.length ? asked : Object.keys(SHOTS);

const server = await viewerServer();
const browser = new Browser();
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
    for (const selector of SHOTS[name]) {
      const at = await browser.evaluate(middle(selector));
      // No bar to cross to: the picture shows the pointer where it was.
      if (!at) break;
      await browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y, pointerType: 'mouse' });
      await new Promise((done) => setTimeout(done, 300));
    }
    await browser.evaluate(`return ${settled};`);
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
    const file = join(resolve(outDir), `${name}.png`);
    await writeFile(file, Buffer.from(data, 'base64'));
    console.log(file);
  }
} finally {
  await browser.stop();
  await server.close();
}
