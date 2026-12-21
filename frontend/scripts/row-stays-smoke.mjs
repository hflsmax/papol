import { Browser } from '../../scripts/share-e2e/cdp.mjs';
import { PROJECT, projectServer } from './fixtures/projectPages.mjs';

// One row of a project's lounge is unfolded at a time. A row pressed
// below the unfolded one folds it, and the list under it moves up by all
// it held: the row pressed stays where it was pressed, not carried up the
// window. The browser's own anchoring is turned off, as Safari has none.
const server = await projectServer();
const browser = new Browser();
const ROWS = "[...document.querySelectorAll('.project-lounge .room-rows > .room-row')]";
const TALL = `${ROWS}.find((row) => row.querySelector('[data-dig-count]') && row.matches('.is-paper'))`;
try {
  await server.listen();
  await browser.start();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 1, mobile: false, width: 1440, height: 560 });
  await browser.navigate(`${origin}/project/${PROJECT}?shell=web`);
  await browser.waitFor("document.querySelector('.project-tabs')", { timeout: 40_000, what: 'the project' });
  await browser.evaluate("document.getElementById('project-tab-lounge').click(); return true;");
  await browser.waitFor(TALL, { what: "a paper's row with digs under it" });
  await browser.evaluate("const style = document.createElement('style'); style.textContent = '* { overflow-anchor: none !important; }'; document.head.append(style); return true;");

  // The paper's digs unfolded, and the row after it brought to the foot of the window.
  await browser.evaluate(`${TALL}.querySelector('a.room-title, a.room-thread-open').click(); return true;`);
  await browser.waitFor("document.querySelector('.project-lounge .room-digs .talk-post')", { what: 'the digs unfolded' });
  const before = await browser.evaluate(`const rows = ${ROWS}; const next = rows[rows.findIndex((row) => row.matches('.is-open')) + 1];
    next.scrollIntoView({ block: 'end' }); window.scrollBy(0, 60); next.dataset.pressed = '1';
    return next.getBoundingClientRect().top;`);

  // That row pressed: the digs fold, and it is where it was.
  await browser.evaluate("document.querySelector('[data-pressed] a.room-title, [data-pressed] a.room-thread-open').click(); return true;");
  await browser.waitFor("!document.querySelector('.project-lounge .room-digs') && document.querySelector('[data-pressed]').matches('.is-open')", { what: 'the row pressed unfolded, the digs folded' });
  await browser.evaluate('return new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))));');
  const after = await browser.evaluate("return document.querySelector('[data-pressed]').getBoundingClientRect().top;");
  if (Math.abs(after - before) > 2) throw new Error(`the row pressed moved from ${before} to ${after}`);
} finally {
  await browser.stop();
  await server.close();
}
console.log('row stays: a row pressed under an unfolded one is where it was pressed');
