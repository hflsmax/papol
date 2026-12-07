import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// A scan's PDF, downloaded from the viewer. Papol read its pages again, so
// the reader is asked which copy they want: the file as it was uploaded,
// or one with Papol's words in it (shared/ocrPdf.js). Driven on the scan
// made here (fixtures/scan.mjs), and what is checked is the file that
// lands in the downloads folder, read back by pdf.js: the better words
// are in it where they are printed, the scanner's misreadings are not, and
// the original is the upload, byte for byte.
//
//   node scripts/scan-download-smoke.mjs
//   PAPOL_SHOTS=dir node scripts/scan-download-smoke.mjs      (keeps screenshots)
//   PAPOL_SCAN_OWN_TEXT=1 PAPOL_SHOTS=dir node …               (the same paper with no better
//       words to be had: nothing is asked, and the original is what is saved)
const shots = process.env.PAPOL_SHOTS;
const ownText = process.env.PAPOL_SCAN_OWN_TEXT === '1';
const { Browser, checker } = await import('../../scripts/share-e2e/cdp.mjs');
const { scanFixture } = await import('./fixtures/scan.mjs');

const browser = new Browser();
const checks = checker(browser);
const { check } = checks;
const work = await mkdtemp(join(tmpdir(), 'papol-scan-download-'));
const downloads = join(work, 'downloads');
let server;

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const shoot = async (name) => {
  if (!shots) return;
  await mkdir(shots, { recursive: true });
  const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(shots, `${name}.png`), Buffer.from(data, 'base64'));
};
const press = (label) => browser.evaluate(`
  const button = [...document.querySelectorAll('.papol-confirm button')].find((b) => b.textContent.trim() === ${JSON.stringify(label)});
  button?.click();
  return Boolean(button);`);
// The file a download leaves, once it is whole.
const downloaded = async (name) => {
  for (let tries = 0; tries < 100; tries += 1) {
    if ((await readdir(downloads).catch(() => [])).includes(name)) return readFile(join(downloads, name));
    await pause(200);
  }
  return null;
};
// Each page's words, with where each run begins as the page is seen.
async function pagesOf(pdf) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const doc = await pdfjs.getDocument({ data: new Uint8Array(pdf), verbosity: 0 }).promise;
  const pages = [];
  for (let n = 1; n <= doc.numPages; n += 1) {
    const page = await doc.getPage(n);
    const [a, b, c, d, e, f] = page.getViewport({ scale: 1 }).transform;
    const { items } = await page.getTextContent();
    pages.push(items.filter((item) => item.str.trim()).map((item) => {
      const [x, y] = [item.transform[4], item.transform[5]];
      return { str: item.str, x: a * x + c * y + e, y: b * x + d * y + f };
    }));
  }
  return pages;
}
const said = (items) => items.map((item) => item.str).join('').replace(/\s+/g, ' ');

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
  await mkdir(downloads, { recursive: true });
  await browser.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: shots ? 2 : 1, mobile: false, width: 1280, height: 900 });
  await browser.navigate(`${origin}/viewer/?pdf=${PAPER}`);
  await browser.waitFor(
    ownText ? "document.querySelector('.pdf-page[data-page=\"1\"] canvas')" : "document.querySelector('.pdf-page[data-page=\"1\"][data-text-from=\"ocr\"] .textLayer span')",
    { timeout: 60_000, what: 'page 1' },
  );
  await browser.evaluate("[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); return true;");
  if (ownText) await pause(4000);

  // The paper's card, and the PDF link on it.
  await browser.evaluate("document.querySelector('.paper-info-button').click(); return true;");
  await browser.waitFor("[...document.querySelectorAll('.paper-info-pop a')].some((a) => a.textContent.trim() === 'PDF')", { what: 'the PDF link' });
  const pressPdf = () => browser.evaluate("[...document.querySelectorAll('.paper-info-pop a')].find((a) => a.textContent.trim() === 'PDF').click(); return true;");
  const plain = 'On the Lingering of Smoke in Still Air.pdf';
  const better = 'On the Lingering of Smoke in Still Air (Papol text).pdf';
  await pressPdf();

  if (ownText) {
    // No better words: nothing to ask, and the file is saved as it is.
    await pause(1500);
    await shoot('download');
    check('a paper Papol has no words for is not asked about', !(await browser.evaluate("return Boolean(document.querySelector('.papol-confirm'));")));
    const file = await downloaded(plain);
    check('and its PDF is saved as it was uploaded', file && Buffer.compare(file, scan.pdf) === 0);
  } else {
    await browser.waitFor("document.querySelector('.papol-confirm')", { what: 'the question' });
    await pause(300);
    await shoot('download');
    const asked = await browser.evaluate("return document.querySelector('.papol-confirm').innerText;");
    check('the reader is asked which copy', /Papol’s text/.test(asked) && /Original file/.test(asked) && /Cancel/.test(asked), asked);
    check('nothing is saved until they say', (await readdir(downloads)).length === 0);

    // Backing out saves nothing.
    await browser.evaluate("window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return true;");
    await pause(500);
    check('Escape puts the question away, and nothing is saved', !(await browser.evaluate("return Boolean(document.querySelector('.papol-confirm'));")) && (await readdir(downloads)).length === 0);

    // The original: the upload, byte for byte.
    await pressPdf();
    await browser.waitFor("document.querySelector('.papol-confirm')", { what: 'the question again' });
    await press('Original file');
    const original = await downloaded(plain);
    check('the original is the file as it was uploaded', original && Buffer.compare(original, scan.pdf) === 0);

    // The copy with Papol's words.
    await pressPdf();
    await browser.waitFor("document.querySelector('.papol-confirm')", { what: 'the question a third time' });
    await press('With Papol’s text');
    const made = await downloaded(better);
    check('the copy with Papol\'s words is saved under a name of its own', Boolean(made));
    if (made) {
      const [was, is] = [await pagesOf(scan.pdf), await pagesOf(made)];
      check('the scanner had misread page 1', /Smokc|riscs|fr0m|tbc/.test(said(was[0])), said(was[0]).slice(0, 160));
      check('page 1 now reads as it is printed', said(is[0]).includes('On the Lingering of Smoke in Still Air') && said(is[0]).includes('a lantern and a marked pole'), said(is[0]).slice(0, 200));
      check('with none of the scanner\'s words left', !/Smokc|riscs|fr0m|tbc/.test(said(is[0])) && !made.toString('latin1').includes('Smokc'), said(is[0]).slice(0, 200));
      check('a page the scanner read nothing on has words', was[1].length === 0 && said(is[1]).includes('torn apart within a furlong of the fire'), said(is[1]).slice(0, 160));
      check('and so has the page printed sideways', was[2].length === 0 && said(is[2]).includes('a lantern and a marked pole'), said(is[2]).slice(0, 160));
      // A line is where its ink is, by Google's box round it: the line
      // "lingers" is printed in (pdf.js gives a line's words as one run).
      const line = scan.lines[0].find((l) => l.words.some((w) => w[0] === 'lingers'));
      const run = is[0].find((item) => item.y > line.box[1] * 792 && item.y < line.box[3] * 792 + 1);
      check('a line is where it is printed',
        run && run.str.startsWith(line.words[0][0]) && Math.abs(run.x - line.words[0][1] * 612) < 1,
        JSON.stringify({ run, box: line.box, from: line.words[0][1] * 612 }));
      if (shots) await writeFile(join(shots, 'with-papol-text.pdf'), made);
    }
  }
  await checks.settle();
} finally {
  await browser.stop();
  await server?.close();
  await rm(work, { recursive: true, force: true });
}
if (checks.failures) process.exit(1);
