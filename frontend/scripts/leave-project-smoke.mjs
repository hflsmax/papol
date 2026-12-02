import assert from 'node:assert/strict';
import { Browser } from '../../scripts/share-e2e/cdp.mjs';
import { PROJECT, projectServer } from './fixtures/projectPages.mjs';

// A project opened by someone who is no longer in it: they left, or its
// keeper removed them. The server then sends only its name and who is in
// it, with no papers, and the page that counted its papers anyway fell
// over ("undefined is not an object (evaluating 'p.papers.some')"). It
// shows the closed project instead, in the tab that had it open as a
// member and when it is opened afresh.
const server = await projectServer();
const browser = new Browser();
const closed = "document.querySelector('.project-closed') && !document.querySelector('.project-tabs')";
const text = () => browser.evaluate("return document.body.innerText;");
try {
  await server.listen();
  await browser.start();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 1, mobile: false, width: 1280, height: 781 });
  await browser.navigate(`${origin}/project/${PROJECT}`);
  await browser.waitFor("document.querySelector('.project-tabs')", { timeout: 40_000, what: 'the project desk, as a member' });

  // Left elsewhere, straight to the service; this tab asks again when it
  // comes back to the front.
  await browser.evaluate(`return fetch('/api/projects/${PROJECT}/members/a1b2c3d4-0000-4000-8000-000000000001', { method: 'DELETE' }).then((r) => r.ok);`);
  await browser.evaluate("window.dispatchEvent(new Event('focus')); return true;");
  await browser.waitFor(closed, { what: 'the closed project in the tab that had it open' });
  assert.match(await text(), /Adaptive optics control[\s\S]*By invitation\. Kept by Ana Reyes\./);

  // Opened afresh, from what the browser kept of it.
  await browser.evaluate('location.reload(); return true;');
  await browser.waitFor(closed, { timeout: 40_000, what: 'the closed project, opened again' });
  const shown = await text();
  assert.match(shown, /By invitation\. Kept by Ana Reyes\./);
  assert.doesNotMatch(shown, /Something went wrong|Report this problem/);
} finally {
  await browser.stop();
  await server.close();
}
console.log('leave project: a project opened by someone no longer in it shows as closed');
