import assert from 'node:assert/strict';
import { Browser } from '../../scripts/share-e2e/cdp.mjs';
import { P_ERROR, PROJECT, projectServer } from './fixtures/projectPages.mjs';

// A brief's boxes open only when pressed. An editable box at rest let
// the browser put the caret in it for a press on blank page beside it, so
// a press anywhere on the desk opened the nearest box. The box that posts
// in a dig is not there at all until its bubble, Reply, is pressed.
const paper = P_ERROR.slice(0, 32);
const server = await projectServer();
const browser = new Browser();
const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const press = async (x, y) => {
  for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) {
    await browser.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  }
  await pause(150);
};
const active = () => browser.evaluate("return document.activeElement.classList.contains('md-field');");
try {
  await server.listen();
  await browser.start();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 1, mobile: false, width: 1440, height: 1000 });
  await browser.navigate(`${origin}/project/${PROJECT}`);
  await browser.waitFor("document.querySelector('.project-tabs')", { timeout: 40_000, what: 'the project desk' });
  await browser.evaluate("document.getElementById('project-tab-papers').click(); return true;");
  await browser.waitFor("document.querySelector('.project-paper')", { what: 'the papers tab' });
  await browser.evaluate(`document.querySelector('[data-paper^="${paper}"]').click(); return true;`);
  await browser.waitFor("document.querySelector('.project-paper-open .talk-post-reply')", { what: 'the brief' });
  await pause(500);

  // Blank page level with each box, left of the brief and just above it.
  const boxes = await browser.evaluate(`return [...document.querySelectorAll('.project-paper-open .md-field')]
    .map((f) => f.getBoundingClientRect()).filter((r) => r.bottom < innerHeight)
    .map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height }));`);
  assert.ok(boxes.length >= 1, 'the brief shows the box a dig is started in');
  assert.equal(await browser.evaluate("return document.querySelectorAll('.project-paper-open .talk-reply-box').length;"), 0, 'a dig shows no box that posts until Reply is pressed');
  const panelLeft = await browser.evaluate("return document.querySelector('.project-paper-open').getBoundingClientRect().x;");
  for (const box of boxes) {
    for (const [x, y] of [[panelLeft - 40, box.y + box.h / 2], [box.x + box.w / 2, box.y - 2]]) {
      const blank = await browser.evaluate(`const h = document.elementFromPoint(${x}, ${y}); return Boolean(h) && !h.closest('a, button, [tabindex], .project-paper');`);
      if (!blank) continue;
      await browser.evaluate('document.activeElement.blur(); return true;');
      await press(x, y);
      assert.equal(await active(), false, `a press on blank page at ${Math.round(x)},${Math.round(y)} left the box beside it shut`);
    }
  }

  // The box itself, pressed, takes the caret and what is typed.
  const [first] = boxes;
  await press(first.x + first.w / 2, first.y + first.h / 2);
  assert.equal(await active(), true, 'a press on the box puts the caret in it');
  await browser.send('Input.insertText', { text: 'hello' });
  assert.equal(await browser.evaluate('return document.activeElement.innerText.trim();'), 'hello');
  await browser.evaluate('document.activeElement.blur(); return true;');

  // Reached from the keyboard or from code, it takes typing too.
  await browser.evaluate("document.querySelector('.project-paper-open .md-field').focus(); return true;");
  await browser.send('Input.insertText', { text: ' typed' });
  assert.equal(await browser.evaluate('return document.activeElement.innerText.trim();'), 'hello typed');
  await browser.evaluate('document.activeElement.blur(); return true;');

  // Reply is a bubble on the top line of the last thing said in each dig,
  // straight after the button that offers the emoji, both shown at rest.
  assert.equal(await browser.evaluate(`return [...document.querySelectorAll('.project-paper-open .talk-card')].filter((c) => c.querySelector('.talk-post')).every((c) => {
    const said = [...c.querySelectorAll('.talk-post')];
    const word = c.querySelectorAll('.talk-post-reply');
    return word.length === 1 && word[0].closest('.talk-post') === said.at(-1) && word[0].parentElement.matches('.talk-post-head > .talk-post-actions')
      && word[0].previousElementSibling?.matches('.reaction-add') && getComputedStyle(word[0].parentElement).opacity === '1'
      && word[0].getAttribute('aria-label') === 'Reply' && word[0].textContent === '';
  });`), true, 'Reply stands beside the emoji button on the top line of the last thing said in each dig');

  // Reply pressed brings the box that posts, with the caret in it; left
  // empty, it folds away again.
  await browser.evaluate("document.querySelector('.project-paper-open .talk-post-reply').click(); return true;");
  await browser.waitFor("document.activeElement.closest('.project-paper-open .talk-reply-box')", { what: 'the box that posts' });
  await browser.send('Input.insertText', { text: 'a post' });
  assert.equal(await browser.evaluate('return document.activeElement.innerText.trim();'), 'a post');
  const boxesOpen = "document.querySelectorAll('.project-paper-open .talk-reply-box').length";
  const before = await browser.evaluate(`return ${boxesOpen};`);
  await browser.evaluate("document.execCommand('selectAll'); document.execCommand('delete'); return true;");
  await pause(150);
  await browser.evaluate('document.activeElement.blur(); return true;');
  await browser.waitFor(`${boxesOpen} === ${before - 1}`, { what: 'the box left empty to fold away' });

  // A post sent takes its box with it: Reply is on what was just said.
  const dig = "[...document.querySelectorAll('.project-paper-open .talk-card')].find((c) => c.textContent.includes('Section 3'))";
  await browser.evaluate(`${dig}.querySelector('.talk-post-reply').click(); return true;`);
  await browser.waitFor("document.activeElement.closest('.project-paper-open .talk-reply-box')", { what: 'the box that posts, again' });
  await browser.send('Input.insertText', { text: 'a post sent' });
  await pause(150);
  const sendAt = await browser.evaluate("const b = document.querySelector('.project-paper-open .talk-reply-box .talk-send').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 };");
  await press(sendAt.x, sendAt.y);
  await browser.waitFor(`${dig}.querySelector('.talk-post-reply')?.closest('.talk-post').textContent.includes('a post sent')`, { what: 'Reply on the post just sent' });
  assert.equal(await browser.evaluate(`return ${boxesOpen};`), before - 1, 'a post sent takes its box with it');
} finally {
  await browser.stop();
  await server.close();
}
console.log('post box: a press on blank page beside a brief opens no box; a press on the box, or focus from code, takes typing; Reply brings the box that posts, and a post sent takes it away');
