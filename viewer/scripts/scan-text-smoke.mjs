import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A scanned paper's words are the ones a better eye read, for the reader
// as for the rules: what a drag selects, what Copy takes and what search
// finds are Google's words, each where its ink is, and not the text the
// scanner left in the PDF. Driven on a scan made here (fixtures/scan.mjs):
// a page whose own text is misread and misplaced, a page with no text at
// all, and a page printed sideways.
//
//   node scripts/scan-text-smoke.mjs
//   PAPOL_SHOTS=dir node scripts/scan-text-smoke.mjs      (keeps screenshots)
//   PAPOL_SCAN_OWN_TEXT=1 PAPOL_SHOTS=dir node …           (the same scenes with no better
//       words to be had, as the paper reads without them: pictures only, nothing is checked)
const shots = process.env.PAPOL_SHOTS;
const ownText = process.env.PAPOL_SCAN_OWN_TEXT === '1';
const { Browser, checker } = await import('../../scripts/share-e2e/cdp.mjs');
const { scanFixture } = await import('./fixtures/scan.mjs');

const browser = new Browser();
const checks = checker(browser);
const check = ownText ? () => {} : checks.check;
const work = await mkdtemp(join(tmpdir(), 'papol-scan-'));
let server;

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const mouse = (type, { x, y }, buttons = 1) => browser.send('Input.dispatchMouseEvent', {
  type, x, y, button: buttons || type !== 'mouseMoved' ? 'left' : 'none', buttons, clickCount: 1, pointerType: 'mouse',
});
const shoot = async (name) => {
  if (!shots) return;
  await mkdir(shots, { recursive: true });
  const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(shots, `${name}.png`), Buffer.from(data, 'base64'));
};
// Where on screen a place on a page is, the place in fractions of the page.
const onScreen = (page, x, y) => browser.evaluate(`
  const box = document.querySelector('.pdf-page[data-page="${page}"] .page-inner, .pdf-page[data-page="${page}"]').getBoundingClientRect();
  return { x: box.left + ${x} * box.width, y: box.top + ${y} * box.height };`);
const show = async (page, block = 'start') => {
  await browser.evaluate(`document.querySelector('.pdf-page[data-page="${page}"]').scrollIntoView({ block: '${block}' }); return true;`);
  await pause(500);
};
const laid = (page) => browser.waitFor(
  ownText
    ? `document.querySelector('.pdf-page[data-page="${page}"] canvas')`
    : `document.querySelector('.pdf-page[data-page="${page}"][data-text-from="ocr"] .textLayer span')`,
  { timeout: 60_000, what: `page ${page} and its ${ownText ? 'picture' : 'better words'}` },
);
const wordsOn = (page) => browser.evaluate(`
  return [...document.querySelectorAll('.pdf-page[data-page="${page}"] .textLayer > span')].map((s) => s.textContent).join('');`);

try {
  await browser.start();
  const scan = await scanFixture(browser);
  await writeFile(join(work, 'scan.pdf'), scan.pdf);
  await writeFile(join(work, 'scan.ocr.json'), JSON.stringify(scan.ocr));
  process.env.PAPOL_FIXTURE_PDF = join(work, 'scan.pdf');
  if (!ownText) process.env.PAPOL_FIXTURE_OCR = join(work, 'scan.ocr.json');
  process.env.PAPOL_FIXTURE_BARE = '1';
  process.env.PAPOL_FIXTURE_TITLE = 'On the Lingering of Smoke in Still Air';
  const { PAPER, viewerServer } = await import('./fixtures/projectViewer.mjs');
  server = await viewerServer();
  await server.listen();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: shots ? 2 : 1, mobile: false, width: 1280, height: 900 });
  await browser.navigate(`${origin}/viewer/?pdf=${PAPER}`);
  await laid(1);
  // The tip under the gear stands over the search count: put away.
  await browser.evaluate("[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); return true;");
  if (ownText) await pause(4000);
  await show(1);

  // The words under a drag: from "lingers" along its line and down to
  // "ledger", two lines of the introduction's first paragraph.
  const find = (word, n = 0) => {
    const hits = scan.lines[0].flatMap((line) => line.words.filter((w) => w[0] === word).map((w) => ({ line, word: w })));
    return hits[n];
  };
  const from = find('lingers');
  const to = find('ledger');
  const mid = (hit) => (hit.line.box[1] + hit.line.box[3]) / 2;
  const start = await onScreen(1, from.word[1] + 0.002, mid(from));
  const end = await onScreen(1, to.word[2] - 0.002, mid(to));
  await mouse('mouseMoved', start, 0);
  await mouse('mousePressed', start);
  for (let step = 1; step <= 8; step += 1) {
    await mouse('mouseMoved', { x: start.x + (end.x - start.x) * (step / 8), y: start.y + (end.y - start.y) * (step / 8) });
  }
  await pause(300);
  const dragged = await browser.evaluate('return getSelection().toString().replace(/\\s+/g, " ").trim();');
  check('a drag selects the words as they are printed', /^lingers, and they compare what they find .* keeps a ledger$/.test(dragged), dragged);
  check('and none of the scanner\'s misreadings', !/[01]|tbc|\bcom\b/.test(dragged), dragged);
  await mouse('mouseReleased', end, 0);
  await pause(500);
  await shoot('select');
  await mouse('mousePressed', { x: 640, y: 830 });
  await mouse('mouseReleased', { x: 640, y: 830 }, 0);
  await pause(200);

  // A double click takes the word, as in any text (pictured, not checked:
  // the viewer has the selection in its own paint by then), and a third
  // press takes the word's whole line.
  const pole = await onScreen(1, (find('pole').word[1] + find('pole').word[2]) / 2, mid(find('pole')));
  const press = async (clickCount) => {
    await browser.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...pole, button: 'left', buttons: 1, clickCount, pointerType: 'mouse' });
    await pause(120);
    const text = await browser.evaluate('return getSelection().toString().replace(/\\s+/g, " ").trim();');
    await browser.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...pole, button: 'left', buttons: 0, clickCount, pointerType: 'mouse' });
    return text;
  };
  await mouse('mouseMoved', pole, 0);
  await press(1);
  await press(2);
  await pause(300);
  await shoot('double-click');
  const tripled = await press(3);
  const wholeLine = find('pole').line.words.map((w) => w[0] + (w[3] ? '' : ' ')).join('').trim();
  check('a triple click takes the line', !ownText && tripled === wholeLine, JSON.stringify({ tripled, wholeLine }));
  await pause(400);
  await shoot('triple-click');
  await mouse('mousePressed', { x: 640, y: 830 });
  await mouse('mouseReleased', { x: 640, y: 830 }, 0);
  await pause(200);

  const first = await wordsOn(1);
  check('page 1 reads as it is printed', first.includes('On the Lingering of Smoke in Still Air') && first.includes('a lantern and a marked pole'), first.slice(0, 200));
  check('a word and its comma are one piece, a bracketed number too', await browser.evaluate(`
    const spans = [...document.querySelectorAll('.pdf-page[data-page="1"] .textLayer > span')].map((s) => s.textContent);
    return spans.includes('lingers,') && spans.includes('[1],');`));

  // Search, as a reader does: a phrase the scanner never read whole, found
  // on the two pages that print it, and marked where it is printed.
  await browser.evaluate("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', metaKey: true, ctrlKey: true, bubbles: true })); return true;");
  await browser.waitFor("document.querySelector('.search-pop input')", { what: 'the search field' });
  await browser.evaluate(`
    const input = document.querySelector('.search-pop input');
    input.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'marked pole');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return true;`);
  if (ownText) {
    await pause(3000);
  } else {
    await browser.waitFor("document.querySelector('.pdf-page[data-page=\"1\"] .search-highlight') && /\\d+ \\/ 2/.test(document.querySelector('.search-count')?.textContent || '')",
      { timeout: 30_000, what: '"marked pole" found on pages 1 and 3' });
    const marked = find('marked');
    const pole = find('pole');
    const want = { from: await onScreen(1, marked.word[1], marked.line.box[1]), to: await onScreen(1, pole.word[2], marked.line.box[3]) };
    const got = await browser.evaluate(`
      const boxes = [...document.querySelectorAll('.pdf-page[data-page="1"] .search-highlight')].map((h) => h.getBoundingClientRect());
      return { left: Math.min(...boxes.map((b) => b.left)), right: Math.max(...boxes.map((b) => b.right)),
               top: Math.min(...boxes.map((b) => b.top)), bottom: Math.max(...boxes.map((b) => b.bottom)) };`);
    check('the match is marked where the words are printed',
      Math.abs(got.left - want.from.x) < 4 && Math.abs(got.right - want.to.x) < 4 && got.top < want.from.y + 3 && got.bottom > want.to.y - 3,
      JSON.stringify({ got, want }));
  }
  await pause(400);
  await shoot('search');

  if (!ownText) {
    // A page the scanner read nothing on has words all the same.
    await show(2);
    await laid(2);
    const second = await wordsOn(2);
    check('a scan with no text of its own has the better words', second.includes('torn apart within a furlong of the fire') && second.includes('[2] B. Author and C. Writer.'), second.slice(0, 200));

    // A page printed sideways: its words lie along the print, reading up.
    await show(3);
    await laid(3);
    const title = scan.lines[0][0];
    const word = title.words.find((w) => w[0] === 'Lingering');
    // Turned left: along the upright page is up the sheet.
    const corner = await onScreen(3, title.box[1], 1 - word[2]);
    const other = await onScreen(3, title.box[3], 1 - word[1]);
    const sideways = await browser.evaluate(`
      const span = [...document.querySelectorAll('.pdf-page[data-page="3"] .textLayer > span')].find((s) => s.textContent === 'Lingering');
      if (!span) return null;
      const b = span.getBoundingClientRect();
      return { left: b.left, right: b.right, top: b.top, bottom: b.bottom };`);
    check('a sideways page\'s words lie on its print',
      sideways && sideways.bottom - sideways.top > 2 * (sideways.right - sideways.left)
        && Math.abs(sideways.top - corner.y) < 6 && Math.abs(sideways.bottom - other.y) < 6
        && sideways.left < other.x && sideways.right > corner.x,
      JSON.stringify({ sideways, corner, other }));
    // And search marks them there: the second place the phrase is printed.
    await browser.evaluate(`
      const input = document.querySelector('.search-pop input');
      input.focus();
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      return true;`);
    await browser.waitFor("document.querySelector('.pdf-page[data-page=\"3\"] .search-highlight-active')", { what: 'the match on the sideways page' });
    const mark = await browser.evaluate(`
      const b = document.querySelector('.pdf-page[data-page="3"] .search-highlight-active').getBoundingClientRect();
      return { width: b.width, height: b.height };`);
    check('a match on a sideways page is marked along its print', mark.height > 2 * mark.width, JSON.stringify(mark));
    await pause(500);
    await shoot('sideways');
  }

  await checks.settle();
} finally {
  await browser.stop();
  await server?.close();
  await rm(work, { recursive: true, force: true });
}
if (checks.failures) process.exit(1);
