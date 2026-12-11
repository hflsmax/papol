import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

// Pictures of debug mode in the viewer: the gear with its switch, and the
// pages with every box and link the analyzer read drawn over them. The
// paper is whichever one PAPOL_FIXTURE_PDF names (and PAPOL_FIXTURE_OCR,
// a scan's better words).
//
//   PAPOL_FIXTURE_PDF=<paper.pdf> node scripts/debug-shots.mjs <out dir> [page…]
//
// Each page is taken before debug mode is on ("before-pageN") and after
// ("after-pageN"); "after-hover-pageN" has the pointer on the page's first
// link, so what it leads to is lit. PAPOL_SHOTS_AT=<0–1> centres the
// "after" picture that far down the page.
process.env.PAPOL_FIXTURE_BARE ||= '1';
process.env.PAPOL_FIXTURE_ADMIN ||= '1';
const { Browser } = await import('../../scripts/share-e2e/cdp.mjs');
const { PAPER, viewerServer } = await import('./fixtures/projectViewer.mjs');

const settled = "document.fonts.ready.then(() => new Promise((done) => setTimeout(done, 900)))";
const wide = { width: 1440, height: 1000 };
const [outDir, ...pages] = process.argv.slice(2);
if (!outDir) {
  console.error('usage: node scripts/debug-shots.mjs <out dir> [page…]');
  process.exit(2);
}
if (!pages.length) pages.push('1');
// How far down its page the picture is centred, 0 to 1 (PAPOL_SHOTS_AT=0.47
// for a line just above the middle); unset, the page's top.
const at = Number(process.env.PAPOL_SHOTS_AT) || 0;

const server = await viewerServer();
const browser = new Browser();
try {
  await server.listen();
  await browser.start();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await mkdir(outDir, { recursive: true });
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 2, mobile: false, ...wide });
  const shoot = async (name) => {
    await browser.evaluate(`return ${settled};`);
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
    const file = join(resolve(outDir), `${name}.png`);
    await writeFile(file, Buffer.from(data, 'base64'));
    console.log(file);
  };
  const open = async (page) => {
    await browser.navigate(`${origin}/viewer/?pdf=${PAPER}&page=${page}`);
    await browser.waitFor(`document.querySelector('.pdf-page[data-page="${page}"] canvas')`, { timeout: 90_000, what: `page ${page}` });
  };
  const pause = (ms) => browser.evaluate(`return new Promise((done) => setTimeout(done, ${ms}));`);
  const press = async (selector) => {
    const at = await browser.evaluate(`const b = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 };`);
    await browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
    await browser.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'left', clickCount: 1 });
    await browser.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button: 'left', clickCount: 1 });
    await pause(300);
  };
  const read = `document.querySelector('.debug-legend-head span')?.textContent === 'what the analyzer read'`;

  await open(pages[0]);
  await browser.evaluate(`for (const tip of ['papol_learn_link_navigation', 'papol_learn_dark_pages']) localStorage.setItem(tip, 'seen'); localStorage.removeItem('papol_debug_boxes'); localStorage.removeItem('papol_debug_hidden'); return true;`);
  for (const page of pages) {
    await open(page);
    // The paper read (and, a scan, read again from its better words).
    await pause(Number(process.env.PAPOL_SHOTS_WAIT_MS || 6000));
    await shoot(`before-page${page}`);
  }
  await press('.navigator-gear');
  await shoot('before-gear');
  await press('.navigator-debug');
  await shoot('after-gear');
  await browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  for (const page of pages) {
    await open(page);
    await browser.waitFor(read, { timeout: 120_000, what: 'the paper to be read' });
    await pause(Number(process.env.PAPOL_SHOTS_WAIT_MS || 6000));
    await browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 4, y: 500 });
    if (at) {
      await browser.evaluate(`const el = document.querySelector('.pdf-page[data-page="${page}"]'); const b = el.getBoundingClientRect(); let s = el.parentElement; while (s && s.scrollHeight <= s.clientHeight + 1) s = s.parentElement; (s || document.scrollingElement).scrollBy(0, b.top + b.height * ${at} - innerHeight / 2); return true;`);
      await pause(1500);
    }
    console.log(`page ${page}:`, await browser.evaluate(`const marks = [...document.querySelectorAll('.pdf-page[data-page="${page}"] .debug-mark')]; const by = {}; for (const m of marks) { const k = m.dataset.debugKind + ' ' + m.className.match(/debug-(found|link|whole|heading)/)[1]; by[k] = (by[k] || 0) + 1; } return JSON.stringify(by);`));
    await shoot(`after-page${page}`);
    const link = await browser.evaluate(`const el = document.querySelector('.pdf-page[data-page="${page}"] .debug-link'); if (!el) return null; el.scrollIntoView({ block: 'center' }); const b = el.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 };`);
    if (link) {
      await pause(500);
      const at = await browser.evaluate(`const b = document.querySelector('.pdf-page[data-page="${page}"] .debug-link').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 };`);
      await browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
      await pause(300);
      await shoot(`after-hover-page${page}`);
    }
  }
  console.log('legend:', await browser.evaluate(`return [...document.querySelectorAll('.debug-legend-kind')].map((b) => b.textContent).join(' | ');`));
} finally {
  await browser.stop();
  await server.close();
}
