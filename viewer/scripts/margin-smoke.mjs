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
  // Over the paper nothing wears the gold dot of news, a dig with news
  // included. Opened here it is read in the project all the same, so its
  // dot goes from the project's lounge: the one mark both go by.
  const dotted = "document.querySelector('.dig-margin-face .news-dot, .thing-face .news-dot, .viewer .talk-pin.is-new, .pages .talk-pin.is-new')";
  check('a dig with news wears no dot on its face', await browser.evaluate(`return !${dotted};`));
  await browser.evaluate("document.querySelector('.dig-margin-face[data-dig=\"e1b2c3d4-0000-4000-8000-000000000050\"]').click(); return true;");
  await browser.waitFor("document.querySelector('.dig-margin-card .talk-post')", { what: 'the new dig to open' });
  let marked = [];
  for (let i = 0; i < 40 && !marked.length; i += 1) {
    marked = await browser.evaluate("return fetch('/api/dig-reads').then((r) => r.json());");
    if (!marked.length) await new Promise((done) => setTimeout(done, 100));
  }
  check('opened, the dig is read in the project', marked.length === 1, JSON.stringify(marked));
  await browser.evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })); return true;");
  await browser.navigate(`${origin}/viewer/?pdf=${PAPER}&project=${PROJECT}`);
  await browser.waitFor(`document.querySelector('.pdf-page[data-page="1"] canvas') && document.querySelectorAll('.dig-margin-face').length > 2`,
    { timeout: 60_000, what: 'the margin faces again' });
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
  // Picked out, dug paint opens its dig in the margin: the very card its
  // writer's face there opens, in the same place, and no second card
  // beside the paint.
  const theirs = "[...document.querySelectorAll('.dig-margin-card .talk-card')].some((card) => card.textContent.includes('3.5 days on eight GPUs'))";
  // Read once the card has come to rest: it is placed as it opens and
  // moved when what it shows is laid out, and a card read between the
  // two was 60px lower than where it settles.
  const shape = `return (async () => {
    const card = document.querySelector('.dig-margin-card');
    const place = () => { const b = card.getBoundingClientRect(); return [b.left, b.top, b.width, b.height].join(); };
    for (let last = '', held = 0, tries = 0; held < 5 && tries < 100; tries++) {
      await new Promise((done) => setTimeout(done, 50));
      const now = place();
      held = now === last ? held + 1 : 0;
      last = now;
    }
    const box = card.getBoundingClientRect();
    return { key: card.dataset.key, at: [Math.round(box.left), Math.round(box.top), Math.round(box.width)], look: card.querySelector('.talk-card').className, cards: document.querySelectorAll('.talk-card').length, open: document.querySelector('.dig-margin-face.is-open')?.dataset.dig ?? null };})();`;
  await browser.evaluate(press('d1b2c3d4-0000-4000-8000-000000000008'));
  await browser.waitFor(theirs, { what: 'the dig of the picked paint, in the margin' });
  check('picking dug paint opens its dig in the margin', true);
  const fromPaint = await browser.evaluate(shape);
  check('and no other card beside the paint', fromPaint.cards === 1, JSON.stringify(fromPaint));
  check('with its writer\'s face shown as open', Boolean(fromPaint.open), JSON.stringify(fromPaint));
  // Pressed again while its dig is open, the paint keeps it open.
  await browser.evaluate(press('d1b2c3d4-0000-4000-8000-000000000008'));
  await new Promise((done) => setTimeout(done, 300));
  check('pressing the paint again keeps its dig open', await browser.evaluate(`return ${theirs};`));
  // Closed, it comes back when the paint is pressed again.
  await browser.evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })); return true;");
  await browser.waitFor(`!(${theirs})`, { what: 'their dig to close on Escape' });
  await browser.evaluate(press('d1b2c3d4-0000-4000-8000-000000000008'));
  await browser.waitFor(theirs, { what: 'their dig to come back on a second press' });
  check('pressing their paint again brings its dig back', true);
  // Its face in the margin opens the same card in the same place.
  await browser.evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })); return true;");
  await browser.waitFor(`!(${theirs})`, { what: 'their dig to close before its face is pressed' });
  await browser.evaluate(`document.querySelector('.dig-margin-line[data-key="d1b2c3d4-0000-4000-8000-000000000008"] .dig-margin-face').click(); return true;`);
  await browser.waitFor(theirs, { what: 'the dig to open in the margin from its face' });
  const fromFace = await browser.evaluate(shape);
  check('its face opens the same card in the same place', JSON.stringify(fromFace) === JSON.stringify(fromPaint), `${JSON.stringify(fromPaint)} | ${JSON.stringify(fromFace)}`);

  // The card names whose dig it shows: a chip for Ben's and one, dashed,
  // for the reader's own, not yet written. Pressed, that one opens their
  // dig on the same paint to be written, in the same card.
  const chips = await browser.evaluate("return [...document.querySelectorAll('.dig-margin-card .talk-card-owners button')].map((b) => b.textContent.trim() + (b.getAttribute('aria-pressed') === 'true' ? '*' : ''));");
  check('the card has a chip for each dig and one for the reader\'s own', chips.join('|') === 'BBen Hall*|DYou', chips.join('|'));
  await browser.evaluate("document.querySelector('.dig-margin-card .talk-card-yours').click(); return true;");
  await browser.waitFor("document.querySelector('.dig-margin-card .talk-dig-new .md-field')", { what: 'the reader\'s dig to open, to be written' });
  check('the reader\'s chip opens their dig to be written', await browser.evaluate("return document.querySelector('.dig-margin-card .talk-card-yours').getAttribute('aria-pressed') === 'true' && !document.querySelector('.dig-margin-card .talk-post');"));
  await browser.evaluate("document.querySelector('.dig-margin-card .talk-card-owners button').click(); return true;");
  await browser.waitFor(theirs, { what: 'Ben\'s dig to come back from his chip' });
  check('and Ben\'s chip brings his dig back', await browser.evaluate("return Boolean(document.querySelector('.dig-margin-face.is-open'));"));

  // A chip pressed brings its dig into the card that is showing: the
  // card stays, and is never blank between one dig and the next, even for
  // a dig not read before. The paper's own line holds Ana's dig and Ben's.
  await browser.evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })); return true;");
  await browser.waitFor("!document.querySelector('.dig-margin-card')", { what: 'the card to close before the paper\'s line opens' });
  await browser.evaluate(`document.querySelector('.pages').scrollTop = 0; document.querySelector('.dig-margin-line[data-key="paper"] .dig-margin-face').click(); return true;`);
  await browser.waitFor("document.querySelector('.dig-margin-card .talk-post') && document.querySelectorAll('.dig-margin-card .talk-card-owners button').length > 1", { what: 'the paper\'s dig and its chips' });
  await browser.evaluate(`
    const sheet = document.querySelector('.dig-margin-card .talk-card');
    window.__sheet = sheet;
    window.__blinks = 0;
    new MutationObserver(() => { if (!sheet.isConnected || sheet.hasAttribute('data-blank') || !sheet.querySelector('.talk-post, .talk-dig-new')) window.__blinks += 1; })
      .observe(document.querySelector('.pages'), { subtree: true, childList: true, attributes: true, attributeFilter: ['data-blank'] });
    return true;`);
  const first = await browser.evaluate("return document.querySelector('.dig-margin-card .talk-post').textContent;");
  await browser.evaluate("[...document.querySelectorAll('.dig-margin-card .talk-card-owners button')].find((b) => b.getAttribute('aria-pressed') !== 'true' && !b.classList.contains('talk-card-yours')).click(); return true;");
  await browser.waitFor(`document.querySelector('.dig-margin-card .talk-post')?.textContent !== ${JSON.stringify(first)}`, { what: 'the other member\'s dig to come into the card' });
  await new Promise((done) => setTimeout(done, 300));
  const kept = await browser.evaluate("return { same: document.querySelector('.dig-margin-card .talk-card') === window.__sheet, blinks: window.__blinks, open: document.querySelectorAll('.dig-margin-line[data-key=\"paper\"] .dig-margin-face.is-open').length };");
  check('switching chips keeps the one card, never blank', kept.same && kept.blinks === 0, JSON.stringify(kept));
  check('and the face of the dig now showing is the open one', kept.open === 1, JSON.stringify(kept));

  // Reading alone, the dig on picked paint comes up beside the paint,
  // where it was pressed, as the card of its bar's pin: the margin shows
  // no faces and opens no dig.
  await browser.navigate(`${origin}/viewer/?pdf=${PAPER}`);
  await browser.waitFor(`document.querySelector('[data-ink] .ink-grab') && document.querySelector('.pages.with-margin')`,
    { timeout: 60_000, what: 'the paint and the margin, alone' });
  // Alone, every dig is the reader's own: the margin shows no faces.
  await new Promise((done) => setTimeout(done, 500));
  check('alone, the margin shows no faces', await browser.evaluate("return !document.querySelector('.dig-margin-face');"));
  await browser.evaluate(press('d1b2c3d4-0000-4000-8000-000000000001'));
  await browser.waitFor("[...document.querySelectorAll('.talk-card')].some((card) => card.textContent.includes('Check this against the timing'))", { what: 'the dig of the picked paint, alone' });
  check('alone, the dig is one card and the margin stays folded', await browser.evaluate("return document.querySelectorAll('.talk-card').length === 1 && !document.querySelector('.dig-margin-card');"));
  const beside = await browser.evaluate(`
    const card = [...document.querySelectorAll('.talk-card')].find((c) => c.textContent.includes('Check this against the timing')).getBoundingClientRect();
    const paint = document.querySelector('[data-ink="d1b2c3d4-0000-4000-8000-000000000001"] .ink-grab').getBoundingClientRect();
    return { card: [card.left, card.right, card.top, card.bottom], pressed: [paint.left + paint.width / 2, paint.top + paint.height / 2] };`);
  check('alone, the card stands by where the paint was pressed',
    beside.card[0] <= beside.pressed[0] && beside.pressed[0] <= beside.card[1] && Math.min(Math.abs(beside.card[2] - beside.pressed[1]), Math.abs(beside.card[3] - beside.pressed[1])) < 120,
    JSON.stringify(beside));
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
  // With no face to press, a dug anchor picked still brings its dig up,
  // beside the anchor.
  await browser.evaluate("document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true })); return true;");
  await browser.evaluate("document.querySelector('.pin').scrollIntoView({ block: 'center' }); return new Promise((done) => setTimeout(() => done(true), 300));");
  await browser.evaluate(press('d1b2c3d4-0000-4000-8000-000000000001').replace(/\[data-ink="[^"]+"\] \.ink-grab/, '.pin'));
  await browser.waitFor("document.querySelector('.thing-bar') && document.querySelector('.talk-card .talk-post')", { what: 'the anchor\'s dig beside it, alone' });
  check('alone, an anchor\'s dig opens with no face shown', await browser.evaluate("return !document.querySelector('.dig-margin-face') && !document.querySelector('.dig-margin-card');"));
  const atAnchor = await browser.evaluate(`
    const card = document.querySelector('.talk-card').getBoundingClientRect();
    const pin = document.querySelector('.anchor-bar').getBoundingClientRect();
    return { card: [card.left, card.right, card.top, card.bottom], pin: [pin.left + pin.width / 2, pin.top + pin.height / 2] };`);
  check('alone, the card stands by the anchor',
    Math.abs((atAnchor.card[0] + atAnchor.card[1]) / 2 - atAnchor.pin[0]) < 260 && Math.min(Math.abs(atAnchor.card[2] - atAnchor.pin[1]), Math.abs(atAnchor.card[3] - atAnchor.pin[1])) < 120,
    JSON.stringify(atAnchor));
  await checks.settle();
} finally {
  await browser.stop();
  await server.close();
}
if (checks.failures) process.exit(1);
