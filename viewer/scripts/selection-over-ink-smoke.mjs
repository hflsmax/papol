import { writeFile } from 'node:fs/promises';
import { Browser, checker } from '../../scripts/share-e2e/cdp.mjs';
import { PAPER, viewerServer } from './fixtures/projectViewer.mjs';

// A drag that is selecting words goes on selecting them over paint. The
// handle on a stroke is something to take hold of with a free pointer; under
// one that is already selecting it must not be there at all, or the pointer
// turns to a hand and the selection stops following it.
// Driven with real mouse events: a press on a word above the fixture's
// paint, a drag down onto the paint, and a release.
//
//   node scripts/selection-over-ink-smoke.mjs
//   PAPOL_SHOTS=dir node scripts/selection-over-ink-smoke.mjs   (keeps screenshots)
const shots = process.env.PAPOL_SHOTS;
const server = await viewerServer();
const browser = new Browser();
const checks = checker(browser);
const { check } = checks;

const mouse = (type, { x, y }, buttons = 1) => browser.send('Input.dispatchMouseEvent', {
  type, x, y, button: buttons || type !== 'mouseMoved' ? 'left' : 'none', buttons, clickCount: 1, pointerType: 'mouse',
});
// A screenshot, with a ring where the pointer is, the cursor it wears, and
// what it is doing: a screenshot does not show the pointer itself.
const shoot = async (name, at, label) => {
  if (!shots) return;
  await browser.evaluate(`const r = document.createElement('i'); r.id = 'smoke-ring';
    r.style.cssText = 'position:fixed;z-index:99999;pointer-events:none;width:28px;height:28px;border:2px dashed #d33;border-radius:50%;left:${at.x - 16}px;top:${at.y - 16}px';
    const t = document.createElement('b'); t.id = 'smoke-label'; t.textContent = ${JSON.stringify(label)};
    t.style.cssText = 'position:fixed;z-index:99999;pointer-events:none;font:600 13px system-ui;color:#fff;background:#d33;padding:2px 6px;border-radius:4px;left:${at.x + 18}px;top:${at.y + 12}px';
    document.body.append(r, t);
    return true;`);
  const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
  await browser.evaluate("document.getElementById('smoke-ring')?.remove(); document.getElementById('smoke-label')?.remove(); return true;");
  await writeFile(`${shots}/${name}.png`, Buffer.from(data, 'base64'));
};
// What is under the pointer, the cursor it wears there, and what is selected.
const seen = ({ x, y }) => browser.evaluate(`
  const under = document.elementFromPoint(${x}, ${y});
  return {
    under: under?.getAttribute('class') || under?.tagName,
    cursor: under ? getComputedStyle(under).cursor : null,
    selected: getSelection().toString().replace(/\\s+/g, ' ').trim().slice(0, 400),
  };`);

try {
  await server.listen();
  await browser.start();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: shots ? 2 : 1, mobile: false, width: 1280, height: 860 });
  await browser.navigate(`${origin}/viewer/?pdf=${PAPER}`);
  await browser.waitFor(`document.querySelector('.pdf-page[data-page="1"] canvas') && document.querySelector('.pdf-page[data-page="1"] .textLayer span') && document.querySelector('.pdf-page[data-page="1"] .ink-grab')`,
    { timeout: 60_000, what: 'page 1, its text and its paint' });
  await new Promise((r) => setTimeout(r, 800));
  await browser.evaluate(`document.querySelector('.pdf-page[data-page="1"] .ink-grab').scrollIntoView({ block: 'center' }); return true;`);
  await new Promise((r) => setTimeout(r, 400));

  // From a word some lines above the paint, down to a word under the paint.
  const at = await browser.evaluate(`
    const ink = document.querySelector('.pdf-page[data-page="1"] .ink-grab').getBoundingClientRect();
    const spans = [...document.querySelectorAll('.pdf-page[data-page="1"] .textLayer span')]
      .map((s) => ({ s, box: s.getBoundingClientRect() }))
      .filter(({ s, box }) => s.textContent.trim().length > 8 && box.width > 0);
    const middle = (box) => box.top + box.height / 2;
    const inkY = ink.top + ink.height / 2;
    const painted = spans.filter(({ box }) => Math.abs(middle(box) - inkY) < box.height
      && box.left < ink.right && box.right > ink.left)
      .sort((a, b) => Math.abs(middle(a.box) - inkY) - Math.abs(middle(b.box) - inkY))[0];
    if (!painted) return null;
    const above = spans.filter(({ box }) => middle(box) < middle(painted.box) - painted.box.height * 4)
      .sort((a, b) => middle(b.box) - middle(a.box))[0];
    if (!above) return null;
    return {
      start: { x: above.box.left + above.box.width * 0.2, y: middle(above.box) },
      end: { x: painted.box.left + painted.box.width * 0.6, y: middle(painted.box) },
      startText: above.s.textContent, endText: painted.s.textContent,
    };`);
  check('the fixture has words under its paint and words above them', !!at, JSON.stringify(at));
  if (!at) throw new Error('nothing to drag over');

  let now;
  await mouse('mouseMoved', at.start, 0);
  await mouse('mousePressed', at.start);
  for (let step = 1; step <= 12; step += 1) {
    await mouse('mouseMoved', {
      x: at.start.x + (at.end.x - at.start.x) * (step / 12),
      y: at.start.y + (at.end.y - at.start.y) * (step / 12),
    });
  }
  await new Promise((r) => setTimeout(r, 250));
  now = await seen(at.end);
  check('a selecting pointer over paint is over the words, not the handle', now.under !== 'ink-grab', JSON.stringify(now));
  check('and is not a hand', now.cursor !== 'grab' && now.cursor !== 'grabbing', JSON.stringify(now));
  // The first half of the painted line's words are behind the pointer.
  const reached = at.endText.trim().slice(0, 6);
  check('and the selection has followed it onto the painted line', now.selected.includes(reached), JSON.stringify({ reached, ...now }));
  // Over the handle the browser finds no word, and the selection leaps to
  // the end of the page.
  check('and has stopped there, not leapt down the page', !now.selected.includes('Abstract'), JSON.stringify({ length: now.selected.length }));
  await shoot('selecting-over-paint', at.end, `still dragging — cursor: ${now.cursor}`);

  await mouse('mouseReleased', at.end, 0);
  await new Promise((r) => setTimeout(r, 300));
  // Released, the app keeps the selection as its own and offers its bar.
  const after = await browser.evaluate(`
    const bar = document.querySelector('.selection-actions:not(.ink-actions)');
    return { bar: !!bar && getComputedStyle(bar).visibility === 'visible', handles: !document.documentElement.classList.contains('selecting-text') };`);
  check('released, the selection has its bar', after.bar, JSON.stringify(after));
  check('and the handles are back', after.handles, JSON.stringify(after));
  check('and no paint was picked up by it', !(await browser.evaluate("return !!document.querySelector('.ink-layer g.selected, .ink-layer g.carrying');")), '');

  // Let go, the paint can be taken hold of again.
  await mouse('mouseMoved', { x: at.end.x + 3, y: at.end.y }, 0);
  now = await seen({ x: at.end.x + 3, y: at.end.y });
  check('and a free pointer takes hold of paint again', now.under === 'ink-grab' && now.cursor === 'grab', JSON.stringify(now));
  await checks.settle();
} finally {
  await browser.stop();
  await server.close();
}
if (checks.failures) process.exit(1);
