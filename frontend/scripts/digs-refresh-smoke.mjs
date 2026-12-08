import assert from 'node:assert/strict';
import { Browser } from '../../scripts/share-e2e/cdp.mjs';
import { P_LEARN, PROJECT, projectServer } from './fixtures/projectPages.mjs';

// A dig written in the viewer shows in the project's lounge. On the Mac the
// viewer is a window of its own, so the project page never saw the dig
// arrive and kept its old list until it was opened again. It fetches the
// project again when its window comes back.
const server = await projectServer();
const browser = new Browser();
// The lounge gathers a paper's digs under its row, which says how many.
const COUNT = '[...document.querySelectorAll(".project-desk [data-dig-count]")].reduce((sum, row) => sum + Number(row.dataset.digCount), 0)';
const rows = () => browser.evaluate(`return ${COUNT};`);
try {
  await server.listen();
  await browser.start();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 1, mobile: false, width: 1440, height: 900 });
  await browser.navigate(`${origin}/project/${PROJECT}?shell=desktop`);
  await browser.waitFor("document.querySelector('.project-tabs')", { timeout: 40_000, what: 'the project desk' });
  await browser.evaluate("document.getElementById('project-tab-lounge').click(); return true;");
  await browser.waitFor("document.querySelector('.project-desk [data-dig-count]')", { what: 'the digs in the lounge' });
  const before = await rows();

  // Written elsewhere, as the viewer's window does, straight to the service.
  const text = 'Written in the viewer window.';
  await browser.evaluate(`return fetch('/api/projects/${PROJECT}/digs', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ subject: 'paper:${P_LEARN}', text: ${JSON.stringify(text)} }),
  }).then((r) => r.ok);`);
  assert.equal(await rows(), before, 'the page does not know of the dig while its window is behind');

  await browser.evaluate("window.dispatchEvent(new Event('focus')); return true;");
  await browser.waitFor(`${COUNT} === ${before + 1}`, { what: 'the new dig in the lounge' });
} finally {
  await browser.stop();
  await server.close();
}
console.log('digs refresh: a dig written in another window shows in the lounge when the project window comes back');
