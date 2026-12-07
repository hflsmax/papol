import { writeFile } from 'node:fs/promises';
import { Browser, checker } from '../../scripts/share-e2e/cdp.mjs';
import { PAPER, viewerServer } from './fixtures/projectViewer.mjs';

// The selected-text bar keeps out of the way while words are being
// selected, and stands at the selection the moment the pointer lets go.
// Driven with real mouse events: a press on one word, a drag along the line
// and down to the next, and a release.
//
//   node scripts/selection-bar-smoke.mjs
//   PAPOL_SHOTS=dir node scripts/selection-bar-smoke.mjs   (keeps screenshots)
const shots = process.env.PAPOL_SHOTS;
const server = await viewerServer();
const browser = new Browser();
const checks = checker(browser);
const { check } = checks;

const mouse = (type, { x, y }, buttons = 1) => browser.send('Input.dispatchMouseEvent', {
  type, x, y, button: buttons || type !== 'mouseMoved' ? 'left' : 'none', buttons, clickCount: 1, pointerType: 'mouse',
});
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
// What a reader sees of the bar, and of the selection it belongs to.
const seen = () => browser.evaluate(`
  const bar = document.querySelector('.selection-actions');
  const box = bar?.querySelector('button')?.getBoundingClientRect();
  return {
    bar: !!bar && getComputedStyle(bar).visibility === 'visible' && !!box && box.width > 0,
    pressable: !!bar && getComputedStyle(bar).pointerEvents !== 'none',
    selected: !getSelection().isCollapsed,
  };`);

try {
  await server.listen();
  await browser.start();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 1, mobile: false, width: 1280, height: 860 });
  await browser.navigate(`${origin}/viewer/?pdf=${PAPER}`);
  await browser.waitFor(`document.querySelector('.pdf-page[data-page="1"] canvas') && document.querySelector('.pdf-page[data-page="1"] .textLayer span')`,
    { timeout: 60_000, what: 'page 1 and its text' });
  await new Promise((r) => setTimeout(r, 800));
  await browser.evaluate(`document.querySelector('.pdf-page[data-page="1"]').scrollIntoView({ block: 'start' }); return true;`);
  await new Promise((r) => setTimeout(r, 400));

  // From a word in the abstract, along its line, and down to the next line.
  const at = await browser.evaluate(`
    const spans = [...document.querySelectorAll('.pdf-page[data-page="1"] .textLayer span')];
    const find = (text) => spans.find((s) => s.textContent.includes(text)).getBoundingClientRect();
    const from = find('dominant');
    const to = find('convolutional');
    const start = { x: from.left + from.width * 0.15, y: from.top + from.height / 2 };
    return { start,
             along: { x: start.x + 180, y: start.y },
             end: { x: to.left + to.width * 0.6, y: to.top + to.height / 2 } };`);

  await mouse('mouseMoved', at.start, 0);
  await mouse('mousePressed', at.start);
  for (let step = 1; step <= 6; step += 1) {
    await mouse('mouseMoved', { x: at.start.x + (at.along.x - at.start.x) * (step / 6), y: at.start.y });
  }
  await new Promise((r) => setTimeout(r, 250));
  let now = await seen();
  check('words are selected while the pointer drags', now.selected, JSON.stringify(now));
  check('and the bar is not shown yet', !now.bar, JSON.stringify(now));
  for (let step = 1; step <= 6; step += 1) {
    await mouse('mouseMoved', {
      x: at.along.x + (at.end.x - at.along.x) * (step / 6),
      y: at.along.y + (at.end.y - at.along.y) * (step / 6),
    });
  }
  await new Promise((r) => setTimeout(r, 250));
  now = await seen();
  check('nor further into the drag', !now.bar, JSON.stringify(now));
  await shoot('selecting', at.end, 'still dragging');

  // No wait between the release and the look: the bar is there at once.
  await mouse('mouseReleased', at.end, 0);
  now = await seen();
  check('the bar shows the moment the pointer lets go', now.bar && now.pressable, JSON.stringify(now));
  await new Promise((r) => setTimeout(r, 300));
  await shoot('selected', at.end, 'released');

  // A second selection starts with the bar put away again.
  await mouse('mousePressed', at.start);
  for (let step = 1; step <= 6; step += 1) {
    await mouse('mouseMoved', { x: at.start.x + (at.along.x - at.start.x) * (step / 6), y: at.start.y });
  }
  await new Promise((r) => setTimeout(r, 250));
  now = await seen();
  check('a new drag puts the bar away until it ends', !now.bar, JSON.stringify(now));
  await mouse('mouseReleased', at.along, 0);
  now = await seen();
  check('and brings it back on release', now.bar, JSON.stringify(now));

  // Paint: the selected words are painted and the paint is picked out with
  // its bar at once; no dig opens.
  const paintAt = await browser.evaluate(`
    const button = document.querySelector('.selection-actions button[aria-label="Paint selected text"]');
    const box = button?.getBoundingClientRect();
    return box && !button.disabled ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : null;`);
  check('the bar offers Paint', !!paintAt, JSON.stringify(paintAt));
  if (paintAt) {
    const inkWas = await browser.evaluate("return document.querySelectorAll('.ink-grab').length;");
    await shoot('paint-button', paintAt, 'about to press Paint');
    await mouse('mouseMoved', paintAt, 0);
    await mouse('mousePressed', paintAt);
    await mouse('mouseReleased', paintAt, 0);
    await browser.waitFor("document.querySelector('.ink-actions .thing-bar')", { timeout: 10_000, what: 'the bar of the new paint' }).catch(() => {});
    await new Promise((r) => setTimeout(r, 400));
    const painted = await browser.evaluate(`
      return {
        ink: document.querySelectorAll('.ink-grab').length,
        bar: !!document.querySelector('.ink-actions .thing-bar'),
        remove: !!document.querySelector('.ink-actions button[aria-label="Remove paint"]'),
        card: !!document.querySelector('.talk-card'),
        selectionBar: !!document.querySelector('.selection-actions:not(.ink-actions)'),
      };`);
    check('pressing Paint paints the words', painted.ink > inkWas, JSON.stringify({ inkWas, ...painted }));
    check('and shows the paint\'s bar at once', painted.bar && painted.remove, JSON.stringify(painted));
    check('with no dig opened', !painted.card, JSON.stringify(painted));
    check('and the selection bar put away', !painted.selectionBar, JSON.stringify(painted));
    await shoot('painted', paintAt, 'pressed Paint');
    await browser.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await new Promise((r) => setTimeout(r, 300));
    const put = await browser.evaluate("return { bar: !!document.querySelector('.ink-actions'), ink: document.querySelectorAll('.ink-grab').length };");
    check('Escape puts the bar away and keeps the paint', !put.bar && put.ink === painted.ink, JSON.stringify(put));
  }

  // Other words, further down, for Dig.
  await browser.evaluate(`[...document.querySelectorAll('.pdf-page[data-page="1"] .textLayer span')]
    .find((s) => s.textContent.includes('dispensing'))?.scrollIntoView({ block: 'center' }); return true;`);
  await new Promise((r) => setTimeout(r, 400));
  const lower = await browser.evaluate(`
    const spans = [...document.querySelectorAll('.pdf-page[data-page="1"] .textLayer span')];
    const span = spans.find((s) => s.textContent.includes('dispensing'))?.getBoundingClientRect();
    return span ? { from: { x: span.left + 4, y: span.top + span.height / 2 }, to: { x: span.left + Math.min(span.width - 4, 200), y: span.top + span.height / 2 } } : null;`);
  check('there are other words to dig', !!lower);
  await mouse('mouseMoved', lower.from, 0);
  await mouse('mousePressed', lower.from);
  for (let step = 1; step <= 6; step += 1) {
    await mouse('mouseMoved', { x: lower.from.x + (lower.to.x - lower.from.x) * (step / 6), y: lower.from.y });
  }
  await mouse('mouseReleased', lower.to, 0);
  await browser.waitFor(`(() => { const b = document.querySelector('.selection-actions button[aria-label="Dig selected text"]'); return b && !b.disabled; })()`,
    { timeout: 10_000, what: 'Dig, ready' });

  // Dig: the selected words are painted, and the paint's dig opens beside
  // it, ready to be written.
  const inkBefore = await browser.evaluate("return document.querySelectorAll('.ink-grab').length;");
  const dig = await browser.evaluate(`
    const button = document.querySelector('.selection-actions button[aria-label="Dig selected text"]');
    const box = button?.getBoundingClientRect();
    return box && !button.disabled ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : null;`);
  check('the bar offers Dig', !!dig, JSON.stringify(dig));
  if (dig) {
    await mouse('mouseMoved', dig, 0);
    await mouse('mousePressed', dig);
    await mouse('mouseReleased', dig, 0);
    await browser.waitFor("document.querySelector('.talk-card')", { timeout: 10_000, what: 'the dig of the new paint' });
    await new Promise((r) => setTimeout(r, 400));
    const dug = await browser.evaluate(`
      return {
        ink: document.querySelectorAll('.ink-grab').length,
        bar: !!document.querySelector('.ink-actions .thing-bar'),
        selected: !getSelection().isCollapsed,
        selectionBar: !!document.querySelector('.selection-actions:not(.ink-actions)'),
        writing: !!document.activeElement?.closest('.talk-card') && document.activeElement.matches('[role="textbox"]'),
      };`);
    check('pressing it paints the words', dug.ink > inkBefore, JSON.stringify({ inkBefore, ...dug }));
    check('picks the paint out, with its bar', dug.bar, JSON.stringify(dug));
    check('opens its dig, ready to be written', dug.writing, JSON.stringify(dug));
    check('and the selection is put away', !dug.selected && !dug.selectionBar, JSON.stringify(dug));
    await shoot('dug', dig, 'pressed Dig');

    // Written, the dig stays where it was written.
    const cardAt = () => browser.evaluate(`
      const card = document.querySelector('.talk-card')?.getBoundingClientRect();
      return card ? { left: Math.round(card.left), bottom: Math.round(card.bottom), top: Math.round(card.top) } : null;`);
    const before = await cardAt();
    await browser.send('Input.insertText', { text: 'Why recurrent at all?' });
    await new Promise((r) => setTimeout(r, 200));
    const send = await browser.evaluate(`
      const box = [...document.querySelectorAll('.talk-card button')].find((b) => b.textContent.trim() === 'Dig' && !b.disabled)?.getBoundingClientRect();
      return box ? { x: box.left + box.width / 2, y: box.top + box.height / 2 } : null;`);
    check('the dig can be sent', !!send);
    if (send) {
      await mouse('mouseMoved', send, 0);
      await mouse('mousePressed', send);
      await mouse('mouseReleased', send, 0);
      await browser.waitFor("document.querySelector('.talk-card .talk-post, .talk-card article, .talk-card time')", { timeout: 10_000, what: 'the dig as written' }).catch(() => {});
      await new Promise((r) => setTimeout(r, 600));
      const after = await cardAt();
      const edge = before.top < dig.y ? 'bottom' : 'top';
      check('written, the dig stays where it was written', after && after.left === before.left && Math.abs(after[edge] - before[edge]) <= 2,
        JSON.stringify({ before, after }));
      await shoot('dug-written', send, 'sent');
    }
  }

  await checks.settle();
} finally {
  await browser.stop();
  await server.close();
}
if (checks.failures) process.exit(1);
