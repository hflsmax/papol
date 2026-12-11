import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Browser } from '../../scripts/share-e2e/cdp.mjs';
import { PAPER, viewerServer } from './fixtures/projectViewer.mjs';

// How smooth the viewer is with a clip in it, measured frame by frame.
//
//   node scripts/clip-smoothness.mjs all [clip ...] every clip (or those) against every act
//   node scripts/clip-smoothness.mjs <clip> <act>   one, with its numbers
//
// The fixture clip is set one way (CLIPS), something is done to the viewer
// (ACTS), and every frame the page paints is read for where the first page
// and the clip are. A run fails on:
//   a jolt       the paper or the clip moving, in one frame, several times
//                what it moves in the others (and a real distance)
//   a turn back  the paper's width going the other way inside one pinch
//   a stray      a floating clip off the spot of the paper it is pinned to
//                through a zoom (across; and down while the spot is in the
//                viewer), or moving at all when the pages only scroll down,
//                or not going with a wide paper scrolled across
//   slow frames  more than two frames over 55ms apart while the hand moves
const CLIPS = {
  locked: { note: 'locked to its page, on the paper' },
  'locked-over': { drag: { x: 600, y: 200 }, note: 'locked, over the paper’s right edge' },
  on: { float: true, drag: { x: -60, y: 290 }, note: 'floating, its middle on the paper' },
  off: { float: true, drag: { x: 640, y: 200 }, note: 'floating, right of the paper' },
  'off-left': { float: true, drag: { x: -640, y: 200 }, note: 'floating, left of the paper' },
  edge: { float: true, drag: { x: 900, y: 200 }, note: 'floating, over the viewer’s right edge' },
};
const size = { width: 1440, height: 900 };
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

// What is done: each takes the tools and returns the phases it went through,
// each { name, kind, began, ended }. `kind` says what must hold in it.
const ACTS = {
  'pinch': (t) => t.pinches([{ steps: 30, by: -1.2 }, { steps: 30, by: 1.2 }]),
  'pinch-far': (t) => t.pinches([{ steps: 70, by: -1.2 }, { steps: 70, by: 1.2 }]),
  'pinch-out': (t) => t.pinches([{ steps: 40, by: 1.2 }, { steps: 40, by: -1.2 }]),
  'pinch-fast': (t) => t.pinches([{ steps: 14, by: -6 }, { steps: 14, by: 6 }]),
  // A hand that stops mid-pinch long enough for the zoom to settle, and
  // goes on; and one that turns round without stopping.
  'pinch-pause': (t) => t.pinches([{ steps: 20, by: -1.2, rest: 450 }, { steps: 20, by: -1.2, rest: 450 }, { steps: 40, by: 1.2 }]),
  'pinch-turn': (t) => t.pinches([{ steps: 35, by: -1.2, rest: 0 }, { steps: 35, by: 1.2 }]),
  'pinch-right': (t) => t.pinches([{ steps: 60, by: -1.2 }, { steps: 60, by: 1.2 }], { x: 1150, y: 500 }),
  'pinch-beside': (t) => t.pinches([{ steps: 60, by: -1.2 }, { steps: 60, by: 1.2 }], { x: 30, y: 500 }),
  'scroll-down': async (t) => [await t.wheel('scroll down', 'scroll-down', 40, { deltaY: 60 }), await t.wheel('scroll up', 'scroll-down', 40, { deltaY: -60 })],
  // Zoomed until the paper is wider than the viewer, then scrolled across.
  'scroll-across': async (t) => {
    await t.pinches([{ steps: 60, by: -1.2 }]);
    return [await t.wheel('scroll right', 'scroll-across', 40, { deltaX: 40 }), await t.wheel('scroll left', 'scroll-across', 60, { deltaX: -40 })];
  },
  // The clip taken somewhere else and let go: the pages glide to their place.
  'carry': async (t) => [await t.carry('carried right', { x: 260, y: 60 }), await t.carry('carried left', { x: -700, y: 0 })],
  // Let float and locked again, where it is.
  'toggle': async (t) => [await t.toggle('toggled'), await t.toggle('toggled back')],
  // A pinch with the pointer in the clip resizes the clip, not the paper.
  'pinch-clip': (t) => t.pinchClip(),
  // The pages zoomed while still gliding from a clip just put down.
  'pinch-gliding': async (t) => {
    await t.carry('carried', { x: 200, y: 40 }, 0);
    return t.pinches([{ steps: 30, by: -1.2 }, { steps: 30, by: 1.2 }]);
  },
  'window': (t) => t.windowWidths([1440, 1300, 1160, 1020, 1160, 1300, 1440]),
};

const [clipName, actName] = process.argv.slice(2);
if (clipName === 'all') {
  const self = fileURLToPath(import.meta.url);
  const failed = [];
  // `all <clip> ...` keeps to those clips.
  const asked = process.argv.slice(3);
  for (const clip of Object.keys(CLIPS).filter((name) => !asked.length || asked.includes(name))) {
    for (const act of Object.keys(ACTS)) {
      const run = spawnSync(process.execPath, [self, clip, act], { encoding: 'utf8', env: { ...process.env, PAPOL_SMOOTHNESS_BRIEF: '1' } });
      const line = run.stdout.trim().split('\n').filter((l) => l.startsWith('RESULT ')).pop();
      if (!line) { console.log(`${clip.padEnd(12)} ${act.padEnd(14)} did not run: ${(run.stderr || run.stdout).trim().split('\n').pop()}`); failed.push(`${clip} ${act}`); continue; }
      const result = JSON.parse(line.slice(7));
      if (result.problems[0]?.includes('SKIP')) { console.log(`${clip.padEnd(12)} ${act.padEnd(14)} skip  ${result.problems[0].split('SKIP ')[1]}`); continue; }
      console.log(`${clip.padEnd(12)} ${act.padEnd(14)} ${result.problems.length ? 'FAIL' : 'ok  '}  ${result.frames} frames, ${result.gap}ms a frame at most${result.problems.length ? `\n    ${result.problems.join('\n    ')}` : ''}`);
      if (result.problems.length) failed.push(`${clip} ${act}`);
    }
  }
  console.log(failed.length ? `\n${failed.length} failed: ${failed.join(', ')}` : '\nall smooth');
  process.exit(failed.length ? 1 : 0);
}
if (!CLIPS[clipName] || !ACTS[actName]) {
  console.error(`usage: node scripts/clip-smoothness.mjs all | <${Object.keys(CLIPS).join(' | ')}> <${Object.keys(ACTS).join(' | ')}>`);
  process.exit(2);
}

const server = await viewerServer();
const browser = new Browser();
const mouse = (type, at, more = {}) => browser.send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, pointerType: 'mouse', ...more });
const middle = (selector) => browser.evaluate(`const el = document.querySelector('${selector}'); if (!el) return null;
  const box = el.getBoundingClientRect(); return { x: box.left + box.width / 2, y: box.top + box.height / 2 };`);
const now = () => browser.evaluate('return performance.now();');
const press = async (at) => {
  await mouse('mouseMoved', at);
  await mouse('mousePressed', at, { button: 'left', clickCount: 1 });
  await mouse('mouseReleased', at, { button: 'left', clickCount: 1 });
};
const drag = async (by, settle = 900) => {
  const from = await middle('.paper-clip');
  await mouse('mouseMoved', from);
  await mouse('mousePressed', from, { button: 'left', clickCount: 1 });
  let at = from;
  for (let step = 1; step <= 12; step += 1) {
    at = { x: from.x + (by.x * step) / 12, y: from.y + (by.y * step) / 12 };
    await mouse('mouseMoved', at, { button: 'left', buttons: 1 });
    await pause(20);
  }
  await mouse('mouseReleased', at, { button: 'left', clickCount: 1 });
  const let_go = await now();
  await pause(settle);
  return let_go;
};
const toggleFloat = async () => {
  await mouse('mouseMoved', await middle('.paper-clip'));
  await pause(300);
  const button = await middle('.clip-bar :is([aria-label="Let clip float with the viewport"], [aria-label="Lock clip to paper"])');
  if (!button) throw new Error('SKIP the clip’s bar is out of the viewer');
  await press(button);
  const pressed = await now();
  // Off the clip, so its bar goes and nothing is under the pointer.
  await mouse('mouseMoved', { x: 500, y: 760 });
  return pressed;
};
const tools = {
  // One pinch after another, a wheel step a frame with Ctrl held. `rest`
  // is the wait after each: long enough for the zoom to settle unless said.
  async pinches(parts, pointer = { x: 500, y: 700 }) {
    const phases = [];
    await mouse('mouseMoved', pointer);
    await pause(200);
    for (const part of parts) {
      const began = await now();
      for (let step = 0; step < part.steps; step += 1) {
        await mouse('mouseWheel', pointer, { deltaX: 0, deltaY: part.by, modifiers: 2 });
        await pause(16);
      }
      const ended = await now();
      await pause(part.rest ?? 1100);
      phases.push({ name: part.by < 0 ? 'pinch in' : 'pinch out', kind: 'pinch', way: part.by < 0 ? 1 : -1, pointer, began, ended, settled: await now() });
    }
    return phases;
  },
  async wheel(name, kind, steps, delta, pointer = { x: 500, y: 700 }) {
    await mouse('mouseMoved', pointer);
    await pause(200);
    const began = await now();
    for (let step = 0; step < steps; step += 1) {
      await mouse('mouseWheel', pointer, { deltaX: 0, deltaY: 0, ...delta });
      await pause(16);
    }
    const ended = await now();
    await pause(700);
    return { name, kind, began, ended, settled: await now() };
  },
  async carry(name, by, settle = 900) {
    const began = await now();
    const ended = await drag(by, settle);
    return { name, kind: 'carry', began, ended, settled: await now() };
  },
  async toggle(name) {
    const began = await now();
    const ended = await toggleFloat();
    await pause(900);
    return { name, kind: 'toggle', began, ended, settled: await now() };
  },
  async pinchClip() {
    const phases = [];
    for (const by of [-1.2, 1.2]) {
      const box = await browser.evaluate(`const b = document.querySelector('.paper-clip').getBoundingClientRect(); return { x: b.left + b.width / 4, y: b.top + b.height / 2 };`);
      const pointer = { x: Math.min(size.width - 20, Math.max(20, box.x)), y: box.y };
      await mouse('mouseMoved', pointer);
      await pause(300);
      const began = await now();
      for (let step = 0; step < 25; step += 1) {
        await mouse('mouseWheel', pointer, { deltaX: 0, deltaY: by, modifiers: 2 });
        await pause(16);
      }
      const ended = await now();
      await pause(900);
      phases.push({ name: by < 0 ? 'clip pinched larger' : 'clip pinched smaller', kind: 'pinch-clip', began, ended, settled: await now() });
    }
    return phases;
  },
  async windowWidths(widths) {
    const began = await now();
    for (const width of widths) {
      await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 1, mobile: false, ...size, width });
      await pause(350);
    }
    const ended = await now();
    await pause(600);
    return [{ name: 'window resized', kind: 'window', began, ended, settled: await now() }];
  },
};

const pick = (sorted, q) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))] ?? 0;
const round = (n) => Math.round(n * 100) / 100;
let outcome = { problems: ['did not finish'], frames: 0, gap: 0 };
try {
  await server.listen();
  await browser.start();
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 1, mobile: false, ...size });
  await browser.navigate(`http://127.0.0.1:${server.httpServer.address().port}/viewer/?pdf=${PAPER}`);
  await browser.waitFor(`document.querySelector('.pdf-page[data-page="1"] canvas') && document.querySelector('.paper-clip canvas')`, { timeout: 60_000, what: 'the viewer' });
  await browser.evaluate(`document.querySelector('.paper-clip').scrollIntoView({ block: 'center' }); return new Promise((done) => setTimeout(done, 700));`);
  const clip = CLIPS[clipName];
  if (clip.float) await toggleFloat();
  await pause(300);
  if (clip.drag) await drag(clip.drag);
  await mouse('mouseMoved', { x: 500, y: 760 });
  await pause(400);
  await browser.evaluate(`window.__rec = []; window.__recOn = true;
    const viewer = document.querySelector('.pages');
    const tick = (now) => { if (!window.__recOn) return;
      const page = document.querySelector('.pdf-page'); const clip = document.querySelector('.paper-clip');
      const p = page.getBoundingClientRect(); const c = clip?.getBoundingClientRect();
      window.__rec.push({ t: now, pl: p.left, pt: p.top, pw: p.width, ph: p.height, cx: c ? c.left + c.width / 2 : null, cy: c ? c.top + c.height / 2 : null, cw: c?.width, ch: c?.height,
        floating: Boolean(clip?.dataset.float), sl: viewer.scrollLeft, st: viewer.scrollTop, vw: viewer.clientWidth, vh: viewer.clientHeight, vt: viewer.getBoundingClientRect().top });
      requestAnimationFrame(tick); };
    requestAnimationFrame(tick); return true;`);
  const phases = await ACTS[actName](tools);
  const rec = await browser.evaluate('window.__recOn = false; return window.__rec;');

  const problems = [];
  const say = (phase, text) => problems.push(`${phase.name}: ${text}`);
  // A jolt in a run of values: one frame's move several times the usual
  // move of the frames around it that moved at all, and a distance to see.
  const jolts = (frames, read, least = 24) => {
    const moves = frames.slice(1).map((f, i) => read(f) - read(frames[i]));
    const moving = moves.map(Math.abs).filter((m) => m > 0.5).sort((a, b) => a - b);
    const usual = pick(moving, 0.5);
    const found = [];
    moves.forEach((move, i) => {
      if (Math.abs(move) > Math.max(least, usual * 4)) found.push({ at: Math.round(frames[i + 1].t - frames[0].t), move: round(move), usual: round(usual) });
    });
    return found;
  };
  // The same thing going one way and then the other, both more than a hair.
  const turns = (frames, read, hair = 3) => {
    const moves = frames.slice(1).map((f, i) => read(f) - read(frames[i])).filter((m) => Math.abs(m) > 0.5);
    let count = 0;
    for (let i = 1; i < moves.length; i += 1) if (moves[i] * moves[i - 1] < 0 && Math.abs(moves[i]) > hair && Math.abs(moves[i - 1]) > hair) count += 1;
    return count;
  };
  const along = (at, start, length) => (at < start ? { from: 0, off: at - start } : at > start + length ? { from: 1, off: at - start - length } : { from: (at - start) / length, off: 0 });
  let worstGap = 0;
  for (const phase of phases) {
    const frames = rec.filter((f) => f.t >= phase.began - 20 && f.t <= phase.settled);
    if (frames.length < 3) { say(phase, 'no frames'); continue; }
    const gaps = frames.slice(1).map((f, i) => f.t - frames[i].t);
    worstGap = Math.max(worstGap, ...gaps);
    // While the hand is moving. Once it stops, the pages are redrawn sharp
    // at the new scale, which takes a long frame or two with or without a
    // clip: that is counted (`gap`) and not failed.
    const busy = frames.filter((f) => f.t <= phase.ended + 30);
    const slow = busy.slice(1).map((f, i) => f.t - busy[i].t).filter((g) => g > 55);
    // A window resized is a few big steps, each laying every page out
    // again: long frames with or without a clip, so not failed there.
    if (slow.length > 2 && phase.kind !== 'window') say(phase, `${slow.length} frames over 55ms apart while moving (the longest ${Math.round(Math.max(...slow))}ms)`);
    const first = frames[0];
    const floating = first.floating && frames.every((f) => f.floating);
    const report = (what, found) => { if (found.length) say(phase, `${what} jolts ${found.length} time(s), e.g. ${found[0].move}px in a frame ${found[0].at}ms in, where ${found[0].usual}px is usual`); };
    if (phase.kind === 'pinch') {
      const moving = frames.filter((f) => f.t <= phase.ended + 60);
      const back = moving.slice(1).filter((f, i) => (f.pw - moving[i].pw) * phase.way < -0.5).length;
      if (back) say(phase, `the paper's width turns back in ${back} frame(s)`);
      report('the paper’s width', jolts(frames, (f) => f.pw));
      report('the paper’s left edge', jolts(frames, (f) => f.pl));
      report('the paper’s top', jolts(frames, (f) => f.pt, 40));
      // The spot under the pointer stays under it, down; a turn in how it
      // slips is the page lurching.
      const fy = (phase.pointer.y - first.pt) / first.ph;
      const slip = jolts(frames, (f) => f.pt + fy * f.ph);
      if (slip.length) say(phase, `the spot under the pointer leaps ${slip[0].move}px down in a frame`);
      if (turns(moving, (f) => f.pl, 6)) say(phase, `the paper's left edge turns round ${turns(moving, (f) => f.pl, 6)} time(s) mid-pinch`);
      if (first.cx != null) {
        report('the clip, across', jolts(frames, (f) => f.cx));
        report('the clip, down', jolts(frames, (f) => f.cy, 40));
        if (floating) {
          const pinX = along(first.cx, first.pl, first.pw);
          const pinY = along(first.cy, first.pt, first.ph);
          const strayX = Math.max(...frames.map((f) => Math.abs(f.cx - (f.pl + pinX.from * f.pw + pinX.off))));
          if (strayX > 1.5) say(phase, `the clip strays ${round(strayX)}px across from its spot`);
          // Down, the clip is held in the viewer: it only has to be on its
          // spot while the spot is well inside.
          const inside = frames.filter((f) => { const y = f.pt + pinY.from * f.ph + pinY.off; return y > f.vt + f.ch && y < f.vt + f.vh - f.ch; });
          const strayY = Math.max(0, ...inside.map((f) => Math.abs(f.cy - (f.pt + pinY.from * f.ph + pinY.off))));
          if (strayY > 1.5) say(phase, `the clip strays ${round(strayY)}px down from its spot while the spot is in the viewer`);
        }
      }
    } else if (phase.kind === 'scroll-down') {
      report('the paper’s top', jolts(frames, (f) => f.pt, 90));
      const widthMoves = Math.max(...frames.map((f) => Math.abs(f.pw - first.pw)));
      if (widthMoves > 0.5) say(phase, `the paper changes width by ${round(widthMoves)}px`);
      report('the paper’s left edge', jolts(frames, (f) => f.pl, 12));
      if (floating) {
        const moved = Math.max(...frames.map((f) => Math.hypot(f.cx - first.cx - (f.pl - first.pl), f.cy - first.cy)));
        if (moved > 1) say(phase, `the floating clip moves ${round(moved)}px while the pages scroll down`);
      } else if (first.cx != null) {
        const off = Math.max(...frames.map((f) => Math.abs((f.cx - f.pl) - (first.cx - first.pl))));
        if (off > 1) say(phase, `the locked clip comes ${round(off)}px off its page`);
      }
    } else if (phase.kind === 'scroll-across') {
      report('the paper’s left edge', jolts(frames, (f) => f.pl, 70));
      if (first.cx != null) {
        // Across, the clip is the paper's: it goes with it, frame for frame.
        const off = Math.max(...frames.map((f) => Math.abs((f.cx - f.pl) - (first.cx - first.pl))));
        if (off > 1.5) say(phase, `the clip lags the paper by up to ${round(off)}px as it scrolls across`);
        if (floating && Math.max(...frames.map((f) => Math.abs(f.cy - first.cy))) > 1) say(phase, 'the floating clip moves down');
      }
      const reached = Math.max(...frames.map((f) => f.sl)) - Math.min(...frames.map((f) => f.sl));
      if (reached < 20) say(phase, 'the pages did not scroll across');
    } else if (phase.kind === 'carry' || phase.kind === 'toggle') {
      // After it is let go: the pages (and a floating clip with them) glide
      // to their place, once, one way, and stop.
      const after = frames.filter((f) => f.t >= phase.ended);
      report('the paper’s left edge', jolts(after, (f) => f.pl, 40));
      if (turns(after, (f) => f.pl, 1)) say(phase, 'the paper glides one way and then back');
      const widthMoves = Math.max(...frames.map((f) => Math.abs(f.pw - first.pw)));
      if (widthMoves > 0.5) say(phase, `the paper changes width by ${round(widthMoves)}px`);
      if (Math.max(...frames.map((f) => Math.abs(f.pt - first.pt))) > 1) say(phase, 'the paper moves down');
      if (after.length > 2 && after[0].cx != null) {
        // The clip only goes where the paper's glide takes it.
        const own = Math.max(...after.map((f) => Math.abs((f.cx - f.pl) - (after.at(-1).cx - after.at(-1).pl))));
        if (own > 1.5) say(phase, `the clip moves ${round(own)}px against the paper after it is let go`);
        const down = Math.max(...after.map((f) => Math.abs(f.cy - after.at(-1).cy)));
        if (down > 1.5 && phase.kind === 'carry') say(phase, `the clip moves ${round(down)}px down after it is let go`);
        if (Math.max(...after.map((f) => Math.abs(f.cw - after.at(-1).cw))) > 1.5) say(phase, 'the clip changes size after it is let go');
      }
      const still = frames.slice(-8);
      if (Math.max(...still.map((f) => Math.abs(f.pl - still[0].pl))) > 0.5) say(phase, 'the paper has not come to rest');
    } else if (phase.kind === 'pinch-clip') {
      const widthMoves = Math.max(...frames.map((f) => Math.abs(f.pw - first.pw)));
      if (widthMoves > 0.5) say(phase, `the paper changes width by ${round(widthMoves)}px under a pinch in the clip`);
      report('the paper’s left edge', jolts(frames, (f) => f.pl, 30));
      report('the clip’s width', jolts(frames, (f) => f.cw, 40));
      if (turns(frames.filter((f) => f.t <= phase.ended + 60), (f) => f.cw, 2)) say(phase, 'the clip’s width turns back mid-pinch');
    } else if (phase.kind === 'window') {
      // The window's own steps are leaps; between them nothing should wander.
      if (first.cx != null && floating) {
        const last = frames.at(-1);
        const pin = along(first.cx, first.pl, first.pw);
        const stray = Math.abs(last.cx - (last.pl + pin.from * last.pw + pin.off));
        if (stray > 2) say(phase, `the floating clip ends ${round(stray)}px across from its spot`);
      }
      const still = frames.slice(-8);
      if (Math.max(...still.map((f) => Math.abs(f.pl - still[0].pl))) > 0.5) say(phase, 'the paper has not come to rest');
    }
  }
  outcome = { problems, frames: rec.length, gap: Math.round(worstGap) };
  if (!process.env.PAPOL_SMOOTHNESS_BRIEF) {
    console.log(`${clipName} (${clip.note}), ${actName}: ${rec.length} frames`);
    for (const phase of phases) {
      const frames = rec.filter((f) => f.t >= phase.began - 20 && f.t <= phase.settled);
      const moves = (read) => frames.slice(1).map((f, i) => Math.abs(read(f) - read(frames[i]))).sort((a, b) => a - b);
      const line = (read) => { const m = moves(read); return `${round(pick(m, 0.5))} / ${round(pick(m, 0.95))} / ${round(m.at(-1) ?? 0)}`; };
      console.log(`  ${phase.name}: px a frame, median / p95 / most: paper left ${line((f) => f.pl)}, top ${line((f) => f.pt)}, width ${line((f) => f.pw)}; clip across ${line((f) => f.cx ?? 0)}, down ${line((f) => f.cy ?? 0)}`);
    }
    console.log(problems.length ? `  FAIL\n    ${problems.join('\n    ')}` : '  ok');
  }
  if (process.env.PAPOL_SMOOTHNESS_FRAMES) {
    const { writeFile } = await import('node:fs/promises');
    await writeFile(process.env.PAPOL_SMOOTHNESS_FRAMES, JSON.stringify({ rec, phases }));
  }
} catch (error) {
  outcome = { problems: [`did not run: ${error.message}`], frames: 0, gap: 0 };
  if (!process.env.PAPOL_SMOOTHNESS_BRIEF) console.error(error);
} finally {
  console.log(`RESULT ${JSON.stringify(outcome)}`);
  await browser.stop();
  await server.close();
}
