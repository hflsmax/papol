import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Browser } from '../../scripts/share-e2e/cdp.mjs';
import { PAPER, viewerServer } from './fixtures/projectViewer.mjs';

// Pictures of the fixture paper after Cmd+Down and after Cmd+Up: its foot,
// then its front again. Fails if either press left the paper where it was,
// or if [ does not come back from the jump.
//
//   node scripts/paper-edge-shots.mjs <out dir> [prefix]
const [outDir, prefix = 'after'] = process.argv.slice(2);
if (!outDir) {
  console.error('usage: node scripts/paper-edge-shots.mjs <out dir> [prefix]');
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
  const place = () => browser.evaluate(`
    const pages = document.querySelector('.pages');
    return { top: pages.scrollTop, foot: pages.scrollHeight - pages.clientHeight };`);
  const press = async (key, code, modifiers = 0) => {
    const windowsVirtualKeyCode = { ArrowUp: 38, ArrowDown: 40, '[': 219 }[key];
    await browser.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode, modifiers });
    await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode, modifiers });
    await pause(1500);
  };
  const shot = async (name) => {
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(resolve(outDir), `${prefix}-${name}.png`), Buffer.from(data, 'base64'));
  };
  await press('ArrowDown', 'ArrowDown', META);
  const down = await place();
  await shot('cmd-down');
  await press('ArrowUp', 'ArrowUp', META);
  const up = await place();
  await shot('cmd-up');
  await press('[', 'BracketLeft');
  const back = await place();
  console.log(prefix, JSON.stringify({ down, up, back }));
  if (Math.abs(down.top - down.foot) > 1) { console.error('Cmd+Down did not reach the end'); failed = true; }
  if (up.top !== 0) { console.error('Cmd+Up did not reach the beginning'); failed = true; }
  if (Math.abs(back.top - back.foot) > 1) { console.error('[ did not come back from the jump'); failed = true; }
} finally {
  await browser.stop?.();
  await server.close();
}
if (failed) process.exit(1);
