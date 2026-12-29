import { writeFile } from 'node:fs/promises';
import { Browser } from '../../scripts/share-e2e/cdp.mjs';
import { PROJECT, projectServer } from './fixtures/projectPages.mjs';

// A paper's address in a project opens the project's papers with that
// paper's row unfolded and brought to the top of the window, however far
// down the list it is. A row pressed after that stays where it was pressed.
//
//   node scripts/paper-link-smoke.mjs [picture.png]
const server = await projectServer();
const browser = new Browser();
const ROWS = "[...document.querySelectorAll('.project-papers > .project-paper')]";
try {
  await server.listen();
  await browser.start();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: process.argv[2] ? 2 : 1, mobile: false, width: 1440, height: 420 });
  // The last paper in the list, which the window is too short to show.
  await browser.navigate(`${origin}/project/${PROJECT}?shell=web`);
  await browser.waitFor(`${ROWS}.length > 3`, { timeout: 40_000, what: "the project's papers" });
  const last = await browser.evaluate(`return ${ROWS}.at(-1).dataset.subject.slice('paper:'.length);`);

  await browser.navigate(`${origin}/project/${PROJECT}/paper/${last.slice(0, 32)}?shell=web`);
  const row = `document.querySelector('.project-paper[data-subject="paper:${last}"]')`;
  await browser.waitFor(`${row}?.matches('.is-selected') && document.querySelector('.project-paper-open')`, { timeout: 40_000, what: "the paper's row unfolded" });
  await browser.evaluate('return new Promise((done) => setTimeout(() => done(true), 1200));');
  if (process.argv[2]) await writeFile(process.argv[2], Buffer.from((await browser.send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
  const top = await browser.evaluate(`return ${row}.getBoundingClientRect().top;`);
  const height = await browser.evaluate('return window.innerHeight;');
  if (top < 0 || top > height / 2) throw new Error(`the paper's row is at ${top} in a window ${height} tall`);

  // The row above it pressed: it unfolds where it was pressed, not at the top.
  const before = await browser.evaluate(`const rows = ${ROWS}; const above = rows[rows.length - 2]; above.dataset.pressed = '1';
    window.scrollBy(0, -120); return above.getBoundingClientRect().top;`);
  await browser.evaluate("document.querySelector('[data-pressed] .project-row-open').click(); return true;");
  await browser.waitFor("document.querySelector('[data-pressed]').matches('.is-selected')", { what: 'the row pressed unfolded' });
  await browser.evaluate('return new Promise((done) => setTimeout(() => done(true), 1100));');
  const after = await browser.evaluate("return document.querySelector('[data-pressed]').getBoundingClientRect().top;");
  if (Math.abs(after - before) > 2) throw new Error(`the row pressed moved from ${before} to ${after}`);
} finally {
  await browser.stop();
  await server.close();
}
console.log("paper link: a paper's address in a project unfolds its row and brings it into view");
