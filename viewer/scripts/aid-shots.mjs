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
const { PAPER, SHARE, viewerServer } = await import('./fixtures/projectViewer.mjs');

const settled = "document.fonts.ready.then(() => new Promise((done) => setTimeout(done, 900)))";
const wide = { width: 1440, height: 900 };
const phone = { width: 390, height: 844 };
const ready = "document.querySelector('.pdf-page[data-page=\"1\"] canvas') && document.querySelector('.pdf-page[data-page=\"1\"] .textLayer span')"
  + (['none', 'off', 'nook'].includes(process.env.PAPOL_FIXTURE_AIDS) ? '' : " && document.querySelector('.aid-layer')");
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
// The pointer the page asks for at a point (its computed cursor), drawn
// there and named, and the picture cut to the lines around it.
const POINTERS = {
  pointer: { svg: "<path d='M9 2.5a1.8 1.8 0 0 1 3.6 0V11l1-.1V9.6a1.7 1.7 0 0 1 3.4 0v1.6l.7-.1a1.7 1.7 0 0 1 3.1 1v.9a1.6 1.6 0 0 1 2.9.9v5.2c0 4.2-2.7 7.4-7 7.4h-2.200c-2.6 0-4.2-1.1-5.6-3.200L4.2 16.500a1.8 1.8 0 0 1 2.9-2.100L9 16.300z' fill='#fff' stroke='#111' stroke-width='1.4' stroke-linejoin='round'/>", x: 10.8, y: 1 },
  text: { svg: "<path d='M9 3.500c2 0 3.3.7 4 2 .7-1.3 2-2 4-2M9 24.500c2 0 3.3-.7 4-2 .7 1.3 2 2 4 2M13 5.500v17' fill='none' stroke='#fff' stroke-width='3.6' stroke-linecap='round'/><path d='M9 3.500c2 0 3.3.7 4 2 .7-1.3 2-2 4-2M9 24.500c2 0 3.3-.7 4-2 .7 1.3 2 2 4 2M13 5.500v17' fill='none' stroke='#111' stroke-width='1.5' stroke-linecap='round'/>", x: 13, y: 14 },
  default: { svg: "<path d='M5 2v19l4.6-4.3 3.1 7.1 2.9-1.3-3.1-6.900H19z' fill='#fff' stroke='#111' stroke-width='1.4' stroke-linejoin='round'/>", x: 5, y: 2 },
};
const drawPointer = (at) => `
  const asked = getComputedStyle(document.elementFromPoint(${at.x}, ${at.y})).cursor;
  const pointers = ${JSON.stringify(POINTERS)};
  const one = pointers[asked] || pointers.default;
  const drawn = document.createElement('div');
  drawn.style.cssText = 'position:fixed;z-index:99999;pointer-events:none;left:' + (${at.x} - one.x) + 'px;top:' + (${at.y} - one.y) + 'px;width:28px;height:28px';
  drawn.innerHTML = "<svg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 28 28'>" + one.svg + '</svg>';
  const label = document.createElement('div');
  label.style.cssText = 'position:fixed;z-index:99999;pointer-events:none;left:' + (${at.x} + 22) + 'px;top:' + (${at.y} + 20) + 'px;padding:2px 7px;border-radius:4px;background:#111;color:#fff;font:600 12px/1.5 ui-monospace,Menlo,monospace';
  label.textContent = 'cursor: ' + asked;
  document.body.append(drawn, label);
  return asked;`;

// The middle of the first thing a selector finds, once it is on screen.
const middleOf = (selector) => `
  const found = document.querySelector(${JSON.stringify(selector)});
  if (!found) return null;
  found.scrollIntoView({ block: 'center' });
  return new Promise((done) => setTimeout(() => {
    const box = found.getBoundingClientRect();
    done({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
  }, 900));`;

const SHOTS = {
  // Glosses dotted, contexts tinted, and no name marked.
  page: {},
  // A gloss's word under the pointer, and pressed on a phone: its note.
  gloss: { hover: ['stags', 0], settled: '.aid-note' },
  'gloss-long': { hover: ['high color', 0], settled: '.aid-note' },
  // Further down the page, where the glosses are of plain vocabulary and
  // of expressions; and an expression under the pointer: its note.
  'gloss-many': { hover: ['looked across', 0], story: 'off', bare: true },
  'gloss-expression': { hover: ['stuck with', 0], settled: '.aid-note', story: 'off', bare: true },
  'gloss-dark': { hover: ['stags', 0], settled: '.aid-note', dark: true },
  'gloss-phone': { press: ['stags', 0], settled: '.aid-note', size: phone },
  'gloss-long-phone': { press: ['high color', 0], settled: '.aid-note', size: phone },
  // A name pressed: who that is.
  who: { press: ['Bernice', 1], settled: '.aid-note' },
  'who-title': { press: ['Harvey', 2], settled: '.aid-note' },
  'who-dark': { press: ['Warren', 1], settled: '.aid-note', dark: true },
  'who-phone': { press: ['Otis', 0], settled: '.aid-note', size: phone },
  // The pointer over a name, and over a plain word beside it: a hand
  // over the name, which says it can be pressed. A screenshot has no
  // pointer in it, so the one the page asks for there is drawn in.
  hover: { hover: ['Bernice', 1], pointer: true },
  'hover-plain': { hover: ['young men', 0], pointer: true },
  // A context pressed: its card opens in the page, right under the line the phrase ends on.
  'card-long': { press: ['Saturday night', 0], settled: '.aid-card' },
  'card-long-phone': { press: ['Saturday night', 0], settled: '.aid-card', size: phone },
  card: { press: ['four times', 0], settled: '.aid-card' },
  // The card open, then a click on plain words elsewhere: it is closed.
  'card-click-away': { press: ['four times', 0], settled: '.aid-card', away: ['young men', 0], gone: '.aid-card' },
  // The card open, then Escape: it is closed, and its phrase wears no ring.
  'card-escape': { press: ['four times', 0], settled: '.aid-card', key: 'Escape', gone: '.aid-card' },
  // A later passage leaning on the same custom: not tinted, and a press
  // on it opens nothing, since the card was read where it first mattered.
  'card-once': { press: ['all evening', 0] },
  // Only the characters shown: the page as it was printed, and a name still answers.
  'gear-characters': { kinds: 'characters', then: "document.querySelector('.navigator-gear').click(); return true;", settled: '.navigator-aids' },
  'gear-no-characters': { kinds: 'glosses,cards', then: "document.querySelector('.navigator-gear').click(); return true;", settled: '.navigator-aids' },
  gear: { then: "document.querySelector('.navigator-gear').click(); return true;", settled: '.navigator-aids' },
  // The story map (storyMap.js), on: the story's parts along the bar in
  // their colours, with a mark at each turning point and coming-in; each
  // page wearing its part's colour, a part's number in the left margin
  // where it begins and a pointer in the right at each turning point.
  story: {},
  'story-dark': { dark: true },
  // Off, as it is until the reader ticks it: the bar and the page as they are without it.
  'story-off': { story: 'off' },
  'story-off-gear': { story: 'off', then: "document.querySelector('.navigator-gear').click(); return true;", settled: '.navigator-aids' },
  'story-off-phone': { story: 'off', size: phone },
  // A pointer and a number rested on: what each is.
  'story-turn': { point: '.pdf-page[data-page="1"] .story-pin.is-turn', settled: '.story-pin.is-turn' },
  'story-part': { point: '.pdf-page[data-page="1"] .story-band', settled: '.story-band' },
  // A part on the bar under the pointer: its name.
  'story-bar': { point: '.navigator-seg.story[data-colour="4"]', settled: '.navigator-seg.story' },
  'story-gear': { then: "document.querySelector('.navigator-gear').click(); return true;", settled: '.navigator-aids' },
  'story-phone': { size: phone },
  // A reader's first paper with aids: the gear's choices open by
  // themselves, and a card beside their Aids section points at it; with
  // the bar put away, the bar comes down for it; and once the reader has
  // been told, the paper opens as any other does.
  point: { story: 'off', tip: true, settled: '.aids-tip' },
  'point-dark': { story: 'off', tip: true, settled: '.aids-tip', dark: true },
  'point-bar-away': { story: 'off', tip: true, settled: '.aids-tip', barAway: true },
  'point-told': { story: 'off' },
  // Someone's reading opened by its share link: the paper's aids are on
  // the pages as they are for a reader who keeps it.
  shared: { shared: true, story: 'off' },
  'shared-gloss': { shared: true, story: 'off', hover: ['stags', 0], settled: '.aid-note' },
  'shared-gear': { shared: true, story: 'off', then: "document.querySelector('.navigator-gear').click(); return true;", settled: '.navigator-section' },
  // Last: where the reader was is kept, and the next opening would begin there.
  // Further on, where one part ends and the next begins in the middle of a page.
  'story-change': { before: "document.querySelector('.pdf-page[data-page=\"4\"]').scrollIntoView({ block: 'center' }); return new Promise((done) => setTimeout(done, 1500));" },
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
  const own = `/viewer/?pdf=${PAPER}`;
  await mkdir(outDir, { recursive: true });
  for (const name of names) {
    const shot = SHOTS[name];
    const path = shot.shared ? `/viewer/?share=${SHARE}` : own;
    const size = shot.size || wide;
    await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 2, mobile: size === phone, ...size });
    await browser.navigate(origin + path);
    await browser.evaluate(`
      localStorage.setItem('papol_learn_dark_pages', 'seen');
      // The aids' card waits for the project's, which the fixture's paper would show first.
      ${shot.tip ? "localStorage.removeItem('papol_learn_reading_aids'); localStorage.setItem('papol_learn_project_view', 'seen');" : "localStorage.setItem('papol_learn_reading_aids', 'seen'); localStorage.removeItem('papol_learn_project_view');"}
      ${shot.barAway ? "localStorage.setItem('papol_viewer_bar', 'hidden');" : "localStorage.removeItem('papol_viewer_bar');"}
      localStorage.removeItem('papol_reading_aids');
      localStorage.removeItem('papol_reading_aid_kinds');
      ${shot.story === 'off' ? "localStorage.removeItem('papol_story_map');" : "localStorage.setItem('papol_story_map', 'on');"}
      ${shot.kinds ? `localStorage.setItem('papol_reading_aid_kinds', '${shot.kinds}');` : ''}
      ${shot.dark ? "localStorage.setItem('papol_theme', 'dark')" : "localStorage.removeItem('papol_theme')"};
      return true;`);
    await browser.navigate(origin + path);
    await browser.waitFor(process.env.AID_SHOTS_BEFORE === '1' && shot.shared ? ready.replace(" && document.querySelector('.aid-layer')", '') : ready, { timeout: 60_000, what: `${name} to be ready` });
    await browser.evaluate(`return ${settled};`);
    // A tip of the bar's would stand over the right margin, where the story's pointers are.
    if (name.startsWith('story') || shot.bare) await browser.evaluate("document.querySelectorAll('.learn-papol .learn-papol-close').forEach((close) => close.click()); return true;");
    if (shot.before) await browser.evaluate(shot.before);
    if (shot.then) await browser.evaluate(shot.then);
    for (const [kind, type] of [['hover', ['mouseMoved']], ['press', ['mouseMoved', 'mousePressed', 'mouseReleased']]]) {
      if (!shot[kind]) continue;
      const at = await browser.evaluate(where(...shot[kind]));
      if (!at) throw new Error(`${name}: the page does not print "${shot[kind][0]}"`);
      for (const each of type) {
        await browser.send('Input.dispatchMouseEvent', { type: each, x: at.x, y: at.y, button: each === 'mouseMoved' ? 'none' : 'left', clickCount: each === 'mouseMoved' ? 0 : 1 });
      }
    }
    if (shot.point) {
      await browser.waitFor(`document.querySelector('${shot.settled}')`, { what: `${name} to draw the story` });
      const at = await browser.evaluate(middleOf(shot.point));
      if (!at) throw new Error(`${name}: nothing matches ${shot.point}`);
      await browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y, button: 'none', clickCount: 0 });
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
    } else if (shot.key) {
      await browser.waitFor(`document.querySelector('${shot.settled}')`, { what: `${name} to open` });
      await browser.evaluate(`return ${settled};`);
      for (const type of ['keyDown', 'keyUp']) await browser.send('Input.dispatchKeyEvent', { type, key: shot.key, code: shot.key, windowsVirtualKeyCode: 27 });
      await browser.waitFor(`!document.querySelector('${shot.gone}')`, { what: `${name} to close` });
    } else
    // AID_SHOTS_BEFORE=1: pictures of a viewer that does not answer a
    // name, for the "before" of a pull request.
    if (shot.settled && !(process.env.AID_SHOTS_BEFORE === '1' && shot.settled === '.aid-note')) {
      await browser.waitFor(`document.querySelector('${shot.settled}')`, { what: `${name} to settle` });
    }
    if (shot.after) await browser.evaluate(shot.after);
    await browser.evaluate(`return ${settled};`);
    let clip;
    if (shot.pointer) {
      const at = await browser.evaluate(where(...shot.hover));
      await browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y, button: 'none', clickCount: 0 });
      console.log(`  ${await browser.evaluate(drawPointer(at))}`);
      clip = { x: Math.max(0, at.x - 300), y: Math.max(0, at.y - 110), width: 600, height: 220, scale: 1 };
    }
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png', ...(clip ? { clip } : {}) });
    await writeFile(join(resolve(outDir), `${name}.png`), Buffer.from(data, 'base64'));
    console.log(name);
  }
} finally {
  await browser.stop?.();
  await server.close();
}
