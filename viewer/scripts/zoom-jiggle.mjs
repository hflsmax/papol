import { Browser } from '../../scripts/share-e2e/cdp.mjs';
import { PAPER, viewerServer } from './fixtures/projectViewer.mjs';

// How still the paper is under the pointer through a fast pinch in and out.
//
//   node scripts/zoom-jiggle.mjs [name ...]   the cases named, or all
//
// A trackpad sends a wheel event every 8ms or so, each a small step, and a
// hand going in and out fast turns round several times a second. The spot
// of the paper under the pointer should stay under it: every frame painted
// is read for how far that spot is from the pointer and how far the canvas
// drawn is from the sheet it is drawn in. A case fails when the spot
// leaps (a frame moving it against the frames either side) or strays, or
// the sheet is in two places at one width (in, and coming back out).
// PAPOL_JIGGLE_FRAMES=<file> keeps the frames of the last case.

const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const size = { width: 1440, height: 900 };
// zoom: wheel steps before the case, to start wider or narrower than the
// viewer. waves: [period ms, how much a step at the swing's fastest].
const CASES = {
  // Wider than the viewer throughout: the pointer's spot is free to follow.
  'wide': { zoom: -40, pointer: { x: 500, y: 600 }, period: 260, swing: 9, turns: 8 },
  'wide-faster': { zoom: -40, pointer: { x: 500, y: 600 }, period: 140, swing: 14, turns: 12 },
  'wide-right': { zoom: -40, pointer: { x: 1100, y: 300 }, period: 200, swing: 10, turns: 8 },
  // In and out through the width of the viewer.
  'through-fit': { zoom: -6, pointer: { x: 500, y: 600 }, period: 260, swing: 9, turns: 8 },
  'through-fit-right': { zoom: -6, pointer: { x: 1000, y: 400 }, period: 260, swing: 9, turns: 8 },
  // Narrower than the viewer throughout.
  'narrow': { zoom: 25, pointer: { x: 700, y: 500 }, period: 260, swing: 6, turns: 8 },
  // A beat's rest at each turn, about as long as a zoom takes to settle.
  'wide-rests': { zoom: -40, pointer: { x: 500, y: 600 }, period: 260, swing: 9, turns: 6, rest: 240 },
  'through-fit-rests': { zoom: -6, pointer: { x: 500, y: 600 }, period: 260, swing: 9, turns: 6, rest: 240 },
  // A flick: a few big steps and a stop.
  // Stroke after stroke, the fingers lifted between: each rest long enough
  // for the zoom to be kept, the next stroke begun straight after.
  'strokes': { zoom: -30, pointer: { x: 500, y: 600 }, period: 300, swing: 9, turns: 8, rest: 300 },
  'strokes-quick': { zoom: -30, pointer: { x: 500, y: 600 }, period: 300, swing: 9, turns: 8, rest: 250 },
  'strokes-through-fit': { zoom: -6, pointer: { x: 500, y: 600 }, period: 300, swing: 9, turns: 8, rest: 300 },
  // The fingers also moving up and down as they pinch: plain wheel steps
  // (a scroll) between the zoom's. The pages go where both take them.
  'pan': { zoom: -30, pointer: { x: 500, y: 600 }, period: 260, swing: 9, turns: 8, pan: { period: 700, swing: 7 } },
  'pan-through-fit': { zoom: -6, pointer: { x: 500, y: 600 }, period: 260, swing: 9, turns: 8, pan: { period: 700, swing: 7 } },
  // The same on a paper only just opened, its pages still being drawn.
  'fresh': { fresh: true, zoom: 0, pointer: { x: 500, y: 500 }, period: 260, swing: 9, turns: 12 },
  'fresh-pan': { fresh: true, zoom: 0, pointer: { x: 500, y: 500 }, period: 260, swing: 9, turns: 12, pan: { period: 700, swing: 7 } },
  'bursts': { zoom: -30, pointer: { x: 500, y: 600 }, period: 120, swing: 22, turns: 10, rest: 90 },
};

const asked = process.argv.slice(2);
const names = asked.length ? asked : Object.keys(CASES);
for (const name of names) if (!CASES[name]) { console.error(`no case ${name}: ${Object.keys(CASES).join(', ')}`); process.exit(2); }

const server = await viewerServer();
const round = (n) => Math.round(n * 100) / 100;
const failed = [];
let kept = null;
try {
  await server.listen();
  for (const name of names) {
    const spec = CASES[name];
    const browser = new Browser();
    try {
      await browser.start();
      await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 1, mobile: false, ...size });
      await browser.navigate(`http://127.0.0.1:${server.httpServer.address().port}/viewer/?pdf=${PAPER}`);
      await browser.waitFor(`document.querySelector('.pdf-page[data-page="1"] canvas')`, { timeout: 60_000, what: 'the viewer' });
      const wheel = (deltaY) => browser.send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...spec.pointer, pointerType: 'mouse', deltaX: 0, deltaY, modifiers: 2 });
      await browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...spec.pointer, pointerType: 'mouse' });
      if (!spec.fresh) await browser.evaluate(`document.querySelector('.pages').scrollTop = 900; return true;`);
      if (process.env.PAPOL_JIGGLE_CSS) await browser.evaluate(`const st = document.createElement('style'); st.textContent = ${JSON.stringify(process.env.PAPOL_JIGGLE_CSS)}; document.head.append(st); return true;`);
      if (!spec.fresh) await pause(300);
      for (let step = 0; step < Math.abs(spec.zoom); step += 1) { await wheel(Math.sign(spec.zoom) * 2); await pause(12); }
      if (!spec.fresh) await pause(1500);
      // The sheet under the pointer, and the spot of it there.
      await browser.evaluate(`const at = ${JSON.stringify(spec.pointer)};
        const viewer = document.querySelector('.pages');
        const sheets = [...document.querySelectorAll('.pdf-page')];
        // Between two sheets the pointer is on neither: the pages are
        // scrolled until it is well inside one.
        let sheet = sheets.find((el) => { const r = el.getBoundingClientRect(); return r.top + 60 <= at.y && r.bottom - 60 >= at.y; });
        if (!sheet) { viewer.scrollTop += 200; sheet = sheets.find((el) => { const r = el.getBoundingClientRect(); return r.top + 60 <= at.y && r.bottom - 60 >= at.y; }); }
        if (!sheet) throw new Error('no sheet under the pointer');
        const r0 = sheet.getBoundingClientRect();
        const channel = new MessageChannel(); let open = null;
        channel.port1.onmessage = () => { if (open) open.busy = performance.now() - open.at; };
        window.__work = [];
        new PerformanceObserver((list) => { for (const e of list.getEntries()) if (e.name === 'papol-viewer:pinch-frame-work') window.__work.push(e.duration); }).observe({ entryTypes: ['measure'] });
        const spot = { fx: (at.x - r0.left) / r0.width, fy: (at.y - r0.top) / r0.height };
        window.__rec = []; window.__recOn = true; window.__draws = 0; window.__pan = 0;
        // What the plain wheel steps have asked the pages to scroll by, as
        // a share of the sheet's height then: a zoom after it stretches the
        // distance with the sheet.
        viewer.addEventListener('wheel', (e) => { if (!e.ctrlKey && !e.metaKey) window.__pan += e.deltaY / sheet.getBoundingClientRect().height; }, { capture: true, passive: true });
        new MutationObserver((list) => { window.__draws += list.length; }).observe(viewer, { subtree: true, attributes: true, attributeFilter: ['data-painted', 'data-detail'] });
        const tick = (now) => { if (!window.__recOn) return;
          const r = sheet.getBoundingClientRect();
          const canvas = sheet.querySelector('canvas'); const c = canvas?.getBoundingClientRect();
          open = { at: performance.now() }; channel.port2.postMessage(0);
          window.__rec.push(open); Object.assign(open, { t: now, pl: r.left, pt: r.top, pw: r.width, ph: r.height,
            ex: r.left + spot.fx * r.width - at.x, ey: r.top + spot.fy * r.height - at.y,
            pan: window.__pan * r.height, ph: r.height,
            cl: c ? c.left - r.left : null, ct: c ? c.top - r.top : null, cw: c ? c.width - r.width : null, drawn: canvas?.width,
            sl: viewer.scrollLeft, st: viewer.scrollTop, fits: 'fitsAcross' in viewer.dataset, zooming: viewer.classList.contains('zooming') });
          requestAnimationFrame(tick); };
        requestAnimationFrame(tick); return true;`);
      await pause(200);
      await browser.send('Performance.enable');
      const metrics = async () => Object.fromEntries((await browser.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
      const before = await metrics();
      if (process.env.PAPOL_JIGGLE_PROFILE) { await browser.send('Profiler.enable'); await browser.send('Profiler.setSamplingInterval', { interval: 200 }); await browser.send('Profiler.start'); }
      const began = await browser.evaluate('return performance.now();');
      // Steps as near 8ms apart as the wire allows, their size a sine: in,
      // out, in, each turn a half period.
      const start = Date.now();
      const half = spec.period / 2;
      let sent = 0;
      const strokes = [];
      for (let turn = 0; turn < spec.turns; turn += 1) {
        if (spec.rest) strokes.push({ from: await browser.evaluate('return performance.now();') });
        const turnStart = Date.now();
        for (;;) {
          const into = Date.now() - turnStart;
          if (into >= half) break;
          const way = turn % 2 ? 1 : -1;
          // Not waited for: the wire answers a wheel once it is handled, a
          // frame or more later, and a trackpad does not wait.
          wheel(way * spec.swing * Math.sin((Math.PI * (into + 4)) / half)).catch(() => {});
          if (spec.pan) {
            browser.send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...spec.pointer, pointerType: 'mouse', deltaX: 0, deltaY: spec.pan.swing * Math.sin((2 * Math.PI * (Date.now() - start)) / spec.pan.period) }).catch(() => {});
          }
          sent += 1;
          await pause(8);
        }
        if (spec.rest) {
          strokes.at(-1).to = await browser.evaluate('return performance.now();');
          await pause(spec.rest);
        }
      }
      const ended = await browser.evaluate('return performance.now();');
      const after = await metrics();
      const draws = await browser.evaluate('return window.__draws;');
      const spent = (key) => Math.round((after[key] - before[key]) * 1000);
      const took = Date.now() - start;
      await pause(1500);
      if (process.env.PAPOL_JIGGLE_PROFILE) (await import('node:fs')).writeFileSync(process.env.PAPOL_JIGGLE_PROFILE, JSON.stringify((await browser.send('Profiler.stop')).profile));
      const rec = await browser.evaluate('window.__recOn = false; return window.__rec;');
      const work = await browser.evaluate('return window.__work;');
      kept = { name, began, ended, rec };
      // How far the spot is from where the pointer and the scroll asked for
      // put it. A wheel step is heard a frame before the browser scrolls
      // by it, so each frame is held against what had been asked a frame
      // ago as well, and the nearer counts.
      rec.forEach((f, i) => {
        const now = f.ey + f.pan;
        const before = f.ey + (rec[i - 1]?.pan ?? 0) * (f.ph / (rec[i - 1]?.ph || f.ph));
        f.off = Math.abs(before) < Math.abs(now) ? before : now;
      });
      const moving = rec.filter((f) => f.t >= began - 20 && f.t <= ended + 60);
      const all = rec.filter((f) => f.t >= began - 20);
      const problems = [];
      // A leap: one frame takes the spot one way and the next takes it
      // back, by more than a pixel or two of rounding.
      const leaps = (frames, of, least = 2.5) => {
        const found = [];
        for (let i = 1; i < frames.length - 1; i += 1) {
          const a = of(frames[i]) - of(frames[i - 1]);
          const b = of(frames[i + 1]) - of(frames[i]);
          // The hand turning round takes the spot back the way it came:
          // that is the pinch, not a leap.
          const turned = (frames[i].pw - frames[i - 1].pw) * (frames[i + 1].pw - frames[i].pw) < 0;
          if (!turned && a * b < 0 && Math.min(Math.abs(a), Math.abs(b)) > least) found.push({ at: Math.round(frames[i].t - began), by: round(Math.min(Math.abs(a), Math.abs(b))) });
        }
        return found;
      };
      const free = moving.filter((f) => !f.fits);
      const range = (frames, of) => (frames.length ? round(Math.max(...frames.map(of)) - Math.min(...frames.map(of))) : 0);
      const lx = leaps(all, (f) => f.ex);
      // At the top of the paper there is nothing further to scroll to, so
      // the spot cannot be kept there. With a scroll between the zoom's
      // steps, frames of one and of the other alternate and the scroll's
      // one-frame lag is not always one: more is let by.
      const clear = all.filter((f) => f.st > 1);
      const ly = leaps(clear, (f) => f.off, spec.pan ? 9 : 2.5);
      if (lx.length) problems.push(`the spot leaps across and back ${lx.length} time(s), e.g. ${lx[0].by}px ${lx[0].at}ms in`);
      if (ly.length) problems.push(`the spot leaps down and back ${ly.length} time(s), e.g. ${ly[0].by}px ${ly[0].at}ms in`);
      const strayY = range(clear, (f) => f.off);
      // Each stroke after a rest takes its spot again, to the nearest pixel
      // the pages can scroll to: a series may add those up.
      if (strayY > 3 + (spec.rest ? spec.turns * 0.25 : 0) + (spec.pan ? 9 + 0.1 * Math.max(0, ...all.map((f) => Math.abs(f.pan))) : 0)) problems.push(`the spot strays ${strayY}px down from the pointer`);
      const strayX = range(free, (f) => f.ex);
      const everFits = moving.some((f) => f.fits);
      // (A scroll between the zoom's steps takes another spot: not then.)
      if (!everFits && !spec.pan && strayX > 3) problems.push(`the spot strays ${strayX}px across from the pointer`);
      // The same width, the same place: going in and coming back out pass
      // through the same positions. Frames nearly as wide as each other
      // (4px) are compared for where the sheet's left edge is.
      const byWidth = [...moving].sort((x, y) => x.pw - y.pw);
      let apart = 0;
      for (let i = 1; i < byWidth.length; i += 1) {
        const dw = byWidth[i].pw - byWidth[i - 1].pw;
        if (dw < 4) apart = Math.max(apart, Math.abs(byWidth[i].pl - byWidth[i - 1].pl) - dw);
      }
      if (apart > 3) problems.push(`at one width the sheet is in two places ${round(apart)}px apart`);
      // What is drawn keeps to its sheet.
      const off = Math.max(0, ...all.filter((f) => f.cl != null).map((f) => Math.max(Math.abs(f.cl), Math.abs(f.ct), Math.abs(f.cw))));
      if (off > 1.5) problems.push(`the canvas is ${round(off)}px off its sheet`);
      const gaps = moving.slice(1).map((f, i) => f.t - moving[i].t);
      const slow = gaps.filter((g) => g > 40).length;
      const sorted = (list) => [...list].sort((x, y) => x - y);
      const at = (list, q) => round(sorted(list)[Math.min(list.length - 1, Math.floor(q * list.length))] ?? 0);
      const busy = moving.map((f) => f.busy ?? 0);
      // While the hand moves: with rests between strokes, only the strokes
      // count, where a frame held is a zoom that sticks.
      const inStroke = strokes.length
        ? moving.slice(1).map((f, i) => ({ gap: f.t - moving[i].t, t: f.t })).filter((g) => strokes.some((k) => g.t > k.from && g.t <= k.to + 50)).map((g) => g.gap)
        : gaps;
      const stuck = inStroke.filter((g) => g > 50);
      const held = `while the hand moves: ${inStroke.filter((g) => g > 25).length} of ${inStroke.length} frames late, ${stuck.length} stuck over 50ms (the longest ${Math.round(Math.max(0, ...inStroke))}ms); pages drawn meanwhile ${draws}`;
      const pace = `a frame every ${at(gaps, 0.5)}ms, ${gaps.filter((g) => g > 25).length} of ${gaps.length} late, the longest ${Math.round(Math.max(0, ...gaps))}ms; zoom work ${at(work, 0.5)} / ${at(work, 0.95)}ms, the frame's ${at(busy, 0.5)} / ${at(busy, 0.95)}ms; in all script ${spent('ScriptDuration')}ms, style ${spent('RecalcStyleDuration')}ms, layout ${spent('LayoutDuration')}ms, of ${spent('TaskDuration')}ms busy (${Math.round(after.RecalcStyleCount - before.RecalcStyleCount)} recalcs, ${Math.round(after.LayoutCount - before.LayoutCount)} layouts)`;
      console.log(`${name.padEnd(20)} ${problems.length ? 'FAIL' : 'ok  '}  ${sent} steps in ${took}ms, ${moving.length} frames (${slow} over 40ms); spot across ${range(free, (f) => f.ex)}px${everFits ? ' (held in the middle at times)' : ''}, down ${strayY}px; one width, places ${round(apart)}px apart; canvas off ${round(off)}px\n    ${held}\n    ${pace}`);
      for (const problem of problems) console.log(`    ${problem}`);
      if (problems.length) failed.push(name);
    } finally {
      await browser.stop();
    }
  }
} finally {
  if (process.env.PAPOL_JIGGLE_FRAMES && kept) (await import('node:fs')).writeFileSync(process.env.PAPOL_JIGGLE_FRAMES, JSON.stringify(kept));
  await server.close?.();
}
console.log(failed.length ? `\n${failed.length} failed: ${failed.join(', ')}` : '\nall still');
process.exit(failed.length ? 1 : 0);
