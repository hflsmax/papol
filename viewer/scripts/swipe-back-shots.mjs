import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Browser } from '../../scripts/share-e2e/cdp.mjs';
import { PAPER, viewerServer } from './fixtures/projectViewer.mjs';

// Two fingers moved sideways over the fixture paper, with the browser's own
// wheel events: where nothing can scroll across the wheel's default should
// be prevented (it is what Safari takes for a swipe through history), and a
// paper zoomed wider than the window should still scroll across until it
// meets its edge. A picture is taken of the fitted paper after the swipes.
// Fails if a swipe is let through, or a scroll is stopped.
//
//   node scripts/swipe-back-shots.mjs <out dir> [name]
const [outDir, name = 'swipe'] = process.argv.slice(2);
if (!outDir) {
  console.error('usage: node scripts/swipe-back-shots.mjs <out dir> [name]');
  process.exit(2);
}
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const CTRL = 2;
const server = await viewerServer();
const browser = new Browser();
let failed = false;
const expect = (ok, what) => { if (!ok) { console.error(what); failed = true; } };
try {
  await server.listen();
  await browser.start();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await mkdir(outDir, { recursive: true });
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 2, mobile: false, width: 1440, height: 900 });
  await browser.navigate(`${origin}/viewer/?pdf=${PAPER}`);
  await browser.waitFor("document.querySelector('.pdf-page[data-page=\"1\"] canvas')", { timeout: 60_000, what: 'the paper to be drawn' });
  await pause(1500);
  await browser.evaluate(`
    window.__wheels = [];
    document.addEventListener('wheel', (e) => window.__wheels.push(e.defaultPrevented));
    return true;`);
  const shot = async (suffix) => {
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(resolve(outDir), `${name}-${suffix}.png`), Buffer.from(data, 'base64'));
  };
  const state = () => browser.evaluate(`
    const pages = document.querySelector('.pages');
    const wheels = window.__wheels.splice(0);
    return {
      left: Math.round(pages.scrollLeft), top: Math.round(pages.scrollTop),
      room: pages.scrollWidth - pages.clientWidth, fits: 'fitsAcross' in pages.dataset,
      prevented: wheels.filter(Boolean).length, wheels: wheels.length,
      page: getComputedStyle(document.documentElement).overscrollBehaviorX,
    };`);
  const wheel = async (deltaX, deltaY, modifiers = 0, times = 6) => {
    for (let i = 0; i < times; i += 1) {
      await browser.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 720, y: 450, deltaX, deltaY, modifiers });
      await pause(16);
    }
    await pause(300);
    return state();
  };
  await state();

  const fitted = await wheel(-40, 0);
  console.log(name, 'fitted, swiped back', JSON.stringify(fitted));
  expect(fitted.page === 'none', 'the page still gives at its sides');
  expect(fitted.wheels > 0 && fitted.prevented === fitted.wheels, 'a swipe back over the fitted paper was let through');
  const forward = await wheel(40, 0);
  expect(forward.wheels > 0 && forward.prevented === forward.wheels, 'a swipe forward over the fitted paper was let through');
  await shot('fitted');
  await pause(700);
  const down = await wheel(0, 40);
  console.log(name, 'scrolled down', JSON.stringify(down));
  expect(down.prevented === 0 && down.top > fitted.top, 'scrolling down the paper was stopped');

  // Zoomed until the paper is wider than the window.
  let zoomed = await wheel(0, -60, CTRL, 12);
  await pause(1200);
  zoomed = await state();
  expect(!zoomed.fits && zoomed.room > 200, 'the paper did not zoom wider than the window');
  await browser.evaluate(`
    const pages = document.querySelector('.pages');
    pages.scrollLeft = Math.round((pages.scrollWidth - pages.clientWidth) / 2);
    return true;`);
  const from = await state();
  const across = await wheel(-40, 0, 0, 3);
  console.log(name, 'zoomed, scrolled across', JSON.stringify({ from: from.left, to: across.left, prevented: across.prevented }));
  expect(across.prevented === 0 && across.left < from.left, 'a zoomed paper did not scroll across');
  await browser.evaluate(`document.querySelector('.pages').scrollLeft = 0; return true;`);
  await pause(200);
  await state();
  const edge = await wheel(-40, 0);
  console.log(name, 'zoomed, at its left edge', JSON.stringify(edge));
  expect(edge.left === 0 && edge.wheels > 0 && edge.prevented === edge.wheels, 'a swipe back at the paper\'s left edge was let through');
  const away = await wheel(40, 0, 0, 3);
  expect(away.prevented === 0 && away.left > 0, 'the paper did not scroll away from its left edge');
} finally {
  await browser.stop?.();
  await server.close();
}
if (failed) process.exit(1);
