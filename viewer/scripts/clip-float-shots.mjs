import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Browser } from '../../scripts/share-e2e/cdp.mjs';
import { PAPER, viewerServer } from './fixtures/projectViewer.mjs';

// Pictures of a floating clip, on the fixture paper: the clip let go of its
// page, then dragged by Chrome's own mouse past the edge a picture is named
// for, as far as it will go, or pinched (a wheel with Ctrl held, as a
// trackpad's pinch arrives) with the pointer a quarter of the way into it.
//
//   node scripts/clip-float-shots.mjs <out dir> [name ...]
//
// The pretend server keeps what a picture did to the clip, so a picture
// taken after another in one run starts from a clip already floating: ask
// for one name a run when that matters.
const settled = "document.fonts.ready.then(() => new Promise((done) => setTimeout(done, 700)))";
const size = { width: 1440, height: 900 };
const ready = `document.querySelector('.pdf-page[data-page="1"] canvas') && document.querySelector('.paper-clip canvas')`;
const middle = (selector) => `const el = document.querySelector('${selector}'); if (!el) return null;
  const box = el.getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 };`;
// How far the mouse carries the clip, in CSS pixels, or how far the pinch
// turns the wheel (up is larger). `locked` leaves the clip on its page.
const SHOTS = {
  left: { x: -900, y: 200 },
  right: { x: 900, y: 200 },
  // Beside the paper: over its edge, inside the viewer or past it.
  side: { x: 520, y: 200 },
  'side-left': { x: -520, y: 200 },
  'locked-side': { x: 600, y: 200, locked: true },
  // Beside the paper, and the paper then zoomed (a pinch over the page,
  // clear of the clip): out, and out then back in.
  'side-zoom-out': { x: 520, y: 200, zoom: [30] },
  'side-zoom-back': { x: 520, y: 200, zoom: [30, -30] },
  // Set over a word of the paper, and the paper zoomed in about a point
  // well away from it.
  'word-zoom-in': { x: -60, y: 290, zoom: [-25] },
  'word-zoom-back': { x: -60, y: 290, zoom: [-25, 25] },
  // Set wholly off the paper, beside it, and the paper zoomed out.
  'off-zoom-out': { x: 640, y: 200, zoom: [30] },
  // The same, the paper zoomed in until it is far wider than the viewer:
  // scrolled to its right edge, and zoomed back out again.
  'off-zoom-in-far': { x: 640, y: 200, zoom: [-80], scrollRight: true },
  'off-zoom-far-back': { x: 640, y: 200, zoom: [-80, 80] },
  foot: { x: 0, y: 900 },
  'pinch-larger': { x: 0, y: 200, pinch: -60 },
  'pinch-smaller': { x: 0, y: 200, pinch: 40 },
};

const [outDir, ...asked] = process.argv.slice(2);
if (!outDir) {
  console.error(`usage: node scripts/clip-float-shots.mjs <out dir> [${Object.keys(SHOTS).join(' | ')} ...]`);
  process.exit(2);
}
const names = asked.length ? asked : Object.keys(SHOTS);

const server = await viewerServer();
const browser = new Browser();
const mouse = (type, at, more = {}) => browser.send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, pointerType: 'mouse', ...more });
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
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
    if (!SHOTS[name].locked) {
      // Rest on the clip for its bar, and let it float.
      await mouse('mouseMoved', await browser.evaluate(middle('.paper-clip')));
      await pause(300);
      const float = await browser.evaluate(middle('.clip-bar [aria-label="Let clip float with the viewport"]'));
      if (!float) throw new Error('the clip offers no Free float');
      await mouse('mouseMoved', float);
      await mouse('mousePressed', float, { button: 'left', clickCount: 1 });
      await mouse('mouseReleased', float, { button: 'left', clickCount: 1 });
      await pause(300);
    }
    // Carry it past the edge, in steps as a hand would.
    const from = await browser.evaluate(middle('.paper-clip'));
    await mouse('mouseMoved', from);
    await mouse('mousePressed', from, { button: 'left', clickCount: 1 });
    const by = SHOTS[name];
    let at = from;
    for (let step = 1; step <= 12; step += 1) {
      at = { x: from.x + (by.x * step) / 12, y: from.y + (by.y * step) / 12 };
      await mouse('mouseMoved', at, { button: 'left', buttons: 1 });
      await pause(20);
    }
    await mouse('mouseReleased', at, { button: 'left', clickCount: 1 });
    if (by.pinch) {
      const pointer = await browser.evaluate(`const b = document.querySelector('.paper-clip').getBoundingClientRect();
        return { x: b.left + b.width / 4, y: b.top + b.height / 2 };`);
      await mouse('mouseMoved', pointer);
      await pause(300);
      for (let step = 0; step < 10; step += 1) {
        await mouse('mouseWheel', pointer, { deltaX: 0, deltaY: by.pinch / 10, modifiers: 2 });
        await pause(20);
      }
      console.log(name, 'pointer', JSON.stringify(pointer));
    }
    for (const turn of by.zoom ?? []) {
      const pointer = { x: 500, y: 700 };
      await mouse('mouseMoved', pointer);
      await pause(300);
      for (let step = 0; step < 10; step += 1) {
        await mouse('mouseWheel', pointer, { deltaX: 0, deltaY: turn / 10, modifiers: 2 });
        await pause(20);
      }
      await pause(600);
    }
    if (by.scrollRight) {
      await browser.evaluate(`const el = document.querySelector('.pages'); el.scrollLeft = el.scrollWidth; return ${settled};`);
    }
    if (by.zoom) {
      // What the paper prints under the clip's middle, to tell whether the
      // clip kept its place on it.
      console.log(name, 'under the middle', JSON.stringify(await browser.evaluate(`const b = document.querySelector('.paper-clip').getBoundingClientRect();
        const p = document.querySelector('.pdf-page').getBoundingClientRect();
        return { x: ((b.left + b.width / 2 - p.left) / p.width).toFixed(4), y: ((b.top + b.height / 2 - p.top) / p.height).toFixed(4), pastRight: Math.round(b.left + b.width / 2 - p.right) };`)));
    }
    await browser.evaluate(`return ${settled};`);
    const box = await browser.evaluate(`const b = document.querySelector('.paper-clip').getBoundingClientRect();
      const v = document.querySelector('.pages').getBoundingClientRect();
      const p = document.querySelector('.pdf-page').getBoundingClientRect();
      return { clip: [b.left, b.top, b.right, b.bottom].map(Math.round), paper: [p.left, p.right].map(Math.round), viewer: [v.left, v.top, v.right, v.bottom].map(Math.round) };`);
    console.log(name, JSON.stringify(box));
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
    const file = join(resolve(outDir), `${name}.png`);
    await writeFile(file, Buffer.from(data, 'base64'));
    console.log(file);
  }
} finally {
  await browser.stop();
  await server.close();
}
