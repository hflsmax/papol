import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Browser } from '../../scripts/share-e2e/cdp.mjs';
import { bare, shared, aidedNow, aidsAsked, INVITE, INVITED, ME, joinedAsks, P_ERROR, P_SURVEY, PROJECT, held, holdsDropped, inboxSeen, fondnessNow, fondnessTaken, projectChoice, listedInLounge, listedInNook, noProjects, shelvesAsk, pinnedNow, projectServer, removedNow, shelvedNow, undug, uploadReads } from './fixtures/projectPages.mjs';

// Pictures of the pages inside a project, on the fixture project, for a
// pull request or a letter: the desk's three tabs, a paper's brief in the
// Papers tab and a dig in the Digs tab, on the web and in the Mac shell, wide and on a phone; and the member's
// places around it (their nook, the Lounge, a paper) with the bar over
// every page.
//
//   node scripts/project-shots.mjs <out dir> [name ...]
const paper = P_ERROR.slice(0, 32);
// A project the member is not in.
const CLOSED = 'b1b2c3d4-0000-4000-8000-000000000012';
const settled = "document.fonts.ready.then(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true)))))";
const wide = { width: 1440, height: 900 };
const phone = { width: 390, height: 844, mobile: true };
// The desk on one of its tabs; the tab is kept per visit, so it is chosen
// each time.
const desk = (tab, settled, then = null, search = '') => ({
  path: `/project/${PROJECT}${search}`,
  ready: "document.querySelector('.project-tabs')",
  then: `document.getElementById('project-tab-${tab}').click(); ${then ?? 'return true;'}`,
  settled: `document.querySelector('${settled}')`,
});
// A dig opened in the project's lounge, where the project's digs are
// listed: the first, or the one named.
const POINTED_HELD = "const held = document.createElement('style'); held.textContent = '.room-rows .is-pointed::after { animation: none !important; opacity: 0.5 !important; }'; document.head.append(held); return new Promise((done) => setTimeout(() => done(true), 1200));";
const OPEN_DIG = (uuid = null) => `const openDig = () => { const fold = document.querySelector('.project-lounge ${uuid ? `[data-digs~="${uuid}"]` : '[data-digs]'}')?.closest('.room-row').querySelector('a.room-title, a.room-thread-open'); const d = document.querySelector('.project-lounge ${uuid ? `[data-dig="${uuid}"]` : '[data-dig]'}'); if (d) return d.click(); if (fold && fold.getAttribute('aria-expanded') !== 'true') fold.click(); setTimeout(openDig, 100); }; openDig();`;
const dig = (settled, then = null, search = '', uuid = null) => desk('lounge', settled, `${OPEN_DIG(uuid)} ${then ?? 'return true;'}`, search);
// A board's jacket opened in the Boards tab, beside its row or under it.
const boardOpen = "document.querySelector('.project-page .project-boards-view .board-jacket-heading') && location.pathname.includes('/board/')";
// Add papers opened, and words typed in its search.
const ADD_OPEN = "const open = () => { const b = document.querySelector('.project-paper-add'); if (b) b.click(); else setTimeout(open, 100); }; open(); ";
const ADD_TYPE = (text) => `const type = () => { const f = document.querySelector('.project-paper-search'); if (!f) { setTimeout(type, 100); return; } Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(f, ${JSON.stringify(text)}); f.dispatchEvent(new Event('input', { bubbles: true })); f.setAttribute('value', ${JSON.stringify(text)}); }; type(); `;
// Words for a dig written in the pictures.
const TYPED = 'The loop delay they assume is half ours; section 4 needs rerunning with 1.3 frames before we tune anything.';
// A PDF dropped on the window, as the browser hands one over.
const DROP = "return fetch('/scripts/fixtures/attention.pdf').then((r) => r.blob()).then((bytes) => { const data = new DataTransfer(); data.items.add(new File([bytes], 'attention.pdf', { type: 'application/pdf' })); document.body.dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: data, cancelable: true })); return true; });";
// A PDF held over the window, not yet let go.
const DRAG_OVER = "const data = new DataTransfer(); data.items.add(new File(['%PDF'], 'attention.pdf', { type: 'application/pdf' })); document.body.dispatchEvent(new DragEvent('dragenter', { bubbles: true, dataTransfer: data, cancelable: true })); return true;";
// The member's second shelf, which is not their default one.
const DRAFTS = 'ab000000-0000-4000-8000-000000000002';
// A paper's row taken at `from` and held over `to` in the rail, and let go
// there unless it is only held.
const CARRY = (from, to, drop = true) => `const data = new DataTransfer(); const send = (at, type) => document.querySelector(at).dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data, clientX: 0, clientY: 0 })); send('${from}', 'dragstart'); send('${to}', 'dragenter'); send('${to}', 'dragover'); ${drop ? `send('${to}', 'drop'); send('${from}', 'dragend');` : ''} return true;`;
// The bars of these rows of the nook pressed, each after the first with
// the key that adds to what is picked.
const PICK = (rows) => `for (const [i, row] of ${JSON.stringify(rows)}.entries()) { document.querySelector('.desk-table tbody tr:nth-child(' + row + ') .desk-grip').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: i > 0, ctrlKey: i > 0 })); await new Promise((done) => setTimeout(done, 50)); }`;
// The Mac chrome as the built app paints it, and the Lounge's sidebar
// without its tint.
const PROD_CHROME = "document.documentElement.style.setProperty('--chrome', '#eaedf1');";
const NO_TINT = "document.documentElement.style.setProperty('--chrome-lounge', '#eaedf1');";
// The papers pinned in the pictures of a nook with pins: an old one and a
// recent one, so the pinned are seen to lead whatever their age.
const PINNED = ['c2'.repeat(32), P_SURVEY];
// How fond the member is of some of their papers in the pictures.
const FOND = [[P_SURVEY, 5], ['c2'.repeat(32), 3], ['c1'.repeat(32), 4], ['c3'.repeat(32), 1], ['c4'.repeat(32), 2]];
// The Lounge with the fixture project listed in it, and what shows once
// one of the project's rows was pressed: unfolded in the Lounge.
const IN_PROJECT = { path: '/lounge?shell=web', inLounge: true, ready: "document.querySelector('.room-row.is-from-project')" };
const IN_PROJECT_PRESS = (kind, which = '') => `const row = document.querySelector('.room-row.is-${kind}.is-from-project${which}'); row.scrollIntoView({ block: 'start' }); row.querySelector('a.desk-title, a.room-thread-open, a').click(); return true;`;
const OWN_PRESS = (kind, which = '') => `const row = document.querySelector('.room-row.is-${kind}:not(.is-from-project)${which}'); row.scrollIntoView({ block: 'start' }); row.querySelector('a.desk-title, a.room-thread-open, a').click(); return true;`;
const IN_PROJECT_OPENED = (what) => `location.pathname.endsWith('/lounge') && document.querySelector('.room ${what}')`;
// The pieces of the page a jacket's digs are on, all drawn.
const JACKET_SHOWN = "document.querySelectorAll('.paper-jacket .dig-shown canvas').length === 3";
// The first thread in the Lounge, opened on its jacket.
const OPEN_THREAD = "const go = () => { const t = document.querySelector('.room-thread-open'); if (t) t.click(); else setTimeout(go, 100); }; go(); return true;";
// Words written in the Lounge's box, one of them made bold with the bar,
// and a picture and a file dropped on it.
// The member's own reply in the open thread, opened to be reworded; and
// words typed at the end of what is being reworded, then saved or left.
const EDIT_REPLY = "const edit = () => { const b = document.querySelector('.thread-jacket [aria-label=\"Edit reply\"]'); if (b) b.click(); else setTimeout(edit, 100); }; edit();";
const REWORD = (text, save = true) => `const reword = () => { const f = document.querySelector('.thread-jacket .talk-post-edit .md-field'); if (!f) return setTimeout(reword, 100); f.blur(); f.focus(); document.execCommand('insertText', false, ${JSON.stringify(text)}); ${save ? "setTimeout(() => document.querySelector('.thread-jacket .talk-post-edit .primary').click(), 300);" : ''} }; reword();`;
const COMPOSE = "const type = () => { const f = document.querySelector('.thread-composer .md-field'); if (!f) return setTimeout(type, 100); f.focus(); if (!document.querySelector('.thread-composer-tool[aria-label=Bold]')) return setTimeout(type, 100); document.execCommand('insertText', false, 'Has anyone tried fitting the loop delay per night instead of once? Last night\\'s plot and my notes: '); document.querySelector('.thread-composer-tool[aria-label=Bold]').click(); document.execCommand('insertText', false, 'the fit moves by a third'); const c = document.createElement('canvas'); c.width = 480; c.height = 320; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 480, 320); g.strokeStyle = '#222'; g.strokeRect(50, 30, 400, 240); g.strokeStyle = '#1f4e79'; g.lineWidth = 3; g.beginPath(); for (let x = 0; x <= 400; x += 8) g.lineTo(50 + x, 150 - 80 * Math.sin(x / 55) * Math.exp(-x / 300)); g.stroke(); c.toBlob((png) => { const data = new DataTransfer(); data.items.add(new File([png], 'loop-delay-fit.png', { type: 'image/png' })); data.items.add(new File([new Uint8Array(48211)], 'fit-notes.pdf', { type: 'application/pdf' })); document.querySelector('.thread-composer').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data })); }, 'image/png'); }; type(); return true;";
// The bin on a jacket pressed and answered: the same jacket, offering the
// paper again.
const REMOVED = "location.pathname.includes('/paper/') && !document.querySelector('[aria-label=\"Remove from my nook\"]') && [...document.querySelectorAll('.paper-jacket .paper-actions button')].some((b) => b.textContent.trim() === 'Add to my nook')";
// The first paper in the Lounge, opened on its jacket; and the card about
// private and public already seen, so the jacket is shown plain.
const OPEN_PAPER = "const go = () => { const t = document.querySelector('.is-paper a.room-title'); if (t) t.click(); else setTimeout(go, 100); }; go(); return true;";
const PAPER_OPEN = "location.pathname.startsWith('/paper/') && document.querySelector('.paper-jacket .paper-actions') && document.querySelector('.paper-way-head h2')";
// A reply written in the open thread: its box opened and words typed, an
// "@" and the start of a friend's name; that friend picked from the list;
// and a picture and a file dropped on the box.
const REPLY_FIELD = "document.querySelector('.thread-jacket-reply .md-field')";
const REPLY_AT = `const type = () => { const f = ${REPLY_FIELD}; if (!f) return setTimeout(type, 100); f.focus(); if (!document.querySelector('.thread-jacket-reply .thread-composer-tool')) return setTimeout(type, 100); document.execCommand('insertText', false, 'Forty frames fits best, not the hundred they fix. @b'); }; type();`;
const REPLY_PICK = "const pick = () => { const p = document.querySelector('.mention-list li'); if (!p) return setTimeout(pick, 100); p.click(); setTimeout(() => document.execCommand('insertText', false, 'can you rerun your **night of the 14th** with it?'), 100); }; setTimeout(pick, 300);";
const REPLY_DROP = "const drop = () => { if (!document.querySelector('.thread-jacket-reply .mdf-mention') || !document.querySelector('.thread-jacket-reply .mdf-b')) return setTimeout(drop, 100); const c = document.createElement('canvas'); c.width = 480; c.height = 320; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 480, 320); g.strokeStyle = '#222'; g.strokeRect(50, 30, 400, 240); g.strokeStyle = '#1f4e79'; g.lineWidth = 3; g.beginPath(); for (let x = 0; x <= 400; x += 8) g.lineTo(50 + x, 150 - 80 * Math.sin(x / 55) * Math.exp(-x / 300)); g.stroke(); c.toBlob((png) => { const data = new DataTransfer(); data.items.add(new File([png], 'window-length-fit.png', { type: 'image/png' })); data.items.add(new File([new Uint8Array(48211)], 'fit-notes.pdf', { type: 'application/pdf' })); document.querySelector('.thread-jacket-reply').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data })); }, 'image/png'); }; drop();";
// A video dropped on the box with the words, and what shows once it is sent.
const VIDEO_DROP = "const drop = () => { if (!document.querySelector('.thread-jacket-reply .mdf-mention') || !document.querySelector('.thread-jacket-reply .mdf-b')) return setTimeout(drop, 100); fetch('/scripts/fixtures/loop-response.mp4').then((r) => r.blob()).then((bytes) => { const data = new DataTransfer(); data.items.add(new File([bytes], 'loop-response.mp4', { type: 'video/mp4' })); document.querySelector('.thread-jacket-reply').dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data })); }); }; drop();";
const VIDEO_STORED = "document.querySelector('.thread-jacket-reply .thread-composer-files li.is-stored')";
const VIDEO_SEND = `const sendIt = () => { const b = document.querySelector('.thread-jacket-reply .talk-send'); if (!(${VIDEO_STORED}) || !b || b.disabled) return setTimeout(sendIt, 100); b.click(); const show = () => { const last = document.querySelector('.thread-jacket-replies .talk-post:nth-child(4) .thread-attached'); if (!last) return setTimeout(show, 100); document.querySelector('.thread-jacket-reply').scrollIntoView({ block: 'end' }); }; show(); }; sendIt();`;
// A reply being reworded, with a picture and a file dropped on its box, shown whole.
const EDIT_DROP = "const drop = () => { const box = document.querySelector('.thread-jacket .talk-post-edit'); if (!box) return setTimeout(drop, 100); const c = document.createElement('canvas'); c.width = 480; c.height = 320; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 480, 320); g.strokeStyle = '#222'; g.strokeRect(50, 30, 400, 240); g.strokeStyle = '#1f4e79'; g.lineWidth = 3; g.beginPath(); for (let x = 0; x <= 400; x += 8) g.lineTo(50 + x, 150 - 80 * Math.sin(x / 55) * Math.exp(-x / 300)); g.stroke(); c.toBlob((png) => { const data = new DataTransfer(); data.items.add(new File([png], 'window-length-fit.png', { type: 'image/png' })); data.items.add(new File([new Uint8Array(48211)], 'fit-notes.pdf', { type: 'application/pdf' })); box.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data })); setTimeout(() => { box.scrollIntoView({ block: 'center' }); window.editShown = true; }, 900); }, 'image/png'); }; drop();";
const EDIT_SAVE = "const saveIt = () => { const b = document.querySelector('.thread-jacket .talk-post-edit .primary'); if (!window.editShown || !b || b.disabled) return setTimeout(saveIt, 100); b.click(); const show = () => { const said = document.querySelector('.thread-jacket-replies .talk-post:nth-child(2)'); if (document.querySelector('.thread-jacket .talk-post-edit') || !said) return setTimeout(show, 100); said.scrollIntoView({ block: 'center' }); window.editSaved = true; }; show(); }; saveIt();";
const REPLY_STORED = "document.querySelector('.thread-jacket-reply .thread-composer-attached li.is-stored') && document.querySelector('.thread-jacket-reply .thread-composer-pictures li.is-stored')";
const REPLY_SEND = `const sendIt = () => { const b = document.querySelector('.thread-jacket-reply .talk-send'); if (!(${REPLY_STORED}) || !b || b.disabled) return setTimeout(sendIt, 100); b.click(); const show = () => { const last = document.querySelector('.thread-jacket-replies .talk-post:nth-child(4) .thread-attached'); if (!last) return setTimeout(show, 100); document.querySelector('.thread-jacket-reply').scrollIntoView({ block: 'end' }); }; show(); }; sendIt();`;
// The same written under a dig: in `box`, the box that posts in it.
const DIG_BOX = '.project-talk-panel .talk-reply-box';
const JACKET_DIG_BOX = '.paper-friend-digs .talk-reply-box';
// The box comes when Reply is pressed.
const DIG_AT = (box) => `const type = () => { const f = document.querySelector('${box} .md-field'); if (!f) { document.querySelector('${box.replace('-box', '')} button')?.click(); return setTimeout(type, 100); } f.focus(); if (!document.querySelector('${box} .thread-composer-tool')) return setTimeout(type, 100); document.execCommand('insertText', false, 'Forty frames fits best, not the hundred they fix. @b'); }; type();`;
const DIG_DROP = (box) => REPLY_DROP.replaceAll('.thread-jacket-reply', box);
const DIG_STORED = (box) => REPLY_STORED.replaceAll('.thread-jacket-reply', box);
const DIG_SEND = (box) => `const sendIt = () => { const b = document.querySelector('${box} .talk-send'); if (!(${DIG_STORED(box)}) || !b || b.disabled) return setTimeout(sendIt, 100); b.click(); }; sendIt();`;
// Words typed in the nook's filter that no paper answers.
const NO_MATCH = "const f = document.querySelector('.desk-search'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(f, 'zebrafish'); f.dispatchEvent(new Event('input', { bubbles: true })); return true;";
const OPEN_THEN = (...steps) => `${OPEN_THREAD.replace('return true;', '')} ${steps.join(' ')} return true;`;
// A tag in a dig: the list of the member's tags under the caret; a tag
// tinted in the box; and tags tinted in a dig as its writer reads it.
// PAPOL_SHOTS_BEFORE=1 takes the same pictures of a Papol without tags.
const BEFORE_TAGS = process.env.PAPOL_SHOTS_BEFORE === '1';
const TAGS_SETTLED = BEFORE_TAGS ? "document.querySelector('.paper-dig .md-field').textContent.includes('#')" : "document.querySelectorAll('.mention-list.is-tags li').length > 2";
const TAGS_WRITTEN = BEFORE_TAGS ? "document.querySelector('.paper-dig .md-field').textContent.includes('#todo')" : "document.querySelectorAll('.paper-dig .mdf-tag').length === 2";
const TAGS_READ = BEFORE_TAGS ? "document.querySelectorAll('#your-dig .talk-post').length === 3" : "document.querySelectorAll('#your-dig .md-tag').length === 5";
const SHOTS = {
  // A reply in a thread, written as a thread is started: the box at rest
  // under the thread; opened, a friend asked for with "@"; the friend
  // named, words made bold, a picture and a file attached; and the reply
  // sent, the friend's name leading to their nook. And a friend asked for
  // in the Lounge's own box.
  // The Lounge with a project listed in it (the project's Manage): its
  // rows among the friends' news, each saying which project.
  // The glyphs on a paper's row, Read and Add to my nook, there under the
  // pointer: the pointer on
  // the second of a paper not yet kept, and that paper once it is pressed,
  // ticked as the ones already kept are. In the Lounge and in a project's Papers.
  'room-quick-hover': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row .paper-quick') && document.querySelector('.room-suggestion')", pointer: [['move', '.room-row:has(.paper-quick button.row-tool) .room-meta']], size: wide },
  'room-quick-added': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row .paper-quick') && document.querySelector('.room-suggestion')", pointer: [['move', '.room-row:has(.paper-quick button.row-tool) .room-meta'], ['click', '.room-row .paper-quick button.row-tool']], shown: "document.querySelectorAll('.room-row .row-tool.is-kept').length === 3", size: wide },
  'desk-lounge-quick-hover': { ...desk('lounge', '.project-lounge .room-row.is-paper .paper-quick', null, '?shell=web'), pointer: [['move', '.project-lounge .room-row.is-paper .room-meta']], size: wide },
  'desk-papers-quick-hover': { ...desk('papers', '.project-paper .paper-quick'), pointer: [['move', '.project-paper:nth-of-type(4) .project-card-authors']], size: wide },
  'desk-papers-quick-added': { ...desk('papers', '.project-paper .paper-quick'), pointer: [['move', '.project-paper:has(.paper-quick button.row-tool) .project-card-authors'], ['click', '.project-paper .paper-quick button.row-tool']], shown: "document.querySelectorAll('.project-paper .row-tool.is-kept').length === 4", size: wide },
  // My own fondness said from a paper's row in a project's Library: the
  // heart among the glyphs of a row I keep, the five opened from it, and
  // the same on the row unfolded.
  'desk-papers-fond-hover': { ...desk('papers', '.project-paper .paper-quick'), pointer: [['move', '.project-paper:has(.row-tool.is-kept):not(:has(.news-dot)) .project-card-authors']], size: wide },
  'desk-papers-fond-open': { ...desk('papers', '.project-paper .paper-quick'), pointer: [['move', '.project-paper:has(.row-tool.is-kept):not(:has(.news-dot)) .project-card-authors'], ['click', '.project-paper:hover .fondness-mark']], size: wide },
  'desk-papers-fond-unfolded': { ...desk('papers', '.project-paper-open .talk-post', `document.querySelector('[data-paper^="${paper}"]').click(); return true;`), size: wide },
  'desk-papers-fond-unfolded-open': { ...desk('papers', '.project-paper-open .talk-post', `document.querySelector('[data-paper^="${paper}"]').click(); return true;`), pointer: [['click', '.project-paper.is-selected .fondness-mark']], size: wide },
  // The pointer on a row's mark, away from its title: the mark and the
  // title's column lead where the title does. In the Lounge and in a project's lounge.
  'room-row-hover': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row.is-paper') && document.querySelector('.room-suggestion')", pointer: [['move', '.room-row.is-paper:not(.is-dig-led) .room-mark']], size: wide },
  'room-thread-row-hover': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row.is-thread') && document.querySelector('.room-suggestion')", pointer: [['move', '.room-row.is-thread .room-mark']], size: wide },
  'desk-lounge-row-hover': { ...desk('lounge', '.project-lounge .room-row.is-thread', null, '?shell=web'), pointer: [['move', '.project-lounge .room-row.is-thread .room-mark']], size: wide },
  // A dig's row: the paper it is on is said, not a link of its own, so the
  // pointer on it is on the row. And a row unfolded, the pointer in
  // the room beside its ways in: it folds from its title's column, as it unfolds.
  'desk-lounge-dig-on-hover': { ...desk('lounge', '.project-lounge .room-row.is-dig-led .room-dig-on', null, '?shell=web'), pointer: [['move', '.project-lounge .room-row.is-dig-led .room-dig-on']], size: wide },
  'desk-lounge-open-row-hover': { ...desk('lounge', '.project-lounge .room-row.is-open .room-ways', "const go = () => { const t = [...document.querySelectorAll('.project-lounge .room-row.is-paper')].find((r) => !r.querySelector('[data-dig-count]')); if (t) t.querySelector('a.room-title').click(); else setTimeout(go, 100); }; go(); return true;", '?shell=web'), pointer: [['move', '.project-lounge .room-row.is-open .room-row-lead', 0.9]], size: wide },
  'room-plain': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", size: wide },
  'room-in-project': { ...IN_PROJECT, size: wide },
  'phone-room-in-project': { ...IN_PROJECT, size: phone },
  // A project's row in the Lounge pressed: it unfolds where it is, as it
  // does in the project's own lounge. A paper with digs, a board, a thread.
  // A row of the Lounge's own pressed: it unfolds where it is too. A paper
  // with friends' digs, a board, a thread.
  // What a link led to, marked: a reply a line of the Inbox names, and a
  // thread the mail names. The mark fades, so it is held for the picture.
  'room-reply-by-link': { path: '/thread/e2b2c3d4-0000-4000-8000-000000000078?shell=web#reply-e2b2c3d4-0000-4000-8000-00000000007b', ready: "document.querySelector('.room-rows .talk-post.is-pointed')", then: POINTED_HELD, size: wide },
  'room-thread-by-link': { path: '/thread/e2b2c3d4-0000-4000-8000-000000000078?shell=web', ready: "document.querySelector('.room-rows .room-row-open.is-pointed')", then: POINTED_HELD, size: wide },
  // A paper's row come to by its address, as the Lounge's email names it.
  'room-paper-by-link': { path: `/lounge/paper/${P_SURVEY.slice(0, 32)}?shell=web`, ready: "document.querySelector('.room-row.is-open') && document.querySelector('.room-digs .dig-shown canvas') && location.pathname.endsWith('/lounge')", size: wide },
  // What that link in the email opened before: the paper's jacket.
  'paper-by-link': { path: `/paper/${P_SURVEY.slice(0, 32)}?shell=web`, ready: "document.querySelector('.paper-friend-digs .talk-post')", size: wide },
  'room-own-paper': { ...IN_PROJECT, then: OWN_PRESS('paper', ':has([data-dig-count])'), settled: IN_PROJECT_OPENED('.room-digs .dig-shown canvas'), size: wide },
  'room-own-board': { ...IN_PROJECT, then: OWN_PRESS('board'), settled: IN_PROJECT_OPENED('.room-jacket .board-jacket-heading'), size: wide },
  'room-own-thread': { ...IN_PROJECT, then: OWN_PRESS('thread'), settled: IN_PROJECT_OPENED('.room-row-open .thread-jacket .talk-post'), size: wide },
  'phone-room-own-paper': { ...IN_PROJECT, then: OWN_PRESS('paper', ':has([data-dig-count])'), settled: IN_PROJECT_OPENED('.room-digs .talk-post'), size: phone },
  'room-in-project-paper': { ...IN_PROJECT, then: IN_PROJECT_PRESS('paper', ':has([data-dig-count])'), settled: IN_PROJECT_OPENED('.room-digs .talk-post'), size: wide },
  'room-in-project-board': { ...IN_PROJECT, then: IN_PROJECT_PRESS('board'), settled: IN_PROJECT_OPENED('.room-jacket .board-jacket-heading'), size: wide },
  'room-in-project-thread': { ...IN_PROJECT, then: IN_PROJECT_PRESS('thread'), settled: IN_PROJECT_OPENED('.room-row-open .thread-jacket .talk-post'), size: wide },
  'phone-room-in-project-paper': { ...IN_PROJECT, then: IN_PROJECT_PRESS('paper', ':has([data-dig-count])'), settled: IN_PROJECT_OPENED('.room-digs .talk-post'), size: phone },
  'room-thread-mention': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: OPEN_THEN(REPLY_AT), settled: "document.querySelector('.mention-list li')", size: wide },
  'room-thread-reply-rich': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: OPEN_THEN(REPLY_AT, REPLY_PICK, REPLY_DROP), settled: REPLY_STORED, size: wide },
  'room-thread-replied-rich': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: OPEN_THEN(REPLY_AT, REPLY_PICK, REPLY_DROP, REPLY_SEND), settled: "document.querySelectorAll('.thread-jacket .talk-post').length === 5 && document.querySelector('.thread-jacket-replies .talk-post:nth-child(4) .thread-attached img') && document.querySelector('.thread-jacket-replies .talk-post:nth-child(4) .md-mention')", size: wide },
  'phone-room-thread-mention': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: OPEN_THEN(REPLY_AT), settled: "document.querySelector('.mention-list li')", size: phone },
  // A video attached to a reply: in the box, and played where it is read.
  'room-thread-reply-video': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: OPEN_THEN(REPLY_AT, REPLY_PICK, VIDEO_DROP), settled: VIDEO_STORED, size: wide },
  'room-thread-replied-video': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: OPEN_THEN(REPLY_AT, REPLY_PICK, VIDEO_DROP, VIDEO_SEND), settled: "document.querySelectorAll('.thread-jacket .talk-post').length === 5 && document.querySelector('.thread-jacket-replies .talk-post:nth-child(4) .thread-attached')", size: wide },
  'phone-room-thread-replied-video': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: OPEN_THEN(REPLY_AT, REPLY_PICK, VIDEO_DROP, VIDEO_SEND), settled: "document.querySelectorAll('.thread-jacket .talk-post').length === 5 && document.querySelector('.thread-jacket-replies .talk-post:nth-child(4) .thread-attached')", size: phone },
  'phone-room-thread-reply-rich': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: OPEN_THEN(REPLY_AT, REPLY_PICK, REPLY_DROP), settled: REPLY_STORED, size: phone },
  'phone-room-thread-replied-rich': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: OPEN_THEN(REPLY_AT, REPLY_PICK, REPLY_DROP, REPLY_SEND), settled: "document.querySelectorAll('.thread-jacket .talk-post').length === 5 && document.querySelector('.thread-jacket-replies .talk-post:nth-child(4) .thread-attached img')", size: phone },
  'room-start-mention': { path: '/lounge?shell=web', ready: "document.querySelector('.thread-composer')", then: "const type = () => { const f = document.querySelector('.thread-composer .md-field'); if (!f) return setTimeout(type, 100); f.focus(); if (!document.querySelector('.thread-composer-tool[aria-label=Bold]')) return setTimeout(type, 100); document.execCommand('insertText', false, 'Seeing was 0.6 arcsec all night. @'); }; type(); return true;", settled: "document.querySelectorAll('.mention-list li').length === 2", size: wide },
  // A thread whose replies carry links: each link's page shown under the words that carry it.
  'thread-links': { path: '/thread/e2b2c3d4-0000-4000-8000-000000000078?shell=web', ready: "document.querySelectorAll('.thread-jacket .talk-post').length === 4", then: "const show = () => { if (document.querySelectorAll('.thread-jacket :is(.link-card, .link-post:not(.is-waiting))').length < 7) return setTimeout(show, 100); document.querySelector('.thread-jacket-reply').scrollIntoView({ block: 'end' }); }; show(); return true;", settled: "document.querySelectorAll('.thread-jacket :is(.link-card, .link-post:not(.is-waiting))').length === 7", size: { width: 1440, height: 1500 } },
  // The post on X shown whole: X's own frame, which needs X reachable.
  // Taken at one device pixel to one: at two, Chrome's screenshot draws another site's frame at half its size.
  'thread-x-post': { path: '/thread/e2b2c3d4-0000-4000-8000-000000000078?shell=web', ready: "document.querySelectorAll('.thread-jacket .talk-post').length === 4", then: "document.querySelector('.thread-jacket-reply')?.scrollIntoView({ block: 'end' }); return true;", settled: "document.querySelector('.thread-jacket .link-post:not(.is-waiting)') && new Promise((done) => setTimeout(() => done(true), 4000))", size: { width: 1440, height: 1500 }, scale: 1 },
  'phone-thread-x-post': { path: '/thread/e2b2c3d4-0000-4000-8000-000000000078?shell=web', ready: "document.querySelectorAll('.thread-jacket .talk-post').length === 4", then: "document.querySelector('.thread-jacket-reply')?.scrollIntoView({ block: 'end' }); return true;", settled: "document.querySelector('.thread-jacket .link-post:not(.is-waiting)') && new Promise((done) => setTimeout(() => done(true), 4000))", size: phone, scale: 1 },
  'mac-thread-links': { path: '/thread/e2b2c3d4-0000-4000-8000-000000000078?shell=desktop', ready: "document.querySelectorAll('.thread-jacket .talk-post').length === 4", then: "const show = () => { if (document.querySelectorAll('.thread-jacket :is(.link-card, .link-post:not(.is-waiting))').length < 7) return setTimeout(show, 100); document.querySelector('.thread-jacket-reply').scrollIntoView({ block: 'end' }); }; show(); return true;", settled: "document.querySelectorAll('.thread-jacket :is(.link-card, .link-post:not(.is-waiting))').length === 7", size: { width: 1440, height: 1500 } },
  'phone-thread-links': { path: '/thread/e2b2c3d4-0000-4000-8000-000000000078?shell=web', ready: "document.querySelectorAll('.thread-jacket .talk-post').length === 4", then: "const show = () => { if (document.querySelectorAll('.thread-jacket :is(.link-card, .link-post:not(.is-waiting))').length < 7) return setTimeout(show, 100); document.querySelector('.thread-jacket-reply').scrollIntoView({ block: 'end' }); }; show(); return true;", settled: "document.querySelectorAll('.thread-jacket :is(.link-card, .link-post:not(.is-waiting))').length === 7", size: phone },
  // Papol's own links in a reply: an invitation to a project and a paper, each on a card said from what Papol holds.
  // A thread whose words carry an address, in the Lounge: its row's one line writes the address short.
  'room-thread-link-title': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row.is-thread')", size: wide },
  'mac-room-thread-link-title': { path: '/lounge?shell=desktop', ready: "document.querySelector('.room-row.is-thread')", size: wide },
  // A thread whose words run long, in the Lounge: its row keeps to a few lines of them.
  'room-thread-long': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row.is-thread')", size: wide },
  'mac-room-thread-long': { path: '/lounge?shell=desktop', ready: "document.querySelector('.room-row.is-thread')", size: wide },
  'phone-room-thread-long': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row.is-thread')", then: "[...document.querySelectorAll('.room-row.is-thread')].find((row) => row.textContent.includes('closed-loop telemetry')).scrollIntoView({ block: 'start' }); return true;", size: phone },
  'phone-thread-long-word': { path: '/thread/e2b2c3d4-0000-4000-8000-000000000088?shell=web', ready: "document.querySelector('.thread-jacket .talk-post-body, .thread-jacket')", size: phone },
  'phone-room-thread-link-title': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row.is-thread')", then: "[...document.querySelectorAll('.room-row.is-thread')].find((row) => row.textContent.includes('per-night')).scrollIntoView({ block: 'center' }); return true;", size: phone },
  'thread-own-links': { path: '/thread/e2b2c3d4-0000-4000-8000-000000000078?shell=web', ready: "document.querySelectorAll('.thread-jacket .talk-post').length === 4", then: "const show = () => { if (document.querySelectorAll('.thread-jacket .link-card.is-own').length < 2) return setTimeout(show, 100); document.querySelector('.thread-jacket-reply').scrollIntoView({ block: 'end' }); }; show(); return true;", settled: "document.querySelectorAll('.thread-jacket .link-card.is-own').length === 2", size: wide },
  'phone-thread-own-links': { path: '/thread/e2b2c3d4-0000-4000-8000-000000000078?shell=web', ready: "document.querySelectorAll('.thread-jacket .talk-post').length === 4", then: "const show = () => { if (document.querySelectorAll('.thread-jacket .link-card.is-own').length < 2) return setTimeout(show, 100); document.querySelector('.thread-jacket-reply').scrollIntoView({ block: 'end' }); }; show(); return true;", settled: "document.querySelectorAll('.thread-jacket .link-card.is-own').length === 2", size: phone },
  'sign-in': { path: '/signin?shell=web', ready: "document.querySelector('#auth-password')", size: wide },
  'join': { path: '/join?shell=web', ready: "document.querySelector('#auth-display-name')", size: wide },
  'about': { path: '/about?shell=web', ready: "document.querySelector('.about-story')", size: wide },
  'forgot-password': { path: '/signin?shell=web', ready: "document.querySelector('.auth-card')", then: "[...document.querySelectorAll('button')].find((button) => button.textContent.trim() === 'Forgot password?').click(); return true;", settled: "document.querySelector('.auth-card h2')?.textContent === 'Reset password'", size: wide },
  'reset-password': { path: `/reset-password/${'ab'.repeat(32)}?shell=web`, ready: "document.querySelector('#auth-password-confirmation')", size: wide },
  'desk-papers': { ...desk('papers', '.project-paper'), size: wide },
  // The Library's date column turned to who added each paper and when.
  'desk-papers-added': { ...desk('papers', '.project-paper'), then: "const pick = document.querySelector('.project-table-date'); pick.value = 'added'; pick.dispatchEvent(new Event('change', { bubbles: true }));", size: wide },
  // The Library listed by its digs and by its fondness, from their
  // headings; the choice is not left for the pictures after.
  'desk-papers-by-digs': { ...desk('papers', '.project-table-order.is-chosen', "document.querySelector('.project-table-order[aria-label=\"Sort by digs\"]').click(); localStorage.removeItem('papol:project-order'); return true;"), size: wide },
  'desk-papers-by-fondness': { ...desk('papers', '.project-table-order.is-chosen', "document.querySelector('.project-table-order[aria-label=\"Sort by fondness\"]').click(); localStorage.removeItem('papol:project-order'); return true;"), size: wide },
  'desk-papers-fondness-off': { ...desk('papers', '.project-paper'), fondOff: true, size: wide },
  'desk-manage-fondness-off': { ...desk('manage', '.project-manage-danger'), fondOff: true, size: wide },
  // The project's lounge: what its members did in it and the threads they
  // start there, in the Lounge's own card; a thread opened on its jacket in
  // the rows' place; and a member asked for with "@" in the lounge's box.
  // A paper's digs unfolded under its row, none of them opened.
  'desk-lounge-digs': { ...desk('lounge', '.project-lounge .room-digs .talk-post', "const go = () => { const t = [...document.querySelectorAll('.project-lounge [data-dig-count]')].sort((a, b) => b.dataset.digCount - a.dataset.digCount)[0]; if (t) t.closest('.room-row').querySelector('a.room-title, a.room-thread-open').click(); else setTimeout(go, 100); }; go(); return true;", '?shell=web'), size: wide },
  'mac-desk-lounge-digs': { ...desk('lounge', '.project-lounge .room-digs .talk-post', "const go = () => { const t = [...document.querySelectorAll('.project-lounge [data-dig-count]')].sort((a, b) => b.dataset.digCount - a.dataset.digCount)[0]; if (t) t.closest('.room-row').querySelector('a.room-title, a.room-thread-open').click(); else setTimeout(go, 100); }; go(); return true;", '?shell=desktop'), size: wide },
  // A paper with no digs, unfolded from its title: its ways in are on its row.
  'desk-lounge-brief': { ...desk('lounge', '.project-lounge .room-row.is-open .room-ways', "const go = () => { const t = [...document.querySelectorAll('.project-lounge .room-row.is-paper')].find((r) => !r.querySelector('[data-dig-count]')); if (t) t.querySelector('a.room-title, a.room-thread-open').click(); else setTimeout(go, 100); }; go(); return true;", '?shell=web'), size: wide },
  'mac-desk-lounge-brief': { ...desk('lounge', '.project-lounge .room-row.is-open .room-ways', "const go = () => { const t = [...document.querySelectorAll('.project-lounge .room-row.is-paper')].find((r) => !r.querySelector('[data-dig-count]')); if (t) t.querySelector('a.room-title, a.room-thread-open').click(); else setTimeout(go, 100); }; go(); return true;", '?shell=desktop'), size: wide },
  'phone-desk-lounge-brief': { ...desk('lounge', '.project-lounge .room-row.is-open .room-ways', "const go = () => { const t = [...document.querySelectorAll('.project-lounge .room-row.is-paper')].find((r) => !r.querySelector('[data-dig-count]')); if (t) t.querySelector('a.room-title, a.room-thread-open').click(); else setTimeout(go, 100); }; go(); return true;", '?shell=web'), size: phone },
  // And a board, on its digs and its jacket.
  'desk-lounge-board': { ...desk('lounge', '.project-lounge .room-jacket .board-jacket-heading', "const go = () => { const t = document.querySelector('.project-lounge .room-row.is-board [data-dig-count]'); if (t) t.closest('.room-row').querySelector('a.room-title, a.room-thread-open').click(); else setTimeout(go, 100); }; go(); return true;", '?shell=web'), size: wide },
  // The same on a tall window, to see every dig of the paper at once.
  'desk-lounge-digs-tall': { ...desk('lounge', '.project-lounge .room-digs .talk-post', "const go = () => { const t = [...document.querySelectorAll('.project-lounge [data-dig-count]')].sort((a, b) => b.dataset.digCount - a.dataset.digCount)[0]; if (t) t.closest('.room-row').querySelector('a.room-title, a.room-thread-open').click(); else setTimeout(go, 100); }; go(); return true;", '?shell=web'), size: { width: 1440, height: 2400 } },
  'phone-desk-lounge-digs': { ...desk('lounge', '.project-lounge .room-digs .talk-post', "const go = () => { const t = [...document.querySelectorAll('.project-lounge [data-dig-count]')].sort((a, b) => b.dataset.digCount - a.dataset.digCount)[0]; if (t) t.closest('.room-row').querySelector('a.room-title, a.room-thread-open').click(); else setTimeout(go, 100); }; go(); return true;", '?shell=web'), size: phone },
  'desk-lounge': { ...desk('lounge', '.project-lounge .room-row.is-thread', null, '?shell=web'), size: wide },
  'mac-desk-lounge': { ...desk('lounge', '.project-lounge .room-row.is-thread', null, '?shell=desktop'), size: wide },
  'phone-desk-lounge': { ...desk('lounge', '.project-lounge .room-row.is-thread', null, '?shell=web'), size: phone },
  'desk-lounge-thread': { ...desk('lounge', '.project-lounge .room-row-open .thread-jacket .talk-post', "const go = () => { const t = document.querySelector('.project-lounge .room-thread-open'); if (t) t.click(); else setTimeout(go, 100); }; go(); return true;", '?shell=web'), size: wide },
  'phone-desk-lounge-thread': { ...desk('lounge', '.project-lounge .room-row-open .thread-jacket .talk-post', "const go = () => { const t = document.querySelector('.project-lounge .room-thread-open'); if (t) t.click(); else setTimeout(go, 100); }; go(); return true;", '?shell=web'), size: phone },
  'desk-lounge-mention': { ...desk('lounge', '.mention-list li', "const type = () => { const f = document.querySelector('.project-lounge .thread-composer .md-field'); if (!f) return setTimeout(type, 100); f.focus(); if (!document.querySelector('.project-lounge .thread-composer-tool')) return setTimeout(type, 100); document.execCommand('insertText', false, 'Telemetry from the 14th is uploaded. @m'); }; type(); return true;", '?shell=web'), size: wide },
  // A keeper writing what the project is about, under its name.
  'desk-description': { ...desk('papers', '.project-description-input:focus', "document.querySelector('.project-description-input').focus(); return true;"), size: wide },
  // A description that runs long: on the web and a phone, for its keeper
  // and for another member, and in the Mac's toolbar.
  'desk-description-long': { ...desk('papers', '.project-description'), longAbout: true, size: wide },
  'desk-description-long-member': { ...desk('papers', '.project-description'), longAbout: true, reader: true, size: wide },
  'phone-desk-description-long': { ...desk('papers', '.project-description', null, '?shell=web'), longAbout: true, size: phone },
  'mac-desk-description-long': { ...desk('papers', '.project-description', null, '?shell=desktop'), longAbout: true, size: wide },
  // The Boards tab: a row per board, the latest's jacket beside them.
  'desk-boards': { ...desk('boards', '.project-board-open .board-jacket-heading', "const go = () => { const b = document.querySelector('.project-boards [data-board]'); if (b) b.click(); else setTimeout(go, 100); }; go(); return true;"), size: wide },
  'mac-desk-boards': { ...desk('boards', '.project-board-open .board-jacket-heading', "const go = () => { const b = document.querySelector('.project-boards [data-board]'); if (b) b.click(); else setTimeout(go, 100); }; go(); return true;", '?shell=desktop'), size: wide },
  'phone-desk-boards': { ...desk('boards', '.project-board', null, '?shell=web'), size: phone },
  // The last row pressed: it takes the new board's name in place.
  'desk-board-new': { ...desk('boards', '.project-board-name:focus', "const go = () => { const b = document.querySelector('.project-board-add'); if (b) b.click(); else setTimeout(go, 100); }; go(); return true;", '?shell=web'), size: wide },
  'desk-digs': { ...dig('.project-talk-panel .talk-post'), size: wide },
  // The pointer over a dig: on the top line of the last thing said in it,
  // the face that offers the emoji and Reply's bubble beside it. In a project's Digs, under an unfolded
  // row of its lounge, and on a paper's jacket.
  'desk-digs-hover': { ...dig('.project-talk-panel .talk-post'), pointer: [['move', '.project-talk-panel .talk-post .talk-post-body']], size: wide },
  'desk-lounge-dig-hover': { ...desk('lounge', '.project-lounge .room-digs .project-talk-panel .talk-post', "const go = () => { const t = [...document.querySelectorAll('.project-lounge [data-dig-count]')].sort((a, b) => b.dataset.digCount - a.dataset.digCount)[0]; if (!t) return setTimeout(go, 100); t.closest('.room-row').querySelector('a.room-title, a.room-thread-open').click(); const open = () => { const d = document.querySelector('.project-lounge .room-digs [data-dig]'); if (d) d.click(); else setTimeout(open, 100); }; open(); }; go(); return true;", '?shell=web'), pointer: [['move', '.project-lounge .room-digs .project-talk-panel .talk-post .talk-post-body']], size: wide },
  'jacket-dig-hover': { path: `/paper/${P_SURVEY.slice(0, 32)}?shell=web`, ready: "document.querySelector('.paper-friend-digs .talk-post')", then: "[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); document.querySelector('.paper-friend-digs').scrollIntoView({ block: 'center' }); return true;", pointer: [['move', '.paper-friend-digs .talk-post .talk-post-body']], size: wide },
  // The paper with the most digs unfolded, and the first of its digs opened.
  'desk-lounge-dig-open': { ...desk('lounge', '.project-lounge .room-digs .project-talk-panel .talk-post', "const go = () => { const t = [...document.querySelectorAll('.project-lounge [data-dig-count]')].sort((a, b) => b.dataset.digCount - a.dataset.digCount)[0]; if (!t) return setTimeout(go, 100); t.closest('.room-row').querySelector('a.room-title, a.room-thread-open').click(); const open = () => { const d = document.querySelector('.project-lounge .room-digs [data-dig]'); if (d) d.click(); else setTimeout(open, 100); }; open(); }; go(); return true;", '?shell=web'), size: wide },
  // A dig on ink and a dig on a clip, opened: each shows the piece of the
  // page it is on, under the line that says who wrote it.
  'desk-digs-ink': { ...dig('.project-talk-panel .dig-shown canvas', null, '', 'd9000000-0000-4000-8000-000000000002'), size: wide },
  'desk-digs-clip': { ...dig('.project-talk-panel .dig-shown canvas', null, '', 'd9000000-0000-4000-8000-000000000003'), size: wide },
  'phone-desk-digs-ink': { ...dig('.project-talk-panel .dig-shown canvas', null, '?shell=web', 'd9000000-0000-4000-8000-000000000002'), size: phone },
  'phone-desk-digs-clip': { ...dig('.project-talk-panel .dig-shown canvas', null, '?shell=web', 'd9000000-0000-4000-8000-000000000003'), size: phone },
  // A board picked in the Boards tab, and where it leads: its jacket.
  'board-click': { ...desk('boards', '.project-board', "const go = () => { const b = document.querySelectorAll('.project-board .project-row-open')[1]; if (b) b.click(); else setTimeout(go, 100); }; go(); return true;"), settled: boardOpen, size: wide },
  'mac-board-click': { ...desk('boards', '.project-board', "const go = () => { const b = document.querySelectorAll('.project-board .project-row-open')[1]; if (b) b.click(); else setTimeout(go, 100); }; go(); return true;", '?shell=desktop'), settled: boardOpen, size: wide },
  'phone-board-click': { ...desk('boards', '.project-board', "const go = () => { const b = document.querySelectorAll('.project-board .project-row-open')[1]; if (b) b.click(); else setTimeout(go, 100); }; go(); return true;", '?shell=web'), settled: boardOpen, size: phone },
  // A post in the open dig, written as a reply in a thread is: someone
  // asked for with "@"; the words with a mark from the bar, a picture and a
  // file attached; and the post as it reads once sent.
  'desk-digs-mention': { ...dig('.mention-list li', `${DIG_AT(DIG_BOX)} return true;`), size: wide },
  'desk-digs-reply-rich': { ...dig('.project-talk-panel .talk-post', `${DIG_AT(DIG_BOX)} ${REPLY_PICK} ${DIG_DROP(DIG_BOX)} return true;`), settled: DIG_STORED(DIG_BOX), size: wide },
  'desk-digs-replied-rich': { ...dig('.project-talk-panel .talk-post', `${DIG_AT(DIG_BOX)} ${REPLY_PICK} ${DIG_DROP(DIG_BOX)} ${DIG_SEND(DIG_BOX)} return true;`), settled: "document.querySelector('.project-talk-panel .talk-post .thread-attached img') && document.querySelector('.project-talk-panel .talk-post .md-mention')", size: wide },
  'phone-digs-reply-rich': { ...dig('.project-talk-panel .talk-post', `${DIG_AT(DIG_BOX)} ${REPLY_PICK} ${DIG_DROP(DIG_BOX)} return true;`, '?shell=web'), settled: DIG_STORED(DIG_BOX), size: phone },
  'phone-digs-replied-rich': { ...dig('.project-talk-panel .talk-post', `${DIG_AT(DIG_BOX)} ${REPLY_PICK} ${DIG_DROP(DIG_BOX)} ${DIG_SEND(DIG_BOX)} return true;`, '?shell=web'), settled: "document.querySelector('.project-talk-panel .talk-post .thread-attached img')", size: phone },
  // The same in a friend's dig on a paper's jacket: Reply pressed and a post written, then sent.
  'paper-friend-dig-reply-rich': { path: `/paper/${P_SURVEY.slice(0, 32)}?shell=web`, ready: "document.querySelector('.paper-friend-digs .talk-post')", then: `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); document.querySelector('.paper-friend-digs .talk-post-reply').click(); ${DIG_AT(JACKET_DIG_BOX)} ${REPLY_PICK} ${DIG_DROP(JACKET_DIG_BOX)} const show = () => { if (!(${DIG_STORED(JACKET_DIG_BOX)})) return setTimeout(show, 100); document.querySelector('${JACKET_DIG_BOX}').scrollIntoView({ block: 'end' }); }; show(); return true;`, settled: DIG_STORED(JACKET_DIG_BOX), size: wide },
  'paper-friend-dig-replied-rich': { path: `/paper/${P_SURVEY.slice(0, 32)}?shell=web`, ready: "document.querySelector('.paper-friend-digs .talk-post')", then: `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); document.querySelector('.paper-friend-digs .talk-post-reply').click(); ${DIG_AT(JACKET_DIG_BOX)} ${REPLY_PICK} ${DIG_DROP(JACKET_DIG_BOX)} ${DIG_SEND(JACKET_DIG_BOX)} const show = () => { const last = document.querySelector('.paper-friend-digs .talk-post .thread-attached img'); if (!last) return setTimeout(show, 100); document.activeElement.blur(); document.querySelector('.paper-friend-digs').scrollIntoView({ block: 'end' }); }; show(); return true;`, settled: "document.querySelector('.paper-friend-digs .talk-post .thread-attached img') && document.querySelector('.paper-friend-digs .talk-post .md-mention')", size: wide },
  'phone-paper-friend-dig-reply-rich': { path: `/paper/${P_SURVEY.slice(0, 32)}?shell=web`, ready: "document.querySelector('.paper-friend-digs .talk-post')", then: `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); document.querySelector('.paper-friend-digs .talk-post-reply').click(); ${DIG_AT(JACKET_DIG_BOX)} ${REPLY_PICK} ${DIG_DROP(JACKET_DIG_BOX)} const show = () => { if (!(${DIG_STORED(JACKET_DIG_BOX)})) return setTimeout(show, 100); document.querySelector('${JACKET_DIG_BOX}').scrollIntoView({ block: 'end' }); }; show(); return true;`, settled: DIG_STORED(JACKET_DIG_BOX), size: phone },
  // A keeper finding someone already in Papol to add.
  // Manage: the project's name, description, members and invitation, and
  // for its keeper deleting it, in one tab; and Delete project pressed.
  // Private pressed in Manage: the choice is sent, and nothing is said to have failed.
  'desk-manage-private': { ...desk('manage', '.project-manage-danger', "const go = () => { const box = [...document.querySelectorAll('.project-manage-choice')].find((l) => l.textContent.trim() === 'Private')?.querySelector('input'); if (!box) return setTimeout(go, 100); box.click(); }; go(); return true;"), shown: "[...document.querySelectorAll('.project-manage-choice')].find((l) => l.textContent.trim() === 'Private')?.querySelector('input').checked", size: wide },
  'desk-manage': { ...desk('manage', '.project-manage-danger'), size: wide },
  // A keeper inviting someone by name, in Manage: found, and then invited,
  // listed under Invited with the way to take it back.
  'desk-manage-invite-find': { ...desk('manage', '.project-manage-invite .project-add-found .project-person', "const go = () => { const f = document.querySelector('.project-manage-invite .project-add-field'); if (!f) return setTimeout(go, 100); f.scrollIntoView({ block: 'center' }); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(f, 'mar'); f.dispatchEvent(new Event('input', { bubbles: true })); }; go(); return true;", '?shell=web'), size: wide },
  'desk-manage-invited': { ...desk('manage', '.project-invited .project-person:nth-child(2)', "const go = () => { const f = document.querySelector('.project-manage-invite .project-add-field'); if (!f) return setTimeout(go, 100); f.scrollIntoView({ block: 'center' }); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(f, 'mar'); f.dispatchEvent(new Event('input', { bubbles: true })); const press = () => { const b = document.querySelector('.project-add-found button'); if (!b) return setTimeout(press, 100); b.click(); }; press(); }; go(); return true;", '?shell=web'), size: wide },
  'phone-desk-manage-invited': { ...desk('manage', '.project-invited .project-person:nth-child(2)', "const go = () => { const f = document.querySelector('.project-manage-invite .project-add-field'); if (!f) return setTimeout(go, 100); f.scrollIntoView({ block: 'center' }); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(f, 'mar'); f.dispatchEvent(new Event('input', { bubbles: true })); const press = () => { const b = document.querySelector('.project-add-found button'); if (!b) return setTimeout(press, 100); b.click(); }; press(); }; go(); return true;", '?shell=web'), size: phone },
  // An invitation waiting for the member: in their Lounge, beside whoever
  // asked to be friends, in their
  // inbox, at the project's door and on the Projects page; and answered.
  'room-invitation': { path: '/lounge?shell=web', ready: "document.querySelector('.room .room-invitation')", size: wide },
  'phone-room-invitation': { path: '/lounge?shell=web', ready: "document.querySelector('.room .room-invitation')", size: phone },
  'room-invitation-accepted': { path: '/lounge?shell=web', ready: "document.querySelector('.room .room-invitation')", then: "document.querySelector('.room-invitation .friend-accept').click(); return true;", settled: "location.pathname.includes('/project/') && document.querySelector('.project-tabs')", size: wide },
  'room-invitation-declined': { path: '/lounge?shell=web', ready: "document.querySelector('.room .room-invitation')", then: "document.querySelector('.room-invitation .room-request-not-now').click(); return true;", settled: "!document.querySelector('.room-invitation')", size: wide },
  'inbox-invitation': { path: '/inbox?shell=web', ready: "document.querySelector('.you-page .notification-item .friend-accept')", size: wide },
  'inbox-invitation-accepted': { path: '/inbox?shell=web', ready: "document.querySelector('.you-page .notification-item .friend-accept')", then: "document.querySelector('.notification-item .friend-accept').click(); return true;", settled: "document.querySelector('.notification-answered')", size: wide },
  'project-invited': { path: `/project/${INVITED}?shell=web`, ready: "document.querySelector('.project-door-answer')", size: wide },
  'phone-project-invited': { path: `/project/${INVITED}?shell=web`, ready: "document.querySelector('.project-door-answer')", size: phone },
  'desk-manage-bottom': { ...desk('manage', '.project-manage-danger', "const go = () => { const d = document.querySelector('.project-manage-danger'); if (d) d.scrollIntoView({ block: 'end' }); else setTimeout(go, 100); }; go(); return true;"), size: wide },
  'mac-desk-manage': { ...desk('manage', '.project-manage-danger', null, '?shell=desktop'), size: wide },
  'mac-desk-manage-delete': { ...desk('manage', '.papol-confirm', "const go = () => { const b = document.querySelector('.project-manage-delete'); if (b) b.click(); else setTimeout(go, 100); }; go(); return true;", '?shell=desktop'), size: wide },
  // Delete project confirmed: the project is gone and the nook is back.
  'mac-desk-manage-deleted': { ...desk('manage', '.project-manage-danger', "const go = () => { const b = document.querySelector('.project-manage-delete'); if (b) b.click(); else setTimeout(go, 100); }; go(); const ok = () => { const b = document.querySelector('.papol-confirm .ok'); if (b) b.click(); else setTimeout(ok, 100); }; ok(); return true;", '?shell=desktop'), settled: "!document.querySelector('.project-page') && !location.pathname.startsWith('/project/')", size: wide },
  // Make keeper pressed for Ana: a project has one keeper, so it is handed on.
  'mac-desk-manage-keeper': { ...desk('manage', '.papol-confirm', "const go = () => { const b = [...document.querySelectorAll('.project-manage .project-person-actions button')].find((x) => x.textContent.trim() === 'Make keeper'); if (b) b.click(); else setTimeout(go, 100); }; go(); return true;", '?shell=desktop'), size: wide },
  'phone-desk-manage': { ...desk('manage', '.project-manage-danger', null, '?shell=web'), size: phone },
  // A face on the tabs row, and where it leads: that member's nook.
  'seat-nook': { ...desk('papers', '.project-paper', "document.querySelector('.project-seat[href$=\"0002\"]').click(); return true;"), settled: "document.body.innerText.includes('Ana Reyes') && !document.querySelector('.project-page')", size: wide },
  // A paper picked in the Papers tab: its brief beside the list.
  'desk-paper': { ...desk('papers', '.project-paper-open .talk-post', `document.querySelector('[data-paper^="${paper}"]').click(); return true;`), size: wide },
  // The whole of a brief on a tall window: your dig to write, then the others'.
  'desk-paper-tall': { ...desk('papers', '.project-paper-open .talk-post', `document.querySelector('[data-paper^="${paper}"]').click(); return true;`), size: { width: 1440, height: 1500 } },
  // Your dig's line in a brief, pressed: it opens downward to write in.
  'desk-paper-writing': { ...desk('papers', '.project-paper-open .is-yours .md-field:focus-within', `document.querySelector('[data-paper^="${paper}"]').click(); const go = (n = 0) => { const b = document.querySelector('.project-paper-open .is-yours .md-field'); if (b && document.activeElement !== b) b.focus(); if (n < 30) setTimeout(() => go(n + 1), 100); }; go(); return true;`), size: wide },
  // The digs made inside a paper, in its brief: each led by its place.
  'desk-paper-inside': { ...desk('papers', '.project-paper-open .paper-brief-inside .paper-brief-dig:last-child .dig-shown canvas', `document.querySelector('[data-paper^="${paper}"]').click(); const go = () => { const f = document.querySelector('.project-paper-open .paper-brief-inside'); if (f) f.scrollIntoView({ block: 'center' }); else setTimeout(go, 100); }; go(); return true;`), size: wide },
  'phone-paper-inside': { ...desk('papers', '.project-paper-open .paper-brief-inside .paper-brief-dig:last-child .dig-shown canvas', `document.querySelector('[data-paper^="${paper}"]').click(); const go = () => { const f = document.querySelector('.project-paper-open .paper-brief-inside'); if (f) f.scrollIntoView({ block: 'start' }); else setTimeout(go, 100); }; go(); return true;`, '?shell=web'), size: phone },
  // A brief's dig with its folded post box opened.
  'desk-paper-post': { ...desk('papers', '.project-paper-open .talk-reply-box .md-field', `document.querySelector('[data-paper^="${paper}"]').click(); const go = () => { const b = document.querySelector('.project-paper-open .talk-post-reply'); if (b) b.click(); else setTimeout(go, 100); }; go(); return true;`), size: wide },
  // A press on blank desk beside a brief's dig, then on its post box: only
  // the box itself opens.
  'desk-paper-blank-press': { ...desk('papers', '.project-paper-open .talk-post', `document.querySelector('[data-paper^="${paper}"]').click(); return true;`), size: wide, pointer: [['click', { x: 600, y: 797 }]] },
  'desk-paper-box-press': { ...desk('papers', '.project-paper-open .talk-post', `document.querySelector('[data-paper^="${paper}"]').click(); return true;`), size: wide, pointer: [['click', '.project-paper-open .is-yours .md-field']] },
  // Your own post in a brief's dig, its options shown.
  'desk-post-actions': { ...desk('papers', '.project-paper-open .talk-post.is-mine .talk-post-actions button', `document.querySelector('[data-paper^="${paper}"]').click(); return true;`), size: wide },
  // A member's face in a paper's dig, and where it leads: their nook.
  'face-nook': { ...desk('papers', '.project-paper', `document.querySelector('[data-paper^="${paper}"]').click(); const go = () => { const f = document.querySelector('.project-paper-open .talk-post .face-link[href$="0002"]'); if (f) f.click(); else setTimeout(go, 100); }; go(); return true;`), settled: "document.body.innerText.includes('Ana Reyes') && !document.querySelector('.project-page')", size: wide },
  'mac-face-nook': { ...desk('papers', '.project-paper', `document.querySelector('[data-paper^="${paper}"]').click(); const go = () => { const f = document.querySelector('.project-paper-open .talk-post .face-link[href$="0002"]'); if (f) f.click(); else setTimeout(go, 100); }; go(); return true;`, '?shell=desktop'), settled: "document.body.innerText.includes('Ana Reyes') && !document.querySelector('.project-page')", size: wide },
  'mac-desk-papers': { ...desk('papers', '.project-paper', null, '?shell=desktop'), size: wide },
  'mac-desk-digs': { ...dig('.project-talk-panel .talk-post', null, '?shell=desktop'), size: wide },
  'mac-desk-paper': { ...desk('papers', '.project-paper-open .talk-post', `document.querySelector('[data-paper^="${paper}"]').click(); return true;`, '?shell=desktop'), size: wide },
  'phone-desk': { ...desk('papers', '.project-paper', null, '?shell=web'), size: phone },
  // The Digs tab on a phone, its first dig opened under its row.
  'phone-desk-digs': { ...dig('.project-talk-panel .talk-post', null, '?shell=web'), size: phone },
  // A dig opened under its row on a phone.
  'phone-digs': { ...dig('.project-talk-panel .talk-post', null, '?shell=web'), size: phone },
  // A path no page answers: the report is offered over the nook.
  'unknown-page': { path: '/nowhere?shell=web', ready: "document.querySelector('.nook .desk-title') && document.querySelector('[role=dialog]') && location.pathname === '/'", size: wide },
  // A link in the app to such a path: the report, and the page stays put.
  'unknown-link': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", then: "const a = document.createElement('a'); a.href = '/nowhere'; document.querySelector('.desk-title').append(a); a.click(); return true;", settled: "document.querySelector('[role=dialog]') && location.pathname === '/' && document.querySelector('.nook .desk-title')", size: wide },
  // Digs: every dig the member wrote, gathered by the tags in them; narrowed
  // to one tag; on a phone; and in the Mac app, a dig picked and its paper
  // open beside the list.
  digs: { path: '/digs?shell=web', ready: "document.querySelector('.desk-digs-table .desk-dig-words')", size: wide },
  'digs-tag': { path: '/digs?tag=loop-delay&shell=web', ready: "document.querySelector('.desk-digs-table .desk-dig-words') && document.querySelector('.desk-tag.is-on')", size: wide },
  'phone-digs': { path: '/digs?shell=web', ready: "document.querySelector('.desk-digs-table .desk-dig-words')", then: "document.querySelector('.desk-digs').scrollIntoView(); return true;", size: phone },
  'mac-digs': { path: '/digs?shell=desktop', ready: "document.querySelector('.desktop-dig-row')", then: `${PROD_CHROME} return true;`, size: wide },
  'mac-digs-tag': { path: '/digs?tag=loop-delay&shell=desktop', ready: "document.querySelector('.desktop-dig-row')", then: `${PROD_CHROME} document.querySelector('.desktop-dig-row').click(); return true;`, settled: "document.querySelector('.desktop-detail-pane .md-tag') && document.querySelector('.desktop-dig-row.selected')", size: wide },
  // A tag in a dig: "#" typed in the box a dig is written in offers the
  // member's tags; one picked is tinted in the box, with the line that says
  // readers see it as plain text; and the member's own digs on a paper's
  // jacket, the tags in them tinted and leading to Digs.
  'dig-tag-suggest': { path: `/paper/${paper}?shell=web`, ready: "document.querySelector('.paper-dig .talk-dig-new .md-field')", then: `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); document.querySelector('.paper-dig').scrollIntoView({ block: 'center' }); const f = document.querySelector('.paper-dig .talk-dig-new .md-field'); f.focus(); document.execCommand('insertText', false, ${JSON.stringify(TYPED + ' #')}); return true;`, settled: TAGS_SETTLED, size: wide },
  'dig-tag-written': { path: `/paper/${paper}?shell=web`, ready: "document.querySelector('.paper-dig .talk-dig-new .md-field')", then: `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); document.querySelector('.paper-dig').scrollIntoView({ block: 'center' }); const f = document.querySelector('.paper-dig .talk-dig-new .md-field'); f.focus(); document.execCommand('insertText', false, ${JSON.stringify(TYPED + ' #loop-delay #todo')}); return true;`, settled: TAGS_WRITTEN, size: wide },
  'phone-dig-tag-suggest': { path: `/paper/${paper}?shell=web`, ready: "document.querySelector('.paper-dig .talk-dig-new .md-field')", then: `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); document.querySelector('.paper-dig').scrollIntoView({ block: 'center' }); const f = document.querySelector('.paper-dig .talk-dig-new .md-field'); f.focus(); document.execCommand('insertText', false, ${JSON.stringify(TYPED + ' #')}); return true;`, settled: TAGS_SETTLED, size: phone },
  // My own dig reworded: "#" offers my tags there too, and the line under the box says who sees them.
  'dig-tag-reword': { path: `/paper/${P_SURVEY.slice(0, 32)}?shell=web`, ready: "document.querySelector('.paper-friend-digs .talk-post')", then: "[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); const go = () => { const e = document.querySelector('#your-dig .talk-post [aria-label=\"Edit\"]'); if (!e) return setTimeout(go, 100); e.click(); const type = () => { const f = document.querySelector('#your-dig .talk-post-edit .md-field'); if (!f) return setTimeout(type, 100); f.blur(); f.focus(); document.execCommand('insertText', false, ' #t'); }; type(); }; go(); return true;", settled: "document.querySelectorAll('.mention-list.is-tags li').length > 1 && document.querySelector('#your-dig .talk-post-edit .dig-tag-hint')", size: wide },
  'jacket-dig-tags': { path: `/paper/${P_SURVEY.slice(0, 32)}?shell=web`, ready: "document.querySelector('.paper-friend-digs .talk-post')", then: "[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); const show = () => { if (document.querySelectorAll('#your-dig .talk-post').length < 3) return setTimeout(show, 100); document.querySelector('#your-dig').scrollIntoView({ block: 'center' }); }; show(); return true;", settled: TAGS_READ, size: wide },
  nook: { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", size: wide },
  // The nook's last column: its head opened on what it can say, and the
  // papers listed by when each was last read.
  'nook-column-open': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", then: "document.querySelector('.desk-col-pick').click(); return true;", settled: "document.querySelector('.desk-col-list')", size: wide },
  'nook-column-read': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", then: "document.querySelector('.desk-col-pick').click(); setTimeout(() => document.querySelector('.desk-col-list [role=option]:nth-child(3)').click(), 100); return true;", settled: "document.querySelector('.desk-col-pick').textContent.trim() === 'Last read' && (document.activeElement.blur(), true)", size: wide },
  // The nook of a member who chose, in a project's Manage, to have that
  // project listed there: its papers they do not keep among their own,
  // and its boards after theirs.
  // The eye at the end of a project's row in the rail, pressed: the
  // project is now listed in the nook, and its eye is whole and stays.
  'nook-project-list-pressed': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-project-shown')", then: "document.querySelector('.desk-project-shown').click()", size: wide },
  'nook-project-listed': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-row-project')", size: wide, listed: true },
  // The pointer on a row of the nook that is a project's paper the member
  // does not keep, on a row of Passing, and on a row of someone else's
  // nook: Read and Add to my nook, as on any other paper's row.
  'nook-project-listed-hover': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-row-project')", pointer: [['move', '.desk-table tr.is-project .desk-meta']], size: wide, listed: true },
  'nook-passing-hover': { path: '/passing?shell=web', ready: "document.querySelector('.desk-marked .desk-title')", pointer: [['move', '.desk-marked .desk-table tbody tr .desk-meta']], size: wide },
  'their-nook-hover': { path: '/u/a1b2c3d4-0000-4000-8000-000000000002?shell=web', ready: "document.querySelector('.their-list .their-meta')", pointer: [['move', '.their-list li:nth-child(2) .their-meta']], size: wide },
  'phone-nook-project-listed': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-row-project')", size: phone, listed: true },
  // One of that project's boards picked in the nook's rail: its jacket
  // beside the rail, as one of the member's own boards opens.
  'nook-project-board': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-row.is-nested')", then: "document.querySelector('.desk-row.is-nested').click(); return true;", settled: "document.querySelector('.desk-row.is-nested.is-on') && document.querySelector('.desk-board')?.innerText.includes('Open board')", size: wide, listed: true },
  // Manage, opened from the rail: the shelves, the member's colour for
  // each of their projects, and their tags.
  'nook-manage': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", then: "[...document.querySelectorAll('.desk-rail .desk-quiet')].find((b) => b.textContent === 'Manage').click(); return true;", settled: "document.querySelector('.shelf-manager')", size: wide },
  // The same for someone chosen to have reading aids prepared: each shelf
  // says whether a paper added to it has its aids prepared, and one does.
  'nook-manage-aids': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", then: "[...document.querySelectorAll('.desk-rail .desk-quiet')].find((b) => b.textContent === 'Manage').click(); return true;", settled: "document.querySelector('.shelf-manager .shelf-aids')", shelvesAsk: [DRAFTS], size: wide },
  'phone-nook-manage': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", then: "[...document.querySelectorAll('.desk-quiet')].find((b) => b.textContent === 'Manage').click(); return true;", settled: "document.querySelector('.shelf-manager')", size: phone },
  'phone-nook-manage-aids': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", then: "[...document.querySelectorAll('.desk-quiet')].find((b) => b.textContent === 'Manage').click(); return true;", settled: "document.querySelector('.shelf-manager .shelf-aids')", shelvesAsk: [DRAFTS], size: phone },
  // A paper taken by its row's bar: the pointer on the bar; the row held
  // over a shelf; and what the nook says once it is dropped on a shelf, on
  // the shelf it was already on, on a project, and on a project that
  // already holds it. The same in the Mac
  // app, where the whole row is the handle.
  // The pointer on a Lounge row's line under its title: the title is
  // underlined wherever a press opens the row, whatever leads it.
  'room-row-meta-hover': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row.is-paper') && document.querySelector('.room-suggestion')", pointer: [['move', '.room-row.is-paper:not(.is-dig-led) .room-meta']], size: wide },
  'room-row-dig-hover': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row.is-paper') && document.querySelector('.room-suggestion')", pointer: [['move', '.room-row.is-dig-led .room-meta']], size: wide },
  'room-row-thread-hover': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row.is-paper') && document.querySelector('.room-suggestion')", pointer: [['move', '.room-row.is-thread .room-meta']], size: wide },
  'room-row-date-hover': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row.is-paper') && document.querySelector('.room-suggestion')", pointer: [['move', '.room-row.is-paper:not(.is-dig-led) .room-when']], size: wide },
  'room-row-date-pressed': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row.is-paper') && document.querySelector('.room-suggestion')", pointer: [['click', '.room-row.is-paper:not(.is-dig-led) .room-when']], size: wide },
  // The pointer on a row of the nook, away from its title, and that row
  // pressed there: its paper opens.
  'nook-row-hover': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", pointer: [['move', '.desk-table tbody tr:nth-child(2) .desk-meta']], size: wide },
  // The pointer on one of a row's glyphs: that glyph alone is on a ground
  // darker than its row's.
  'nook-tool-hover': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", pointer: [['move', '.desk-table tbody tr:nth-child(2) .desk-tool:not(.is-read):not(.is-danger)']], size: wide },
  'nook-read-hover': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", pointer: [['move', '.desk-table tbody tr:nth-child(2) .desk-tool.is-read']], size: wide },
  // Read on the row of a paper with reading aids: gold, in the nook and
  // on a row of the Lounge, at rest under the pointer's row and under the pointer itself.
  'nook-read-aids': { path: '/?shell=web', aided: ['all'], ready: "document.querySelector('.nook .desk-tool.has-aids')", pointer: [['move', '.desk-table tbody tr:nth-child(2) td:nth-child(2)']], size: wide },
  'nook-read-aids-hover': { path: '/?shell=web', aided: ['all'], ready: "document.querySelector('.nook .desk-tool.has-aids')", pointer: [['move', '.desk-table tbody tr:nth-child(2) .desk-tool.is-read']], size: wide },
  'room-read-aids': { path: '/lounge?shell=web', aided: ['all'], ready: "document.querySelector('.room-row .row-tool.has-aids') && document.querySelector('.room-suggestion')", pointer: [['move', '.room-row:has(.paper-quick button.row-tool) .room-meta']], size: wide },
  // Read pressed with Cmd on a paper without aids: they are being
  // prepared, the glyph beating in gold on its row with the pointer gone.
  'nook-read-prepare': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", pointer: [['cmd-click', '.desk-table tbody tr:nth-child(2) .desk-tool.is-read'], ['move', '.desk-table tbody tr:nth-child(5) td:nth-child(2)']], shown: "document.querySelector('.desk-tool.is-preparing')", size: wide },
  'room-read-prepare': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row .row-tool.is-read') && document.querySelector('.room-suggestion')", pointer: [['move', '.room-row:has(.paper-quick button.row-tool) .room-meta'], ['cmd-click', '.room-row:has(.paper-quick button.row-tool) .row-tool.is-read'], ['move', '.way-aside']], shown: "document.querySelector('.row-tool.is-preparing')", size: wide },
  'nook-remove-hover': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", pointer: [['move', '.desk-table tbody tr:nth-child(2) .desk-tool.is-danger']], size: wide },
  'nook-pin-hover': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", pointer: [['move', '.desk-table tbody tr:nth-child(2) .desk-pin']], size: wide },
  'nook-fondness-hover': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", pointer: [['move', '.desk-table tbody tr:nth-child(2) .desk-fondness .fondness-mark']], size: wide },
  'room-quick-glyph-hover': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row .paper-quick') && document.querySelector('.room-suggestion')", pointer: [['move', '.room-row:has(.paper-quick button.row-tool) .room-meta'], ['move', '.room-row:has(.paper-quick button.row-tool) .paper-quick .row-tool.is-read']], size: wide },
  'room-quick-add-hover': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row .paper-quick') && document.querySelector('.room-suggestion')", pointer: [['move', '.room-row:has(.paper-quick button.row-tool) .room-meta'], ['move', '.room-row:has(.paper-quick button.row-tool) .paper-quick button.row-tool']], size: wide },
  'nook-row-pressed': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", pointer: [['click', '.desk-table tbody tr:nth-child(2) .desk-meta']], size: wide },
  'nook-row-date-hover': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", pointer: [['move', '.desk-table tbody tr:nth-child(2) .desk-col-date']], size: wide },
  'nook-grip': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-grip')", pointer: [['move', '.desk-table tbody tr:nth-child(2) .desk-grip']], size: wide },
  // Papers picked by their bars (the second with the key that adds), and
  // the three of them dropped on a shelf together.
  'nook-picked': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-grip')", then: `return (async () => { ${PICK([2, 3, 5])} return true; })();`, settled: "document.querySelectorAll('.desk-table tr.is-picked').length === 3", size: wide },
  'nook-placed-picked': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-grip')", then: `return (async () => { ${PICK([2, 3, 5])} await new Promise((done) => setTimeout(done, 200)); ${CARRY('.desk-table tbody tr:nth-child(3) .desk-grip', `.desk-row[href$="${DRAFTS}"]`)} })();`, settled: "document.querySelector('.desk-file-drop-notice.is-done')", size: wide },
  // A paper's jacket in the nook: at rest, its handle under the pointer,
  // and the paper taken by it and dropped on a shelf.
  'nook-jacket': { path: `/paper/${paper}?shell=web`, ready: "document.querySelector('.paper-jacket .paper-actions') && document.querySelector('.paper-way-head h2')", then: `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); return true;`, size: wide },
  'nook-jacket-grip': { path: `/paper/${paper}?shell=web`, ready: "document.querySelector('.paper-jacket .paper-actions') && document.querySelector('.paper-way-head h2')", then: `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); return true;`, pointer: [['move', '.jacket-grip']], size: wide },
  'nook-jacket-carry': { path: `/paper/${paper}?shell=web`, ready: "document.querySelector('.paper-jacket .paper-actions') && document.querySelector('.paper-way-head h2')", then: `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); ${CARRY('.jacket-grip', `.desk-row[href$="${DRAFTS}"]`, false)}`, settled: "document.querySelector('.desk-row.is-drop')", size: wide },
  'nook-jacket-placed': { path: `/paper/${paper}?shell=web`, ready: "document.querySelector('.paper-jacket .paper-actions') && document.querySelector('.paper-way-head h2')", then: `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); ${CARRY('.jacket-grip', `.desk-row[href$="${DRAFTS}"]`)}`, settled: "document.querySelector('.desk-file-drop-notice.is-done') && document.querySelector('.paper-shelf-picker')?.textContent.includes('Drafts')", size: wide },
  'nook-carry-shelf': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-grip')", then: CARRY('.desk-table tbody tr:nth-child(2) .desk-grip', `.desk-row[href$="${DRAFTS}"]`, false), settled: "document.querySelector('.desk-row.is-drop')", size: wide },
  'nook-carry-project': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-grip')", then: CARRY('.desk-table tbody tr:nth-child(2) .desk-grip', '.desk-project', false), settled: "document.querySelector('.desk-project.is-drop')", size: wide },
  'nook-placed-shelf': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-grip')", then: CARRY('.desk-table tbody tr:nth-child(2) .desk-grip', `.desk-row[href$="${DRAFTS}"]`), settled: "document.querySelector('.desk-file-drop-notice.is-done')", size: wide },
  'nook-placed-same-shelf': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-grip')", then: CARRY('.desk-table tbody tr:nth-child(2) .desk-grip', '.desk-row[href*="/shelf/"]'), settled: "document.querySelector('.desk-file-drop-notice.is-done')", size: wide },
  'nook-placed-project': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-grip')", then: CARRY('.desk-table tbody tr:nth-child(6) .desk-grip', '.desk-project'), settled: "document.querySelector('.desk-file-drop-notice.is-done')", size: wide },
  'nook-placed-project-again': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-grip')", then: CARRY('.desk-table tbody tr:nth-child(2) .desk-grip', '.desk-project'), settled: "document.querySelector('.desk-file-drop-notice.is-done')", size: wide },
  'mac-nook-carry-project': { path: '/?shell=desktop', ready: "document.querySelector('.desktop-row[draggable=true]')", then: CARRY('.desktop-row:nth-child(2)', '.desktop-sidebar-item[href*="/project/"]', false), settled: "document.querySelector('.desktop-sidebar-item.drop-target')", size: wide },
  'mac-nook-placed-project': { path: '/?shell=desktop', ready: "document.querySelector('.desktop-row[draggable=true]')", then: CARRY('.desktop-row:nth-child(6)', '.desktop-sidebar-item[href*="/project/"]'), settled: "document.querySelector('.desk-file-drop-notice.is-done')", size: wide },
  'mac-nook-placed-shelf': { path: '/?shell=desktop', ready: "document.querySelector('.desktop-row[draggable=true]')", then: CARRY('.desktop-row:nth-child(2)', `.desktop-sidebar-item[href$="${DRAFTS}"]`), settled: "document.querySelector('.desk-file-drop-notice.is-done')", size: wide },
  // A filter that no paper answers: the list keeps its frame and headings,
  // with no rows under them.
  'nook-no-match': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", then: NO_MATCH, settled: "!document.querySelector('.desk-table .desk-title')", size: wide },
  'phone-nook-no-match': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", then: NO_MATCH, settled: "!document.querySelector('.desk-table .desk-title')", size: phone },
  // My nook on a phone: the page from its top, and the whole of it down to
  // the shelves and boards under the papers.
  'phone-nook': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", size: phone },
  // A nook with more tags than a phone is wide: one line of them, the rest
  // a swipe away.
  'phone-nook-tags': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-tag')", then: "const tags = document.querySelector('.desk-tags'); ['adaptive optics', 'to read', 'thesis', 'favourite', 'vibration', 'hardware', 'review'].forEach((name) => { const tag = tags.lastElementChild.cloneNode(true); tag.lastChild.textContent = name; tags.append(tag); }); return true;", size: phone },
  // Its Projects opened by their heading (they start folded on a phone);
  // what the press remembered is cleared, so the next picture starts folded.
  'phone-nook-projects-open': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title') && document.querySelector('.desk-fold')", then: "document.querySelector('.desk-fold').click(); localStorage.removeItem('papol.nookProjectsOpen'); return true;", settled: "document.querySelector('#desk-projects-list')", size: phone },
  'phone-nook-whole': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", size: { ...phone, height: 2400 } },
  // Someone else's nook, as a visitor sees it.
  'their-nook': { path: '/u/a1b2c3d4-0000-4000-8000-000000000002?shell=web', ready: "document.body.innerText.includes('Ana Reyes')", size: wide },
  'phone-their-nook': { path: '/u/a1b2c3d4-0000-4000-8000-000000000002?shell=web', ready: "document.body.innerText.includes('Ana Reyes')", size: phone },
  'mac-their-nook': { path: '/u/a1b2c3d4-0000-4000-8000-000000000002?shell=desktop', ready: "document.body.innerText.includes('Ana Reyes')", size: wide },
  // A project started from the rail: its name, then the project open.
  'nook-new-project': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", then: "const go = () => { const f = document.querySelector('.desk-new input'); if (!f) { setTimeout(go, 100); return; } Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(f, 'Wavefront control'); f.dispatchEvent(new Event('input', { bubbles: true })); }; document.querySelector('[aria-labelledby=desk-projects] .desk-quiet').click(); go(); return true;", settled: "document.querySelector('.desk-new input')?.value === 'Wavefront control'", size: wide },
  'nook-new-project-open': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", then: "const go = () => { const f = document.querySelector('.desk-new input'); if (!f) { setTimeout(go, 100); return; } Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(f, 'Wavefront control'); f.dispatchEvent(new Event('input', { bubbles: true })); }; document.querySelector('[aria-labelledby=desk-projects] .desk-quiet').click(); go(); const send = () => { const f = document.querySelector('.desk-new input'); if (f?.value) f.form.requestSubmit(); else setTimeout(send, 100); }; send(); return true;", settled: "document.querySelector('.desk-project-view .project-tabs') && location.pathname.startsWith('/project/')", size: wide },
  'phone-nook-new-project': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", then: "const go = () => { const f = document.querySelector('.desk-new input'); if (!f) { setTimeout(go, 100); return; } Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(f, 'Wavefront control'); f.dispatchEvent(new Event('input', { bubbles: true })); }; document.querySelector('[aria-labelledby=desk-projects] .desk-quiet').click(); go(); return true;", settled: "document.querySelector('.desk-new input')?.value === 'Wavefront control'", size: phone },
  // The rail's New beside Boards: a board's name, typed in place.
  'nook-new-board': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", then: "document.querySelector('[aria-labelledby=desk-boards] .desk-quiet').click(); return true;", settled: "document.querySelector('[aria-labelledby=desk-boards] form input')", size: wide },
  'nook-new-board-typed': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", then: "const go = () => { const f = document.querySelector('[aria-labelledby=desk-boards] .desk-new input'); if (!f) { setTimeout(go, 100); return; } Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(f, 'Telescope tuning'); f.dispatchEvent(new Event('input', { bubbles: true })); }; document.querySelector('[aria-labelledby=desk-boards] .desk-quiet').click(); go(); return true;", settled: "document.querySelector('[aria-labelledby=desk-boards] .desk-new input')?.value === 'Telescope tuning'", size: wide },
  // Enter makes it: the board opens beside the rail, listed in it.
  'nook-new-board-open': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", then: "const go = () => { const f = document.querySelector('[aria-labelledby=desk-boards] .desk-new input'); if (!f) { setTimeout(go, 100); return; } Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(f, 'Telescope tuning'); f.dispatchEvent(new Event('input', { bubbles: true })); }; document.querySelector('[aria-labelledby=desk-boards] .desk-quiet').click(); go(); const send = () => { const f = document.querySelector('[aria-labelledby=desk-boards] .desk-new input'); if (f?.value) f.form.requestSubmit(); else setTimeout(send, 100); }; send(); return true;", settled: "location.pathname.startsWith('/board/') && [...document.querySelectorAll('.desk-row-name')].some((n) => n.textContent === 'Telescope tuning')", size: wide },
  'nook-new-board-shelf-open': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", then: "const go = () => { const f = document.querySelector('[aria-labelledby=desk-boards] .desk-new input'); if (!f) { setTimeout(go, 100); return; } Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(f, 'Telescope tuning'); f.dispatchEvent(new Event('input', { bubbles: true })); }; document.querySelector('[aria-labelledby=desk-boards] .desk-quiet').click(); go(); const send = () => { const f = document.querySelector('[aria-labelledby=desk-boards] .desk-new input'); if (f?.value) f.form.requestSubmit(); else setTimeout(send, 100); }; send(); return true;", settled: "location.pathname.startsWith('/board/') && [...document.querySelectorAll('.desk-row-name')].some((n) => n.textContent === 'Telescope tuning')", size: wide, pointer: [['click', '#inline-board-shelf']] },
  'phone-nook-new-board': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", then: "document.querySelector('[aria-labelledby=desk-boards] .desk-quiet').click(); return true;", settled: "document.querySelector('[aria-labelledby=desk-boards] form input')", size: phone },
  'nook-add': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", then: "document.querySelector('.upload-section.is-trigger > button').click(); return true;", settled: "document.querySelector('.upload-menu')", size: wide },
  'nook-scrolled': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", then: "const body = document.querySelector('.desk-table tbody'); const rows = [...body.children]; for (let i = 0; i < 4; i += 1) rows.forEach((row) => body.append(row.cloneNode(true))); window.scrollTo(0, 700); return true;", size: { width: 1440, height: 560 } },
  // A paper's Effort in the nook, pressed: the time spent on it.
  // The clock's pop while its time is still being read: nothing yet.
  'nook-effort-waiting': { path: '/?shell=web', ready: "document.querySelector('.desk-col-effort .nook-effort')", holdThen: ['/activity/paper/*'], then: "document.querySelector('.desk-col-effort .nook-effort').click(); return true;", settled: "document.querySelector('.effort-pop')", size: wide },
  'nook-effort': { path: '/?shell=web', ready: "document.querySelector('.desk-col-effort .nook-effort')", then: "document.querySelector('.desk-col-effort .nook-effort').click(); return true;", settled: "document.querySelector('.effort-pop-total')", size: wide },
  // The desk's rows shaded by how long ago each paper was last read.
  'nook-read-age': { path: '/?shell=web', ready: "document.querySelectorAll('.nook .desk-title').length > 6", size: wide },
  'phone-nook-read-age': { path: '/?shell=web', ready: "document.querySelectorAll('.nook .desk-title').length > 6", then: "document.querySelector('.desk-table').scrollIntoView({ block: 'start' }); return true;", size: phone },
  'nook-tag': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-tag')", then: "[...document.querySelectorAll('.desk-tag')].find((b) => b.textContent === '#control').click(); return true;", settled: "document.querySelector('.desk-tag.is-on')", size: wide },
  'mac-nook': { path: '/?shell=desktop', ready: "document.querySelector('.desktop-row-title')", size: wide },
  // The card under the way into the Lounge, before the member has been
  // told what is there: on the web's bar, under the Mac's switch, on a phone.
  'lounge-tip': { path: '/?shell=web&tip=lounge', ready: "document.querySelector('.nook .desk-title') && document.querySelector('.lounge-tip')", size: wide },
  'mac-lounge-tip': { path: '/?shell=desktop&tip=lounge', ready: "document.querySelector('.desktop-row-title') && document.querySelector('.lounge-tip')", size: wide },
  // The card under My nook, in the Lounge, until the member has been told.
  'nook-tip': { path: '/lounge?shell=web&tip=nook', ready: "document.querySelector('.room-row') && document.querySelector('#nook-tip-title')", size: wide },
  'phone-nook-tip': { path: '/lounge?shell=web&tip=nook', ready: "document.querySelector('.room-row') && document.querySelector('#nook-tip-title')", size: phone },
  // On a jacket, the card under Papol's mark saying it is the way back:
  // to the nook for a paper opened there, to the Lounge for one opened there.
  'jacket-tip': { path: '/shelf/ab000000-0000-4000-8000-000000000001?shell=web&tip=jacket', ready: "document.querySelector('.nook .desk-title')", then: "document.querySelector('.desk-title').click(); return true;", settled: "document.querySelector('.desk-paper-view .paper-jacket') && document.querySelector('.detail-title-row h2, .paper-way-head h2') && document.querySelector('#jacket-tip-title')", size: wide },
  'room-jacket-tip': { path: '/lounge?shell=web&tip=jacket', ready: "document.querySelector('.room-row')", then: "const go = () => { const t = document.querySelector('.is-paper a.room-title'); if (t) t.click(); else setTimeout(go, 100); }; go(); return true;", settled: "location.pathname.startsWith('/paper/') && document.querySelector('.paper-jacket') && document.querySelector('#jacket-tip-title')", size: wide },
  'phone-jacket-tip': { path: '/shelf/ab000000-0000-4000-8000-000000000001?shell=web&tip=jacket', ready: "document.querySelector('.nook .desk-title')", then: "document.querySelector('.desk-title').click(); return true;", settled: "document.querySelector('.paper-jacket') && document.querySelector('.detail-title-row h2, .paper-way-head h2') && document.querySelector('#jacket-tip-title')", size: phone },
  'phone-room-jacket-tip': { path: '/lounge?shell=web&tip=jacket', ready: "document.querySelector('.room-row')", then: "const go = () => { const t = document.querySelector('.is-paper a.room-title'); if (t) t.click(); else setTimeout(go, 100); }; go(); return true;", settled: "location.pathname.startsWith('/paper/') && document.querySelector('.paper-jacket') && document.querySelector('#jacket-tip-title')", size: phone },
  // A paper's jacket on a phone, opened from the Lounge with every card
  // already seen: its shelf row and its actions; its Share menu open under
  // them; and its foot, where Feedback is on a phone.
  'phone-jacket': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: `${OPEN_PAPER}`, settled: PAPER_OPEN, size: phone },
  'phone-jacket-share': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: `${OPEN_PAPER}`, settled: PAPER_OPEN, pointer: [['click', '.paper-actions .share-control > button']], size: phone },
  'phone-jacket-foot': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: `${OPEN_PAPER}`, settled: `${PAPER_OPEN} && (window.scrollTo(0, document.documentElement.scrollHeight), true)`, size: phone },
  'phone-lounge-tip': { path: '/?shell=web&tip=lounge', ready: "document.querySelector('.nook .desk-title') && document.querySelector('.lounge-tip')", size: phone },
  // Two papers pinned: they lead the list, each with its pin; the pointer
  // rests on a paper that is not, whose pin shows while it does.
  'nook-pinned': { path: '/?shell=web', pins: PINNED, ready: "document.querySelector('.nook .desk-pin.is-on')", pointer: [['move', '.desk-table tbody tr:nth-child(4) .desk-meta']], size: wide },
  'phone-nook-pinned': { path: '/?shell=web', pins: PINNED, ready: "document.querySelector('.nook .desk-pin.is-on')", then: "document.querySelector('.desk-table').scrollIntoView({ block: 'start' }); return true;", size: phone },
  // The glyphs beside the pin of the row under the pointer: read, edit
  // details, remove. The pointer on the bin; the pencil pressed, which
  // opens the jacket on its details; and the paper gone once the bin is
  // pressed and the browser's own dialog answered Remove.
  'nook-row-tools': { path: '/?shell=web', pins: PINNED, ready: "document.querySelector('.nook .desk-pin.is-on')", pointer: [['move', '.desk-table tbody tr:nth-child(4) .desk-tool.is-danger']], size: wide },
  'nook-row-edit': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-tool')", then: `document.querySelector('.desk-table tbody tr:nth-child(2) .desk-tool[title="Edit details"]').click(); return true;`, settled: "document.querySelector('.desk-paper-view .paper-jacket input')", size: wide },
  'nook-row-removed': { path: '/?shell=web', ready: "document.querySelectorAll('.nook .desk-title').length === 7", then: "window.confirm = () => true; document.querySelector('.desk-table tbody tr:nth-child(2) .desk-tool.is-danger').click(); return true;", settled: "document.querySelectorAll('.nook .desk-title').length === 6", size: wide },
  // How fond the member is of their papers: a glyph on the rows that say,
  // and the pointer on a row that does not yet, whose faint heart shows.
  'nook-fondness': { path: '/?shell=web', pins: PINNED, fond: FOND, ready: "document.querySelector('.nook .fondness.is-said')", pointer: [['move', '.desk-table tbody tr:nth-child(4) .desk-meta']], size: wide },
  // That row's glyph pressed: the five to choose from, the pointer on the fourth.
  'nook-fondness-hover': { path: '/?shell=web', pins: PINNED, fond: FOND, ready: "document.querySelector('.nook .fondness.is-said')", pointer: [['click', '.desk-table tbody tr:nth-child(4) .fondness-mark'], ['move', '.desk-table tbody tr:nth-child(4) .fondness-step:nth-child(4)']], size: wide },
  // And pressed.
  // Fondness as others are shown it: one heart for the friends in the
  // Lounge's row, and who said what under the pointer; a friend's own on
  // each row of their nook; one heart for the nooks on a jacket; one for
  // a project's members on its rows. And the member's own
  // said before fondness was shown: under a padlock, the five saying so.
  'room-fondness': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row .fondness-group')", size: { width: 1440, height: 1080 } },
  'room-fondness-who': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row .fondness-group')", pointer: [['move', '.room-row .fondness-group-mark']], size: { width: 1440, height: 1080 } },
  'phone-room-fondness': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row .fondness-group')", then: "document.querySelector('.room-row .fondness-group').scrollIntoView({ block: 'center' }); return true;", size: phone },
  'jacket-fondness': { path: `/paper/${P_SURVEY.slice(0, 32)}?shell=web`, fond: [[P_SURVEY, 5]], ready: "document.querySelector('.nooks-row .fondness-group')", then: "[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); return true;", pointer: [['move', '.nooks-row .fondness-group-mark']], size: { width: 1440, height: 640 } },
  'desk-paper-fondness': { ...desk('papers', '.project-paper-open .talk-post', `document.querySelector('[data-paper^="${paper}"]').click(); return true;`), size: { width: 1440, height: 760 } },
  'desk-paper-fondness-who': { ...desk('papers', '.project-paper-open .talk-post', `document.querySelector('[data-paper^="${paper}"]').click(); return true;`), pointer: [['move', '.project-paper.is-selected .fondness-group-mark']], size: { width: 1440, height: 760 } },
  'phone-desk-fondness': { ...desk('papers', '.project-paper', null, '?shell=web'), size: phone },
  'nook-fondness-said': { path: '/?shell=web', pins: PINNED, fond: FOND, ready: "document.querySelector('.nook .fondness.is-said')", pointer: [['click', '.desk-table tbody tr:nth-child(4) .fondness-mark'], ['click', '.desk-table tbody tr:nth-child(4) .fondness-step:nth-child(4)'], ['move', '.desk-table tbody tr:nth-child(4) .desk-meta']], size: wide },
  // The pointer on a row's glyph, not pressed: the five open under it, and
  // no hint. On a row that says nothing yet, and on one that does.
  'nook-fondness-pointer': { path: '/?shell=web', pins: PINNED, fond: FOND, ready: "document.querySelector('.nook .fondness.is-said')", pointer: [['move', '.desk-table tbody tr:nth-child(4) .fondness-mark']], size: wide },
  'nook-fondness-pointer-said': { path: '/?shell=web', pins: PINNED, fond: FOND, ready: "document.querySelector('.nook .fondness.is-said')", pointer: [['move', '.desk-table tbody tr:nth-child(1) .fondness-mark']], size: wide },
  'phone-nook-fondness': { path: '/?shell=web', pins: PINNED, fond: FOND, ready: "document.querySelector('.nook .desk-pin.is-on')", then: "document.querySelector('.desk-table').scrollIntoView({ block: 'start' }); return true;", size: phone },
  // A paper's own pane on the web and in the Mac shell, its fondness said.
  'nook-paper-fondness': { path: '/shelf/ab000000-0000-4000-8000-000000000001?shell=web', pins: PINNED, fond: FOND, ready: "document.querySelector('.nook .desk-title')", then: "document.querySelector('.desk-title').click(); return true;", settled: "document.querySelector('.jacket-fondness.is-said')", size: wide },
  'phone-nook-paper-fondness': { path: '/shelf/ab000000-0000-4000-8000-000000000001?shell=web', pins: PINNED, fond: FOND, ready: "document.querySelector('.nook .desk-title')", then: "document.querySelector('.desk-title').click(); return true;", settled: "document.querySelector('.jacket-fondness.is-said')", size: phone },
  // The jacket's glyph pressed: the five, the one said marked.
  'nook-paper-fondness-open': { path: '/shelf/ab000000-0000-4000-8000-000000000001?shell=web', pins: PINNED, fond: FOND, ready: "document.querySelector('.nook .desk-title')", then: "document.querySelector('.desk-title').click(); const go = () => { const b = document.querySelector('.jacket-fondness .fondness-mark'); if (b) b.click(); else setTimeout(go, 100); }; go(); return true;", settled: "document.querySelector('.jacket-fondness .fondness-pop')", size: wide },
  // The pointer on the jacket's glyph, not pressed: the same five.
  'nook-paper-fondness-pointer': { path: '/shelf/ab000000-0000-4000-8000-000000000001?shell=web', pins: PINNED, fond: FOND, ready: "document.querySelector('.nook .desk-title')", then: `document.querySelector('.desk-title').click(); return true;`, settled: "document.querySelector('.jacket-fondness.is-said')", pointer: [['move', '.jacket-fondness .fondness-mark']], size: wide },
  'mac-nook-fondness': { path: '/?shell=desktop', pins: PINNED, fond: FOND, ready: "document.querySelector('.desktop-row-pin')", then: "document.querySelector('.desktop-row').click(); return true;", settled: "document.querySelector('.jacket-fondness.is-said')", size: wide },
  // The same in the Mac shell, its glyph pressed: the five.
  'mac-nook-fondness-open': { path: '/?shell=desktop', pins: PINNED, fond: FOND, ready: "document.querySelector('.desktop-row-pin')", then: "document.querySelector('.desktop-row').click(); const go = () => { const b = document.querySelector('.jacket-fondness .fondness-mark'); if (b) b.click(); else setTimeout(go, 100); }; go(); return true;", settled: "document.querySelector('.jacket-fondness .fondness-pop')", size: wide },
  // In the Mac shell a pinned paper is chosen: its pin is in its own pane.
  'mac-nook-pinned': { path: '/?shell=desktop', pins: PINNED, ready: "document.querySelector('.desktop-row-pin')", then: "document.querySelector('.desktop-row').click(); return true;", settled: "document.querySelector('.jacket-pin.is-on')", size: wide },
  // A paper's own pane on the web, pinned from there.
  'nook-paper-pinned': { path: '/shelf/ab000000-0000-4000-8000-000000000001?shell=web', ready: "document.querySelector('.nook .desk-title')", then: "document.querySelector('.desk-title').click(); const go = () => { const b = document.querySelector('.jacket-pin'); if (b) b.click(); else setTimeout(go, 100); }; go(); return true;", settled: "document.querySelector('.jacket-pin.is-on')", size: wide },
  'mac-nook-boards': { path: '/?shell=desktop', ready: "document.querySelector('.desktop-row-title')", then: "[...document.querySelectorAll('.desktop-sidebar-item')].find((x) => x.textContent.trim().startsWith('Boards')).click(); return true;", settled: "document.querySelector('.desktop-row-sub')", size: wide },
  'mac-nook-shelf': { path: '/?shell=desktop', ready: "document.querySelector('.desktop-row-title')", then: "[...document.querySelectorAll('.desktop-sidebar-item')].find((x) => x.textContent.trim().startsWith('Reading')).click(); return true;", settled: "document.querySelector('.desktop-list-pane[aria-label=\"Reading\"]')", size: wide },
  'nook-board': { path: '/board/ad000000-0000-4000-8000-000000000001?shell=web', ready: "document.querySelector('.desk-board .board-jacket') && document.querySelector('.board-jacket-heading')", size: wide },
  // A paper removed from the nook with the bin on its jacket: the page stays
  // on the jacket, which now offers to add the paper.
  'nook-paper-removed': { path: '/shelf/ab000000-0000-4000-8000-000000000001?shell=web', ready: "document.querySelector('.nook .desk-title')", then: "window.confirm = () => true; document.querySelector('.desk-title').click(); const go = () => { const b = document.querySelector('[aria-label=\"Remove from my nook\"]'); if (b) b.click(); else setTimeout(go, 100); }; go(); return true;", settled: REMOVED, size: wide },
  'phone-paper-removed': { path: `/paper/${paper}?shell=web`, ready: "document.querySelector('[aria-label=\"Remove from my nook\"]')", then: "window.confirm = () => true; document.querySelector('[aria-label=\"Remove from my nook\"]').click(); return true;", settled: REMOVED, size: phone },
  'nook-project': { path: `/project/${PROJECT}?shell=web`, ready: "document.querySelector('.desk-project-view .project-tabs')", then: "document.getElementById('project-tab-papers').click(); return true;", settled: "document.querySelector('.desk-project-view .project-paper')", size: wide },
  'nook-paper': { path: '/shelf/ab000000-0000-4000-8000-000000000001?shell=web', ready: "document.querySelector('.nook .desk-title')", then: "document.querySelector('.desk-title').click(); return true;", settled: "document.querySelector('.desk-paper-view .paper-jacket') && document.querySelector('.detail-title-row h2, .paper-way-head h2')", size: wide },
  'nook-board-paper': { path: '/board/ad000000-0000-4000-8000-000000000002?shell=web', ready: "document.querySelector('.board-jacket-papers a')", then: "document.querySelector('.board-jacket-papers a').click(); return true;", settled: "document.querySelector('.desk-paper-view .paper-jacket') && document.querySelector('.detail-title-row h2, .paper-way-head h2')", size: wide },
  // Every project, one the member is not in and can ask to join.
  // Joining a project: the list on a phone; the page of a project I am
  // not in, before and after asking; where an invitation link lands; and
  // the keeper's side, an ask waiting in the Inbox and in Manage.
  'phone-projects': { path: '/projects?shell=web', ready: "document.querySelector('.projects-row.closed')", size: phone },
  'phone-projects-asked': { path: '/projects?shell=web', ready: "document.querySelector('.projects-ask')", then: "document.querySelector('.projects-ask').click(); return true;", settled: "!document.querySelector('.projects-ask')", size: phone },
  'project-closed': { path: `/project/${CLOSED}?shell=web`, ready: "document.querySelector('.project-door-ask')", size: wide },
  'phone-project-closed': { path: `/project/${CLOSED}?shell=web`, ready: "document.querySelector('.project-door-ask')", size: phone },
  'project-closed-asked': { path: `/project/${CLOSED}?shell=web`, ready: "document.querySelector('.project-door-ask')", then: "document.querySelector('.project-door-ask').click(); return true;", settled: "document.querySelector('.project-door-asked')", size: wide },
  'phone-project-closed-asked': { path: `/project/${CLOSED}?shell=web`, ready: "document.querySelector('.project-door-ask')", then: "document.querySelector('.project-door-ask').click(); return true;", settled: "document.querySelector('.project-door-asked')", size: phone },
  'invitation': { path: `/projects/join/${INVITE}?shell=web`, ready: "document.querySelector('.project-invitation-card h2')", size: wide },
  'phone-invitation': { path: `/projects/join/${INVITE}?shell=web`, ready: "document.querySelector('.project-invitation-card h2')", size: phone },
  // The link's Join pressed, with the card's preferences as they were:
  // Manage shows the same three as they were chosen.
  'invitation-joined': { path: `/projects/join/${INVITE}?shell=web`, ready: "document.querySelector('.project-invitation-card .primary')", then: "document.querySelector('.project-invitation-card .primary').click(); const manage = () => { const t = document.getElementById('project-tab-manage'); if (!t) return setTimeout(manage, 100); t.click(); const down = () => { const y = document.getElementById('project-manage-yours'); if (!y) return setTimeout(down, 100); y.scrollIntoView({ block: 'center' }); y.dataset.shown = '1'; }; down(); }; manage(); return true;", settled: "document.querySelector('#project-manage-yours[data-shown]') && !document.querySelector('.project-joined')", size: wide },
  // Joined without seeing a card (an Accept in the inbox, or let in by a
  // keeper): the project asks as it opens.
  'joined-asked': { ...desk('papers', '.project-joined'), asksJoined: true, size: wide },
  // The same link followed by a visitor who is not signed in: what the
  // project is, and the way to an account. And Sign up pressed.
  'invitation-visitor': { path: `/projects/join/${INVITE}?shell=web&visitor=1`, ready: "document.querySelector('.project-invitation-card h2')", size: wide },
  'phone-invitation-visitor': { path: `/projects/join/${INVITE}?shell=web&visitor=1`, ready: "document.querySelector('.project-invitation-card h2')", size: phone },
  'invitation-visitor-signup': { path: `/projects/join/${INVITE}?shell=web&visitor=1`, ready: "document.querySelector('.project-invitation-card a.primary')", then: "document.querySelector('.project-invitation-card a.primary').click(); return true;", settled: "document.querySelector('.auth-card #auth-email')", size: wide },
  'invitation-closed': { path: '/projects/join/Zz9zz9zz9z?shell=web', ready: "document.querySelector('.project-invitation-card h2')", size: wide },
  'inbox-ask': { path: '/inbox?shell=web', ready: "document.querySelector('.you-page .notification-item')", size: wide },
  // A project being started, where it is named: on the Projects page and
  // in the nook's rail, with Private beside or under its name.
  'projects-new': { path: '/projects?shell=web', ready: "document.querySelector('.projects-head button')", then: "document.querySelector('.projects-head button').click(); return true;", settled: "document.querySelector('.projects-create input')", size: wide },
  'phone-projects-new': { path: '/projects?shell=web', ready: "document.querySelector('.projects-head button')", then: "document.querySelector('.projects-head button').click(); return true;", settled: "document.querySelector('.projects-create input')", size: phone },
  'nook-project-new': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", then: "document.querySelector('#desk-projects').closest('.desk-rail-head').querySelector('.desk-quiet').click(); return true;", settled: "document.querySelector('.desk-new input')", size: wide },
  // And in a paper's Add to project menu, for a member in no project yet.
  'jacket-project-new': { path: `/paper/${paper}?shell=web`, noProjects: true, ready: "document.querySelector('.paper-jacket .paper-actions [aria-label=\"Add to project\"]')", then: "document.querySelector('.paper-actions [aria-label=\"Add to project\"]').click(); return true;", settled: "document.querySelector('.project-picker input')", size: wide },
  'bazaar-projects': { path: '/projects?shell=web', ready: "document.querySelector('.projects-row.closed')", size: wide },
  // The Lounge, where the Bazaar was: my friends' news a paper to a
  // row; a dig opened from a face; on
  // a phone and in the Mac app.
  lounge: { path: '/bazaar?shell=web', ready: "document.querySelector('.room-row')", size: wide },
  'room': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", size: { width: 1440, height: 1500 } },
  // People to ask, above the news: one asked, and one sent away, each with the next in their place.
  'room-suggested-asked': { path: '/lounge?shell=web', ready: "document.querySelector('.room-suggestion .friend-add')", then: "document.querySelector('.room-suggestion .friend-add').click(); return true;", settled: "!document.querySelector('.room-suggestion .friend-requested') && document.querySelectorAll('.room-suggestion').length === 3 && !document.querySelector('.room-suggestions').textContent.includes('Leo Marsh')", size: wide },
  // Someone asked: they wait under Requests sent, in the rail and in the Mac's sidebar.
  'room-sent': { path: '/lounge?shell=web', ready: "document.querySelector('.room-suggestion .friend-add')", then: "document.querySelector('.room-suggestion .friend-add').click(); return true;", settled: "document.querySelectorAll('.room-suggestion').length === 3 && !document.querySelector('.room-suggestions').textContent.includes('Leo Marsh')", size: wide },
  'mac-room-sent': { path: '/lounge?shell=desktop', ready: "document.querySelector('.room-suggestion .friend-add')", then: "document.querySelector('.room-suggestion .friend-add').click(); return true;", settled: "document.querySelectorAll('.room-suggestion').length === 3 && !document.querySelector('.room-suggestions').textContent.includes('Leo Marsh')", size: wide },
  // Someone who asked, first in the row of people; and the same accepted.
  'room-request-accepted': { path: '/lounge?shell=web', ready: "document.querySelector('.room-request .friend-accept')", then: "document.querySelector('.room-request .friend-accept').click(); return true;", settled: "!document.querySelector('.room-request') && document.querySelectorAll('.room-friend-item').length === 4", size: wide },
  'room-suggested-hidden': { path: '/lounge?shell=web', ready: "document.querySelector('.room-suggestion-hide')", then: "document.querySelector('.room-suggestion-hide').click(); return true;", settled: "document.querySelectorAll('.room-suggestion').length === 3 && !document.querySelector('.room-suggestions').textContent.includes('Leo Marsh')", size: wide },
  'room-filter-me': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: "const go = () => { const b = document.querySelector('.room-me'); if (!b) return setTimeout(go, 100); b.click(); }; go(); return true;", settled: "document.querySelector('.room-me.is-on')", size: wide },
  'room-filter-friend': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: "const go = () => { const b = document.querySelector('.room-friend:not(.room-me)'); if (!b) return setTimeout(go, 100); b.click(); }; go(); return true;", settled: "document.querySelector('.room-friend.is-on')", size: wide },
  'room-add-friend': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: "const go = () => { const add = document.querySelector('.room-add'); if (!add) return setTimeout(go, 100); add.click(); const type = () => { const box = document.querySelector('.room-finder-box'); if (!box) return setTimeout(type, 100); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(box, 'ma'); box.dispatchEvent(new Event('input', { bubbles: true })); }; type(); }; go(); return true;", settled: "document.querySelector('.room-found .friend-button button')", size: wide },
  'phone-room-add-friend': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: "const go = () => { const add = document.querySelector('.room-add'); if (!add) return setTimeout(go, 100); add.click(); const type = () => { const box = document.querySelector('.room-finder-box'); if (!box) return setTimeout(type, 100); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(box, 'ma'); box.dispatchEvent(new Event('input', { bubbles: true })); }; type(); }; go(); return true;", settled: "document.querySelector('.room-found .friend-button button')", size: phone },
  'room-hover': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: "const go = () => { const f = document.querySelectorAll('.room-who-face')[2]; if (f) f.focus(); else setTimeout(go, 100); }; go(); return true;", settled: "document.activeElement?.classList.contains('room-who-face')", size: wide },
  // A dig's line in that card, pressed: the paper's jacket, at that dig.
  'room-dig-followed': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: "const go = () => { const d = document.querySelectorAll('a.room-dig-open')[1]; if (d) d.click(); else setTimeout(go, 100); }; go(); return true;", settled: "location.hash.startsWith('#dig-') && document.querySelector('.paper-friend-digs .talk-post')", size: wide },
  'room-dig': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: "const go = () => { const f = document.querySelectorAll('.room-who:has(.room-dig-open) .room-who-face')[1]; if (f) f.focus(); else setTimeout(go, 100); }; go(); return true;", settled: "document.querySelector('.room-who:focus-within .room-dig-open')", size: wide },
  // A thread sent to the Lounge from a paper, opened on its jacket: the
  // passage, what was said, and the box to reply in; a reply sent; and
  // the member's own thread, nobody having replied yet.
  // A thread started in the Lounge itself: the box as it opens, words written with the bar and a picture and a file attached, the same sent, and such a thread's jacket.
  'room-start-typed': { path: '/lounge?shell=web', ready: "document.querySelector('.thread-composer')", then: COMPOSE, settled: "document.querySelector('.thread-composer-attached li.is-stored') && document.querySelector('.thread-composer-pictures li.is-stored') && document.querySelector('.thread-composer .mdf-b')", size: wide },
  'room-started': { path: '/lounge?shell=web', ready: "document.querySelector('.thread-composer')", then: COMPOSE.replace('return true;', "const go = () => { const b = document.querySelector('.thread-composer .talk-send'); if (!b || b.disabled) return setTimeout(go, 100); b.click(); }; setTimeout(go, 600); return true;"), settled: "document.querySelectorAll('.room-row.is-thread').length === 5", size: wide },
  'thread-words': { path: '/thread/e2b2c3d4-0000-4000-8000-000000000078?shell=web', ready: "document.querySelector('.thread-jacket .talk-post')", size: wide },
  'phone-thread-words': { path: '/thread/e2b2c3d4-0000-4000-8000-000000000078?shell=web', ready: "document.querySelector('.thread-jacket .talk-post')", size: phone },
  'phone-room-start': { path: '/lounge?shell=web', ready: "document.querySelector('.thread-composer')", then: COMPOSE, settled: "document.querySelector('.thread-composer-attached li.is-stored') && document.querySelector('.thread-composer-pictures li.is-stored')", size: phone },
  'mac-mode-lounge-start': { path: '/lounge?shell=desktop', ready: "document.querySelector('.thread-composer')", then: `${PROD_CHROME} ${COMPOSE}`, settled: "document.querySelector('.thread-composer-attached li.is-stored') && document.querySelector('.thread-composer-pictures li.is-stored')", size: wide },
  'thread-clip': { path: '/thread/e2b2c3d4-0000-4000-8000-000000000075?shell=web', ready: "document.querySelector('.thread-jacket-from img')", size: wide },
  'phone-thread-clip': { path: '/thread/e2b2c3d4-0000-4000-8000-000000000075?shell=web', ready: "document.querySelector('.thread-jacket-from img')", size: phone },
  'thread-mine': { path: '/thread/e2b2c3d4-0000-4000-8000-000000000080?shell=web', ready: "document.querySelector('.thread-jacket-from')", size: wide },
  // What was said, reworded by whoever said it: a reply of the member's
  // own opened to be reworded, and saved; words added to their own thread
  // that had none, and the thread with them.
  'room-thread-editing': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: `${OPEN_THREAD.replace('return true;', '')} ${EDIT_REPLY} return true;`, settled: "document.querySelector('.thread-jacket .talk-post-edit .md-field')", size: wide },
  // A reply reworded with a picture and a file added to it, in the box and once saved.
  'room-thread-editing-attached': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: `${OPEN_THREAD.replace('return true;', '')} ${EDIT_REPLY} ${EDIT_DROP} return true;`, settled: "window.editShown", size: wide },
  'room-thread-edited-attached': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: `${OPEN_THREAD.replace('return true;', '')} ${EDIT_REPLY} ${EDIT_DROP} ${EDIT_SAVE} return true;`, settled: "window.editSaved", size: wide },
  'phone-room-thread-editing-attached': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: `${OPEN_THREAD.replace('return true;', '')} ${EDIT_REPLY} ${EDIT_DROP} return true;`, settled: "window.editShown", size: phone },
  'phone-room-thread-editing': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: `${OPEN_THREAD.replace('return true;', '')} ${EDIT_REPLY} return true;`, settled: "document.querySelector('.thread-jacket .talk-post-edit .md-field')", size: phone },
  'room-thread-edited': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: `${OPEN_THREAD.replace('return true;', '')} ${EDIT_REPLY} ${REWORD(' I will have the fit by Friday.')} return true;`, settled: "!document.querySelector('.thread-jacket .talk-post-edit') && document.querySelector('.thread-jacket').textContent.includes('by Friday')", size: wide },
  'thread-mine-adding': { path: '/thread/e2b2c3d4-0000-4000-8000-000000000080?shell=web', ready: "document.querySelector('.thread-jacket-from')", then: `document.querySelector('.thread-jacket [aria-label="Add words of your own"]').click(); ${REWORD('Is twelve enough for our instrument too? Its matrix is far from diagonal.', false)} return true;`, settled: "document.querySelector('.thread-jacket .talk-post-edit .md-field:not([data-empty])')", size: wide },
  'thread-mine-added': { path: '/thread/e2b2c3d4-0000-4000-8000-000000000080?shell=web', ready: "document.querySelector('.thread-jacket-from')", then: `document.querySelector('.thread-jacket [aria-label="Add words of your own"]').click(); ${REWORD('Is twelve enough for our instrument too? Its matrix is far from diagonal.')} return true;`, settled: "document.querySelector('.thread-jacket .talk-post-body')", size: wide },
  // The emoji offered on a friend's reply in the open thread; and one of
  // them set, beside the chips already there.
  // The pointer over a friend's reply: the face that offers the emoji shows on that reply alone.
  'room-thread-hover': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: OPEN_THREAD, settled: "document.querySelector('.thread-jacket .talk-post')", pointer: [['move', '.thread-jacket-replies .talk-post:nth-child(1) .talk-post-body']], size: wide },
  'room-thread-reacting': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: OPEN_THREAD, settled: "document.querySelector('.thread-jacket .talk-post')", pointer: [['click', '.thread-jacket-replies .talk-post:nth-child(3) .reaction-add-button']], size: wide },
  'room-thread-reacted': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: OPEN_THREAD, settled: "document.querySelector('.thread-jacket .talk-post')", pointer: [['click', '.thread-jacket-replies .talk-post:nth-child(3) .reaction-add-button'], ['click', '.thread-jacket .reaction-grid button:nth-child(4)'], ['move', { x: 700, y: 760 }]], size: wide },
  // More pressed: every emoji, in groups, in a panel that scrolls; and narrowed by a name.
  'room-thread-every': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: OPEN_THREAD, settled: "document.querySelector('.thread-jacket .talk-post')", pointer: [['click', '.thread-jacket-replies .talk-post:nth-child(1) .reaction-add-button'], ['click', '.thread-jacket .reaction-more'], ['move', { x: 700, y: 300 }]], size: wide },
  // The emoji offered on a phone.
  // The pointer resting on a chip, and on an emoji among them all: each is
  // named by Papol's own hint, over it.
  'room-thread-chip-hint': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: OPEN_THREAD, settled: "document.querySelector('.thread-jacket .talk-post .reaction')", pointer: [['move', '.thread-jacket-replies .reaction']], size: wide },
  'mac-room-thread-chip-hint': { path: '/lounge?shell=desktop', ready: "document.querySelector('.room-row')", then: OPEN_THREAD, settled: "document.querySelector('.thread-jacket .talk-post .reaction')", pointer: [['move', '.thread-jacket-replies .reaction']], size: wide },
  'room-thread-every-hint': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: OPEN_THREAD, settled: "document.querySelector('.thread-jacket .talk-post')", pointer: [['click', '.thread-jacket-replies .talk-post:nth-child(1) .reaction-add-button'], ['click', '.thread-jacket .reaction-more'], ['move', '.thread-jacket .reaction-group:nth-child(2) .reaction-grid button:nth-child(12)']], size: wide },
  'room-thread-react-hint': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: OPEN_THREAD, settled: "document.querySelector('.thread-jacket .talk-post')", pointer: [['move', '.thread-jacket-replies .talk-post:nth-child(1) .reaction-add-button']], size: wide },
  'phone-room-thread-reacting': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: OPEN_THREAD, settled: "document.querySelector('.thread-jacket .talk-post')", pointer: [['click', '.thread-jacket-replies .talk-post:nth-child(1) .reaction-add-button']], size: phone },
  // The paper a thread came from, pointed at: it is the way to that place.
  'room-thread-cited': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: OPEN_THREAD, settled: "document.querySelector('.thread-jacket a.thread-jacket-paper')", pointer: [['move', '.thread-jacket a.thread-jacket-paper .thread-jacket-paper-title']], size: wide },
  'room-thread': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: OPEN_THREAD, settled: "document.querySelector('.thread-jacket .talk-post')", size: wide },
  'room-thread-replied': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: `${OPEN_THREAD.replace('return true;', '')} const type = () => { const f = document.querySelector('.thread-jacket-reply textarea, .thread-jacket-reply .md-field'); if (!f) return setTimeout(type, 100); f.focus(); document.execCommand('insertText', false, 'Done. The window that fits best is 40 frames, not the 100 they fix.'); setTimeout(() => document.querySelector('.thread-jacket-reply .talk-send').click(), 200); }; type(); return true;`, settled: "document.querySelectorAll('.thread-jacket .talk-post').length === 5", size: wide },
  'phone-room-thread': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: OPEN_THREAD, settled: "document.querySelector('.thread-jacket .talk-post')", size: phone },
  'mac-mode-lounge-thread': { path: '/lounge?shell=desktop', ready: "document.querySelector('.room-row')", then: `${PROD_CHROME} ${OPEN_THREAD}`, settled: "document.querySelector('.thread-jacket .talk-post')", size: wide },
  'phone-room': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: "return true;", settled: "document.querySelector('.room-dig-open')", size: phone },
  // Its Friends opened by their heading (they start folded on a phone);
  // what the press remembered is cleared, so the next picture starts folded.
  // The foot of the Lounge on a phone, where its Friends are, folded.
  'phone-room-foot': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row') && document.querySelector('.room .desk-fold')", then: "document.querySelector('.room .desk-fold').scrollIntoView({ block: 'center' }); return true;", size: phone },
  // A friend picked there: the page is back at its top, on that friend's news.
  'phone-room-friend-picked': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row') && document.querySelector('.room .desk-fold')", then: "const fold = document.querySelector('.room .desk-fold'); fold.scrollIntoView(); fold.click(); localStorage.removeItem('papol.loungeFriendsOpen'); const pick = () => { const b = [...document.querySelectorAll('.room-friend')].find((x) => x.textContent.includes('Ana Reyes')); if (b) b.click(); else setTimeout(pick, 100); }; pick(); return true;", settled: "document.querySelector('.room-friend.is-on') && window.scrollY === 0", size: phone },
  'phone-room-friends-open': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row') && document.querySelector('.room .desk-fold')", then: "const fold = document.querySelector('.room .desk-fold'); fold.click(); fold.scrollIntoView({ block: 'center' }); localStorage.removeItem('papol.loungeFriendsOpen'); return true;", settled: "document.querySelector('#room-friends-list')", size: phone },
  // The request answered from its card at the top of a phone: the card is
  // gone and the Friends heading counts one more.
  'phone-room-request-accepted': { path: '/lounge?shell=web', ready: "document.querySelector('.room-requests .friend-accept')", then: "document.querySelector('.room-requests .friend-accept').click(); return true;", settled: "!document.querySelector('.room-requests') && document.querySelector('.desk-fold .desk-count').textContent === '3'", size: phone },
  // Lounge mode in the Mac app: the sidebar's switch, the nook's sidebar
  // and the Lounge's, and the pages opened from the Lounge keeping it. The
  // chrome is shown in the app's own grey, not the dev server's pink.
  // `-plain` is the Lounge's sidebar without its tint, for comparison.
  'mac-mode-nook': { path: '/?shell=desktop', ready: "document.querySelector('.desktop-row-title')", then: `${PROD_CHROME} return true;`, size: wide },
  'mac-mode-lounge': { path: '/lounge?shell=desktop', ready: "document.querySelector('.room-row')", then: `${PROD_CHROME} return true;`, settled: "document.querySelector('.desktop-app.is-lounge')", size: wide },
  'mac-mode-lounge-plain': { path: '/lounge?shell=desktop', ready: "document.querySelector('.room-row')", then: `${PROD_CHROME} ${NO_TINT} return true;`, settled: "document.querySelector('.desktop-app.is-lounge')", size: wide },
  'mac-mode-lounge-friend': { path: '/lounge?shell=desktop', ready: "document.querySelector('.room-row')", then: `${PROD_CHROME} const go = () => { const b = [...document.querySelectorAll('.desktop-sidebar-item')].find((x) => x.textContent.includes('Ana Reyes')); if (b) b.click(); else setTimeout(go, 100); }; go(); return true;`, settled: "document.querySelector('.desktop-sidebar-item.active .desktop-sidebar-face')", size: wide },
  'mac-mode-lounge-find': { path: '/lounge?shell=desktop', ready: "document.querySelector('.room-row')", then: `${PROD_CHROME} const go = () => { const add = document.querySelector('.desktop-sidebar-label-action[aria-label="Find someone"]'); if (!add) return setTimeout(go, 100); add.click(); const type = () => { const box = document.querySelector('.room-finder-box'); if (!box) return setTimeout(type, 100); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(box, 'ma'); box.dispatchEvent(new Event('input', { bubbles: true })); }; type(); }; go(); return true;`, settled: "document.querySelector('.room-found .friend-button button')", size: wide },
  'mac-mode-lounge-their-nook': { path: '/lounge?shell=desktop', ready: "document.querySelector('.room-row')", then: `${PROD_CHROME} const go = () => { const f = document.querySelector('.room-who-face'); if (f) f.click(); else setTimeout(go, 100); }; go(); return true;`, settled: "location.pathname.startsWith('/u/') && document.querySelector('.desktop-app.is-lounge') && document.querySelector('.desktop-content h1, .desktop-content h2')", size: wide },
  // A paper opened from the Lounge, on the web and on a phone: the way
  // back to the list it was found in.
  'room-paper': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: "const go = () => { const t = document.querySelector('.is-paper a.room-title'); if (t) t.click(); else setTimeout(go, 100); }; go(); return true;", settled: "location.pathname.startsWith('/paper/') && document.querySelector('.paper-jacket') && document.querySelector('.detail-title-row h2, .paper-way-head h2')", size: wide },
  // A board opened from the Lounge, and a friend picked in the rail beside
  // an open paper: both stay in the Lounge.
  'room-board': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: "const go = () => { const t = document.querySelector('.is-board a.room-title'); if (t) t.click(); else setTimeout(go, 100); }; go(); return true;", settled: "location.pathname.startsWith('/board/') && document.querySelector('.room.has-jacket .board-jacket')", size: wide },
  'room-paper-pick-friend': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: "const go = () => { const t = document.querySelector('.is-paper a.room-title'); if (t) t.click(); else return setTimeout(go, 100); const pick = () => { const b = document.querySelector('.room.has-jacket .room-friend'); if (b) b.click(); else setTimeout(pick, 100); }; pick(); }; go(); return true;", settled: "location.pathname === '/lounge' && document.querySelector('.room-friend.is-on') && !document.querySelector('.room.has-jacket')", size: wide },
  'phone-room-paper': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: "const go = () => { const t = document.querySelector('.is-paper a.room-title'); if (t) t.click(); else setTimeout(go, 100); }; go(); return true;", settled: "location.pathname.startsWith('/paper/') && document.querySelector('.paper-jacket') && document.querySelector('.detail-title-row h2, .paper-way-head h2')", size: phone },
  'mac-mode-lounge-paper': { path: '/lounge?shell=desktop', ready: "document.querySelector('.room-row')", then: `${PROD_CHROME} const go = () => { const t = document.querySelector('.is-paper a.room-title'); if (t) t.click(); else setTimeout(go, 100); }; go(); return true;`, settled: "location.pathname.startsWith('/paper/') && document.querySelector('.desktop-app.is-lounge .paper-jacket')", size: wide },
  // The bar's Lounge button with its news dot, from the nook.
  'way-lounge-news': { path: '/?shell=web', ready: "document.querySelector('.way-room .news-dot')", size: wide },
  'mac-room': { path: '/lounge?shell=desktop', ready: "document.querySelector('.room-row')", then: "return true;", settled: "document.querySelector('.room-dig-open')", size: wide },
  // More of friends and the Lounge, a state to a picture: each kind of row
  // with a face rested on, the friend button in each of its states, and
  // what an answer leaves behind.
  'room-hover-dig': { path: "/lounge?shell=web", ready: "document.querySelector('.room-row')", then: "const go = () => { const f = document.querySelectorAll('.room-who-face')[0]; if (f) f.focus(); else setTimeout(go, 100); }; go(); return true;", settled: "document.activeElement?.classList.contains('room-who-face')", size: wide },
  'room-hover-board': { path: "/lounge?shell=web", ready: "document.querySelector('.room-row')", then: "const go = () => { const f = document.querySelectorAll('.room-who-face')[4]; if (f) f.focus(); else setTimeout(go, 100); }; go(); return true;", settled: "document.activeElement?.classList.contains('room-who-face')", size: wide },
  'room-hover-project': { path: "/lounge?shell=web", ready: "document.querySelector('.room-row')", then: "const go = () => { const f = document.querySelectorAll('.room-who-face')[6]; if (f) f.focus(); else setTimeout(go, 100); }; go(); return true;", settled: "document.activeElement?.classList.contains('room-who-face')", size: wide },
  'phone-room-hover': { path: "/lounge?shell=web", ready: "document.querySelector('.room-row')", then: "const go = () => { const f = document.querySelectorAll('.room-who-face')[2]; if (f) f.focus(); else setTimeout(go, 100); }; go(); return true;", settled: "document.activeElement?.classList.contains('room-who-face')", size: phone },
  'phone-room-dig': { path: '/lounge?shell=web', ready: "document.querySelector('.room-row')", then: "const go = () => { const f = document.querySelectorAll('.room-who:has(.room-dig-open) .room-who-face')[1]; if (f) f.focus(); else setTimeout(go, 100); }; go(); return true;", settled: "document.querySelector('.room-who:focus-within .room-dig-open')", size: phone },
  'mac-room-hover': { path: "/lounge?shell=desktop", ready: "document.querySelector('.room-row')", then: "const go = () => { const f = document.querySelectorAll('.room-who-face')[2]; if (f) f.focus(); else setTimeout(go, 100); }; go(); return true;", settled: "document.activeElement?.classList.contains('room-who-face')", size: wide },
  'nook-add-friend': { path: "/u/a1b2c3d4-0000-4000-8000-000000000005?shell=web", ready: "document.querySelector('.friend-add')", size: wide },
  'nook-requested': { path: "/u/a1b2c3d4-0000-4000-8000-000000000005?shell=web", ready: "document.querySelector('.friend-add')", then: "const go = () => { const b = document.querySelector('.friend-add'); if (b) b.click(); else setTimeout(go, 100); }; go(); return true;", settled: "document.querySelector('.friend-requested')", size: wide },
  'nook-asked': { path: "/u/a1b2c3d4-0000-4000-8000-000000000004?shell=web", ready: "document.querySelector('.friend-accept')", size: wide },
  'phone-nook-asked': { path: "/u/a1b2c3d4-0000-4000-8000-000000000004?shell=web", ready: "document.querySelector('.friend-accept')", size: phone },
  'nook-accepted': { path: "/u/a1b2c3d4-0000-4000-8000-000000000004?shell=web", ready: "document.querySelector('.friend-accept')", then: "const go = () => { const b = document.querySelector('.friend-accept'); if (b) b.click(); else setTimeout(go, 100); }; go(); return true;", settled: "document.querySelector('.friend-is')", size: wide },
  'inbox-accepted': { path: "/inbox?shell=web", ready: "document.querySelector('.you-page .notification-item')", then: "[...document.querySelectorAll('.notification-item button')].find((b) => b.textContent.trim() === 'Accept').click(); return true;", settled: "![...document.querySelectorAll('.notification-item button')].some((b) => b.textContent.trim() === 'Accept')", size: wide },
  // An ask to join a project I keep, answered where it is read; and in
  // Manage, over the members. Each answers the fixture's one ask, so they
  // come after the pictures that show it waiting.
  'inbox-ask-accepted': { path: "/inbox?shell=web", ready: "document.querySelector('.you-page .notification-item')", then: "[...document.querySelectorAll('.notification-item')].find((li) => li.textContent.includes('asks to join')).querySelector('.friend-accept').click(); return true;", settled: "document.querySelector('.notification-answered')", size: wide },
  'desk-manage-ask-accepted': { ...desk('manage', '.project-manage-danger', "const go = () => { const b = document.querySelector('.project-asks .primary'); if (b) b.click(); else setTimeout(go, 100); }; go(); return true;"), settled: "!document.querySelector('.project-asks') && document.querySelectorAll('.project-manage .project-person').length === 5", size: wide },
  'phone-inbox': { path: "/inbox?shell=web", ready: "document.querySelector('.you-page .notification-item')", size: phone },
  'projects-asked': { path: "/projects?shell=web", ready: "document.querySelector('.projects-ask')", then: "const go = () => { const b = document.querySelector('.projects-ask'); if (b) b.click(); else setTimeout(go, 100); }; go(); return true;", settled: "!document.querySelector('.projects-ask') || document.body.textContent.includes('Asked')", size: wide },
  'phone-paper-friend-digs': { path: `/paper/${P_SURVEY.slice(0, 32)}?shell=web`, ready: "document.querySelector('.paper-friend-digs .talk-post')", then: "[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); document.querySelector('.paper-friend-digs').scrollIntoView({ block: 'center' }); return true;", size: phone },
  // Friends: my list, and a request answered in the Inbox.
  'you-preferences': { path: '/profile?shell=web', ready: "document.querySelector('.you-page .activity-block')", then: "document.getElementById('you-tab-preferences').click(); const show = () => { const b = document.querySelector('.preferences-panel > :last-child'); if (!b) return setTimeout(show, 100); b.scrollIntoView({ block: 'end' }); }; show(); return true;", settled: "document.querySelector('.preferences-panel .papol-select')", size: wide },
  // Unsubscribe from all pressed: every email is at Never.
  'you-preferences-unsubscribed': { path: '/profile?shell=web', ready: "document.querySelector('.you-page .activity-block')", then: "document.getElementById('you-tab-preferences').click(); const press = () => { const b = document.getElementById('preference-email-all'); if (!b) return setTimeout(press, 100); b.scrollIntoView({ block: 'end' }); b.click(); }; press(); return true;", settled: "((b) => b?.textContent.trim() === 'Unsubscribed' && (b.scrollIntoView({ block: 'end' }), true))(document.querySelector('#preference-email-all:disabled'))", size: wide },
  'phone-you-preferences': { path: '/profile?shell=web', ready: "document.querySelector('.you-page .activity-block')", then: "document.getElementById('you-tab-preferences').click(); const show = () => { const b = document.querySelector('.preferences-panel > :last-child'); if (!b) return setTimeout(show, 100); b.scrollIntoView({ block: 'end' }); }; show(); return true;", settled: "document.querySelector('.preferences-panel .papol-select')", size: phone },
  // Papol's dropdown, open: under its field, and over it where the room is above.
  'you-preferences-open': { path: '/profile?shell=web', ready: "document.querySelector('.you-page .activity-block')", then: "document.getElementById('you-tab-preferences').click(); return true;", settled: "document.querySelector('.preferences-panel .papol-select')", pointer: [['click', '#preference-theme']], size: wide },
  'phone-you-preferences-open': { path: '/profile?shell=web', ready: "document.querySelector('.you-page .activity-block')", then: "document.getElementById('you-tab-preferences').click(); return true;", settled: "document.querySelector('.preferences-panel .papol-select')", pointer: [['click', '#preference-theme']], size: phone },
  // The whole of a paper's jacket on a tall window, for its spacing: the
  // tools, the notes, my digs and my friends'.
  'paper-jacket-whole': { path: `/paper/${P_SURVEY.slice(0, 32)}?shell=web`, ready: "document.querySelector('.paper-friend-digs .talk-post')", then: "[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); return true;", size: { width: 1440, height: 1250 } },
  'paper-jacket-shelf-open': { path: `/paper/${P_SURVEY.slice(0, 32)}?shell=web`, ready: "document.querySelector('.paper-friend-digs .talk-post')", then: "[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); return true;", size: { width: 1440, height: 1250 }, pointer: [['click', '#paper-shelf']] },
  // The same before I have dug the paper itself: the box for my dig, then my digs at places and my friends'.
  'paper-jacket-undug': { path: `/paper/${P_SURVEY.slice(0, 32)}?shell=web`, ready: "document.querySelector('.paper-friend-digs .talk-post')", then: "[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); return true;", size: { width: 1440, height: 1250 }, undug: true },
  'phone-paper-jacket-undug': { path: `/paper/${P_SURVEY.slice(0, 32)}?shell=web`, ready: "document.querySelector('.paper-friend-digs .talk-post')", then: "[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); return true;", size: { width: 390, height: 2100, mobile: true }, undug: true },
  'phone-paper-jacket-whole': { path: `/paper/${P_SURVEY.slice(0, 32)}?shell=web`, ready: "document.querySelector('.paper-friend-digs .talk-post')", then: "[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); return true;", size: { width: 390, height: 2100, mobile: true } },
  'paper-friend-digs': { path: `/paper/${P_SURVEY.slice(0, 32)}?shell=web`, ready: "document.querySelector('.paper-friend-digs .talk-post')", then: "[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); document.querySelector('.paper-friend-digs').scrollIntoView({ block: 'center' }); return true;", size: wide },
  paper: { path: `/paper/${paper}?shell=web`, ready: "document.querySelector('.paper-jacket') && document.querySelector('.detail-title-row h2, .paper-way-head h2')", size: wide },
  // A paper's jacket down to the reader's own dig on it: written on the
  // survey, still to be written on the other.
  'paper-dig': { path: `/paper/${P_SURVEY.slice(0, 32)}?shell=web`, ready: "document.querySelector('.paper-dig .talk-post')", then: "[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); document.querySelector('.paper-dig').scrollIntoView({ block: 'center' }); return true;", size: wide },
  // The member's own digs at places in the paper, under their dig on the paper itself.
  // The digs on a clip and on ink, on the paper's jacket: each shows the
  // piece of the page it is on, the member's own and a friend's.
  'paper-mark-digs-shown': { path: `/paper/${P_SURVEY.slice(0, 32)}?shell=web`, ready: "document.querySelector('.paper-mark-digs .talk-post') && document.querySelectorAll('.paper-friend-digs .talk-post').length > 1", then: "[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); document.querySelector('.paper-mark-digs li:nth-child(2)').scrollIntoView({ block: 'start' }); return true;", shown: JACKET_SHOWN, size: { width: 1440, height: 1300 } },
  'phone-paper-mark-digs-shown': { path: `/paper/${P_SURVEY.slice(0, 32)}?shell=web`, ready: "document.querySelector('.paper-mark-digs .talk-post') && document.querySelectorAll('.paper-friend-digs .talk-post').length > 1", then: "[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); document.querySelector('.paper-mark-digs li:nth-child(2)').scrollIntoView({ block: 'start' }); return true;", shown: JACKET_SHOWN, size: { ...phone, height: 1400 } },
  'paper-mark-digs': { path: `/paper/${P_SURVEY.slice(0, 32)}?shell=web`, ready: "document.querySelector('.paper-mark-digs .talk-post')", then: "[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); document.querySelector('.paper-dig').scrollIntoView({ block: 'start' }); return true;", size: wide },
  'phone-paper-mark-digs': { path: `/paper/${P_SURVEY.slice(0, 32)}?shell=web`, ready: "document.querySelector('.paper-mark-digs .talk-post')", then: "[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); document.querySelector('.paper-dig').scrollIntoView({ block: 'start' }); return true;", size: phone },
  'paper-dig-empty': { path: `/paper/${paper}?shell=web`, ready: "document.querySelector('.paper-dig .talk-dig-new')", then: "[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); document.querySelector('.paper-dig').scrollIntoView({ block: 'center' }); return true;", size: wide },
  'paper-dig-writing': { path: `/paper/${paper}?shell=web`, ready: "document.querySelector('.paper-dig .talk-dig-new .md-field')", then: "[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); document.querySelector('.paper-dig .talk-dig-new .md-field').focus(); document.querySelector('.paper-dig').scrollIntoView({ block: 'center' }); return true;", settled: "document.querySelector('.paper-dig .md-field:focus-within')", size: wide },
  'phone-paper-dig': { path: `/paper/${P_SURVEY.slice(0, 32)}?shell=web`, ready: "document.querySelector('.paper-dig .talk-post')", then: "[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Got it')?.click(); document.querySelector('.paper-dig').scrollIntoView({ block: 'center' }); return true;", size: phone },
  you: { path: '/profile?shell=web', ready: "document.querySelector('.you-page .activity-block')", size: wide },
  'you-inbox': { path: '/inbox?shell=web', ready: "document.querySelector('.you-page .notification-item')", size: wide },
  // The member's page on its Papol for Mac tab.
  'you-mac': { path: '/inbox?shell=web', ready: "document.querySelector('.you-page .notification-item')", then: "document.getElementById('you-tab-mac').click(); return true;", settled: "document.querySelector('.preferences-mac-note')", size: wide },
  // The member's page on its Announcements tab: the newest letter open,
  // and an older one opened in its place.
  'you-announcements': { path: '/profile?shell=web', ready: "document.querySelector('.you-page .activity-block')", then: "document.getElementById('you-tab-announcements').click(); return true;", settled: "((i) => i && i.complete && i.naturalWidth > 0)(document.querySelector('.announcement.is-open .letter img'))", size: wide },
  'you-announcements-older': { path: '/profile?shell=web', ready: "document.querySelector('.you-page .activity-block')", then: "document.getElementById('you-tab-announcements').click(); const press = () => { const all = document.querySelectorAll('.announcement-toggle'); if (all.length < 5) return setTimeout(press, 100); all[4].click(); }; press(); return true;", settled: "((i) => i && i.complete && i.naturalWidth > 0)(document.querySelector('.announcement:nth-child(5).is-open .letter img'))", size: wide },
  'phone-you-announcements': { path: '/profile?shell=web', ready: "document.querySelector('.you-page .activity-block')", then: "document.getElementById('you-tab-announcements').click(); return true;", settled: "((i) => i && i.complete && i.naturalWidth > 0)(document.querySelector('.announcement.is-open .letter img'))", size: phone },
  // Announcements not yet opened: the gold dot on its tab, on a wide
  // window and a phone, and gone once the tab is pressed.
  'you-announcements-new': { path: '/profile?shell=web&tip=announcements', ready: "document.querySelector('.you-page .activity-block') && document.querySelector('#you-tab-announcements .news-dot')", size: wide },
  'phone-you-announcements-new': { path: '/profile?shell=web&tip=announcements', ready: "document.querySelector('.you-page .activity-block') && document.querySelector('#you-tab-announcements .news-dot')", size: phone },
  'you-announcements-opened': { path: '/profile?shell=web&tip=announcements', ready: "document.querySelector('.you-page .activity-block') && document.querySelector('#you-tab-announcements .news-dot')", then: "document.getElementById('you-tab-announcements').click(); return true;", settled: "!document.querySelector('.you-tabs .news-dot') && ((i) => i && i.complete && i.naturalWidth > 0)(document.querySelector('.announcement.is-open .letter img'))", size: wide },
  'you-account': { path: '/profile?shell=web', ready: "document.querySelector('.you-page .activity-block')", then: "document.getElementById('you-tab-account').click(); return true;", settled: "document.querySelector('.profile-page')", size: wide },
  'phone-you': { path: '/profile?shell=web', ready: "document.querySelector('.you-page .activity-block')", size: phone },
  // A line about an emoji set on the reader's reply, opened: it leads to the thread.
  'you-inbox-reaction': { path: '/inbox?shell=web', ready: "document.querySelector('.you-page .notification-item')", then: "return new Promise((done) => setTimeout(() => { [...document.querySelectorAll('.notification-toggle')].find((b) => b.textContent.includes('reacted')).click(); done(true); }, 800));", settled: "document.querySelector('.notification-toggle[aria-expanded=true]')", size: wide },
  // One notification opened in the inbox.
  'you-open': { path: '/inbox?shell=web', ready: "document.querySelector('.you-page .notification-item')", then: "return new Promise((done) => setTimeout(() => { const all = document.querySelectorAll('.notification-toggle'); all[all.length - 1].click(); done(true); }, 800));", settled: "document.querySelector('.notification-toggle[aria-expanded=true]')", size: wide },
  // The Inbox opened a second time: what the first visit showed is read,
  // on the page and in the count beside the member's name.
  'you-inbox-again': { path: '/inbox?shell=web', ready: "document.querySelector('.you-page .notification-item')", again: '/?shell=web', size: wide },
  'mac-inbox-again': { path: '/inbox?shell=desktop', ready: "document.querySelector('.notification-item')", again: '/?shell=desktop', size: wide },
  'mac-inbox': { path: '/inbox?shell=desktop', ready: "document.querySelector('.notification-item')", size: wide },
  // The nook while it waits: for the sign-in to be checked, then for its
  // papers.
  // A project opened before shows at once on coming back, while it is
  // asked for again; one never opened waits for it.
  'project-loading': { path: `/project/${PROJECT}?shell=web`, hold: [`/projects/${PROJECT}`], ready: "document.querySelector('.desk-project-view .loading, .desk-project-view .project-tabs')", size: wide },
  'project-return': { path: `/project/${PROJECT}?shell=web`, ready: "document.querySelector('.desk-project-view .project-tabs')", holdThen: [`/projects/${PROJECT}`], then: "setTimeout(() => location.reload(), 0); return true;", settled: "document.querySelector('.desk-project-view .project-paper')", size: wide },
  'nook-signing-in': { path: '/?shell=web', hold: ['/auth/me'], ready: "document.getElementById('root').childElementCount > 0", size: wide },
  // Back to the nook from elsewhere in the app: shown as it was left while
  // it is fetched again.
  'nook-return': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", holdThen: [`/users/${ME}/nook`], then: "document.querySelector('.way-aside a').click(); return new Promise((done) => setTimeout(() => { document.querySelector('.way-mark').click(); done(true); }, 1000));", settled: "document.querySelector('.nook .desk-title')", size: wide },
  'nook-loading': { path: '/?shell=web', hold: [`/users/${ME}/nook`], ready: "document.querySelector('.nook, .loading')", size: wide },
  // Add papers in a project's Papers tab: opened on a search of the nook,
  // narrowed by a word, and a paper added from it, the search still open.
  'desk-add-papers': { ...desk('papers', '.project-paper-found-row', ADD_OPEN + 'return true;'), size: wide },
  'desk-add-papers-search': { ...desk('papers', '.project-paper-search[value="kalman"]', ADD_OPEN + ADD_TYPE('kalman') + 'return true;'), size: wide },
  'desk-add-papers-added': { ...desk('papers', '.project-paper-found-state.is-held', ADD_OPEN + ADD_TYPE('kalman') + "const press = () => { const b = document.querySelector('.project-paper-found-row:not(:disabled)'); if (b) b.click(); else setTimeout(press, 100); }; setTimeout(press, 300); return true;"), size: wide },
  'mac-add-papers': { ...desk('papers', '.project-paper-found-row', ADD_OPEN + 'return true;', '?shell=desktop'), size: wide },
  'phone-add-papers': { ...desk('papers', '.project-paper-found-row', ADD_OPEN + 'return true;', '?shell=web'), size: phone },
  // A PDF held over a project, and dropped on it: it goes to the nook and
  // into the project in place, with no form.
  'desk-drop-over': { ...desk('papers', '.desk-file-drop-overlay', "const data = new DataTransfer(); data.items.add(new File(['%PDF'], 'attention.pdf', { type: 'application/pdf' })); document.body.dispatchEvent(new DragEvent('dragenter', { bubbles: true, cancelable: true, dataTransfer: data })); return true;"), size: wide },
  'desk-drop-adding': { ...desk('papers', '.project-paper-arriving li', null), holdThen: ['/files/upload-address'], then: "document.getElementById('project-tab-papers').click(); " + DROP, settled: "document.querySelector('.project-paper-arriving li')", size: wide },
  // A PDF with a long file name on its way in: its line stays in the list's
  // column, the name cut short, and does not run under the brief.
  'desk-drop-adding-long': { ...desk('papers', '.project-paper-arriving li', null), holdThen: ['/files/upload-address'], then: "document.getElementById('project-tab-papers').click(); " + DROP.replace("'attention.pdf'", "'people-use-fast-and-flat-simulation-to-reason-about-new-games-collins-2026.pdf'"), settled: "document.querySelector('.project-paper-arriving li')", size: wide },
  // The dropped paper landed: its card is picked and its brief open, and
  // the line that carried it in has gone.
  'desk-drop-landed': { ...desk('papers', '.project-paper', null), then: "document.getElementById('project-tab-papers').click(); " + DROP, settled: "document.querySelector('.project-paper.is-selected [data-paper^=ffff]') && !document.querySelector('.project-paper-arriving li')", size: wide },
  // A PDF dropped on the nook: its upload takes it, its bar while it goes
  // up, then the form.
  // A PDF the project already holds, dropped on it: the corner says so and
  // its paper is picked; nothing is sent.
  'desk-drop-held': { holdsDropped: true, ...desk('papers', '.project-paper', null), then: "document.getElementById('project-tab-papers').click(); " + DROP, settled: "document.querySelector('.desk-file-drop-notice.is-done') && [...document.querySelectorAll('.project-paper.is-selected')].some((p) => p.innerText.includes('Attention'))", size: wide },
  'drop-uploading': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", holdThen: ['/files/upload-address'], then: DROP, settled: "document.querySelector('.nook-desk.is-reviewing .upload-going-up')", size: wide },
  'drop-form': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", then: DROP, settled: "document.querySelector('.nook-desk.is-reviewing #upload-paper-title')?.value === 'Attention Is All You Need'", size: wide },
  'drop-form-shelf-open': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", then: DROP, settled: "document.querySelector('.nook-desk.is-reviewing #upload-paper-title')?.value === 'Attention Is All You Need'", size: wide, pointer: [['click', '#upload-paper-shelf']] },
  // An author's copy of a published paper dropped on the nook: its form
  // on what the PDF prints, with the published paper named and a button
  // to fill the form from it; and after that button.
  'drop-form-published': { reads: 'published', path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", then: DROP, settled: "document.querySelector('.nook-desk.is-reviewing .published-fill') && document.querySelector('#upload-paper-title')?.value === 'Modeling Game Mechanics with Ceptre'", size: wide },
  'drop-form-filled': { reads: 'published', path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", then: DROP, settled: "document.querySelector('.nook-desk.is-reviewing .published-fill')", pointer: [['click', '.published-fill']], size: wide },
  'phone-drop-form-published': { reads: 'published', path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", then: DROP, settled: "document.querySelector('.nook-desk.is-reviewing .published-fill')", size: phone },
  // Papol's mark pressed while a dropped PDF's form is open: the nook comes
  // back without the form.
  'drop-form-home': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", then: DROP, settled: "document.querySelector('.nook-desk.is-reviewing #upload-paper-title')?.value === 'Attention Is All You Need'", pointer: [['click', '.way-mark']], size: wide },
  // A PDF dropped in the viewer, arriving in the nook's upload after the
  // page load that brings the reader here.
  'drop-from-viewer': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", then: "return fetch('/scripts/fixtures/attention.pdf').then((r) => r.blob()).then((bytes) => import('/@fs' + " + JSON.stringify(new URL('../../shared/droppedPapers.js', import.meta.url).pathname) + ").then((kept) => kept.handOverDroppedPdfs([new File([bytes], 'attention.pdf', { type: 'application/pdf' })]))).then(() => { location.reload(); return true; });", settled: "document.querySelector('.nook-desk.is-reviewing #upload-paper-title')?.value === 'Attention Is All You Need'", size: wide },
  // A PDF held over, and dropped on, the window while a shelf that is not
  // the default one is open: the form opens with it chosen. On the web and in the Mac shell.
  'shelf-drop-over': { path: `/shelf/${DRAFTS}?shell=web`, ready: "document.querySelector('.nook-desk .desk-filter') && document.body.innerText.includes('Drafts')", then: DRAG_OVER, settled: "document.querySelector('.desk-file-drop-overlay')", size: wide },
  'shelf-drop-form': { path: `/shelf/${DRAFTS}?shell=web`, ready: "document.querySelector('.nook-desk .desk-filter') && document.body.innerText.includes('Drafts')", then: DROP, settled: "document.querySelector('.nook-desk.is-reviewing #upload-paper-title')?.value === 'Attention Is All You Need'", size: wide },
  // A PDF let go on the window while the jacket of a paper kept on Drafts
  // is open, away from the jacket itself: the form starts on Drafts, the
  // paper's shelf, with no shelf open.
  'jacket-drop-form': { shelved: [[P_ERROR, DRAFTS]], path: `/paper/${paper}?shell=web`, ready: `document.querySelector('.paper-jacket .paper-actions') && document.querySelector('#paper-shelf')?.textContent.includes('Drafts') && document.querySelector('.paper-way-head h2')`, then: `localStorage.setItem('papol_learn_forbid_download', 'seen'); ${DROP}`, settled: "document.querySelector('.nook-desk.is-reviewing #upload-paper-title')?.value === 'Attention Is All You Need'", size: wide },
  'mac-shelf-drop-over': { path: `/?listing=shelf:${DRAFTS}&shell=desktop`, ready: "document.querySelector('.desktop-sidebar') && document.body.innerText.includes('Nothing is on this shelf')", then: DRAG_OVER, settled: "document.querySelector('.desk-file-drop-overlay')", size: wide },
  'mac-shelf-drop-form': { path: `/?listing=shelf:${DRAFTS}&shell=desktop`, ready: "document.querySelector('.desktop-sidebar') && document.body.innerText.includes('Nothing is on this shelf')", then: DROP, settled: "document.querySelector('#upload-paper-title')?.value === 'Attention Is All You Need'", size: wide },
  // Who may have reading aids prepared, on the admin page (run with
  // PAPOL_ADMIN=1): the list of people and the list of projects chosen;
  // then somebody looked for by name, to be added.
  'admin-users': { path: '/admin?shell=web', ready: "document.querySelector('.admin-users-table')", size: wide },
  'admin-aids': { path: '/admin?shell=web#aids', ready: "document.querySelector('.aids-choice')", size: wide },
  // A chosen project that has aids prepared for every paper put in it.
  'admin-aids-auto': { path: '/admin?shell=web#aids', ready: "document.querySelector('.aids-auto input')", then: "document.querySelector('.aids-auto input').click(); return true;", settled: "document.querySelector('.aids-auto input:checked:not(:disabled)')", size: wide },
  'admin-aids-find': { path: '/admin?shell=web#aids', ready: "document.querySelector('.aids-choice')", then: "const box = document.querySelector('#aids-find'); box.scrollIntoView({ block: 'center' }); box.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(box, 'an'); box.dispatchEvent(new Event('input', { bubbles: true })); return true;", settled: "document.querySelector('.aids-found li')", size: wide },
  'phone-admin-aids': { path: '/admin?shell=web#aids', ready: "document.querySelector('.aids-choice')", size: phone },
  // An admin's bar, with Admin beside the Lounge (run with PAPOL_ADMIN=1).
  'admin-bar': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title') && document.querySelector('.way-aside a[href$=\"/admin\"]')", size: wide },
  'admin-bar-project': { path: `/project/${PROJECT}?shell=web`, ready: "document.querySelector('.desk-project-view .project-paper') && document.querySelector('.way-aside a[href$=\"/admin\"]')", size: wide },
  // A report on the admin page, with where its writer was and the steps
  // before it opened (run with PAPOL_ADMIN=1).
  'admin-feedback': { path: '/admin?shell=web', ready: "document.querySelector('.feedback-context details')", then: "const d = document.querySelector('.feedback-context details'); d.open = true; d.closest('.panel').scrollIntoView({ block: 'start' }); return true;", size: wide },
  // The Lounge's email waiting to go out, opened on the admin page.
  'admin-email-pending': { path: '/admin?shell=web#email', ready: "document.querySelector('.pending-item .sent-email-subject')", then: "const b = document.querySelector('.pending-item .sent-email-subject'); b.click(); b.closest('.pending-group').scrollIntoView({ block: 'start' }); return true;", settled: "document.querySelector('.sent-email-detail')", size: wide },
  'phone-admin-feedback': { path: '/admin?shell=web', ready: "document.querySelector('.feedback-context details')", then: "const d = document.querySelector('.feedback-context details'); d.open = true; d.closest('.panel').scrollIntoView({ block: 'start' }); return true;", size: phone },
  'phone-admin-bar': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title') && document.querySelector('.way-aside a[href$=\"/admin\"]')", size: phone },
  'phone-nook': { path: '/?shell=web', ready: "document.querySelector('.nook .desk-title')", size: phone },
  'phone-paper': { path: `/paper/${paper}?shell=web`, ready: "document.querySelector('.paper-jacket') && document.querySelector('.detail-title-row h2, .paper-way-head h2')", size: phone },
  // On a phone the brief opens under its row.
  'phone-paper': { ...desk('papers', '.project-paper-open .talk-post', `if (!document.querySelector('.project-paper-open')) document.querySelector('[data-paper^="${paper}"]').click(); return true;`, '?shell=web'), size: phone },
  // Your dig written in a brief's line and sent: the line holds the words,
  // then the same card is the dig, in the same place (the mark set on the
  // line is still on it). Last, as it adds a dig
  // to the pretend project.
  'desk-paper-typed': { ...desk('papers', '.project-paper-open .is-yours .md-field:not([data-empty])', `document.querySelector('[data-paper^="${paper}"]').click(); const go = () => { const b = document.querySelector('.project-paper-open .is-yours .md-field'); if (!b) { setTimeout(go, 100); return; } b.focus(); document.execCommand('insertText', false, TYPED); }; go(); return true;`.replace('TYPED', JSON.stringify(TYPED))), size: wide },
  'desk-paper-sent': { ...desk('papers', '.project-paper-open .paper-brief-dig[data-kept]:first-child:not(.is-yours) .talk-post', `document.querySelector('[data-paper^="${paper}"]').click(); const go = () => { const b = document.querySelector('.project-paper-open .is-yours .md-field'); if (!b) { setTimeout(go, 100); return; } b.closest('.paper-brief-dig').dataset.kept = ''; b.focus(); document.execCommand('insertText', false, TYPED); setTimeout(() => { document.querySelector('.project-paper-open .is-yours .talk-send').click(); document.activeElement?.blur(); }, 200); }; go(); return true;`.replace('TYPED', JSON.stringify(TYPED))), size: wide },
  // The places where words once explained what the layout now shows:
  // a member with nothing yet (bare), and the forms and cards that
  // carried a line under their controls.
  'plain-admin-aids': { path: '/admin?shell=web&at=aids#aids', ready: "document.querySelector('.admin-section.active') && !document.querySelector('.loading')", size: { width: 1440, height: 1200 } },
  'plain-admin-message': { path: '/admin?shell=web&at=message#message', ready: "document.querySelector('.admin-section.active') && !document.querySelector('.loading')", size: { width: 1440, height: 1200 } },
  'plain-admin-email': { path: '/admin?shell=web&at=email#email', ready: "document.querySelector('.admin-section.active') && !document.querySelector('.loading')", size: { width: 1440, height: 1200 } },
  'plain-admin-introductions': { path: '/admin?shell=web&at=introductions#introductions', ready: "document.querySelector('.admin-section.active') && !document.querySelector('.loading')", size: { width: 1440, height: 1200 } },
  'plain-join': { path: '/join?shell=web', ready: "document.querySelector('#auth-display-name')", size: wide },
  'plain-drop-project': { ...desk('papers', '.project-paper'), then: `document.getElementById('project-tab-papers').click(); ${DRAG_OVER}`, settled: "document.querySelector('.desk-file-drop-overlay')", size: wide },
  'plain-mac-digs-none': { path: '/digs?shell=desktop', bare: true, ready: "document.querySelector('.desktop-list-empty, .desktop-list .empty-place')", size: wide },
  'plain-mac-profile': { path: '/profile?shell=desktop', ready: "document.querySelector('.profile-page, .you-page')", size: { width: 1440, height: 1300 } },
  'plain-lounge-alone': { path: '/lounge?shell=web', bare: true, ready: "document.querySelector('.room .desk-main') && !document.querySelector('.loading')", size: wide },
  'plain-lounge-quiet': { path: '/lounge?shell=web', bare: 'friends', ready: "document.querySelector('.thread-composer')", size: wide },
  'plain-projects': { path: '/projects?shell=web', bare: true, ready: "document.querySelector('.projects-head button')", size: wide },
  'plain-project-papers': { path: `/project/${PROJECT}?shell=web`, bare: true, ready: "document.querySelector('.project-papers-empty')", size: wide },
  'plain-project-add': { ...desk('papers', '.project-paper-found-row', ADD_OPEN + 'return true;'), size: wide },
  'plain-passing': { path: '/passing?shell=web', ready: "document.querySelector('.desk-marked .desk-title')", size: wide },
  'plain-passing-none': { path: '/passing?shell=web', bare: true, ready: "document.querySelector('.desk-marked') && !document.querySelector('.loading')", size: wide },
  'plain-digs': { path: '/digs?shell=web', bare: true, ready: "document.querySelector('#desk-digs') && !document.querySelector('.loading')", size: wide },
  'plain-announcements': { path: '/profile?shell=web', bare: true, ready: "document.querySelector('.you-page')", then: "document.getElementById('you-tab-announcements').click(); return true;", settled: "document.querySelector('.you-view .empty-place')", size: wide },
  'plain-board-new': { path: '/?shell=desktop', ready: "document.querySelector('.desktop-list-pane, .desktop-list')", then: "const go = (n) => { const b = [...document.querySelectorAll('a, button')].find((x) => x.textContent.trim().startsWith('Boards')); if (b) { b.click(); setTimeout(() => document.querySelector('[aria-label=\"New board\"]')?.click(), 500); } else if (n) setTimeout(() => go(n - 1), 100); }; go(30); return true;", settled: "document.querySelector('.board-create')", size: wide },
  'plain-mac-empty': { path: '/digs?shell=desktop', ready: "document.querySelector('.desktop-dig-row')", size: wide },
  'plain-joined': { ...desk('papers', '.project-joined'), asksJoined: true, size: wide },
  'plain-invited': { path: `/project/${INVITED}?shell=web`, ready: "document.querySelector('.project-door-answer')", size: wide },
  'plain-door': { path: `/project/${CLOSED}?shell=web`, ready: "document.querySelector('.project-door-ask')", size: wide },
  'plain-invitation-closed': { path: '/projects/join/Zz9zz9zz9z?shell=web', ready: "document.querySelector('.project-invitation-card h2')", size: wide },
  'plain-account': { path: '/profile?shell=web', ready: "document.querySelector('.you-page')", then: "document.getElementById('you-tab-account').click(); return true;", settled: "document.querySelector('.profile-page')", size: { width: 1440, height: 1500 } },
  'plain-effort': { path: '/?shell=web', ready: "document.querySelector('.desk-col-effort .nook-effort')", then: "document.querySelector('.desk-col-effort .nook-effort').click(); return true;", settled: "document.querySelector('.effort-pop-total')", size: wide },
  'plain-activity': { path: '/profile?shell=web', ready: "document.querySelector('.you-page .activity-block')", size: { width: 1440, height: 1500 } },
  'plain-shared-bar': { path: `/paper/${paper}?shell=web`, shared: true, ready: "document.querySelector('.shared-reading-bar')", then: "document.querySelector('.shared-reading-bar').scrollIntoView({ block: 'center' }); return true;", size: wide },
  'plain-asked': { path: `/project/${CLOSED}?shell=web`, ready: "document.querySelector('.project-door-ask')", then: "document.querySelector('.project-door-ask').click(); return true;", settled: "document.querySelector('.project-door-asked')", size: wide },
  'plain-feedback': { path: '/?shell=web', ready: "document.querySelector('.feedback-button')", then: "document.querySelector('.feedback-button').click(); return true;", settled: "document.querySelector('.feedback-sheet')", size: wide },
  'plain-mac-shelf-none': { path: '/?shell=desktop', ready: "document.querySelector('.desktop-row-title')", then: "[...document.querySelectorAll('.desktop-sidebar-item')].find((x) => x.textContent.trim().startsWith('Drafts')).click(); return true;", settled: "document.querySelector('.desktop-list-empty')", size: wide },
  'plain-preferences': { path: '/profile?shell=web', ready: "document.querySelector('.you-page')", then: "document.getElementById('you-tab-preferences').click(); return true;", settled: "document.querySelector('.preferences-panel #preference-email-all')", size: { width: 1440, height: 1300 } },
  'plain-share': { path: `/paper/${paper}?shell=web`, ready: "document.querySelector('.paper-jacket .paper-actions .share-control > button')", pointer: [['click', '.paper-actions .share-control > button']], shown: "document.querySelector('.share-links-menu')", size: wide },
  'plain-summary': { path: `/paper/${paper}?shell=web`, ready: "document.querySelector('.paper-jacket .summary-block')", then: "[...document.querySelectorAll('.summary-block button, .summary-block a, .summary-block [role=button]')].find((b) => /summary|edit/i.test(b.textContent)).click(); return true;", settled: "document.querySelector('.summary-block .inline-edit')", size: wide },
  'plain-activity-papers': { path: '/profile?shell=web', ready: "document.querySelector('.you-page .activity-block')", then: "[...document.querySelectorAll('.you-page button')].find((b) => b.textContent === 'By paper').click(); return true;", settled: "document.querySelector('.activity-row-total')", size: { width: 1440, height: 1500 } },
};

const [outDir, ...asked] = process.argv.slice(2);
if (!outDir) {
  console.error(`usage: node scripts/project-shots.mjs <out dir> [${Object.keys(SHOTS).join(' | ')} ...]`);
  process.exit(2);
}
const names = asked.length ? asked : Object.keys(SHOTS);
const unknown = names.filter((name) => !SHOTS[name]);
if (unknown.length) throw new Error(`No such shot: ${unknown.join(', ')}`);

const server = await projectServer();
const browser = new Browser();
try {
  await server.listen();
  await browser.start();
  const origin = `http://127.0.0.1:${server.httpServer.address().port}`;
  await mkdir(outDir, { recursive: true });
  for (const name of names) {
    const shot = SHOTS[name];
    held.clear();
    pinnedNow.clear();
    aidedNow.clear();
    aidsAsked.sent.clear();
    for (const sha256 of shot.aided ?? []) aidedNow.add(sha256);
    fondnessNow.clear();
    fondnessTaken.clear();
    projectChoice.fondness = !shot.fondOff;
    projectChoice.private = false;
    projectChoice.longAbout = Boolean(shot.longAbout);
    projectChoice.reader = Boolean(shot.reader);
    joinedAsks.yes = Boolean(shot.asksJoined);
    for (const [sha256, fondness] of shot.fond ?? []) fondnessNow.set(sha256, fondness);
    removedNow.clear();
    shelvedNow.clear();
    for (const [sha256, shelf] of shot.shelved ?? []) shelvedNow.set(sha256, shelf);
    holdsDropped.yes = Boolean(shot.holdsDropped);
    inboxSeen.yes = false;
    listedInNook.yes = Boolean(shot.listed);
    noProjects.yes = Boolean(shot.noProjects);
    shared.yes = Boolean(shot.shared);
    bare.yes = Boolean(shot.bare);
    bare.friends = shot.bare === 'friends';
    listedInLounge.yes = Boolean(shot.inLounge);
    shelvesAsk.yes = Boolean(shot.shelvesAsk);
    shelvesAsk.shelves = new Set(shot.shelvesAsk ?? []);
    undug.yes = Boolean(shot.undug);
    for (const sha256 of shot.pins ?? []) pinnedNow.add(sha256);
    uploadReads.as = shot.reads ?? 'known';
    for (const path of shot.hold ?? []) held.add(path);
    await browser.send('Emulation.setDeviceMetricsOverride', { deviceScaleFactor: shot.scale ?? 2, mobile: false, ...shot.size });
    // PAPOL_SHOTS_DARK=1 takes every picture at night.
    await browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: process.env.PAPOL_SHOTS_DARK === '1' ? 'dark' : 'light' }] });
    // The Mac shell is remembered per tab, so a web shot says so.
    await browser.navigate(origin + shot.path);
    await browser.waitFor(shot.ready, { timeout: 40_000, what: `${name} to be ready` });
    // A page left for another and come back to.
    if (shot.again) {
      await new Promise((done) => setTimeout(done, 500));
      await browser.navigate(origin + shot.again);
      await new Promise((done) => setTimeout(done, 1000));
      await browser.navigate(origin + shot.path);
      await browser.waitFor(shot.ready, { timeout: 40_000, what: `${name} to be ready again` });
      await new Promise((done) => setTimeout(done, 800));
    }
    for (const path of shot.holdThen ?? []) held.add(path);
    if (shot.then) { await browser.evaluate(shot.then); await new Promise((done) => setTimeout(done, 300)); }
    if (shot.settled) await browser.waitFor(shot.settled, { what: `${name} to settle` });
    // A real pointer: it moves to (or clicks) the middle of each selector in
    // turn (or that far across it), or moves to a point, waiting a little after each step.
    for (const [act, at, across = 0.5] of shot.pointer ?? []) {
      const { x, y } = typeof at === 'string'
        ? await browser.evaluate(`const box = document.querySelector('${at}').getBoundingClientRect(); return { x: box.x + box.width * ${across}, y: box.y + box.height / 2 };`)
        : at;
      await browser.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
      if (act === 'click' || act === 'cmd-click') {
        // Cmd held: the modifier's bit is 4.
        const modifiers = act === 'cmd-click' ? 4 : 0;
        await browser.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1, modifiers });
        await browser.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1, modifiers });
      }
      await new Promise((done) => setTimeout(done, 400));
    }
    if (shot.shown) await browser.waitFor(shot.shown, { what: `${name} to show` });
    await browser.evaluate(`return ${settled};`);
    const { data } = await browser.send('Page.captureScreenshot', { format: 'png' });
    const file = join(resolve(outDir), `${name}.png`);
    await writeFile(file, Buffer.from(data, 'base64'));
    console.log(file);
  }
} finally {
  await browser.stop();
  await server.close();
}
