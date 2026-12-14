import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// A paper set in TeX's own fonts, with no map to Unicode in the file, is
// copied as it is printed: its symbols are the symbols and not the letters
// an ordinary font has at their codes ("⊔ r2 ≤ ⊓ r1" was "t r2 ≤ u r1"),
// a sign TeX makes of two glyphs is the one sign, and an accent is on its
// letter (shared/texText.js). Driven on a page typeset for it
// (fixtures/tex-symbols.tex) with real mouse events and the browser's Copy.
//
//   node scripts/tex-copy-smoke.mjs
//   PAPOL_SHOTS=dir node scripts/tex-copy-smoke.mjs   (keeps a picture of each line selected, with what Copy gave)
//   PAPOL_TEX_AS_COPIED=1 PAPOL_SHOTS=dir node …        (pictures only, nothing is checked: for a build without this)
const shots = process.env.PAPOL_SHOTS;
const picturesOnly = process.env.PAPOL_TEX_AS_COPIED === '1';
process.env.PAPOL_FIXTURE_PDF ||= fileURLToPath(new URL('./fixtures/tex-symbols.pdf', import.meta.url));
process.env.PAPOL_FIXTURE_TITLE ||= 'Symbols and accents in TeX’s fonts';
// Nothing written on the pages: a drag over another paper's marks would pick those up.
process.env.PAPOL_FIXTURE_BARE ||= '1';
const { Browser, checker } = await import('../../scripts/share-e2e/cdp.mjs');
const { PAPER, viewerServer } = await import('./fixtures/projectViewer.mjs');

const server = await viewerServer();
const browser = new Browser();
const checks = checker(browser);
const check = picturesOnly ? () => {} : checks.check;

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const mouse = (type, { x, y }, buttons = 1) => browser.send('Input.dispatchMouseEvent', {
  type, x, y, button: buttons || type !== 'mouseMoved' ? 'left' : 'none', buttons, clickCount: 1, pointerType: 'mouse',
});
const pressCopy = () => browser.send('Input.dispatchKeyEvent', {
  type: 'rawKeyDown', key: 'c', code: 'KeyC', windowsVirtualKeyCode: 67, modifiers: 2, commands: ['copy'],
});
const copied = () => browser.evaluate('const last = window.__copies.at(-1); return last ?? null;');

// Each line of the page: words that begin it and end it as pdf.js reads
// them with or without this, and what Copy is to give.
const LINES = [
  { name: 'symbols', from: 'The join exists when', to: 'holds.', gives: 'The join exists when ⊔r₂ ≤ ⊓r₁ holds.' },
  { name: 'two-glyph-signs', from: 'Stores satisfy', to: '.', gives: 'Stores satisfy m ↦ v and m ∉ S and a ≠ b.' },
  { name: 'turnstile', from: 'Typing reads', to: '.', gives: 'Typing reads Γ ⊢ e: ⊤ at level ℓ.' },
  { name: 'brackets', from: 'We write', to: '.', gives: 'We write ⟦e⟧ and ⌊x⌋ for x ∈ ℝ.' },
  { name: 'accents', from: 'Henri Poincar', to: 'cois Pottier.', gives: 'Henri Poincaré, Paul Erdős, Bernhard Schölkopf, François Pottier.' },
  { name: 'indices', from: 'Indices', to: '3', gives: 'Indices x²ᵢ + eₙ₊₁ ≤ t^ℓⱼ and pc_ε, with a note.3' },
  { name: 'letters', from: 'Then', to: '.', gives: 'Then 𝔼[n] ∈ 𝔽 and 𝔤 ⊆ 𝔖.' },
  { name: 'more-accents', from: 'A na', to: 'Cech.', gives: 'A naïve café in Vie.t Nam, by Jiří Čech.' },
];

try {
  await server.listen();
  await browser.start();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: shots ? 2 : 1, mobile: false, width: 1280, height: 860 });
  await browser.navigate(`${origin}/viewer/?pdf=${PAPER}`);
  await browser.waitFor(`document.querySelector('.pdf-page[data-page="1"] canvas') && document.querySelector('.pdf-page[data-page="1"] .textLayer span')`,
    { timeout: 60_000, what: 'page 1 and its text' });
  await pause(800);
  await browser.evaluate(`window.__copies = [];
    window.addEventListener('copy', (event) => {
      window.__copies.push(event.defaultPrevented ? event.clipboardData.getData('text/plain') : getSelection().toString());
    });
    return true;`);

  for (const line of LINES) {
    // The line's first span, and the last span on its row that ends as the line does.
    const find = `
      const spans = [...document.querySelectorAll('.pdf-page[data-page="1"] .textLayer > span')];
      const first = spans.find((s) => s.textContent.startsWith(${JSON.stringify(line.from)}));`;
    await browser.evaluate(`${find} first?.scrollIntoView({ block: 'center' }); return true;`);
    await pause(400);
    const at = await browser.evaluate(`${find}
      if (!first) return null;
      const from = first.getBoundingClientRect();
      const row = spans.filter((s) => { const b = s.getBoundingClientRect(); return b.width && Math.abs((b.top + b.bottom) / 2 - (from.top + from.bottom) / 2) < from.height * 0.5; });
      const last = row.filter((s) => s.textContent.trimEnd().endsWith(${JSON.stringify(line.to)})).at(-1);
      if (!last) return null;
      const to = last.getBoundingClientRect();
      return { start: { x: from.left + 1, y: (from.top + from.bottom) / 2 }, end: { x: to.right - 0.5, y: (to.top + to.bottom) / 2 } };`);
    if (!at) {
      check(`the line "${line.from}…" is on the page`, false);
      continue;
    }
    await mouse('mouseMoved', at.start, 0);
    await mouse('mousePressed', at.start);
    for (let step = 1; step <= 8; step += 1) {
      await mouse('mouseMoved', { x: at.start.x + (at.end.x - at.start.x) * (step / 8), y: at.start.y + (at.end.y - at.start.y) * (step / 8) });
    }
    await mouse('mouseReleased', at.end, 0);
    await pause(500);
    await pressCopy();
    const text = await copied();
    check(`Copy gives "${line.gives}"`, text === line.gives, JSON.stringify(text));
    if (shots) {
      // What Copy gave, written under the page for the picture.
      await browser.evaluate(`
        const note = document.createElement('div');
        note.id = 'copied-note';
        note.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:99999;max-width:86vw;padding:14px 20px;border-radius:10px;background:#1f2328;color:#fff;font:500 19px/1.4 ui-monospace,Menlo,monospace;box-shadow:0 6px 24px rgba(0,0,0,.35)';
        note.textContent = 'Copied: ' + ${JSON.stringify(text ?? '(nothing)')};
        document.body.append(note); return true;`);
      await mkdir(shots, { recursive: true });
      const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
      await writeFile(join(shots, `${line.name}.png`), Buffer.from(data, 'base64'));
      await browser.evaluate(`document.getElementById('copied-note')?.remove(); return true;`);
    }
    // Let go of the selection before the next line's.
    await mouse('mousePressed', { x: 8, y: 400 });
    await mouse('mouseReleased', { x: 8, y: 400 }, 0);
    await pause(200);
  }

  await checks.settle();
} finally {
  await browser.stop();
  await server.close();
}
if (checks.failures) process.exit(1);
