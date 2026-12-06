import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Browser } from '../../scripts/share-e2e/cdp.mjs';
import { PAPER, PROJECT, viewerServer } from './fixtures/projectViewer.mjs';

// Pictures of the tip under the project pill that says the pill switches
// between the reader's own view and a project's, for a pull request: a
// reader who has been told nothing yet, light, dark and on a phone; the
// same reader once told; and with a project on, where the tip keeps away.
//
//   node scripts/project-view-tip-shots.mjs <out dir> [name ...]
const settled = "document.fonts.ready.then(() => new Promise((done) => setTimeout(done, 900)))";
const wide = { width: 1440, height: 900, mobile: false };
const phone = { width: 390, height: 844, mobile: true };
const painted = "document.querySelector('.pdf-page[data-page=\"1\"] canvas') && document.querySelector('.project-pill')";
const alone = `/viewer/?pdf=${PAPER}`;
const on = `${alone}&project=${PROJECT}`;
const TIPS = ['papol_learn_project_view', 'papol_learn_dark_pages', 'papol_learn_project_visibility', 'papol_learn_link_navigation'];
const SHOTS = {
  first: { path: alone, size: wide },
  'first-dark': { path: alone, size: wide, dark: true },
  'first-phone': { path: alone, size: phone },
  // "Got it" pressed, where the tip is there to press.
  told: { path: alone, size: wide, then: "document.querySelector('.project-view-tip .learn-papol-close')?.click(); return true;" },
  // The pill pressed: the menu the tip speaks of.
  menu: { path: alone, size: wide, then: "document.querySelector('.project-pill').click(); return true;" },
  'project-on': { path: on, size: wide },
};

const [outDir, ...asked] = process.argv.slice(2);
if (!outDir) {
  console.error(`usage: node scripts/project-view-tip-shots.mjs <out dir> [${Object.keys(SHOTS).join(' | ')} ...]`);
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
    await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 2, ...shot.size });
    await browser.navigate(origin + shot.path);
    await browser.evaluate(`
      for (const tip of ${JSON.stringify(TIPS)}) localStorage.removeItem(tip);
      ${shot.dark ? "localStorage.setItem('papol_theme', 'dark')" : "localStorage.removeItem('papol_theme')"};
      return true;`);
    await browser.navigate(origin + shot.path);
    await browser.waitFor(painted, { timeout: 60_000, what: `${name} to be ready` });
    await browser.evaluate(`return ${settled};`);
    if (shot.then) { await browser.evaluate(shot.then); await new Promise((done) => setTimeout(done, 400)); }
    await browser.evaluate(`return ${settled};`);
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(resolve(outDir), `${name}.png`), Buffer.from(data, 'base64'));
    console.log(name, await browser.evaluate("return [...document.querySelectorAll('.learn-papol')].map((el) => el.className + ': ' + el.innerText.replace(/\\n/g, ' | ')).join(' ;; ')"));
  }
} finally {
  await browser.stop?.();
  await server.close();
}
