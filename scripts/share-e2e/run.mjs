// Sharing, driven through the interface a user actually uses.
//
//     node scripts/share-e2e/seed.mjs && node scripts/share-e2e/run.mjs
//
// The Worker suite already states what a link means. This says that a
// visitor holding one sees it: the attribution, the annotations, the offer of the
// paper — and, for a lean link, none of the annotations. That half had no coverage
// at all, in either surface.

import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Browser, checker } from './cdp.mjs';

const FIXTURE = process.env.PAPOL_E2E_FIXTURE || join(tmpdir(), 'papol-share-e2e.json');
let fx;
try {
  fx = JSON.parse(readFileSync(FIXTURE));
} catch {
  console.error(`No fixture at ${FIXTURE}. Run scripts/share-e2e/seed.mjs first.`);
  process.exit(2);
}

const api = (path, token, options = {}) => fetch(`${fx.base}/api${path}`, {
  ...options,
  headers: { ...(options.headers || {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
});

const browser = new Browser({ headless: process.env.PAPOL_E2E_HEADED !== '1' });
const checks = checker(browser);
const { check } = checks;

// `.viewer-bar` is the chrome and appears before the shared reading has been
// fetched, so waiting on it snapshots a half-built page — and every negative
// assertion below would then pass for the wrong reason. The paper's name
// reaching the document title is what says the reading itself arrived; the
// annotations come in the same answer, and the first page painted
// (`data-painted`, PdfPage.jsx) is what says they have been drawn on it —
// which a fixed pause only hoped for.
const viewerReady = async () => {
  await browser.waitFor(
    `document.title.includes(${JSON.stringify(fx.title.slice(0, 20))})`,
    { timeout: 30_000, what: 'the shared reading to load' });
  await browser.waitFor('document.querySelector(".pdf-page[data-page=\\"1\\"][data-painted]")',
    { timeout: 30_000, what: 'the first page to be painted' });
};

const snapshot = () => browser.evaluate(`
  return {
    title: document.title,
    attribution: document.querySelector('.shared-reading')?.textContent?.trim() ?? null,
    annotationsInDom: !!document.querySelector(${JSON.stringify(`[data-annotation="${fx.anchor}"]`)}),
    bar: !!document.querySelector('.viewer-bar'),
    tools: !!(document.querySelector('[aria-label="Clipper"]')
      && document.querySelector('[aria-label="Brush"]')),
    buttons: [...document.querySelectorAll('button')].map(b => b.textContent.trim()).filter(Boolean),
    // A wall is a page that will not read without an account. The offer a
    // link opens with is not one: it floats over the reading, which goes on.
    signInWall: (() => {
      const page = document.body.cloneNode(true);
      page.querySelector('.sign-in-offer')?.remove();
      return /sign in to papol|please sign in/i.test(page.textContent);
    })(),
    signInOffer: !!document.querySelector('.sign-in-offer'),
    signInOfferSays: document.querySelector('.sign-in-offer strong')?.textContent?.trim() ?? null,
  };`);

const clickText = (text) => browser.evaluate(`
  const hit = [...document.querySelectorAll('button, a')].find(e => e.textContent.trim() === ${JSON.stringify(text)});
  if (!hit) return false;
  hit.click();
  return true;`);

// The SPA answers any path it does not recognize with the page itself,
// status 200 — so a request built badly (an empty name, a route that moved)
// comes back as HTML and dies later, in a JSON parser, with the URL nowhere
// in the message. Watch the wire instead: nothing under /api/ ever answers
// with HTML, and one that does names the request that was wrong.
const htmlFromApi = [];

try {
  await browser.start();
  await browser.send('Network.enable');
  browser.listeners.push((message) => {
    if (message.method !== 'Network.responseReceived') return;
    const { url, mimeType } = message.params.response;
    if (url.includes('/api/') && mimeType === 'text/html') htmlFromApi.push(url);
  });

  console.log('\n== A visitor with no account follows a rich link ==');
  await browser.navigate(fx.rich_url);
  await viewerReady();
  let s = await snapshot();
  check('the viewer opens with no sign-in wall', !s.signInWall);
  check('the paper is named', s.title.includes(fx.title.slice(0, 20)), s.title);
  check('it says whose reading this is', (s.attribution || '').includes(fx.sharer.name),
    String(s.attribution));
  check("the sharer's annotations came across", s.annotationsInDom);
  check('the whole tool bar is there', s.bar && s.tools);
  check('the paper is offered', s.buttons.includes('Add to nook'),
    JSON.stringify(s.buttons.slice(0, 12)));
  check('they are invited to sign in', s.signInOffer);
  check('in a card that says whose annotations these are', s.signInOfferSays === `Showing ${fx.sharer.name}’s annotations, sign in to interact`,
    String(s.signInOfferSays));
  // The card's own "Not now": on a Mac the handoff bar offers one too.
  check('and can say "Not now"', await browser.evaluate(`
    const hit = document.querySelector('.sign-in-offer .nook-ask-actions button:not(.primary)');
    if (!hit) return false;
    hit.click();
    return true;`));
  check('which puts the invitation away', !(await snapshot()).signInOffer);
  // A mark carries no words: what the sharer wrote there is their dig on
  // it, which the link brings and the anchor, picked out, shows.
  await browser.evaluate(`
    document.querySelector(${JSON.stringify(`[data-annotation="${fx.anchor}"]`)})?.click();
    return true;`);
  const read = await browser.waitFor(
    `[...document.querySelectorAll('.talk-card')].some(card => card.textContent.includes(${JSON.stringify(fx.note)}))`,
    { timeout: 10_000, what: "the sharer's dig on the anchor" }).catch(() => false);
  check('the anchor shows what the sharer wrote there', Boolean(read));
  check('with no way to post in it', await browser.evaluate(`
    return !document.querySelector('.talk-card :is(textarea, [contenteditable], .talk-reply-box, .said-reply, [aria-label="Reply"])');`));

  console.log('\n== The same visitor follows a lean link ==');
  await browser.navigate(fx.lean_url);
  await viewerReady();
  s = await snapshot();
  check('it opens just the same', s.bar);
  check('it names nobody', s.attribution === null, String(s.attribution));
  check('and carries none of the annotations', !s.annotationsInDom, 'a lean link leaked the anchor');
  check('the paper is still offered', s.buttons.includes('Add to nook'));
  check('and they are invited to sign in again', s.signInOffer);
  check('to Papol, with nobody named', s.signInOfferSays === 'Sign in to Papol', String(s.signInOfferSays));

  console.log('\n== A signed-in user takes the shared paper ==');
  const before = await (await api(`/shared/${fx.rich}/nook`, fx.user.token)).json();
  check('the user has not got it yet', before === null, JSON.stringify(before));
  await browser.signIn({ token: fx.user.token, accountUuid: fx.user.uuid, origin: fx.base });
  await browser.navigate(fx.rich_url);
  await viewerReady();
  check('someone signed in is not invited to', !(await snapshot()).signInOffer);
  check('"Add to nook" is pressed', await clickText('Add to nook'));
  let added = null;
  for (let i = 0; i < 40 && !added; i += 1) {
    added = await (await api(`/shared/${fx.rich}/nook`, fx.user.token)).json();
    if (!added) await new Promise((r) => setTimeout(r, 500));
  }
  check('the paper lands in their nook', !!added, 'no copy within 20s');
  if (added) {
    check('it is the same paper', added.sha256 === fx.paper_sha256);
    const annotations = await (await api(`/papers/${fx.paper_name}/annotations`, fx.user.token)).json();
    check("their copy carries none of the sharer's annotations",
      Array.isArray(annotations) && annotations.length === 0, `${annotations?.length} came across`);
    await browser.navigate(fx.rich_url);
    await viewerReady();
    // The nook is looked up beside the reading, not with it: the offer
    // turns into "Show in nook" when that answer comes, so wait for it —
    // an "Add to nook" still standing after it would be the failure.
    const shown = await browser.waitFor(
      "[...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'Show in nook')",
      { what: 'the nook lookup' }).catch(() => false);
    check('the link sends them to their own copy', shown);
    s = await snapshot();
    check('the link stops offering what they now have', !s.buttons.includes('Add to nook'),
      JSON.stringify(s.buttons.slice(0, 12)));
  }

  console.log("\n== The sharer reads their own paper ==");
  await browser.signIn({ token: fx.sharer.token, accountUuid: fx.sharer.uuid, origin: fx.base });
  await browser.navigate(fx.nook_url);
  await viewerReady();
  // The annotations arrive after the first page is painted; on a slow
  // runner, reading the page at once can come before the clip does.
  await browser.waitFor('document.querySelector(".paper-clip")', { timeout: 10_000, what: 'the clip to be drawn' }).catch(() => {});
  const nook = await browser.evaluate(`return {
    errorBar: document.querySelector('.error-bar, .error')?.textContent?.trim() ?? null,
    clip: !!document.querySelector('.paper-clip'),
  };`);
  check('nothing is wrong on the page', nook.errorBar === null, String(nook.errorBar));
  check('the clip on it is drawn', nook.clip);

  console.log("\n== The sharer's own Share menu ==");
  await browser.signIn({ token: fx.sharer.token, accountUuid: fx.sharer.uuid, origin: fx.base });
  await browser.navigate(`${fx.base}/paper/${fx.paper_name}`);
  await browser.waitFor("document.querySelector('.paper-actions button[aria-label=\"Share\"]')",
    { timeout: 25_000, what: 'the paper page' });
  const opened = await browser.evaluate(`
    const hit = document.querySelector('.paper-actions button[aria-label="Share"]');
    if (!hit) return false;
    hit.click();
    return true;`);
  check('the Share menu opens', opened);
  if (opened) {
    await browser.waitFor('document.querySelector(".share-links-menu")', { what: 'the Share menu' });
    const menu = await browser.evaluate(`
      const field = document.querySelector('#menu-share-url');
      return {
        link: field ? field.value : null,
        copy: [...document.querySelectorAll('.share-menu button')].map(b => b.textContent.trim()),
      };`);
    check('it shows the live link', (menu.link || '').includes(fx.rich), String(menu.link));
    check('with a way to copy it', menu.copy.some((b) => /copy/i.test(b)), JSON.stringify(menu.copy));
  }

  console.log('\n== The wire ==');
  check('no /api request was answered with HTML', htmlFromApi.length === 0,
    htmlFromApi.slice(0, 3).join('  '));
} catch (error) {
  console.log('\nHARNESS ERROR:', error.message);
  check('the run itself', false, error.message);
} finally {
  await checks.settle();
  await browser.stop();
}

const { failures } = checks;
console.log(`\n${'='.repeat(56)}`);
console.log(failures ? `${failures} FAILED` : 'All browser checks passed.');
process.exit(failures ? 1 : 0);
