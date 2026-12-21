import { writeFile } from 'node:fs/promises';
import { Browser, checker } from '../../scripts/share-e2e/cdp.mjs';
import { FRIEND_ANCHOR, FRIEND_ANCHOR_DIG, FRIEND_DIG, FRIEND_INK, PAPER, viewerServer } from './fixtures/projectViewer.mjs';

// A friend's dig on their ink, opened from the paper's jacket: the paper
// opens where the ink is, with the ink drawn on the page for the visit. It
// is not the reader's, so the arrow has nothing of it to take hold of, and
// the paper opened any other way carries none of it. Their dig at an anchor
// opens the paper with a pin where the anchor stands, which a press goes
// through.
//
//   node scripts/friend-ink-smoke.mjs
//   PAPOL_SHOTS=dir node scripts/friend-ink-smoke.mjs   (keeps screenshots)
const shots = process.env.PAPOL_SHOTS;
const server = await viewerServer();
const browser = new Browser();
const checks = checker(browser);
const { check } = checks;

const shoot = async (name) => {
  if (!shots) return;
  // The tip a first visit shows is put away, so the page is seen.
  await browser.evaluate("[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); return true;");
  await new Promise((r) => setTimeout(r, 300));
  const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(`${shots}/${name}.png`, Buffer.from(data, 'base64'));
};
const open = async (search) => {
  await browser.navigate(`${origin}/viewer/?pdf=${PAPER}${search}`);
  await browser.waitFor(`document.querySelector('.pdf-page[data-page="${FRIEND_INK.page}"] canvas')`, { timeout: 60_000, what: `page ${FRIEND_INK.page}` });
  await new Promise((r) => setTimeout(r, 1500));
};
// The visiting strokes on the pages, each with where it is in the window.
const visiting = () => browser.evaluate(`
  return [...document.querySelectorAll('[data-ink^="visiting:"]')].map((g) => {
    const box = g.getBoundingClientRect();
    return { page: Number(g.closest('.pdf-page').dataset.page), top: box.top, bottom: box.bottom, tall: window.innerHeight, grab: !!g.querySelector('.ink-grab') };
  });`);

let origin;
try {
  await server.listen();
  await browser.start();
  origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: Number(process.env.PAPOL_SHOT_SCALE) || 1, mobile: false, width: 1280, height: 860 });

  // The link the jacket gives a friend's dig on ink: its page, its height
  // counted from the foot of the page, and the dig.
  await open(`&page=${FRIEND_INK.page}&y=${1 - FRIEND_INK.down}&dig=${FRIEND_DIG}`);
  await browser.waitFor("document.querySelector('[data-ink^=\"visiting:\"]')", { timeout: 20_000, what: "the friend's ink" });
  const drawn = await visiting();
  check("the friend's ink is drawn on its page", drawn.length === 1 && drawn[0].page === FRIEND_INK.page, JSON.stringify(drawn));
  check('and the paper opens with it in view', Boolean(drawn[0]) && drawn[0].top > 0 && drawn[0].bottom < drawn[0].tall, JSON.stringify(drawn));
  check('the arrow has nothing of it to take hold of', Boolean(drawn[0]) && !drawn[0].grab);
  // The dig stands open under the ink, with its words.
  const card = () => browser.evaluate(`const c = document.querySelector('.talk-card'); if (!c) return null; const box = c.getBoundingClientRect(); return { text: c.textContent, top: box.top, bottom: box.bottom, tall: window.innerHeight };`);
  await browser.waitFor("document.querySelector('.talk-card')?.textContent.includes('typo?')", { timeout: 20_000, what: "the friend's dig open" });
  const open1 = await card();
  check("the friend's dig is open under their ink", Boolean(open1) && open1.top >= drawn[0].bottom - 2 && open1.bottom <= open1.tall, JSON.stringify({ open1, drawn }));
  await shoot('after');
  // A press on the page puts it away, and leaves the ink.
  await browser.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 40, y: 500, button: 'left', clickCount: 1 });
  await browser.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 40, y: 500, button: 'left', clickCount: 1 });
  await new Promise((r) => setTimeout(r, 400));
  check('a press elsewhere puts the dig away and leaves the ink', (await card()) === null && (await visiting()).length === 1);

  // The paper opened at the same place by any other link carries none of it.
  await open(`&page=${FRIEND_INK.page}&y=${1 - FRIEND_INK.down}`);
  check('the paper opened without the dig has none of the ink', (await visiting()).length === 0);
  // The link as the jacket gave it before: no dig, and the height counted
  // from the top, which the viewer read from the foot.
  if (shots) { await open(`&page=${FRIEND_INK.page}&y=${FRIEND_INK.down}`); await shoot('before'); }

  // A friend's dig at an anchor: a pin stands where their anchor does.
  const pins = () => browser.evaluate(`return [...document.querySelectorAll('.pin')].map((pin) => {
    const box = pin.getBoundingClientRect();
    const x = box.left + box.width / 2, y = box.top + box.height / 2;
    return { visiting: pin.classList.contains('visiting'), page: Number(pin.closest('.pdf-page').dataset.page), x, y, tall: window.innerHeight, pressed: document.elementFromPoint(x, y)?.closest('.pin') === pin };
  });`);
  await open(`&page=${FRIEND_ANCHOR.page}&y=${1 - FRIEND_ANCHOR.down}`);
  const without = (await pins()).length;
  // As the jacket's link was before: no dig, the height from the top.
  if (shots) { await open(`&page=${FRIEND_ANCHOR.page}&y=${FRIEND_ANCHOR.down}`); await shoot('anchor-before'); }
  await open(`&page=${FRIEND_ANCHOR.page}&y=${1 - FRIEND_ANCHOR.down}&dig=${FRIEND_ANCHOR_DIG}`);
  await browser.waitFor("document.querySelector('.pin.visiting')", { timeout: 20_000, what: "the friend's anchor" });
  const stood = (await pins()).filter((pin) => pin.visiting);
  check("the friend's anchor stands as a pin on its page", stood.length === 1 && stood[0].page === FRIEND_ANCHOR.page, JSON.stringify(stood));
  check('and the paper opens with it in view', Boolean(stood[0]) && stood[0].y > 0 && stood[0].y < stood[0].tall, JSON.stringify(stood));
  check('a press goes through it to the page', Boolean(stood[0]) && !stood[0].pressed);
  check('it is one pin more than the paper has without the dig', (await pins()).length === without + 1);
  check('and no ink comes with it', (await visiting()).length === 0);
  await browser.waitFor("document.querySelector('.talk-card')?.textContent.includes('Which latter?')", { timeout: 20_000, what: "the friend's dig at the anchor open" });
  const open2 = await card();
  check("the friend's dig is open under their anchor", Boolean(open2) && open2.top >= stood[0].y && open2.bottom <= open2.tall, JSON.stringify({ open2, stood }));
  await shoot('anchor-after');
  await checks.settle();
} finally {
  await browser.stop();
  await server.close();
}
if (checks.failures) process.exit(1);
