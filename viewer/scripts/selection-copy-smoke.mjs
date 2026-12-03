import { writeFile } from 'node:fs/promises';
import { Browser, checker } from '../../scripts/share-e2e/cdp.mjs';
import { PAPER, viewerServer } from './fixtures/projectViewer.mjs';

// Copy gives the selected words as a reader means them, with the PDF's line
// wrapping undone, whenever Copy is pressed: while the pointer is still
// dragging, in the same breath as letting go, and after. Driven with real
// mouse events and the browser's own Copy command.
//
//   node scripts/selection-copy-smoke.mjs
//   PAPOL_COPIES=file.json node scripts/selection-copy-smoke.mjs   (keeps what each Copy gave)
const server = await viewerServer();
const browser = new Browser();
const checks = checker(browser);
const { check } = checks;

const mouse = (type, { x, y }, buttons = 1) => browser.send('Input.dispatchMouseEvent', {
  type, x, y, button: buttons || type !== 'mouseMoved' ? 'left' : 'none', buttons, clickCount: 1, pointerType: 'mouse',
});
// The browser's Copy command, as Command-C or the Edit menu gives it.
const pressCopy = () => browser.send('Input.dispatchKeyEvent', {
  type: 'rawKeyDown', key: 'c', code: 'KeyC', windowsVirtualKeyCode: 67, modifiers: 2, commands: ['copy'],
});
// What the last Copy put on the clipboard: Papol's own words when it
// answered, or the native selection's when it left the browser to it.
const copied = () => browser.evaluate('const last = window.__copies.at(-1); return last ?? null;');
const copies = {};
const wrapped = (text) => /\n/.test(text ?? '');

try {
  await server.listen();
  await browser.start();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 1, mobile: false, width: 1280, height: 860 });
  await browser.navigate(`${origin}/viewer/?pdf=${PAPER}`);
  await browser.waitFor(`document.querySelector('.pdf-page[data-page="1"] canvas') && document.querySelector('.pdf-page[data-page="1"] .textLayer span')`,
    { timeout: 60_000, what: 'page 1 and its text' });
  await new Promise((r) => setTimeout(r, 800));
  // The abstract, in the middle of the window: a drag that reached the
  // window's edge would scroll the page and select more with every moment.
  await browser.evaluate(`[...document.querySelectorAll('.pdf-page[data-page="1"] .textLayer span')]
    .find((s) => s.textContent.includes('dominant')).scrollIntoView({ block: 'center' }); return true;`);
  await new Promise((r) => setTimeout(r, 400));
  // Registered on window, so it hears each Copy after the viewer has.
  await browser.evaluate(`window.__copies = [];
    window.addEventListener('copy', (event) => {
      window.__copies.push(event.defaultPrevented ? event.clipboardData.getData('text/plain') : getSelection().toString());
    });
    return true;`);

  // From a word in the abstract, down three lines of it.
  const at = await browser.evaluate(`
    const spans = [...document.querySelectorAll('.pdf-page[data-page="1"] .textLayer span')];
    const find = (text) => spans.find((s) => s.textContent.includes(text)).getBoundingClientRect();
    const from = find('dominant');
    const to = find('mechanism. We propose');
    return { start: { x: from.left + from.width * 0.02, y: from.top + from.height / 2 },
             end: { x: to.left + to.width * 0.6, y: to.top + to.height / 2 } };`);
  const drag = async () => {
    await mouse('mouseMoved', at.start, 0);
    await mouse('mousePressed', at.start);
    for (let step = 1; step <= 8; step += 1) {
      await mouse('mouseMoved', {
        x: at.start.x + (at.end.x - at.start.x) * (step / 8),
        y: at.start.y + (at.end.y - at.start.y) * (step / 8),
      });
    }
  };

  await drag();
  await new Promise((r) => setTimeout(r, 150));
  await pressCopy();
  let text = await copied();
  check('Copy during the drag gives the words', !!text && text.includes('sequence transduction'), JSON.stringify(text));
  check('with the line wrapping undone', !wrapped(text), JSON.stringify(text));
  const whole = text;
  copies.dragging = text;

  // Let go and copy with nothing between them: the two commands reach the
  // browser back to back, before the selection's text has been prepared.
  const released = mouse('mouseReleased', at.end, 0);
  const pressed = pressCopy();
  await Promise.all([released, pressed]);
  text = await copied();
  copies.released = text;
  check('Copy in the same breath as letting go gives the words', !!text && text.includes('sequence transduction'), JSON.stringify(text));
  check('with the line wrapping undone', !wrapped(text), JSON.stringify(text));
  check('and they are the words the drag had selected', text === whole, JSON.stringify({ text, whole }));

  await new Promise((r) => setTimeout(r, 400));
  await pressCopy();
  text = await copied();
  copies.settled = text;
  if (process.env.PAPOL_COPIES) await writeFile(process.env.PAPOL_COPIES, JSON.stringify(copies, null, 2));
  check('Copy once the selection has settled gives the same words', text === whole && !wrapped(text), JSON.stringify(text));

  await checks.settle();
} finally {
  await browser.stop();
  await server.close();
}
if (checks.failures) process.exit(1);
