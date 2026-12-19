import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Browser } from '../../scripts/share-e2e/cdp.mjs';
import { P_ERROR, PROJECT, projectServer } from './fixtures/projectPages.mjs';

// A paper's brief in the Papers tab shows its digs, so opening it reads
// them: the paper's row in the project's lounge, which wore the dot for
// news in those digs, wears it no longer.
//
//   node scripts/brief-reads-smoke.mjs [dir for pictures of the lounge, before and after]
const out = process.argv[2] ? resolve(process.argv[2]) : null;
const server = await projectServer();
const browser = new Browser();
const ROW = `document.querySelector('.project-lounge [data-digs~="d9000000-0000-4000-8000-000000000001"]')?.closest('.room-row')`;
const tab = (name) => browser.evaluate(`document.getElementById('project-tab-${name}').click(); return true;`);
const picture = async (name) => {
  if (!out) return;
  await browser.evaluate('return document.fonts.ready.then(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))));');
  const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
  await mkdir(out, { recursive: true });
  await writeFile(join(out, `${name}.png`), Buffer.from(data, 'base64'));
};
try {
  await server.listen();
  await browser.start();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: out ? 2 : 1, mobile: false, width: 1440, height: 900 });
  await browser.navigate(`${origin}/project/${PROJECT}?shell=web`);
  await browser.waitFor("document.querySelector('.project-tabs')", { timeout: 40_000, what: 'the project desk' });
  await tab('lounge');
  await browser.waitFor(ROW, { what: "the paper's row in the lounge" });
  assert.equal(await browser.evaluate(`return ${ROW}.classList.contains('is-new');`), true, 'the row is news for what was written in its digs');
  await picture('lounge-before-brief');

  await tab('papers');
  await browser.waitFor("document.querySelector('.project-papers')", { what: 'the papers' });
  await browser.evaluate(`document.querySelector('[data-paper="${P_ERROR}"]').click(); return true;`);
  await browser.waitFor("document.querySelectorAll('.paper-brief .paper-brief-dig').length > 2", { what: "the brief's digs" });
  await picture('brief-open');

  await tab('lounge');
  await browser.waitFor(`${ROW} && !${ROW}.classList.contains('is-new')`, { what: 'the row to be news no longer' });
  await picture('lounge-after-brief');
} finally {
  await browser.stop();
  await server.close();
}
console.log("brief reads: a paper's digs are read when its brief is opened, and its row in the lounge loses the dot");
