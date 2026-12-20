import { Browser } from '../../scripts/share-e2e/cdp.mjs';
import { PROJECT, projectServer } from './fixtures/projectPages.mjs';

// The nook stays mounted under a project opened in it, and names the
// project and wears its news dot in its own lists. What is done on the
// project's page reaches those lists: they kept the dot after all of the
// project's news was read, and the old name after a rename, until the
// page was loaded again.
const server = await projectServer();
const browser = new Browser();
const ROW = `document.querySelector('.desk-project[href$="/project/${PROJECT}"]')`;
try {
  await server.listen();
  await browser.start();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 1, mobile: false, width: 1440, height: 900 });
  await browser.navigate(`${origin}/`);
  await browser.waitFor(`${ROW}?.querySelector('.news-dot')`, { timeout: 40_000, what: 'the project in the nook, with its news dot' });

  // Into the project, and all of its news read there.
  await browser.evaluate(`${ROW}.click(); return true;`);
  await browser.waitFor("document.querySelector('.project-mark-all')", { timeout: 40_000, what: 'the project, with news to mark as seen' });
  await browser.evaluate("document.querySelector('.project-mark-all').click(); return true;");
  await browser.waitFor("!document.querySelector('.project-mark-all') && !document.querySelector('.project-page .news-dot')", { what: 'the project with nothing new in it' });

  // Home, by Papol's mark: the project is new no longer there either.
  await browser.evaluate("document.querySelector('.way-mark').click(); return true;");
  await browser.waitFor(`location.pathname === '/' && ${ROW} && !document.querySelector('.project-page')`, { what: 'the nook again' });
  await browser.waitFor(`!${ROW}.querySelector('.news-dot')`, { what: 'the project in the nook without its dot' });

  // Renamed on its page: the nook says the new name when it is come back to.
  await browser.evaluate(`${ROW}.click(); return true;`);
  await browser.waitFor("document.querySelector('.project-title-input')", { what: 'the project, its name a field' });
  const renamed = 'Loop control, learned';
  await browser.evaluate(`const field = document.querySelector('.project-title-input'); field.focus();
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, ${JSON.stringify(renamed)});
    field.dispatchEvent(new Event('input', { bubbles: true })); return true;`);
  await browser.waitFor(`document.querySelector('.project-title-input').value === ${JSON.stringify(renamed)}`, { what: 'the new name typed' });
  await browser.evaluate("document.querySelector('.project-title-input').blur(); return true;");
  await browser.evaluate("document.querySelector('.way-mark').click(); return true;");
  await browser.waitFor(`${ROW}?.textContent.includes(${JSON.stringify(renamed)})`, { what: 'the new name in the nook' });
} finally {
  await browser.stop();
  await server.close();
}
console.log('views in step: a project read or renamed on its page shows so in the nook');
