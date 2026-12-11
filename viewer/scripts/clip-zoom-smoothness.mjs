import { Browser } from '../../scripts/share-e2e/cdp.mjs';
import { PAPER, viewerServer } from './fixtures/projectViewer.mjs';

// How smooth a pinch is with a floating clip in the viewer, measured: the
// fixture clip is let float and carried somewhere, the paper is pinched in
// and back out (wheel steps with Ctrl held, one a frame), and every frame
// the page painted is read for where the paper and the clip are.
//
//   node scripts/clip-zoom-smoothness.mjs [on | off | off-left | locked] [far]
//
// `on` sets the clip's middle on the paper, `off` beside it, `locked`
// leaves the clip on its page (no floating clip: the baseline). `far`
// zooms until the paper is wider than the viewer.
//
// It prints, for the pinch: the time between frames, the script's own work
// a step (the viewer's `pinch-frame-work` measure), how far the clip's
// middle strays from its spot (px), and the largest jump of the paper and
// of the clip between two frames next to the median one: a jump far over
// the median is a jolt the eye sees.
const [where = 'on', reach = 'near'] = process.argv.slice(2);
const DRAG = { on: { x: -60, y: 290 }, off: { x: 640, y: 200 }, 'off-left': { x: -640, y: 200 }, locked: { x: -60, y: 290 } }[where];
const STEPS = reach === 'far' ? 70 : 30;
const size = { width: 1440, height: 900 };
const middle = (selector) => `const el = document.querySelector('${selector}'); if (!el) return null;
  const box = el.getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 };`;
const server = await viewerServer();
const browser = new Browser();
const mouse = (type, at, more = {}) => browser.send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, pointerType: 'mouse', ...more });
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const stats = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
  return { median: +at(0.5).toFixed(2), p95: +at(0.95).toFixed(2), max: +(sorted.at(-1) ?? 0).toFixed(2) };
};
try {
  await server.listen();
  await browser.start();
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 1, mobile: false, ...size });
  await browser.navigate(`http://127.0.0.1:${server.httpServer.address().port}/viewer/?pdf=${PAPER}`);
  await browser.waitFor(`document.querySelector('.pdf-page[data-page="1"] canvas') && document.querySelector('.paper-clip canvas')`, { timeout: 60_000, what: 'the viewer' });
  await browser.evaluate(`document.querySelector('.paper-clip').scrollIntoView({ block: 'center' }); return new Promise((done) => setTimeout(done, 700));`);
  if (where !== 'locked') {
    await mouse('mouseMoved', await browser.evaluate(middle('.paper-clip')));
    await pause(300);
    const float = await browser.evaluate(middle('.clip-bar [aria-label="Let clip float with the viewport"]'));
    await mouse('mouseMoved', float);
    await mouse('mousePressed', float, { button: 'left', clickCount: 1 });
    await mouse('mouseReleased', float, { button: 'left', clickCount: 1 });
    await pause(300);
  }
  const from = await browser.evaluate(middle('.paper-clip'));
  await mouse('mouseMoved', from);
  await mouse('mousePressed', from, { button: 'left', clickCount: 1 });
  let at = from;
  for (let step = 1; step <= 12; step += 1) {
    at = { x: from.x + (DRAG.x * step) / 12, y: from.y + (DRAG.y * step) / 12 };
    await mouse('mouseMoved', at, { button: 'left', buttons: 1 });
    await pause(20);
  }
  await mouse('mouseReleased', at, { button: 'left', clickCount: 1 });
  await pause(900);
  const pointer = { x: 500, y: 700 };
  await mouse('mouseMoved', pointer);
  await pause(300);
  // Every frame from here: when, and where the first page and the clip are.
  await browser.evaluate(`window.__rec = []; window.__recOn = true;
    const page = document.querySelector('.pdf-page'); const clip = document.querySelector('.paper-clip');
    const tick = (now) => { if (!window.__recOn) return;
      const p = page.getBoundingClientRect(); const c = clip.getBoundingClientRect();
      window.__rec.push({ t: now, pl: p.left, pt: p.top, pw: p.width, ph: p.height, cx: c.left + c.width / 2, cy: c.top + c.height / 2, cw: c.width, zooming: document.querySelector('.pages').classList.contains('zooming') });
      requestAnimationFrame(tick); };
    requestAnimationFrame(tick); performance.clearMeasures(); return true;`);
  const phases = [];
  for (const turn of [-1, 1]) {
    const began = await browser.evaluate('return performance.now();');
    for (let step = 0; step < STEPS; step += 1) {
      await mouse('mouseWheel', pointer, { deltaX: 0, deltaY: turn * 1.2, modifiers: 2 });
      await pause(16);
    }
    const ended = await browser.evaluate('return performance.now();');
    await pause(1200);
    phases.push({ name: turn < 0 ? 'zoom in' : 'zoom out', began, ended, settled: await browser.evaluate('return performance.now();') });
  }
  const { rec, work } = await browser.evaluate(`window.__recOn = false;
    return { rec: window.__rec, work: performance.getEntriesByName('papol-viewer:pinch-frame-work').map((m) => ({ t: m.startTime, d: m.duration })) };`);
  // The clip's spot: a share of the page when its middle is on the paper,
  // else pixels from the edge it is past (as the viewer pins it).
  const first = rec[0];
  const along = (at, start, length) => (at < start ? { from: 0, off: at - start } : at > start + length ? { from: 1, off: at - start - length } : { from: (at - start) / length, off: 0 });
  const pinX = along(first.cx, first.pl, first.pw);
  const pinY = along(first.cy, first.pt, first.ph);
  const focusX = (pointer.x - first.pl) / first.pw;
  const focusY = (pointer.y - first.pt) / first.ph;
  console.log(`\n${where} ${reach}: ${rec.length} frames; the paper ${Math.round(first.pw)}px wide at first, ${Math.round(Math.max(...rec.map((f) => f.pw)))}px at most`);
  for (const phase of phases) {
    const during = rec.filter((f) => f.t >= phase.began && f.t <= phase.ended + 50);
    const after = rec.filter((f) => f.t > phase.ended + 50 && f.t <= phase.settled);
    const gaps = during.slice(1).map((f, i) => f.t - during[i].t);
    const stray = (frames) => frames.map((f) => Math.abs(f.cx - (f.pl + pinX.from * f.pw + pinX.off)));
    const strayDown = (frames) => frames.map((f) => Math.abs(f.cy - (f.pt + pinY.from * f.ph + pinY.off)));
    // The paper's own zoom. Its width should only grow, or only shrink,
    // through one pinch: a frame that goes the other way is a sudden zoom
    // back. And the spot of the page under the pointer should stay under
    // it (down always; across once the paper is wider than the viewer):
    // how far it slips in one frame is the paper lurching.
    const all = [...during, ...after];
    const sign = phase.name === 'zoom in' ? 1 : -1;
    const backward = all.slice(1).filter((f, i) => (f.pw - all[i].pw) * sign < -0.5).length;
    const slipDown = (f) => f.pt + focusY * f.ph - pointer.y;
    const slipAcross = (f) => f.pl + focusX * f.pw - pointer.x;
    const jumps = (frames, read) => frames.slice(1).map((f, i) => Math.abs(read(f) - read(frames[i])));
    const paperEdge = (f) => f.pl + f.pw;
    console.log(`  ${phase.name}`);
    console.log('    ms between frames      ', JSON.stringify(stats(gaps)), `(${during.length} frames, ${gaps.filter((g) => g > 25).length} over 25ms)`);
    console.log('    ms of work a step      ', JSON.stringify(stats(work.filter((w) => w.t >= phase.began && w.t <= phase.ended + 50).map((w) => w.d))));
    console.log('    clip off its spot, px  ', 'across', JSON.stringify(stats(stray(during))), 'down', JSON.stringify(stats(strayDown(during))), where === 'locked' ? '(locked: rides its page)' : '');
    console.log('    frames zooming backward', backward);
    console.log('    pointer spot slips, px a frame', 'down', JSON.stringify(stats(jumps(all, slipDown))), 'across', JSON.stringify(stats(jumps(all, slipAcross))));
    console.log('    paper left px a frame  ', JSON.stringify(stats(jumps(all, (f) => f.pl))), 'width px a frame', JSON.stringify(stats(jumps(all, (f) => f.pw))));
    console.log('    paper edge px a frame  ', JSON.stringify(stats(jumps(during, paperEdge))));
    console.log('    clip px a frame        ', JSON.stringify(stats(jumps(during, (f) => f.cx))));
    // Once the pinch pauses: the scale is committed, the pages redrawn
    // sharp. Nothing should move then.
    console.log('    after the pinch: clip off its spot', JSON.stringify(stats(stray(after))), 'paper jump', JSON.stringify(stats(jumps(after, paperEdge))), 'clip jump', JSON.stringify(stats(jumps(after, (f) => f.cx))), 'longest frame', stats(after.slice(1).map((f, i) => f.t - after[i].t)).max);
  }
  if (process.env.PAPOL_SMOOTHNESS_FRAMES) {
    const { writeFile } = await import('node:fs/promises');
    await writeFile(process.env.PAPOL_SMOOTHNESS_FRAMES, JSON.stringify({ rec, work, phases }));
  }
} finally {
  await browser.stop();
  await server.close();
}
