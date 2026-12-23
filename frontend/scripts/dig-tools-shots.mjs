import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Browser } from '../../scripts/share-e2e/cdp.mjs';
import { P_SURVEY, projectServer, undug } from './fixtures/projectPages.mjs';

// Pictures of the box a dig is written in, and the box it is reworded in,
// on a paper's jacket.
//
//   node scripts/dig-tools-shots.mjs <out dir> [before|after]
const [out, stage = 'after'] = process.argv.slice(2);
const CARD = '#your-dig > .talk-card';
const server = await projectServer();
const browser = new Browser();
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const click = (selector) => browser.evaluate(`const at = document.querySelector(${JSON.stringify(selector)}); at?.scrollIntoView({ block: 'center' }); at?.click(); return Boolean(at);`);
const type = async (selector, text) => {
  await browser.evaluate(`document.querySelector(${JSON.stringify(selector)}).focus(); return true;`);
  await browser.send('Input.insertText', { text });
  await pause(150);
};
const shot = async (name) => {
  await mkdir(resolve(out), { recursive: true });
  await browser.evaluate(`document.querySelector('${CARD}').scrollIntoView({ block: 'center' }); return true;`);
  await pause(300);
  const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(resolve(out), `${stage}-${name}.png`), Buffer.from(data, 'base64'));
};
const jacket = async (origin, ready, what) => {
  await browser.navigate(`${origin}/paper/${P_SURVEY.slice(0, 32)}?shell=web`);
  await browser.waitFor(`document.querySelector(${JSON.stringify(ready)})`, { timeout: 40_000, what });
  await pause(800);
  await browser.evaluate("[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); return true;");
  await pause(200);
};
try {
  await server.listen();
  await browser.start();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  for (const [width, height, size] of [[1100, 640, 'wide'], [390, 760, 'phone']]) {
    await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 2, mobile: false, width, height });
    undug.yes = false;
    await jacket(origin, `${CARD} .talk-post.is-mine .talk-post-body`, 'their dig on the paper');
    await click(`${CARD} .talk-post.is-mine button[aria-label="Edit"]`);
    await browser.waitFor(`document.querySelector('${CARD} .talk-post-edit')`, { what: "the box the dig's words are reworded in" });
    await pause(300);
    await shot(`jacket-reword-${size}`);
    if (await click(`${CARD} .talk-post-edit button[aria-label="Formatting"]`)) { await pause(200); await shot(`jacket-reword-expanded-${size}`); }
    undug.yes = true;
    await jacket(origin, `${CARD} .talk-dig-new .md-field`, 'the box their dig is written in');
    await shot(`jacket-new-rest-${size}`);
    await type(`${CARD} .talk-dig-new .md-field .cm-content`, 'The taxonomy in **section 2** is the one to use. #thesis');
    await shot(`jacket-new-${size}`);
    if (await click(`${CARD} .talk-dig-new button[aria-label="Formatting"]`)) { await pause(200); await shot(`jacket-new-expanded-${size}`); }
  }
} finally {
  undug.yes = false;
  await browser.stop();
  await server.close();
}
