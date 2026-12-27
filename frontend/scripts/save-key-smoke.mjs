import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Browser } from '../../scripts/share-e2e/cdp.mjs';
import { P_ERROR, projectServer } from './fixtures/projectPages.mjs';

// ⌘↩ (Ctrl+Enter off a Mac) in a paper's summary box saves the summary, as
// its Save button does, and so it does in the box for why the paper matters.
//
//   node scripts/save-key-smoke.mjs [out dir [before|after]]
//
// With an out dir, pictures of each box after the keys are kept there,
// named by the second word.
const [out, stage = 'after'] = process.argv.slice(2);
const SUMMARY = 'Models the residual error of a lagging loop and fits the delay per night.';
const server = await projectServer();
const browser = new Browser();
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const count = (selector) => browser.evaluate(`return document.querySelectorAll(${JSON.stringify(selector)}).length;`);
// 4 is ⌘ and 2 is Ctrl, to the browser.
const saveKey = async (modifiers) => {
  for (const type of ['keyDown', 'keyUp']) {
    await browser.send('Input.dispatchKeyEvent', { type, modifiers, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  }
  await pause(600);
};
const shot = async (name) => {
  if (!out) return;
  await mkdir(resolve(out), { recursive: true });
  const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(resolve(out), `${stage}-${name}.png`), Buffer.from(data, 'base64'));
};
const saves = stage === 'after';
try {
  await server.listen();
  await browser.start();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: out ? 2 : 1, mobile: false, width: 1280, height: 860 });
  await browser.navigate(`${origin}/paper/${P_ERROR.slice(0, 32)}?shell=web`);
  await browser.waitFor("document.querySelector('.paper-jacket .inline-thought-text')", { timeout: 40_000, what: "the paper's jacket" });
  await pause(1200);

  // The summary, with ⌘↩.
  await browser.evaluate("[...document.querySelectorAll('.summary-block button')].find((b) => b.textContent.trim() === 'Add a summary').click(); return true;");
  await browser.waitFor("document.activeElement.closest('.summary-block .inline-edit')", { what: "the summary's box" });
  await browser.send('Input.insertText', { text: SUMMARY });
  await saveKey(4);
  await browser.evaluate("document.querySelector('.summary-block').scrollIntoView({ block: 'center' }); return true;");
  await shot('summary');
  if (saves) {
    assert.equal(await count('.paper-jacket .summary-block .inline-edit'), 0, "⌘↩ closes the summary's box");
    assert.equal(await browser.evaluate("return document.querySelector('.paper-jacket .summary-text')?.innerText.trim();"), SUMMARY, 'with the summary saved as it was written, and no line added to it');

    // Reworded, with Ctrl+Enter.
    await browser.evaluate("document.querySelector('.summary-block .summary-edit').click(); return true;");
    await browser.waitFor("document.activeElement.closest('.summary-block .inline-edit')", { what: "the summary's box again" });
    await browser.send('Input.insertText', { text: ' Then it tests the fit.' });
    await saveKey(2);
    assert.equal(await browser.evaluate("return document.querySelector('.paper-jacket .summary-text')?.innerText.trim();"), `${SUMMARY} Then it tests the fit.`, 'Ctrl+Enter saves it too');

    // Why it matters.
    await browser.evaluate("document.querySelector('.inline-thought .summary-edit').click(); return true;");
    await browser.waitFor("document.activeElement.matches('.inline-thought .inline-edit-box')", { what: 'the box for why it matters' });
    await browser.send('Input.insertText', { text: ' Read it twice.' });
    await saveKey(4);
    assert.equal(await count('.paper-jacket .inline-thought .inline-edit-box'), 0, '⌘↩ closes the box for why it matters');
  }
} finally {
  await browser.stop();
  await server.close();
}
console.log('save key: ⌘↩ and Ctrl+Enter save a paper\'s summary, and why it matters');
