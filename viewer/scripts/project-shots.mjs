import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Browser } from '../../scripts/share-e2e/cdp.mjs';
import { PAPER, PROJECT, viewerServer } from './fixtures/projectViewer.mjs';

// Pictures of the viewer on the fixture paper, for a pull request or a
// letter: the paper alone, whose margin shows no faces, an
// anchor dropped there, and each thing picked out with its dig; then with
// the project on: another member's anchor, its dig, their ink picked out,
// and the switch.
//
//   node scripts/project-shots.mjs <out dir> [name ...]
const settled = "document.fonts.ready.then(() => new Promise((done) => setTimeout(done, 700)))";
const wide = { width: 1440, height: 900 };
const painted = "document.querySelector('.pdf-page[data-page=\"1\"] canvas') && document.querySelector('[data-ink]')";
const on = `/viewer/?pdf=${PAPER}&project=${PROJECT}`;
const alone = `/viewer/?pdf=${PAPER}`;
// Pressing the anchor tool and then the page, at a fraction of page 1.
const drop = (x, y) => `document.querySelector('.pages').scrollTop = 0;
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', code: 'KeyA', bubbles: true }));
      setTimeout(() => {
        const page = document.querySelector('.pdf-page[data-page="1"]');
        const box = page.getBoundingClientRect();
        const at = { clientX: box.left + box.width * ${x}, clientY: box.top + box.height * ${y}, bubbles: true, button: 0, pointerId: 1, isPrimary: true };
        const target = document.elementFromPoint(at.clientX, at.clientY);
        target.dispatchEvent(new PointerEvent('pointerdown', at));
        target.dispatchEvent(new PointerEvent('pointerup', at));
        target.dispatchEvent(new MouseEvent('click', at));
      }, 300);
      return true;`;
// A press on the page, as a hand makes it — pointer events on the
// element — once the thing is brought to the middle of the view.
const pick = (selector, across = 0.5) => `
  const el = document.querySelector('${selector}');
  el.scrollIntoView({ block: 'center' });
  return new Promise((done) => setTimeout(() => {
    const box = el.getBoundingClientRect();
    const at = { clientX: box.left + box.width * ${across}, clientY: box.top + box.height / 2, bubbles: true, button: 0, pointerId: 1, isPrimary: true };
    el.dispatchEvent(new PointerEvent('pointerdown', at));
    el.dispatchEvent(new PointerEvent('pointerup', at));
    el.dispatchEvent(new MouseEvent('click', at));
    done(true);
  }, 300));`;
const SHOTS = {
  // No project on: every dig is the reader's own, so the margin shows no
  // faces.
  yours: { path: alone, ready: `${painted} && document.querySelector('.pages.with-margin')`, size: wide },
  // No project on: an anchor dropped opens the reader's dig in the margin,
  // level with it, to be written.
  'yours-place': { path: alone, ready: `${painted} && document.querySelector('.pages.with-margin')`, then: drop(0.62, 0.2), settled: '.dig-margin-card .talk-dig-new .md-field', size: wide },
  // With no room past the margin, the dig being written stands over the
  // page under its face.
  'yours-place-narrow': { path: alone, ready: `${painted} && document.querySelector('.pages.with-margin')`, then: drop(0.62, 0.2), settled: '.dig-margin-card .talk-dig-new .md-field', size: { width: 1100, height: 800 } },
  'project-on': { path: on, ready: `${painted} && document.querySelector('.project-pill.on') && document.querySelector('.dig-margin-face')`, size: wide },
  // No project on: each thing picked out, with the way to dig it.
  'yours-anchor': { path: alone, ready: `${painted} && document.querySelector('.pin')`, then: pick('.pin'), settled: '.thing-bar', size: wide },
  'yours-ink': { path: alone, ready: `${painted} && document.querySelector('[data-ink] .ink-grab')`, then: pick(`[data-ink="d1b2c3d4-0000-4000-8000-000000000002"] .ink-grab`), settled: '.ink-actions', size: wide },
  // Paint the reader has dug, picked out: its dig comes up with its bar,
  // in the margin, or on a phone, which has none, as the pin's own card.
  'yours-ink-dug': { path: alone, ready: `${painted} && document.querySelector('[data-ink] .ink-grab') && document.querySelector('.pages.with-margin')`, then: pick(`[data-ink="d1b2c3d4-0000-4000-8000-000000000001"] .ink-grab`), settled: '.ink-actions', size: wide },
  'yours-ink-dug-phone': { path: alone, ready: `${painted} && document.querySelector('[data-ink] .ink-grab')`, then: pick(`[data-ink="d1b2c3d4-0000-4000-8000-000000000001"] .ink-grab`), settled: '.ink-actions', size: { width: 390, height: 800 } },
  // With the project on, another member's dug paint brings its dig up in
  // the margin, as its face there does.
  'project-ink-dug': { path: on, ready: `${painted} && document.querySelector('[data-ink] .ink-grab') && document.querySelector('.dig-margin-face')`, then: pick(`[data-ink="d1b2c3d4-0000-4000-8000-000000000008"] .ink-grab`), settled: '.ink-actions', size: wide },
  // …and on its card the reader's own chip, dashed: pressed, it opens the
  // reader's dig on the same paint, to be written.
  'project-ink-yours': {
    path: on, ready: `${painted} && document.querySelector('[data-ink] .ink-grab') && document.querySelector('.dig-margin-face')`,
    then: `${pick(`[data-ink="d1b2c3d4-0000-4000-8000-000000000008"] .ink-grab`).replace('done(true);', "const t = setInterval(() => { const b = document.querySelector('.dig-margin-card .talk-card-yours'); if (b) { clearInterval(t); b.click(); done(true); } }, 50);")}`,
    settled: '.dig-margin-card .talk-dig-new .md-field', size: wide,
  },
  // Its face in the margin pressed: the dig opens there.
  'project-ink-face': { path: on, ready: `${painted} && document.querySelector('.dig-margin-line[data-key="d1b2c3d4-0000-4000-8000-000000000008"] .dig-margin-face')`, then: `document.querySelector('.dig-margin-line[data-key="d1b2c3d4-0000-4000-8000-000000000008"] .dig-margin-face').click(); return true;`, settled: '.dig-margin-card .talk-post', size: wide },
  // Paint pressed near its start: its bar comes up there, under the hand,
  // not at the far end of the line. A red dot marks the press.
  'yours-ink-pressed': {
    path: alone, ready: `${painted} && document.querySelector('[data-ink] .ink-grab')`,
    then: `${pick(`[data-ink="d1b2c3d4-0000-4000-8000-000000000002"] .ink-grab`, 0.2).replace('done(true);', `
      const dot = document.createElement('div');
      dot.style.cssText = 'position:fixed;z-index:99;width:10px;height:10px;margin:-5px;border-radius:50%;background:#e11;box-shadow:0 0 0 2px #fff;pointer-events:none;left:' + at.clientX + 'px;top:' + at.clientY + 'px';
      document.body.append(dot);
      done(true);`)}`,
    settled: '.ink-actions', size: wide,
  },
  // Paint nobody has dug, its spade pressed: the dig to be written opens
  // in the margin, level with the paint.
  'yours-ink-dig-new': {
    path: alone, ready: `${painted} && document.querySelector('[data-ink] .ink-grab')`,
    then: `${pick(`[data-ink="d1b2c3d4-0000-4000-8000-000000000002"] .ink-grab`).replace('done(true);', "setTimeout(() => { document.querySelector('.ink-actions .talk-pin').click(); done(true); }, 300);")}`,
    settled: '.talk-card .talk-dig-new', size: wide,
  },
  'yours-clip': { path: alone, ready: `${painted} && document.querySelector('.paper-clip canvas')`, then: pick('.paper-clip'), settled: '.clip-bar', size: wide },
  // Their face in the margin opens their dig, and only that.
  'project-dig': { path: on, ready: `${painted} && document.querySelector('.dig-margin-face')`, then: "document.querySelectorAll('.dig-margin-face')[2].click(); return true;", settled: '.dig-margin-card .talk-post', size: wide },
  // The pointer over that dig: the emoji face and Reply's bubble on the top line of the last thing said.
  'project-dig-hover': { path: on, ready: `${painted} && document.querySelector('.dig-margin-face')`, then: "document.querySelectorAll('.dig-margin-face')[2].click(); return true;", settled: '.dig-margin-card .talk-post', over: '.dig-margin-card .talk-post .talk-post-body', size: { width: 1440, height: 1100 } },
  // With no room past the margin, their dig opens over the page under its
  // face, on a white card of its own.
  'project-dig-narrow': { path: on, ready: `${painted} && document.querySelector('.dig-margin-face')`, then: "document.querySelectorAll('.dig-margin-face')[2].click(); return true;", settled: '.dig-margin-card .talk-post', size: { width: 1100, height: 800 } },
  'project-ink': { path: on, ready: `${painted} && document.querySelector('[data-ink] .ink-grab')`, then: pick(`[data-ink="d1b2c3d4-0000-4000-8000-000000000004"] .ink-grab`), settled: '.ink-actions .thing-face', size: wide },
  // A project's link to Ben's dig on his paint: the paint picked out in the
  // middle of the view with that dig open beside it.
  'project-land': { path: `${on}&annotation=d1b2c3d4-0000-4000-8000-000000000008&dig=e1b2c3d4-0000-4000-8000-000000000051`, ready: `${painted} && document.querySelector('.ink-actions')`, settled: '.dig-margin-card .talk-post', size: wide },
  // The margin, a face pressed: that dig opens beside it.
  'project-margin': { path: on, ready: `${painted} && document.querySelector('.dig-margin-face')`, then: "document.querySelectorAll('.dig-margin-face')[1].click(); return true;", settled: '.dig-margin-card .talk-post', size: wide },
  // An anchor dropped with the project on: the reader's dig there opens in
  // the margin, level with it, to be written.
  'project-place': {
    path: on, ready: `${painted} && document.querySelector('.dig-margin-face')`,
    then: drop(0.62, 0.2),
    settled: '.dig-margin-card .talk-dig-new .md-field', size: wide,
  },
  // A narrower window: the page keeps its width and the faces stay beside
  // it while there is room for one.
  'project-narrow': { path: on, ready: `${painted} && document.querySelector('.pin')`, size: { width: 1180, height: 820 } },
  // A PDF held over the page while reading: it will go to the nook's upload.
  'drop-pdf': { path: alone, ready: painted, then: "const data = new DataTransfer(); data.items.add(new File(['%PDF'], 'paper.pdf', { type: 'application/pdf' })); window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: data, cancelable: true })); return true;", settled: '.desk-file-drop-overlay', size: wide },
  // A project paper another member added, not in the reader's nook (run
  // with PAPOL_FIXTURE_NOT_KEPT=1): the project still on, its digs in the margin.
  'project-not-kept': { path: on, ready: `document.querySelector('.pdf-page[data-page="1"] canvas') && document.querySelector('.dig-margin-face')`, size: wide },
  // …and a face pressed there opens that member's dig beside the page.
  'project-not-kept-open': { path: on, ready: `document.querySelector('.pdf-page[data-page="1"] canvas') && document.querySelector('.dig-margin-face')`, then: "document.querySelectorAll('.dig-margin-face')[0].click(); return true;", settled: '.dig-margin-card', size: wide },
  // The same paper, before the fix had a project to read it in: the paper
  // alone. Ready once page one is drawn.
  'not-kept-alone': { path: on, ready: `document.querySelector('.pdf-page[data-page="1"] canvas')`, size: wide },
  // The tip under the project pill, its move pressed: the paper goes to
  // the other kind of shelf and the tip says so.
  // Its move pressed: the reader's shelves of the other kind to choose from.
  'project-tip-choose': {
    path: on, ready: `${painted} && document.querySelector('.project-visibility-tip button')`,
    then: "document.querySelector('.project-visibility-tip button').click(); return true;",
    settled: '.shelf-choices button', size: wide,
  },
  // A shelf chosen: the paper goes there and the tip says so.
  'project-tip-moved': {
    path: on, ready: `${painted} && document.querySelector('.project-visibility-tip button')`,
    then: `document.querySelector('.project-visibility-tip button').click();
      return new Promise((done) => { const t = setInterval(() => { const b = document.querySelector('.shelf-choices button'); if (b) { clearInterval(t); b.click(); done(true); } }, 50); });`,
    settled: `.project-visibility-tip:not([data-choosing])[data-shelf=${process.env.PAPOL_FIXTURE_SHELF === 'private' ? 'public' : 'private'}]`, size: wide,
  },
  'project-switch': { path: on, ready: `${painted} && document.querySelector('.project-pill.on')`, then: "document.querySelector('.project-pill').click(); return true;", settled: '.project-menu', size: wide },
};

const [outDir, ...asked] = process.argv.slice(2);
if (!outDir) {
  console.error(`usage: node scripts/project-shots.mjs <out dir> [${Object.keys(SHOTS).join(' | ')} ...]`);
  process.exit(2);
}
const names = asked.length ? asked : Object.keys(SHOTS);
const unknown = names.filter((name) => !SHOTS[name]);
if (unknown.length) throw new Error(`No such shot: ${unknown.join(', ')}`);

const server = await viewerServer();
const browser = new Browser();
try {
  await server.listen();
  await browser.start();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await mkdir(outDir, { recursive: true });
  for (const name of names) {
    const shot = SHOTS[name];
    await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 2, mobile: false, ...shot.size });
    await browser.navigate(origin + shot.path);
    await browser.waitFor(shot.ready, { timeout: 60_000, what: `${name} to be ready` });
    await browser.evaluate(`return ${settled};`);
    if (shot.then) { await browser.evaluate(shot.then); await new Promise((done) => setTimeout(done, 400)); }
    if (shot.settled) await browser.waitFor(`document.querySelector('${shot.settled}')`, { what: `${name} to settle` });
    // The pointer brought to rest over something, as a hand would.
    if (shot.over) {
      const { x, y } = await browser.evaluate(`const box = document.querySelector('${shot.over}').getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 };`);
      await browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      await new Promise((done) => setTimeout(done, 400));
    }
    await browser.evaluate(`return ${settled};`);
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
    const file = join(resolve(outDir), `${name}.png`);
    await writeFile(file, Buffer.from(data, 'base64'));
    console.log(file);
  }
} finally {
  await browser.stop();
  await server.close();
}
