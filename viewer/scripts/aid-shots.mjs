import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Pictures of a story with its reading aids, for a pull request: the page
// as it stands, a gloss's word, and a character's name pressed, which
// says who that is though nothing marks the name.
//
//   node scripts/aid-shots.mjs <out dir> [name ...]
const fixture = (name) => fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url));
process.env.PAPOL_FIXTURE_PDF ||= fixture('story.pdf');
process.env.PAPOL_FIXTURE_AIDS ||= fixture('story.aids.json');
process.env.PAPOL_FIXTURE_TITLE ||= 'The Saturday Dance';
process.env.PAPOL_FIXTURE_BARE ||= '1';
const { Browser } = await import('../../scripts/share-e2e/cdp.mjs');
const { PAPER, viewerServer } = await import('./fixtures/projectViewer.mjs');

const settled = "document.fonts.ready.then(() => new Promise((done) => setTimeout(done, 900)))";
const wide = { width: 1440, height: 900 };
const phone = { width: 390, height: 844 };
const ready = "document.querySelector('.pdf-page[data-page=\"1\"] canvas') && document.querySelector('.pdf-page[data-page=\"1\"] .textLayer span') && document.querySelector('.aid-layer')";
// Where the page prints some words, the nth time: the middle of them.
const where = (words, nth = 0) => `
  const walker = document.createTreeWalker(document.querySelector('.pdf-page[data-page="1"] .textLayer'), NodeFilter.SHOW_TEXT);
  let seen = 0;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    for (let at = node.data.indexOf(${JSON.stringify(words)}); at >= 0; at = node.data.indexOf(${JSON.stringify(words)}, at + 1)) {
      if (seen++ !== ${nth}) continue;
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + ${JSON.stringify(words)}.length);
      node.parentElement.scrollIntoView({ block: 'center' });
      return new Promise((done) => setTimeout(() => {
        const box = range.getBoundingClientRect();
        done({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
      }, 1200));
    }
  }
  return null;`;
const SHOTS = {
  // Glosses dotted, contexts tinted, and no name marked.
  page: {},
  // A gloss's word under the pointer, and pressed on a phone: its note.
  gloss: { hover: ['stags', 0], settled: '.aid-note' },
  'gloss-long': { hover: ['high color', 0], settled: '.aid-note' },
  'gloss-dark': { hover: ['stags', 0], settled: '.aid-note', dark: true },
  'gloss-phone': { press: ['stags', 0], settled: '.aid-note', size: phone },
  'gloss-long-phone': { press: ['high color', 0], settled: '.aid-note', size: phone },
  // A name pressed: who that is.
  who: { press: ['Bernice', 1], settled: '.aid-note' },
  'who-title': { press: ['Harvey', 2], settled: '.aid-note' },
  'who-dark': { press: ['Warren', 1], settled: '.aid-note', dark: true },
  'who-phone': { press: ['Otis', 0], settled: '.aid-note', size: phone },
  // The pointer over a name: nothing says it can be pressed.
  hover: { hover: ['Bernice', 1] },
  // A context pressed: its card opens in the page, right under the line the phrase ends on.
  'card-long': { press: ['Saturday night', 0], settled: '.aid-card' },
  'card-long-phone': { press: ['Saturday night', 0], settled: '.aid-card', size: phone },
  card: { press: ['four times', 0], settled: '.aid-card' },
  // The card open, then a click on plain words elsewhere: it is closed.
  'card-click-away': { press: ['four times', 0], settled: '.aid-card', away: ['young men', 0], gone: '.aid-card' },
  // A later passage leaning on the same custom: not tinted, and a press
  // on it opens nothing, since the card was read where it first mattered.
  'card-once': { press: ['all evening', 0] },
  // Only the characters shown: the page as it was printed, and a name still answers.
  'gear-characters': { kinds: 'characters', then: "document.querySelector('.navigator-gear').click(); return true;", settled: '.navigator-aids' },
  'gear-no-characters': { kinds: 'glosses,cards', then: "document.querySelector('.navigator-gear').click(); return true;", settled: '.navigator-aids' },
  gear: { then: "document.querySelector('.navigator-gear').click(); return true;", settled: '.navigator-aids' },
};

const [outDir, ...asked] = process.argv.slice(2);
if (!outDir) {
  console.error(`usage: node scripts/aid-shots.mjs <out dir> [${Object.keys(SHOTS).join(' | ')} ...]`);
  process.exit(2);
}
const names = asked.length ? asked : Object.keys(SHOTS);
const server = await viewerServer();
const browser = new Browser();
try {
  await server.listen();
  await browser.start();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  const path = `/viewer/?pdf=${PAPER}`;
  await mkdir(outDir, { recursive: true });
  for (const name of names) {
    const shot = SHOTS[name];
    const size = shot.size || wide;
    await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 2, mobile: size === phone, ...size });
    await browser.navigate(origin + path);
    await browser.evaluate(`
      localStorage.setItem('papol_learn_dark_pages', 'seen');
      localStorage.removeItem('papol_reading_aids');
      localStorage.removeItem('papol_reading_aid_kinds');
      ${shot.kinds ? `localStorage.setItem('papol_reading_aid_kinds', '${shot.kinds}');` : ''}
      ${shot.dark ? "localStorage.setItem('papol_theme', 'dark')" : "localStorage.removeItem('papol_theme')"};
      return true;`);
    await browser.navigate(origin + path);
    await browser.waitFor(ready, { timeout: 60_000, what: `${name} to be ready` });
    await browser.evaluate(`return ${settled};`);
    if (shot.then) await browser.evaluate(shot.then);
    for (const [kind, type] of [['hover', ['mouseMoved']], ['press', ['mouseMoved', 'mousePressed', 'mouseReleased']]]) {
      if (!shot[kind]) continue;
      const at = await browser.evaluate(where(...shot[kind]));
      if (!at) throw new Error(`${name}: the page does not print "${shot[kind][0]}"`);
      for (const each of type) {
        await browser.send('Input.dispatchMouseEvent', { type: each, x: at.x, y: at.y, button: each === 'mouseMoved' ? 'none' : 'left', clickCount: each === 'mouseMoved' ? 0 : 1 });
      }
    }
    if (shot.away) {
      await browser.waitFor(`document.querySelector('${shot.settled}')`, { what: `${name} to open` });
      await browser.evaluate(`return ${settled};`);
      const at = await browser.evaluate(where(...shot.away));
      if (!at) throw new Error(`${name}: the page does not print "${shot.away[0]}"`);
      for (const each of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
        await browser.send('Input.dispatchMouseEvent', { type: each, x: at.x, y: at.y, button: each === 'mouseMoved' ? 'none' : 'left', clickCount: each === 'mouseMoved' ? 0 : 1 });
      }
      if (process.env.AID_SHOTS_BEFORE !== '1') await browser.waitFor(`!document.querySelector('${shot.gone}')`, { what: `${name} to close` });
    } else
    // AID_SHOTS_BEFORE=1: pictures of a viewer that does not answer a
    // name, for the "before" of a pull request.
    if (shot.settled && !(process.env.AID_SHOTS_BEFORE === '1' && shot.settled === '.aid-note')) {
      await browser.waitFor(`document.querySelector('${shot.settled}')`, { what: `${name} to settle` });
    }
    await browser.evaluate(`return ${settled};`);
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
    await writeFile(join(resolve(outDir), `${name}.png`), Buffer.from(data, 'base64'));
    console.log(name);
  }
} finally {
  await browser.stop?.();
  await server.close();
}
