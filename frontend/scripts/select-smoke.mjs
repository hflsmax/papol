import assert from 'node:assert/strict';
import { Browser } from '../../scripts/share-e2e/cdp.mjs';
import { projectServer } from './fixtures/projectPages.mjs';

// Papol's dropdown (shared/ui/Select.jsx), driven as a person without a
// mouse and as a screen reader would meet it: on the Preferences page, whose
// every choice is one. What it is told to assistive technology, the keys a
// <select> has, the pointer, and the list rising over a field that has no
// room under it.
const server = await projectServer();
const browser = new Browser();
const key = async (name, { code = name, text, modifiers = 0 } = {}) => {
  await browser.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key: name, code, text, modifiers });
  await browser.send('Input.dispatchKeyEvent', { type: 'keyUp', key: name, code, modifiers });
  await new Promise((done) => setTimeout(done, 60));
};
const field = (id) => browser.evaluate(`
  const f = document.getElementById(${JSON.stringify(id)});
  const list = document.getElementById(f.getAttribute('aria-controls'));
  const active = f.getAttribute('aria-activedescendant');
  return {
    role: f.getAttribute('role'), tag: f.tagName, popup: f.getAttribute('aria-haspopup'),
    expanded: f.getAttribute('aria-expanded'), value: f.textContent.trim(),
    label: document.querySelector('label[for="' + f.id + '"]')?.textContent.trim() ?? null,
    focused: document.activeElement === f,
    list: list && { role: list.getAttribute('role'), up: list.classList.contains('is-up'), options: [...list.children].map((o) => o.textContent.trim()), roles: [...new Set([...list.children].map((o) => o.getAttribute('role')))], selected: [...list.children].filter((o) => o.getAttribute('aria-selected') === 'true').map((o) => o.textContent.trim()) },
    active: active ? document.getElementById(active)?.textContent.trim() ?? 'missing' : null,
    theme: localStorage.getItem('papol-theme') ?? document.documentElement.dataset.theme ?? null,
  };`);
try {
  await server.listen();
  await browser.start();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 1, mobile: false, width: 1280, height: 800 });
  await browser.navigate(`${origin}/profile?shell=web`);
  // The page has its activity, or has said there is none: the fixture's
  // sittings are at 9:30 and 14:00, so early on a Monday the week is empty.
  await browser.waitFor("document.querySelector('.you-page :is(.activity-block, .activity-empty)')", { timeout: 40_000, what: 'the You page' });
  await browser.evaluate("document.getElementById('you-tab-preferences').click(); return true;");
  await browser.waitFor("document.getElementById('preference-theme')", { what: 'the preferences' });
  assert.equal(await browser.evaluate("return document.querySelectorAll('select').length;"), 0, 'no native <select> is left on the page');

  // Closed: a combobox named by its label, saying its value.
  let at = await field('preference-theme');
  assert.deepEqual([at.tag, at.role, at.popup, at.expanded, at.label, at.value], ['BUTTON', 'combobox', 'listbox', 'false', 'Theme', 'Same as system']);
  assert.equal(at.list, null);

  // Down opens it on what is chosen; the keyboard stays on the field.
  await browser.evaluate("document.getElementById('preference-theme').focus(); return true;");
  await key('ArrowDown');
  at = await field('preference-theme');
  assert.equal(at.expanded, 'true');
  assert.deepEqual(at.list, { role: 'listbox', up: false, options: ['Same as system', 'Light', 'Dark'], roles: ['option'], selected: ['Same as system'] });
  assert.equal(at.active, 'Same as system');
  assert.equal(at.focused, true);

  // Down, End, Home and a letter walk the list; nothing is chosen yet.
  await key('ArrowDown');
  assert.equal((await field('preference-theme')).active, 'Light');
  await key('End');
  assert.equal((await field('preference-theme')).active, 'Dark');
  await key('Home');
  assert.equal((await field('preference-theme')).active, 'Same as system');
  await key('d', { code: 'KeyD', text: 'd' });
  assert.equal((await field('preference-theme')).active, 'Dark');
  assert.equal((await field('preference-theme')).value, 'Same as system');

  // Escape puts the list away and changes nothing.
  await key('Escape');
  at = await field('preference-theme');
  assert.deepEqual([at.expanded, at.value, at.focused, at.list], ['false', 'Same as system', true, null]);

  // Enter opens; Down and Enter choose.
  await key('Enter', { text: '\r' });
  await key('ArrowDown');
  await key('ArrowDown');
  await key('Enter', { text: '\r' });
  at = await field('preference-theme');
  assert.deepEqual([at.expanded, at.value, at.focused], ['false', 'Dark', true]);
  assert.equal(await browser.evaluate("return document.documentElement.dataset.theme ?? getComputedStyle(document.documentElement).colorScheme;").then((t) => /dark/.test(t)), true, 'the theme followed the choice');

  // A letter on the closed field opens the list at the line it begins;
  // Tab chooses that line on its way out.
  await key('l', { code: 'KeyL', text: 'l' });
  assert.equal((await field('preference-theme')).active, 'Light');
  await key('Tab');
  at = await field('preference-theme');
  assert.deepEqual([at.expanded, at.value, at.focused], ['false', 'Light', false]);

  // The pointer: a press opens, a press on a line chooses and the keyboard
  // is back on the field.
  const press = async (selector) => {
    const { x, y } = await browser.evaluate(`const box = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 };`);
    await browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await browser.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await browser.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    await new Promise((done) => setTimeout(done, 80));
  };
  await press('#preference-theme');
  assert.equal((await field('preference-theme')).expanded, 'true');
  await press('#preference-theme-list [role="option"]:first-child');
  at = await field('preference-theme');
  assert.deepEqual([at.expanded, at.value, at.focused], ['false', 'Same as system', true]);
  // A press anywhere else puts an open list away.
  await press('#preference-theme');
  await press('.panel-title');
  assert.equal((await field('preference-theme')).expanded, 'false');

  // With no room under its field, the list rises over it, inside the window.
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 1, mobile: false, width: 1280, height: 420 });
  const low = await browser.evaluate("const all = document.querySelectorAll('.preferences-panel [role=combobox]'); const f = all[all.length - 1]; f.scrollIntoView({ block: 'end' }); f.focus(); return f.id;");
  await key('ArrowDown');
  at = await field(low);
  assert.equal(at.list.up, true, 'the list rises');
  const box = await browser.evaluate(`const b = document.getElementById(${JSON.stringify(low)} + '-list').getBoundingClientRect(); return { top: b.top, bottom: b.bottom, height: innerHeight };`);
  assert.ok(box.top >= 0 && box.bottom <= box.height, `the list is inside the window: ${JSON.stringify(box)}`);
  await key('Escape');
} finally {
  await browser.stop();
  await server.close();
}
console.log('select: the dropdown is named, walked, chosen from and put away by keyboard and by pointer');
