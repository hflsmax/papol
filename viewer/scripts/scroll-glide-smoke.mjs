import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Browser } from '../../scripts/share-e2e/cdp.mjs';
import { PAPER, viewerServer } from './fixtures/projectViewer.mjs';

// A flick of the trackpad down the fixture paper, with the browser's own
// wheel events, an event a frame, far enough that pages not yet made are
// made on the way. Safari stops a glide the moment the page sets where the
// paper is scrolled to, even to where it already is, so nothing may set it
// while the reader is the one scrolling: every setter of the pages' scroll
// is counted. A second flick has Cmd come down part way, as it does for
// Cmd+Tab, on wheel events that cannot be cancelled, which is how Safari
// sends all but a gesture's first: the browser scrolls for those, and the
// page must not scroll as well. Fails if the scroll was set in either, or
// if the paper did not scroll.
//
//   node scripts/scroll-glide-smoke.mjs [out dir] [name]
const [outDir, name = 'after-glide'] = process.argv.slice(2);
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const server = await viewerServer();
const browser = new Browser();
let failed = false;
const expect = (ok, what) => { if (!ok) { console.error(what); failed = true; } };
try {
  await server.listen();
  await browser.start();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 2, mobile: false, width: 1440, height: 900 });
  await browser.navigate(`${origin}/viewer/?pdf=${PAPER}`);
  await browser.waitFor("document.querySelector('.pdf-page[data-page=\"1\"] canvas')", { timeout: 60_000, what: 'the paper to be drawn' });
  await pause(1500);
  await browser.evaluate(`
    const pages = document.querySelector('.pages');
    const sets = [];
    window.__scrollSets = sets;
    const note = (how) => function noted(...args) {
      if (this === pages) sets.push(how);
      return noted.was.apply(this, args);
    };
    for (const axis of ['scrollLeft', 'scrollTop']) {
      const was = Object.getOwnPropertyDescriptor(Element.prototype, axis);
      const set = note(axis);
      set.was = was.set;
      Object.defineProperty(Element.prototype, axis, { ...was, set });
    }
    for (const method of ['scrollTo', 'scrollBy', 'scroll', 'scrollIntoView']) {
      const call = note(method);
      call.was = Element.prototype[method];
      Element.prototype[method] = call;
    }
    return true;`);
  const state = () => browser.evaluate(`
    const pages = document.querySelector('.pages');
    const sets = window.__scrollSets.splice(0);
    return {
      top: pages.scrollTop,
      made: pages.querySelectorAll('.pdf-page:not([data-lazy-page])').length,
      sets,
    };`);
  const wheel = (deltaY) => browser.send('Input.dispatchMouseEvent', {
    type: 'mouseWheel', x: 720, y: 450, deltaX: 0, deltaY,
  });

  const before = await state();
  // A flick: quick at first, then dying away as a glide does.
  for (let i = 0; i < 90; i += 1) { await wheel(Math.max(4, Math.round(140 * 0.97 ** i))); await pause(16); }
  await pause(1500);
  const after = await state();
  console.log('flick', JSON.stringify({ before, after }));
  expect(after.top > before.top + 2000, 'the paper did not scroll');
  expect(after.made > before.made, 'no page was made on the way: the flick was too short to try anything');
  expect(after.sets.length === 0, `the scroll was set while the paper glided: ${after.sets.join(', ')}`);

  // The rest of a glide, as Safari sends it: wheel events that cannot be
  // cancelled, Cmd coming down part way. Sent from the page, since the
  // browser's own are always cancellable here; nothing scrolls for them, so
  // any scroll at all is the page's own.
  await browser.evaluate(`
    const pages = document.querySelector('.pages');
    window.__glide = (async () => {
      for (let i = 0; i < 24; i += 1) {
        pages.dispatchEvent(new WheelEvent('wheel', {
          bubbles: true, cancelable: false, clientX: 720, clientY: 450, deltaY: 30, metaKey: i >= 8,
        }));
        await new Promise((done) => setTimeout(done, 16));
      }
    })();
    return true;`);
  await pause(1500);
  const held = await state();
  console.log('cmd mid-glide', JSON.stringify({ before: after.top, after: held }));
  expect(held.sets.length === 0, `the page scrolled for wheel events the browser was already scrolling for: ${held.sets.join(', ')}`);
  expect(held.top === after.top, 'the paper was scrolled twice over');

  if (outDir) {
    await mkdir(outDir, { recursive: true });
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(resolve(outDir), `${name}.png`), Buffer.from(data, 'base64'));
  }
} finally {
  await browser.stop?.();
  await server.close();
}
if (failed) process.exit(1);
console.log('ok');
