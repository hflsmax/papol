import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Browser } from '../../scripts/share-e2e/cdp.mjs';
import { PAPER, viewerServer } from './fixtures/projectViewer.mjs';

// A picture of the fixture paper after a flick of the trackpad during which
// Cmd came down, as it does for Cmd+Tab: the wheel events are the browser's
// own, an event a frame, the later ones carrying the key. The paper should
// have gone on scrolling at the size it was. Fails if it changed size.
//
//   node scripts/momentum-key-shots.mjs <out dir> [name]
const [outDir, name = 'key-mid-glide'] = process.argv.slice(2);
if (!outDir) {
  console.error('usage: node scripts/momentum-key-shots.mjs <out dir> [name]');
  process.exit(2);
}
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const META = 4;
const server = await viewerServer();
const browser = new Browser();
let failed = false;
try {
  await server.listen();
  await browser.start();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await mkdir(outDir, { recursive: true });
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 2, mobile: false, width: 1440, height: 900 });
  await browser.navigate(`${origin}/viewer/?pdf=${PAPER}`);
  await browser.waitFor("document.querySelector('.pdf-page[data-page=\"1\"] canvas')", { timeout: 60_000, what: 'the paper to be drawn' });
  await pause(1500);
  const state = () => browser.evaluate(`
    const pages = document.querySelector('.pages');
    return { scale: Number(pages.dataset.scale), top: pages.scrollTop };`);
  const before = await state();
  const wheel = (modifiers) => browser.send('Input.dispatchMouseEvent', {
    type: 'mouseWheel', x: 720, y: 450, deltaX: 0, deltaY: 30, modifiers,
  });
  for (let i = 0; i < 8; i += 1) { await wheel(0); await pause(16); }
  for (let i = 0; i < 24; i += 1) { await wheel(META); await pause(16); }
  await pause(1500);
  const after = await state();
  const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(resolve(outDir), `${name}.png`), Buffer.from(data, 'base64'));
  console.log(name, JSON.stringify({ before, after }));
  if (after.scale !== before.scale) { console.error('the paper changed size'); failed = true; }
  if (after.top <= before.top) { console.error('the paper did not scroll'); failed = true; }
} finally {
  await browser.stop?.();
  await server.close();
}
if (failed) process.exit(1);
