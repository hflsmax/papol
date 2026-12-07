import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Browser } from '../../scripts/share-e2e/cdp.mjs';
import { PAPER, viewerServer } from './fixtures/projectViewer.mjs';

// Pictures of a link kept as a clip (Cmd-click, Ctrl-click): the page with
// the link on it, the pointer resting on the link, and the figure or table
// it names kept beside it, and the lesson a first plain press on it gives. PAPOL_FIXTURE_PDF names another paper than the
// fixture's.
//
//   node scripts/link-clip-shots.mjs <out dir> <page> <label, as a pattern> [ready | hover | tip | again | clip ...]
const settled = "document.fonts.ready.then(() => new Promise((done) => setTimeout(done, 700)))";
const wide = { width: 1440, height: 900 };
const [outDir, pageArg, label, ...asked] = process.argv.slice(2);
if (!outDir || !label) {
  console.error('usage: node scripts/link-clip-shots.mjs <out dir> <page> <label, as a pattern> [ready | hover | tip | again | clip ...]');
  process.exit(2);
}
const page = Number(pageArg) || 1;
const painted = `document.querySelector('.pdf-page[data-page="${page}"] canvas')`;
const link = `[...document.querySelectorAll('.pdf-page[data-page="${page}"] .pdf-link')].find((l) => new RegExp(${JSON.stringify(label)}).test(l.getAttribute('aria-label')))`;
const path = `/viewer/?pdf=${PAPER}&page=${page}`;
const hover = `const el = ${link}; const box = el.getBoundingClientRect();
  const at = { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2, bubbles: true, pointerId: 1, isPrimary: true };
  document.elementFromPoint(at.clientX, at.clientY).dispatchEvent(new PointerEvent('pointermove', at));
  return true;`;
const SHOTS = {
  ready: { then: 'return true;' },
  hover: { then: hover },
  // A plain press, the first on a figure or a table: the viewer stays and says the link can be kept.
  tip: { then: `${link}.click(); return true;`, wait: 1200 },
  // The press after that one goes there.
  again: { then: `${link}.click(); return new Promise((done) => setTimeout(() => { ${link}.click(); done(true); }, 400));`, wait: 1200 },
  clip: { then: `${link}.dispatchEvent(new MouseEvent('click', { bubbles: true, metaKey: true })); return true;`, wait: 900 },
};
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
    await browser.navigate(origin + path);
    await browser.waitFor(`${painted} && ${link}`, { timeout: 90_000, what: `${name} to be ready` });
    // The lessons already learnt, so the pictures show the link and its
    // clip and nothing else; then the link in the middle of the window.
    await browser.evaluate(`for (const key of ['papol_learn_link_navigation', 'papol_learn_project_view', 'papol_learn_dark_pages']) localStorage.setItem(key, 'seen'); localStorage.removeItem('papol_learn_link_clip'); return true;`);
    await browser.navigate(origin + path);
    await browser.waitFor(`${painted} && ${link}`, { timeout: 90_000, what: `${name} to be ready` });
    await browser.evaluate(`${link}.scrollIntoView({ block: 'center' }); return true;`);
    await browser.evaluate(`return ${settled};`);
    await browser.evaluate(shot.then);
    await new Promise((done) => setTimeout(done, shot.wait ?? 400));
    await browser.evaluate(`return ${settled};`);
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
    const file = join(resolve(outDir), `link-clip-${name}.png`);
    await writeFile(file, Buffer.from(data, 'base64'));
    console.log(file);
  }
} finally {
  await browser.stop();
  await server.close();
}
