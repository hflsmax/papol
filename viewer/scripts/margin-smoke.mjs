import { Browser, checker } from '../../scripts/share-e2e/cdp.mjs';
import { PAPER, PROJECT, viewerServer } from './fixtures/projectViewer.mjs';

// A dig opened from the margin stands on a white card of its own, over the
// page when the window has no room past the faces. The Mac app's WebKit
// once left that card see-through: it hid the sheet with
// :has(.talk-card-body:empty) and never looked again once the words came,
// while the words inside showed. The card now says it is blank itself
// (data-blank), and this reads what the reader would see: a card that is
// shown, opaque white, over the page.
//
//   node scripts/margin-smoke.mjs
const server = await viewerServer();
const browser = new Browser();
const checks = checker(browser);
const { check } = checks;
try {
  await server.listen();
  await browser.start();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  // No room past the margin: the card opens over the page.
  await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: 1, mobile: false, width: 1100, height: 800 });
  await browser.navigate(`${origin}/viewer/?pdf=${PAPER}&project=${PROJECT}`);
  await browser.waitFor(`document.querySelector('.pdf-page[data-page="1"] canvas') && document.querySelectorAll('.dig-margin-face').length > 2`,
    { timeout: 60_000, what: 'the margin faces' });
  // A dig with news wears the gold dot on its face. Opened, it is read in
  // the project, so the dot is gone from the face at once and is not back
  // when the paper is opened again: the same mark the project's lounge
  // goes by. It once went only until the page was loaded again.
  const dotted = "document.querySelector('.dig-margin-face .news-dot')";
  check('a dig with news wears a dot on its face', await browser.evaluate(`return Boolean(${dotted});`));
  await browser.evaluate(`${dotted}.closest('.dig-margin-face').click(); return true;`);
  await browser.waitFor("document.querySelector('.dig-margin-card .talk-post')", { what: 'the new dig to open' });
  let marked = [];
  for (let i = 0; i < 40 && !marked.length; i += 1) {
    marked = await browser.evaluate("return fetch('/api/dig-reads').then((r) => r.json());");
    if (!marked.length) await new Promise((done) => setTimeout(done, 100));
  }
  check('opened, the dig is read in the project', marked.length === 1, JSON.stringify(marked));
  await browser.waitFor(`!${dotted}`, { what: 'the dot to go' });
  check('opened, the dig loses its dot', await browser.evaluate(`return !${dotted};`));
  await browser.navigate(`${origin}/viewer/?pdf=${PAPER}&project=${PROJECT}`);
  await browser.waitFor(`document.querySelector('.pdf-page[data-page="1"] canvas') && document.querySelectorAll('.dig-margin-face').length > 2`,
    { timeout: 60_000, what: 'the margin faces again' });
  check('the paper opened again, the dig read has no dot', await browser.evaluate(`return !${dotted};`));
  // A page that fits is held in the window's middle; wider than the window
  // it zooms about the pointer. The page once leapt between the two, back
  // under where the pinch began, as it outgrew the window, and to the
  // middle on the way back: most with a margin, whose room either side is
  // what it leapt across. Pinched in past the window's width and out
  // again, off to one side, it now moves a little each frame and no more.
  const pinch = async (deltaY) => {
    const lefts = [];
    for (let i = 0; i < 10; i += 1) {
      await browser.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 300, y: 400, deltaX: 0, deltaY, modifiers: 2 });
      await new Promise((done) => setTimeout(done, 80));
      lefts.push(await browser.evaluate(`
        const pages = document.querySelector('.pages');
        return { left: pages.querySelector('.pdf-page').getBoundingClientRect().left, wider: !('fitsAcross' in pages.dataset) };`));
    }
    return lefts;
  };
  const leap = (frames) => Math.max(...frames.slice(2).map((f, i) => Math.abs((f.left - frames[i + 1].left) - (frames[i + 1].left - frames[i].left))));
  const zoomedIn = await pinch(-3);
  check('the pinch took the page past the window\'s width', !zoomedIn[0].wider && zoomedIn.at(-1).wider, JSON.stringify(zoomedIn));
  check('zooming in, the page does not leap as it outgrows the window', leap(zoomedIn) < 20, JSON.stringify(zoomedIn));
  const zoomedOut = await pinch(3);
  check('the pinch brought the page back inside the window', zoomedOut[0].wider && !zoomedOut.at(-1).wider, JSON.stringify(zoomedOut));
  check('zooming out, the page does not leap as it comes to fit', leap(zoomedOut) < 20, JSON.stringify(zoomedOut));
  await browser.waitFor("!document.querySelector('.pages').classList.contains('zooming')", { what: 'the zoom to settle' });

  await browser.evaluate("document.querySelectorAll('.dig-margin-face')[2].click(); return true;");
  await browser.waitFor("document.querySelector('.dig-margin-card .talk-post')", { what: 'the dig to open' });
  // ResizeObserver placement is deliberately committed on the next animation
  // frame, outside the browser's resize-delivery phase. Wait for that frame's
  // stacking decision before checking what is under the pointer.
  await browser.waitFor(`
    (() => {
      const sheet = document.querySelector('.dig-margin-card .talk-card');
      if (!sheet) return false;
      const box = sheet.getBoundingClientRect();
      return sheet.contains(document.elementFromPoint(
        box.left + box.width / 2, box.top + box.height / 2
      ));
    })()
  `, { what: 'the opened dig to settle over its page' });
  const card = await browser.evaluate(`
    const shell = document.querySelector('.dig-margin-card');
    const sheet = shell.querySelector('.talk-card');
    const box = sheet.getBoundingClientRect();
    const page = shell.closest('.pdf-page').getBoundingClientRect();
    // What stands at the sheet's middle is the sheet, not the page.
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return {
      shown: getComputedStyle(shell).visibility === 'visible' && getComputedStyle(sheet).visibility === 'visible',
      background: getComputedStyle(sheet).backgroundColor,
      blank: sheet.hasAttribute('data-blank'),
      overPage: box.left < page.right,
      onTop: sheet.contains(hit),
    };`);
  check('the opened dig is no longer marked blank', !card.blank);
  check('the card and its sheet are shown', card.shown, JSON.stringify(card));
  check('the sheet is opaque white', card.background === 'rgb(255, 255, 255)', card.background);
  check('the card stands over the page', card.overPage, JSON.stringify(card));
  check('the card is what the reader sees there', card.onTop, JSON.stringify(card));

  // A face pressed shows nothing until its dig is read: the sheet is
  // blank and hidden, and only then shown whole.
  const hidden = await browser.evaluate(`
    const sheet = document.createElement('section');
    sheet.className = 'talk-card is-inline is-conversation';
    sheet.dataset.blank = 'true';
    const shell = document.createElement('div');
    shell.className = 'dig-margin-card';
    shell.append(sheet);
    document.body.append(shell);
    const seen = getComputedStyle(sheet).visibility;
    shell.remove();
    return seen;`);
  check('a blank sheet stays hidden', hidden === 'hidden', hidden);
  // WebKit does not look at :has(… :empty) again when the thing fills, so
  // no rule may hang on it.
  const leaning = await browser.evaluate(`
    return [...document.styleSheets, ...document.adoptedStyleSheets].flatMap((sheet) => [...sheet.cssRules])
      .map((rule) => rule.selectorText || '').filter((s) => /:has\\([^)]*:empty/.test(s));`);
  check('no rule hides or shows by :has(:empty)', leaning.length === 0, leaning.join(' | '));

  // Paint that has been dug brings its dig up when it is picked; paint
  // nobody has dug shows its bar alone.
  const press = (uuid) => `
    const el = document.querySelector('[data-ink="${uuid}"] .ink-grab');
    const box = el.getBoundingClientRect();
    const at = { clientX: box.left + box.width / 2, clientY: box.top + box.height / 2, bubbles: true, button: 0, pointerId: 1, isPrimary: true };
    el.dispatchEvent(new PointerEvent('pointerdown', at));
    el.dispatchEvent(new PointerEvent('pointerup', at));
    el.dispatchEvent(new MouseEvent('click', at));
    return true;`;
  await browser.navigate(`${origin}/viewer/?pdf=${PAPER}&project=${PROJECT}`);
  await browser.waitFor(`document.querySelector('[data-ink] .ink-grab') && document.querySelectorAll('.dig-margin-face').length > 2`,
    { timeout: 60_000, what: 'the paint and the margin faces' });
  await browser.evaluate(press('d1b2c3d4-0000-4000-8000-000000000004'));
  await browser.waitFor("document.querySelector('.ink-actions')", { what: 'the bar of paint nobody has dug' });
  await new Promise((done) => setTimeout(done, 500));
  check('paint nobody has dug opens no dig', await browser.evaluate("return !document.querySelector('.dig-margin-card');"));
  // With the project on too, the dig comes up beside the paint, as the
  // card of its writer's face on the bar, and the margin stays folded:
  // only a face pressed there opens a dig in the margin.
  const theirs = "[...document.querySelectorAll('.talk-card')].some((card) => !card.closest('.dig-margin-card') && card.textContent.includes('3.5 days on eight GPUs'))";
  await browser.evaluate(press('d1b2c3d4-0000-4000-8000-000000000008'));
  await browser.waitFor(theirs, { what: 'the dig beside the picked paint, with the project on' });
  check('picking dug paint opens its dig beside it', true);
  const beside = await browser.evaluate(`
    const card = [...document.querySelectorAll('.talk-card')].find((c) => c.textContent.includes('3.5 days on eight GPUs')).getBoundingClientRect();
    const bar = document.querySelector('.ink-actions').getBoundingClientRect();
    const paint = document.querySelector('[data-ink="d1b2c3d4-0000-4000-8000-000000000008"] .ink-grab').getBoundingClientRect();
    return { card: [card.left, card.right, card.top, card.bottom], bar: [bar.left, bar.top], pressed: [paint.left + paint.width / 2, paint.top + paint.height / 2] };`);
  check('the card stands by where the paint was pressed',
    beside.card[0] <= beside.pressed[0] && beside.pressed[0] <= beside.card[1] && Math.min(Math.abs(beside.card[2] - beside.pressed[1]), Math.abs(beside.card[3] - beside.pressed[1])) < 120,
    JSON.stringify(beside));
  check('with the project on, the margin stays folded', await browser.evaluate("return !document.querySelector('.dig-margin-card');"));
  // Closed, it comes back when the paint is pressed again.
  await browser.evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })); return true;");
  await browser.waitFor(`!(${theirs})`, { what: 'their dig to close on Escape' });
  await browser.evaluate(press('d1b2c3d4-0000-4000-8000-000000000008'));
  await browser.waitFor(theirs, { what: 'their dig to come back on a second press' });
  check('pressing their paint again brings its dig back', true);
  // Its face in the margin opens the dig there, and the one beside the
  // paint is gone; the paint pressed then takes the dig back beside it.
  await browser.evaluate(`document.querySelector('.dig-margin-line[data-key="d1b2c3d4-0000-4000-8000-000000000008"] .dig-margin-face').click(); return true;`);
  await browser.waitFor("document.querySelector('.dig-margin-card .talk-post')", { what: 'the dig to open in the margin from its face' });
  const inMargin = await browser.evaluate("return document.querySelector('.dig-margin-card').textContent;");
  check('its face in the margin opens the dig there', inMargin.includes('3.5 days on eight GPUs'), inMargin);
  await browser.evaluate(press('d1b2c3d4-0000-4000-8000-000000000008'));
  await browser.waitFor(theirs, { what: 'the dig to move beside the paint' });
  check('the paint pressed takes its dig from the margin', await browser.evaluate("return !document.querySelector('.dig-margin-card');"));

  // Reading alone, the dig on picked paint comes up beside the paint, as
  // the card of its bar's pin, and the margin stays folded.
  await browser.navigate(`${origin}/viewer/?pdf=${PAPER}`);
  await browser.waitFor(`document.querySelector('[data-ink] .ink-grab') && document.querySelector('.pages.with-margin')`,
    { timeout: 60_000, what: 'the paint and the margin, alone' });
  // Alone, every dig is the reader's own: the margin shows no faces.
  await new Promise((done) => setTimeout(done, 500));
  check('alone, the margin shows no faces', await browser.evaluate("return !document.querySelector('.dig-margin-face');"));
  await browser.evaluate(press('d1b2c3d4-0000-4000-8000-000000000001'));
  await browser.waitFor("[...document.querySelectorAll('.talk-card')].some((card) => card.textContent.includes('Check this against the timing'))", { what: 'the dig beside the picked paint' });
  check('alone, the margin stays folded', await browser.evaluate("return !document.querySelector('.dig-margin-card');"));
  // Dug paint's bar leaves the spade out; closed, the dig comes back when
  // the paint is pressed again.
  const spade = await browser.evaluate("return getComputedStyle(document.querySelector('.ink-actions .talk-pin')).visibility;");
  check('dug paint shows no spade', spade === 'hidden', spade);
  const mine = "[...document.querySelectorAll('.talk-card')].some((card) => card.textContent.includes('Check this against the timing'))";
  // The card has no close of its own: Escape closes it, and so does a
  // press anywhere else.
  check('the card has no close button', await browser.evaluate("return !document.querySelector('.talk-card .talk-card-close');"));
  await browser.evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })); return true;");
  await browser.waitFor(`!(${mine})`, { what: 'the dig to close on Escape' });
  check('Escape closes the dig', true);
  await browser.evaluate(press('d1b2c3d4-0000-4000-8000-000000000001'));
  await browser.waitFor(mine, { what: 'the dig to come back' });
  await browser.evaluate(`
    const bar = document.querySelector('.viewer-bar, header, nav') ?? document.body;
    const at = { clientX: 300, clientY: 20, bubbles: true, button: 0, pointerId: 1, isPrimary: true };
    const el = document.elementFromPoint(at.clientX, at.clientY);
    el.dispatchEvent(new PointerEvent('pointerdown', at)); el.dispatchEvent(new MouseEvent('mousedown', at));
    el.dispatchEvent(new PointerEvent('pointerup', at)); el.dispatchEvent(new MouseEvent('mouseup', at)); el.dispatchEvent(new MouseEvent('click', at));
    return true;`);
  await browser.waitFor(`!(${mine})`, { what: 'the dig to close on a press elsewhere' });
  check('a press elsewhere closes the dig', true);
  await browser.evaluate(press('d1b2c3d4-0000-4000-8000-000000000001'));
  await browser.waitFor(mine, { what: 'the dig to come back on a second press' });
  check('pressing the paint again brings its dig back', true);
  await browser.evaluate(press('d1b2c3d4-0000-4000-8000-000000000002'));
  await browser.waitFor("document.querySelector('.ink-actions .talk-pin.is-empty')", { what: 'the bar of the reader\'s undug paint' });
  const bare = await browser.evaluate("return getComputedStyle(document.querySelector('.ink-actions .talk-pin')).visibility;");
  check('paint nobody has dug keeps its spade', bare === 'visible', bare);
  // With no face to press, a dug anchor picked still brings its dig up
  // beside it.
  await browser.evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })); return true;");
  await browser.evaluate(press('d1b2c3d4-0000-4000-8000-000000000001').replace(/\[data-ink="[^"]+"\] \.ink-grab/, '.pin'));
  await browser.waitFor("document.querySelector('.thing-bar') && document.querySelector('.talk-card .talk-post')", { what: 'the anchor\'s dig beside it, alone' });
  check('alone, an anchor\'s dig opens with no face shown', await browser.evaluate("return !document.querySelector('.dig-margin-face');"));
  await checks.settle();
} finally {
  await browser.stop();
  await server.close();
}
if (checks.failures) process.exit(1);
