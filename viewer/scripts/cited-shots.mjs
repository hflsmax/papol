import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

// Pictures of a citation's card in the viewer, for a pull request: a page
// as it opens ("<name>-page"), and with the card of a citation on it open
// ("<name>-card"). The paper is whichever one PAPOL_FIXTURE_PDF names, and
// PAPOL_FIXTURE_WORKS a JSON of what looking each reference up finds, by
// the reference as printed; a reference it does not hold is answered with
// what is printed.
//
//   PAPOL_FIXTURE_PDF=<paper.pdf> PAPOL_FIXTURE_WORKS=<works.json> \
//     node scripts/cited-shots.mjs <out dir> <name> <page> [label ...]
//
// Each label is a citation as its marker says it ("Sharp 2015"), pictured
// as "<name>-card", "<name>-card-2", …; with none, the page's first. A
// page with no such marker is pictured with the pointer pressed where the
// label is printed, which is what a build that does not read it shows.
process.env.PAPOL_FIXTURE_BARE ||= '1';
const { Browser } = await import('../../scripts/share-e2e/cdp.mjs');
const { PAPER, viewerServer } = await import('./fixtures/projectViewer.mjs');

const settled = "document.fonts.ready.then(() => new Promise((done) => setTimeout(done, 900)))";
const wide = { width: 1440, height: 1000 };
const [outDir, name, page, ...labels] = process.argv.slice(2);
if (!outDir || !name || !page) {
  console.error('usage: node scripts/cited-shots.mjs <out dir> <name> <page> [label ...]');
  process.exit(2);
}

const server = await viewerServer();
const browser = new Browser();
try {
  await server.listen();
  await browser.start();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await mkdir(outDir, { recursive: true });
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 2, mobile: false, ...wide });
  const shoot = async (file) => {
    await browser.evaluate(`return ${settled};`);
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
    const to = join(resolve(outDir), `${file}.png`);
    await writeFile(to, Buffer.from(data, 'base64'));
    console.log(to);
  };
  const on = `.pdf-page[data-page="${page}"]`;
  const open = async () => {
    await browser.navigate(`${origin}/viewer/?pdf=${PAPER}&page=${page}`);
    await browser.waitFor(`document.querySelector('${on} canvas') && document.querySelector('${on} .textLayer span')`, { timeout: 90_000, what: `page ${page}` });
    // The reading comes a moment after the page: its markers, where there are any.
    await browser.waitFor(`document.querySelector('${on} button.cite')`, { timeout: 60_000, what: 'the reading' }).catch(() => {});
    // A tip the page opens with is put away: the picture is of the card.
    await browser.evaluate(`
      const tip = document.getElementById('project-view-tip-title');
      let around = tip;
      while (around && !around.querySelector('button')) around = around.parentElement;
      around?.querySelector('button')?.click();
      return true;`);
  };
  // Where to press: the middle of the marker so labelled, or of the words
  // themselves where the page has no marker.
  const spot = (label) => browser.evaluate(`
    const page = document.querySelector(${JSON.stringify(on)});
    const label = ${JSON.stringify(label ?? '')};
    const marker = [...page.querySelectorAll('button.cite')].find((b) => !label || (b.getAttribute('aria-label') || '').includes(label));
    const words = !marker && label && [...page.querySelectorAll('.textLayer span')].find((s) => s.textContent.includes(label));
    const target = marker || words;
    if (!target) return null;
    target.scrollIntoView({ block: 'center' });
    const box = target.getBoundingClientRect();
    const at = words ? (words.textContent.indexOf(label) + label.length / 2) / words.textContent.length : 0.5;
    return { x: box.left + box.width * at, y: box.top + box.height / 2, marker: Boolean(marker) };`);
  await open();
  await shoot(`${name}-page`);
  for (const [i, label] of (labels.length ? labels : [null]).entries()) {
    if (i) await open();
    const at = await spot(label);
    if (!at) throw new Error(`Page ${page} prints no ${label ?? 'citation'}`);
    await browser.evaluate(`return ${settled};`);
    const again = await spot(label);
    for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
      await browser.send('Input.dispatchMouseEvent', { type, x: again.x, y: again.y, button: type === 'mouseMoved' ? 'none' : 'left', clickCount: 1 });
    }
    if (at.marker) await browser.waitFor("document.querySelector('.ref-card .ref-title, .ref-card .ref-unmatched')", { timeout: 20_000, what: 'the card' });
    await shoot(`${name}-card${i ? `-${i + 1}` : ''}`);
  }
} finally {
  await browser.stop();
  await server.close();
}
