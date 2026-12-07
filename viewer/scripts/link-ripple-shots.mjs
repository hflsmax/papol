import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Browser } from '../../scripts/share-e2e/cdp.mjs';
import { PAPER, viewerServer } from './fixtures/projectViewer.mjs';

// Pictures of the way back from a followed link, for a pull request: a link
// on the page is pressed, [ comes back, and the picture is taken a moment
// into the ripple that marks where the link was pressed — light, dark, and
// as a reader who asked for less motion sees it.
//
//   node scripts/link-ripple-shots.mjs <out dir> [page] [name ...]
const settled = "document.fonts.ready.then(() => new Promise((done) => setTimeout(done, 700)))";
const wide = { width: 1440, height: 900 };
const [outDir, pageArg, ...asked] = process.argv.slice(2);
const page = Number(pageArg) || 1;
const painted = `document.querySelector('.pdf-page[data-page="${page}"] canvas')`;
// The first link on the page that leads somewhere else in the paper.
const link = `document.querySelector('.pdf-page[data-page="${page}"] button.pdf-link')`;
const path = `/viewer/?pdf=${PAPER}&page=${page}`;
// Every animation held at one moment, so the picture is the same each time.
const hold = (ms) => `for (const a of document.getAnimations()) { a.pause(); a.currentTime = ${ms}; } return true;`;
const SHOTS = {
  light: { at: 1090 },
  dark: { at: 1090, dark: true },
  'reduced-motion': { at: 690, still: true },
};
if (!outDir) {
  console.error(`usage: node scripts/link-ripple-shots.mjs <out dir> [page] [${Object.keys(SHOTS).join(' | ')} ...]`);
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
    const shot = SHOTS[name];
    await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 2, mobile: false, ...wide });
    await browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: shot.still ? 'reduce' : 'no-preference' }] });
    await browser.navigate(origin + path);
    await browser.evaluate(`
      localStorage.setItem('papol_learn_link_navigation', 'seen');
      localStorage.setItem('papol_learn_dark_pages', 'seen');
      ${shot.dark ? "localStorage.setItem('papol_theme', 'dark')" : "localStorage.removeItem('papol_theme')"};
      return true;`);
    await browser.navigate(origin + path);
    await browser.waitFor(`${painted} && ${link}`, { timeout: 90_000, what: `${name} to be ready` });
    await browser.evaluate(`${link}.scrollIntoView({ block: 'center' }); return true;`);
    await browser.evaluate(`return ${settled};`);
    // A real press, a little left of the link's middle: the ripple starts
    // from the press, not from the link.
    const at = await browser.evaluate(`const box = ${link}.getBoundingClientRect();
      return { x: box.left + box.width * 0.3, y: box.top + box.height / 2 };`);
    for (const type of ['mousePressed', 'mouseReleased']) {
      await browser.send('Input.dispatchMouseEvent', { type, ...at, button: 'left', clickCount: 1 });
    }
    await new Promise((done) => setTimeout(done, 900));
    await browser.evaluate("window.dispatchEvent(new KeyboardEvent('keydown', { key: '[', code: 'BracketLeft', bubbles: true })); return true;");
    await new Promise((done) => setTimeout(done, 80));
    await browser.evaluate(hold(shot.at));
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
    const file = join(resolve(outDir), `${name}.png`);
    await writeFile(file, Buffer.from(data, 'base64'));
    console.log(file);
  }
} finally {
  await browser.stop();
  await server.close();
}
