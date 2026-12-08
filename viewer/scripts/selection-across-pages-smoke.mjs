import { writeFile } from 'node:fs/promises';
import { Browser, checker } from '../../scripts/share-e2e/cdp.mjs';
import { PAPER, viewerServer } from './fixtures/projectViewer.mjs';

// A selection dragged from one page onto the next follows the pointer while
// the button is still down: over the gap between the pages, and over the
// next page's margin, it holds what it had, and on the next page's words it
// reaches the word under the pointer — never the whole of that page.
// Driven with real mouse events, and looked at before the release.
//
//   node scripts/selection-across-pages-smoke.mjs
//   PAPOL_SHOTS=dir node scripts/selection-across-pages-smoke.mjs   (keeps screenshots)
const shots = process.env.PAPOL_SHOTS;
const server = await viewerServer();
const browser = new Browser();
const checks = checker(browser);
const { check } = checks;

const mouse = (type, { x, y }, buttons = 1) => browser.send('Input.dispatchMouseEvent', {
  type, x, y, button: buttons || type !== 'mouseMoved' ? 'left' : 'none', buttons, clickCount: 1, pointerType: 'mouse',
});
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const drag = async (from, to, steps = 8) => {
  for (let step = 1; step <= steps; step += 1) {
    await mouse('mouseMoved', { x: from.x + (to.x - from.x) * (step / steps), y: from.y + (to.y - from.y) * (step / steps) });
    await pause(20);
  }
  await pause(250);
};
// A screenshot, with a ring where the pointer is and what it is doing.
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
// What is selected, and how much of page 2 the band painted for it covers.
const seen = () => browser.evaluate(`
  const selection = getSelection();
  const page = document.querySelector('.pdf-page[data-page="2"]');
  const box = page.getBoundingClientRect();
  let low = box.top;
  for (const band of page.querySelectorAll('.text-selection-highlight path')) {
    low = Math.max(low, band.getBoundingClientRect().bottom);
  }
  const range = selection.rangeCount ? selection.getRangeAt(0) : null;
  const spans = [...page.querySelectorAll('.textLayer span')].filter((s) => s.textContent.trim());
  return {
    collapsed: selection.isCollapsed,
    page2Spans: spans.length,
    page2Selected: range && !range.collapsed ? spans.filter((s) => range.intersectsNode(s)).length : 0,
    // How far down page 2 the painted selection reaches, as a share of the page.
    page2Painted: (low - box.top) / box.height,
    text: selection.toString().length,
    // What the selection holds besides words that a browser may shade: a
    // page's drawing (WebKit tints a selected canvas whole) and its number.
    shaded: range ? [...document.querySelectorAll('.pdf-page canvas, .pdf-page img, .page-number')]
      .filter((el) => range.intersectsNode(el) && getComputedStyle(el).userSelect !== 'none')
      .map((el) => el.className || el.tagName.toLowerCase()) : [],
  };`);

try {
  await server.listen();
  await browser.start();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: shots ? 2 : 1, mobile: false, width: 1280, height: 860 });
  await browser.navigate(`${origin}/viewer/?pdf=${PAPER}`);
  await browser.waitFor(`document.querySelector('.pdf-page[data-page="1"] .textLayer span') && document.querySelector('.pdf-page[data-page="2"] .textLayer span')`,
    { timeout: 60_000, what: 'pages 1 and 2 and their text' });
  await pause(800);
  // The foot of page 1 and the head of page 2, both in view.
  await browser.evaluate(`
    const page = document.querySelector('.pdf-page[data-page="2"]');
    const scroller = document.querySelector('.pages');
    scroller.scrollTop += page.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 330;
    return true;`);
  await pause(1200);
  await browser.waitFor(`document.querySelector('.pdf-page[data-page="2"] .textLayer span')`, { timeout: 30_000, what: 'page 2 text after scrolling' });

  const at = await browser.evaluate(`
    const box = (el) => el.getBoundingClientRect();
    const one = document.querySelector('.pdf-page[data-page="1"]');
    const two = document.querySelector('.pdf-page[data-page="2"]');
    const words = (page) => [...page.querySelectorAll('.textLayer span')]
      .filter((s) => s.textContent.trim().length > 20).map(box).filter((b) => b.width > 0);
    // A line of the body of page 1 that is on screen, and the third line of page 2.
    const scroller = box(document.querySelector('.pages'));
    const from = words(one).filter((b) => b.top > scroller.top + 40 && b.bottom < box(one).bottom - 60)
      .sort((a, b) => a.top - b.top)[0];
    const lines = words(two).sort((a, b) => a.top - b.top);
    const to = lines[2];
    return {
      start: { x: from.left + from.width * 0.3, y: from.top + from.height / 2 },
      gap: { x: from.left + from.width * 0.5, y: (box(one).bottom + box(two).top) / 2 },
      margin: { x: from.left + from.width * 0.5, y: box(two).top + (lines[0].top - box(two).top) / 2 },
      end: { x: to.left + to.width * 0.5, y: to.top + to.height / 2 },
      endLine: (to.bottom - box(two).top) / box(two).height,
    };`);

  await mouse('mouseMoved', at.start, 0);
  await mouse('mousePressed', at.start);
  await drag(at.start, { x: at.gap.x, y: at.start.y + 30 });
  const within = await seen();
  check('a drag within page 1 selects none of page 2', !within.collapsed && within.page2Selected === 0, JSON.stringify(within));

  await drag({ x: at.gap.x, y: at.start.y + 30 }, at.gap);
  let now = await seen();
  await shoot('gap', at.gap, 'dragging, between the pages');
  check('over the gap between the pages, page 2 is not selected', now.page2Selected === 0 && now.page2Painted < 0.01, JSON.stringify(now));

  await drag(at.gap, at.margin, 4);
  now = await seen();
  await shoot('margin', at.margin, 'dragging, on the next page\'s margin');
  check('over the top margin of page 2, no more than its first lines are', now.page2Selected <= 3 && now.page2Painted < 0.15, JSON.stringify(now));

  await drag(at.margin, at.end);
  now = await seen();
  await shoot('words', at.end, 'dragging, on the next page\'s words');
  check('on the words of page 2, the selection reaches the pointer', now.page2Selected > 0, JSON.stringify(now));
  check('and nothing but words can be shaded: not the page\'s drawing, not its number', now.shaded.length === 0, JSON.stringify(now.shaded));
  check('and stops there', now.page2Painted <= at.endLine + 0.01 && now.page2Selected < now.page2Spans / 2,
    JSON.stringify({ ...now, endLine: at.endLine }));

  // Between two words of page 2: still only as far as the pointer.
  const between = { x: at.end.x, y: at.end.y + 9 };
  await drag(at.end, between, 3);
  now = await seen();
  check('between two lines of page 2, it still stops at the pointer', now.page2Painted <= at.endLine + 0.04 && now.page2Selected < now.page2Spans / 2,
    JSON.stringify({ ...now, endLine: at.endLine }));

  await mouse('mouseReleased', between, 0);
  await pause(300);
  const after = await seen();
  await shoot('released', between, 'released');
  check('the release keeps what the drag showed', Math.abs(after.page2Painted - now.page2Painted) < 0.02, JSON.stringify({ before: now, after }));
} catch (error) {
  check('the smoke ran to its end', false, error?.stack || String(error));
} finally {
  await checks.settle();
  await browser.stop();
  await server.close();
}
if (checks.failures) {
  console.error(`\n${checks.failures} check(s) failed`);
  process.exit(1);
}
console.log('\nselection across pages: ok');
