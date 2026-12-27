import assert from 'node:assert/strict';
import { Browser } from '../../scripts/share-e2e/cdp.mjs';
import { PROJECT, projectServer } from './fixtures/projectPages.mjs';

// A row of a project's Papers or Boards unfolds where it is pressed. Words
// marked on it with the pointer are not a press: the row stays as it was,
// folded or unfolded, and the words stay marked. That holds for the title
// too, which is a button and so would not otherwise be marked at all.
const server = await projectServer();
const browser = new Browser();
const mouse = (type, x, y, buttons = 1) => browser.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 });
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const place = (selector) => browser.evaluate(`const box = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
  return { x: box.left + 2, y: box.top + box.height / 2, to: box.left + Math.min(box.width - 2, 140) };`);
// The pointer pressed at the start of the words and let go further along them.
const mark = async (selector) => {
  const { x, y, to } = await place(selector);
  await mouse('mouseMoved', x, y, 0);
  await pause(150);
  await mouse('mousePressed', x, y);
  for (let step = 1; step <= 6; step += 1) { await pause(30); await mouse('mouseMoved', x + ((to - x) * step) / 6, y); }
  await mouse('mouseReleased', to, y, 0);
  await pause(250);
  return browser.evaluate('return window.getSelection().toString();');
};
const press = async (selector) => {
  const { x, y } = await place(selector);
  await mouse('mouseMoved', x, y, 0);
  await mouse('mousePressed', x, y);
  await mouse('mouseReleased', x, y, 0);
  await pause(250);
};
const unfolded = (rows) => browser.evaluate(`return document.querySelectorAll('${rows}.is-selected').length;`);
const tab = async (name, rows) => {
  await browser.evaluate(`document.getElementById('project-tab-${name}').click(); return true;`);
  await browser.waitFor(`document.querySelector('${rows}')`, { what: `the ${name}` });
  await pause(300);
};
try {
  await server.listen();
  await browser.start();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 1, mobile: false, width: 1440, height: 900 });
  await browser.navigate(`${origin}/project/${PROJECT}?shell=web`);
  await browser.waitFor("document.querySelector('.project-tabs')", { timeout: 40_000, what: 'the project' });

  for (const [name, rows] of [['papers', '.project-paper'], ['boards', '.project-board']]) {
    await tab(name, rows);
    // Folded: the title's words marked, then the line under it.
    for (const words of ['.project-row-open', '.project-row-words > :not(h4)']) {
      assert.notEqual(await mark(`${rows} ${words}`), '', `${name}: the words of ${words} are marked`);
      assert.equal(await unfolded(rows), 0, `${name}: the row stays folded with ${words} marked`);
    }
    // A press still unfolds it; unfolded, words marked leave it so.
    await press(`${rows} .project-row-open`);
    assert.equal(await unfolded(rows), 1, `${name}: a press unfolds the row`);
    for (const words of ['.project-row-open', '.project-row-words > :not(h4)']) {
      assert.notEqual(await mark(`${rows}.is-selected ${words}`), '', `${name}: the words of ${words} are marked, unfolded`);
      assert.equal(await unfolded(rows), 1, `${name}: the row stays unfolded with ${words} marked`);
    }
    await press(`${rows}.is-selected .project-row-open`);
    assert.equal(await unfolded(rows), 0, `${name}: a press folds the row`);
  }
} finally {
  await browser.stop();
  await server.close();
}
console.log('select row: words marked on a project row leave it folded or unfolded as it was');
