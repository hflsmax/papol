import { commonStyles } from './commonStyles.js';
import { desktopStyles } from './desktopStyles.js';
import { designTokens, inDark, themedTokens } from './designTokens.js';
import { itemActionsStyles } from './itemActionsStyles.js';
import { compatibilityStyles } from './compatibilityStyles.js';
import { macHandoffStyles } from './macHandoffStyles.js';
import { talkStyles } from './talkStyles.js';
import { fileDropStyles } from './fileDropStyles.js';

// Light red makes a development desktop unmistakable. Packaged builds use
// neutral chrome so that the development cue never becomes product branding.
const desktopChrome = import.meta.env?.DEV ? '#f9ecea' : '#eaedf1';
const desktopChromeDark = import.meta.env?.DEV ? '#2b1d1c' : '#1a1e24';

export const applicationStyles = `
* {
  box-sizing: border-box;
  margin: 0;
  padding: 0;
}

/* ---------- Design tokens (see frontend/DESIGN.md) ---------- */

${themedTokens(`
  /* Desktop chrome — the sidebar and toolbars of Papol macOS only */
  --chrome: ${desktopChrome};
  --chrome-hover: rgba(29, 33, 41, 0.06);
  --chrome-selected: rgba(29, 33, 41, 0.1);
  /* The sidebar in the Mac app's Lounge mode: the chrome's grey, turned green. */
  --chrome-lounge: #e3ebe2;
  --chrome-radius: 6px;
`, `
  --chrome: ${desktopChromeDark};
  --chrome-hover: rgba(255, 255, 255, 0.06);
  --chrome-selected: rgba(255, 255, 255, 0.1);
  --chrome-lounge: #1b281d;
`)}

${itemActionsStyles}

${commonStyles}

.app {
  max-width: 760px;
  margin: 0 auto;
  padding: 24px 20px 64px;
}

/* ---------- Nav ---------- */

.topnav {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 8px 20px;
  padding-bottom: 14px;
  margin-bottom: 28px;
  border-bottom: 1px solid var(--line);
}

.brand {
  font-size: var(--fs-3xl);
  font-weight: 600;
  color: var(--ink);
  text-decoration: none;
  letter-spacing: 0.02em;
}

.topnav nav {
  display: flex;
  gap: 18px;
  flex-wrap: wrap;
  margin-left: auto; /* About and Mac app sit at the right, beside Sign in */
}

.topnav nav a,
.topnav .inbox-link {
  color: var(--ink-soft);
  text-decoration: none;
  font-size: var(--fs-base);
  padding-bottom: 2px;
  border-bottom: 2px solid transparent;
}

.topnav nav a:hover,
.topnav .inbox-link:hover {
  color: var(--accent);
  border-bottom-color: var(--line);
}

.topnav nav a.active,
.topnav .inbox-link.active {
  color: var(--accent);
  border-bottom-color: var(--accent);
}

/* ---------- The way bar ----------
   A signed-in member's one bar on the web: Papol, the page's own title (or
   the trail back), then the Lounge and the member. One row with no rule
   under it. */

/* A long page's scrollbar does not push the bar aside: its room is kept
   on the short pages too. */
html:has(.app.has-way):not(:has(body.board-workspace-open)) { scrollbar-gutter: stable; }
/* Papol's mark keeps one place on every page: the bar's first line is as
   tall as the mark, and everything on it shares that line's middle. A
   title that runs taller (a project's name over what it is about, a
   paper's over its authors) grows down from the line, and moves nothing. */
.way-bar {
  --way-line: 3rem;
  display: flex;
  align-items: flex-start;
  gap: var(--space-4);
  min-height: 32px;
  margin: 0 0 var(--space-5);
  font: var(--fs-sm) var(--font-ui);
}

.way {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  flex: 1;
  min-width: 0;
  color: var(--ink-faint);
}

.way a,
.way-aside a {
  color: var(--ink-soft);
  text-decoration: none;
  white-space: nowrap;
}

.way a:hover,
.way-aside a:hover { color: var(--accent); }

/* Papol's mark stands as tall as the bar's line: a title, a paper's title
   over its authors, a project's people. */
.way a.way-mark { display: inline-flex; align-self: flex-start; }
.way-mark img { display: block; width: 3rem; height: 3rem; border-radius: 12px; }

/* Beside the trail home: the Lounge, with the gold dot when a friend
   has news. */
.way-aside {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  min-height: var(--way-line);
}
.way-aside a { display: inline-flex; align-items: center; color: var(--ink-faint); }
.way-aside a[aria-current] { color: var(--ink); }

/* The trail: each step after Papol follows a chevron; the last may be
   long (a project, a paper) and gives way before the bar wraps. */
.way-trail {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  min-width: 0;
}
.way-trail:empty,
#way-slot:not(:empty) + .way-default { display: none; }
/* The bar's own guess stands level with Papol's mark, as a page's title does. */
.way > .way-default { align-self: center; }
.way-trail a { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.way-default a::before, #way-slot > a::before { content: '›'; margin-right: var(--space-2); color: var(--ink-faint); }

/* A page's own title stands on the bar's line, on its baseline, at the
   size a project's name had, with the page's own controls (a project's
   people, a shelf, the trash) at the line's end; the page starts under it.
   In the nook "Papol" takes the rail's width, so the title starts where the
   page does. */
#way-slot { flex: 1; display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-5); min-height: var(--way-line); color: var(--ink); }
#way-slot:empty { display: none; }
/* Everything on the bar's line shares its middle: the mark, the title and
   its controls, the way to the other place and the member. */
.way > #way-slot { align-self: flex-start; }
#way-slot > h2,
#way-slot .project-title,
#way-slot .detail-title-row h2 { margin: 0; font: 600 var(--fs-hero)/1.15 var(--font-serif); letter-spacing: -0.01em; color: var(--ink); }
#way-slot > h2 { display: flex; align-items: baseline; gap: var(--space-2); min-width: 0; }
#way-slot > h2 .desk-count { font: 400 var(--fs-md) var(--font-ui); }
#way-slot > .project-title-row { flex: 1 1 18rem; }
/* A project's name, like a paper's title, is set smaller to make room for
   the line under it. */
#way-slot .project-title { font-size: var(--fs-2xl); line-height: 1.25; }
#way-slot > .project-seats { margin-left: auto; }
#way-slot > .detail-title-row { flex: 1; min-width: 0; margin: 0; }
/* A paper's title runs long, so it is set smaller. Under it, its authors;
   under them, on a line of its own at every width, its venue, year and
   DOI. All three start from the same left edge. What is the member's own
   about the paper stays in its jacket. */
#way-slot > .paper-way-head { flex: 0 1 auto; min-width: 0; display: grid; gap: 2px; }
.paper-way-facts { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: flex-start; gap: 0 var(--space-4); }
.paper-way-facts > :is(.authors, .metadata) { flex: 1 1 100%; min-width: 0; }
.paper-way-head h2 { margin: 0; font: 600 var(--fs-2xl)/1.25 var(--font-serif); color: var(--ink); }
/* The facts under the title read as one block: the authors in the serif's
   italic, the venue, year and DOI in the sans, all one size and one line
   height. */
.paper-way-head { --fact-line: calc(var(--fs-sm) * 1.5); }
.paper-way-head .authors { margin: 0; color: var(--ink-soft); font: italic var(--fs-sm)/var(--fact-line) var(--font-serif); }
.paper-way-head .metadata, .paper-way-facts > .doi-fact { font: var(--fs-sm)/var(--fact-line) var(--font-ui); }
.paper-way-head .metadata :is(span, a), .paper-way-facts > .doi-fact a { font: inherit; }
.paper-way-head .metadata { margin: 0; gap: var(--space-1); justify-content: flex-start; text-align: left; }
/* The dot ends the fact before it, so a fact that wraps starts its line clean. */
.paper-way-head .metadata span:not(:last-child)::after { content: '·'; margin-left: var(--space-1); }
.paper-way-head .metadata .doi { overflow-wrap: anywhere; }
/* On a phone the DOI has a line of its own too, under the venue and year. */
@media (max-width: 560px) {
  .paper-way-facts { align-items: center; }
  .paper-way-facts > .doi-fact { flex: 1 1 100%; min-width: 0; }
  .paper-way-head .metadata { display: block; }
  .paper-way-facts > .doi-fact a { color: var(--accent); text-decoration: none; overflow-wrap: anywhere; }
  .paper-way-head .metadata span:not(:last-child)::after { margin-right: var(--space-1); }
}
/* A kept paper's jacket opens on one row: the actions, each a glyph in a
   square button; where the paper is filed, its shelf and its tags. Who else keeps it has a quiet line of
   its own under them. */
.paper-actions-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-4); margin-top: var(--space-3); }
.paper-info > .paper-actions-row:first-child { margin-top: 0; }
.paper-actions-row > .paper-actions { flex: none; gap: var(--space-2); margin: 0; }
.paper-actions-row > .paper-actions > * { flex: none; }
/* An action known by its glyph: named by its title and its aria-label. */
.paper-jacket .paper-actions .glyph-action { --cap-room: 0px; display: inline-grid; place-items: center; box-sizing: border-box; width: 42px; min-width: 0; height: 34px; padding: 0; }
.paper-actions-row > .paper-actions > :not(.glyph-action):not(.share-control) { width: auto; }
/* Read is the one action in a word: as tall as the glyphs beside it. */
.paper-jacket .paper-actions .read-action { --cap-room: 0px; display: inline-grid; place-items: center; box-sizing: border-box; height: 34px; padding: 0 var(--space-4); }
.paper-actions .glyph-action .action-glyph { width: 19px; height: 19px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
/* The pin and the bin are about the paper, not one of the things done with
   it: on the web they end the row of actions; on the Mac they sit beside
   the title in the pane. */
.paper-actions-row > .title-tools { margin: 0 -6px 0 auto; }
.title-tools { flex: none; gap: var(--space-1); }
.title-tools > :is(.icon-button, .pin-button) { display: inline-grid; place-items: center; width: 32px; height: 32px; padding: 0; }
/* Here the bin waits in grey beside the pin and reddens under the pointer. */
.icon-button.danger-icon.is-quiet { color: var(--ink-faint); }
.icon-button.danger-icon.is-quiet:hover:not(:disabled),
.icon-button.danger-icon.is-quiet:focus-visible { color: var(--red); }
/* The top is one block: the fields under it start after a wider gap. */
.paper-jacket .paper-info > .nooks-row { margin: var(--space-2) 0 0; }
.paper-jacket .paper-info > .inline-thought { margin-top: var(--space-4); }
.paper-jacket .paper-info > .nooks-row + .inline-thought { margin-top: var(--space-3); }
.paper-actions-row > .paper-tags { flex: 1 1 10rem; display: flex; align-items: center; min-width: 8rem; max-width: min(100%, 24rem); margin: 0; }
.paper-actions-row > .paper-tags > .tag-editor-card { flex: 1; min-width: 0; padding: 0; background: none; }
/* The tags are the app's own tag box, as tall as the shelf's dropdown and
   bordered as it is, led by a "#". Only a chip's "×" removes it. */
.paper-actions-row > .paper-tags .tag-editor { min-height: 34px; border-color: var(--line-strong); }
.paper-actions-row > .paper-tags .tag-editor .tag-chip { display: inline-flex; align-items: center; gap: 2px; padding: 1px 2px 1px 7px; }
.paper-actions-row > .paper-tags .tag-editor .tag-chip:hover { border-color: var(--accent-line); color: var(--accent-strong); }
.paper-actions-row > .paper-tags .tag-chip-x { padding: 1px 5px; border: 0; background: none; box-shadow: none; color: var(--ink-faint); font: inherit; line-height: 1; cursor: pointer; --cap-room: 0px; }
.paper-actions-row > .paper-tags .tag-chip-x:hover:not(:disabled),
.paper-actions-row > .paper-tags .tag-chip-x:focus-visible { border: 0; background: none; color: var(--red); }
.paper-actions-row > .paper-tags .tag-editor .hint-field { flex: 1 1 5rem; width: 5rem; min-width: 4.5rem; }
/* One line for every word in the row: the shelf's name, a tag's and the
   tag field's are the same size, each nudged so its capitals centre on the
   boxes' middle (a select and an input centre their line box, which sits
   the capitals a pixel or two high). */
.paper-actions-row .paper-shelf-picker .papol-select > button.papol-select-field { font-size: var(--fs-sm); }
.app:has(.nook-desk) .way { gap: 0; }
.app:has(.nook-desk) .way-mark { flex: none; width: calc(15rem + var(--space-6)); }
.app:has(.nook-desk.is-project) .way-mark { width: auto; padding-right: var(--space-4); }
/* A jacket opened from the Lounge or a friend's nook: the step back to it
   stands beside Papol's mark, over the rail, so the title keeps its place. */
.way a.way-from {
  display: inline-flex;
  align-self: flex-start;
  align-items: center;
  box-sizing: border-box;
  min-height: var(--way-line);
  gap: var(--space-1);
  margin-left: var(--space-3);
  padding: var(--space-1) var(--space-3) var(--space-1) var(--space-2);
  border-radius: var(--radius-pill);
  color: var(--ink-soft);
  font: 500 var(--fs-md) var(--font-ui);
}
.way a.way-from:hover { color: var(--accent); }
.way-from-chevron { font-size: 1.4em; line-height: 1; margin-top: -0.12em; }
.app:has(.nook-desk) .way:has(.way-from) .way-mark { width: auto; }
.app:has(.nook-desk) .way a.way-from { flex: none; width: calc(15rem + var(--space-6) - 3rem - var(--space-2)); margin-left: 0; padding-left: var(--space-4); }
.app:has(.nook-desk) .way a.way-from > * { flex: none; }
/* Over the open rail the mark starts where the rail's words do, and it
   keeps that place in a project, which has no rail. */
@media (min-width: 761px) {
  .app:has(.nook-desk) .way-mark { padding-left: var(--space-2); }
}

.way-count {
  display: inline-block;
  min-width: 18px;
  margin-left: 5px;
  padding: 0 5px;
  border-radius: var(--radius-pill);
  background: var(--accent);
  color: var(--ink-inverse);
  font: 600 var(--fs-2xs)/18px var(--font-ui);
  text-align: center;
}

/* A figure at the middle of its disc (DiscText.jsx): the line keeps the
   room, unseen, and the figure is drawn over it. */
.disc-text-room { visibility: hidden; }
.disc-text { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; fill: currentColor; pointer-events: none; }
.way-count { position: relative; }
.project-seat-more { position: relative; }

.way-self { position: relative; display: inline-flex; margin-block: calc((var(--way-line) - 26px) / 2); border-radius: 50%; }
.way-self-count { position: absolute; top: -5px; right: -9px; margin: 0; box-shadow: 0 0 0 2px var(--paper); }

/* A member's own page: who they are, then Inbox, Activity or Account,
   one at a time, in the tabs a project's desk uses. */
.you-head { display: flex; align-items: center; gap: var(--space-4); margin-bottom: var(--space-4); }
.you-avatar { width: 56px; height: 56px; font-size: var(--fs-xl); }
.you-name { margin: 0; font: 600 var(--fs-2xl) var(--font-serif); }
.you-affiliation { margin: 2px 0 0; color: var(--ink-soft); font-style: italic; }
/* Six tabs are wider than a phone: they wrap to a second line. */
.you-tabs { flex-wrap: wrap; margin-bottom: var(--space-4); }
.you-who { flex: 1; min-width: 0; }
.way-self .nav-avatar { margin: 0; vertical-align: 0; }
.way-self[aria-current] .nav-avatar { box-shadow: 0 0 0 2px var(--paper), 0 0 0 3px var(--ink-soft); }

@media (max-width: 640px) {
  .way-bar { --way-line: 2.5rem; gap: var(--space-3); }
  .way-mark img { width: 2.5rem; height: 2.5rem; border-radius: 10px; }
  .way-aside { gap: var(--space-3); }
}
/* Where the nook has no room for its rail, the title takes a line of its
   own under Papol and the member. */
@media (max-width: 760px) {
  .app:has(.nook-desk) .way-bar { flex-wrap: wrap; row-gap: var(--space-4); }
  .app:has(.nook-desk) .way { display: contents; }
  .app:has(.nook-desk) .way-mark { flex: 1; width: auto; }
  .app:has(.nook-desk) .way:has(.way-from) .way-mark { flex: none; }
  .app:has(.nook-desk) .way a.way-from { flex: 1; width: auto; padding-left: var(--space-3); }
  .app:has(.nook-desk) #way-slot { order: 1; flex: 1 1 100%; min-width: 0; min-height: 0; }
  .app:has(.nook-desk) #way-slot:empty { display: none; }
  /* The first face stands on the title's left edge: a seat is 44px wide
     round a 28px face. */
  .app:has(.nook-desk) #way-slot > .project-seats { margin-left: calc(-1 * var(--space-2)); }
  /* A project's bar ends in its people, and the tabs follow as near as
     the list follows the tabs. */
  .app:has(.project-page) .way-bar { margin-bottom: var(--space-3); }
  .project-head .project-tabs, .project-head > .project-tabs-row > .project-mark-all { margin-top: 0; }
  #way-slot > .project-title-row { gap: var(--space-1); }
}

/* About, Learn and the Mac app, for a member: at the foot of the page.
   The page is at least the window tall, so a short page leaves the foot on
   the window's bottom edge and a long one carries it down after its end.
   Its line sits level with the feedback button, and the foot itself keeps
   that button off the page's last line. */
.app.has-way:not(.is-project) {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  min-height: 100dvh;
  padding-bottom: 0;
}
.app.has-way:not(.is-project) > .main-content { padding-bottom: 0; }
.way-foot {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0 var(--space-4);
  margin-top: auto;
  padding: var(--space-7) 0 20px;
  font: var(--fs-sm)/30px var(--font-ui);
}
/* On a phone the centred links would run into the button; they start
   from the left edge and leave it the right. */
@media (max-width: 640px) { .way-foot { justify-content: flex-start; } }
.way-foot a { color: var(--ink-faint); text-decoration: none; }
.way-foot a:hover { color: var(--accent); }
/* On a phone the floating button would lie over whatever is being read or
   written in the page's last lines, so there Feedback is the foot's last
   word instead, at the end the button used to keep clear. */
.way-foot-feedback { display: none; }
@media (max-width: 640px) {
  .way-foot .way-foot-feedback {
    display: inline;
    margin-left: auto;
    padding: 0;
    border: 0;
    background: none;
    box-shadow: none;
    color: var(--ink-faint);
    font: inherit;
  }
  .way-foot .way-foot-feedback:hover:not(:disabled) { color: var(--accent); background: none; }
  body:has(.way-foot-feedback) .feedback-button { display: none; }
}

/* ---------- Learn ---------- */

.learn-page {
  display: grid;
  gap: 34px;
}

.learn-section {
  display: grid;
  gap: 14px;
}

.learn-section > h1 {
  color: var(--ink-faint);
  font: 600 var(--fs-sm)/1 var(--font-ui);
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.learn-lesson {
  border-radius: var(--radius-lg);
  box-shadow: 0 2px 8px rgba(var(--shade-rgb), 0.04);
  transition: border-color 0.16s ease, box-shadow 0.16s ease;
}

.learn-lesson:hover {
  border-color: var(--accent-line);
  box-shadow: 0 8px 24px rgba(var(--shade-rgb), 0.1);
}

.learn-lesson-open {
  display: grid;
  width: 100%;
  min-height: 238px;
  grid-template-rows: 1fr auto;
  padding: 0;
  border: 0;
  border-radius: inherit;
  background: var(--card);
  box-shadow: none;
  color: var(--ink);
  text-align: left;
}

.learn-lesson-open:hover { background: var(--card); }
.learn-lesson-open:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; }

.learn-lesson-art {
  display: grid;
  min-height: 152px;
  place-items: center;
  overflow: hidden;
  border-radius: var(--radius-lg) var(--radius-lg) 0 0;
  background: var(--lesson-wash, var(--accent-soft));
}

.learn-lesson-art > svg { width: min(88%, 270px); height: 128px; }
.learn-lesson-footer { display: flex; align-items: center; justify-content: space-between; gap: 20px; padding: 18px 20px 20px; }
.learn-art-animal { --lesson-wash: #f8eadc; --lesson-color: #a85b3f; }
.learn-art-group { --lesson-wash: #e9e5f4; --lesson-color: #66568c; }
.learn-art-send { --lesson-wash: #e1f0ec; --lesson-color: #377a6b; }
.learn-art-board-basics { --lesson-wash: #e7edf7; --lesson-color: #4b668e; }
.learn-lesson-art .art-paper { fill: #fff; stroke: var(--lesson-color, var(--accent)); stroke-width: 2; }
.learn-lesson-art .art-card { fill: #fff; stroke: var(--lesson-color, var(--accent)); stroke-width: 2.5; }
.learn-lesson-art .art-line, .learn-lesson-art .art-detail, .learn-lesson-art .art-spark, .learn-lesson-art .art-arrow { fill: none; stroke: var(--lesson-color, var(--accent)); stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; }
.learn-lesson-art .art-image, .learn-lesson-art .art-dot { fill: var(--lesson-color, var(--accent)); }
.learn-lesson-art .art-highlight { fill: var(--lesson-color, var(--accent)); opacity: 0.18; }
.learn-lesson-art .art-animal { fill: #fff; stroke: var(--lesson-color); stroke-width: 2.5; stroke-linejoin: round; }
.learn-lesson-art .art-booklet-spine, .learn-lesson-art .art-mini-line { fill: none; stroke: var(--lesson-color); stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.learn-lesson-art .art-mini-card { fill: rgba(255, 255, 255, 0.72); stroke: var(--lesson-color); stroke-width: 1.8; }
.learn-lesson-art .art-collection-frame { fill: rgba(255, 255, 255, 0.24); stroke: var(--lesson-color); stroke-width: 2; stroke-dasharray: 5 4; }
/* At night each lesson's wash is its colour, faint, over the card; the
   pages in the pictures stay white, as paper does. */
${inDark([
  ['.learn-lesson-art', '--lesson-wash: color-mix(in srgb, var(--lesson-color, var(--accent)) 16%, var(--card));'],
  ['.learn-art-animal', '--lesson-color: #d98f72;'],
  ['.learn-art-group', '--lesson-color: #a898d0;'],
  ['.learn-art-send', '--lesson-color: #6fbfac;'],
  ['.learn-art-board-basics', '--lesson-color: #8fa9d1;'],
])}

.learn-lesson-open h2 {
  max-width: 19ch;
  font-size: var(--fs-xl);
}

.learn-play {
  width: 42px;
  height: 42px;
  flex: none;
  fill: var(--accent);
}

.learn-play circle { fill: var(--accent); }
.learn-play path { fill: var(--ink-inverse); }

.learn-player-backdrop {
  position: fixed;
  z-index: 110;
  inset: 0;
  display: grid;
  padding: 24px;
  place-items: center;
  background: rgba(17, 24, 34, 0.78);
}

.learn-player {
  position: relative;
  width: min(1040px, 100%);
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.22);
  border-radius: var(--radius-lg);
  background: #000;
  box-shadow: 0 24px 70px rgba(0, 0, 0, 0.42);
}

.learn-player video {
  display: block;
  width: 100%;
  max-height: calc(100vh - 48px);
  aspect-ratio: 16 / 9;
  object-fit: contain;
}

.learn-player-status {
  display: grid;
  min-height: min(72vh, 720px);
  margin: 0;
  padding: 48px;
  place-items: center;
  color: white;
  text-align: center;
}

.learn-player-close {
  position: absolute;
  z-index: 2;
  top: 10px;
  right: 10px;
  width: 38px;
  height: 38px;
  border: 1px solid rgba(255, 255, 255, 0.35);
  border-radius: 50%;
  background: rgba(15, 20, 28, 0.78);
  color: white;
  font: 400 25px/1 var(--font-ui);
}

.learn-player-close:hover { background: var(--accent); }
.learn-player-close:focus-visible { outline: 2px solid white; outline-offset: 2px; }

.learn-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
}

@media (max-width: 600px) {
  .learn-grid {
    grid-template-columns: 1fr;
  }
  .learn-lesson-open { min-height: 220px; }
  .learn-lesson-art { min-height: 136px; }
  .learn-player-backdrop { padding: 0; }
  .learn-player { border: 0; border-radius: 0; }
}

.feedback-list {
  list-style: none;
  padding: 0;
  margin: 0;
}

.feedback-item {
  padding: 12px 0;
  border-top: 1px solid var(--line);
}

.feedback-item.resolved {
  opacity: 0.55;
}

.feedback-head {
  margin: 0 0 4px;
  overflow-wrap: anywhere;
  font-size: var(--fs-sm);
  color: var(--ink-faint);
}

.feedback-content {
  margin: 0 0 6px;
  white-space: pre-wrap;
}

.feedback-context {
  margin: 0 0 6px;
  overflow-wrap: anywhere;
  font-size: var(--fs-sm);
  color: var(--ink-faint);
}

.feedback-context p {
  margin: 0 0 2px;
}

.feedback-context summary {
  cursor: pointer;
}

.feedback-context ol {
  margin: 4px 0 0;
  padding: 0;
  list-style: none;
  font-variant-numeric: tabular-nums;
}

.feedback-step {
  display: grid;
  grid-template-columns: 5.5em 1fr;
}

.feedback-step.failed {
  color: var(--red);
}

.admin-email-actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-bottom: var(--space-4);
}

.sent-email-subject {
  font-weight: 600;
  text-align: left;
}

.sent-email-detail {
  margin-top: var(--space-2);
  padding: var(--space-3);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--card);
}

/* Email waiting to be sent, on the admin page: a block for each time it
   goes, and a row for each email under it. */
.pending-group {
  margin: 0 0 var(--space-4);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--card);
  overflow: hidden;
}

.pending-group-head {
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
  margin: 0;
  padding: var(--space-2) var(--space-3);
  background: var(--paper-sunken);
  border-bottom: 1px solid var(--line);
  font-family: var(--font-ui);
  font-size: var(--fs-sm);
  color: var(--ink-soft);
}

.pending-group-head strong { color: var(--ink); }
.pending-count { margin-left: auto; color: var(--ink-faint); font-variant-numeric: tabular-nums; }

.pending-list { list-style: none; margin: 0; padding: 0; }
.pending-item { padding: var(--space-2) var(--space-3); }
.pending-item + .pending-item { border-top: 1px solid var(--line); }

.pending-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 9.5em 8.5em;
  align-items: center;
  gap: var(--space-3);
}

.pending-what { min-width: 0; }
.pending-what .sent-email-subject { display: block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.pending-to {
  margin: 2px 0 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-ui);
  font-size: var(--fs-sm);
  color: var(--ink-faint);
}

.pending-kind {
  padding: 1px 8px;
  border: 1px solid var(--line);
  border-radius: 999px;
  font-family: var(--font-ui);
  font-size: var(--fs-xs);
  color: var(--ink-soft);
  white-space: nowrap;
  justify-self: start;
}

.pending-aside {
  text-align: right;
  font-family: var(--font-ui);
  font-size: var(--fs-sm);
  color: var(--ink-faint);
  white-space: nowrap;
}

.pending-item .sent-email-detail { margin-bottom: var(--space-1); background: var(--paper-sunken); }

@media (max-width: 640px) {
  .pending-row { grid-template-columns: minmax(0, 1fr) auto; }
  .pending-aside { grid-column: 1 / -1; text-align: left; }
}

/* An HTML email is drawn on the white its sender assumed. */
.sent-email-html {
  display: block;
  width: 100%;
  min-height: 360px;
  border: 0;
  background: #fff;
}

.notice-banner {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
  flex-wrap: wrap;
  padding: 8px 16px;
  background: var(--gold-soft);
  color: var(--gold-ink);
  border-bottom: 1px solid var(--gold-line);
  font-family: var(--font-ui);
  font-size: var(--fs-sm);
}

.macos-download-banner {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  min-height: 42px;
  padding: 7px 44px 7px 16px;
  position: relative;
  background: var(--accent-band);
  color: var(--accent-band-ink);
  font-family: var(--font-ui);
  font-size: var(--fs-sm);
}

.macos-download-banner a {
  color: inherit;
  font-weight: 600;
  text-underline-offset: 2px;
}

.macos-download-banner-dismiss {
  position: absolute;
  right: 12px;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  color: inherit;
  font-size: 1.5rem;
  font-weight: 400;
}

.macos-download-banner-dismiss:hover {
  background: color-mix(in srgb, var(--accent-band-ink) 18%, transparent);
}

${compatibilityStyles}

${macHandoffStyles}

.notice-banner-actions {
  display: inline-flex;
  align-items: center;
  gap: 14px;
  white-space: nowrap;
}

.notice-banner-button {
  border: 1px solid var(--gold-ink);
  border-radius: var(--radius-pill);
  background: transparent;
  color: var(--gold-ink);
  padding: 3px 14px;
  font-size: var(--fs-sm);
  box-shadow: none;
  text-decoration: none;
  cursor: pointer;
}

.notice-banner-button:hover {
  background: var(--gold-ink);
  color: var(--ink-inverse);
}

.notice-banner-link {
  color: var(--gold-ink);
  font-size: var(--fs-sm);
  text-decoration: underline;
}

.topnav .spacer {
  flex: 1;
}

.topnav .whoami {
  color: var(--ink-faint);
  font-size: var(--fs-md);
  font-style: italic;
}

.topnav .whoami-link {
  font-style: normal;
  color: var(--accent);
  text-decoration: none;
}

.topnav .whoami-link:hover, .topnav .whoami-link.active {
  color: var(--ink);
}

.nav-avatar {
  width: 26px;
  height: 26px;
  /* inline so the profile link keeps its text baseline (aligning with the
     rest of the row) while the avatar hangs centered beside the name */
  vertical-align: middle;
  font-size: var(--fs-xs);
  margin-right: 7px;
}

/* ---------- Generic ---------- */

.panel {
  padding: 24px;
  margin-bottom: 20px;
}

/* Revealed by the button beside "Save profile", so it needs a rule of its
   own to read as a second thing in the block rather than more of the
   first. */
.password-change {
  margin-top: 18px;
  padding-top: 18px;
  border-top: 1px solid var(--line);
}

/* The one panel a user can do something irreversible in. It is marked
   by its edge rather than a wash of colour: the page is otherwise white
   panels, and a red one would read as an error the user must fix. */
.panel-danger {
  border-color: var(--red-line);
}

.panel-danger .panel-title {
  color: var(--red);
}

.panel-title {
  font-size: var(--fs-xl);
  margin-bottom: 14px;
}

.main-content {
  display: grid;
  /* Room for the floating feedback button, so it never sits on the last
     line of a page scrolled to its end. */
  padding-bottom: 64px;
  /* minmax(0, …) so a wide child (long nowrap text, etc.) can't blow the
     track past the viewport on narrow screens */
  grid-template-columns: minmax(0, 1fr);
  gap: 20px;
}

button.full-width {
  width: 100%;
}

.hint-anchor {
  position: relative;
  display: inline-block;
}

.hint-pop {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  z-index: 40;
  width: max-content;
  max-width: 260px;
  background: var(--gold-soft);
  color: var(--gold-ink);
  border: 1px solid var(--gold-line);
  border-radius: var(--radius);
  box-shadow: 0 3px 10px rgba(var(--shade-rgb), 0.15);
  padding: 8px 12px;
  font-size: var(--fs-sm);
  line-height: 1.5;
}

/* Popups anchored at a row's right edge open leftward to stay in view */
.success {
  background: var(--green-soft);
  color: var(--green-ink);
  border: 1px solid var(--green-line);
  padding: 10px 14px;
  border-radius: var(--radius);
  margin-bottom: 16px;
  font-size: var(--fs-md);
}

.profile-email {
  color: var(--ink-soft);
  font-size: var(--fs-md);
  margin-bottom: 18px;
}

/* ---------- Forms ---------- */

.form-group {
  margin-bottom: 16px;
}

.form-group label,
.form-group .form-label {
  display: block;
  margin-bottom: 4px;
  font-size: var(--fs-sm);
  color: var(--ink-soft);
  font-variant: small-caps;
  letter-spacing: 0.04em;
}

.form-row {
  display: grid;
  grid-template-columns: 1fr 120px;
  gap: 16px;
}

.form-actions { margin-top: 16px; }

.pdf-row {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
}

/* The pair reads as one choice, so both boxes are the same size: one
   width for both, and an explicit line-height so the anchor and the button
   do not render at two different heights. Secondary controls in a form,
   so they take the small-button step of the scale rather than body size. */
.pdf-row .button,
.pdf-row button {
  flex: 0 0 auto;
  width: 7.5rem;
  padding: calc(6px + var(--cap-room, 0px)) 12px;
  font-size: var(--fs-xs);
  line-height: 1.5;
  text-align: center;
}

/* A field's label and its trailing options on one line, each centred on
   it: the label's own gap to the field is the row's, so nothing in the
   row is pushed off the line by it. */
.field-label-row {
  display: flex;
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-start;
  gap: 2px 16px;
  margin-bottom: 4px;
}

/* On a narrow page the options go under the label, never past the edge. */
.field-label-row > label:first-child { flex: none; }

.form-group .field-label-row > label { margin-bottom: 0; }

.field-label-row .checkbox-row.inline {
  display: inline-flex;
  align-items: center;
  flex: none;
  margin-left: 0;
}

/* The box is centred on its words' capitals, and the words on the label's,
   not on the font's line box, which sits them a pixel or two high. */
@supports (text-box: trim-both cap alphabetic) {
  .field-label-row > label:first-child,
  .field-label-row .checkbox-row.inline > span { text-box: trim-both cap alphabetic; }
  /* The room the trimmed lines gave up, in whole pixels. */
  .field-label-row { padding-block: 4px; }
}

/* The Download button of a paper whose file is withheld: in its place,
   greyed, answering no press; its title says why. */
.glyph-action.is-forbidden,
.glyph-action.is-forbidden:hover {
  opacity: 0.4;
  cursor: not-allowed;
  background: transparent;
  box-shadow: none;
}

/* A choice made for good: still shown, ticked, and no longer offered. */
.checkbox-row.is-locked,
.checkbox-row.is-locked:hover {
  color: var(--ink-faint);
  opacity: 0.6;
  cursor: not-allowed;
}
.checkbox-row.is-locked input[type='checkbox'] { cursor: not-allowed; }

.switch-toggle {
  padding: 2px;
  border-radius: var(--radius-pill);
  line-height: 0;
}

.switch-text {
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  line-height: 1;
  white-space: nowrap;
}

.switch-toggle.on .switch-text {
  color: var(--ink-inverse);
}

.switch-toggle.off .switch-text {
  color: var(--ink-soft);
}

.switch-toggle:hover:not(:disabled) {
  border: none;
  background: none;
  box-shadow: 0 0 0 3px var(--accent-soft);
}

.switch {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 22px;
  padding: 0 6px 0 4px;
  border-radius: var(--radius-pill);
  transition: background 0.15s;
}

/* Knob left + label right when hidden; label left + knob right when shown */
.switch-toggle.on .switch {
  padding: 0 4px 0 8px;
}

.switch-toggle.on .switch-knob {
  order: 2;
}

.switch-toggle.on .switch {
  background: var(--accent);
}

.switch-toggle.off .switch {
  background: var(--fill);
}

.switch-toggle.off:hover .switch {
  background: var(--fill-strong);
}

.switch-knob {
  width: 16px;
  height: 16px;
  flex-shrink: 0;
  border-radius: 50%;
  background: var(--ink-inverse);
  box-shadow: 0 1px 2px rgba(var(--shade-rgb), 0.3);
}

/* Text-less variant: fixed track, knob slides between the ends */
.switch-toggle .switch.bare {
  width: 40px;
  padding: 0;
  position: relative;
}

.switch-toggle .switch.bare .switch-knob {
  position: absolute;
  top: 3px;
  transition: left 0.15s;
}

.switch-toggle.on .switch.bare .switch-knob {
  left: 21px;
}

.switch-toggle.off .switch.bare .switch-knob {
  left: 3px;
}

/* ---------- Auth ---------- */

.auth-page {
  display: flex;
  justify-content: center;
  padding-top: 6vh;
}

.auth-card {
  padding: 32px 28px;
  width: 100%;
  max-width: 400px;
}

.auth-card h2 {
  margin-bottom: 20px;
}

.auth-switch {
  margin-top: 18px;
  font-size: var(--fs-md);
  color: var(--ink-soft);
  text-align: center;
}

/* ---------- Space ---------- */

.nook-header {
  margin-bottom: 20px;
}

.nook-header h2 {
  font-size: var(--fs-2xl);
}

.nook-subtitle {
  color: var(--ink-faint);
  font-size: var(--fs-md);
  font-style: italic;
}

.nook-email {
  font-size: var(--fs-sm);
}

.nook-email a {
  color: var(--ink-faint);
}

.nook-email a:hover {
  color: var(--accent);
}

/* Checkbox and its label sit on one baseline, with the explanation
   indented under the label text. The first selector matches the
   .form-group label rule's specificity so the small-caps field-label
   styling is undone here. (No backticks in this sheet — it lives in a
   JS template literal.) */
.form-group label.checkbox-row,
.checkbox-row {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 8px;
  align-items: start;
  font-variant: normal;
  letter-spacing: normal;
  color: var(--ink);
  cursor: pointer;
}

/* The uploader's say over whether anyone may download the PDF: a
   checkbox on the upload form and in the paper's edit form; and the line
   everyone else reads there. */
.pdf-row + .no-download-note { margin-top: 10px; }
.no-download-note {
  margin-bottom: 0;
  font-size: var(--fs-sm);
  color: var(--ink-soft);
}

.checkbox-row input[type='checkbox'] {
  width: 15px;
  height: 15px;
  margin-top: 3px;
  accent-color: var(--accent);
}

/* ---------- Upload ---------- */

.upload-review-mode > .back-button,
.upload-review-mode > .shelf-manager,
.upload-review-mode > .paper-list {
  display: none;
}

.upload-review-mode .nook-header-row { display: block; }
.upload-review-mode .nook-header-row > .nook-avatar,
.upload-review-mode .nook-header-row > .nook-profile-copy,
.upload-review-mode .nook-header-actions > .new-board-button { display: none; }
.upload-review-mode .nook-header-actions { display: block; width: 100%; margin: 0; }

.upload-review-mode .paper-form {
  padding: 18px;
}

.paper-metadata-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}

.paper-metadata-heading h3 { margin: 0; }

/* One line under the heading while the PDF is read (the wait itself), and
   the same line when it could not be: the form is open either way, and
   nothing about the reading is worth a banner. */
.metadata-reading {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 2px 7px;
  margin: 8px 0 10px;
  color: var(--ink-faint);
  font-family: var(--font-ui);
  font-size: var(--fs-sm);
}

/* Its way out stays whole, on a line of its own when the page is narrow. */
.metadata-reading > * { min-width: 0; max-width: 100%; }
.metadata-reading > .link-button { flex: none; }

/* Under that line when a paper's shared details are edited. */
.metadata-shared-warning { margin-top: 12px; }

/* The version Papol already holds of the work, and the choice between it
   and this PDF, on the same line as the reading's. */
.metadata-reading.known-version { flex-wrap: wrap; }
.metadata-reading.known-version input[type='radio'] { margin: 0; accent-color: var(--accent); }

/* The published paper an author's copy was matched to, and the button
   that fills the form with its details (or takes them back). */
.metadata-reading.published-version { flex-wrap: wrap; gap: 6px 10px; margin-bottom: 8px; }
.metadata-reading.published-version .published-fill { padding: 4px 12px; font-size: var(--fs-sm); }

/* What the edit form's "Extract metadata from PDF" found: each field it
   would change, from what is there to what was found, ticked to be used.
   Nothing is written into the form until the user says which. */
.metadata-found {
  margin: 0 0 16px;
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--paper-sunken);
  font-family: var(--font-ui);
  font-size: var(--fs-sm);
}
.metadata-found p { margin: 0 0 8px; }
.metadata-found-note { color: var(--ink-faint); }
.metadata-found-sources { display: flex; flex-wrap: wrap; gap: 4px 16px; margin-bottom: 8px; }
.metadata-found-sources input[type='radio'] { margin: 0; accent-color: var(--accent); }
.metadata-found-list { list-style: none; margin: 0 0 10px; padding: 0; }
.metadata-found-list li + li { margin-top: 4px; }
.metadata-found-list .checkbox-row { display: flex; align-items: baseline; gap: 8px; }
.metadata-found-list input[type='checkbox'] { margin: 0; flex: none; align-self: center; accent-color: var(--accent); }
.metadata-found-field { flex: none; width: 4.5em; color: var(--ink-faint); }
.metadata-found-change { min-width: 0; overflow-wrap: anywhere; }
.metadata-found-change del { color: var(--ink-faint); }
.metadata-found-change ins { text-decoration: none; font-weight: 600; }
.metadata-found-empty { color: var(--ink-faint); font-style: italic; }
.metadata-found .form-actions { margin-top: 0; justify-content: flex-start; }

.upload-review-form .form-group {
  margin-bottom: 12px;
}

.upload-review-form .form-group > label,
.upload-review-form .field-label-row {
  margin-bottom: 3px;
}

.upload-review-form .form-group input,
.upload-review-form .form-group textarea,
.upload-review-form .form-group .papol-select > button.papol-select-field {
  padding: 7px 9px;
}

.upload-review-form .form-group .papol-select { width: 100%; }

.upload-review-form .tag-editor-card,
.upload-review-form .upload-private-card {
  padding: 6px;
}

.upload-review-form .tag-editor {
  min-height: 36px;
}

.upload-review-form .form-actions {
  margin-top: 12px;
}

.dropzone {
  border: 1px dashed var(--ink-faint);
  border-radius: var(--radius);
  padding: 32px 20px;
  text-align: center;
  cursor: pointer;
  transition: all 0.15s;
  background: var(--card);
  margin-bottom: 20px;
}

.dropzone:hover, .dropzone.dragging {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.dropzone p {
  color: var(--ink-soft);
}

/* The upload's wait, where the drop went (docs/waiting.md). */
.dropzone .wait-progress {
  max-width: 360px;
  margin: 0 auto;
  text-align: left;
}

${fileDropStyles}

/* A sync that did not finish, said where the user is (SyncAttention). */
.sync-attention {
  position: fixed;
  z-index: 1000;
  left: 16px;
  bottom: 16px;
  display: grid;
  gap: 6px;
  width: min(340px, calc(100vw - 32px));
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-left: 3px solid var(--red);
  border-radius: var(--radius);
  background: var(--card);
  box-shadow: 0 8px 24px rgba(var(--shade-rgb), .18);
  font: var(--fs-sm) var(--font-ui);
}
.sync-attention p { margin: 0; color: var(--ink-soft); line-height: 1.4; }
.sync-attention-actions { display: flex; align-items: center; gap: 8px; margin-top: 4px; }
.sync-attention-close { margin-left: auto; border: 0; background: none; color: var(--ink-soft); font-size: var(--fs-lg); line-height: 1; cursor: pointer; }

.upload-section.compact { flex: 1 1 240px; min-width: 180px; }
.upload-section.compact .dropzone { display: grid; place-items: center; min-height: 48px; margin: 0; padding: 8px 12px; }
.upload-section.compact .dropzone p { margin: 0; font-family: var(--font-ui); font-size: var(--fs-xs); line-height: 1.35; }
.upload-section.compact .error { position: absolute; z-index: 10; width: min(360px, 100%); margin-top: 6px; }

/* A folder from an agent (FolderImport): the prompt to hand over, then
   the folder's review, one quiet row per paper. */
.dropzone .add-folder { white-space: nowrap; }
.dropzone .add-folder-link { font-family: inherit; line-height: inherit; vertical-align: baseline; }
.folder-agent-hint { margin: 10px 0 0; font-size: var(--fs-sm); color: var(--ink-soft); }
.folder-agent-hint summary { cursor: pointer; }
.folder-agent-hint .folder-import-instructions { margin: 8px 0 0; }
.folder-import h3 { margin: 0; }
.folder-import > .kicker { margin: 8px 0 4px; }
.folder-import-instructions {
  margin: 0 0 16px;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--paper-sunken);
  font: var(--fs-sm)/1.5 var(--font-mono);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.folder-rows { list-style: none; margin: 14px 0; padding: 0; border-top: 1px solid var(--line); }
.folder-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: start;
  gap: 10px;
  padding: 9px 0;
  border-bottom: 1px solid var(--line);
}
.folder-row > input[type='checkbox'] { margin-top: 5px; accent-color: var(--accent); }
.folder-row.left-out .folder-row-body { opacity: .55; }
.folder-row-body { display: grid; gap: 2px; min-width: 0; }
.folder-row-title { font-family: var(--font-serif); font-size: var(--fs-md); color: var(--ink); }
input.folder-row-title { width: 100%; padding: 2px 4px; margin-left: -5px; border: 1px solid transparent; border-radius: var(--radius); background: transparent; }
input.folder-row-title:hover, input.folder-row-title:focus { border-color: var(--line); background: var(--card); }
/* What the PDF was read for, under its title: authors on a line, then
   journal, year and DOI, each a field that looks like text until it is
   pointed at. */
.folder-row-fields { display: grid; grid-template-columns: minmax(0, 18em) 4.5em minmax(0, 1fr); gap: 0 6px; margin-left: -5px; }
.folder-row-field { min-width: 0; padding: 1px 4px; border: 1px solid transparent; border-radius: var(--radius); background: transparent; color: var(--ink-soft); font: var(--fs-sm) var(--font-ui); }
.folder-row-field.authors { grid-column: 1 / -1; }
.folder-row-field:hover, .folder-row-field:focus { border-color: var(--line); background: var(--card); }
.folder-row-field::placeholder { color: var(--ink-faint); font-style: italic; }
.folder-row-details { color: var(--ink-soft); font: var(--fs-sm) var(--font-ui); overflow-wrap: anywhere; }
.folder-row-unread { color: var(--ink-soft); font: var(--fs-xs) var(--font-ui); }
.folder-row-meta { color: var(--ink-faint); font: var(--fs-xs) var(--font-ui); overflow-wrap: anywhere; }
/* Why the paper matters, from the manifest: its name, then the line,
   a field like the details above it while the review is open. */
.folder-row-why { display: flex; align-items: baseline; gap: 6px; color: var(--ink-soft); font: var(--fs-sm) var(--font-ui); }
.folder-row-why-label { flex: none; color: var(--ink-faint); font-size: var(--fs-xs); }
.folder-row-why .folder-row-field { flex: 1; }
textarea.folder-row-field { min-height: 0; resize: none; field-sizing: content; line-height: 1.4; }
.folder-row-known { margin-top: 2px; font: var(--fs-xs) var(--font-ui); color: var(--ink-soft); }
.folder-row-status { color: var(--ink-faint); font: var(--fs-xs) var(--font-ui); white-space: nowrap; text-align: right; padding-top: 4px; }
.folder-row-status.trouble { color: var(--red); white-space: normal; max-width: 180px; }
@media (max-width: 640px) {
  .folder-row { grid-template-columns: auto minmax(0, 1fr); }
  .folder-row-status { grid-column: 2; text-align: left; padding-top: 0; }
  .folder-row-fields { grid-template-columns: minmax(0, 1fr) 4.5em; }
  .folder-row-field.doi { grid-column: 1 / -1; }
}

/* ---------- Paper list ---------- */
.tag-editor { display: flex; gap: .5rem; align-items: center; flex-wrap: wrap; }
.tag-chip { padding: 4px 10px;}
.tag-chip.selected { background: var(--accent); border-color: var(--accent); color: var(--ink-inverse); }
.paper-browser { margin: -24px -24px 0; border-bottom: 1px solid var(--line); background: color-mix(in srgb, var(--paper-sunken) 55%, var(--card)); font-family: var(--font-ui); }
.paper-browser-toggle { display: grid; grid-template-columns: max-content minmax(0, 1fr) 16px; align-items: center; gap: 10px; width: 100%; padding: 9px 24px;border-radius: 0;color: var(--ink-soft); text-align: left; }
.paper-browser-toggle:hover, .paper-browser-toggle:focus-visible { background: color-mix(in srgb, var(--accent-soft) 45%, transparent); color: var(--ink); }
.paper-browser-title { display: inline-flex; align-items: center; gap: 7px; color: var(--ink); font-size: var(--fs-sm); font-weight: 650; white-space: nowrap; }
.paper-browser-dot { flex: none; width: 7px; }
.paper-browser-dot::before { content: ''; display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: currentColor; vertical-align: middle; }
@supports (height: 1cap) { .paper-browser-dot::before { vertical-align: baseline; margin-top: -7px; translate: 0 calc(3.5px - .5cap); } }
.paper-browser-summary { overflow: hidden; color: var(--ink-faint); font-size: var(--fs-xs); text-overflow: ellipsis; white-space: nowrap; }
.paper-browser-toggle svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.7; transition: transform .15s ease; }
.paper-browser.open .paper-browser-toggle svg { transform: rotate(180deg); }
.paper-search-tools { align-items: stretch; flex-direction: column; gap: 8px; margin: 0; padding: 4px 24px 14px; font-family: var(--font-ui); }
.paper-list { transition: border-color .15s ease, background .15s ease; }
.paper-list.shelf-view { border-color: color-mix(in srgb, var(--active-shelf-color) 38%, var(--line)); background: color-mix(in srgb, var(--active-shelf-color) 7%, var(--card)); }
.shelf-filter { width: auto; margin: 0; padding: 4px 0 8px; }
.shelf-filter-case { display: flex; align-items: flex-end; gap: 5px; padding: 0; overflow-x: auto; overflow-y: hidden; scrollbar-width: none; }
.shelf-filter-case::-webkit-scrollbar { display: none; }
.shelf-filter-cubby { --cubby-color: var(--shelf-color, var(--ink-soft)); position: relative; display: inline-flex; flex: 0 0 auto; align-items: center; gap: 9px; min-width: 132px; margin-bottom: -1px; padding: 6px 10px 7px 8px; border: 1px solid var(--line); border-bottom-color: var(--line); border-radius: var(--radius) var(--radius) 0 0; background: color-mix(in srgb, var(--card) 82%, var(--paper-sunken)); box-shadow: 0 -1px 2px rgba(34, 43, 54, .04); color: var(--ink-soft); font-size: var(--fs-xs); text-align: left; transition: background .12s ease, border-color .12s ease, color .12s ease, transform .12s ease; }
.shelf-filter-cubby::before { content: ''; position: absolute; top: -1px; right: -1px; left: -1px; height: 2px; border-radius: var(--radius) var(--radius) 0 0; background: color-mix(in srgb, var(--cubby-color) 55%, var(--line)); }
.shelf-filter-cubby:hover, .shelf-filter-cubby:focus-visible { border-color: color-mix(in srgb, var(--cubby-color) 28%, var(--line)); background: var(--card); color: var(--ink); }
.shelf-filter-cubby.selected { padding-top: 7px; border-color: color-mix(in srgb, var(--cubby-color) 48%, var(--line)); border-bottom-color: var(--card); background: var(--card); box-shadow: 0 -2px 5px rgba(34, 43, 54, .07); color: var(--ink); }
.shelf-filter-cubby.selected::before { height: 3px; background: var(--cubby-color); }
.shelf-filter-spine { position: relative; width: 15px; height: 25px; flex: none; border-radius: 2px 1px 1px 2px; background: var(--cubby-color); box-shadow: inset 2px 0 rgba(255,255,255,.22), inset -1px 0 rgba(var(--shade-rgb), .12); }
.shelf-filter-spine > span { position: absolute; right: 2px; left: 3px; height: 1px; background: rgba(255,255,255,.58); }
.shelf-filter-spine > span:nth-child(1) { top: 5px; }
.shelf-filter-spine > span:nth-child(2) { top: 8px; }
.shelf-filter-spine > span:nth-child(3) { bottom: 4px; }
.shelf-filter-copy { display: grid; min-width: 0; gap: 1px; }
.shelf-filter-name { max-width: 128px; overflow: hidden; color: var(--ink); font-weight: 650; letter-spacing: .01em; line-height: 1.2; text-overflow: ellipsis; white-space: nowrap; }
.shelf-filter-meta { display: flex; align-items: center; gap: 4px; color: var(--ink-faint); font-size: 9px; font-variant-numeric: tabular-nums; line-height: 1.25; white-space: nowrap; }
.shelf-filter-visibility { display: inline-flex; align-items: center; gap: 2px; }
.shelf-filter-visibility svg { width: 10px; height: 10px; fill: none; stroke: currentColor; stroke-width: 1.25; stroke-linecap: round; stroke-linejoin: round; }
.shelf-filter-cubby.selected .shelf-filter-meta { color: color-mix(in srgb, var(--cubby-color) 60%, var(--ink-soft)); }
.shelf-filter-x { position: relative; display: block; width: 17px; height: 17px; flex: none; margin-left: 2px; border-radius: 50%; background: color-mix(in srgb, var(--cubby-color) 12%, var(--paper-sunken)); color: var(--ink-faint); }
.shelf-filter-x::before, .shelf-filter-x::after { content: ''; position: absolute; top: 50%; left: 50%; width: 7px; height: 1px; border-radius: 1px; background: currentColor; transform-origin: center; }
.shelf-filter-x::before { transform: translate(-50%, -50%) rotate(45deg); }
.shelf-filter-x::after { transform: translate(-50%, -50%) rotate(-45deg); }
.shelf-filter-cubby:hover .shelf-filter-x, .shelf-filter-cubby:focus-visible .shelf-filter-x { background: color-mix(in srgb, var(--cubby-color) 20%, var(--paper)); color: var(--ink); }
.search-tag-filters { display: flex; justify-content: flex-start; align-items: center; gap: 6px; flex-wrap: wrap; width: 100%; }
.search-tag-filters .tag-chip { padding: 3px 9px; font-size: var(--fs-xs); }
.library-search-tools { align-items: stretch; flex-direction: column; gap: 8px; }
.library-user-filters { display: flex; justify-content: flex-start; align-self: flex-start; width: 100%; gap: 6px; overflow-x: auto; padding-bottom: 10px; text-align: left; }
.library-user-filters { scrollbar-width: thin; scrollbar-color: color-mix(in srgb, var(--line-strong) 45%, transparent) transparent; }
.library-user-filters::-webkit-scrollbar { height: 1px; }
.library-user-filters::-webkit-scrollbar-track { background: transparent; }
.library-user-filters::-webkit-scrollbar-thumb { background: color-mix(in srgb, var(--line-strong) 45%, transparent); border-radius: var(--radius-pill); }
.user-filter { justify-content: flex-start; flex: none; gap: 5px; padding: 3px 8px;font-family: var(--font-ui); font-size: var(--fs-xs); text-align: left; white-space: nowrap; }
.user-filter.selected { background: var(--accent); border-color: var(--accent); color: var(--ink-inverse); }
.user-filter-avatar { width: 20px; height: 20px; }
.avatar-initial.user-filter-avatar { font-size: var(--fs-2xs); line-height: 1; }
.library-search-line { display: flex; align-items: center; gap: 12px; width: 100%; }
.library-search-line > input { flex: 1 1 auto; min-width: 0; }
.library-search-line .sort-control { flex: none; }
.paper-tags { margin: 0 0 14px; }
.tag-editor-card,
.upload-private-card { padding: 8px 12px; background: var(--accent-soft); border-radius: var(--radius); }
.upload-private-field > label { color: var(--accent); }
.upload-shelf-select { position: relative; padding: 6px; border-radius: var(--radius); background: var(--accent-soft); }
/* Why it matters: a plain field on the private tint. */
.upload-thought input { background: var(--card); }
/* The shelf and the tags share a row: the shelf's name is short, the tags take the rest. */
.upload-shelf-tags { grid-template-columns: minmax(200px, 1fr) 2fr; align-items: start; }
.tag-picker { position: relative; font-family: var(--font-ui); }
.tag-editor { min-height: 34px; padding: 2px 6px; gap: 5px; background: var(--card); border: 1px solid var(--accent-line); border-radius: var(--radius); }
.tag-editor:focus-within { border-color: var(--accent); box-shadow: 0 0 0 1px var(--accent); }
.tag-editor .tag-chip { border: 1px solid var(--accent-line); background: var(--card); color: var(--accent-strong); padding: 2px 7px; font-family: var(--font-ui); font-size: var(--fs-sm);}
.tag-editor .tag-chip:hover { border-color: var(--red); color: var(--red); }
.tag-editor .hint-field { flex: 1 1 10rem; min-width: 8rem; font-size: var(--fs-sm); }
.tag-editor .tag-input { padding: 3px 2px; font-size: inherit; }
.tag-editor .tag-input:focus { outline: 0; box-shadow: none; }
.tag-dropdown { position: absolute; z-index: 20; top: calc(100% + 3px); left: 0; right: 0; overflow: hidden; padding: 3px; border-color: var(--accent-line); font-family: var(--font-ui); }
.tag-dropdown-label { padding: 4px 8px 2px; color: var(--ink-faint); font-size: var(--fs-2xs); font-weight: 600; letter-spacing: .06em; text-transform: uppercase; }
.tag-dropdown button { display: flex; width: 100%; gap: 7px; align-items: center;border-radius: var(--radius);text-align: left; padding: 6px 8px; font-size: var(--fs-sm); --cap-room: 0px; }
.tag-dropdown button:hover, .tag-dropdown button:focus { background: var(--paper-sunken); }
.tag-option-mark { color: var(--ink-faint); font-weight: 600; }
.tag-option-hint { margin-left: auto; color: var(--ink-faint); font-size: var(--fs-xs); opacity: 0; }
.tag-dropdown button:hover .tag-option-hint, .tag-dropdown button:focus .tag-option-hint { opacity: 1; }
.tag-create-option { margin-top: 4px; border-top: 1px solid var(--line) !important; border-radius: 0 0 3px 3px !important; color: var(--accent-strong); }
.tag-create-mark { display: grid; place-items: center; width: 19px; height: 19px; border: 1px solid currentColor; border-radius: 50%; font-weight: 600; line-height: 1; }
.tag-empty { display: block; padding: 10px; color: var(--ink-faint); }

.nook-title-row { display: flex; align-items: center; gap: 7px; }
.manage-nook-gear { display: grid; place-items: center; width: 28px; height: 28px; padding: 0; border-color: transparent; border-radius: 50%; background: transparent; box-shadow: none; color: var(--ink-faint); }
.manage-nook-gear:hover, .manage-nook-gear:focus-visible { border-color: var(--line); background: var(--paper-sunken); color: var(--accent); }
.gear-symbol { display: block; font-family: var(--font-ui); font-size: 18px; font-weight: 400; line-height: 1; }
.shelf-manager-overlay { padding: 20px; }
.shelf-manager.modal-box { width: min(530px, 100%); max-height: min(86vh, 700px); overflow: auto; padding: 14px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--card); font-family: var(--font-ui); }
.shelf-manager-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
.shelf-manager-head h3 { font-size: var(--fs-lg); }
.shelf-manager-head p { margin-top: 2px; color: var(--ink-faint); font-size: var(--fs-xs); }
.nook-manager-error { margin-bottom: 8px; padding: 6px 8px; border: 1px solid var(--red); border-radius: var(--radius); background: var(--red-soft); color: var(--red); font-size: var(--fs-xs); }
.shelf-paper-count { color: var(--ink-faint); font-size: var(--fs-xs); font-variant-numeric: tabular-nums; }
.shelf-manager-close { flex: 0 0 auto; }
.shelf-manager .icon-button svg { display: block; width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.shelf-manager-list { display: grid; gap: 5px; }
/* The shelves are a small table: a line of column names, then a row a
   shelf. Default and Prepare aids are a bare radio and a bare tick under
   their column's name; where the rows stack (below) each wears its name. */
.shelf-manager-cols, .shelf-manager-row { --shelf-cols: 4px minmax(7rem, 1fr) 6.5rem 3.5rem; display: grid; grid-template-columns: var(--shelf-cols); align-items: center; gap: 7px; }
.shelves-ask-aids .shelf-manager-cols, .shelves-ask-aids .shelf-manager-row { --shelf-cols: 4px minmax(7rem, 1fr) 6.5rem 3.5rem 5.5rem; }
.shelf-manager-cols { padding: 0 35px 4px 7px; color: var(--ink-faint); font-size: var(--fs-xs); }
.shelf-manager-cols span:nth-child(n+4) { text-align: center; }
.shelf-manager-row { position: relative; padding: 6px 34px 6px 6px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--paper); }
/* A shelf's colour is its owner's pick, made against a light page; at night
   a dark pick (the navy most shelves start with) would sink into the
   ground, so every mark of a shelf's colour is lifted. */
${inDark([[
  '.desk-dot, .paper-browser-dot, .shelf-current, .shelf-palette button > span, .shelf-filter-spine, .desktop-sidebar-swatch, .desktop-row-swatch, .desk-table td.desk-col-title::before, .bar-marks',
  'filter: brightness(1.55) saturate(0.9);',
]])}
/* A shelf's colour, as the rail's narrow swatch: shown, not set. */
.shelf-swatch { align-self: stretch; width: 4px; border-radius: 2px; }
.shelf-name-block { display: grid; min-width: 0; }
.shelf-name-input { width: 100%; min-width: 0; padding: 2px 2px 3px;border-bottom: 1px solid transparent; border-radius: 0;color: var(--ink); font-size: var(--fs-base); font-weight: 600;}
.shelf-name-input:hover { border-bottom-color: var(--line-strong); }
.shelf-name-input:focus { outline: 0; border-bottom-color: var(--accent); box-shadow: none; }
.shelf-visibility-toggle { justify-self: start; }
.shelf-default { display: inline-flex; justify-self: center; align-items: center; gap: 5px; color: var(--ink-soft); font-size: var(--fs-xs); white-space: nowrap; cursor: pointer; }
.shelf-default input { width: 14px; height: 14px; margin: 0; accent-color: var(--accent); }
.shelf-aids { display: inline-flex; justify-self: center; align-items: center; gap: 5px; color: var(--ink-soft); font-size: var(--fs-xs); white-space: nowrap; cursor: pointer; }
.shelf-aids input { width: 14px; height: 14px; margin: 0; accent-color: var(--accent); }
/* Named by their column while the rows are one line; read out by their
   own labels always. */
.shelf-default span, .shelf-aids span { display: none; }
/* A wider hit than the 14px mark alone. */
.shelf-default, .shelf-aids { min-width: 28px; min-height: 28px; justify-content: center; }
.shelf-delete-button { position: absolute; top: 50%; right: 5px; transform: translateY(-50%); color: var(--ink); }
.shelf-add { margin-top: 9px; font-size: var(--fs-xs); }
.nook-manager-section { margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--line); }
.nook-manager-section.nook-manager-shelves { margin-top: 0; padding-top: 0; border-top: 0; }
.shelf-bar { display: flex; align-items: stretch; padding: 7px 5px; }
.shelf-current { width: 8px; padding: 0; border: 0; border-radius: var(--radius-pill); background: var(--shelf-color); box-shadow: none; opacity: .82; transition: width .12s ease, opacity .12s ease; }
.shelf-current:hover, .shelf-current:focus-visible { width: 10px; opacity: 1; }
.shelf-palette { position: absolute; z-index: 15; top: 5px; right: 15px; min-width: 145px; padding: 4px; font-family: var(--font-ui); }
.shelf-palette button { display: flex; align-items: center; gap: 8px; width: 100%; padding: 5px 7px;color: var(--ink-soft); font-size: var(--fs-xs); text-align: left; --cap-room: 0px; }
.shelf-palette button:hover, .shelf-palette button:focus-visible { background: var(--paper); }
.shelf-palette button.active { color: var(--ink); font-weight: 600; }
.shelf-palette button > span { width: 6px; height: 18px; border-radius: var(--radius-pill); }
/* The shelf a paper is on: the app's own dropdown, as tall as the actions
   beside it and bordered as they are. */
/* In a form the tag box is the one bordered field; what is typed in it has
   no border of its own. */
.form-group .tag-editor .tag-input { padding: 3px 2px; border: 0; background: none; box-shadow: none; }
.paper-shelf-picker { display: inline-flex; align-items: center; gap: 6px; }
.paper-shelf-picker .papol-select { max-width: 13rem; }
.paper-shelf-picker .papol-select > button.papol-select-field { min-height: 34px; padding: 5px 8px 5px 10px; border-color: var(--line-strong); font-family: var(--font-ui); font-size: var(--fs-xs); }

.search-bar {
  margin-bottom: 12px;
  display: flex;
  align-items: center;
  gap: 12px;
}

.search-bar input {
  flex: 1;
}

.sort-control {
  display: flex;
  align-items: center;
  gap: 6px;
  font-family: var(--font-ui);
  font-size: var(--fs-sm);
  color: var(--ink-soft);
  white-space: nowrap;
}

.search-bar input {
  width: 100%;
  padding: 9px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  font-size: var(--fs-base);
  font-family: inherit;
  background: var(--card);
}

.search-bar input:focus {
  outline: none;
  border-color: var(--accent);
}

.paper-list ul {
  list-style: none;
}

.paper-list li {
  /* room on the left for the display bar's lane */
  padding: 10px 8px 10px 26px;
  border-bottom: 1px solid var(--line);
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
}

.paper-item {
  flex: 1;
  min-width: 0;
}

/* Whether a paper is on display, drawn as the row's own left edge.
   That edge already carried this: a hidden row went dashed there. Making
   it the control means one thing says the state and changes it, rather
   than a badge in one corner repeating a border in the other.

   Solid --green is Papol's "public"; dashed --line-strong is a paper
   withheld. Both are the tokens' own values — the bar is a saturated annotation
   on the page, which is exactly the role the base of a family plays.
   4px of paint in a 14px target that runs the row's full height: thin to
   look at, but tall and against the edge, which is the easiest kind of
   thing to hit. */
.bar-anchor {
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 18px;
  display: flex;
}

/* The warning pops from the edge the bar is on. */
.bar-anchor .hint-pop {
  left: 0;
  right: auto;
}

.paper-list li:last-child {
  border-bottom: none;
}

.paper-item h4 {
  font-weight: 600;
}
.paper-list li.nook-board-row { min-height: 66px; isolation: isolate; }
.paper-list li.nook-board-row::before { content: ''; position: absolute; z-index: -1; inset: 0 0 0 18px; background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='10' viewBox='0 0 10 10'%3E%3Ccircle cx='2' cy='2' r='1.05' fill='%237e8794' fill-opacity='.42'/%3E%3C/svg%3E"); background-repeat: repeat; pointer-events: none; }
.board-item-row { display: flex; align-items: center; }
.nook-board-title { font: inherit; letter-spacing: inherit; line-height: inherit; }
.nook-inline-board-create { margin-bottom: 18px; font-family: var(--font-ui); }
.board-create-heading { margin-bottom: 16px; }
.board-create-heading h3 { font-size: var(--fs-xl); }
.board-create-fields { display: grid; grid-template-columns: minmax(0, 1fr) minmax(210px, .65fr); gap: 14px; }
.board-create-fields .form-group { margin-bottom: 0; }
/* One shelf picker, wherever a shelf is being chosen: the accent ring and
   the chevron in the accent, on Papol's dropdown. */
.shelf-select { position: relative; }
.shelf-select .papol-select { width: 100%; }
.shelf-select .papol-select > button.papol-select-field { border-color: var(--accent-line); }
.shelf-select .papol-select > button.papol-select-field:focus-visible, .shelf-select .papol-select.is-open > button.papol-select-field { border-color: var(--accent); }
.shelf-select .papol-select-chevron { stroke: var(--accent); stroke-width: 2; }

.paper-title-link {
  color: inherit;
  text-decoration: none;
}

.paper-title-link:hover {
  color: var(--accent);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.paper-meta {
  font-size: var(--fs-sm);
  color: var(--ink-soft);
  font-style: italic;
}

/* ---------- Grouped papers (Papers tab) ---------- */

.grouped-papers {
  list-style: none;
}

.paper-group {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px 16px;
  padding: 16px 8px;
  border-bottom: 1px solid var(--line);
}

.paper-group-head {
  flex: 1;
  min-width: 240px;
}

.library-board-link {
  color: inherit;
  text-decoration: none;
}

.library-board-link:hover h4 {
  color: var(--accent);
  text-decoration: underline;
  text-underline-offset: 3px;
}

.paper-group:last-child {
  border-bottom: none;
}

.paper-group-head h4 {
  font-weight: 600;
}

.entry-avatar {
  width: 24px;
  height: 24px;
  font-size: var(--fs-xs);
}

/* ---------- Avatars ---------- */

.avatar-img {
  object-fit: cover;
  background: var(--accent-soft);
}

.nook-header-row {
  display: flex;
  align-items: center;
  gap: 14px;
}

.nook-profile-copy { min-width: 0; }
.nook-header-actions { display: flex; flex: 1 1 320px; align-items: flex-start; gap: 8px; min-width: 0; margin-left: auto; }
.new-board-button { display: inline-grid; grid-template-columns: 22px auto; align-items: center; gap: 10px; min-height: 48px; padding: 7px 16px 7px 9px; font-family: var(--font-ui); font-size: var(--fs-md); font-weight: 400; text-align: left; white-space: nowrap; }
.new-board-mark { display: grid; grid-template-columns: repeat(2, 3px); place-content: center; gap: 3px; width: 22px; height: 22px; border: 1px solid var(--accent-line); border-radius: var(--radius); background: var(--paper); }
.new-board-mark i { width: 3px; height: 3px; border-radius: 50%; background: currentColor; }

.nook-avatar {
  width: 48px;
  height: 48px;
  font-size: var(--fs-xl);
}

.avatar-row {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 20px;
}

.profile-avatar {
  width: 64px;
  height: 64px;
  font-size: var(--fs-3xl);
}

.avatar-buttons {
  display: flex;
  align-items: center;
  gap: 12px;
}

.summary-edit {
  margin-left: 10px;
  font-size: var(--fs-xs);
}

.no-papers {
  text-align: center;
  color: var(--ink-faint);
  padding: 20px;
  font-style: italic;
}

.no-papers .link-button {
  margin-top: var(--space-2);
  font-style: normal;
}

.visibility-badge {
  border-color: currentColor;
  margin-left: 8px;
  font-style: normal;
}

.visibility-badge.private {
  color: var(--accent);
  border-color: var(--accent-line);
  background: var(--accent-soft);
}

/* Beside a jacket's heading the chip is centred on the heading's capitals,
   whatever the font: the heading says how tall its capitals are, the chip
   is cut to its own, and it is raised by half the difference. */
@property --row-cap { syntax: '<length>'; inherits: true; initial-value: 0px; }
@supports (text-box: trim-both cap alphabetic) and (height: 1cap) {
  .paper-jacket h4 { --row-cap: 1cap; }
  .paper-jacket h4 .visibility-badge {
    display: inline-block;
    padding-block: 3.5px;
    line-height: 1;
    vertical-align: calc((var(--row-cap) - 1cap) / 2);
  }
  .paper-jacket h4 .visibility-badge > .badge-label { display: block; }
  .paper-jacket h4 span.visibility-badge,
  .paper-jacket h4 .visibility-badge > .badge-label { text-box: trim-both cap alphabetic; }
}

/* A once-only card. It may sit in a kicker heading, so it puts back plain
   text. */
.learn-papol {
  position: absolute;
  z-index: 42;
  top: calc(100% + 12px);
  left: calc(50% + 4px);
  transform: translateX(-50%);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  width: min(270px, calc(100vw - 24px));
  padding: 14px 16px;
  border-color: var(--accent);
  color: var(--ink-soft);
  font: var(--fs-sm) / 1.4 var(--font-ui);
  font-variant: normal;
  letter-spacing: normal;
  text-transform: none;
  text-align: left;
}
.learn-papol::before {
  content: '';
  position: absolute;
  left: calc(50% - 6px);
  top: -7px;
  width: 12px;
  height: 12px;
  border-top: 1px solid var(--accent);
  border-left: 1px solid var(--accent);
  background: var(--card);
  transform: rotate(45deg);
}
/* A card's first line leads by its ink and size, not by weight. */
.learn-papol strong { color: var(--ink); font-size: var(--fs-md); font-weight: 400; }
.learn-papol .learn-papol-kicker { color: var(--accent); font-variant: small-caps; letter-spacing: 0.04em; }
.learn-papol .learn-papol-close {
  align-self: flex-end;
  margin-top: 2px;
  padding: 4px 9px;
  border-color: var(--accent);
  background: var(--accent);
  color: var(--ink-inverse);
}

/* The card saying friends' news is in the Lounge, hung from the way into
   it: the bar's button on the web, kept inside the page's right edge. */
.way-room-anchor { position: relative; display: inline-flex; }
.learn-papol.lounge-tip { left: auto; right: 0; transform: none; width: max-content; max-width: calc(100vw - 24px); }
.learn-papol.lounge-tip::before { left: auto; right: 24px; }
/* The card saying Papol's mark is the way back from a jacket, hung from
   the mark at the bar's left end, its notch under the middle of the mark. */
.way-bar { position: relative; }
.learn-papol.way-tip { left: 0; transform: none; width: max-content; max-width: calc(100vw - 24px); }
.learn-papol.way-tip::before { left: calc(1.5rem - 6px); }
@media (min-width: 761px) {
  .app:has(.nook-desk) .learn-papol.way-tip::before { left: calc(1.5rem + var(--space-2) - 6px); }
}
/* Where the title takes a line of its own under the mark, the card takes
   one too, between them: it still hangs from the mark, and the title it
   would have covered starts under it. */
@media (max-width: 760px) {
  .app:has(.nook-desk) .learn-papol.way-tip { position: relative; top: auto; order: 1; margin-right: auto; }
  .app:has(.nook-desk) .way-bar:has(.way-tip) #way-slot { order: 2; }
}
@media (max-width: 640px) {
  .learn-papol.way-tip::before { left: calc(1.25rem - 6px); }
}

/* The card saying what "Forbid download" is for, hung from its box on the
   upload form. The notch is the anchor's, not the card's, so it stays
   under the box wherever the card has to sit: from the box rightwards
   on a wide form, and back from the label's right end on a narrow one,
   where the box is far along its row. */
.no-download-anchor { position: relative; display: inline-flex; flex: none; }
.form-group .field-label-row .no-download-anchor > label { margin-bottom: 0; }
.learn-papol.no-download-tip { left: -12px; transform: none; width: min(300px, calc(100vw - 24px)); }
.learn-papol.no-download-tip::before { content: none; }
.no-download-anchor:has(.no-download-tip)::after {
  content: '';
  position: absolute;
  z-index: 43;
  left: 1px;
  top: calc(100% + 5px);
  width: 12px;
  height: 12px;
  border-top: 1px solid var(--accent);
  border-left: 1px solid var(--accent);
  background: var(--card);
  transform: rotate(45deg);
}
@media (max-width: 640px) {
  .learn-papol.no-download-tip { left: auto; right: 0; width: min(300px, calc(100vw - 72px)); }
}

/* A field that is kept from others is tinted blue. The blocks below read
   these, and fall back to what the field was before it had a say. */
.vis-private {
  --vis-soft: var(--accent-soft);
  --vis-line: var(--accent-line);
  --vis-ink: var(--accent);
}

/* Neither public nor private: handed to particular people, by a link the
   user can take back. Gold, which is the colour Papol already uses for
   a user's own annotations. */
.visibility-badge.shared {
  color: var(--gold-ink);
  border-color: var(--gold-line);
  background: var(--gold-soft);
}

/* A live link is a state of the paper, so it sits on the page rather than
   inside the share menu, and stays visible for as long as it is true. */
.shared-reading-bar {
  margin: 14px 0 4px;
  padding: 12px 14px;
  border: 1px solid var(--gold-line);
  border-radius: var(--radius);
  background: var(--gold-soft);
}

.shared-reading-head {
  display: flex;
  align-items: baseline;
  gap: 4px;
  flex-wrap: wrap;
}

.shared-reading-head .visibility-badge {
  margin-left: 0;
}

.shared-reading-head p {
  flex: 1 1 260px;
  margin: 0;
  color: var(--ink-soft);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.shared-reading-bar .share-link-row {
  margin-top: 10px;
}

.shared-reading-bar .share-link-row input {
  background: var(--card);
}

.shared-reading-bar .share-revoke {
  flex: none;
  color: var(--red);
}

/* The question a link carrying annotations asks before it is closed. Inside the
   bar rather than over the page: it is a choice between two ordinary
   actions, not a warning about a dangerous one. */
.shared-reading-ask {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--gold-line);
}

.shared-reading-ask p {
  margin: 0 0 9px;
  color: var(--ink);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.shared-reading-ask-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.shared-reading-ask-actions button {
  flex: none;
  padding: calc(5px + var(--cap-room, 0px)) 11px;
}

/* The quiet way out of the question, in the ink the question itself uses. */
.shared-reading-ask-actions .link-button {
  color: var(--ink-soft);
}

/* The one thing to decide when making a link, so it sits between the
   description and the button rather than beside them. */
.share-annotations-choice {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 3px 9px;
  color: var(--ink);
  font-size: var(--fs-xs);
  line-height: 1.35;
  cursor: pointer;
}

.share-annotations-choice input {
  flex: none;
  margin: 0;
}

.share-menu-heading {
  display: block;
  margin: 2px 3px 0;
  color: var(--ink-soft);
  font-size: var(--fs-xs);
  font-weight: 700;
}

/* ---------- Paper detail ---------- */

.back-button {
  margin-bottom: 18px;
  color: var(--accent);
  padding: 0;
  font-size: var(--fs-md);
  text-decoration: none;
  cursor: pointer;
}
.back-button.disabled { pointer-events: none; opacity: .55; }

/* A jacket's way back sits midway between the page header and the panel,
   16px from each: drawn up into the header's 28px bottom margin (.topnav,
   which every page shares) and leaving as much below it. A block, so the
   margins hold; only as wide as its words, so the rest of the row is not
   a link. Both jackets are laid out the same way, plain blocks spaced by
   their own margins (.panel's 20px between panels), so one rule places it
   in each. */
.paper-jacket > .back-button,
.board-jacket > .back-button {
  display: block;
  width: fit-content;
  margin: -12px 0 16px;
}

.back-button:hover {
  text-decoration: underline;
  background: none;
  border: none;
}

.paper-info {
  position: relative;
}

.paper-info h2 {
  font-size: var(--fs-2xl);
  margin-bottom: 0;
}

/* The paper page's title and its controls share a row and centre on each
   other, so the controls sit level with the title whether it runs to one
   line or four. Never wraps: the controls belong in the top-right corner.
   (Distinct from .paper-title-row, the list-row title, which does wrap.) */
/* Spacing belongs to the row, not to the title inside it: the row also
   carries the display toggle and the delete button, and a margin on the
   h2 alone spaces the heading while leaving its neighbours behind. */
.detail-title-row {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: nowrap;
  margin-bottom: 6px;
}

.detail-title-row h2 {
  flex: 1 1 auto;
  min-width: 0;
}

.detail-authors-row {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: nowrap;
  margin-bottom: 8px;
}

.detail-authors-row .authors {
  flex: 1 1 auto;
  min-width: 0;
}

.detail-toggle {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
}

/* Icon button: chrome-free, the glyph inherits currentColor so a state or
   danger modifier recolours it. Always carries a title and an aria-label —
   an icon has no name of its own. */
.icon-button {
  padding: 4px;
  line-height: 0;
  color: var(--ink-faint);
  border-radius: var(--radius);
}

.icon-button:hover:not(:disabled) {
  border: none;
  background: var(--paper);
  color: var(--ink);
}

/* A destructive icon states itself in red at rest, not only on hover. */
.icon-button.danger-icon {
  color: var(--red);
}

.icon-button.danger-icon:hover:not(:disabled) {
  background: var(--red-soft);
  color: var(--red);
}

.paper-info .authors {
  color: var(--ink-soft);
  margin-bottom: 0;
  font-style: italic;
}

.metadata {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 0;
}

.metadata span, .metadata a {
  font-size: var(--fs-md);
  color: var(--ink-soft);
}

.metadata .doi {
  color: var(--accent);
  text-decoration: none;
}

.metadata .doi:hover {
  text-decoration: underline;
}

/* ---------- A board's jacket ---------- */

/* Set like a paper's — the same panel, title row, shelf picker, trash and
   action row — because the two are the same kind of thing. What is its own
   is below: the name and description edited in place, the facts line, the
   preview, and the lists of papers and waiting clips. */
.board-jacket-heading {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 12px;
}

.board-jacket-heading h2 {
  flex: 0 1 auto;
  min-width: 0;
  margin: 0;
  font-size: var(--fs-2xl);
  overflow-wrap: anywhere;
}

/* The owner's name and description are the words themselves, and pointing
   at them says they can be changed. */
.board-jacket-editable {
  cursor: text;
  border-radius: var(--radius);
  outline: none;
  transition: background-color var(--motion-fast) var(--ease-out),
    box-shadow var(--motion-fast) var(--ease-out);
}

.board-jacket-editable:hover,
.board-jacket-editable:focus-visible {
  background: var(--accent-soft);
  box-shadow: 0 0 0 4px var(--accent-soft);
}

.board-jacket-name-input {
  flex: 1 1 16rem;
  min-width: 0;
  margin: -5px 0 -4px;
  padding: 3px 7px;
  border: 1px solid var(--accent);
  border-radius: var(--radius);
  background: var(--card);
  font-size: var(--fs-2xl);
  font-weight: 600;
  line-height: 1.3;
}

.board-jacket-name-input:focus { outline: none; box-shadow: 0 0 0 2px var(--accent-soft); }

/* One muted line, the parts set apart by middots. */
.board-jacket-facts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  margin: 2px 0 0;
  color: var(--ink-faint);
  font-family: var(--font-ui);
  font-size: var(--fs-xs);
  line-height: 1.8;
  /* Every part carries its middot in front, and the line is drawn one
     middot's width to the left with that width clipped away: whichever part
     starts a line, on a phone too, starts it without a stray dot. */
  margin-left: -16px;
  clip-path: inset(0 0 0 16px);
}

.board-jacket-facts > *::before {
  content: '·';
  display: inline-block;
  width: 16px;
  color: var(--line-strong);
  text-align: center;
}

.board-jacket-owner {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--ink-soft);
  text-decoration: none;
}

.board-jacket-owner::before { margin-right: -6px; }
.board-jacket-owner:hover { color: var(--accent); }
.board-jacket-owner .mini-avatar { width: 20px; height: 20px; }

.board-jacket-description {
  max-width: 44rem;
  margin: 12px 0 0;
  color: var(--ink-soft);
  line-height: 1.55;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.board-jacket-description.board-jacket-editable { width: fit-content; }

.board-jacket-description.empty {
  color: var(--ink-faint);
  font-style: italic;
}

.board-jacket .board-jacket-description-input {
  display: block;
  max-width: 44rem;
  margin-top: 12px;
}

.board-jacket-section { margin-top: 24px; }
.board-jacket-section .kicker { margin: 0 0 6px; }

.board-jacket-papers {
  margin: 0;
  padding: 0;
  list-style: none;
}

/* The title, and under it who and when: the same two lines whatever the
   title's length, so the list reads as a column. */
.board-jacket-papers li {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 7px 0;
  border-top: 1px solid var(--line);
}

.board-jacket-papers li:last-child { border-bottom: 1px solid var(--line); }

.board-jacket-papers a {
  min-width: 0;
  color: var(--ink);
  text-decoration: none;
  overflow-wrap: anywhere;
}

.board-jacket-papers a:hover { color: var(--accent); text-decoration: underline; }

.board-jacket-papers span {
  color: var(--ink-faint);
  font-family: var(--font-ui);
  font-size: var(--fs-xs);
  white-space: nowrap;
}

.board-jacket-more {
  margin: 6px 0 0;
  color: var(--ink-faint);
  font-family: var(--font-ui);
  font-size: var(--fs-xs);
}

.board-jacket-section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 10px;
}

.board-jacket-section-head p {
  margin: 0;
  color: var(--ink-faint);
  font-family: var(--font-ui);
  font-size: var(--fs-xs);
}

.board-jacket-section-head button {
  flex: none;
  padding: calc(6px + var(--cap-room, 0px)) 12px;
  font-size: var(--fs-xs);
}

.board-jacket-staged {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(170px, 1fr));
  gap: 8px;
}

.board-jacket-staged-item,
.board-jacket-staged-more {
  min-width: 0;
  padding: 10px;
  border: 1px solid var(--accent-line);
  border-radius: var(--radius);
  background: var(--accent-soft);
}

.board-jacket-staged-item > span {
  color: var(--accent);
  font: 700 var(--fs-2xs) var(--font-ui);
  letter-spacing: .04em;
  text-transform: uppercase;
}

.board-jacket-staged-item p {
  display: -webkit-box;
  margin: 5px 0 0;
  overflow: hidden;
  font-size: var(--fs-sm);
  line-height: 1.4;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 4;
}

.board-jacket-staged-item small {
  display: block;
  margin-top: 6px;
  overflow: hidden;
  color: var(--ink-faint);
  font: var(--fs-2xs) var(--font-ui);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.board-jacket-staged-more {
  display: grid;
  min-height: 86px;
  place-items: center;
  color: var(--ink-soft);
  font: 600 var(--fs-sm) var(--font-ui);
}

.nook-chip {
  gap: 10px;
  padding: 5px 16px 5px 6px;
  margin: 6px 0 10px;
  transition: all 0.15s;
}

.nook-chip:hover {
  border-color: var(--accent);
  background: var(--accent-soft);
}

.nook-chip-avatar {
  width: 30px;
  height: 30px;
  font-size: var(--fs-md);
}

.entry-chips {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 6px;
  margin-top: 0;
  flex-shrink: 0;
  margin-left: auto;
}

.entry-chips .chip-pop,
.title-chips .chip-pop {
  left: auto;
  right: 0;
}

/* Title, state pill and user chips read as one line about one paper.
   The row used to wrap, and because a flex line is broken on an item's
   *unwrapped* width, a title long enough to wrap sent the chips to a line
   of their own — the narrow-screen arrangement, arriving on a wide screen
   by accident. So the row is one line and the title shrinks to make room,
   wrapping inside itself instead.

   The pill and the chips are then centred against the title however many
   lines it turns out to need, rather than pinned to its first: they belong
   to the whole title, and a two-line title with them hanging off the top
   reads as though they belong only to the words above them. The chips get
   a line of their own again below 560px, where there genuinely is no room
   — see the media query at the end of this sheet. */
.paper-title-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.paper-title-row h4 {
  /* Shrink but never grow: the free space goes to the chips' auto margin
     below instead of to the heading. A long title still gives way rather
     than pushing anything off the line. */
  flex: 0 1 auto;
  min-width: 0;
  line-height: 1.3;
}

.title-chips {
  display: flex;
  gap: 4px;
  align-items: center;
  margin-left: auto;
}

/* Except in a nooks row, where the chips belong to the words beside them
   rather than to the width of the row. "In 2 nooks:" and the faces are one
   phrase, and the auto margin that sends chips to the end of a title row
   put the rest of the line through the middle of it. */
.nooks-row .title-chips {
  margin-left: 0;
}

/* A nook row's users. They answer to the whole row rather than to the
   title, so they sit at the row's right edge and centre against all of it,
   and they are drawn large: who else has this paper is the reason to look
   down someone's nook, and it should be legible at a glance rather than
   read one 22px circle at a time. */
.row-users {
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
  margin-left: auto;
  /* clear of the switch in the corner above */
  padding-top: 10px;
}

.row-users .mini-avatar {
  width: 34px;
  height: 34px;
  font-size: var(--fs-sm);
}

.row-users .avatar-chip.mini {
  padding: 2px;
}

.avatar-chip.mini {
  padding: 1px;
}

.avatar-chip {
  position: relative;
  display: inline-flex;
  border-radius: 50%;
  padding: 2px;
  border: 1px solid var(--line-strong);
  background: var(--card);
  color: var(--ink);
  box-shadow: 0 1px 0 rgba(var(--shade-rgb), 0.12);
  transition: border-color 0.15s, box-shadow 0.15s;
}

/* A user who wrote the paper. Authors are squared off while every
   other user stays round, so the distinction survives without colour;
   gold is the app's "this person holds a role here" hue, as on a
   project keeper's chip. */
.avatar-chip.author {
  border-radius: var(--radius);
  border-color: var(--gold);
  background: var(--gold-soft);
  box-shadow: 0 1px 0 rgba(var(--shade-rgb), 0.12);
}

/* Square the avatar inside to match the chip; the hover popup is the
   chip's other child and must keep its own shape. */
.avatar-chip.author > :not(.chip-pop) {
  border-radius: 1px;
}

/* What a reader is to the paper or to you, after their name in their
   card. The two tags are one pill under one rule, so they cannot drift
   apart in height, weight or type. */
.author-tag,
.friend-tag {
  padding: 3px 7px;
  background: var(--gold-soft);
  border-color: var(--gold-line);
  color: var(--gold-ink);
  font: 600 var(--fs-2xs) var(--font-ui);
  text-transform: uppercase;
  letter-spacing: 0.08em;
}

/* Inline variant of the standard checkbox row, for a rarely-set option
   that qualifies the line it trails rather than taking a row of its own. */
.checkbox-row.inline {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-left: 12px;
  font-family: var(--font-ui);
  font-size: var(--fs-xs);
  font-style: normal;
  color: var(--ink-faint);
  vertical-align: middle;
}

.checkbox-row.inline input[type='checkbox'] {
  margin-top: 0;
}

.checkbox-row.inline:hover {
  color: var(--ink-soft);
}

.avatar-chip:hover {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-soft);
  z-index: 30;
}

.avatar-chip.has-pop:hover .chip-pop {
  display: block;
}

.chip-pop-name {
  /* The name and the tags after it are one row, each tag centred on the
     name's line rather than hung from its x-height, which sat them low
     beside the capitals. */
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 2px 6px;
  font-weight: 600;
  font-size: var(--fs-md);
}

.chip-pop-aff {
  display: block;
  font-size: var(--fs-xs);
  color: var(--ink-faint);
  margin-bottom: 6px;
}

.chip-pop {
  display: none;
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 10;
  padding: 10px 14px;
  width: max-content;
  max-width: 280px;
  white-space: normal;
}

.nook-chip.has-pop:hover .chip-pop {
  display: block;
}

.nook-chip.has-pop:hover {
  z-index: 30;
}

.chip-pop {
  z-index: 30;
}

.summary {
  margin: 10px 0;
  padding: 8px 12px;
  background: var(--accent-soft);
  border-radius: var(--radius);
}

.summary h4 {
  margin-bottom: 6px;
  font-size: var(--fs-sm);
  font-variant: small-caps;
  letter-spacing: 0.04em;
  color: var(--ink-soft);
}

.summary p {
  color: var(--ink);
  font-size: var(--fs-base);
  white-space: pre-wrap;
}

.paper-actions {
  display: flex;
  gap: 10px;
  margin: 12px 0 0;
}

.paper-actions .button,
.paper-actions button {
  width: 7.5rem;
  text-align: center;
}

.paper-actions .button {
  padding: 6px 12px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  background: var(--card);
  text-decoration: none;
  color: var(--ink);
  /* A link dressed as a button is set as one: in the interface's sans, like
     the buttons beside it, not the page's serif. */
  font-family: var(--font-ui);
  font-size: var(--fs-xs);
  line-height: 1.5;
  box-shadow: 0 1px 0 rgba(var(--shade-rgb), 0.12);
}

/* Small buttons: these open the paper, they do not compete with the
   user's own work below them. */
.paper-actions button {
  padding: calc(6px + var(--cap-room, 0px)) 12px;
  font-size: var(--fs-xs);
  line-height: 1.5;
}

/* The anchor equivalent of button.primary: reading the paper is the action
   this page exists for. */
.paper-actions .button.primary,
.paper-brief-actions .button.primary {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--ink-inverse);
}

.paper-actions .button.primary:hover,
.paper-brief-actions .button.primary:hover {
  background: var(--accent-strong);
  border-color: var(--accent-strong);
  color: var(--ink-inverse);
}

.paper-actions .button:hover {
  border-color: var(--accent);
  color: var(--accent);
  background: var(--accent-soft);
}

/* On a phone a paper's jacket is one column, and every row in it runs from
   the panel's left edge to its right: the shelf fills its row, with the pin
   and the bin at the end of it; the actions are two equal columns, the
   first of an odd number taking a row to itself, so none is left alone
   beside a gap; and a menu opens under the whole block, as wide as it. */
@media (max-width: 560px) {
  .paper-actions-row { gap: var(--space-3) var(--space-2); }
  .paper-actions-row > .paper-filing { flex: 1 1 100%; gap: var(--space-2); }
  .paper-actions-row > .paper-tags { flex: 1 1 100%; max-width: none; }
  .paper-actions-row > .paper-tags .tag-editor { min-height: 40px; }
  .paper-actions-row .paper-shelf-picker { flex: 1; min-width: 0; }
  /* Sixteen pixels in a field is what keeps iOS from zooming the page when
     the field is focused. */
  .paper-actions-row .paper-shelf-picker .papol-select { flex: 1; min-width: 0; max-width: none; }
  .paper-actions-row .paper-shelf-picker .papol-select > button.papol-select-field { min-height: 40px; padding-top: 6px; padding-bottom: 6px; font-size: 16px; }
  .paper-actions-row > .paper-tags .tag-editor .hint-field { font-size: 16px; }
  .paper-actions-row > .paper-tags .tag-chip-x { padding: 8px; }
  /* A tag reads at the size of the field it sits in and the shelf over it. */
  .paper-actions-row > .paper-tags .tag-editor .tag-chip { font-size: 16px; }
  /* The pin and the bin follow the shelf on its row. */
  .paper-filing > .title-tools { gap: 2px; margin-right: -6px; }

  /* Outside the bar (the Mac app in a narrow window) they stay beside the
     title, one over the other. */
  .detail-title-row > .title-tools { flex-direction: column; gap: 0; }
  .title-tools > :is(.icon-button, .pin-button) { width: 40px; height: 36px; }
  .title-tools > .jacket-fondness .fondness-mark { width: 40px; height: 36px; }
  /* Three of them beside the shelf: each a little narrower, so a phone's
     width holds the shelf's name and all three. */
  .paper-filing > .title-tools > :is(.icon-button, .pin-button), .paper-filing > .title-tools > .jacket-fondness .fondness-mark { width: 34px; }
  .paper-jacket .paper-actions { position: relative; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-2); margin-top: var(--space-3); }
  .paper-jacket .paper-actions > :first-child:nth-last-child(odd) { grid-column: 1 / -1; }
  .paper-jacket .paper-actions > .share-control { position: static; }
  .paper-jacket .paper-actions > .button,
  .paper-jacket .paper-actions > button,
  .paper-jacket .paper-actions > .share-control > button {
    /* Links and buttons alike are flex rows, so their words sit on one line
       across a row of them. */
    --cap-room: 0px;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 0.3em;
    width: 100%;
    min-height: 40px;
    padding-block: 6px;
    font-size: var(--fs-sm);
  }
  .paper-jacket .paper-actions .share-menu { left: 0; right: 0; width: auto; }
  /* A kept paper's actions are one line of glyphs, each an equal share of it. */
  .paper-jacket .paper-actions-row > .paper-actions { flex: 1 1 100%; display: flex; margin-top: 0; }
  .paper-jacket .paper-actions-row > .paper-actions > * { flex: 1 1 0; }
  .paper-jacket .paper-actions-row > .paper-actions .glyph-action { display: grid; width: 100%; height: 44px; }
  .paper-jacket .paper-actions-row > .paper-actions .read-action { display: grid; width: 100%; height: 44px; min-height: 0; padding: 0; }
}

.share-control {
  position: relative;
}

.share-menu {
  position: absolute;
  z-index: 30;
  top: calc(100% + 6px);
  left: 0;
  width: 270px;
  padding: 7px;
}

/* The menu that hands over a link is wider than the menu of actions: it
   holds a URL, and a URL the user cannot read is a URL they cannot check
   before handing it over. */
.share-links-menu {
  width: 310px;
}

.paper-actions .share-menu > button,
.paper-actions .share-menu > a {
  display: block;
  width: 100%;
  padding: calc(9px + var(--cap-room, 0px)) 10px;
  text-align: left;
  color: var(--ink);
  text-decoration: none;
}

.paper-actions .share-menu > button:hover:not(:disabled),
.paper-actions .share-menu > a:hover {
  background: var(--accent-soft);
}

.share-menu button strong,
.share-menu button span,
.share-menu a strong,
.share-menu a span {
  display: block;
}

.share-menu button span,
.share-menu a span {
  margin-top: 2px;
  color: var(--ink-faint);
  font-size: var(--fs-xs);
}

.share-link-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.share-link-row input {
  min-width: 0;
  flex: 1 1 auto;
  padding: 6px 7px;
  font-size: var(--fs-xs);
}

.paper-actions .share-link-row button {
  width: auto;
  flex: none;
}

.share-note {
  margin: 6px 3px 8px;
  color: var(--ink-faint);
  font-size: var(--fs-xs);
  line-height: 1.45;
}

.paper-actions .share-menu-section > button {
  width: auto;
  padding: calc(5px + var(--cap-room, 0px)) 9px;
  margin-left: 3px;
}

.signed-out-reviews {
  margin-top: 18px;
  color: var(--ink-soft);
  font-size: var(--fs-sm);
}

.modal-overlay {
  position: fixed;
  inset: 0;
  z-index: 100;
  /* The same dusk the sheet's backdrop uses, so no two dialogs darken the
     page by different amounts. */
  background: rgba(var(--shade-rgb), 0.42);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  overscroll-behavior: contain;
}

.modal-box {
  width: 100%;
  max-width: 560px;
  max-height: 85vh;
  max-height: 85dvh;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.modal-box .panel {
  margin-bottom: 0;
  box-shadow: var(--shadow-overlay);
}

.admin-message-dialog {
  max-width: 520px;
}

/* Papol speaking for itself, so its kicker takes the accent. */
.admin-message-dialog .kicker {
  margin-bottom: var(--space-1);
  color: var(--accent);
}

.admin-message-content {
  margin-bottom: var(--space-4);
  font-size: var(--fs-lg);
  line-height: 1.65;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.admin-message-dialog .form-actions {
  justify-content: flex-end;
}

.admin-message-audience {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-2);
  margin: 0 0 var(--space-4);
  padding: 0;
  border: 0;
}

.admin-message-audience .form-label,
.admin-recipient-picker > label {
  width: 100%;
  margin-bottom: var(--space-1);
  color: var(--ink-soft);
  font-family: var(--font-ui);
  font-size: var(--fs-sm);
  font-variant: small-caps;
  letter-spacing: 0.04em;
}

.admin-message-audience .form-label {
  grid-column: 1 / -1;
}

.admin-message-audience .checkbox-row {
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--card);
  font-family: var(--font-ui);
  font-size: var(--fs-md);
}

.admin-message-audience input[type='radio'] {
  width: 15px;
  height: 15px;
  margin-top: 3px;
  accent-color: var(--accent);
}

.admin-message-audience small,
.admin-recipient-list small {
  display: block;
  color: var(--ink-faint);
  font-size: var(--fs-xs);
  font-weight: normal;
}

.admin-recipient-picker {
  margin-bottom: var(--space-4);
  padding: var(--space-3);
  border: 1px solid var(--accent-line);
  border-radius: var(--radius);
  background: var(--accent-soft);
}

.admin-recipient-picker > input {
  margin-bottom: var(--space-2);
}

.admin-recipient-count {
  margin-bottom: var(--space-2);
  color: var(--accent);
  font-family: var(--font-ui);
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
}

.admin-recipient-list {
  max-height: 260px;
  overflow-y: auto;
  margin: 0;
  padding: var(--space-1);
  border: 1px solid var(--accent-line);
  border-radius: var(--radius);
  background: var(--card);
  list-style: none;
}

.admin-recipient-list li + li {
  border-top: 1px solid var(--line);
}

.admin-recipient-list .checkbox-row {
  padding: var(--space-2);
  font-family: var(--font-ui);
  font-size: var(--fs-md);
}

@media (max-width: 560px) {
  .admin-message-audience {
    grid-template-columns: 1fr;
  }
}

.inline-edit {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.inline-edit-box {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  font: inherit;
  font-size: var(--fs-base);
  /* Tighter than the 1.65 body prose it inherits: in a composer the line
     breaks are the user's own structure — Markdown lists, headings — and
     reading-width leading spreads a short note over half the panel. */
  line-height: 1.4;
  background: var(--card);
  color: var(--ink);
  resize: vertical;
}

/* Sized by components/AutoTextarea.jsx as the user types. Past a
   screenful it stops growing and scrolls, so Save never leaves the view;
   the corner handle goes, since the box already sizes itself. */
.inline-edit-box.auto-grow {
  max-height: 60vh;
  overflow-y: auto;
  resize: none;
}

.inline-edit-actions {
  display: flex;
  gap: 8px;
}

.chip-pop-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 5px;
}

.chip-pop-tag {
  padding: 1px 7px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-pill);
  font-size: var(--fs-2xs);
  color: var(--ink-soft);
}

.comment-actions {
  display: inline-flex;
  gap: 12px;
}

.nooks-row {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin: 10px 0 4px;
}

.nooks-label {
  font-family: var(--font-ui);
  font-size: var(--fs-sm);
  color: var(--ink-soft);
}

/* The profile page is settings from top to bottom: nothing on it is prose
   the user wrote, it is all structured configuration, which the type
   roles put in the interface font. Same reasoning as the forms above,
   over a whole page rather than one card — and the reason the page read as
   a jumble was that its chrome was borrowing the prose face and then
   distinguishing itself with italics, small-caps and five sizes instead.
   Two faces with one job each: serif says heading, sans says control. */
.profile-page,
.profile-page input,
.profile-page label,
.profile-page .papol-select,
.profile-page button {
  font-family: var(--font-ui);
}

/* A heading is prose wherever it sits. */
.profile-page .panel-title {
  font-family: var(--font-serif);
}

/* The avatar is the same component everywhere; it should not change face
   because of the page it happens to be on. */
.profile-page .avatar-initial {
  font-family: var(--font-serif);
}

/* An address the user has to copy out exactly is an identifier, which
   the type roles give to the data face. It used to sit inside the field's
   label, where it needed a normal variant and a letter-spacing reset just
   to escape the small-caps kicker around it — four treatments in five
   words. In the sentence above the field it is simply prose and one
   identifier. Mono at --fs-sm beside --fs-md prose, as .md code does,
   because mono reads a size larger than it is set. */
/* Explanatory text in a settings panel is an instruction, not an aside.
   Italic earns its keep on a one-line empty state; over three lines of
   sans it is just harder to read. */
.profile-page .panel-note {
  font-style: normal;
}

/* ---------- My activity (ActivityPanel.jsx) ----------
   One grammar for day and week: time runs left to right across a day,
   each span a block where it was and as long as it was, so "when" and
   "how much" are read off the same marks. A month is a calendar whose
   days are shaded by how much, at fixed marks, and open into their day.
   Colour says what the time was spent on and nothing else; every block
   and day also says it in words, to a hover, to focus, and to a screen
   reader. */
.activity-panel .panel-head-row { align-items: center; margin-bottom: var(--space-1); }
.activity-panel .panel-title { margin-bottom: 0; }

.activity-views {
  display: inline-flex;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  overflow: hidden;
}

.activity-views button {
  border: 0;
  border-radius: 0;
  background: var(--card);
  color: var(--ink-soft);
  font-size: var(--fs-sm);
  padding: calc(var(--space-1) + var(--cap-room, 0px)) var(--space-3);
  min-height: 32px;
}

.activity-views button + button { border-left: 1px solid var(--line-strong); }
.activity-views button:hover { background: var(--paper); color: var(--ink); }
.activity-views button[aria-pressed='true'] { background: var(--accent); color: var(--ink-inverse); }

.activity-period {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin: var(--space-4) 0 var(--space-3);
}

.activity-period-label {
  font-family: var(--font-serif);
  font-size: var(--fs-lg);
  font-weight: normal;
  margin: 0;
  min-width: 0;
}

.activity-step {
  width: 32px;
  height: 32px;
  padding: 0;
  font-size: var(--fs-lg);
  line-height: 1;
  background: var(--card);
}

.activity-step:disabled { opacity: 0.35; cursor: default; }
.activity-today { font-size: var(--fs-sm); padding: var(--space-1) var(--space-3); }
.activity-period-tools { margin-left: auto; display: inline-flex; align-items: center; gap: var(--space-2); }

/* ---------- A week or month paper by paper ----------
   Small multiples: a row to each paper, a column to each day, one scale.
   Columns grow from a shared baseline; an empty day is a faint tick on it,
   so a row still reads as its days. */
.activity-paper-row {
  display: grid;
  grid-template-columns: minmax(0, 220px) minmax(0, 1fr) 48px;
  align-items: end;
  gap: var(--space-3);
  padding: 6px 0;
  border-top: 1px solid var(--line);
  transition: opacity var(--motion-fast) var(--ease-out);
}

.activity-paper-row.is-faded { opacity: 0.2; }
.activity-papers-head { border-top: 0; padding-bottom: 2px; align-items: center; }

.activity-paper-name {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  align-self: center;
}

.activity-paper-name a,
.activity-paper-name .activity-subject-gone {
  font-family: var(--font-serif);
  font-size: var(--fs-md);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.activity-columns {
  display: grid;
  grid-template-columns: repeat(var(--activity-days), minmax(0, 1fr));
  gap: 2px;
  height: 36px;
}

.activity-papers.is-week .activity-columns { gap: var(--space-2); }
.activity-papers-head .activity-columns { height: auto; }

.activity-papers-head .activity-columns span {
  font-size: var(--fs-2xs);
  color: var(--ink-faint);
  text-align: center;
  white-space: nowrap;
}

.activity-papers.is-month .activity-papers-head .activity-columns span { text-align: left; }

.activity-column {
  display: flex;
  align-items: flex-end;
  min-width: 0;
  height: 100%;
  padding: 0;
  border: 0;
  border-bottom: 1px solid var(--line);
  border-radius: 0;
  background: none;
  box-shadow: none;
}

.activity-column:hover { background: var(--paper); }
.activity-column i { display: block; width: 100%; max-width: 24px; margin: 0 auto; border-radius: 3px 3px 0 0; }
.activity-paper-row .activity-row-total { align-self: center; }

.activity-papers-note {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-3);
  margin: var(--space-2) 0 0;
  font-size: var(--fs-xs);
  color: var(--ink-faint);
}

.activity-papers-note .activity-more { margin-top: 0; }

/* The period's time, said once above the chart. */
.activity-total {
  margin: 0 0 var(--space-4);
  font-size: var(--fs-sm);
  color: var(--ink-soft);
}

.activity-total strong { font-size: var(--fs-xl); font-weight: normal; color: var(--ink); font-variant-numeric: tabular-nums; }

.activity-swatch {
  display: inline-block;
  flex: none;
  width: 10px;
  height: 10px;
  border-radius: 2px;
}

.activity-paper-1 { background: var(--activity-paper-1); }
.activity-paper-2 { background: var(--activity-paper-2); }
.activity-paper-3 { background: var(--activity-paper-3); }
.activity-paper-4 { background: var(--activity-paper-4); }
.activity-other { background: var(--activity-other); }

/* One paper picked out, by hovering its blocks or its line in the list:
   every other stretch of time steps back. */
.activity-block,
.activity-subjects li { transition: opacity var(--motion-fast) var(--ease-out); }
.activity-block.is-faded,
.activity-subjects li.is-faded { opacity: 0.2; }

.activity-figure { position: relative; }

.activity-row {
  display: grid;
  grid-template-columns: 64px minmax(0, 1fr) 48px;
  align-items: center;
  gap: var(--space-2);
  min-height: 28px;
}

.activity-row-label {
  font-size: var(--fs-sm);
  color: var(--ink-soft);
  white-space: nowrap;
}

.activity-day-link {
  border: 0;
  background: none;
  box-shadow: none;
  padding: 0;
  text-align: left;
  color: var(--ink-soft);
}

.activity-day-link:hover { color: var(--accent); text-decoration: underline; }
.activity-row.is-today .activity-row-label { color: var(--ink); font-weight: 600; }

.activity-row-total {
  font-size: var(--fs-xs);
  color: var(--ink-soft);
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.activity-track {
  position: relative;
  height: 20px;
  border-bottom: 1px solid var(--line);
}

.activity-day .activity-track { height: 28px; }

.activity-gridline {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 1px;
  background: var(--line);
  opacity: 0.6;
}

.activity-now {
  position: absolute;
  top: -2px;
  bottom: -2px;
  width: 2px;
  margin-left: -1px;
  background: var(--ink-faint);
}

/* At least 3px wide, so a two-minute span is a mark that can be found and
   hovered rather than a hairline. Touching blocks are kept apart by a gap
   of the card's own colour, not by an outline. */
.activity-block {
  position: absolute;
  top: 3px;
  bottom: 0;
  min-width: 3px;
  border-radius: 3px 3px 0 0;
  outline: 1px solid var(--card);
}

.activity-block:hover,
.activity-block:focus-visible { filter: brightness(0.85); }

.activity-axis {
  position: relative;
  height: 18px;
  font-size: var(--fs-2xs);
  color: var(--ink-faint);
}

.activity-axis span { position: absolute; top: 3px; transform: translateX(-50%); white-space: nowrap; }
.activity-axis span:first-child { transform: none; }
.activity-axis span:last-child { transform: translateX(-100%); }

.activity-calendar {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 3px;
}

.activity-weekday {
  text-align: center;
  font-size: var(--fs-xs);
  color: var(--ink-faint);
  padding-bottom: 2px;
}

.activity-cell {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  align-items: flex-start;
  min-height: 52px;
  padding: 4px 6px;
  border: 0;
  border-radius: var(--radius);
  background: var(--paper);
  color: var(--ink-soft);
  font-size: var(--fs-xs);
  text-align: left;
}

.activity-cell:hover { background: var(--paper); box-shadow: inset 0 0 0 1px var(--ink-faint); }
.activity-cell.is-outside { opacity: 0.45; }
.activity-cell.is-today { box-shadow: inset 0 0 0 2px var(--ink); }
.activity-cell-day { font-variant-numeric: tabular-nums; }
.activity-cell-total { align-self: flex-end; font-weight: 600; font-variant-numeric: tabular-nums; }

.activity-shade-1,
.activity-cell.activity-shade-1:hover { background: var(--activity-heat-1); color: var(--ink); }
.activity-shade-2,
.activity-cell.activity-shade-2:hover { background: var(--activity-heat-2); color: var(--ink); }
.activity-shade-3,
.activity-cell.activity-shade-3:hover { background: var(--activity-heat-3); color: var(--ink); }
.activity-shade-4,
.activity-cell.activity-shade-4:hover { background: var(--activity-heat-4); color: var(--ink-inverse); }
.activity-shade-5,
.activity-cell.activity-shade-5:hover { background: var(--activity-heat-5); color: var(--ink-inverse); }

.activity-scale {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 3px;
  margin-top: var(--space-2);
  font-size: var(--fs-xs);
  color: var(--ink-faint);
}

.activity-scale i { width: 14px; height: 14px; border-radius: 2px; }
.activity-scale span:first-child { margin-right: 4px; }
.activity-scale span:last-child { margin-left: 4px; }

.activity-tip {
  position: absolute;
  z-index: 5;
  transform: translate(-50%, calc(-100% - 8px));
  display: grid;
  gap: 2px;
  max-width: 260px;
  width: max-content;
  padding: var(--space-2) var(--space-3);
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  box-shadow: var(--shadow-md);
  font-size: var(--fs-xs);
  color: var(--ink-soft);
  pointer-events: none;
}

.activity-tip strong { color: var(--ink); font-family: var(--font-serif); font-size: var(--fs-sm); font-weight: normal; }

.activity-subjects { margin-top: var(--space-5); }
.activity-subjects .kicker { font-family: var(--font-ui); font-size: var(--fs-sm); color: var(--ink-soft); font-variant: small-caps; letter-spacing: 0.04em; margin: 0 0 var(--space-2); }
.activity-subjects ol { list-style: none; margin: 0; padding: 0; }

.activity-subjects li {
  display: grid;
  grid-template-columns: 10px minmax(0, 1fr) minmax(40px, 120px) minmax(88px, max-content);
  align-items: center;
  gap: var(--space-2);
  padding: 6px 0;
  border-top: 1px solid var(--line);
}

.activity-subjects li a,
.activity-subject-gone {
  font-family: var(--font-serif);
  font-size: var(--fs-md);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.activity-subject-gone { color: var(--ink-faint); }
.activity-subject-bar { height: 6px; }
.activity-subject-bar i { display: block; height: 100%; border-radius: 0 3px 3px 0; }
.activity-subject-time { text-align: right; white-space: nowrap; font-size: var(--fs-sm); color: var(--ink-soft); font-variant-numeric: tabular-nums; }

.activity-more {
  margin-top: var(--space-2);
  border: 0;
  background: none;
  box-shadow: none;
  padding: 0;
  color: var(--accent);
  font-size: var(--fs-sm);
}

.activity-empty { color: var(--ink-faint); font-size: var(--fs-sm); margin: var(--space-4) 0 0; }

@media (max-width: 560px) {
  .activity-panel .panel-head-row { flex-wrap: wrap; }
  .activity-row { grid-template-columns: 48px minmax(0, 1fr) 40px; gap: 6px; }
  .activity-cell { min-height: 40px; padding: 3px 4px; }
  .activity-cell-total { font-size: var(--fs-2xs); }
  .activity-subjects li { grid-template-columns: 10px minmax(0, 1fr) max-content; }
  .activity-period { flex-wrap: wrap; }
  .activity-period-tools { flex-basis: 100%; margin-left: 0; }
  .activity-paper-row { grid-template-columns: minmax(0, 1fr) 40px; row-gap: 4px; }
  .activity-paper-row .activity-paper-name { grid-column: 1 / -1; }
  .activity-papers-head .activity-columns { grid-column: 1; }
  .activity-papers-head > span:first-child { display: none; }
  .activity-subject-bar { display: none; }
}

/* A paper's effort on its user's own nook: a small pill at the end of its
   author line, the clock and the time on a tint of its level — five fixed
   steps of the one-hue activity ramp, light to dark, so a glance down the
   nook reads which papers took the most. The level is a measure, not a
   goal, so it is a colour and a number and never a bar. It is a button,
   and opens the paper's time (EffortPop), which carries the key. */
.nook-effort-anchor { position: relative; display: inline-flex; }

.nook-effort {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  min-height: 0;
  margin: 0;
  padding: 1px 7px 1px 5px;
  border: 0;
  border-radius: var(--radius-pill);
  background: var(--paper-sunken);
  box-shadow: none;
  font-family: var(--font-ui);
  font-size: var(--fs-xs);
  font-style: normal;
  font-variant-numeric: tabular-nums;
  color: var(--ink);
  white-space: nowrap;
  cursor: pointer;
}

.nook-effort.is-compact { padding: 1px 7px; }
/* The time is digits and short letters, nothing below the line: set in a
   line box it sits high in the pill. Where the line can be trimmed to its
   capitals it is, and what was trimmed comes back as equal room over and
   under, so the pill keeps its height and the time stands in its middle. */
@supports (text-box: trim-both cap alphabetic) and (height: 1cap) and (height: 1lh) {
  .nook-effort-time { padding-block: calc((1lh - 1cap) / 2); text-box: trim-both cap alphabetic; }
}

.nook-effort:hover,
.nook-effort[aria-expanded='true'] { box-shadow: 0 0 0 1px var(--accent); }

.effort-level-1 { background: var(--activity-heat-1); color: var(--ink); }
.effort-level-2 { background: var(--activity-heat-2); color: var(--ink); }
.effort-level-3 { background: var(--activity-heat-3); color: var(--ink); }
.effort-level-4 { background: var(--activity-heat-4); color: var(--ink-inverse); }
.effort-level-5 { background: var(--activity-heat-5); color: var(--ink-inverse); }

.effort-levels {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-top: 4px;
  font-size: var(--fs-xs);
  color: var(--ink-soft);
}

.effort-levels-scale { display: inline-flex; gap: 2px; }
.effort-levels-scale i { width: 14px; height: 10px; border-radius: 2px; }
.effort-levels-scale i.is-current { box-shadow: 0 0 0 1.5px var(--card), 0 0 0 3px var(--ink); }

.nook-effort svg {
  width: 11px;
  height: 11px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.2;
  stroke-linecap: round;
}

.effort-pop {
  position: absolute;
  top: calc(100% + 6px);
  left: -4px;
  z-index: 40;
  width: 340px;
  max-width: calc(100vw - 32px);
  padding: var(--space-3) var(--space-4);
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  box-shadow: var(--shadow-md);
  font-family: var(--font-ui);
  font-style: normal;
  font-size: var(--fs-sm);
  color: var(--ink-soft);
  cursor: default;
}

.effort-pop .kicker { margin: 0; font-size: var(--fs-xs); font-variant: small-caps; letter-spacing: 0.04em; color: var(--ink-soft); }
.effort-pop-head { display: flex; align-items: center; justify-content: space-between; }

.effort-pop-close {
  width: 24px;
  height: 24px;
  min-height: 0;
  padding: 0;
  border: 0;
  background: none;
  box-shadow: none;
  font-size: var(--fs-lg);
  line-height: 1;
  color: var(--ink-faint);
}

.effort-pop-close:hover { color: var(--ink); background: var(--paper); }
.effort-pop-total { margin: 2px 0 0; font-size: var(--fs-xl); color: var(--ink); font-variant-numeric: tabular-nums; }
.effort-pop-note { margin: 2px 0 0; font-size: var(--fs-xs); color: var(--ink-faint); }

/* Twelve weeks as twelve columns, Monday at the top: the month view's
   shading, at a size that fits in the hand. */
/* The weeks, with the days named down their side: Monday, Wednesday and
   Friday, a row each. */
.effort-grid { display: flex; gap: 6px; margin-top: var(--space-3); }
.effort-days { display: grid; grid-template-rows: repeat(7, 12px); gap: 3px; }
.effort-days b { color: var(--ink-faint); font: 500 9px/12px var(--font-ui); }
.effort-grid .effort-weeks { margin-top: 0; }

.effort-weeks {
  display: grid;
  grid-auto-flow: column;
  grid-template-rows: repeat(7, 12px);
  grid-auto-columns: 12px;
  gap: 3px;
  margin-top: var(--space-3);
}

.effort-weeks i { border-radius: 2px; }
.effort-weeks .activity-shade-0 { background: var(--paper-sunken); }
.effort-weeks i.is-future { background: none; }

.effort-pop .effort-pop-days-title { margin-top: var(--space-3); }
.effort-pop-days { list-style: none; margin: var(--space-1) 0 0; padding: 0; }

.effort-pop-days li {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr) max-content;
  gap: var(--space-3);
  white-space: nowrap;
  padding: 4px 0;
  border-top: 1px solid var(--line);
  font-variant-numeric: tabular-nums;
}

.effort-pop-when { color: var(--ink-faint); }
.effort-pop-when { overflow: hidden; text-overflow: ellipsis; }
.effort-pop-time { text-align: right; color: var(--ink); }
.effort-pop-link { display: inline-block; margin-top: var(--space-3); font-size: var(--fs-sm); }

/* The author line as two items, the prose and the effort, centred on each
   other: on the baseline, the smaller upright face rode low beside the
   serif italic. It wraps under the authors when they fill the line. */
.paper-meta-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  column-gap: var(--space-2);
}

.local-setting-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 24px;
  align-items: center;
}

.local-setting-row label {
  display: block;
}

.local-setting-row .papol-select { min-width: 120px; }
.local-setting-row .papol-select > button.papol-select-field {
  padding: 7px 9px;
  border-color: var(--line-strong);
  font-size: var(--fs-sm);
}

.local-sync-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
  justify-content: flex-end;
}

.local-sync-progress {
  margin-top: 14px;
}

/* The export's wait, where its "Downloaded" line will be. */
.export-progress {
  margin-bottom: 16px;
}

.local-sync-detail {
  margin-top: 6px;
  color: var(--ink-soft);
  font-size: var(--fs-sm);
}

.local-sync-detail.error {
  color: var(--red);
}

.local-storage-row {
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px solid var(--line);
}

.local-storage-totals {
  margin-top: 3px;
  color: var(--ink-faint);
  font-size: var(--fs-sm);
}

.local-storage-totals.error {
  color: var(--red);
}

.local-storage-actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
}

.panel-head-row {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

/* ---------- Buttons & inbox ---------- */

a.button {
  display: inline-block;
  padding: 8px 18px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  background: var(--card);
  color: var(--ink);
  text-decoration: none;
  font-size: var(--fs-md);
  box-shadow: 0 1px 0 rgba(var(--shade-rgb), 0.12);
}

a.button:hover {
  border-color: var(--accent);
  color: var(--accent);
  background: var(--accent-soft);
}

/* ---------- Home ---------- */

/* The page a visitor lands on: the doors, then Papol to try, one window
   after another. Nothing is explained; what can be tried beckons until it
   has been. */
.landing { display: grid; gap: 56px; padding-bottom: 24px; }

.landing-hero { display: grid; justify-items: center; padding: 28px 0 0; text-align: center; }
.landing-title {
  max-width: 20ch;
  color: var(--ink);
  font-size: clamp(2.1rem, 6vw, 3.1rem);
  font-weight: 600;
  line-height: 1.08;
  letter-spacing: -0.01em;
  text-wrap: balance;
}
.landing-fact { margin-top: 14px; color: var(--ink-soft); font: var(--fs-lg)/1.5 var(--font-ui); }
/* The line over the list is the heading of what is to be tried, set as
   the page's other headings are and close over the card it names. */
.landing-try { margin-bottom: 14px; color: var(--ink); font: 600 var(--fs-2xl)/1.3 var(--font-serif); text-align: center; }
.landing-doors { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 12px; margin-top: 26px; }
.landing-button {
  display: inline-block;
  padding: calc(9px + var(--cap-room, 0px)) 20px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  background: var(--card);
  box-shadow: 0 1px 0 rgba(var(--shade-rgb), 0.12);
  color: var(--ink);
  font: var(--fs-md)/1.5 var(--font-ui);
  text-decoration: none;
  transition: background-color var(--motion-fast) var(--ease-out), border-color var(--motion-fast) var(--ease-out), color var(--motion-fast) var(--ease-out);
}
.landing-button:hover { border-color: var(--accent); color: var(--accent); background: var(--accent-soft); }
.landing-button.primary { border-color: var(--accent); background: var(--accent); color: var(--ink-inverse); }
.landing-button.primary:hover { background: var(--accent-strong); color: var(--ink-inverse); }

.landing-place-section { scroll-margin-top: 16px; }
/* The paper to try belongs to the line above it, so it sits closer to the
   heading than the sections after it sit to each other. */
.landing-hero + .landing-place-section { margin-top: -22px; }

/* Something to try, until it has been: outlined in the accent, a ring that
   breathes, and a tag over it naming the gesture. */
.beckon {
  position: relative;
  outline: 2px solid var(--accent);
  outline-offset: 2px;
  animation: beckon 1.8s var(--ease-out) infinite;
}
@keyframes beckon {
  0% { box-shadow: 0 0 0 0 rgba(var(--accent-rgb), 0.55); }
  70%, 100% { box-shadow: 0 0 0 12px rgba(var(--accent-rgb), 0); }
}
.beckon[data-hint]::before {
  content: attr(data-hint);
  position: absolute;
  z-index: 3;
  bottom: calc(100% + 8px);
  left: 50%;
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--accent);
  box-shadow: var(--shadow-sm);
  color: var(--ink-inverse);
  font: 600 var(--fs-xs)/1.3 var(--font-ui);
  font-style: normal;
  letter-spacing: 0;
  white-space: nowrap;
  vertical-align: baseline;
  pointer-events: none;
  translate: -50% 0;
  animation: beckon-hint 1.8s ease-in-out infinite;
}
@keyframes beckon-hint {
  0%, 100% { transform: translateY(0); }
  50% { transform: translateY(-3px); }
}
/* With a mouse, what beckons waits until the pointer is in the demo, or
   the keyboard is: the ring, its tint and the tag naming the gesture all
   come in together. A touch screen has no pointer to wait for, so they
   are there from the start. */
.landing-demo:hover .beckon,
.landing-demo:focus-within .beckon { background: var(--accent-soft); }
.landing-demo .beckon { transition: outline-color var(--motion-fast) var(--ease-out), background-color var(--motion-fast) var(--ease-out); }
.landing-demo .beckon[data-hint]::before { transition: opacity var(--motion-fast) var(--ease-out); }
@media (hover: none) { .landing .beckon { background: var(--accent-soft); } }
@media (hover: hover) {
  .landing-demo:not(:hover):not(:focus-within) .beckon { outline-color: transparent; animation: none; }
  .landing-demo:not(:hover):not(:focus-within) .beckon[data-hint]::before { opacity: 0; }
}
/* The window clips above the toolbar, so a tool's tag hangs below it. */
.specimen-tool.beckon[data-hint]::before { top: calc(100% + 8px); bottom: auto; }

/* The nook: a few papers, listed as a nook lists them, in the same window
   the viewer then opens in. */
.landing-nook {
  padding: 18px 22px 0;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-lg);
  background: var(--card);
  box-shadow: var(--shadow-md);
}
.landing-nook-head { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; padding-bottom: 10px; border-bottom: 1px solid var(--line); }
/* The list scrolls in the window, which opens tall enough for four papers
   and half of the fifth. Its padding keeps the first title's ring and the
   tag over it inside what it clips. */
.landing-nook-list { overflow-y: auto; margin: 0 -8px; padding: 26px 8px 0; }
.landing-nook-list:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.landing-nook-column { color: var(--ink-faint); font: 600 var(--fs-2xs) var(--font-ui); letter-spacing: .08em; text-transform: uppercase; }
.landing-nook-column.is-effort { width: 4.75rem; text-align: center; }
/* A tag as a nook's line writes one: the name after a #, quietly. */
.landing-nook-tag { margin-top: 3px; color: var(--ink-soft); font: 400 var(--fs-xs) var(--font-ui); }
/* No shelf bars here, so a row needs no lane for one. */
.landing-nook .paper-list li { padding-left: 0; padding-right: 0; }
.landing-nook .paper-title-link.beckon { border-radius: 2px; }
/* A title that opens nothing was pressed, so the one that does calls: its
   ring thickens and beats three times, the tag over it jumping with it,
   then both breathe as before. The beat stays inside what the list clips. */
.landing-nook .paper-title-link.beckon.called { outline-color: var(--accent); background: var(--accent-soft); animation: beckon-called .6s var(--ease-out) 3; }
.landing-nook .paper-title-link.beckon.called::before { opacity: 1; animation: beckon-called-hint .6s var(--ease-out) 3; }
@keyframes beckon-called {
  0% { outline-width: 5px; box-shadow: 0 0 0 0 rgba(var(--accent-rgb), 0.85); }
  100% { outline-width: 2px; box-shadow: 0 0 0 8px rgba(var(--accent-rgb), 0); }
}
@keyframes beckon-called-hint {
  0%, 100% { transform: translateY(0) scale(1); }
  35% { transform: translateY(-5px) scale(1.18); }
}
/* The chip is the column here, so it is larger than on a nook's line, with
   its time in the middle of it. */
.landing-nook-effort.nook-effort { flex: none; justify-content: center; min-width: 4.75rem; padding: 7px 12px; font-size: var(--fs-sm); line-height: 1; text-align: center; cursor: inherit; }
.landing-nook-effort:hover { box-shadow: none; }
/* The levels keep their order but are paler here than on a nook, so the
   titles, one of which opens, are what the eye finds first. */
.landing-nook-effort.effort-level-1 { background: color-mix(in srgb, var(--activity-heat-1) 40%, var(--card)); color: var(--ink-soft); }
.landing-nook-effort.effort-level-2 { background: color-mix(in srgb, var(--activity-heat-2) 40%, var(--card)); color: var(--ink-soft); }
.landing-nook-effort.effort-level-3 { background: color-mix(in srgb, var(--activity-heat-3) 40%, var(--card)); color: var(--ink-soft); }
.landing-nook-effort.effort-level-4 { background: color-mix(in srgb, var(--activity-heat-4) 40%, var(--card)); color: var(--ink); }
.landing-nook-effort.effort-level-5 { background: color-mix(in srgb, var(--activity-heat-5) 40%, var(--card)); color: var(--ink); }

/* The specimen: a viewer window around one page of the paper. */
.specimen { display: grid; gap: 14px; }
.specimen-window {
  overflow: hidden;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-lg);
  background: var(--paper-sunken);
  box-shadow: var(--shadow-md);
}
.specimen-toolbar {
  display: flex; align-items: center; gap: 12px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--line);
  background: var(--card);
  font-family: var(--font-ui);
}
/* The way back to the list is the one thing in the bar that leaves the
   paper, so it is drawn larger and heavier than a tool, in the accent. */
.specimen-home { flex: none; display: grid; place-items: center; width: 36px; height: 34px; margin: 0 -4px; padding: 0; border: 0; border-radius: var(--radius); background: none; box-shadow: none; color: var(--accent); }
.specimen-home:hover { background: var(--accent-soft); color: var(--accent-strong); }
.specimen-home svg { width: 24px; height: 24px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.specimen-doc-title { flex: 1; min-width: 0; overflow: hidden; color: var(--ink-faint); font-size: var(--fs-xs); white-space: nowrap; text-overflow: ellipsis; }
.specimen-tools { display: inline-flex; gap: 4px; flex: none; }
.specimen-tool { position: relative; display: grid; place-items: center; width: 34px; height: 32px; padding: 0; }
.specimen-tool svg { width: 16px; height: 16px; fill: currentColor; }
.specimen-key { position: absolute; right: 3px; bottom: 1px; font: 600 8px/1 var(--font-ui); opacity: 0.7; }
.specimen-tool.active,
.specimen-tool.active:hover { border-color: var(--accent); background: var(--accent); color: var(--ink-inverse); }

.specimen-page {
  /* A printed page, so light in either theme, as the viewer's PDF pages are. */
  ${designTokens}
  position: relative;
  margin: 18px;
  padding: 26px 30px 22px;
  background: var(--page);
  box-shadow: var(--shadow-sm);
  color: #14161a;
  font-size: var(--fs-md);
  line-height: 1.55;
}
.specimen-running-head { display: flex; justify-content: space-between; margin-bottom: 14px; color: var(--ink-faint); font: var(--fs-2xs)/1 var(--font-ui); letter-spacing: 0.04em; }
.specimen-folio { margin-top: 12px; color: var(--ink-faint); font: var(--fs-2xs)/1 var(--font-ui); text-align: right; }
.specimen-masthead { margin-bottom: 16px; padding-bottom: 12px; border-bottom: 1px solid var(--line); text-align: center; }
.specimen-title { max-width: 30ch; margin: 0 auto; font-size: var(--fs-xl); font-weight: 600; line-height: 1.25; }
.specimen-authors { margin-top: 6px; font-size: var(--fs-sm); }
.specimen-elision { color: var(--ink-faint); }
.specimen-page sub { font-size: 0.72em; line-height: 0; }
.specimen-columns { columns: 2; column-gap: 24px; text-align: justify; hyphens: auto; }

.specimen-sentence { border-radius: 2px; transition: background-color var(--motion-base) var(--ease-out), box-shadow var(--motion-base) var(--ease-out); }
.specimen-sentence.painted { background: rgba(217, 43, 31, 0.2); box-shadow: 0 0 0 1px rgba(217, 43, 31, 0.08); }
.specimen-page.painting { cursor: crosshair; }
.specimen-sentence.paintable:hover { background: rgba(217, 43, 31, 0.1); }
.specimen-sentence.paintable.painted:hover { background: rgba(217, 43, 31, 0.26); }
.specimen-sentence:focus-visible { outline: 2px solid var(--focus); outline-offset: 1px; }
.specimen-sentence.flash { animation: specimen-flash 1.6s var(--ease-out); }
@keyframes specimen-flash {
  0%, 30% { box-shadow: 0 0 0 3px var(--gold-line); background-color: var(--gold-soft); }
  100% { box-shadow: 0 0 0 3px transparent; }
}

/* Inline controls in the page's text: they read as the text they are. */
.specimen-cite,
.specimen-link {
  display: inline;
  padding: 0 1px;
  border: 0;
  border-radius: 2px;
  background: none;
  box-shadow: none;
  color: var(--accent);
  font: inherit;
  line-height: inherit;
  cursor: pointer;
}
.specimen-cite:focus-visible,
.specimen-link:focus-visible { outline: 2px solid var(--focus); outline-offset: 1px; }
.specimen-cite { position: relative; }
.specimen-link { white-space: nowrap; }
/* A rule's name, set in small capitals as the paper sets it. */
.specimen-rule { position: relative; font-variant-caps: small-caps; letter-spacing: 0.02em; }
.specimen-rule.active { background: var(--accent-soft); }
@media (hover: none) { .specimen-rule.beckon[data-hint]::before { content: 'Tap'; } }
.specimen-cite:hover:not(:disabled),
.specimen-link:hover:not(:disabled) { border: 0; background: var(--accent-soft); color: var(--accent); }
.specimen-cite.active,
.specimen-cite.active:hover { background: var(--accent); color: var(--ink-inverse); }
.specimen-page.painting .specimen-cite,
.specimen-page.painting .specimen-link { pointer-events: none; color: inherit; animation: none; }

/* A typing rule: premises over a bar, the conclusion under it, its name
   over the bar's left end. */
.rule { display: inline-grid; justify-items: center; gap: 2px; padding: 2px 4px; border-radius: 3px; font-size: var(--fs-sm); line-height: 1.4; white-space: nowrap; text-align: center; }
.rule-name { justify-self: start; font-variant-caps: small-caps; letter-spacing: 0.02em; }
.rule-row { display: inline-flex; gap: 1.6em; }
.rule-bar { justify-self: stretch; height: 0; margin: 1px 0; border-top: 1px solid currentColor; }
.rule-word { font-family: var(--font-ui); font-size: 0.92em; }
.rule-many { text-decoration: overline; }
.rule sub, .rule sup { font-size: 0.72em; line-height: 0; }
.rule.flash { animation: specimen-flash 1.6s var(--ease-out); }
.rule-judgment { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 16px; margin-bottom: 10px; font-size: var(--fs-sm); text-align: left; }
.specimen-rules { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: center; gap: 12px 28px; }
.specimen-figure.rules { overflow-x: auto; padding-bottom: 2px; }

/* The telescope: a rule brought under the line that names it, at the size
   it is printed, looked at and not held. */
.specimen-telescope {
  position: absolute; z-index: 3;
  padding: 8px 12px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-lg);
  background: var(--card);
  box-shadow: var(--shadow-overlay);
  color: #14161a;
  pointer-events: none;
  animation: specimen-rise var(--motion-fast) var(--ease-out);
}

.specimen-figure { margin: 18px 0 4px; text-align: center; }
.specimen-figure figcaption { margin-top: 4px; color: var(--ink-soft); font-size: var(--fs-xs); }

.specimen-references {
  margin-top: 16px; padding-top: 10px;
  border-top: 1px solid var(--line);
  list-style: none;
  color: var(--ink-soft);
  font-size: var(--fs-2xs);
  line-height: 1.5;
}
.specimen-references li + li { margin-top: 2px; }
.specimen-licence { margin-top: 10px; color: var(--ink-faint); font: var(--fs-2xs)/1.5 var(--font-ui); }
.specimen-licence a { color: inherit; }

.specimen-card {
  position: absolute; z-index: 3;
  padding: 12px 14px 10px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-lg);
  background: var(--card);
  box-shadow: var(--shadow-overlay);
  color: var(--ink);
  text-align: left;
  transition: top var(--motion-base) var(--ease-out), left var(--motion-base) var(--ease-out);
  animation: specimen-rise var(--motion-base) var(--ease-out);
}
.specimen-card:focus { outline: none; }
.specimen-card-works {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  margin: -4px -4px 8px; padding-bottom: 6px;
  border-bottom: 1px solid var(--line);
  color: var(--ink-faint);
  font: var(--fs-xs) var(--font-ui);
}
.specimen-card-works button { padding: var(--cap-room, 0px) 9px; font-size: var(--fs-sm); line-height: 1.4; }
.specimen-card-title { font-size: var(--fs-md); font-weight: 600; line-height: 1.35; }
.specimen-card-meta { margin-top: 3px; color: var(--ink-soft); font-size: var(--fs-xs); line-height: 1.4; }
.specimen-card-steps {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  margin-top: 10px; padding-top: 8px;
  border-top: 1px solid var(--line);
  color: var(--ink-soft);
  font: var(--fs-xs) var(--font-ui);
}
.specimen-card-steps b { color: var(--ink); font-weight: 600; }
.specimen-card-arrows { display: inline-flex; gap: 4px; }
.specimen-card-arrows button { width: 28px; padding: calc(1px + var(--cap-room, 0px)) 0; font-size: var(--fs-sm); }
@keyframes specimen-rise { from { opacity: 0; transform: translateY(4px); } }

.specimen-figure-stage {
  position: absolute; inset: 0; z-index: 4;
  display: grid; place-content: center; justify-items: center; gap: 16px;
  background: color-mix(in srgb, var(--paper) 95%, transparent);
  animation: specimen-fade var(--motion-base) var(--ease-out);
}
.specimen-figure.large { width: min(560px, 86vw); padding: 14px 16px; border-radius: var(--radius-lg); background: var(--page); color: #14161a; box-shadow: var(--shadow-sm); margin: 0; animation: specimen-zoom 280ms var(--ease-out); }
.specimen-figure.large figcaption { font-size: var(--fs-sm); text-align: center; }
.specimen-redrawn { display: block; margin-top: 2px; color: var(--ink-faint); font: italic var(--fs-2xs) var(--font-serif); font-variant: normal; }
.specimen-return {
  padding: 6px 14px;
  border-color: var(--accent);
  border-radius: var(--radius-pill);
  background: var(--accent);
  color: var(--ink-inverse);
  font-size: var(--fs-sm);
}
.specimen-return:hover:not(:disabled) { background: var(--accent-strong); color: var(--ink-inverse); }
@keyframes specimen-fade { from { opacity: 0; } }
@keyframes specimen-zoom { from { opacity: 0; transform: scale(0.45) translate(30%, 10%); } }

.landing-close { display: grid; justify-items: center; padding: 40px 24px 28px; border-radius: var(--radius-lg); background: var(--accent-soft); text-align: center; }
.landing-close h2 { color: var(--ink); font-size: var(--fs-hero); font-weight: 600; line-height: 1.15; letter-spacing: -0.01em; }
.landing-close .landing-doors { justify-content: center; margin-top: 20px; }
.landing-footer { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px 22px; margin-top: -28px; color: var(--ink-faint); font: var(--fs-xs) var(--font-ui); }
.landing-footer a { color: inherit; text-decoration: none; }
.landing-footer a:hover { color: var(--accent); text-decoration: underline; }

@media (max-width: 720px) {
  .specimen-columns { text-align: left; hyphens: manual; }
}

@media (max-width: 640px) {
  .landing { gap: 44px; }
  .landing-hero + .landing-place-section { margin-top: -20px; }
  .specimen-page { margin: 10px; padding: 18px 16px 16px; }
  .specimen-columns { columns: 1; }
  .specimen-doc-title { visibility: hidden; }
}

@media (prefers-reduced-motion: reduce) {
  .beckon, .beckon[data-hint]::before, .specimen-card, .specimen-telescope, .rule.flash, .specimen-figure-stage, .specimen-figure.large,
  .specimen-sentence.flash { animation: none; }
  /* Nothing moves, so the call is the ring held thick for a moment. */
  .landing-nook .paper-title-link.beckon.called { animation: beckon-held 1.2s step-end; }
  .landing-nook .paper-title-link.beckon.called::before { animation: none; }
  @keyframes beckon-held { 0% { outline-width: 5px; } 100% { outline-width: 2px; } }
}

/* ---------- About ---------- */

/* One piece of prose in one typeface, the page's serif, at two sizes:
   the title and the paragraphs, all in the same ink. No kicker, no small
   capitals, no larger first paragraph, and a line held to a readable
   measure whatever the window's width. */
.about-story {
  padding: 36px 40px 40px;
  font-family: var(--font-serif);
  color: var(--ink);
}

.about-story h1 {
  margin: 0;
  font-size: var(--fs-2xl);
  font-weight: 600;
  line-height: 1.25;
  text-wrap: balance;
}

.about-story h1 + p { margin-top: 18px; }

.about-story p {
  margin: 0;
  max-width: 32em;
  font-size: var(--fs-base);
  line-height: var(--lh-prose);
}

.about-story p + p { margin-top: var(--prose-gap); }

.about-story a {
  color: var(--accent);
  text-underline-offset: 3px;
}

@media (max-width: 560px) {
  .about-story { padding: 24px 20px 28px; }
}

.inbox-badge {
  background: var(--accent);
  color: var(--ink-inverse);
  margin-left: 6px;
}

/* The inbox as a mail list on the page's ground: no box and no rules.
   A row is a soft tile on hover and takes the white when open; one not
   yet read carries the gold dot and reads a little heavier; the day sits
   at the row's end. */
.inbox { max-width: 860px; }
.inbox-head { display: flex; justify-content: flex-end; margin-bottom: var(--space-1); padding-right: var(--space-3); }
.inbox-read-all,
.inbox-read-all:hover:not(:disabled) { padding: 0; border: 0; background: none; box-shadow: none; color: var(--ink-soft); font: var(--fs-sm) var(--font-ui); cursor: pointer; }
.inbox-read-all:hover:not(:disabled) { color: var(--accent); }
.inbox-empty { margin: 0; color: var(--ink-soft); }

.notification-list { display: grid; gap: 2px; margin: 0; padding: 0; list-style: none; }
.notification-item { border-radius: var(--radius-lg); transition: background-color var(--motion-fast) var(--ease-out); }
.notification-item:hover { background: color-mix(in srgb, var(--ink) 4%, transparent); }
.notification-item.is-open, .notification-item.is-open:hover { background: var(--card); box-shadow: var(--shadow-sm); }

/* The whole notification is its button: it keeps the row's look, and only
   gains the ability to be reached from the keyboard. */
.notification-toggle,
.notification-toggle:hover:not(:disabled) {
  display: grid;
  grid-template-columns: 14px minmax(0, 1fr) auto;
  column-gap: var(--space-2);
  align-items: baseline;
  width: 100%;
  padding: var(--space-3) var(--space-3) var(--space-3) var(--space-2);
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

/* The mark is a line as tall as the words' lines, its dot at the middle of
   that line's capitals (cap-middle, .news-dot): beside one line of words the two share
   a baseline, and opened it is the words' first line. */
.notification-mark { align-self: center; font-size: var(--fs-base); line-height: 1.45; text-align: center; }
.notification-item.is-open .notification-mark { align-self: start; }

.notification-content {
  overflow: hidden;
  font-size: var(--fs-base);
  line-height: 1.45;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.notification-item.unread .notification-content { font-weight: 600; }
/* Open, it is read in full, its own paragraphs kept. */
.notification-item.is-open .notification-content { white-space: pre-line; overflow-wrap: anywhere; }

.notification-date {
  color: var(--ink-faint);
  font: var(--fs-sm) var(--font-ui);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

/* ---------- Announcements ---------- */

/* What Papol emailed a member, as a mail list: a subject and its day to a
   line, in the Inbox's manner, and the letter on a card under the one
   that is open. */
.announcements { margin: 0; padding: 0; list-style: none; }
.announcement { border-radius: var(--radius-lg); transition: background-color var(--motion-fast) var(--ease-out); }
.announcement:hover { background: color-mix(in srgb, var(--ink) 4%, transparent); }
.announcement.is-open, .announcement.is-open:hover { margin: var(--space-1) 0 var(--space-3); background: var(--card); box-shadow: var(--shadow-sm); }
.announcement-head { margin: 0; font: inherit; }
.announcement-toggle,
.announcement-toggle:hover:not(:disabled) {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  column-gap: var(--space-3);
  align-items: baseline;
  width: 100%;
  padding: var(--space-3) var(--space-4);
  border: 0;
  background: none;
  box-shadow: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.announcement-subject { overflow: hidden; font-size: var(--fs-base); line-height: 1.45; white-space: nowrap; text-overflow: ellipsis; }
.announcement.is-open .announcement-subject { font: 600 var(--fs-xl)/1.3 var(--font-serif); white-space: normal; }
.announcement-date { color: var(--ink-faint); font: var(--fs-sm) var(--font-ui); font-variant-numeric: tabular-nums; white-space: nowrap; }

/* The letter itself: a column a line of words is easy to read across,
   its pictures no wider than it. */
.letter { max-width: 640px; padding: 0 var(--space-4) var(--space-4); font-size: 1rem; line-height: var(--lh-prose); overflow-wrap: anywhere; }
/* Its words keep to a line of some seventy letters, counted in em because
   a ch of Georgia is far wider than its average letter; a picture may run
   to the column's edge. */
.letter :is(p, ul, ol, h3, h4, blockquote) { max-width: 32em; }
.letter p { margin: 0 0 var(--prose-gap); }
.letter h3 { margin: var(--space-5) 0 var(--space-2); font: 600 var(--fs-lg)/1.35 var(--font-serif); }
.letter h4 { margin: var(--space-4) 0 var(--space-1); font: 600 var(--fs-base)/1.4 var(--font-ui); }
.letter > :first-child { margin-top: 0; }
.letter > :last-child { margin-bottom: 0; }
.letter img { display: block; max-width: 100%; height: auto; margin: var(--space-1) 0 var(--space-4); border: 1px solid var(--line); border-radius: var(--radius); }
.letter ul { margin: 0 0 var(--prose-gap); padding-left: 22px; }
.letter hr { margin: var(--space-4) 0; border: 0; border-top: 1px solid var(--line); }
.letter code { font: var(--fs-sm) var(--font-mono); }

/* ---------- Admin ---------- */

/* One section at a time, picked from a row of tabs that stays in reach
   as the page scrolls. */
.admin-sections {
  position: sticky;
  top: 0;
  z-index: 5;
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-bottom: 16px;
  padding: 8px 0;
  background: var(--paper);
  border-bottom: 1px solid var(--line);
}

.admin-section {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border: 1px solid transparent;
  border-radius: var(--radius-pill);
  background: transparent;
  font-family: var(--font-ui);
  font-size: var(--fs-sm, var(--fs-xs));
  color: var(--ink-soft);
  box-shadow: none;
  cursor: pointer;
}

.admin-section:hover {
  color: var(--ink);
  background: var(--card);
  border-color: var(--line);
}

.admin-section.active {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--ink-inverse);
}

.admin-section-count {
  min-width: 18px;
  padding: 0 5px;
  border-radius: var(--radius-pill);
  background: var(--red);
  color: var(--ink-inverse);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
  line-height: 1.6;
  text-align: center;
}

.admin-table-picker {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  font-family: var(--font-ui);
  font-size: var(--fs-xs);
  color: var(--ink-soft);
}

.admin-table-picker .papol-select > button.papol-select-field, .admin-table-picker .papol-select-list {
  font-family: var(--font-mono);
  font-size: var(--fs-xs);
}

.admin-table-count {
  color: var(--ink-faint);
  font-variant-numeric: tabular-nums;
}

/* A draft's long name must not push its picker past the panel. */
.admin-message-compose .form-group .papol-select {
  width: 100%;
  max-width: 100%;
}

.admin-table-wrap {
  overflow-x: auto;
  margin-top: 8px;
}

.admin-table {
  border-collapse: collapse;
  font-size: var(--fs-xs);
  font-family: var(--font-mono);
  width: auto;
}

.admin-table th {
  text-align: left;
  padding: 6px 8px;
  border-bottom: 2px solid var(--line);
  color: var(--ink-soft);
  white-space: nowrap;
}

/* Every column header is the button that sorts it, so the header still
   reads as a header — the arrow is the only thing the sort adds. */
.admin-table th button.admin-sort {
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  padding: 0;
  font: inherit;
  color: inherit;
  cursor: pointer;
}

.admin-table th button.admin-sort:hover {
  color: var(--ink);
}

/* The arrow keeps its place whether or not the column is the sorted one,
   so clicking a header never shifts the columns under the pointer. */
.admin-sort-arrow {
  display: inline-block;
  min-width: 8px;
  color: var(--accent);
}

.admin-table td {
  padding: 4px 6px;
  border-bottom: 1px solid var(--line);
  vertical-align: middle;
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.admin-table td input {
  width: 100%;
  min-width: 56px;
  max-width: 100%;
  padding: 4px 6px;
  border: 1px solid transparent;
  border-radius: var(--radius);
  background: transparent;
  font: inherit;
  color: var(--ink);
  text-overflow: ellipsis;
}

.admin-table td input:hover {
  border-color: var(--line);
}

.admin-table td input:focus {
  outline: none;
  border-color: var(--accent);
  background: var(--card);
}

/* The Users panel: people, not cells, so it reads in the page's own face,
   with each count right-aligned under its header. */
.admin-users-head {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-top: 18px;
  flex-wrap: wrap;
}

.admin-users-head h3 {
  margin: 0 auto 0 0;
  font-size: var(--fs-md);
}

.admin-users-head label {
  font-size: var(--fs-xs);
  color: var(--ink-soft);
}

.admin-users-window .papol-select > button.papol-select-field {
  min-height: 0;
  padding: 4px 8px;
  font-size: var(--fs-xs);
}

.admin-users-count {
  margin-left: 4px;
  color: var(--ink-faint);
  font-weight: normal;
  font-variant-numeric: tabular-nums;
}

.admin-users-table {
  font-family: inherit;
  width: 100%;
}

.admin-users-table th.number,
.admin-users-table td.number {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.admin-users-table th.number button.admin-sort {
  flex-direction: row-reverse;
}

.admin-users-table th,
.admin-users-table td {
  padding: 6px 4px;
}

.admin-users-table td.admin-user {
  max-width: 170px;
}

.admin-users-table td.admin-user-when {
  max-width: 140px;
}

.admin-users-table td strong,
.admin-users-table td small {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
}

.admin-users-table small {
  color: var(--ink-faint);
  font-size: var(--fs-2xs, 11px);
}

/* The Usage panel's tables are the Users panel's, with a service's two
   lines of what it is and how it charges under its name. */
.admin-usage-table td.admin-usage-service {
  max-width: 420px;
}

.admin-usage-table td.admin-usage-asked {
  max-width: 230px;
}

.admin-usage-table td.admin-usage-service small,
.admin-usage-table small.admin-usage-wrap {
  white-space: normal;
}

.admin-user-badge {
  margin-left: 6px;
  padding: 0 5px;
  border-radius: var(--radius);
  background: var(--accent-soft, var(--line));
  color: var(--ink-soft);
  font-size: var(--fs-2xs, 10px);
  font-weight: normal;
  vertical-align: 1px;
}
/* Its patch is drawn round its capitals, not round the font's line box,
   which would hang it below the word. */
@supports (text-box: trim-both cap alphabetic) {
  .admin-user-badge { padding-block: 2px; text-box: trim-both cap alphabetic; }
}

.admin-pk {
  color: var(--ink-faint);
  padding: 0 6px;
}

.paper-notes { margin-top: 14px; }
/* A dig on a paper not kept follows the paper's own details, so a line
   parts them; a kept paper's fields run on with no line between. */
.paper-notes-unkept {
  padding-top: 10px;
  border-top: 1px solid var(--line);
}

.inline-thought {
  margin: 10px 0;
}

/* Tinted by who sees it. */
.inline-thought-text {
  margin: 0;
  padding: 8px 12px;
  background: var(--vis-soft, var(--green-soft));
  border-radius: var(--radius);
  font-size: var(--fs-md);
  white-space: pre-wrap;
}

.inline-thought > .inline-edit {
  padding: 8px 12px;
  background: var(--vis-soft, var(--green-soft));
  border-radius: var(--radius);
}

.inline-thought > .inline-edit .inline-edit-box {
  border-color: var(--vis-line, var(--green-line));
}

.inline-thought > .link-button,
.summary-block > .link-button {
  display: block;
  width: 100%;
  padding: 8px 12px;
  border-radius: var(--radius);
  /* The size of the words that will take its place. */
  font-size: var(--fs-md);
  text-align: left;
}

.inline-thought > .link-button {
  background: var(--vis-soft, var(--green-soft));
  color: var(--vis-ink, var(--green-ink));
}

/* Summary sits beside the dig as an equal: same heading level, and its
   text is carded like the dig. */
.summary-block {
  margin-bottom: 14px;
}

.summary-text {
  padding: 8px 12px;
  background: var(--vis-soft, var(--accent-soft));
  border-radius: var(--radius);
  font-size: var(--fs-md);
  white-space: pre-wrap;
}

.summary-block > .inline-edit {
  padding: 8px 12px;
  background: var(--vis-soft, var(--accent-soft));
  border-radius: var(--radius);
}

.summary-block > .inline-edit .inline-edit-box {
  border-color: var(--vis-line, var(--accent-line));
}

.summary-block > .link-button {
  background: var(--vis-soft, var(--accent-soft));
  color: var(--vis-ink, var(--accent));
}

/* Every field of a jacket is headed alike. */
.inline-thought > h4,
.paper-notes h4 {
  margin: 0 0 8px;
}

/* ---------- Markdown prose (summaries and digs) ---------- */

/* The user's own prose, rendered by components/Markdown.jsx. It carries
   its own line breaks, so it drops the pre-wrap the plain-text form leant
   on, and its first and last blocks sit flush inside the tinted card. */
.md {
  white-space: normal;
}

.md > :first-child {
  margin-top: 0;
}

.md > :last-child {
  margin-bottom: 0;
}

.md p {
  margin: 0 0 var(--prose-gap);
}

/* Headings inside a dig are subordinate to the section heading above the
   card, so they start a step below body-emphasis and shrink from there. */
.md-heading {
  font-size: var(--fs-lg);
  margin: 10px 0 4px;
}

.md h5.md-heading {
  font-size: var(--fs-md);
}

.md h6.md-heading {
  font-size: var(--fs-md);
  color: var(--ink-soft);
}

.md-list {
  margin: 0 0 var(--prose-gap) 18px;
}

.md-list .md-list {
  margin-bottom: 0;
}

.md-list li {
  margin-bottom: 2px;
}

/* Code sits on --card: on a tinted card that reads as an inset panel
   without needing a colour of its own. */
.md code {
  font-family: var(--font-mono);
  font-size: var(--fs-sm);
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  padding: 0 4px;
}

.md-code {
  margin: 0 0 var(--prose-gap);
  padding: 6px 9px;
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  overflow-x: auto;
}

.md-code code {
  padding: 0;
  border: none;
  background: none;
  white-space: pre;
}

.md-quote {
  margin: 0 0 var(--prose-gap);
  padding-left: 10px;
  border-left: 2px solid var(--line-strong);
  color: var(--ink-soft);
}

.md-rule {
  border: none;
  border-top: 1px solid var(--line);
  margin: 8px 0;
}

.metrics-subtitle {
  margin-top: 16px;
}

.sql-error {
  margin-top: 12px;
}

.admin-statement {
  font-family: var(--font-mono);
  font-size: var(--fs-xs);
  white-space: pre-wrap;
  word-break: break-word;
}

.admin-row-actions {
  white-space: nowrap;
}

.admin-row-actions button {
  padding: calc(3px + var(--cap-room, 0px)) 10px;
  font-size: var(--fs-xs);
  margin-right: 6px;
}

.admin-row-actions .link-button {
  font-size: var(--fs-xs);
}

.admin-sql {
  width: 100%;
  padding: 9px 11px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  font-family: var(--font-mono);
  font-size: var(--fs-sm);
  background: var(--card);
  margin-bottom: 8px;
  resize: vertical;
}

.admin-sql:focus {
  outline: none;
  border-color: var(--accent);
}

.admin-sql-result {
  margin-top: 12px;
}

.feature-state-list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.feature-state {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 12px 0;
  border-top: 1px solid var(--line);
}

.feature-state:first-child {
  border-top: none;
  padding-top: 0;
}

.feature-state-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.feature-state-body span {
  font-size: var(--fs-sm);
  color: var(--ink-soft);
}

.feature-state-body code {
  font-family: var(--font-mono);
  font-size: var(--fs-2xs);
  color: var(--ink-faint);
}

/* The admin's Aids: who may have reading aids prepared, each on a switch,
   and the box that finds somebody to add. */
.aids-list {
  margin-top: var(--space-2);
}

/* A chosen project's Auto aids: a tick and its name, before Remove. */
.aids-auto {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-family: var(--font-ui);
  font-size: var(--fs-sm);
  color: var(--ink-soft);
  white-space: nowrap;
  cursor: pointer;
}

.aids-auto input {
  width: 14px;
  height: 14px;
  margin: 0;
  accent-color: var(--accent);
}

.aids-find {
  margin-top: var(--space-3);
  max-width: 520px;
}

.aids-found {
  margin-top: var(--space-2);
}

.aids-found li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  padding: var(--space-2);
  font-family: var(--font-ui);
  font-size: var(--fs-md);
}

/* ---------- Comments ---------- */

.comment-section h4 {
  margin-bottom: 14px;
}

.comment-compose {
  margin-bottom: 10px;
}

.paper-dig .talk-card.is-inline { border: 0; border-radius: 0; background: none; box-shadow: none; max-height: none; overflow: visible; }
.paper-dig .talk-card.is-inline .talk-card-body { overflow: visible; padding: 0; }
.paper-dig .talk-card.is-inline .talk-card-error { margin-left: 0; }
/* Written, the dig is carded like the summary: private, so tinted blue. */
.paper-dig .talk-posts { padding: 0; }
.paper-dig .talk-post { margin: 0; padding: 6px 12px 8px; border-radius: var(--radius); background: var(--accent-soft); }
.paper-dig .talk-post-body { max-width: 34em; font-size: var(--fs-md); line-height: var(--lh-prose); }
.paper-dig .talk-post-body :is(p, ol, ul) { margin-bottom: var(--prose-gap); }
.paper-dig .talk-post-body > :last-child { margin-bottom: 0; }
.paper-dig .talk-dig-new { padding: 0; }

.no-comments, .panel-note {
  color: var(--ink-faint);
  font-style: italic;
}

.panel-note {
  margin-bottom: 16px;
  font-size: var(--fs-md);
}

.board-create { margin-top: 12px; }

body.board-workspace-open { overflow: hidden; }
body.board-workspace-open .app { max-width: none; padding: 0; }
body.board-workspace-open .app > .topnav,
body.board-workspace-open .app > .way-bar,
body.board-workspace-open .app > .way-foot,
body.board-workspace-open .feedback-button { display: none; }
body.board-workspace-open .main-content { display: block; padding: 0; }
.infinite-board { position: fixed; inset: 0; z-index: 100; overflow: hidden; background: var(--paper-sunken); font-family: var(--font-serif); }
.board-toolbar { position: absolute; inset: 0 0 auto; min-height: 55px; }
.board-toolbar button { padding: calc(6px + var(--cap-room, 0px)) 12px; border-radius: var(--radius); box-shadow: none; font-family: var(--font-ui); font-size: var(--fs-xs); line-height: 1.5; }
/* The way home, drawn as the house the desktop toolbar and the viewer both
   wear, so one glyph means one thing everywhere in Papol. */
/* The way back to where the board is kept, beside the house that leaves for
   Papol. Worded, because unlike the house it names what it returns to. */
.board-toolbar-title { min-width: 100px; border: 1px solid transparent; padding: 6px 8px; background: transparent; color: var(--ink); font: 600 var(--fs-lg) var(--font-serif); }
.board-toolbar-title:focus { outline: none; border-color: var(--accent-line); background: var(--paper); }
.board-toolbar-title[readonly] { cursor: default; }
.board-toolbar-title[readonly]:focus { border-color: transparent; background: transparent; }
/* Stands in the row after the name rather than pinned to the bar's centre:
   pinned there, a long name or a narrow window (a tablet) ran the two into
   each other. It gives way first when the row is short of room. */
.board-toolbar-project { flex: 0 1 auto; min-width: 0; overflow: hidden; padding: 2px var(--space-2); border: 1px solid var(--accent-line); border-radius: var(--radius-pill); background: var(--accent-soft); color: var(--accent); font: 600 var(--fs-2xs) var(--font-ui); text-decoration: none; text-overflow: ellipsis; white-space: nowrap; }
.board-toolbar-project:hover { border-color: var(--accent); }
.board-toolbar-edited { flex: 0 100 auto; min-width: 0; overflow: hidden; color: var(--ink-faint); cursor: default; font: var(--fs-2xs) var(--font-ui); user-select: none; white-space: nowrap; text-overflow: ellipsis; }
@media (max-width: 900px) { .board-toolbar-edited { display: none; } }
.board-readonly-badge { border-color: var(--line-strong); background: var(--paper); color: var(--ink-soft); }
.board-toolbar-spacer { flex: 1; }
.board-toolbar .board-tidy-button { display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--line-strong); background: var(--card); color: var(--ink-soft); }
.board-toolbar .board-tidy-button:hover:not(:disabled), .board-toolbar .board-tidy-button:focus-visible { border-color: var(--accent); outline: none; background: var(--accent-soft); color: var(--accent); }
.board-tidy-glyph { width: 18px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.4; }
.board-actions-menu { position: relative; flex: none; }
.board-actions-menu summary { display: flex; align-items: center; justify-content: center; gap: 2px; width: 30px; height: 30px; border: 1px solid var(--line-strong); border-radius: var(--radius); background: var(--card); color: var(--ink-soft); cursor: pointer; list-style: none; }
.board-actions-menu summary::-webkit-details-marker { display: none; }
.board-actions-menu summary:hover, .board-actions-menu summary:focus-visible, .board-actions-menu[open] summary { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); outline: none; }
.board-actions-menu summary i { width: 3px; height: 3px; border-radius: 50%; background: currentColor; }
.board-actions-popover { position: absolute; z-index: 50; top: calc(100% + 5px); right: 0; min-width: 150px; padding: 4px; }
.board-toolbar .board-actions-popover button { width: 100%;color: var(--red); text-align: left; }
.board-toolbar .board-actions-popover button:hover:not(:disabled), .board-toolbar .board-actions-popover button:focus-visible { background: var(--red-soft); color: var(--red); }
.board-card-count { color: var(--ink-faint); font: var(--fs-xs) var(--font-ui); white-space: nowrap; }
.board-card-count strong { color: var(--ink-soft); font-weight: 650; }
.board-viewport { position: absolute; inset: 55px 0 0; overflow: hidden; touch-action: none; cursor: default; background-color: var(--paper-sunken); background-image: radial-gradient(circle, var(--line-strong) var(--board-grid-dot), transparent var(--board-grid-dot)); background-position: var(--board-grid-x) var(--board-grid-y); background-size: var(--board-grid-size) var(--board-grid-size); }
.board-viewport:active { cursor: default; }
.board-viewport.file-dragging { background-color: var(--accent-soft); }
.board-marquee { position: absolute; z-index: 3; border: 1px solid var(--accent); background: rgba(var(--accent-rgb), .1); pointer-events: none; }
.board-selection-menu { position: fixed; z-index: 45; top: 64px; left: 50%; display: flex; align-items: center; gap: 10px; transform: translateX(-50%); padding: 5px 6px 5px 12px; border-color: var(--accent-line); border-radius: var(--radius-pill); color: var(--ink-soft); font: var(--fs-xs) var(--font-ui); }
.board-selection-menu button { padding: calc(5px + var(--cap-room, 0px)) 10px; border: 0; border-radius: var(--radius-pill); background: var(--accent); color: white; box-shadow: none; font: 600 var(--fs-xs) var(--font-ui); }
.board-new-hint { position: fixed; z-index: 46; top: 66px; left: 50%; display: flex; align-items: center; gap: 12px; transform: translateX(-50%); max-width: min(520px, calc(100vw - 32px)); padding: 9px 10px 9px 14px; border-color: var(--accent-line); color: var(--ink-soft); font: var(--fs-sm) var(--font-ui); }
.board-new-hint span { min-width: 0; }
.board-new-hint button { width: 24px; height: 24px; flex: none; padding: var(--cap-room, 0px) 0;border-radius: 50%;color: var(--ink-faint); font: var(--fs-lg) var(--font-ui); line-height: 1; }
.board-drop-target { position: fixed; z-index: 4; inset: 75px 20px 20px; display: grid; place-items: center; border: 2px dashed var(--accent-line); border-radius: var(--radius); background: color-mix(in srgb, var(--accent-soft) 72%, transparent); color: var(--accent); font: var(--fs-base) var(--font-ui); pointer-events: none; }
.board-stage { position: absolute; left: 0; top: 0; width: 1px; height: 1px; transform-origin: 0 0; will-change: transform; }
.board-booklet { --booklet-line: #8d99a8; position: absolute; z-index: 0; left: 0; top: 0; width: 24px; pointer-events: none; transition: height 180ms cubic-bezier(.22,.9,.3,1); }
.board-booklet::before { content: ''; position: absolute; top: 74px; bottom: 18px; left: 10px; width: 2px; border-radius: 2px; background: var(--booklet-line); }
.board-booklet::after { content: ''; position: absolute; top: 74px; left: 10px; width: 12px; height: 2px; border-radius: 2px; background: var(--booklet-line); }
.board-booklet-spine { position: absolute; z-index: 3; top: 66px; bottom: 8px; left: 0; width: 22px; padding: 0;border-radius: 8px;pointer-events: auto; cursor: grab; }
.board-booklet-spine:active { cursor: grabbing; }
.board-booklet-spine:hover:not(:disabled) { border: 0; background: color-mix(in srgb, var(--booklet-line) 9%, transparent); box-shadow: none; }
.board-booklet:has(.board-booklet-spine:hover), .board-booklet.selected { --booklet-line: var(--accent); }
.board-booklet.drop-active { --booklet-line: var(--accent); }
.board-booklet.drop-active::before { width: 3px; box-shadow: 0 0 0 5px color-mix(in srgb, var(--accent) 12%, transparent); }
.board-booklet.drop-active .board-booklet-heading { border-bottom-color: var(--accent); }
.board-booklet.drop-active .board-booklet-title { color: var(--accent); }
.board-booklet.selected::before { width: 3px; box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 10%, transparent); }
.board-booklet.collection { box-sizing: border-box; pointer-events: auto; }
.board-booklet.collection::before { display: none; }
.board-booklet.collection::after { display: block; z-index: -1; top: 76px; right: 0; bottom: 0; left: 0; box-sizing: border-box; width: auto; height: auto; border: 1px dashed var(--line-strong); border-radius: 14px; background: transparent; }
.board-booklet.collection.auto-arrange::after { border-style: solid; }
.board-booklet.collection.moving-active::after, .board-booklet.collection.drop-active::after { border-color: var(--accent); background: color-mix(in srgb, var(--accent-soft) 55%, transparent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 10%, transparent); }
.board-booklet.collection.moving-active { transition: none; }
.board-booklet.collection.selected::after { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 10%, transparent); }
.board-booklet.collection .board-booklet-spine { z-index: 1; inset: 76px 0 0; width: auto; border-radius: 14px; background: rgba(0,0,0,.001); cursor: grab; touch-action: none; }
.board-booklet.collection:has(.board-booklet-spine:hover)::after { border-color: var(--accent-line); }
.board-booklet.collection:has(.board-booklet-spine:active)::after { border-color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 10%, transparent); }
.board-booklet.collection .board-booklet-heading { top: 0; left: 12px; width: calc(100% - 24px) !important; height: 36px; }
.board-booklet.collection .board-booklet-header { top: 36px; left: 12px; width: calc(100% - 24px) !important; }
.board-booklet.collection .board-booklet-title { color: var(--ink-soft); font-family: var(--font-ui); }
.board-booklet-heading { position: absolute; top: 0; left: 0; box-sizing: border-box; max-width: 420px; height: 36px; border-bottom: 1px solid var(--line-strong); pointer-events: none; }
.board-booklet-header { position: absolute; top: 36px; left: 0; box-sizing: border-box; max-width: 420px; height: 34px; pointer-events: none; }
.board-booklet-title { display: block; width: 100%; height: 35px; margin: 0; padding: 3px 5px; overflow: hidden; border: 1px solid transparent; border-radius: 6px 6px 0 0; background: transparent; box-shadow: none; color: var(--ink); font: 650 var(--fs-xl) var(--font-serif); text-align: left; text-overflow: ellipsis; white-space: nowrap; pointer-events: auto; }
.board-booklet-title:is(button) { cursor: grab; }
.board-booklet-title:is(button):active { cursor: grabbing; }
.board-booklet-title:hover { border-color: var(--line-strong); background: color-mix(in srgb, var(--card) 88%, transparent); }
.board-booklet-title:focus { outline: 2px solid var(--accent-soft); border-color: var(--accent); background: var(--card); }
.board-booklet-title.empty { color: var(--ink-faint); font-style: italic; }
.board-booklet-header-text { display: block; width: 100%; height: 33px; margin: 0; padding: 6px 5px; overflow: hidden; resize: none; border: 1px solid transparent; border-radius: 0 0 6px 6px; background: transparent; box-shadow: none; color: var(--ink-soft); font: var(--fs-sm) var(--font-serif); line-height: 1.35; text-align: left; white-space: pre-wrap; pointer-events: auto; }
.board-booklet-header-text:is(button) { cursor: grab; }
.board-booklet-header-text:is(button):active { cursor: grabbing; }
.board-booklet-header-text:hover { border-color: var(--line-strong); background: color-mix(in srgb, var(--card) 88%, transparent); }
.board-booklet-header-text:focus { outline: 2px solid var(--accent-soft); border-color: var(--accent); background: var(--card); }
.board-booklet-header-text.empty { color: var(--ink-faint); font-family: var(--font-ui); font-size: var(--fs-xs); font-style: italic; }
.board-booklet-branch { position: absolute; z-index: 4; left: 10px; height: 1px; border-radius: 1px; background: var(--booklet-line); pointer-events: auto; transition: transform 180ms cubic-bezier(.22,.9,.3,1); }
.board-booklet-branch::before { content: ''; position: absolute; inset: -15px 0; }
/* A group's options: a quiet ⋯ at the end of its heading, shown on hover,
   and once the group is selected a bar just above the heading. Both keep
   their size on screen whatever the zoom, as the card actions do. An empty
   header's prompt waits for the same hover, so an untouched group is only
   its title. */
.board-booklet-heading.has-options .board-booklet-title { padding-right: calc(34px * var(--board-ui-scale)); }
.board-group-more { position: absolute; z-index: 1; top: 50%; right: 2px; display: grid; place-items: center; width: 28px; height: 28px; padding: 4px; border-radius: 50%; color: var(--ink-soft); opacity: 0; translate: 0 -50%; scale: var(--board-ui-scale); transform-origin: right center; pointer-events: auto; transition: opacity var(--motion-fast) var(--ease-out), background-color var(--motion-fast) var(--ease-out); }
.board-group-more > svg, .board-group-options .item-action > svg { display: block; width: 20px; height: 20px; }
.board-group-more .action-glyph, .board-group-options .action-glyph { fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
.board-group-more .action-glyph-fill { fill: currentColor; stroke: none; }
.board-booklet:hover .board-group-more, .board-group-more:focus-visible, .board-group-more[aria-expanded='true'] { opacity: 1; }
.board-group-more:hover:not(:disabled), .board-group-more[aria-expanded='true'] { background: var(--accent-soft); color: var(--accent); }
.board-booklet-header-text.empty:is(button) { opacity: 0; transition: opacity var(--motion-fast) var(--ease-out); }
.board-booklet:hover .board-booklet-header-text.empty, .board-booklet.selected .board-booklet-header-text.empty, .board-booklet-header-text.empty:focus-visible { opacity: 1; }
.board-group-options-anchor { position: absolute; left: 0; top: 0; width: 0; height: 0; }
.board-group-options { position: absolute; right: 0; bottom: calc(6px * var(--board-ui-scale)); scale: var(--board-ui-scale); transform-origin: bottom right; font-family: var(--font-ui); line-height: 1.35; cursor: default; }
.board-group-options.below { top: 40px; bottom: auto; transform-origin: top right; }
.board-group-options-surface { display: flex; align-items: center; gap: 2px; width: max-content; padding: 3px; border-radius: 999px; backdrop-filter: blur(8px); }
.board-group-options-kind { padding: 0 8px 0 11px; color: var(--ink-faint); font: 650 var(--fs-2xs) var(--font-ui); letter-spacing: .045em; text-transform: uppercase; white-space: nowrap; }
.board-group-arrange { display: flex; gap: 2px; margin-right: 3px; padding: 2px; border-radius: 999px; background: color-mix(in srgb, var(--ink) 6%, var(--card)); }
.board-group-arrange button { display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 11px 0 8px; border-radius: 999px; color: var(--ink-soft); font: 600 var(--fs-xs) var(--font-ui); white-space: nowrap; --cap-room: 0px; }
.board-group-arrange button > svg { width: 17px; height: 17px; }
.board-group-arrange button:hover:not(:disabled) { color: var(--ink); }
.board-group-arrange button[aria-checked='true'] { background: var(--card); color: var(--accent); box-shadow: 0 1px 2px rgba(var(--shade-rgb), .14), 0 0 0 1px var(--accent-line); }
.board-group-options-divider { width: 1px; height: 20px; margin: 0 3px; background: var(--line); }
/* A tidy, an arrange or a reset glides what it moves, and then says what
   it did, with the way back, at the foot of the canvas. */
.board-stage.board-gliding .board-canvas-card,
.board-stage.board-gliding .board-booklet { transition: transform 180ms cubic-bezier(.22,.9,.3,1), width 180ms cubic-bezier(.22,.9,.3,1), height 180ms cubic-bezier(.22,.9,.3,1); }
.board-notice { position: fixed; z-index: 45; bottom: 22px; left: 50%; display: flex; align-items: center; gap: 12px; max-width: calc(100vw - 32px); padding: 6px 6px 6px 16px; transform: translateX(-50%); border-radius: var(--radius-pill); color: var(--ink); font: var(--fs-sm) var(--font-ui); }
.board-notice span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.board-notice button { padding: calc(5px + var(--cap-room, 0px)) 12px; border-radius: var(--radius-pill); color: var(--accent); font: 600 var(--fs-sm) var(--font-ui); }
.board-notice button:hover:not(:disabled) { background: var(--accent-soft); }
.board-notice:not(:has(button)) { padding-right: 16px; }
@media (hover: none) {
  .board-group-more { opacity: 1; }
}
@media (any-pointer: coarse) {
  .board-group-arrange button { height: 36px; }
}
.board-card-drag-handle { position: absolute; z-index: -1; top: -5px; left: -5px; display: grid; width: 58px; height: 54px; place-items: center; padding: 0; border: 2px solid var(--ink-faint); border-radius: 18px 9px 16px 7px; backface-visibility: hidden; background: linear-gradient(145deg, var(--card) 8%, var(--paper) 78%); box-shadow: inset 2px 2px color-mix(in srgb, var(--card) 72%, transparent), 2px 4px 9px rgba(var(--shade-rgb), .22); opacity: 0; pointer-events: none; transform: translate3d(-18px, -15px, 0) rotate(-5deg); will-change: opacity; cursor: grab; transition: opacity .12s ease, border-color .14s ease, box-shadow .14s ease, z-index 0s .12s; }
.board-card-drag-handle span { width: 27px; height: 23px; border-radius: 7px; backface-visibility: hidden; background: repeating-linear-gradient(0deg, var(--ink-faint) 0 2px, transparent 2px 6px); opacity: .82; transform: translateZ(0); }
.board-card-drag-handle.grip-visible, .board-card-drag-handle:hover, .board-card-drag-handle:focus-visible, .board-card-drag-handle:active { opacity: 1; pointer-events: auto; }
.board-card-drag-handle:hover, .board-card-drag-handle:focus-visible { border-color: var(--accent); outline: none; box-shadow: inset 2px 2px color-mix(in srgb, var(--card) 80%, transparent), 3px 6px 13px rgba(var(--accent-rgb), .28); }
.board-card-drag-handle.grip-foreground { z-index: 4; box-shadow: inset 2px 2px color-mix(in srgb, var(--card) 84%, transparent), 4px 8px 17px rgba(var(--accent-rgb), .3); transition: opacity .12s ease, border-color .14s ease, box-shadow .14s ease, z-index 0s; }
.board-canvas-card > .board-card-drag-handle.grip-dragging { z-index: 4; opacity: 1; pointer-events: auto; }
.board-canvas-card.selected > .board-card-drag-handle:not(.grip-visible):not(.grip-dragging) { opacity: 0; pointer-events: none; }
.board-card-drag-handle:active { cursor: grabbing; }
.board-canvas-card.booklet-reorder-peer { z-index: 3; transition: transform 180ms cubic-bezier(.22,.9,.3,1), box-shadow 180ms ease, scale 180ms ease; }
.board-canvas-card.booklet-reordering { z-index: 5; transition: none; box-shadow: 0 16px 36px rgba(var(--shade-rgb), .22); cursor: grabbing; }
.board-canvas-card { position: absolute; left: 0; top: 0; isolation: isolate; width: 300px; max-height: 520px; overflow: visible; border: 1px solid var(--line-strong); border-radius: 10px; background: var(--card); box-shadow: 0 2px 5px rgba(var(--shade-rgb), .09), 0 9px 24px rgba(var(--shade-rgb), .08); cursor: default; user-select: none; contain: layout style; will-change: transform; }
.board-canvas-card.selected { z-index: 2; outline: 2px solid var(--accent); outline-offset: 3px; border-color: var(--accent-line); border-radius: 10px; box-shadow: 0 6px 20px rgba(var(--accent-rgb), .16); }
.board-canvas-card.selected > .board-card-header,
.board-canvas-card.selected > .board-card-content { pointer-events: none; }
.board-canvas-card.selected .board-card-action-menu,
.board-canvas-card.selected .board-editable-text,
.board-canvas-card.selected .board-youtube-description,
.board-canvas-card.selected .board-inline-text-editor { pointer-events: auto; }
.board-canvas-card.selected > .board-card-content,
.board-canvas-card.selected > .board-card-content * { user-select: none; }
.board-card-header { position: relative; z-index: 1; display: flex; align-items: center; justify-content: space-between; min-height: 36px; padding: 5px 7px 5px 10px; border-bottom: 1px solid var(--line); border-radius: 9px 9px 0 0; background: color-mix(in srgb, var(--paper) 72%, var(--card)); }
.board-card-kind { display: inline-flex; align-items: center; gap: 7px; min-width: 0; color: var(--ink-faint); font: 650 var(--fs-2xs) var(--font-ui); letter-spacing: .045em; text-transform: uppercase; }
.board-card-kind i { display: inline-flex; width: 17px; height: 17px; align-items: center; justify-content: center; border: 1px solid var(--line-strong); border-radius: 5px; background: var(--card); color: var(--ink-soft); font-style: normal; font-size: 15px; font-weight: 700; line-height: 1; text-align: center; }
.board-canvas-card.youtube .board-card-kind i,
.board-canvas-card.bilibili .board-card-kind i { padding-left: 1px; font-size: 11px; }
.board-canvas-card.excerpt .board-card-kind i svg { display: block; width: 14px; height: 14px; fill: currentColor; }
.board-canvas-card.webpage .board-card-kind i { font-weight: 900; -webkit-text-stroke: .7px currentColor; }
.board-card-action-menu .item-actions-surface { z-index: 4; scale: var(--board-ui-scale); transform-origin: top left; }
.board-card-action-menu.place-left-start .item-actions-surface { transform-origin: top right; }
.board-card-action-menu.place-right-end .item-actions-surface { transform-origin: bottom left; }
.board-card-action-menu.place-left-end .item-actions-surface { transform-origin: bottom right; }
.board-card-content { position: relative; z-index: 1; overflow: hidden; border-radius: 0 0 9px 9px; background: var(--card); }
.board-canvas-card img { display: block; width: 100%; max-height: 380px; object-fit: contain; background: var(--paper); pointer-events: none; }
.board-image-loading { display: grid; width: 100%; aspect-ratio: 4 / 3; place-items: center; background: var(--paper); }
.board-image-error { display: grid; width: 100%; min-height: 96px; place-items: center; color: var(--ink-faint); background: var(--paper); font: var(--fs-sm) var(--font-ui); }
.board-canvas-card.youtube .board-image-loading, .board-canvas-card.bilibili .board-image-loading, .board-canvas-card.webpage .board-image-loading { aspect-ratio: 16 / 9; }
.board-link-placeholder { aspect-ratio: 16 / 9; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; background: var(--paper); color: var(--ink-soft); font: var(--fs-sm) var(--font-ui); }
.board-link-placeholder > span:first-child { color: var(--accent); font-size: 24px; }
.board-canvas-card.webpage img,
.board-canvas-card.youtube img,
.board-canvas-card.bilibili img { aspect-ratio: 16 / 9; height: auto; max-height: none; object-fit: cover; background: transparent; }
/* A link card is one size whatever it links to: the picture in the same
   16:9 frame as the placeholder (a page from its top), the title in two
   lines' room. */
.board-canvas-card.webpage img { object-position: top; }
.board-canvas-card:is(.webpage, .youtube, .bilibili) .board-youtube-description {
  display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere;
  box-sizing: content-box; height: 2lh;
}
.board-canvas-card p { margin: 0; padding: 14px; white-space: pre-wrap; user-select: text; cursor: text; }
.board-canvas-file { display: flex; align-items: center; gap: 10px; width: auto; margin: 0; padding: 16px 14px; overflow-wrap: anywhere; text-align: left; color: var(--accent); background: var(--card); font: var(--fs-sm) var(--font-ui); }
.board-canvas-file > span:first-child { display: grid; width: 28px; height: 28px; flex: none; place-items: center; border: 1px solid var(--accent-line); border-radius: 6px; background: var(--accent-soft); }
.board-resize-handle { position: absolute; z-index: 3; right: -7px; bottom: -7px; width: 14px; height: 14px; padding: 0; border: 1px solid var(--accent); border-radius: 50%; background: var(--card); box-shadow: 0 1px 3px rgba(var(--shade-rgb), .2); opacity: 0; pointer-events: none; cursor: nwse-resize; transition: opacity .14s ease, transform .14s ease; }
.board-canvas-card:hover > .board-resize-handle,
.board-canvas-card.selected > .board-resize-handle,
.board-resize-handle:focus-visible,
.board-resize-handle:active { opacity: 1; pointer-events: auto; }
.board-youtube-description { margin: 0; padding: 12px 14px; border-top: 1px solid var(--line); cursor: text; }
.board-editable-text { cursor: text; }
.board-canvas-card.comment .board-editable-text { -webkit-user-select: none; user-select: none; }
.board-youtube-description.empty { color: var(--ink-faint); font-family: var(--font-ui); font-size: var(--fs-xs); font-style: italic; }
.board-excerpt-source { display: block; margin: 0; padding: 10px 14px; border-top: 1px solid var(--line); color: var(--accent); background: var(--paper); font: var(--fs-xs) var(--font-ui); text-decoration: none; }
.board-excerpt-source:hover { text-decoration: underline; text-underline-offset: 2px; }
.board-excerpt-text { margin: 0; padding: 16px 16px 14px; border: 0; color: var(--ink); font: var(--fs-sm) var(--font-serif); line-height: 1.55; white-space: pre-wrap; -webkit-user-select: none; user-select: none; }
.board-staging { position: absolute; z-index: 20; top: 18px; right: 18px; display: flex; flex-direction: column; width: min(292px, calc(100vw - 36px)); max-height: calc(100% - 36px); overflow: hidden; border: 1px solid var(--line-strong); border-radius: var(--radius-lg); background: color-mix(in srgb, var(--card) 96%, transparent); box-shadow: 0 12px 34px rgba(var(--shade-rgb), .18); font-family: var(--font-ui); touch-action: auto; }
.board-staging > header { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; padding: 11px 13px 9px; border-bottom: 1px solid var(--line); }
.board-staging > header strong { color: var(--ink); font-size: var(--fs-sm); }
.board-staging > header span { color: var(--ink-faint); font-size: var(--fs-2xs); }
.board-staging-list { display: grid; gap: 9px; padding: 9px; overflow: auto; }
.board-staging-card { min-width: 0; overflow: hidden; box-shadow: 0 2px 7px rgba(var(--shade-rgb), .08); cursor: grab; user-select: none; }
.board-staging-card:active { cursor: grabbing; }
.board-staging-card-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 7px 9px; border-bottom: 1px solid var(--line); background: var(--paper); }
.board-staging-kind { color: var(--accent); font-size: var(--fs-2xs); font-weight: 700; letter-spacing: .04em; text-transform: uppercase; }
.board-staging-card blockquote { display: -webkit-box; margin: 0; padding: 11px 12px; overflow: hidden; color: var(--ink); font: var(--fs-sm) var(--font-serif); line-height: 1.45; overflow-wrap: anywhere; white-space: pre-wrap; -webkit-box-orient: vertical; -webkit-line-clamp: 5; }
.board-staging-card > img { display: block; width: auto; height: auto; max-width: 100%; max-height: 170px; margin: 0 auto; object-fit: contain; background: var(--paper); }
.board-staging-image-loading { display: grid; min-height: 96px; place-items: center; background: var(--paper); }
.board-staging-comment { display: -webkit-box; margin: 0; padding: 8px 10px; overflow: hidden; border-top: 1px solid var(--line); color: var(--ink-soft); font: var(--fs-xs) var(--font-serif); line-height: 1.4; overflow-wrap: anywhere; white-space: pre-wrap; -webkit-box-orient: vertical; -webkit-line-clamp: 3; }
.board-staging-card footer { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; padding: 5px 7px 5px 10px; border-top: 1px solid var(--line); }
.board-staging-card a { min-width: 0; overflow: hidden; color: var(--accent); font-size: var(--fs-2xs); text-decoration: none; text-overflow: ellipsis; white-space: nowrap; }
.board-staging-card a:hover { text-decoration: underline; }
.board-staging-card button { flex: none; width: 24px; height: 24px; padding: var(--cap-room, 0px) 0;color: var(--ink-faint); font-size: var(--fs-lg); line-height: 1; }
.board-inline-text-editor { width: 100%; margin-top: 8px; border: 1px solid var(--accent); border-radius: var(--radius); background: var(--card); overflow: hidden; }
.board-inline-description { display: block; width: 100%; margin: 0; padding: 7px; resize: vertical; border: 0; border-radius: 0; background: var(--card); color: var(--ink); font: var(--fs-sm) var(--font-serif); user-select: text; }
.board-inline-description:focus { outline: 2px solid var(--accent-soft); }
.board-inline-format { display: flex; gap: 2px; padding: 3px; border-bottom: 1px solid var(--line); background: var(--paper); }
.board-inline-format button { width: 27px; min-width: 27px; padding: calc(3px + var(--cap-room, 0px)) 5px;color: var(--ink-soft); font-size: var(--fs-base); line-height: 1; }
.board-inline-format button:nth-child(1) { text-align: left; }
.board-inline-format button:nth-child(2) { text-align: center; }
.board-inline-format button:nth-child(3) { text-align: right; }
.board-inline-format button.active { background: var(--accent-soft); color: var(--accent); }
.board-align-glyph { display: block; width: 18px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; }
.board-youtube-loading .board-placeholder-progress { width: 240px; }
.board-youtube-loading { position: absolute; left: 0; top: 0; display: flex; align-items: center; justify-content: center; gap: 10px; width: 300px; min-height: 170px; border: 1px solid var(--line); border-radius: 2px; background: var(--card); color: var(--ink-soft); box-shadow: 0 1px 6px rgba(25,35,50,.18); user-select: none; touch-action: none; font: var(--fs-sm) var(--font-ui); will-change: transform; }
.board-canvas-error { position: fixed; z-index: 120; top: 68px; left: 50%; transform: translateX(-50%); padding: 8px 14px; background: var(--red-soft); color: var(--red); border: 1px solid var(--red-line); }

@media (prefers-reduced-motion: reduce) {
  .board-booklet,
  .board-booklet-branch,
  .board-card-drag-handle,
  .board-canvas-card.booklet-reorder-peer,
  .board-stage.board-gliding .board-canvas-card,
  .board-stage.board-gliding .board-booklet { transition-duration: 0ms; }
}

@media (max-width: 700px) {
  .board-toolbar { gap: 6px; min-height: 55px; padding: 7px 10px; overflow: visible; }
  .board-toolbar .board-home { width: 40px; height: 40px; }
  .board-toolbar-title { flex: 1; width: 0; min-width: 0; max-width: none; padding-inline: 5px; overflow: hidden; text-overflow: ellipsis; }
  .board-toolbar-edited,
  .board-toolbar > .experimental-badge { display: none; }
  .board-card-count { display: none; }
  .board-toolbar-spacer { display: none; }
  .board-toolbar .board-tidy-button { width: 40px; height: 40px; padding: 0; justify-content: center; }
  .board-tidy-button span { display: none; }
  .board-actions-menu summary { width: 40px; height: 40px; }
  .board-actions-popover { top: calc(100% + 3px); min-width: 170px; }
  .board-toolbar .board-actions-popover button { min-height: 42px; }
  .board-selection-menu { top: 63px; width: max-content; max-width: calc(100vw - 20px); justify-content: center; flex-wrap: wrap; gap: 6px; padding: 6px 7px 6px 10px; border-radius: 12px; }
  .board-selection-menu button { min-height: 36px; padding: calc(7px + var(--cap-room, 0px)) 11px; }
  .board-new-hint { top: 63px; width: calc(100vw - 20px); font-size: var(--fs-xs); }
  .board-new-hint button { width: 32px; height: 32px; }
  .board-card-action-menu .item-actions-surface { top: 8px; right: 0; bottom: auto; left: auto; transform-origin: top right; }
  .board-resize-handle { right: -14px; bottom: -14px; width: 28px; height: 28px; scale: var(--board-ui-scale); }
  .board-booklet-spine { left: calc(-6px * var(--board-ui-scale)); width: calc(32px * var(--board-ui-scale)); }
  .board-group-options-kind, .board-group-arrange button > span { display: none; }
  .board-group-arrange button { padding: var(--cap-room, 0px) 9px; }
  .board-inline-format button { width: 36px; min-width: 36px; min-height: 34px; }
  .board-inline-description { font-size: 16px; }
  .board-staging { top: 10px; right: 10px; width: min(290px, calc(100vw - 20px)); max-height: 48%; }
  .board-canvas-error { top: 63px; width: calc(100vw - 20px); }
}

@media (max-width: 560px) {
  /* The shelves' rows stack: no line of column names, and each control
     says what it is. */
  .shelf-manager-cols { display: none; }

  .shelf-manager .shelf-manager-row {
    grid-template-columns: 4px auto minmax(0, 1fr);
    column-gap: 12px;
  }

  .shelf-manager-row .shelf-name-block { grid-column: 2 / -1; }

  .shelf-manager-row .shelf-visibility-toggle { grid-column: 2; }

  .shelf-manager-row .shelf-default { grid-column: 3; justify-self: start; justify-content: flex-start; }

  .shelf-manager-row .shelf-aids { grid-column: 2 / -1; justify-self: start; justify-content: flex-start; }

  .shelf-default span, .shelf-aids span { display: inline; }

  .app {
    padding: 16px 12px 48px;
  }

  /* The masthead stays one row: the brand, then About and Mac app at the
     right beside Sign in. */
  .topnav {
    align-items: center;
    column-gap: 8px;
    padding-bottom: 10px;
  }

  .topnav .whoami-name {
    display: none; /* the avatar alone is the profile link on phones */
  }

  .nav-avatar {
    margin-right: 0; /* no name after it on phones */
  }

  .topnav nav {
    gap: 10px;
    flex-wrap: nowrap;
  }

  /* The room above the word matches the room and rule under it, so the
     word stands on the same centre line as Sign in's. */
  .topnav nav a {
    white-space: nowrap;
    padding-top: 4px;
    font-family: var(--font-ui);
    font-size: var(--fs-sm);
  }

  /* The announcement and its link each keep whole: the link drops to a
     second line rather than both breaking mid-sentence side by side. */
  .macos-download-banner {
    flex-wrap: wrap;
    row-gap: 2px;
  }

  /* The paper page's title and its authors get the whole width; the shelf
     control and the author checkbox go under them instead of squeezing
     the words into a column a few words wide. */
  .detail-title-row,
  .detail-authors-row {
    flex-wrap: wrap;
    gap: 8px 16px;
  }

  .detail-title-row h2,
  .detail-authors-row .authors {
    flex-basis: 100%;
  }

  /* A board's name keeps its badge beside it; the pair takes the row. */
  .detail-title-row .board-jacket-heading { flex-basis: 100%; }
  .detail-title-row .board-jacket-heading h2 { flex-basis: auto; }
  /* In a project its only tool is the bin, which stays beside the name. */
  .project-boards-view .detail-title-row { flex-wrap: nowrap; align-items: flex-start; }
  .project-boards-view .detail-title-row .board-jacket-heading { flex: 1 1 0; }

  .panel {
    padding: 16px;
  }

  .nook-header { margin-bottom: 14px; }
  .nook-header-row { display: grid; grid-template-columns: 48px minmax(0, 1fr); align-items: center; gap: 10px 14px; }
  .nook-header-actions { grid-column: 1 / -1; display: grid; grid-template-columns: minmax(0, .8fr) minmax(0, 1.2fr); align-items: stretch; width: 100%; margin-left: 0; }
  .nook-header-actions .new-board-button { width: 100%; min-width: 0; justify-content: center; padding-right: 10px; }
  .nook-header-actions .upload-section.compact { width: 100%; min-width: 0; }
  .nook-header-actions .upload-section.compact .dropzone { height: 100%; }
  .board-create-fields { grid-template-columns: 1fr; }

  .nook > .paper-list { padding: 12px 10px; }
  .nook .paper-browser { margin: -12px -10px 0; }
  .nook .paper-browser-toggle { min-height: 44px; padding: 9px 12px; }
  .nook .paper-search-tools { padding: 3px 12px 12px; }
  .nook .paper-list li { gap: 8px; padding: 12px 8px 12px 24px; }
  .nook .paper-item h4 { font-size: var(--fs-md); line-height: 1.28; }
  .nook .paper-meta { margin-top: 3px; font-size: var(--fs-xs); line-height: 1.45; }
  .nook .row-users { max-width: 74px; gap: 4px; padding-top: 0; flex-wrap: wrap; justify-content: flex-end; }
  .nook .row-users .mini-avatar { width: 32px; height: 32px; }

  /* Back button gets its own row above the auth card instead of being
     squeezed into the sliver beside it */
  .auth-page {
    flex-wrap: wrap;
  }

  /* Search input keeps a usable width; the sort control drops below it */
  .search-bar {
    flex-wrap: wrap;
  }

  .search-bar input {
    flex-basis: 100%;
  }

  .library-page .panel.paper-list { padding: 12px 10px 8px; }
  .library-user-filters { margin-inline: -2px; padding-inline: 2px; padding-bottom: 7px; }
  .user-filter { min-height: 38px; padding: 5px 10px; }
  .user-filter-avatar { width: 24px; height: 24px; }
  .library-search-line { flex-direction: row; align-items: center; gap: 8px; }
  .library-search-line > input { flex: 1 1 0; width: 0; min-height: 42px; }
  .library-search-line .sort-control { flex: none; width: auto; gap: 4px; font-size: var(--fs-xs); }
  .library-page .grouped-papers { margin-top: 2px; }
  .library-page .paper-group { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: 6px 10px; padding: 13px 8px; }
  .library-page .paper-group-head { min-width: 0; }
  .library-page .paper-title-row h4 { font-size: var(--fs-md); line-height: 1.28; }
  .library-page .paper-meta { margin-top: 3px; font-size: var(--fs-xs); line-height: 1.45; }
  .library-page .entry-chips { max-width: 76px; align-content: center; gap: 5px; }
  .library-page .avatar-chip { align-self: center; }
  .library-page .paper-list li.nook-board-row::before { inset: 0; }

  .paper-actions {
    flex-wrap: wrap;
  }

  .paper-title-row {
    flex-wrap: wrap; /* only here, and only so the chips below can wrap */
  }

  .paper-title-row .title-chips {
    flex-basis: 100%; /* user chips get their own line in every row too */
  }

  .form-row {
    grid-template-columns: 1fr;
    gap: 0;
  }

  .form-actions {
    flex-direction: column;
  }

  .form-actions button {
    width: 100%;
  }
}
${desktopStyles}

/* Projects: a list of them, one of them, and the link that lets someone in. */
.projects-page,
.project-page {
  max-width: 760px;
}

.projects-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-bottom: var(--space-4);
}

.projects-header h2 {
  margin: 0;
  display: flex;
  align-items: baseline;
  gap: var(--space-2);
}

/* The projects list: mine, then everyone else's, each a panel of rows. */
.projects-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-bottom: var(--space-5);
}
.projects-head h2 { margin-right: auto; font-size: var(--fs-2xl); }
.projects-kicker { margin: var(--space-5) 0 var(--space-2); }
.projects-head + .projects-kicker { margin-top: 0; }
.projects-panel { padding: 0 var(--space-4); margin-bottom: 0; }
/* Asking a project's keepers to be let in: the one outlined button in a
   row, at its end, so every row's stands in the same place. Asked, the
   same place says so. */
.projects-row-act { position: relative; z-index: 1; display: flex; flex: none; justify-content: flex-end; min-width: 7.5rem; }
.projects-ask { flex: none; padding: calc(var(--space-1) + var(--cap-room, 0px)) var(--space-3); font: 400 var(--fs-sm) var(--font-ui); white-space: nowrap; }
.projects-list { list-style: none; margin: 0; padding: 0; }

.projects-row {
  position: relative;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin: 0 calc(-1 * var(--space-4));
  padding: var(--space-4) var(--space-5);
  border-bottom: 1px solid var(--line);
  transition: background var(--motion-fast) var(--ease-out);
}
.projects-row:last-child { border-bottom: none; }
.projects-row:hover { background: var(--paper-sunken); }
.projects-row-text {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-1) var(--space-2);
  flex: 1;
  min-width: 0;
}
/* The dot beside a project's name rests on the name's baseline with it,
   and is measured in the name's letters (cap-middle, .news-dot). */
.projects-row-text > .news-dot { font-size: var(--fs-lg); font-weight: 600; }
.projects-row-name {
  font-size: var(--fs-lg);
  font-weight: 600;
  line-height: 1.3;
  color: var(--ink);
  text-decoration: none;
  overflow-wrap: anywhere;
}
/* The whole row opens the project; the faces stay their own links above it. */
a.projects-row-name::after { content: ''; position: absolute; inset: 0; }
a.projects-row-name:hover { color: var(--accent); text-decoration: underline; text-underline-offset: 3px; }
.projects-row .badge { align-self: center; }
/* A project I am not in: who keeps it, on one line under its name. */
.projects-row-about {
  flex-basis: 100%;
  min-width: 0;
  overflow: hidden;
  color: var(--ink-faint);
  font-size: var(--fs-sm);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.projects-row-note {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  color: var(--ink-soft);
  font: 400 var(--fs-sm) var(--font-ui);
  white-space: nowrap;
}
.projects-row-note svg { width: 16px; height: 16px; fill: none; stroke: var(--green-ink); stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }

.projects-crowd {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex: none;
}
.projects-crowd .project-members { flex-wrap: nowrap; }
.projects-crowd .mini-avatar { width: var(--space-6); height: var(--space-6); font-size: var(--fs-xs); }
.projects-more { color: var(--ink-faint); font: var(--fs-xs) var(--font-ui); font-variant-numeric: tabular-nums; }

.projects-create {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: var(--space-4) 0;
  border-bottom: 1px solid var(--line);
}
.projects-create:last-child { border-bottom: none; }
.projects-create input:not([type="checkbox"]) {
  flex: 1 1 auto;
  min-width: 0;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--card);
}
.projects-create input:not([type="checkbox"]):focus { outline: 0; border-color: var(--accent); }
/* Private or public, said as a project is started: beside its name on
   the Projects page, under it in the nook's rail and the paper's menu. */
.project-private-choice { display: inline-flex; flex: none; align-items: center; gap: var(--space-2); color: var(--ink-soft); font: 400 var(--fs-sm) var(--font-ui); cursor: pointer; }
.project-private-choice input[type="checkbox"] { flex: none; width: auto; min-height: 0; margin: 0; padding: 0; }
.desk-new .project-private-choice { padding: 2px 0 var(--space-1) 2px; }
.paper-actions .project-picker form.share-menu-section { display: grid; gap: var(--space-2); }
.project-picker .project-private-choice { padding-left: 2px; }

@media (max-width: 640px) {
  .projects-row { flex-wrap: wrap; row-gap: var(--space-2); }
  .projects-row-text { flex-basis: 100%; }
  .projects-row-about { white-space: normal; }
  .projects-row-act { min-width: 0; margin-left: auto; }
  .projects-create { flex-wrap: wrap; }
  .projects-create input:not([type="checkbox"]) { flex-basis: 100%; }
}

/* SHARED (optional; affects the project and invitation pages too): a keeper
   holds a role, and gold is Papol's hue for that, as on a paper's author. */
.avatar-chip.project-keeper { border-color: var(--gold); background: var(--gold-soft); }
.project-keeper .mini-avatar { box-shadow: none; }

.project-members {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}

/* One project: a calm single column. Rows sit on the page; only the
   selected paper rises into a card. */
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }

.project-title { margin: 0; font-size: var(--fs-2xl); line-height: 1.2; }
.project-title-input { width: 100%; margin-left: calc(-1 * var(--space-2)); padding: 0 var(--space-2); border: 1px solid transparent; border-radius: var(--radius); background: transparent; color: var(--ink); font: inherit; transition: border-color var(--motion-fast) var(--ease-out), background-color var(--motion-fast) var(--ease-out); }
.project-title-input:hover { border-color: var(--line); background: var(--card); }
.project-title-input:focus { border-color: var(--accent); background: var(--card); outline: 0; }

/* A face that leads to its person's nook. */
.face-link { display: inline-flex; flex: none; border-radius: 50%; text-decoration: none; }
.face-link:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }

/* The members, as overlapping faces; one control. */
.project-faces { display: inline-flex; align-items: center; padding-left: var(--space-1); }
.project-faces .mini-avatar { margin-left: calc(-1 * var(--space-1)); box-shadow: 0 0 0 2px var(--paper); }
.project-faces-more { margin-left: var(--space-1); color: var(--ink-faint); font: var(--fs-2xs) var(--font-ui); }
.project-crowd { display: inline-flex; align-items: center; gap: var(--space-2); margin: var(--space-2) 0 0 calc(-1 * var(--space-2)); padding: var(--space-1) var(--space-2); color: var(--ink-soft); font: var(--fs-sm) var(--font-ui); }
button.project-crowd { border-color: transparent; background: none; box-shadow: none; }
button.project-crowd:hover:not(:disabled), button.project-crowd[aria-expanded='true'] { border-color: transparent; background: var(--fill); color: var(--ink); }
button.project-crowd:hover .project-faces .mini-avatar, button.project-crowd[aria-expanded='true'] .project-faces .mini-avatar { box-shadow: 0 0 0 2px var(--fill); }

button.project-quiet { padding: var(--space-1) var(--space-2); border-color: transparent; background: none; box-shadow: none; color: var(--ink-soft); font-size: var(--fs-sm); }
button.project-quiet:hover:not(:disabled) { border-color: transparent; background: var(--accent-soft); color: var(--accent); }
button.project-quiet.project-danger { color: var(--red); }
button.project-quiet.project-danger:hover:not(:disabled) { background: var(--red-soft); color: var(--red); }

/* Members panel: flat, between two hairlines. */
.project-invite { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-2); margin-bottom: var(--space-4); }
.project-invite-note { color: var(--ink-faint); font-size: var(--fs-xs); }
.project-invite:last-child { margin-bottom: 0; }
.project-invite-link + button + button + .project-invite-note { flex-basis: 100%; }
.project-invite-link { flex: 1 1 10rem; min-width: 0; overflow: hidden; padding: var(--space-1) var(--space-2); border-radius: var(--radius); background: var(--paper-sunken); color: var(--ink-soft); font: var(--fs-xs) var(--font-mono); text-overflow: ellipsis; white-space: nowrap; user-select: all; }
.project-people-list { margin: 0; padding: 0; list-style: none; }
.project-add { margin-bottom: var(--space-3); }
.project-add-field { width: 100%; box-sizing: border-box; padding: var(--space-1) var(--space-2); }
.project-add-found { margin-top: var(--space-2); }
.project-add-found .project-person-actions { opacity: 1; }
.project-add-found .project-person-name:hover { color: var(--ink); }
.project-add-found .project-person-role { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.project-person { display: flex; align-items: center; gap: var(--space-2); min-height: 36px; }
.project-person-name { color: var(--ink); text-decoration: none; }
.project-person-name:hover { color: var(--accent); }
.project-person-role { color: var(--ink-faint); font-size: var(--fs-xs); }
.project-person-actions { display: flex; gap: var(--space-1); margin-left: auto; opacity: 0; transition: opacity var(--motion-fast) var(--ease-out); }
.project-person:hover .project-person-actions,
.project-person:focus-within .project-person-actions { opacity: 1; }
@media (hover: none) { .project-person-actions { opacity: 1; } }
/* Every word in a person's row stands on one middle line, whatever its
   size: each is trimmed to its capitals, so the row centers capitals and
   not the line boxes around them, which differ with the size of the type.
   A button keeps its height, the room the trim took given back as padding. */
@supports (text-box: trim-both cap alphabetic) and (height: 1cap) {
  .project-person > :is(.project-person-name, .project-person-role) { text-box: trim-both cap alphabetic; }
  .project-person .project-person-actions { align-items: center; }
  .project-people-list .project-person .project-person-actions button { --cap-room: 0px; padding-block: calc(var(--space-2) + 1px); text-box: trim-both cap alphabetic; }
}


/* Sections: a serif word and a faint count; no small caps, no boxes. */
.project-section + .project-section { margin-top: var(--space-7); }

/* The desk: papers and boards as cards, with what is being said in a
   column beside them once the page is wide enough. Cards share a board
   card's anatomy: a header strip with an uppercase kind, a serif title. */
.app[data-page='project']:has(.project-page.is-desk) { max-width: 1180px; }
.desktop-content:has(.project-page.is-desk) { max-width: none; }
.project-page.is-desk { max-width: none; container-type: inline-size; }
/* The pages inside a project fill the window: no masthead, no measure. */
.app.is-project { max-width: none; padding: var(--space-4) var(--space-5) var(--space-7); }
@media (max-width: 640px) { .app.is-project { padding: var(--space-3) var(--space-4) var(--space-7); } }

.project-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-3) var(--space-5); margin-bottom: var(--space-4); }
.project-head > .project-title-row { flex: 1 1 22rem; }
.project-head > .project-tabs-row { margin: 0; }
.project-head:has(> .project-title-row) > .project-tabs-row { order: 3; flex-basis: 100%; }
.is-desk .project-title { font: 600 var(--fs-hero)/1.15 var(--font-serif); letter-spacing: -0.01em; }
/* The name and its badge, and under them what the project is about. */
.project-title-row { display: flex; flex-direction: column; align-items: stretch; gap: 2px; min-width: 0; }
.project-title-line { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1) var(--space-2); min-width: 0; }
.project-title-line .project-title { min-width: 0; }
/* The name input takes its text's width: a hidden copy of the name sizes
   the cell both share. */
.project-title-sizer { display: inline-grid; max-width: 100%; }
.project-title-sizer::after { content: attr(data-value) ' '; visibility: hidden; white-space: pre; overflow: hidden; padding: 0 var(--space-2); border: 1px solid transparent; }
.project-title-sizer::after, .project-title-sizer > .project-title-input { grid-area: 1 / 1; min-width: 0; }
.project-title-sizer > .project-title-input { text-overflow: ellipsis; }
/* What the project is about, quiet under the name, as a paper's authors
   are under its title: level with the name, on as many lines as its words
   take. A keeper's is written in place, bare until pointed at, in a box a
   hidden copy of the words makes as tall as they are. The Mac's toolbar is
   one line tall: there it is one line, cut with an ellipsis when long. */
.project-description { max-width: 48rem; box-sizing: border-box; margin: 0 0 0 calc(-1 * var(--space-2)); padding: 0 var(--space-2); border: 1px solid transparent; border-radius: var(--radius); background: transparent; box-shadow: none; color: var(--ink-soft); font: var(--fs-md)/1.4 var(--font-serif); overflow-wrap: anywhere; }
.project-description-sizer { display: grid; max-width: 48rem; margin-left: calc(-1 * var(--space-2)); }
.project-description-sizer::after { content: attr(data-value) ' '; visibility: hidden; box-sizing: border-box; padding: 0 var(--space-2); border: 1px solid transparent; font: var(--fs-md)/1.4 var(--font-serif); white-space: pre-wrap; overflow-wrap: anywhere; }
.project-description-sizer::after, .project-description-sizer > .project-description { grid-area: 1 / 1; min-width: 0; }
.project-description-sizer > .project-description { display: block; width: 100%; max-width: none; min-height: 0; margin: 0; overflow: hidden; resize: none; }
/* The page starts close under the bar's last line of them. */
.way-bar:has(.project-description) { margin-bottom: var(--space-3); }
.project-toolbar .project-description { font-size: var(--fs-xs); line-height: 1.3; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.project-description-input { transition: border-color var(--motion-fast) var(--ease-out), background-color var(--motion-fast) var(--ease-out); }
.project-description-input::placeholder { color: var(--ink-faint); }
.project-description-input:hover { border-color: var(--line); background: var(--card); }
.project-description-input:focus { border-color: var(--accent); background: var(--card); outline: 0; }
.project-tally { margin: var(--space-2) 0 0; color: var(--ink-faint); font: var(--fs-sm) var(--font-ui); }

.project-seats { position: relative; display: flex; align-items: flex-start; gap: var(--space-2); }
.project-seat-row { display: flex; align-items: center; gap: 2px; }
/* Each face leads to its person's nook; the last button opens who is in it. */
.project-seat { display: grid; justify-items: center; gap: 2px; width: 44px; padding: var(--space-1) 0; border-radius: var(--radius); color: inherit; text-decoration: none; }
.project-seat:hover, .project-seat:focus-visible { background: var(--fill); }
.project-seat:focus-visible { outline: 2px solid var(--accent); outline-offset: 0; }
.project-seat .mini-avatar { width: 28px; height: 28px; font-size: var(--fs-xs); }
.project-seat small { max-width: 100%; overflow: hidden; color: var(--ink-faint); font: var(--fs-2xs) var(--font-ui); text-overflow: ellipsis; white-space: nowrap; }
.project-seat-more { display: inline-grid; place-items: center; min-width: 28px; height: 28px; padding: 0 var(--space-1); border-color: transparent; border-radius: var(--radius-pill); background: none; box-shadow: none; color: var(--ink-faint); font: var(--fs-xs) var(--font-ui); align-self: flex-start; margin-top: var(--space-1); }
.project-seat-more:hover:not(:disabled), .project-seat-more[aria-expanded='true'] { border-color: transparent; background: var(--fill); color: var(--ink); }
.project-seat-more .action-glyph { width: 18px; height: 18px; }
.project-seat-more .action-glyph-fill { fill: currentColor; stroke: none; }
/* Quiet at rest: the header's only emphasis is what is new. */
.project-board-start { display: inline-flex; align-items: center; gap: var(--space-1); padding: var(--space-1) var(--space-3); border-color: transparent; background: none; box-shadow: none; color: var(--ink-soft); font: 500 var(--fs-sm) var(--font-ui); }
.project-board-start { margin-left: auto; }
.project-board-start:hover:not(:disabled), .project-board-start:focus-visible { background: var(--accent-soft); color: var(--accent); }
.project-board-start .action-glyph, .project-board-add .action-glyph { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; }

.project-desk { min-width: 0; margin-top: var(--space-4); }
.project-tab.project-tab-manage { margin-left: var(--space-2); }

/* Manage: the project's own settings, one column of plain sections, each a
   serif heading over its rows; the last one holds what cannot be undone. */
.project-manage { max-width: 46rem; margin-bottom: var(--space-7); border: 1px solid var(--line); border-radius: var(--radius); background: var(--card); font: var(--fs-sm) var(--font-ui); }
.project-manage-section { padding: var(--space-4) var(--space-5); }
.project-manage-section + .project-manage-section { border-top: 1px solid var(--line); }
.project-manage-section h3 { margin: 0 0 var(--space-3); color: var(--ink-faint); font: 600 var(--fs-2xs) var(--font-ui); letter-spacing: .08em; text-transform: uppercase; }
.project-manage-section h4 { margin: var(--space-4) 0 var(--space-2); color: var(--ink-soft); font: 500 var(--fs-xs) var(--font-ui); }
.project-manage-count { margin-left: 4px; color: var(--ink-faint); font: var(--fs-xs) var(--font-ui); font-variant-numeric: tabular-nums; }
.project-manage-field { display: grid; grid-template-columns: 7rem minmax(0, 1fr) 3.5rem; align-items: center; gap: var(--space-2); min-height: 36px; }
.project-manage-field + .project-manage-field { margin-top: var(--space-2); }
.project-manage-label { color: var(--ink-soft); }
.project-manage-input { width: 100%; box-sizing: border-box; padding: var(--space-1) var(--space-2); }
/* The description is read whole: its box is as tall as its words. */
.project-manage-field.is-long { align-items: start; }
.project-manage-field.is-long > .project-manage-label, .project-manage-field.is-long > .project-manage-kept { padding-top: var(--space-2); }
textarea.project-manage-input { display: block; min-height: 0; resize: none; field-sizing: content; line-height: 1.4; }
.project-manage-value { margin: 0; color: var(--ink); overflow-wrap: anywhere; }
.project-manage-none { color: var(--ink-faint); }
.project-manage-kept { color: var(--green-ink); font-size: var(--fs-xs); }
.project-manage .project-person-actions { opacity: 1; }
.project-manage-invite .project-add { margin-bottom: 0; }
.project-asks { margin-bottom: var(--space-5); }
/* Someone waiting for an answer: when they asked, after who they are. */
.project-ask-when::before { content: '· '; }
.project-manage-row { display: flex; align-items: center; justify-content: space-between; gap: var(--space-4); padding: var(--space-2) 0; }
.project-manage-row + .project-manage-row { border-top: 1px solid var(--line); }
.project-manage-row strong { color: var(--ink); font-weight: 500; }
.project-manage-row p { margin: 2px 0 0; color: var(--ink-soft); font-size: var(--fs-xs); }
/* Four kinds of button in Manage, each for one thing. Filled: the one
   answer someone waits for (Accept). Outlined: what a row is there to do
   (Copy link, Add, Leave). Quiet words: a row's other choices (Not now, Make
   keeper, Stop link). Red, as quiet words or the soft danger button: what
   takes something from other members (Remove, Delete project). All one size. */
.project-manage button:not(.project-quiet) { flex: none; padding: calc(var(--space-1) + var(--cap-room, 0px)) var(--space-3); font-size: var(--fs-sm); }
.project-manage-choice { display: flex; align-items: center; gap: var(--space-2); cursor: pointer; }
/* The face's caps sit a little high in their line, so the box is raised to their middle. */
.project-manage-choice input { flex: none; margin: -3px 0 0; }
.project-manage-shows { margin-top: var(--space-4); }
.project-manage-choice + .project-manage-choice { margin-top: var(--space-3); }
.project-manage-choice strong { color: var(--ink); font-weight: 500; line-height: 1; }
/* What a newcomer joins with: the same three choices, on the card they
   join from, over its button. */
.project-join-choices { margin: var(--space-4) 0; font-family: var(--font-ui); text-align: left; }
.project-join-choices h3 { margin: 0 0 var(--space-3); font-size: var(--fs-md); }
.project-join-choices .project-manage-choice { align-items: flex-start; }
.project-join-choices .project-manage-choice input { margin-top: 1px; }
.project-join-choices .project-manage-choice strong { line-height: 1.3; }
/* And for whoever joined without seeing a card, in a dialog over the
   project's desk. */
.project-joined { max-width: 520px; }
.project-joined .kicker { margin-bottom: var(--space-1); }
.project-joined h3 { margin: 0 0 var(--space-4); }
.project-joined .form-actions { justify-content: flex-end; }
.project-manage-danger { border-color: color-mix(in srgb, var(--red) 30%, var(--line)); }
.project-manage-danger .project-manage-row { padding-top: 0; }
@media (max-width: 640px) {
  .project-manage-section { padding: var(--space-3) var(--space-4); }
  .project-manage-field { grid-template-columns: minmax(0, 1fr) auto; }
  .project-manage-field > .project-manage-label { grid-column: 1 / -1; }
  .project-manage-row { flex-direction: column; align-items: flex-start; gap: var(--space-2); }
  .project-tab.project-tab-manage { margin-left: 0; }
  .project-tabs { gap: 0; }
  .project-tab { padding: 5px var(--space-2); }
  .project-manage .project-person { flex-wrap: wrap; column-gap: var(--space-2); row-gap: 0; padding: var(--space-1) 0; }
  /* Trimmed to their capitals, the lines of a row that wraps need room between them. */
  @supports (text-box: trim-both cap alphabetic) and (height: 1cap) { .project-manage .project-person { row-gap: var(--space-2); } }
  .project-manage .project-person-name, .project-manage .project-person-actions button { white-space: nowrap; }
  /* An ask's two answers, under its name and in line with it: past the
     face (22px) and the row's own gap. */
  .project-manage .project-ask { row-gap: var(--space-1); padding-bottom: var(--space-2); }
  .project-manage .project-ask .project-person-actions { flex-basis: 100%; gap: var(--space-2); margin-left: calc(22px + var(--space-2)); }
}
[data-shell='desktop'] .project-desk { margin-top: 0; }
/* The desk's three views: quiet words, the one shown on a soft pill. */
.project-tabs { display: flex; align-items: center; gap: var(--space-1); margin-top: var(--space-2); }
.project-tabs-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); }
/* Mark all as seen ends the tabs' line at the right, apart from the tabs:
   a quiet check and its words, the words dropped on a phone. */
.project-head > .project-tabs-row { flex-basis: 100%; }
.project-tabs-row { flex-wrap: nowrap; margin-bottom: var(--space-3); }
.project-tabs-row > .project-mark-all { display: inline-flex; align-items: center; gap: 6px; flex: none; margin-top: var(--space-2); margin-left: auto; padding: 4px var(--space-2); border-radius: var(--radius); color: var(--ink-faint); font: var(--fs-xs) var(--font-ui); }
/* Mark all as seen's dot, at the middle of its words' capitals: a line
   of its own beside the words, the dot drawn in it (.desk-fold, .news-dot). */
.project-mark-all > .news-dot { width: auto; height: auto; margin: 0; border-radius: 0; background: none; }
.project-mark-all > .news-dot::before { content: ''; display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: var(--gold); vertical-align: middle; }
@supports (height: 1cap) {
  .project-mark-all > .news-dot::before { vertical-align: baseline; margin-top: -7px; translate: 0 calc(3.5px - .5cap); }
}
/* A tab's dot is set as its words are: a line of the tab's own letters,
   trimmed to their capitals, with the dot drawn at the middle of them, so
   it is placed from the same baseline the words are drawn on. */
@supports (text-box: trim-both cap alphabetic) and (height: 1cap) {
  .project-tab > .news-dot { display: block; width: auto; height: auto; border-radius: 0; background: none; text-box: trim-both cap alphabetic; }
  .project-tab > .news-dot::before { content: ''; display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: var(--gold); vertical-align: baseline; margin-top: -7px; translate: 0 calc(3.5px - .5cap); }
}
/* The dot on a member's own Announcements tab follows a word that is all
   small letters after its first, and at the middle of the capitals it read
   as riding high: there it is drawn at the middle of the small letters. */
@supports (text-box: trim-both cap alphabetic) and (height: 1cap) {
  .you-tabs .project-tab > .news-dot::before { translate: 0 calc(3.5px - .5ex); }
}
.project-mark-all .action-glyph { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
@media (max-width: 640px) {
  .project-tabs-row > .project-mark-all { padding: 6px; margin-right: calc(-1 * 6px); }
  .project-tabs-row { gap: var(--space-1); }
  /* The row gives way to the page's width, so the tabs scroll in their own
     line and never widen the page. */
  .project-head > .project-tabs-row, .project-page > .project-tabs-row { min-width: 0; max-width: 100%; }
  .project-tabs { min-width: 0; overflow-x: auto; scrollbar-width: none; }
  .project-tabs .project-tab { flex: none; gap: 4px; padding: 5px 7px; }
  .project-mark-all-label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  /* With its words out of sight the dot stands level with the tabs' dots. */
  .project-tabs-row > .project-mark-all > .news-dot::before { translate: 0 calc(4px - .5cap); }
}
/* A pill's words are centred by their capitals, not by the font's own
   line box, which differs from one system font to the next: where the
   browser can trim a line to its capitals the pill has a height and the
   trimmed label sits in its middle; elsewhere the padding is even. */
.project-tab { position: relative; display: inline-flex; align-items: center; gap: 6px; padding: 5px var(--space-3); border: 1px solid transparent; border-radius: var(--radius); background: none; box-shadow: none; color: var(--ink-soft); font: 500 var(--fs-sm) var(--font-ui); }
.project-tab:hover:not(:disabled) { border-color: transparent; background: color-mix(in srgb, var(--ink) 6%, transparent); color: var(--ink); }
.project-tab.is-on, .project-tab.is-on:hover:not(:disabled) { border-color: transparent; background: var(--accent-soft); color: var(--ink); font-weight: 600; box-shadow: none; }
.project-tab-label { display: block; }
@supports (text-box: trim-both cap alphabetic) {
  .project-tab, .project-tabs .project-tab { min-height: 28px; padding-top: 0; padding-bottom: 0; }
  .project-tab-label { text-box: trim-both cap alphabetic; }
  .project-tab .project-tab-count { top: 0; }
}
.project-tab-count { position: relative; top: 1px; color: var(--ink-faint); font: var(--fs-xs) var(--font-ui); font-variant-numeric: tabular-nums; }
/* The inbox tab on the You page counts unread notifications. */
.project-tab-new { display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; height: 18px; min-width: 18px; padding: 0 5px; font-variant-numeric: tabular-nums; border: 1px solid var(--gold-line); border-radius: 999px; background: var(--gold-soft); color: var(--gold-ink); font: 700 var(--fs-2xs)/1 var(--font-ui); }
.project-section-actions { display: flex; justify-content: flex-end; margin-bottom: var(--space-3); }
/* Papers as rows: a bibliography with the project's facts beside each entry.
   No rules between them: each row is a soft tile that shows only on hover,
   or when open, where it takes the pane's white; news is the dot. */
/* A project's two tables, its Library and its Lounge (and the Lounge of
   every project, which is the same table), are one table drawn twice: one
   card, one line of column names, one row with one resting tint, one
   tint on the row that is open and one ground under it. What each keeps
   of its own is its columns and what stands in them. */
.project-table, .room-card { border: 1px solid var(--line); border-radius: var(--radius); background: var(--card); }
.project-table-head, .room-head { display: grid; column-gap: var(--space-3); align-items: center; height: 32px; padding: 0 var(--space-3); box-shadow: inset 0 -1px var(--line); color: var(--ink-faint); font: 600 var(--fs-2xs) var(--font-ui); letter-spacing: .08em; text-transform: uppercase; white-space: nowrap; }
:is(.project-table-head, .room-head) span:nth-child(n+2) { text-align: right; }
.project-rows, .room-rows { display: grid; grid-template-columns: minmax(0, 1fr); margin: 0; padding: 0; list-style: none; }
.project-row, .room-row { display: grid; min-height: 52px; box-sizing: border-box; padding: var(--space-2) var(--space-3); border-bottom: 1px solid var(--line); line-height: 1.3; transition: background-color var(--motion-fast) var(--ease-out); }
.project-row:hover, .room-row:hover { background: color-mix(in srgb, var(--card) 94%, var(--ink)); }
:is(.project-rows, .room-rows) > li:last-child { border-bottom: 0; border-radius: 0 0 var(--radius) var(--radius); }
/* The open row is tinted and what it opens is not, so the row to press
   to fold it again is told from what is under it. */
.project-row.is-selected, .project-row.is-selected:hover, .room-row.is-open, .room-row.is-open:hover { background: var(--accent-soft); }
.project-paper-open, .project-board-open, .room-row-open { min-width: 0; padding: var(--space-3); border-bottom: 1px solid var(--line); background: var(--paper); }
.project-row { grid-template-columns: minmax(0, 1fr) 3rem 6.5rem 7.5rem; column-gap: var(--space-3); align-items: center; cursor: pointer; }
/* A paper's row says what the paper is; who added it and when is in its
   brief, so the row has no column for it. */
.project-row-text { min-width: 0; }
.project-row .project-card-title { display: block; font: 400 var(--fs-md)/1.3 var(--font-serif); -webkit-line-clamp: unset; }
/* The whole row is pressed, so its title is underlined wherever a press
   opens or folds it: anywhere but on what answers for itself. */
.project-row:hover:not(:has(:is(a, button:not(.project-row-open), .hint-pop, .fondness-group-pop, .fondness-pop):hover)) .project-card-title, .project-row:has(.project-row-open:focus-visible) .project-card-title { color: var(--accent); text-decoration: underline; }
.project-row .project-card-authors { margin-top: 2px; color: var(--ink-faint); font: 400 var(--fs-xs) var(--font-ui); }
.project-row-cite { display: -webkit-box; overflow: hidden; color: var(--ink-soft); font: var(--fs-sm)/1.3 var(--font-ui); -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.project-row-facts { display: contents; }
.project-row .project-card-added { margin: 0; padding: 0; white-space: nowrap; }
.project-row-end { display: inline-flex; align-items: center; justify-content: flex-end; gap: var(--space-2); }
.project-paper { cursor: pointer; }
.project-card-kind { display: inline-flex; align-items: center; color: var(--ink-faint); font: 650 var(--fs-2xs) var(--font-ui); letter-spacing: .045em; text-transform: uppercase; }
.project-card-title { display: -webkit-box; margin: 0; overflow: hidden; color: var(--ink); font: 600 var(--fs-md)/1.35 var(--font-serif); -webkit-line-clamp: 3; -webkit-box-orient: vertical; }
.project-card-title a { color: inherit; }
.project-card-authors { margin: 0; overflow: hidden; color: var(--ink-soft); font: italic var(--fs-sm) var(--font-serif); text-overflow: ellipsis; white-space: nowrap; }
.project-card-added { margin: var(--space-2) 0 0; color: var(--ink-faint); font: var(--fs-xs) var(--font-ui); }
.project-paper-added { margin: 0; color: var(--ink-faint); font: var(--fs-xs) var(--font-ui); }
/* Boards as rows, read like the papers: the name and its description. The
   news dot keeps the far edge. The last row makes one more, quiet until
   pressed, when it takes the name in place. */
.project-row.project-board { grid-template-columns: minmax(0, 1fr) 3rem; }
.project-row.project-board-new { display: block; padding: 0; cursor: default; }
.project-row.project-board-new:hover { background: none; }
.project-board-add { display: flex; align-items: center; gap: var(--space-2); width: 100%; min-height: 0; padding: var(--space-3); border: 0; border-radius: 0; background: none; box-shadow: none; color: var(--ink-soft); font: 500 var(--fs-sm) var(--font-ui); text-align: left; }
.project-board-add:hover:not(:disabled), .project-board-add:focus-visible { border: 0; background: color-mix(in srgb, var(--ink) 4%, transparent); color: var(--accent); }
.project-board-new-form { display: flex; align-items: center; gap: var(--space-2); padding: var(--space-2) var(--space-3); color: var(--ink-soft); }
.project-board-new-form .action-glyph { flex: none; width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; }
.project-board-name { flex: 1 1 auto; min-width: 0; min-height: 36px; padding: var(--space-1) var(--space-3); border: 1px solid var(--line-strong); border-radius: var(--radius); background: var(--card); font: 600 var(--fs-base) var(--font-serif); transition: border-color var(--motion-fast) var(--ease-out); }
.project-board-name:focus { border-color: var(--accent); outline: 0; }
/* Add papers, the first row of the Papers tab: quiet until pressed, when
   it opens in place on a search of the member's nook. Each paper there is
   one press; PDFs from disk come in under it, one line each. */
.project-paper-add { display: flex; align-items: center; gap: var(--space-2); width: max-content; min-height: 0; margin: 0 0 var(--space-3) auto; padding: var(--space-1) var(--space-3); font-size: var(--fs-sm); }
.project-paper-add .action-glyph { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; }
.project-paper-adder { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-2); margin-bottom: var(--space-3); padding: var(--space-3); border: 1px solid var(--line); border-radius: var(--radius); background: var(--card); }
.project-paper-adder-head { display: flex; align-items: center; gap: var(--space-2); }
.project-paper-search { font: var(--fs-base) var(--font-ui); }
.project-paper-adder-note, .project-paper-adder-foot { margin: 0; color: var(--ink-soft); font: var(--fs-sm) var(--font-ui); }
.project-paper-adder-note { padding: 0 var(--space-1); }
.project-paper-adder-foot { display: flex; justify-content: flex-end; padding: var(--space-2) var(--space-1) 0; border-top: 1px solid var(--line); }
button.project-paper-choose { display: inline; min-height: 0; padding: 0; border: 0; background: none; box-shadow: none; color: var(--accent); font: inherit; text-decoration: underline; text-underline-offset: 2px; }
button.project-paper-choose:hover:not(:disabled) { border: 0; background: none; color: var(--accent-strong); }
.project-paper-found { display: grid; gap: 1px; max-height: 360px; margin: 0; padding: 0; overflow-y: auto; list-style: none; }
button.project-paper-found-row { display: flex; align-items: center; gap: var(--space-3); width: 100%; min-height: 0; padding: var(--space-2); border: 0; border-radius: var(--radius); background: none; box-shadow: none; color: var(--ink); text-align: left; }
button.project-paper-found-row:hover:not(:disabled), button.project-paper-found-row:focus-visible { border: 0; background: var(--accent-soft); }
button.project-paper-found-row:disabled { opacity: 1; cursor: default; }
.project-paper-found-text { display: grid; flex: 1 1 auto; min-width: 0; }
.project-paper-found-text strong { overflow: hidden; font: 600 var(--fs-sm) var(--font-serif); text-overflow: ellipsis; white-space: nowrap; }
.project-paper-found-text small { overflow: hidden; color: var(--ink-soft); font: italic var(--fs-xs) var(--font-serif); text-overflow: ellipsis; white-space: nowrap; }
.project-paper-found-state { flex: none; color: var(--accent); font: 500 var(--fs-sm) var(--font-ui); }
.project-paper-found-state.is-held { color: var(--ink-faint); }
.project-paper-arriving { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-1); margin: 0 0 var(--space-3); padding: 0; list-style: none; }
.project-paper-arriving li { display: flex; align-items: center; gap: var(--space-3); padding: var(--space-2) var(--space-3); border-radius: var(--radius); background: var(--card); font: var(--fs-sm) var(--font-ui); }
.project-paper-arriving-name { flex: 1 1 auto; min-width: 0; overflow: hidden; font-family: var(--font-serif); font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.project-paper-arriving-state { flex: none; color: var(--ink-soft); }
.project-paper-arriving .is-failed .project-paper-arriving-state { color: var(--red); white-space: normal; }
.project-paper-arriving li > button { padding: var(--cap-room, 0px) var(--space-2); }

/* Digs as rows, the soft tiles of the Papers tab; a dig opens beside its
   row on a wide window, under it on a narrow one. */
.project-talk-list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 2px; margin: 0; padding: 0; list-style: none; }
/* Wide: the list stays put and the dig opens beside it. */
.project-talk.is-wide { display: grid; grid-template-columns: minmax(340px, 440px) minmax(420px, 1fr); column-gap: var(--space-6); align-items: start; }
.project-talk .project-talk-item:hover:not(:disabled) { background: color-mix(in srgb, var(--ink) 4%, transparent); }
.project-talk .project-talk-item.is-selected, .project-talk .project-talk-item.is-selected:hover:not(:disabled) { background: var(--card); }
.project-talk .project-talk-item:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
/* The open thing sits on white, the list on the page: tone, not a rule, parts them. */
.project-talk-panel { position: sticky; top: var(--space-4); padding: var(--space-2) var(--space-5) 0; border-radius: var(--radius); background: var(--card); }
/* One scroller: the page. The pane stays put beside a long list and
   scrolls with the page when it is the longer one. */
.project-talk:not(.is-wide) .project-talk-panel { position: relative; top: auto; margin: 0 0 var(--space-3); padding-inline: var(--space-3); border-top-left-radius: 0; border-top-right-radius: 0; }
.project-talk-panel .talk-card.is-inline .talk-reply-box { position: sticky; bottom: var(--space-3); z-index: 1; }
.project-talk-list > li { display: grid; }
.project-talk-item { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: var(--space-1) var(--space-2); width: 100%; padding: var(--space-3); border: 0; border-radius: var(--radius); background: none; box-shadow: none; color: var(--ink); font: inherit; text-align: left; transition: background-color var(--motion-fast) var(--ease-out); }
.project-talk-subject { display: flex; align-items: baseline; gap: var(--space-2); min-width: 0; grid-column: 1; }
.project-talk-subject > .project-card-kind { flex: none; white-space: nowrap; }
.project-talk-meta { grid-column: 1; }
.project-talk-item > .news-dot { grid-column: 2; grid-row: 1 / span 2; align-self: center; }
.project-talk-label { overflow: hidden; color: var(--ink); font: 600 var(--fs-base)/1.35 var(--font-serif); text-overflow: ellipsis; white-space: nowrap; }
.project-talk-item:hover .project-talk-label { color: var(--accent); }
.project-talk-item.is-selected .project-talk-label { color: var(--ink); }
.project-talk-meta { display: flex; align-items: center; gap: var(--space-1); color: var(--ink-faint); font: var(--fs-xs) var(--font-ui); }
.project-talk-meta .mini-avatar { width: 18px; height: 18px; font-size: 10px; }
@container (max-width: 559px) {
  .project-head { align-items: flex-start; }
  .project-seat small { display: none; }
  .project-seat { width: auto; }
}

${talkStyles}
.board-card-talk { margin-left: auto; }
.board-card-talk + .board-card-action-menu { margin-left: var(--space-1); }
.board-toolbar .talk-pin { padding: 0; }

/* The Papers tab: the list, and the picked paper's brief beside it on a
   wide window, laid out as the Digs tab lays out a dig. */
.project-papers-list { min-width: 0; }
/* The list reads its own width, so its rows fold as they do on a phone. */
.project-row-open { display: inline; width: auto; min-height: 0; padding: 0; border: 0; background: none; box-shadow: none; color: inherit; font: inherit; text-align: left; -webkit-user-select: text; user-select: text; }
.project-row-open:hover:not(:disabled) { border: 0; background: none; color: inherit; }
/* Two scrollers, and the page still: the list and what is open beside it
   are each held to the room the window has under the tabs (usePanes) and
   scroll on their own, so neither moves the other and a brief longer than
   the window is read to its end. A scroll that reaches a pane's end stops
   there. The list keeps a little room around its rows for the open row's
   shadow, which a scroller would cut. Under a row, on a narrow window,
   the page is the one scroller. */
/* A board picked in the Boards tab: its jacket on the pane, or under its
   row, with the pane's own sheet and no panel of its own. */
.project-boards-panel { padding: 0; }
.project-boards-view .board-jacket > .panel { margin: 0; border: 0; background: transparent; box-shadow: none; }
.project-boards-view .board-jacket-papers li, .project-boards-view .board-jacket-papers li:last-child { border: 0; }

/* The open row and what it opens are the only raised white surfaces on
   the page, alike in tone, corners and shadow, so the eye pairs them, and
   that pairing is the whole mark that the row is the open one. Under a row on a
   narrow window the two are one card. */
.project-talk .project-talk-item.is-selected, .project-talk-panel { --open-shadow: 0 1px 2px rgba(var(--shade-rgb), 0.06), 0 4px 14px rgba(var(--shade-rgb), 0.06); }
.project-talk .project-talk-item.is-selected, .project-talk .project-talk-item.is-selected:hover:not(:disabled), .project-talk.is-wide > .project-talk-panel { box-shadow: var(--open-shadow); }
.project-row.is-selected, .project-talk-item.is-selected { position: relative; }
.project-talk:not(.is-wide) .project-talk-item.is-selected { border-bottom-right-radius: 0; border-bottom-left-radius: 0; box-shadow: none; }


/* A paper's brief: the paper, the ways to act on it, the members' takes,
   then its dig, in one reading column. */
/* The brief is the card a paper's digs are listed in where the Lounge
   unfolds them (.room-digs): one white card, a dig to a section, a rule
   between one and the next. */
.paper-brief { display: grid; min-width: 0; border: 1px solid var(--line); border-radius: var(--radius); background: var(--card); }
.paper-brief:empty { display: none; }
.paper-brief-head { display: grid; gap: var(--space-1); }
.paper-brief-actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); margin-top: var(--space-2); }
/* Every action is a button of one size; Read alone is filled. */
.paper-brief-actions :is(.button, button) { display: inline-flex; align-items: center; gap: 6px; box-sizing: border-box; min-height: 32px; padding: 0 14px; font: 500 var(--fs-sm)/1 var(--font-ui); --cap-room: 0px; }
.paper-brief-actions .action-glyph { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
/* Take out is a bin alone, as a jacket's is: a square as tall as Read,
   named by its label and its tip. The bin (ActionGlyph's trash) is cut out
   of the button's own ink, in a layer the size of the button: the words
   before it leave the button at a fraction of a pixel, and a glyph laid
   out as a box of its own is rounded to a pixel apart from the border
   around it, which sets it a pixel off the middle. */
.paper-brief-actions .paper-brief-take-out { position: relative; width: 32px; padding: 0; color: var(--ink); }
.paper-brief-actions .paper-brief-take-out::before { content: ''; position: absolute; inset: -1px; background: currentColor; -webkit-mask: var(--bin) center / 18px 18px no-repeat; mask: var(--bin) center / 18px 18px no-repeat; --bin: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12'/%3E%3Cpath d='M10.5 11v5M13.5 11v5'/%3E%3C/svg%3E"); }
.paper-brief-take-out:hover:not(:disabled) { border-color: var(--red-line); background: var(--red-soft); color: var(--red); }
.paper-brief-actions .project-paper-added { margin-left: auto; }
.paper-brief-actions .hint-anchor { display: inline-flex; }
/* Why the paper matters to each member who said so, over its digs. */
.project-row-whys { grid-column: 1 / -1; display: grid; gap: var(--space-1); margin: var(--space-2) 0 var(--space-1); padding: 0; list-style: none; }
.project-row-whys li { display: grid; grid-template-columns: 20px minmax(0, 1fr); gap: var(--space-2); align-items: start; }
.project-row-whys .mini-avatar { width: 20px; height: 20px; font-size: var(--fs-2xs); }
.project-row-why { color: var(--ink); font: var(--fs-md)/1.4 var(--font-serif); }
.project-row-why-who { margin-right: var(--space-1); color: var(--ink-soft); font: 600 var(--fs-xs) var(--font-ui); }
.paper-brief-digs { display: grid; }
.paper-brief-dig { min-width: 0; padding: 6px var(--space-3); border-bottom: 1px solid var(--line); }
.paper-brief > section:last-child > .paper-brief-dig:last-child { border-bottom: 0; }
/* Yours, not yet written: your face and a line to write in. */
.paper-brief-dig.is-yours .talk-dig-new { padding: 0; }
/* Your face in the column of the owners' faces below, the line where
   their post boxes start. */
/* The line to write my dig is the brief's first and widest ask, so it is
   drawn a size up: the face, the box, and the tools after it. */
.paper-brief-dig.is-yours .talk-dig-new.is-tucked { grid-template-columns: 24px minmax(0, 1fr) auto; gap: var(--space-2); align-items: center; }
.paper-brief-dig.is-yours .talk-dig-new.is-tucked .mini-avatar { width: 24px; height: 24px; margin-top: 0; font-size: var(--fs-xs); }
.paper-brief-dig.is-yours .talk-dig-new.is-tucked :is(textarea, .md-field) { min-height: 32px; padding: 5px 10px; font-size: var(--fs-md); line-height: 1.4; }
.paper-brief-dig.is-yours .talk-dig-new.is-tucked .talk-send { width: 30px; height: 30px; }
.paper-brief-dig.is-yours .talk-dig-new.is-tucked .talk-send svg { width: 16px; height: 16px; }
.paper-brief-dig.is-yours .talk-dig-new.is-tucked .thread-composer-tool { width: 28px; height: 28px; }
.paper-brief-dig.is-yours .talk-dig-new.is-tucked .thread-composer-tool svg { width: 17px; height: 17px; }
/* The digs made inside the paper, in reading order. Each says its place
   on its first line, after who and when: an anchor, or the ink or clip,
   and its page. The place is the way into the paper there, with the dig
   open beside it. */
.paper-brief-inside { display: grid; }
/* A dig ends at its last words: the posts keep no foot of their own, so
   the space after a dig is the one its place gives it. */
:is(.paper-brief-dig, .project-talk-panel) .talk-card.is-conversation .talk-posts { padding-bottom: 0; }
:is(.paper-brief-dig, .project-talk-panel) .talk-card.is-conversation .talk-posts > .talk-post:last-child { padding-bottom: 0; }
/* A place without a page is said by its name, cut where the line runs out. */
:is(.paper-brief-dig, .project-talk-panel) .friend-dig-focus { flex: 0 1 auto; overflow: hidden; }
/* The line never asks for more width than the sheet has. A page is said
   whole; where the line is short, a long name is cut, then a place said
   by its name. */
:is(.paper-brief-dig, .project-talk-panel) .talk-post-head { contain: inline-size; }
:is(.paper-brief-dig, .project-talk-panel) .talk-post-head > b { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
:is(.paper-brief-dig, .project-talk-panel) .talk-post-head > time, .friend-dig-focus.is-page { flex: none; }
/* A phone's line has no room to say a dig is on the whole paper; there
   the digs at places say theirs and the rest are understood. */
@media (max-width: 640px) {
  .paper-brief-dig .friend-dig-focus:has(.friend-dig-focus-what) { display: none; }
  :is(.paper-brief-dig, .project-talk-panel) .talk-post-head { gap: 6px; }
  /* The row's dots keep as much after them as the closer row leaves before. */
  :is(.paper-brief-dig, .project-talk-panel) .talk-post-head .friend-dig-focus::before { margin-right: 2px; }
}
.paper-brief-dig a.friend-dig-focus-on { overflow: hidden; text-overflow: ellipsis; }
/* A card's dig says its card by name: the name is cut, its writer's is not. */
.project-talk-panel .talk-post-head:has(.friend-dig-focus.is-card) > b { flex: none; }
.project-talk-panel .friend-dig-focus.is-card { flex: 0 10 auto; }
.project-talk-panel .friend-dig-focus.is-card .friend-dig-focus-on { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.paper-brief-dig-owner { color: var(--ink-soft); font-weight: 600; }

/* In the Mac app a project's pages keep their header in the window's
   toolbar: the desk's name, its three views in the middle and its people. */
.project-toolbar { display: flex; flex: 1 1 0; flex-direction: column; justify-content: center; align-items: stretch; gap: 0; min-width: 0; }
.project-toolbar .project-title-line { flex-wrap: nowrap; }
.project-toolbar .project-title { flex: 0 1 auto; max-width: 100%; margin: 0; font: 600 var(--fs-base)/1.3 var(--font-ui); }
[data-shell='desktop'] .project-page > .project-tabs-row { margin: 0 0 var(--space-4); }
.desktop-toolbar .project-seats { flex: none; margin-left: auto; justify-content: flex-end; align-items: center; gap: var(--space-1); }
.desktop-toolbar .project-seat-row { gap: 0; }
.desktop-toolbar .project-seat-more { align-self: center; margin: 0 0 0 var(--space-1); }
.desktop-toolbar .project-seat { width: auto; margin-left: -4px; padding: 2px; border-radius: 50%; }
.desktop-toolbar .project-seat:first-child { margin-left: 0; }
.desktop-toolbar .project-seat .mini-avatar { width: 24px; height: 24px; box-shadow: 0 0 0 2px var(--paper); }
.desktop-toolbar .project-seat small { display: none; }

.project-invitation {
  display: flex;
  justify-content: center;
  padding-top: 6vh;
}

.project-invitation-card {
  width: 100%;
  max-width: 400px;
  padding: var(--space-6) var(--space-5);
}

.project-invitation-card h2 {
  margin: 0 0 var(--space-1);
  font-size: var(--fs-2xl);
  overflow-wrap: anywhere;
}

.project-invitation-meta {
  margin: 0;
}

.project-invitation .project-members {
  gap: var(--space-2);
}

.project-invitation .mini-avatar {
  width: 28px;
  height: 28px;
  font-size: var(--fs-xs);
}

/* A project's door (ProjectDoor): what it is about under its name, then
   its people on one line, a rule, and the one thing to do. */
.project-invitation-card .kicker { margin: 0 0 var(--space-2); }
.project-door-about { margin: var(--space-2) 0 0; color: var(--ink-soft); font-size: var(--fs-base); line-height: 1.5; overflow-wrap: anywhere; }
.project-door-people { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); margin-top: var(--space-4); padding-bottom: var(--space-5); border-bottom: 1px solid var(--line); }
/* Over a newcomer's preferences there is no rule: they follow the people closely. */
.project-door-people:has(~ .project-join-choices) { padding-bottom: 0; border-bottom: 0; }
.project-invitation-card h2 + .project-door-way { margin-top: var(--space-4); }
.project-door-note { margin: var(--space-4) 0; color: var(--ink-soft); font-size: var(--fs-sm); line-height: 1.5; }
.project-invitation-card .error { margin-top: var(--space-4); }
/* An invitation answered at the door: Accept takes the width, Not now beside it. */
.project-door-answer { display: flex; gap: var(--space-2); }
.project-door-answer .project-door-ask { flex: 1; padding-block: calc(var(--space-2) + var(--cap-room, 0px)); }
.project-invitation-card button.full-width { padding-block: calc(var(--space-2) + var(--cap-room, 0px)); }
a.project-door-way { display: block; font-family: var(--font-ui); text-align: center; }
/* A visitor's way in from an invitation: Sign up is the one filled action
   (the anchor equivalent of button.primary), and signing in a line under it. */
a.project-door-way.primary { padding-block: calc(var(--space-2) + var(--cap-room, 0px)); border-color: var(--accent); background: var(--accent); color: var(--ink-inverse); }
a.project-door-way.primary:hover { border-color: var(--accent-strong); background: var(--accent-strong); color: var(--ink-inverse); }
.project-door-signin { margin: var(--space-3) 0 0; color: var(--ink-soft); font: var(--fs-sm)/1.5 var(--font-ui); text-align: center; }
/* Asked: a quiet green notice where the button was. */
.project-door-asked { display: flex; align-items: flex-start; gap: var(--space-2); margin-top: var(--space-4); padding: var(--space-3); border: 1px solid var(--green-line); border-radius: var(--radius); background: var(--green-soft); color: var(--green-ink); font: var(--fs-sm)/1.5 var(--font-ui); }
.project-door-asked svg { flex: none; width: 18px; height: 18px; margin-top: 1px; fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
.project-door-asked p { margin: 0; }
.project-door-asked strong { display: block; font-weight: 600; }
@media (max-width: 640px) {
  .project-invitation { padding-top: var(--space-2); }
  .project-invitation-card { padding: var(--space-5) var(--space-4); }
}

.project-picker { width: 290px; }
.project-picker .share-menu-heading { margin-top: var(--space-1); margin-bottom: var(--space-1); }
.project-picker-why { margin-bottom: var(--space-2); padding-bottom: var(--space-2); border-bottom: 1px solid var(--line); }
.project-picker-why input { display: block; width: 100%; margin-top: var(--space-1); padding: 6px 7px; font-size: var(--fs-xs); }
.project-picker-why .share-note { margin-bottom: 0; }
.paper-actions .project-picker > .project-picker-item {
  display: grid; grid-template-columns: minmax(0, 1fr) auto; column-gap: var(--space-3); align-items: center;
}
.project-picker-item strong { overflow: hidden; font-size: var(--fs-sm); font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.paper-actions .project-picker .project-picker-meta { grid-column: 1; margin-top: 1px; }
.paper-actions .project-picker .project-picker-state {
  grid-column: 2; grid-row: 1 / span 2; margin: 0; color: var(--accent); font-size: var(--fs-xs); font-weight: 600;
}
.paper-actions .project-picker .project-picker-state.is-busy { color: var(--ink-faint); font-weight: 400; }
.paper-actions .project-picker .project-picker-state.is-added { color: var(--green-ink); }
.paper-actions .project-picker > .project-picker-item.is-added { cursor: default; }
.paper-actions .project-picker > .project-picker-item.is-added:hover { background: transparent; }

.nook-projects { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2) var(--space-3); margin-top: var(--space-4); }
.nook-projects-label { margin: 0; }
.nook-projects-list { display: flex; flex-wrap: wrap; gap: var(--space-2); margin: 0; padding: 0; list-style: none; }
.nook-projects-chip {
  display: inline-flex; align-items: center; gap: var(--space-2); min-height: 30px; padding: 3px var(--space-3);
  border: 1px solid var(--line); border-radius: var(--radius-pill); background: var(--card);
  color: var(--ink); font: var(--fs-sm) var(--font-ui); text-decoration: none;
  transition: border-color var(--motion-fast) var(--ease-out), background-color var(--motion-fast) var(--ease-out);
}
.nook-projects-chip:hover, .nook-projects-chip:focus-visible { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }
.nook-projects-name { max-width: 16rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.nook-projects-faces { display: inline-flex; align-items: center; margin-right: calc(-1 * var(--space-1)); }
.nook-projects-avatar { width: 20px; height: 20px; margin-left: calc(-1 * var(--space-1)); border: 1.5px solid var(--card); font-size: var(--fs-2xs); }
.nook-projects-more { margin-left: var(--space-1); color: var(--ink-faint); font-size: var(--fs-2xs); }
.upload-review-mode .nook-projects,
.upload-review-mode .nook-desk-projects { display: none; }

/* A member's own projects on their nook: cards in a row under the header,
   the first thing after who they are. A project with something new wears
   the gold of new things. */
.nook-desk-projects { margin-top: var(--space-5); }
.nook-desk-projects-title { margin: 0 0 var(--space-3); color: var(--ink); font: 600 var(--fs-lg) var(--font-serif); }
.nook-desk-projects-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr)); gap: var(--space-3); margin: 0; padding: 0; list-style: none; }
.nook-project-card {
  display: flex; flex-direction: column; justify-content: space-between; gap: var(--space-3); height: 100%; box-sizing: border-box;
  padding: var(--space-3) var(--space-4); border: 1px solid var(--line); border-radius: var(--radius); background: var(--card);
  color: var(--ink); text-decoration: none;
  transition: border-color var(--motion-fast) var(--ease-out);
}
.nook-project-card:hover, .nook-project-card:focus-visible { border-color: var(--accent); }
.nook-project-card-name { font: 600 var(--fs-md) var(--font-serif); line-height: 1.3; }
.nook-project-card-foot { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); }

/* A member's own nook on the web: a rail of places (projects, shelves,
   boards), each opening in the main area beside it. One row grid and one
   left edge throughout; the only fill is the soft accent of the place
   being shown, and what is new says so in gold words, not paint. */
.app:has(.nook.is-desk) { max-width: 1180px; }
/* Someone else's nook: who they are, the projects they are in, then what
   they keep, each part under a small label. */
.their-nook { max-width: 46rem; }
.their-head { display: flex; align-items: center; gap: var(--space-4); margin: var(--space-2) 0 var(--space-6); padding-bottom: var(--space-5); border-bottom: 1px solid var(--line); }
.their-face { flex: none; width: 72px; height: 72px; font-size: var(--fs-2xl); }
.their-who { min-width: 0; }
.their-name { margin: 0; font: 600 var(--fs-2xl)/1.2 var(--font-serif); }
.their-line { margin: 2px 0 0; color: var(--ink-faint); font: 400 var(--fs-sm) var(--font-ui); }
.their-line a { color: inherit; }
.their-part { margin-top: var(--space-6); }
.their-label { margin: 0 0 var(--space-2); color: var(--ink-faint); font: 600 var(--fs-2xs) var(--font-ui); letter-spacing: .08em; text-transform: uppercase; }
/* The projects they are in: the cards a member's own nook shows theirs as,
   each with what the project is about, up to three lines of it. */
.their-projects { display: grid; grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr)); gap: var(--space-3); margin: 0; padding: 0; list-style: none; }
.their-projects .nook-project-card { justify-content: flex-start; gap: var(--space-1); }
.their-project-about { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; line-clamp: 3; overflow: hidden; color: var(--ink-soft); font: 400 var(--fs-sm)/1.4 var(--font-ui); }
/* A visitor's view of a nook lists its papers as my own nook does: the
   same card, title and authors line (.desk-title, .desk-meta), rule and
   tint under the pointer. */
.their-list { margin: 0; padding: 0; list-style: none; border: 1px solid var(--line); border-radius: var(--radius); background: var(--card); }
.their-list li { display: grid; align-content: center; min-height: 52px; padding: var(--space-2) var(--space-3); border-bottom: 1px solid var(--line); line-height: 1.3; }
.their-list li:hover { background: color-mix(in srgb, var(--card) 94%, var(--ink)); }
.their-list li:first-child { border-radius: var(--radius) var(--radius) 0 0; }
.their-list li:last-child { border-radius: 0 0 var(--radius) var(--radius); }
.their-list li:last-child { border-bottom: 0; }
.their-title { display: block; }
.nook-desk { display: grid; grid-template-columns: 15rem minmax(0, 1fr); gap: var(--space-6); align-items: start; }
/* The rail keeps its place while the rows beside it scroll, and scrolls
   by itself where it is taller than the window. Its box is a little wider
   than its rows, so what a row draws past its own edge is not cut off. */
.desk-rail { position: sticky; top: var(--space-2); box-sizing: border-box; max-height: calc(100vh - 2 * var(--space-2)); max-height: calc(100dvh - 2 * var(--space-2)); margin: calc(-1 * var(--space-2)); padding: var(--space-2); overflow-y: auto; scrollbar-width: thin; }
.desk-rail-body { display: grid; gap: var(--space-5); }
.desk-rail-part { display: grid; gap: var(--space-1); }
.desk-rail-head { display: flex; align-items: center; justify-content: space-between; min-height: 28px; margin: 0; padding: 0 var(--space-2); color: var(--ink-faint); font: 600 var(--fs-2xs) var(--font-ui); letter-spacing: .08em; text-transform: uppercase; }
.desk-rail-head h3 { margin: 0; font: inherit; color: inherit; }
/* On a phone the Projects heading is the press that folds its list away:
   the heading's own words, a chevron that turns down when open, and how
   many there are. */
.desk-fold { display: inline-flex; align-items: center; gap: var(--space-2); min-height: 28px; margin: 0; padding: 0; border: 0; background: none; box-shadow: none; color: inherit; font: inherit; line-height: 1; letter-spacing: inherit; text-transform: inherit; }
.desk-fold:hover, .desk-fold:focus-visible { background: none; color: var(--ink-soft); }
/* The heading's dot is an item of its row, where the row's middle is the
   middle of the words' line, not of their capitals. So it becomes a line
   of its own, as tall as the words' line and on their baseline, and the
   dot is drawn in it at the middle of the capitals (.news-dot). The
   chevron is the same. (Rows whose words are a box trimmed to their
   capitals, as the bar's Lounge and a project's tabs are, need none of
   this: there the row's middle is already the capitals'.) */
.desk-fold > .news-dot { height: auto; border-radius: 0; background: none; letter-spacing: 0; }
.desk-fold > .news-dot::before { content: ''; display: inline-block; width: 7px; height: 7px; border-radius: 50%; background: var(--gold); vertical-align: middle; }
.desk-fold-mark { flex: none; width: 10px; letter-spacing: 0; }
.desk-fold-mark svg { display: inline-block; width: 10px; height: 10px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; vertical-align: middle; transition: transform .12s ease; }
.desk-fold[aria-expanded="true"] .desk-fold-mark svg { transform: rotate(90deg); }
.desk-fold .desk-count { font-size: inherit; line-height: 1; letter-spacing: 0; }
@media (prefers-reduced-motion: reduce) { .desk-fold-mark svg { transition: none; } }
@supports (height: 1cap) {
  .desk-fold > .news-dot::before { vertical-align: baseline; margin-top: -7px; translate: 0 calc(3.5px - .5cap); }
  .desk-fold-mark svg { vertical-align: baseline; margin-top: -10px; translate: 0 calc(5px - .5cap); }
}
.desk-quiet { padding: 0; border: 0; background: none; box-shadow: none; color: var(--ink-faint); font: 400 var(--fs-xs) var(--font-ui); letter-spacing: 0; text-transform: none; }
.desk-quiet:hover, .desk-quiet:focus-visible { color: var(--accent); background: none; }
.desk-new { display: grid; gap: var(--space-1); }
.desk-new input { width: 100%; min-height: 32px; box-sizing: border-box; padding: 0 var(--space-2); font: 400 var(--fs-sm) var(--font-ui); }
.desk-rail-list { display: grid; gap: 2px; margin: 0; padding: 0; list-style: none; }
.desk-row {
  display: flex; align-items: center; gap: var(--space-2); width: 100%; min-height: 32px; box-sizing: border-box;
  padding: 0 var(--space-2); border: 0; border-radius: var(--radius); background: transparent; box-shadow: none;
  color: var(--ink); font: 400 var(--fs-sm) var(--font-ui); text-align: left; text-decoration: none;
}
.desk-row:hover, .desk-row:focus-visible { background: var(--paper-sunken); color: var(--ink); }
.desk-row.is-on { background: var(--accent-soft); font-weight: 600; }
.desk-row-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* A shelf's or a project's mark, in its colour: a short upright bar, the
   bar a paper's row wears (.desk-col-title::before), on a line of its own
   beside the name and drawn at the middle of the name's capitals
   (.news-dot). Round is left to the gold dot of news. */
.desk-dot { flex: none; width: 8px; color: var(--line-strong); text-align: center; }
.desk-dot::before { content: ''; display: inline-block; width: 3px; height: 12px; border-radius: 2px; background: currentColor; vertical-align: middle; }
@supports (height: 1cap) { .desk-dot::before { vertical-align: baseline; margin-top: -12px; translate: 0 calc(6px - .5cap); } }
/* A project's mark is a bar as a shelf's is, hollow: an edge of its
   colour around a wash of it, so the two are told apart by more than
   their place in the rail; a paper's bar lays a project's length the
   same way (.bar-mark). */
.desk-dot.is-project::before { background: color-mix(in srgb, currentColor 30%, transparent); box-shadow: inset 0 0 0 1px currentColor; }
/* The boards of a project listed in the nook: under the project's name,
   which wears its colour and leads to it, each set in by the width of a
   mark and its gap, so they read as the project's and not the member's.
   The name is a row like any other, so the rail keeps one step from line
   to line. */
.desk-row-group { display: grid; gap: 2px; }
.desk-row-group-name { color: var(--ink-soft); }
.desk-row.is-nested { padding-left: calc(var(--space-2) * 3 + 8px); }
.desk-lock { flex: none; width: 12px; height: 12px; fill: none; stroke: var(--ink-faint); stroke-width: 1.4; }
.desk-count { color: var(--ink-faint); font: 400 var(--fs-xs) var(--font-ui); font-variant-numeric: tabular-nums; }
.desk-project {
  display: grid; gap: var(--space-1); padding: var(--space-2); border: 1px solid transparent; border-radius: var(--radius);
  color: var(--ink); text-decoration: none;
}
.desk-project:hover, .desk-project:focus-visible { background: var(--paper-sunken); color: var(--ink); }
.desk-project.is-on { background: var(--accent-soft); }
.desk-project-name { font: 600 var(--fs-sm) var(--font-serif); line-height: 1.3; }
.desk-project-foot { display: flex; align-items: center; justify-content: space-between; min-height: 20px; }
/* Whether its Library is listed in this nook: a small button at the end
   of its row, beside its faces, an eye on a soft round ground with no
   edge. Listed, the ground is tinted and the eye open; unlisted, the
   ground is plain and the eye closed and faint. */
.desk-project-item { position: relative; }
.desk-project-shown {
  position: absolute; right: var(--space-2); bottom: calc(var(--space-2) - 2px); display: grid; place-items: center; width: 24px; height: 24px; padding: 0;
  border: 0; border-radius: 999px; background: var(--paper-sunken); box-shadow: none; color: var(--ink-faint); cursor: pointer;
}
.desk-project-shown.is-on { background: var(--accent-soft); color: var(--accent); }
.desk-project-shown:hover, .desk-project-shown:focus-visible { background: var(--accent-soft); color: var(--accent); }
/* An invitation to a project, waiting for the member's answer: a card at
   the head of Projects, outlined as nothing else in the rail is, with
   who asked and the two answers. */
.desk-invitations { display: grid; gap: var(--space-2); margin-bottom: var(--space-2); }
.desk-invitation { display: grid; gap: var(--space-1); padding: var(--space-2); border: 1px solid var(--gold-line); border-radius: var(--radius); background: var(--gold-soft); }
.desk-invitation-head { display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-2); }
.desk-invitation .desk-project-name { min-width: 0; color: var(--ink); text-decoration: none; overflow-wrap: anywhere; }
.desk-invitation .desk-project-name:hover, .desk-invitation .desk-project-name:focus-visible { color: var(--accent); }
.desk-invitation-by { color: var(--ink-soft); font: 400 var(--fs-xs)/1.4 var(--font-ui); }
.desk-invitation .friend-button { margin-top: var(--space-1); }
.desk-invitation-error { color: var(--red); font: 400 var(--fs-xs)/1.4 var(--font-ui); }
.desk-faces { display: inline-flex; align-items: center; padding-left: 4px; }
.desk-face { width: 20px; height: 20px; margin-left: -4px; border: 1.5px solid var(--card); font-size: var(--fs-2xs); }
.desk-more { margin-left: var(--space-1); color: var(--ink-faint); font-size: var(--fs-2xs); }

.desk-main { min-width: 0; }
.desk-actions { display: flex; align-items: center; gap: var(--space-2); margin-left: auto; }
.desk-actions button { padding: calc(5px + var(--cap-room, 0px)) 12px; font: 500 var(--fs-sm) var(--font-ui); }
.desk-actions .upload-section.is-trigger { position: relative; margin: 0; }
.upload-menu { position: absolute; right: 0; z-index: 20; display: grid; min-width: 10rem; margin-top: 4px; padding: var(--space-1); border: 1px solid var(--line); border-radius: var(--radius); background: var(--card); box-shadow: var(--shadow-md); }
.upload-menu button { padding: calc(6px + var(--cap-room, 0px)) var(--space-3); border: 0; border-radius: var(--radius); background: none; box-shadow: none; color: var(--ink); font: 400 var(--fs-sm) var(--font-ui); text-align: left; }
.upload-menu button:hover, .upload-menu button:focus-visible { background: var(--paper-sunken); }
.desk-actions .upload-section.is-trigger .error { position: absolute; right: 0; z-index: 10; width: min(360px, 80vw); margin-top: 6px; }
/* The filter and the column heads stay at the top of the window while the
   rows scroll under them; NookDesk measures the filter into --desk-filter-h.
   Both stand a layer over the handle on a row's bar (.desk-grip), which
   is raised over its cell and carries the bar's marks. */
.desk-filter { position: sticky; top: 0; z-index: 3; display: flex; align-items: center; gap: var(--space-3); padding: var(--space-2) 0 var(--space-3); background: var(--paper); }
.desk-search { flex: 0 1 15rem; min-width: 8rem; height: 32px; box-sizing: border-box; padding: 0 var(--space-3); border: 1px solid var(--line); border-radius: var(--radius); background: var(--card); font: 400 var(--fs-sm) var(--font-ui); }
.desk-chips { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-1) var(--space-4); min-width: 0; }
.desk-tags { display: flex; flex-wrap: wrap; gap: var(--space-1); }
.desk-manage { margin-left: auto; }
.desk-tag { display: inline-flex; align-items: center; gap: 5px; padding: 2px 8px; border: 0; border-radius: var(--radius-pill); background: transparent; box-shadow: none; color: var(--ink-soft); font: 400 var(--fs-xs) var(--font-ui); }
.desk-tag:hover, .desk-tag:focus-visible { background: var(--paper-sunken); }
.desk-tag.is-on { background: var(--accent-soft); color: var(--accent); }
.desk-table { width: 100%; table-layout: fixed; border-collapse: collapse; border: 1px solid var(--line); border-radius: var(--radius); background: var(--card); }
.desk-table th { position: sticky; top: calc(var(--desk-filter-h, 1px) - 1px); z-index: 2; height: 32px; padding: 0 var(--space-3); background: var(--card); box-shadow: inset 0 -1px var(--line); color: var(--ink-faint); font: 600 var(--fs-2xs) var(--font-ui); letter-spacing: .08em; text-align: left; text-transform: uppercase; white-space: nowrap; }
.desk-table td { height: 52px; padding: var(--space-2) var(--space-3); border-bottom: 1px solid var(--line); line-height: 1.3; vertical-align: middle; }
.desk-table tbody tr:last-child td { border-bottom: 0; }
.desk-table tbody tr { background: var(--read-ground, transparent); }
.desk-table tbody tr:hover td { background: color-mix(in srgb, var(--read-ground, var(--card)) 94%, var(--ink)); }
/* A row is shaded by how long ago its paper was last read (readAge.js):
   read within two weeks keeps the card, never read is darkest. On every
   shade the faint text takes --ink-soft, which stays AA on the darkest. */
.desk-table tr.read-age-1 { --read-ground: var(--read-age-1); }
.desk-table tr.read-age-2 { --read-ground: var(--read-age-2); }
.desk-table tr[class*="read-age-"] { --ink-faint: var(--ink-soft); }
/* The member's place in the bar before they are known: held, not drawn. */
.way-self.is-unknown { visibility: hidden; }
.way-self.is-unknown > .nav-avatar { display: inline-block; }
/* A nook that had to be waited for comes in once, in one short fade. */
.nook.is-arriving { animation: nook-arrive 120ms ease-out; }
@keyframes nook-arrive { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .nook.is-arriving { animation: none; } }
.desk-table td.desk-col-title { position: relative; padding-left: calc(var(--space-3) + 6px); }
.desk-table td.desk-col-title::before { content: ""; position: absolute; left: var(--space-2); top: var(--space-2); bottom: var(--space-2); width: 3px; border-radius: 2px; background: var(--desk-bar, var(--shelf-color, var(--line-strong))); }
/* A paper the member does not keep, of a project they chose to list in
   their nook: its bar wears the project's colour, and under its name the
   project is named, a link to it. The bar is no handle there, only told
   about under the pointer. */
.desk-bar-tip { position: absolute; z-index: 1; left: 0; top: 0; bottom: 0; width: calc(var(--space-3) + 4px); }
.desk-row-projects { display: flex; flex-wrap: wrap; gap: 2px var(--space-3); margin-top: 2px; }
.desk-row-project { color: var(--ink-soft); font: 400 var(--fs-xs) var(--font-ui); text-decoration: none; }
.desk-row-project:hover, .desk-row-project:focus-visible { color: var(--accent); text-decoration: underline; }
/* A project's card has a hairline border the rows below have not: its
   mark steps back over it, so the marks stand in one column down the
   rail and the names after them start on one line. */
.desk-project-name .desk-dot { display: inline-block; margin: 0 var(--space-2) 0 -1px; }
/* What is new in a project is said right after its name. */
.desk-project-name .news-dot { margin-left: var(--space-2); }
/* The bar is the handle of a paper in the member's own nook: under the
   pointer it thickens and the hand opens, and the row goes with it to a
   shelf or a project in the rail, which lights while the paper is over it
   (paperDrag.js). The handle is wider than the bar, so it is easy to take. */
/* The bar of a paper in the nook is drawn by its marks (BarMarks in
   NookDesk.jsx): a shelf's colour in one whole length, then each
   project's hollow, a hair of the row between them. It is
   3px wide at rest, 5px under the pointer and 7px when picked;  The cell's own bar stands only where there are no
   marks (Passing). */
.desk-table td.desk-col-title:has(.bar-marks)::before { content: none; }
.bar-marks { --bar-w: 3px; position: absolute; left: var(--space-2); top: var(--space-2); bottom: var(--space-2); width: var(--bar-w); display: flex; flex-direction: column; gap: 2px; pointer-events: none; transition: width .12s ease, left .12s ease; }
.bar-mark { flex: 1 1 0; min-height: 0; border-radius: 2px; background: currentColor; color: var(--line-strong); }
/* A project's length is a bar as a shelf's is, hollow: a thin edge of
   its colour around a wash of the same colour. */
.bar-mark.is-project { background: color-mix(in srgb, currentColor 30%, transparent); box-shadow: inset 0 0 0 1px currentColor; }
.desk-table td.desk-col-title:has(.desk-grip:hover) .bar-marks, .desk-table tr.is-carried .bar-marks { --bar-w: 5px; left: calc(var(--space-2) - 1px); }
.desk-table tr.is-picked .bar-marks, .desk-table tr.is-picked td.desk-col-title:has(.desk-grip:hover) .bar-marks { --bar-w: 7px; left: calc(var(--space-2) - 2px); }
@media (prefers-reduced-motion: reduce) { .bar-marks { transition: none; } }
.desk-grip { position: absolute; z-index: 1; left: 0; top: 0; bottom: 0; width: calc(var(--space-3) + 4px); cursor: grab; -webkit-user-drag: element; }
.desk-grip:active { cursor: grabbing; }
.desk-table tr.is-carried { opacity: .5; }
/* A paper picked by its bar (paperSelection.js): its bar is thicker
   than under the pointer and stays so, and its row is tinted gold,
   a hue no row wears for how lately it was read. Several taken at once go under the pointer as a count. */
.desk-table tbody tr.is-picked td, .desk-table tbody tr.is-picked:hover td { background: color-mix(in srgb, var(--read-ground, var(--card)) 76%, var(--gold)); }
/* The same bar on the jacket of a paper the member keeps, before its
   title on the bar over the page and flush with the left edge of the
   card under it: taken there, the paper goes to a shelf or a project as
   its row does, under the pointer as its title. Where there is no
   pointer to take it by, it is the bar alone. */
#way-slot > .paper-way-head:has(.jacket-grip) { position: relative; padding-left: var(--space-3); }
.jacket-grip { position: absolute; left: 0; top: 0; bottom: 0; width: var(--space-3); cursor: grab; -webkit-user-drag: element; }
.jacket-grip:active { cursor: grabbing; }
.jacket-grip .bar-marks { --bar-w: 4px; left: 0; top: 3px; bottom: 3px; }
.jacket-grip:hover .bar-marks { --bar-w: 7px; }
@media (hover: none) { .jacket-grip { pointer-events: none; } }
.desk-carry-count { position: fixed; max-width: 320px; overflow: hidden; text-overflow: ellipsis; top: -100px; left: 0; padding: var(--space-1) var(--space-3); border-radius: var(--radius); background: var(--accent); color: var(--ink-inverse); font: 600 var(--fs-sm) var(--font-ui); white-space: nowrap; }
.desk-row.is-drop, .desk-project.is-drop { background: var(--accent); color: var(--ink-inverse); }
.desk-row.is-drop .desk-count, .desk-row.is-drop .desk-lock { color: inherit; stroke: currentColor; }
@media (hover: none) { .desk-grip { pointer-events: none; } }
/* What can be done with a paper, at the end of its title cell (.desk-tools):
   read it, edit its details, remove it, pin it, each a glyph drawn and
   lit as the pin is. The pin is there for a pinned paper; all four are
   there for a row under the pointer or holding focus. Where nothing
   hovers the pin alone is there, faint, and the rest are on the jacket. */
.pin-button, .desk-tool, .row-tool { display: inline-flex; align-items: center; justify-content: center; padding: 4px; border: 0; border-radius: var(--radius); background: transparent; box-shadow: none; color: var(--ink-faint); line-height: 0; cursor: pointer; }
/* The glyph under the pointer is on a wash of the text colour, which
   darkens whatever its row is on: the card, a hovered row, a picked or an
   open one. A flat grey here was the hovered row's own. */
.pin-button:hover:not(:disabled), .pin-button:focus-visible, .desk-tool:hover:not(:disabled), .desk-tool:focus-visible, .row-tool:hover:not(:disabled), .row-tool:focus-visible { border: 0; background: rgba(var(--ink-rgb), .12); color: var(--ink); }
.desk-tool.is-read:is(:hover, :focus-visible), .row-tool:is(.is-read, .is-kept):is(:hover, :focus-visible), .pin-button.is-on:is(:hover, :focus-visible) { background: rgba(var(--accent-rgb), .16); }
.desk-tool.is-danger:is(:hover, :focus-visible) { background: color-mix(in srgb, var(--red) 14%, transparent); }
.pin-button.is-on, .pin-button.is-on:hover:not(:disabled) { color: var(--accent); }
.desk-tool.is-read, .desk-tool.is-read:hover, .desk-tool.is-read:focus-visible { color: var(--accent); }
.desk-tool.is-danger:hover:not(:disabled), .desk-tool.is-danger:focus-visible { color: var(--red); }
/* The same glyphs on a paper's row in a list that is not my nook's
   (PaperQuick.jsx: the Lounge, a project's lounge and its Papers): read
   it, and add it to my nook, or a tick, lit, when I keep it. As in the
   nook they are there for a row with the pointer anywhere on it or
   holding focus; a finger has no hover, so there they always show. They
   stand at the right of the paper's words, at the middle of the row's
   height, before the heart and the faces, one step (the nook's) from
   each other and from what follows them. */
.paper-quick { display: inline-flex; flex: none; align-items: center; gap: 12px; }
.paper-quick .hint-anchor { display: inline-flex; }
.row-tool:is(.is-read, .is-kept), .row-tool:is(.is-read, .is-kept):is(:hover, :focus-visible) { color: var(--accent); }
.row-tool:disabled { opacity: .45; cursor: default; }
/* Read, of a paper with reading aids: gold, in the nook and in every
   other list. */
:is(.desk-tool, .row-tool).is-read.has-aids, :is(.desk-tool, .row-tool).is-read.has-aids:is(:hover, :focus-visible) { color: var(--gold); }
:is(.desk-tool, .row-tool).is-read.has-aids:is(:hover, :focus-visible) { background: color-mix(in srgb, var(--gold) 18%, transparent); }
/* Read pressed with Cmd has a paper's aids prepared (ReadGlyph.jsx): the
   glyph beats, in the gold it is turning, for as long as they are being
   written, and stays on its row with the pointer gone. */
:is(.desk-tool, .row-tool).is-read.is-preparing, :is(.desk-tool, .row-tool).is-read.is-preparing:is(:hover, :focus-visible) { color: var(--gold); opacity: 1; animation: aids-preparing 1.1s ease-in-out infinite alternate; }
@keyframes aids-preparing { from { opacity: 1; } to { opacity: .3; } }
@media (prefers-reduced-motion: reduce) { :is(.desk-tool, .row-tool).is-read.is-preparing { animation: none; } }
.room-quick { margin: -4px -1px -4px 0; }
/* Where no heart follows them, the faces do, at that same step however
   few they are: the faces then take only their own width, at the same
   place. */
.room-quick:has(+ .room-faces) { margin-right: 4px; }
.room-quick + .room-faces { width: auto; }
.project-paper .project-row-text { display: flex; align-items: center; gap: var(--space-2); }
.project-row-words { flex: 1; min-width: 0; }
.project-paper .paper-quick { margin-right: -1px; }
/* A finger's size wherever there is a finger: any-pointer, since an iPad
   with a trackpad attached names the trackpad as its pointer and is still
   touched. */
/* Under a finger. The quiet words at a rail's headings (New, Manage,
   Find, Invite), a row's heart and pin, the avatar and the cross that
   closes a banner are a pointer's size; each is pressed over a finger's
   worth of room around it, and looks as it did. */
@media (any-pointer: coarse) {
  :is(.desk-quiet, .desk-tools :is(.pin-button, .fondness-mark), .way-self, .dismiss-button, .friend-add, .room-suggestion-hide) { position: relative; }
  :is(.desk-quiet, .desk-tools :is(.pin-button, .fondness-mark), .way-self, .dismiss-button, .friend-add, .room-suggestion-hide)::after { content: ''; position: absolute; inset: -8px; }
  .desk-quiet::after { inset: -13px -10px; }
  .desk-tools :is(.pin-button, .fondness-mark)::after { inset: -8px -6px; }
}
/* An iPad held upright. A touch screen shows every row's glyphs, and
   beside the rail the table is narrow: they stand under the words, which
   then have the column to themselves, and the columns of figures close
   up. */
@media (hover: none) and (min-width: 761px) and (max-width: 900px) {
  .project-table-head:not(.is-boards), .project-row.project-paper { grid-template-columns: minmax(0, 1fr) 2.5rem 5rem 7.5rem; }
  .project-paper .project-row-text { flex-wrap: wrap; row-gap: 0; }
  .project-paper .project-row-words { flex-basis: 100%; }
  .project-paper .paper-quick { margin: 0 0 -6px -8px; }
}
/* Hidden, they take no room: only the row under the pointer gives its
   words' width to them, and every other row keeps its own. */
@media (hover: hover) {
  .paper-quick { display: none; }
  :is(.room-row, .project-row, .desk-table tr, .their-list li):is(:hover, :focus-within) .paper-quick, .paper-quick:has(.hint-pop, .fondness.is-open, .is-preparing) { display: inline-flex; }
}
@media (any-pointer: coarse) { .row-tool { padding: 8px; } }
/* On a phone the words fill the row's width, and the glyphs stand at the
   end of the row's last line, across from the faces. */
@media (max-width: 640px) {
  .room-quick, .room-quick:has(+ .room-faces) { order: 5; margin: -5px -8px -5px auto; }
}
.desk-table td.desk-col-title { padding-right: calc(var(--space-3) + 28px); }
.desk-table td.desk-col-title:has(.desk-tools) { padding-right: calc(var(--space-3) + 174px); }
.desk-tools { position: absolute; top: 50%; right: var(--space-2); transform: translateY(-50%); display: flex; align-items: center; gap: 12px; }
.desk-pin, .desk-tool { opacity: 0; }
.desk-table tr:hover :is(.desk-pin, .desk-tool), .desk-tools:focus-within :is(.desk-pin, .desk-tool), .desk-pin.is-on { opacity: 1; }
@media (hover: none), (max-width: 760px) {
  .desk-pin:not(.is-on), .desk-fondness:not(.is-said):not(.is-open) { opacity: .55; }
  /* Reading is what a row is for: its book stays, as on a row of the
     Lounge, and the pencil and the bin are on the jacket. */
  .desk-tool:not(.is-read) { display: none; }
  .desk-tool.is-read { opacity: 1; }
  .desk-table td.desk-col-title:has(.desk-tools) { padding-right: calc(var(--space-3) + 104px); }
}
/* A row of the nook whose paper I do not keep (a project's, or one in
   Passing) has the two glyphs of any such row where a kept paper's tools
   are. */
.desk-marked .desk-table td.desk-col-title:has(.desk-quick) { padding-right: calc(var(--space-3) + 72px); }
@media (any-pointer: coarse) { .desk-table td.desk-col-title:has(.desk-quick) { padding-right: calc(var(--space-3) + 84px); } }
.desk-title { color: var(--ink); font: 400 var(--fs-md) var(--font-serif); line-height: 1.3; text-decoration: none; }
.desk-title:hover, .desk-title:focus-visible { color: var(--accent); text-decoration: underline; }
/* The row opens its paper wherever it is pressed (rowOpen.js), and its
   title says so while the pointer is where a press would: not on the
   bar, the tools, a tag or the time, which answer for themselves. */
.desk-table tr.opens { cursor: pointer; }
.desk-table tr.opens :is(.effort-pop, .fondness-pop, .hint-pop) { cursor: auto; }
.desk-table tr.opens:hover:not(:has(:is(a:not(.desk-title), button, .desk-grip, .desk-tools, .effort-pop, .hint-pop):hover)) .desk-title { color: var(--accent); text-decoration: underline; }
.desk-meta { display: block; margin-top: 2px; overflow: hidden; color: var(--ink-faint); font: 400 var(--fs-xs) var(--font-ui); text-overflow: ellipsis; white-space: nowrap; }
.desk-meta i { font-family: var(--font-serif); }
.desk-row-tags { display: flex; flex-wrap: wrap; gap: 2px var(--space-2); margin-top: 3px; }
.desk-row-tag { padding: 0; border: 0; background: transparent; box-shadow: none; color: var(--ink-soft); font: 400 var(--fs-xs) var(--font-ui); cursor: pointer; }
.desk-row-tag:hover, .desk-row-tag:focus-visible { color: var(--accent); }
.desk-row-tag.is-on { color: var(--accent); }
.desk-col-date { width: 4.5rem; white-space: nowrap; }
.desk-col-date { color: var(--ink-faint); font: 400 var(--fs-xs) var(--font-ui); text-align: right; font-variant-numeric: tabular-nums; }
.desk-table th.desk-col-date { text-align: right; }
/* The last column's head is where what it says is chosen (nookColumn.js):
   the head's own words with a chevron, and the list under its right edge. */
.desk-table th.desk-col-date.is-chosen { width: 6.5rem; padding-left: 0; overflow: visible; }
.desk-col-date .papol-select { font: inherit; letter-spacing: inherit; }
.desk-col-date .papol-select > button.desk-col-pick { display: inline-flex; align-items: center; gap: 2px; min-height: 0; margin: 0 -4px 0 0; padding: 4px 2px 4px 4px; border: 0; border-radius: var(--radius); background: transparent; box-shadow: none; color: inherit; font: inherit; letter-spacing: inherit; text-transform: inherit; transform: none; cursor: pointer; --cap-room: 0px; }
.desk-col-date .papol-select > button.desk-col-pick:hover, .desk-col-date .papol-select.is-open > button.desk-col-pick { background: var(--paper-sunken); color: var(--ink-soft); }
.desk-col-date .papol-select > button.desk-col-pick:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.desk-col-pick .papol-select-chevron { width: 12px; height: 12px; stroke: currentColor; }
.desk-col-list { right: -4px; left: auto; min-width: 8rem; letter-spacing: 0; text-transform: none; }
/* The time spent on each paper, its level's colour behind it; the time
   opens beneath it, from its right edge so it stays on the page. */
.desk-col-effort { width: 5rem; white-space: nowrap; }
.desk-col-effort .effort-pop { left: auto; right: -4px; }
/* How fond the member is of each paper: one glyph, the one of five that
   stands for the step they said, in the accent as a pin that is on. Until
   they say, the glyph of a row is a faint dotted heart that waits for the
   pointer or the keyboard with the row's tools. Under the pointer, or pressed, it opens the five
   under it, each with its word. */
.fondness { position: relative; display: inline-flex; align-items: center; vertical-align: middle; }
.fondness-mark { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 0; padding: 4px; border: 0; border-radius: var(--radius); background: transparent; box-shadow: none; color: var(--ink-faint); line-height: 0; cursor: pointer; }
.fondness.is-said .fondness-mark { color: var(--accent); }
.fondness-mark:hover:not(:disabled), .fondness-mark:focus-visible, .fondness.is-open .fondness-mark { border: 0; background: rgba(var(--ink-rgb), .12); color: var(--accent-strong); }
.fondness-pop { position: absolute; top: calc(100% + 6px); right: -4px; z-index: 40; display: grid; gap: var(--space-2); width: max-content; max-width: calc(100vw - 32px); padding: var(--space-2); border: 1px solid var(--line); border-radius: var(--radius); background: var(--card); box-shadow: var(--shadow-md); color: var(--ink-soft); font: 400 var(--fs-xs) var(--font-ui); line-height: 1.3; text-align: left; text-transform: none; letter-spacing: 0; white-space: normal; cursor: default; }
.fondness-steps { display: flex; gap: 2px; }
.fondness-step { display: grid; justify-items: center; gap: 4px; width: 52px; min-height: 0; padding: 8px 2px 6px; border: 1px solid transparent; border-radius: var(--radius); background: transparent; box-shadow: none; color: var(--accent); font: 400 var(--fs-2xs) var(--font-ui); line-height: 1; cursor: pointer; }
.fondness-step:hover:not(:disabled), .fondness-step:focus-visible { border-color: transparent; background: var(--paper-sunken); color: var(--accent-strong); }
.fondness-step.is-current, .fondness-step.is-current:hover:not(:disabled) { border-color: var(--accent-line); background: var(--accent-soft); }
.fondness-step-word { color: var(--ink-soft); }
/* The five hang a little under the glyph; the gap between is theirs too,
   so a pointer crossing it from the glyph has not left them. */
.fondness-pop::before { content: ""; position: absolute; left: 0; right: 0; bottom: 100%; height: 8px; }
/* Who is shown what was said: a line under the five. */
/* Another person's fondness: their glyph and its word. */
.fondness-said { display: inline-flex; align-items: center; gap: 6px; color: var(--ink-soft); font: 400 var(--fs-sm)/1 var(--font-ui); white-space: nowrap; }
.fondness-said .fondness-glyph { flex: none; color: var(--accent); }
/* A group's fondness as one heart: the glyph of the mean, the mean and
   how many said. Who said what opens under it, for the pointer on it, the
   keyboard in it, or a press. */
.fondness-group { position: relative; display: inline-flex; align-items: center; }
.fondness-group-mark { display: inline-flex; align-items: center; gap: 5px; min-height: 0; padding: 3px 5px; border: 0; border-radius: var(--radius); background: transparent; box-shadow: none; color: var(--ink-soft); font: 500 var(--fs-sm)/1 var(--font-ui); font-variant-numeric: tabular-nums; white-space: nowrap; cursor: default; }
.fondness-group-mark:hover:not(:disabled), .fondness-group-mark:focus-visible, .fondness-group.is-open .fondness-group-mark { border: 0; background: rgba(var(--ink-rgb), .12); color: var(--ink); }
/* The heart's own middle is a little under its box's, and a digit's a little over its line's: the glyph is raised to meet the digits. */
.fondness-group-mark .fondness-glyph { flex: none; color: var(--accent); }
/* Who said it, in the heart's place: their faces lapped, in a slot of one
   width, so the faces end and the means begin in one line down a column. */
.fondness-group-faces { display: inline-flex; flex: none; align-items: center; justify-content: flex-end; width: 3.75rem; margin-right: 2px; }
.fondness-group-faces .mini-avatar { width: 20px; height: 20px; margin-left: -4px; box-shadow: 0 0 0 1.5px var(--card); font-size: var(--fs-2xs); }
.fondness-group-more { margin-right: 8px; color: var(--ink-faint); font: 400 var(--fs-2xs) var(--font-ui); }
.project-row.is-selected .fondness-group-faces .mini-avatar { box-shadow: 0 0 0 1.5px var(--accent-soft); }
@media (max-width: 760px) { .fondness-group-faces { width: auto; } }
/* The digits stand on the heart's middle: their box is cut to the digits themselves, so the row centres ink on ink whatever the face. */
@supports (text-box: trim-both cap alphabetic) {
  .fondness-group-mean { text-box: trim-both cap alphabetic; }
}
.fondness-group-pop { position: absolute; z-index: 40; top: calc(100% + 6px); right: -4px; display: grid; gap: 7px; width: max-content; max-width: min(18rem, calc(100vw - 32px)); padding: 10px 12px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--card); box-shadow: var(--shadow-md); color: var(--ink-soft); font: 400 var(--fs-sm)/1.2 var(--font-ui); text-align: left; cursor: default; opacity: 0; transition: opacity 0.12s 0.15s, display 0s 0.27s allow-discrete; }
/* Put away it takes no room, so the last row's does not make a list that fits scroll. */
.fondness-group:not(:hover, :focus-within, .is-open) .fondness-group-pop { display: none; }
.fondness-group-pop::before { content: ""; position: absolute; left: 0; right: 0; bottom: 100%; height: 8px; }
.fondness-group:hover .fondness-group-pop, .fondness-group:focus-within .fondness-group-pop, .fondness-group.is-open .fondness-group-pop { opacity: 1; transition-delay: 0.15s, 0s; }
@starting-style { .fondness-group:hover .fondness-group-pop, .fondness-group:focus-within .fondness-group-pop, .fondness-group.is-open .fondness-group-pop { opacity: 0; } }
.fondness-group-from { padding-bottom: 6px; border-bottom: 1px solid var(--line); color: var(--ink-faint); font-size: var(--fs-xs); }
.fondness-group-who { display: grid; grid-template-columns: 20px minmax(0, 1fr) 15px 3.2em; align-items: center; gap: 7px; }
.fondness-group-who .mini-avatar { width: 20px; height: 20px; font-size: var(--fs-2xs); }
.fondness-group-who .fondness-glyph { color: var(--accent); }
.fondness-group-name { overflow: hidden; color: var(--ink); text-overflow: ellipsis; white-space: nowrap; }
/* In the Lounge it stands before the faces; on a jacket after them, opening to the right. */
.room-fondness { flex: none; z-index: 1; }
.room-row-head:has(.fondness-group:hover, .fondness-group:focus-within, .fondness-group.is-open) { z-index: 22; }
.nooks-fondness { margin-left: 6px; }
.nooks-fondness .fondness-group-pop { right: auto; left: -4px; }
/* Down a project's rows the hearts stand in one line: the news dot keeps a place of its own after them, there or not. */
.project-row-dot { display: inline-flex; flex: none; align-items: center; justify-content: center; width: 10px; }
.project-row:has(.fondness-group:hover, .fondness-group:focus-within, .fondness-group.is-open, .fondness.is-open) { position: relative; z-index: 5; }
/* My own heart on a project's paper I keep: one of the row's glyphs,
   after the tick. */
.project-row .fondness-pop { cursor: auto; }
/* Unfolded, the row keeps its glyphs in sight, the bin after them. */
.project-row.is-selected .paper-quick { display: inline-flex; }
.row-tool.is-take-out:is(:hover, :focus-visible):not(:disabled) { background: var(--red-soft); color: var(--red); }
/* On a row of someone else's nook, at its end, centred against all of
   it: the row's glyphs (PaperQuick.jsx), then how fond they are of it. */
.their-list li { grid-template-columns: minmax(0, 1fr) auto; column-gap: var(--space-3); }
.their-list li > :not(.their-end) { grid-column: 1; }
.their-end { grid-column: 2; grid-row: 1 / span 3; align-self: center; display: inline-flex; align-items: center; gap: 12px; }
.their-fondness { min-width: 4.6em; }
/* The row's glyphs keep their place there while they are hidden, and
   stand within the height of the row's words, so the pointer coming onto
   a row moves nothing in it or under it. A narrow window has no width
   to keep for them, and there the words give way as before. */
.their-end .paper-quick { margin: -4px 0; }
@media (hover: hover) and (min-width: 641px) {
  .their-end .paper-quick { display: inline-flex; visibility: hidden; }
  .their-list li:is(:hover, :focus-within) .paper-quick, .their-end .paper-quick:has(.hint-pop, .is-preparing) { visibility: visible; }
}
/* In a row of the nook it stands before the pin among the row's tools, drawn at
   their size, and stays once it says something, as a pin that is on
   does. Open, its five stand over the rows under it. */
.desk-fondness .fondness-mark { padding: 4px; }
.desk-fondness { opacity: 0; }
.desk-table tr:hover .desk-fondness, .desk-tools:focus-within .desk-fondness, .desk-fondness:is(.is-said, .is-open) { opacity: 1; }
.desk-tools:has(.fondness.is-open) { z-index: 5; }
/* On a jacket it leads the pin and the bin, a glyph of their size in a
   box of theirs, so the three stand on one line. */
.title-tools > .jacket-fondness { align-self: center; }
.title-tools > .jacket-fondness .fondness-mark { display: inline-grid; place-items: center; width: 32px; height: 32px; padding: 0; }
/* At the end of the row of actions the three stand closer, so the tags
   beside them keep their line. */
.paper-actions-row > .title-tools { gap: 0; }
.paper-actions-row > .title-tools > :is(.icon-button, .pin-button), .paper-actions-row > .title-tools > .jacket-fondness .fondness-mark { width: 28px; }
.effort-pop:empty { visibility: hidden; }
/* Where a list has nothing yet: its glyph over a few words (EmptyPlace.jsx). */
.empty-place { display: grid; justify-items: center; gap: var(--space-1); padding: var(--space-6) var(--space-4); color: var(--ink-soft); font: 600 var(--fs-sm) var(--font-ui); text-align: center; }
.empty-place svg { width: 40px; height: 40px; margin-bottom: var(--space-1); fill: none; stroke: var(--line-strong); stroke-width: 1.2; stroke-linecap: round; stroke-linejoin: round; }
.desk-table .empty-body td { height: auto; }
.desk-table .empty-body tr:hover td { background: none; }
.desk-none { color: var(--ink-faint); font-size: var(--fs-sm); }
.desk-mark { flex: none; width: 14px; height: 14px; margin: 0 -3px; fill: none; stroke: var(--ink-soft); stroke-width: 1.3; stroke-linejoin: round; stroke-linecap: round; }
.desk-marked .desk-col-date { width: 6rem; }
/* Digs: every dig the member wrote, a row each: its words on up to two
   lines, the tags in them tinted, then where it lives. */
.desk-mark-dig { display: inline-flex; stroke: none; }
.desk-mark-dig .talk-glyph { width: 15px; height: 15px; margin: -1px 0 0 -1px; overflow: visible; color: var(--ink-soft); }
.desk-tag-count { color: var(--ink-faint); font-variant-numeric: tabular-nums; }
.desk-tag.is-on .desk-tag-count { color: inherit; opacity: .75; }
.desk-digs-table td { height: auto; padding-block: var(--space-3); }
.desk-digs-table td.desk-col-title { padding-left: var(--space-3); padding-right: var(--space-3); }
.desk-digs-table td.desk-col-title::before { content: none; }
.desk-dig-words { display: -webkit-box; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; color: var(--ink); font: 400 var(--fs-md)/1.4 var(--font-serif); text-decoration: none; overflow-wrap: anywhere; }
.desk-dig-words:hover, .desk-dig-words:focus-visible { color: var(--accent); }
.dig-row-tag { color: var(--accent); font: 400 .9em var(--font-ui); }
.desk-dig-where { display: flex; gap: 0; margin-top: 3px; }
.desk-dig-where > span { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.desk-dig-where > span + span::before { content: "·"; margin: 0 6px; color: var(--ink-faint); }
.desk-dig-where .desk-dig-on { flex: none; color: var(--accent); }
.desk-dig-where > span:nth-child(2) { color: var(--ink-soft); }
.desk-dig-when { display: none; }
/* A project on the web is laid out as the nook is (.nook-desk): its rail
   beside whichever of its things is open, in the nook's own columns, so
   stepping from one to the other moves nothing. Square as the nook is:
   one hairline card, rows ruled apart, no pills and no shadows. */
.project-page.has-rail { display: grid; grid-template-columns: 15rem minmax(0, 1fr); gap: var(--space-6); align-items: start; }
.project-main { min-width: 0; }
.project-page.has-rail .project-desk { margin-top: 0; }
.project-page.has-rail .project-head { display: none; }
.app:has(.project-page.has-rail) .way-mark { width: calc(15rem + var(--space-6)); padding-right: 0; }
.project-rail .project-tabs { display: grid; align-items: initial; gap: var(--space-5); margin: 0; }
.project-rail button.project-tab { padding: 0 var(--space-2); border: 0; border-radius: var(--radius); font: 400 var(--fs-sm) var(--font-ui); color: var(--ink); }
.project-rail button.project-tab.is-on { font-weight: 600; }
.project-rail button.desk-row { min-height: 32px; cursor: pointer; }
.project-rail button.desk-row:hover:not(:disabled) { border: 0; background: var(--paper-sunken); color: var(--ink); }
.project-rail button.desk-row.is-on, .project-rail button.desk-row.is-on:hover:not(:disabled) { background: var(--accent-soft); font-weight: 600; }
.project-rail .desk-row-name > .news-dot { margin-left: var(--space-2); }
.project-rail-mark { stroke-width: 1.9; }
button.project-rail-heading { min-height: 0; padding: 0; border: 0; background: none; box-shadow: none; color: inherit; font: inherit; letter-spacing: inherit; text-transform: inherit; cursor: pointer; }
button.project-rail-heading:hover:not(:disabled), button.project-rail-heading.is-on { border: 0; background: none; color: var(--ink); }
.project-rail-member .desk-face { flex: none; margin-left: 0; border: 0; }
.project-rail-member .desk-count { font-size: var(--fs-2xs); }
/* The switch between a project's library and its lounge: two halves of one
   squared control over the page, the one that is on filled. */
.project-main { position: relative; }
.project-switch-row { display: flex; align-items: center; gap: var(--space-3); min-height: 34px; margin-bottom: var(--space-3); }
.project-switch-row.has-add { padding-right: 9.5rem; }
.project-switch-row .project-mark-all { margin: 0 0 0 auto; padding: 0; }
.project-switch { display: inline-flex; flex: none; border: 1px solid var(--line-strong); border-radius: var(--radius); background: var(--card); overflow: hidden; }
button.project-switch-half { display: inline-flex; align-items: center; gap: 6px; min-height: 32px; padding: 0 var(--space-3); border: 0; border-radius: 0; background: none; box-shadow: none; color: var(--ink-soft); font: 500 var(--fs-sm) var(--font-ui); }
button.project-switch-half + .project-switch-half { border-left: 1px solid var(--line-strong); }
button.project-switch-half:hover:not(:disabled) { border-color: var(--line-strong); background: var(--paper-sunken); color: var(--ink); }
button.project-switch-half.is-on, button.project-switch-half.is-on:hover:not(:disabled) { background: var(--accent); color: var(--ink-inverse); }
.project-page.has-rail .project-paper-add { position: absolute; top: 0; right: 0; min-height: 34px; margin: 0; }
/* Inside a project the bar has no Lounge button: the project has a
   lounge of its own on the switch under the bar, and two things named
   Lounge would be one too many. Papol's mark still leads to the nook, and
   the Lounge is a step from there. At a project's door, for someone not
   in it, the button stays. */
.app:has(.project-page.is-desk) .way-room-anchor { display: none; }
/* The table a project's papers and boards are rows of: the nook's card
   and its head (.desk-table). */
.project-table-head { grid-template-columns: minmax(0, 1fr) 3rem 6.5rem 7.5rem; }
.project-table-head.is-boards { grid-template-columns: minmax(0, 1fr) 3rem; }
/* Digs and fondness stand in the middle of their columns, under their
   headings; who added a paper stays at the right edge. */
.project-table-head:not(.is-boards) span:is(:nth-child(2), :nth-child(3)) { text-align: center; }
.project-paper .project-row-end { justify-content: center; }
.project-row .project-row-open > .news-dot { margin-left: var(--space-2); }
.project-row-digs { color: var(--ink-soft); font: 400 var(--fs-xs) var(--font-ui); font-variant-numeric: tabular-nums; text-align: center; }
/* The faces stand in one line down the column and the dates start in
   another, whatever a date's length. */
.project-row-added { display: flex; align-items: center; justify-content: flex-start; padding-left: var(--space-4); gap: var(--space-2); color: var(--ink-faint); font: 400 var(--fs-xs) var(--font-ui); font-variant-numeric: tabular-nums; white-space: nowrap; }
/* The date column's heading is its chooser: the heading's own small caps,
   with the nook's chevron after it. */
.project-table-date { field-sizing: content; justify-self: center; max-width: 100%; padding: 2px 16px 2px 16px; border: 0; border-radius: var(--radius); background: transparent url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='8' height='5' viewBox='0 0 8 5'%3E%3Cpath d='M1 1l3 3 3-3' fill='none' stroke='%23888' stroke-width='1.4' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") right 4px center no-repeat; color: inherit; font: inherit; letter-spacing: inherit; text-transform: inherit; text-align: center; text-align-last: center; cursor: pointer; appearance: none; -webkit-appearance: none; }
.project-table-date:hover { color: var(--ink); background-color: var(--accent-soft); }
/* Digs and fondness are listed by from their headings, and the heading
   the papers are listed by is the dark one. */
.project-table-order { min-height: 0; margin: 0; padding: 2px 6px; border: 0; border-radius: var(--radius); background: transparent; box-shadow: none; color: inherit; font: inherit; letter-spacing: inherit; text-transform: inherit; transform: none; cursor: pointer; }
.project-table-order:hover { color: var(--ink); background-color: var(--accent-soft); }
.project-table-order:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
:is(.project-table-order, .project-table-date).is-chosen { color: var(--ink); }
.project-row-added .mini-avatar { width: 20px; height: 20px; font-size: var(--fs-2xs); }
.project-board-open .board-jacket > .panel { padding: var(--space-3) var(--space-4); border: 1px solid var(--line); border-radius: var(--radius); background: var(--card); }
/* And the box under a thread unfolded in the member's own Lounge, where a project's rows are listed too. */
.project-lounge .thread-composer, .room-row-open .thread-composer { border-radius: var(--radius); box-shadow: none; }
@media (max-width: 760px) {
  .project-table-head { display: none; }
  .project-row, .project-row.project-board { grid-template-columns: minmax(0, 1fr) auto; }
  .project-row-digs, .project-row-added { display: none; }
}
/* Inside a project there is no rail: the project takes the width. */
.nook-desk.is-project { grid-template-columns: minmax(0, 1fr); }
.nook-desk.is-reviewing { grid-template-columns: minmax(0, 1fr); }
/* The Mac's Lounge: its rail is the window's sidebar, so the page is the card. */
.nook-desk.is-railless { grid-template-columns: minmax(0, 1fr); }
.room.is-railless .room-finder { max-width: 26rem; margin-bottom: var(--space-4); }
.nook-desk.is-reviewing .desk-rail,
.nook-desk.is-reviewing .desk-search,
.nook-desk.is-reviewing .desk-chips,
.nook-desk.is-reviewing .desk-table { display: none; }
.nook-desk.is-reviewing .desk-filter, .nook-desk.is-reviewing .desk-actions { position: static; display: block; margin: 0; padding: 0; }
@media (max-width: 760px) {
  .nook-desk { grid-template-columns: minmax(0, 1fr); gap: var(--space-5); }
  .desk-rail, .desk-rail-body { position: static; display: contents; }
  .desk-rail-part:first-child { order: -2; }
  /* Whoever asked to be friends comes first on a phone, over the folded
     Friends: an answer owed is not left under what can wait. */
  .room-requests { order: -3; }
  /* The Lounge's Friends come after the news on a phone, at the foot of
     the page (the nook's Projects stay over its papers). */
  .room .desk-rail-part:first-child { order: 0; }
  /* The same in the nook: a jacket on a narrow window is the paper alone,
     without the projects, shelves and boards. The mark leads back to them. */
  .nook-desk:has(.paper-jacket) .desk-rail { display: none; }
  .desk-main { order: -1; }
  .desk-filter { position: static; flex-wrap: wrap; padding: 0; margin-bottom: var(--space-3); }
  /* The top of a phone: a project is one line, its faces at the right; the
     filter and Add share a line; the tags are one line that scrolls
     sideways, fading at its right edge where more may wait. The papers start as high as they can. */
  .nook-desk { gap: var(--space-4); }
  .desk-project { display: flex; align-items: center; gap: var(--space-3); min-height: 36px; padding: 0 var(--space-2); box-sizing: border-box; }
  .desk-project-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .desk-project-foot { flex: none; flex-direction: row-reverse; gap: var(--space-2); }
  .desk-project { padding-right: calc(var(--space-2) + 36px); }
  .desk-project-shown { bottom: 6px; }
  .desk-filter { gap: var(--space-2); }
  .desk-search { flex: 1 1 0; }
  .desk-actions { order: 1; }
  .desk-chips { order: 2; flex: 1 1 100%; }
  .desk-chips:empty { display: none; }
  .desk-tags { flex-wrap: nowrap; min-width: 0; overflow-x: auto; scrollbar-width: none; padding-right: var(--space-5); -webkit-mask-image: linear-gradient(to right, #000 calc(100% - var(--space-5)), transparent); mask-image: linear-gradient(to right, #000 calc(100% - var(--space-5)), transparent); }
  .desk-tags::-webkit-scrollbar { display: none; }
  .desk-tag { flex: none; white-space: nowrap; }
  .desk-table thead, .desk-table .desk-col-date, .desk-table .desk-col-effort { display: none; }
  .desk-table, .desk-table tbody { display: block; table-layout: auto; }
  /* With no headings here, a list no paper answers has nothing to draw. */
  .desk-table.is-empty { display: none; }
  .desk-table tr { display: grid; grid-template-columns: minmax(0, 1fr); align-items: center; border-bottom: 1px solid var(--line); }
  .desk-table tbody tr:last-child { border-bottom: 0; }
  .desk-table td { display: block; height: auto; border: 0; }
  .desk-meta { white-space: normal; }
  .desk-dig-where { display: block; }
  .desk-dig-where > span, .desk-dig-where > .desk-dig-when { display: inline; white-space: normal; }
}

/* ---------- Friends ---------- */
/* What stands between me and someone: one quiet pill that says it, and is
   the press that changes it. */
.friend-button { display: inline-flex; flex: none; align-items: center; gap: var(--space-2); }
.friend-button button { padding: calc(2px + var(--cap-room, 0px)) 10px; border-radius: 999px; box-shadow: none; font: 400 var(--fs-xs) var(--font-ui); white-space: nowrap; }
/* Asking, waiting and being friends are each a glyph in a small round
   button; only an answer still owed is put in words. */
.friend-button .friend-add, .friend-button .friend-requested, .friend-button .friend-is { display: inline-grid; place-items: center; width: 28px; height: 28px; padding: 0; border-color: transparent; background: transparent; color: var(--ink-soft); }
.friend-glyph { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
.friend-button .friend-add:hover:not(:disabled) { border-color: var(--accent-line); background: var(--accent-soft); color: var(--accent); }
.friend-button .friend-requested { color: var(--ink-faint); }
.friend-button .friend-requested:hover:not(:disabled) { border-color: var(--line); background: var(--paper-sunken); color: var(--ink-soft); }
.friend-button .friend-is { color: var(--gold-ink); }
.friend-button .friend-is:hover:not(:disabled) { border-color: var(--gold-line); background: var(--gold-soft); color: var(--gold-ink); }
.friend-button .friend-not-now { border-color: transparent; background: none; box-shadow: none; color: var(--ink-soft); }
.friend-error { color: var(--accent); font: 400 var(--fs-xs) var(--font-ui); }
.their-head .their-friend { margin-left: auto; }
.visibility-badge.friends, .visibility-badge.projects { color: var(--gold-ink); border-color: var(--gold-line); background: var(--gold-soft); }

/* A person in a line: face, name, affiliation, and what there is to say
   or do about them at the row's end. */
/* The Lounge is the one other place the bar leads, so it is a button to
   press: the app's own button, with the glyph the Mac sidebar gives the
   Lounge, its name, and the gold dot when a friend has news. */
.way-aside a.way-room {
  /* One width for "Lounge" (with or without its dot) and "My nook", so the
     button keeps its size and the member their place as the word changes. */
  box-sizing: border-box; justify-content: center; width: 7.5rem;
  gap: 6px; padding: 5px 14px 5px 11px; border: 1px solid var(--line-strong); border-radius: var(--radius);
  background: var(--card); box-shadow: 0 1px 0 rgba(var(--shade-rgb), 0.12); color: var(--ink); font: 500 var(--fs-md)/1.5 var(--font-ui);
  transition: color var(--motion-fast) var(--ease-out), background-color var(--motion-fast) var(--ease-out), border-color var(--motion-fast) var(--ease-out);
}
.way-aside a.way-room .way-room-word { padding-block: calc((1lh - 1cap) / 2); text-box: trim-both cap alphabetic; }
.way-aside a.way-room svg { flex: none; width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.way-aside a.way-room:hover, .way-aside a.way-room:focus-visible { border-color: var(--accent); background: var(--accent-soft); color: var(--accent); }
.way-aside a.way-room[aria-current] { border-color: var(--accent); color: var(--accent); }

/* A message in the Inbox that has an answer or a place: said under it. */
.notification-acts { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); padding: 0 var(--space-3) var(--space-3) calc(var(--space-2) + 14px + var(--space-2)); }
.notification-acts button { padding: calc(3px + var(--cap-room, 0px)) var(--space-3); border-radius: 999px; font: 400 var(--fs-sm) var(--font-ui); }
.notification-link { color: var(--ink-soft); font: 400 var(--fs-sm) var(--font-ui); }
.notification-link:hover { color: var(--accent); }
.notification-answered { color: var(--ink-soft); font: 400 var(--fs-sm) var(--font-ui); }
.notification-error { flex-basis: 100%; color: var(--red); font: 400 var(--fs-sm) var(--font-ui); }

/* Preferences: every choice in one place, a card to a subject, each
   kept as it is ticked. */
.preferences-panel { display: grid; gap: var(--space-4); }
.preferences-block { display: grid; gap: var(--space-2); margin: 0; }
.preferences-block .panel-title, .preferences-block .panel-note { margin: 0; }
.preferences-row label strong { color: var(--ink); font: 400 var(--fs-sm)/1.4 var(--font-ui); }
.preferences-row label { line-height: 1.4; }
.preferences-row .papol-select { width: 11rem; font-family: var(--font-ui); }
/* The one button among the dropdowns: as wide as they are, under a hairline
   that sets it apart from the rows it turns off. */
.preferences-email-all { margin-top: var(--space-1); padding-top: var(--space-3); border-top: 1px solid var(--line); }
.preferences-email-all span strong { color: var(--ink); font: 400 var(--fs-sm)/1.4 var(--font-ui); }
.preferences-email-all button { width: 11rem; font-size: var(--fs-sm); white-space: nowrap; }
.preferences-mac-note { display: grid; gap: 2px; margin: 0; }
.preferences-mac-note strong { color: var(--ink); font: 400 var(--fs-sm)/1.4 var(--font-ui); }
.preferences-mac-note span { color: var(--ink-soft); font: 400 var(--fs-sm)/1.4 var(--font-ui); }
.preferences-mac-download { justify-self: end; font: 400 var(--fs-sm)/1.4 var(--font-ui); }

/* ---------- The Lounge ---------- */
/* What my friends are reading and what they make of it: a paper to a row,
   and under its title a line for each friend. One column, as wide as a
   line of reading; the only gold is what is new. */
/* The Lounge is laid out as the nook is (.nook-desk): a rail that says
   whose news and what kind, and the rows in the nook's card beside it. */
.app:has(.room) { max-width: 1180px; }
.room-note { margin: 0; color: var(--ink-soft); font: 400 var(--fs-sm)/1.5 var(--font-ui); }
.room-note { padding: var(--space-3) var(--space-4); border-left: 2px solid var(--gold-line); background: var(--gold-soft); border-radius: 0 var(--radius) var(--radius) 0; }
.room-more { display: block; width: 100%; padding: var(--space-3); border: 0; border-top: 1px solid var(--line); border-radius: 0; background: transparent; box-shadow: none; color: var(--accent); font: 500 var(--fs-sm) var(--font-ui); cursor: pointer; }
.room-more:hover, .room-more:focus-visible { background: var(--paper-sunken); }
.room-more-left { margin-left: var(--space-2); color: var(--ink-faint); font-weight: 400; }
.room button.desk-row { cursor: pointer; }
/* A project in the rail: the bar its rows wear, in its colour, and its
   name, which leads into it; at the row's end the eye that lists its rows
   here or not, the one the nook's rail has (.desk-project-shown). */
.room-project-item { position: relative; }
.room-project { padding-right: calc(var(--space-2) + 36px); }
.room-project-mark { flex: none; width: 4px; height: 16px; margin: 0 8px 0 2px; border-radius: 2px; background: currentColor; }
.room-project-item .desk-project-shown { top: 50%; bottom: auto; transform: translateY(-50%); }
.room-friend-item { position: relative; }
.room-friend-item > .face-link { position: absolute; z-index: 1; top: 50%; left: calc(var(--space-2) - 6px); transform: translateY(-50%); }
.room-friend-item .mini-avatar { width: 20px; height: 20px; font-size: var(--fs-2xs); }
.room-friend-gap { flex: none; width: 20px; height: 20px; margin-left: -6px; }
.room-finder { padding: 0 0 var(--space-2); }
.room-finder-none { margin: 0; padding: 0 var(--space-2); color: var(--ink-soft); font: 400 var(--fs-xs) var(--font-ui); }
.room-found { display: grid; gap: var(--space-2); margin: var(--space-1) 0 0; padding: 0 var(--space-2); list-style: none; }
.room-found li { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: var(--space-2); }
.room-found .mini-avatar { width: 20px; height: 20px; font-size: var(--fs-2xs); }
.room-found-who { display: grid; min-width: 0; }
.room-found-name { overflow: hidden; color: var(--ink); font: 500 var(--fs-sm) var(--font-ui); text-decoration: none; text-overflow: ellipsis; white-space: nowrap; }
.room-found-name:hover { color: var(--accent); }
.room-found-where { overflow: hidden; color: var(--ink-faint); font: 400 var(--fs-xs) var(--font-ui); text-overflow: ellipsis; white-space: nowrap; }
/* People to ask, above the news: three to a line, each a small card of
   who, the friend button and Not interested, and under them why. */
.room-suggested { margin: 0 0 var(--space-5); }
.room-suggested-head { margin: 0 0 var(--space-2); color: var(--ink-faint); font: 600 var(--fs-2xs) var(--font-ui); letter-spacing: .08em; text-transform: uppercase; }
.room-suggestions { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-3); margin: 0; padding: 0; list-style: none; }
.room-suggestion { display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto; grid-template-rows: minmax(34px, auto) auto; align-content: start; align-items: center; gap: 0 var(--space-2); padding: var(--space-3); border: 1px solid var(--line); border-radius: var(--radius); background: var(--card); }
.room-suggestion .mini-avatar { width: 28px; height: 28px; font-size: var(--fs-xs); }
.room-suggestion-who { display: grid; min-width: 0; }
/* A suggested project's mark, where a person's face is. */
.room-suggestion-mark { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 999px; background: var(--paper-sunken); color: var(--ink-soft); }
.room-suggestion-mark svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
.room-suggestion-why { grid-row: 2; grid-column: 1 / 3; align-self: center; }
/* The line of why keeps its own space over it: a row gap would also be
   under a card that has no such line, leaving more under it than over. */
.room-suggestion-why { grid-column: 1 / -1; align-self: start; margin-top: var(--space-1); color: var(--ink-soft); font: 400 var(--fs-xs)/1.45 var(--font-ui); display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; }
/* Someone who asked: an answer owed, so the card is tinted and edged in
   the accent among the suggested, the same size as they are, and its
   line leads with what is asked. */
.room-request { border-color: var(--accent-line); background: var(--accent-soft); }
.room-request-ask strong { color: var(--ink); font-weight: 600; }
.room-request-ask .news-dot { margin-right: 2px; }
.room-request .room-request-not-now:hover, .room-request .room-request-not-now:focus-visible { background: var(--card); }
.room-suggestion-hide { display: inline-grid; place-items: center; width: 28px; height: 28px; padding: 0; border: 1px solid transparent; border-radius: 999px; background: transparent; box-shadow: none; color: var(--ink-faint); cursor: pointer; }
.room-suggestion-hide svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; }
.room-suggestion-hide:hover, .room-suggestion-hide:focus-visible { border-color: var(--line); background: var(--paper-sunken); color: var(--ink-soft); }
.room-suggestion.is-asked :is(.friend-button, .room-suggestion-hide) { pointer-events: none; }
.room-suggestion.is-asked .room-suggestion-hide { visibility: hidden; }
@media (max-width: 900px) { .room-suggestions { grid-template-columns: minmax(0, 1fr); gap: var(--space-2); } }
.room-nook-link { margin-left: var(--space-4); color: var(--ink-faint); font: 400 var(--fs-sm) var(--font-ui); letter-spacing: 0; text-decoration: none; }
.room-nook-link:hover, .room-nook-link:focus-visible { color: var(--accent); }
.room-head { grid-template-columns: minmax(0, 1fr) 6rem 4.5rem; }
/* The Lounge's rows are the nook's rows: the same card, the same title and
   authors line (.desk-title, .desk-meta), the same rule and resting tint.
   What is the Lounge's own sits at the right: faces, and what to press. */
.room-row { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); }
.room-row:last-child { border-radius: 0 0 var(--radius) var(--radius); }
.room-row:last-child { border-bottom: 0; }
.room-row-head { position: relative; display: flex; align-items: center; gap: var(--space-3); }
.room-row-lead { display: contents; }
/* A row is pressed on its mark and anywhere in its title's column, not
   only on the title: the title's link is spread over that column, from
   the row's left edge to where the column ends and over the row's whole
   height. The rest of the row is pressed too, by rowOpen.js. An open row folds
   from the same place it unfolds from: a paper's ways in stand in that
   column once it is unfolded (.room-row-lead holds its words and them),
   and the link is spread over all of it. On a phone the column is
   the row's width and the rest wraps under it, so the link is the whole
   row there (it is placed in the head), with the glyphs and the faces
   over it. */
.room-row-text > :is(a.room-title, a.room-thread-open)::after { content: ''; position: absolute; inset: calc(-1 * var(--space-2)) calc(-1 * var(--space-3)); }
.room-row :is(.paper-quick, .room-ways :is(a, button, .hint-anchor), .room-who-face) { position: relative; }
/* The mark keeps its place: the column is at the middle of the head, as
   the mark is, and starts at the head's left edge. */
@media (min-width: 641px) {
  .room-row-text, .room-row-lead { position: relative; }
  .room-row-lead > .room-row-text { position: static; }
  .room-row-text > :is(a.room-title, a.room-thread-open)::after { right: 0; }
  .room-row-lead { display: flex; flex: 1; align-items: center; gap: var(--space-3); min-width: 0; }
}
/* In a project's lounge a thread or a dig opens under its own row, which
   stays as its heading. */
.room-row-open:last-child { border-bottom: 0; border-radius: 0 0 var(--radius) var(--radius); }
/* The digs gathered under a paper's row or a board's: said in the row's
   own line, and unfolded as a list of their own inside the band. */
.room-digs-said { color: var(--ink-soft); font-weight: 600; }
/* What a dig's row is on, in its line of small words: the paper or the
   board, a little darker than the rest of the line. */
.room-dig-on { color: var(--ink-soft); }
.room-digs-said:empty { display: none; }
/* A paper's row or a board's unfolded from its title. A board's jacket is
   a card of its own inside the band, then its digs. A paper's ways in
   stand on its row, so only its digs are under it. */
.room-row-open.is-unfolded { display: grid; gap: var(--space-3); }
.room-jacket { min-width: 0; }
/* With digs under it the jacket and their list are one card. */
.room-row-open.is-unfolded:has(> .room-jacket + .room-digs) { gap: 0; }
.room-row-open.is-unfolded > .room-jacket.is-board:has(+ .room-digs) .panel { border-radius: var(--radius) var(--radius) 0 0; }
.room-row-open.is-unfolded > .room-jacket + .room-digs { border-top: 0; border-radius: 0 0 var(--radius) var(--radius); }
.room-row-open.is-unfolded > .room-jacket + .room-digs > .room-row:first-child { border-radius: 0; }
/* A paper's ways in, on its unfolded row: straight after its words, at the
   left, without adding to its height. The words then take only their own
   width, and the room left over is at the right of the ways. Who added the
   paper is said beside them. */
.room-ways { flex: none; flex-wrap: nowrap; margin: -4px auto -4px var(--space-2); }
.room-row-text:has(+ .room-ways) { flex: 0 1 auto; }
.room-ways .project-paper-added { margin: 0 var(--space-2); white-space: nowrap; }
@media (max-width: 1100px) { .room-ways .project-paper-added { display: none; } }
/* On a phone they have a line of their own in the row, under its words;
   and beside a rail in a window as narrow as an iPad held upright. */
@media (max-width: 640px) {
  .room-ways { order: 5; flex-basis: 100%; flex-wrap: wrap; margin: 0; }
  .room-row-text:has(+ .room-ways) { flex: 1 1 100%; }
}
/* Beside a rail in a window as narrow as an iPad held upright there is
   no room for them after the words either: there too they go under. */
@media (min-width: 761px) and (max-width: 900px) {
  .room-row-lead:has(> .room-ways) { flex-wrap: wrap; row-gap: var(--space-1); }
  .room-ways { flex-basis: 100%; flex-wrap: wrap; margin: 0; }
  .room-row-text:has(+ .room-ways) { flex: 1 1 100%; }
}
.room-jacket.is-board .panel { margin: 0; box-shadow: none; }
.room-row.is-paper .room-title, .room-row.is-board .room-title { cursor: pointer; }
.room-row.is-paper .room-title:hover, .room-row.is-board .room-title:hover { color: var(--accent); text-decoration: underline; }
/* The whole row is pressed, past the title's column too (rowOpen.js): its
   title is underlined wherever a press opens it, which is anywhere but on
   what answers for itself (a glyph, the hearts, a face, a project's name). */
.room-row:has(a.room-title, a.room-thread-open) { cursor: pointer; }
.room-row :is(.hint-pop, .fondness-group-pop) { cursor: auto; }
.room-row:hover:not(:has(:is(a:not(.room-title, .room-thread-open), button, .hint-pop, .fondness-group-pop):hover)) .room-title { color: var(--accent); text-decoration: underline; }
/* An opened dig has no row over it: its own ground folds it. */
/* The dig's first line keeps clear of the mark, so that the writer's own
   tools on that line stand beside it. */
.room-digs .room-row-open { border-bottom: 1px solid var(--line); }
.room-digs .room-row-open:last-child { border-bottom: 0; }
/* Under its paper's row a dig need not name the paper again. */
.room-digs { border: 1px solid var(--line); border-radius: var(--radius); background: var(--card); }
.room-digs > .room-row:first-child { border-radius: var(--radius) var(--radius) 0 0; }
/* A dig's section is the card's white, as in a Library brief. */
.room-digs .room-row-open { padding: 6px var(--space-3); background: none; }
.room-digs .room-row-open .project-talk-panel { border: 0; padding: 0; background: none; }
/* A dig opened in a project's lounge is read at the size a thread is
   (.thread-jacket-said): its words, its names and dates, the faces, the
   step its posts hang in by, and the boxes that edit and answer. */
:is(.room-row-open .project-talk-panel, .paper-brief-dig) { --thread-face: 24px; --thread-step: calc(var(--thread-face) + var(--space-2)); }
:is(.room-row-open .project-talk-panel, .paper-brief-dig) .talk-post-head { font-size: var(--fs-sm); }
:is(.room-row-open .project-talk-panel, .paper-brief-dig) .talk-post-head b { font-size: var(--fs-base); }
:is(.room-row-open .project-talk-panel, .paper-brief-dig) .talk-post-head .mini-avatar { width: var(--thread-face); height: var(--thread-face); font-size: 11px; }
:is(.room-row-open .project-talk-panel, .paper-brief-dig) .talk-card.is-conversation .talk-post-body { max-width: 33rem; font-size: var(--fs-base); line-height: var(--lh-prose); }
:is(.room-row-open .project-talk-panel, .paper-brief-dig) .talk-post-edit :is(textarea, .md-field) { max-width: 33rem; font-size: var(--fs-base); line-height: var(--lh-prose); }
:is(.room-row-open .project-talk-panel, .paper-brief-dig) .talk-card.is-conversation .talk-post + .talk-post { padding-left: var(--thread-step); }
:is(.room-row-open .project-talk-panel, .paper-brief-dig) .talk-card.is-conversation .thread-composer.talk-reply-box { margin-left: var(--thread-step); }
:is(.room-row-open .project-talk-panel, .paper-brief-dig) .talk-card .thread-composer.talk-reply-box .md-field { font-size: var(--fs-base); }
:is(.room-row-open .project-talk-panel, .paper-brief-dig) .talk-card .thread-composer.talk-reply-box .mini-avatar { width: var(--thread-face); height: var(--thread-face); font-size: 11px; }
:is(.room-row-open .project-talk-panel, .paper-brief-dig) .talk-card .thread-composer.talk-reply-box .thread-composer-write { grid-template-columns: var(--thread-face) minmax(0, 1fr); }
:is(.room-row-open .project-talk-panel, .paper-brief-dig) .talk-card .thread-composer.talk-reply-box:not(.is-open) .thread-composer-write { grid-template-columns: var(--thread-face) minmax(0, 1fr) auto; }
.room-row-open .thread-jacket .panel, .room-row-open .project-talk-panel { position: static; margin: 0; padding: var(--space-3) var(--space-4); border: 1px solid var(--line); border-radius: var(--radius); background: var(--card); box-shadow: none; }
/* Who did something with the row: faces only, and what each did comes
   out under the row when a face is rested on, pressed or tabbed to. */
.room-faces { display: flex; flex: none; align-items: center; justify-content: flex-end; gap: 4px; width: 6rem; }
.room-when { flex: none; width: 4.5rem; color: var(--ink-faint); font: 400 var(--fs-xs) var(--font-ui); text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
.room-who { position: relative; display: inline-flex; }
.room-who-face { display: inline-flex; border-radius: 50%; cursor: pointer; text-decoration: none; }
.room-who-face:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.room-who-face .mini-avatar { width: 22px; height: 22px; font-size: var(--fs-2xs); }
.room-pop { position: absolute; z-index: 20; top: calc(100% + 6px); right: -8px; width: 22rem; max-width: 80vw; padding: var(--space-3); border: 1px solid var(--line-strong); border-radius: var(--radius-lg); background: var(--card); box-shadow: var(--shadow-md); visibility: hidden; opacity: 0; transition: opacity 0.12s 0.2s, visibility 0s 0.32s; }
.room-pop-who { display: flex; align-items: center; gap: var(--space-2); margin-bottom: var(--space-2); padding-bottom: var(--space-2); border-bottom: 1px solid var(--line); }
.room-pop-who .mini-avatar { width: 28px; height: 28px; font-size: var(--fs-xs); }
.room-person { color: var(--ink); font: 600 var(--fs-sm) var(--font-ui); text-decoration: none; }
.room-person:hover, .room-person:focus-visible { color: var(--accent); text-decoration: underline; }
.room-pop .room-lines { gap: var(--space-2); margin: 0; }
.room-pop .room-did { color: var(--ink-soft); font-weight: 500; }
.room-pop .room-words, .room-pop .room-dig-open { display: block; margin: 2px 0 0; }
.room-pop .room-posts { display: block; margin: 2px 0 0; }
.room-pop::before { content: ''; position: absolute; left: 0; right: 0; bottom: 100%; height: 10px; }
.room-who:hover .room-pop, .room-who:focus-within .room-pop { visibility: visible; opacity: 1; transition-delay: 0s; }
.room-who:hover .room-pop { z-index: 21; }
@media (prefers-reduced-motion: reduce) { .room-pop { transition: none; } }
/* Every row starts with its mark, in a gutter of its own at the middle of
   the whole row's height (it is placed in .room-row-head, faces and all), so the marks stand in one column down the card and
   the words start on one edge. */
.room-row-text { flex: 1; min-width: 0; padding-left: 36px; }
.room-mark { position: absolute; top: 50%; left: 0; display: grid; place-items: center; width: 24px; height: 24px; translate: 0 -50%; color: var(--ink-faint); }
/* A row from a project: that project's colour for its reader, as a bar
   down the row's left edge and on the row's mark. */
.room-row.is-from-project { box-shadow: inset 4px 0 0 var(--from-project); }
.room-row.is-from-project .room-mark { color: var(--from-project); }
.room-mark svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
/* A row's dot follows its title, so it is measured in the title's letters. */
.room-row .news-dot { margin-left: var(--space-2); font: 400 var(--fs-md) var(--font-serif); }
.room-title { overflow-wrap: anywhere; }
.room-kind { margin-right: var(--space-2); color: var(--ink-faint); font: 600 var(--fs-2xs) var(--font-ui); letter-spacing: 0.08em; text-transform: uppercase; }
.room-lines { display: grid; gap: 2px; margin: var(--space-1) 0 0; padding: 0; list-style: none; }
.room-line { display: flex; align-items: flex-start; gap: var(--space-2); }
.room-line .mini-avatar { flex: none; width: 18px; height: 18px; font-size: 9px; }
.room-said { flex: 1; min-width: 0; padding-top: 0; color: var(--ink-soft); font: 400 var(--fs-sm)/1.45 var(--font-ui); }
.room-said b { color: var(--ink); font-weight: 600; }
.room-said time { margin-left: var(--space-2); color: var(--ink-faint); font-size: var(--fs-xs); white-space: nowrap; }
.room-words { margin-left: var(--space-2); color: var(--ink); font: italic 400 var(--fs-sm)/1.45 var(--font-serif); overflow-wrap: anywhere; }
/* A dig's words are its door: pressed, they lead to the dig on the paper's jacket. */
.room-dig-open { display: inline; text-decoration: none; margin: 0; padding: 0; border: 0; background: none; box-shadow: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
.room-dig-open:hover:not(:disabled) { background: none; }
.room-dig-open:hover .room-words, .room-dig-open:focus-visible .room-words { color: var(--accent); }
.room-posts { display: inline-block; margin-left: var(--space-2); color: var(--ink-faint); font: 400 var(--fs-xs) var(--font-ui); }

/* A thread: something sent to the Lounge from a paper, and the replies
   under it. Its row is told from a paper's by the word before it; opened,
   the passage stands as a quotation with the way back to its place, then
   everything said, then the box to reply in. */
/* A link in what was said, as the page it leads to describes itself. A
   card is an aside to the talk and is set as one: small type behind a
   rule down its leading edge, as a quotation is, with no box of its own.
   One line says the site and the title, two more its first words, and a
   picture is a thumbnail beside them, so a card stands no taller than the
   line or two of talk that carries it. */
.thread-links { display: grid; gap: 6px; margin: 6px 0 0; padding: 0; list-style: none; }
.link-card { display: flex; align-items: center; gap: 10px; max-width: 30rem; padding: 1px 0 1px 10px; border-left: 2px solid var(--line-strong); color: var(--ink-soft); text-decoration: none; }
.link-card:hover, .link-card:focus-visible { border-left-color: var(--accent); }
.link-card:hover .link-card-title, .link-card:focus-visible .link-card-title { color: var(--accent); text-decoration: underline; }
/* A link to Papol itself: marked as Papol's own down its leading edge. */
.link-card.is-own { border-left-color: var(--accent); }
.link-card-text { display: grid; flex: 1; gap: 1px; min-width: 0; font: 400 var(--fs-xs)/1.45 var(--font-ui); }
.link-card-head { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* With no words under it, the title has their two lines. */
.link-card-head:only-child { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow-wrap: anywhere; white-space: normal; }
.link-card-site { color: var(--ink-faint); }
.link-card-site::after { content: " · "; }
.link-card-title { color: var(--ink); font-weight: 600; }
.link-card-description { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; overflow-wrap: anywhere; }
.link-card-picture { flex: none; width: 3.25rem; height: 3.25rem; overflow: hidden; border: 1px solid var(--line); border-radius: var(--radius); background: #fff; }
.link-card-picture img { display: block; width: 100%; height: 100%; object-fit: cover; }
/* A post read whole: every word of it as written, what it carries under
   the words (one thing in its own shape, several side by side), and the
   post it quotes behind a rule of its own. Its head is the link. */
.link-card.is-post { align-items: start; }
.link-card.is-post .link-card-text { gap: 4px; }
.link-card.is-post .link-card-head { color: inherit; text-decoration: none; }
.link-card-when { color: var(--ink-faint); }
.link-card-when::before { content: " · "; }
.link-card.is-post .link-card-description { display: block; overflow: visible; white-space: pre-wrap; }
.link-card-media { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; margin-top: 2px; }
.link-card-media.is-one { grid-template-columns: 1fr; justify-items: start; }
.link-card-media > a { position: relative; display: block; min-width: 0; }
.link-card-media :is(img, video) { display: block; width: 100%; aspect-ratio: 3 / 2; border: 1px solid var(--line); border-radius: var(--radius); background: #fff; object-fit: cover; }
.link-card-media.is-one :is(img, video) { width: auto; max-width: 100%; max-height: 22rem; object-fit: contain; }
.link-card-media.is-one > a { max-width: 100%; }
/* A video that plays on X: its still, marked as one. */
.link-card-media > a.is-video::after { content: ""; position: absolute; top: 50%; left: 50%; width: 2.5rem; height: 2.5rem; border-radius: 50%; background: rgb(0 0 0 / .6) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 40 40'%3E%3Cpath d='M16 12v16l13-8z' fill='%23fff'/%3E%3C/svg%3E") center / contain no-repeat; transform: translate(-50%, -50%); }
.link-card-quoted { display: grid; gap: 1px; margin-top: 2px; padding-left: 8px; border-left: 2px solid var(--line); }
/* A post on X, whole, as X draws it: a frame as wide as X draws a post
   (550px at most), behind the card's rule. Until X has drawn it the frame lies unseen behind the post's short
   card, at the width it will have: a browser leaves a frame with no
   room on the page undrawn, and X would never say how tall its post is. */
.link-post { max-width: 562px; padding-left: 10px; border-left: 2px solid var(--line-strong); }
.thread-links > li { position: relative; }
.link-post.is-waiting { position: absolute; inset: 0 0 auto; height: 100%; overflow: hidden; opacity: 0; pointer-events: none; }
.link-card-frame { display: block; width: 100%; border: 0; color-scheme: normal; }
.room-thread-open { display: block; text-decoration: none; width: 100%; margin: 0; padding: 0; border: 0; border-radius: 0; background: none; box-shadow: none; color: inherit; font: inherit; line-height: inherit; text-align: left; cursor: pointer; }
.room-thread-open:hover:not(:disabled) { background: none; }
.room-thread-open:hover .room-thread-about, .room-thread-open:focus-visible .room-thread-about { color: var(--accent); text-decoration: underline; }
.room-thread-open:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
/* What a thread is about is one line of the row, however long its words:
   cut where the line ends, in the middle of a word too long to fit, so a
   long name or address does not leave the line to its first few words. */
.room-thread-about { display: block; overflow: hidden; max-width: calc(100% - 5rem); white-space: nowrap; text-overflow: ellipsis; }
.room-thread-about.is-quote { font-style: italic; }
/* A thread's line is a row on one baseline: its kind, what it is about and
   the dot, which rests on that baseline (cap-middle, .news-dot). */
.room-thread-open { display: flex; align-items: baseline; }
.room-thread-open > .room-kind { flex: none; }
.room-thread-open > .room-thread-about { min-width: 0; }
/* A thread's jacket: the passage it started from set as the page's
   subject, then who sent it, the paper, and everything said. */
.thread-jacket-from { margin: var(--space-3) 0 0; padding: var(--space-1) 0 var(--space-1) var(--space-4); border-left: 2px solid var(--gold-line); }
.thread-jacket-from blockquote { margin: 0; color: var(--ink); font: 400 var(--fs-lg)/var(--lh-prose) var(--font-serif); white-space: pre-wrap; overflow-wrap: anywhere; }
.thread-jacket-from img { display: block; max-width: 100%; max-height: 28rem; border: 1px solid var(--line); border-radius: var(--radius); background: #fff; }
.thread-jacket-from blockquote + img { margin-top: var(--space-3); }
.room-reactions { margin-left: var(--space-2); }
.thread-jacket-paper { display: grid; gap: 2px; margin: var(--space-3) 0 0; }
a.thread-jacket-paper { width: fit-content; max-width: 100%; text-decoration: none; }
a.thread-jacket-paper:hover .thread-jacket-paper-title, a.thread-jacket-paper:focus-visible .thread-jacket-paper-title { color: var(--accent); text-decoration: underline; }
a.thread-jacket-paper:focus-visible { outline: 2px solid var(--accent); outline-offset: 3px; border-radius: 2px; }
.thread-jacket-paper-title { color: var(--ink); font: 400 var(--fs-md)/1.4 var(--font-serif); }
.thread-jacket-paper-meta { color: var(--ink-faint); font: 400 var(--fs-xs)/1.45 var(--font-ui); }
/* A thread is read as a column of some seventy-five letters, the measure
   prose is read across without losing the next line. */
.thread-jacket-said { max-width: 33rem; margin-top: 0; padding-top: 0; border-top: 0; }
.thread-jacket-said .talk-posts { padding: 0; }
.thread-jacket-said .talk-posts:empty { display: none; }
.thread-jacket-said .talk-post-body > :last-child { margin-bottom: 0; }
/* A thread reads as one conversation: its starter's words and every reply
   are set at one size and one leading, with one size of name and date.
   The starter's words are still the thread's subject, so they stand at
   the panel's edge under a larger face, and the replies hang a step in
   under a counted rule, each with its face in the margin and its words
   under its writer's name. */
/* The page's spaces keep one scale, close enough that a thread is read
   as one piece: 6px between words and their reactions, 8px between the
   parts of one post, 12px between replies and over the box that answers,
   and 16px over the line that counts them. The first and last things said
   stand on the panel's own padding. */
.thread-jacket-said { --thread-face: 24px; --thread-step: calc(var(--thread-face) + var(--space-2)); }
.thread-jacket-said .talk-post-head { font-size: var(--fs-sm); }
.thread-jacket-said .talk-post-head b { font-size: var(--fs-base); }
.thread-jacket-said .talk-post-body { font-size: var(--fs-base); line-height: var(--lh-prose); }
.thread-jacket-said .talk-post-body :is(p, ol, ul, blockquote, pre) { margin-bottom: var(--prose-gap); }
.thread-jacket-said .talk-post-body > :last-child { margin-bottom: 0; }
.thread-jacket-said .talk-post-edit :is(textarea, .md-field) { font-size: var(--fs-base); line-height: var(--lh-prose); }
.thread-jacket-said .reactions { margin-top: 6px; }
.thread-jacket-opening .talk-post { padding-top: 0; padding-bottom: 0; }
.thread-jacket-opening .talk-post-head { gap: 10px; margin-bottom: var(--space-2); }
.thread-jacket-opening .talk-post-head .mini-avatar { width: 30px; height: 30px; font-size: 13px; }
.thread-jacket-opening :is(.thread-links, .thread-attached) { margin-top: var(--space-2); }
.thread-jacket-opening .thread-jacket-from blockquote { font-size: var(--fs-base); line-height: var(--lh-prose); }
.thread-jacket-replies .talk-post { padding-top: 6px; padding-bottom: 6px; padding-left: calc(var(--space-2) + var(--thread-step)); }
.thread-jacket-replies .talk-post:last-child { padding-bottom: 0; }
.thread-jacket-replies .talk-post-head { margin: 0 0 0 calc(-1 * var(--thread-step)); }
.thread-jacket-replies .talk-post-head .mini-avatar { width: var(--thread-face); height: var(--thread-face); font-size: 11px; }
/* What a thread started from, behind one rule: the passage or the clip,
   and under it the paper it is from. */
.thread-jacket-origin { margin-bottom: var(--space-2); padding: var(--space-1) 0 var(--space-1) var(--space-4); border-left: 2px solid var(--gold-line); }
.thread-jacket-origin .thread-jacket-from { margin: 0; padding: 0; border-left: 0; }
.thread-jacket-origin .thread-jacket-paper { margin-top: var(--space-2); }
.thread-jacket-origin .thread-jacket-paper:first-child { margin-top: 0; }
.thread-jacket-origin:last-child { margin-bottom: 0; }
/* What a dig on a clip or on ink is written about: that piece of the page,
   set under the line that says who wrote it as a thread sets the passage
   it started from, on the same gold rule. It is paper, so it stays white
   at night as the pages in the pictures do. Its own width is no part of
   what its column asks for, so a wide piece on a phone is made to fit and
   never widens the page. */
.dig-shown { contain: inline-size; margin: var(--space-2) 0 var(--space-2); padding: var(--space-1) 0 var(--space-1) var(--space-4); border-left: 2px solid var(--gold-line); }
.dig-shown-piece { display: block; box-sizing: border-box; max-width: 100%; max-height: 28rem; overflow: hidden; border: 1px solid var(--line); border-radius: var(--radius); background: #fff; }
.dig-shown-piece canvas { display: block; width: 100%; height: auto; }
.dig-shown-piece:hover { border-color: var(--accent); }
.dig-shown-piece:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.thread-jacket-replies-head { display: flex; align-items: center; gap: var(--space-3); margin: var(--space-4) 0 2px; color: var(--ink-faint); font: 600 var(--fs-xs)/1.4 var(--font-ui); letter-spacing: .06em; text-transform: uppercase; }
.thread-jacket-replies-head::after { content: ''; flex: 1; height: 1px; background: var(--line); }
.thread-jacket-replies:empty + .error { margin-top: var(--space-3); }
/* The box a reply is written in: the Lounge's own, quieter at rest since
   it follows a conversation and does not open a page. */
.thread-composer.thread-jacket-reply { margin: var(--space-3) 0 0; }
/* Its face stands under the replies' faces, and its line is set at the
   size the thread is read at. */
.thread-composer.thread-jacket-reply .md-field { font-size: var(--fs-base); line-height: var(--lh-prose); }
.thread-composer.thread-jacket-reply:not(.is-open) { padding: var(--space-1) var(--space-2); }
.thread-composer.thread-jacket-reply .thread-composer-write { grid-template-columns: 24px minmax(0, 1fr); }
.thread-composer.thread-jacket-reply:not(.is-open) .thread-composer-write { grid-template-columns: 24px minmax(0, 1fr) auto; }
.thread-composer.thread-jacket-reply .mini-avatar, .thread-composer.thread-jacket-reply:not(.is-open) .mini-avatar { width: 24px; height: 24px; font-size: 11px; }
.thread-composer.thread-jacket-reply.is-open .mini-avatar { margin-top: 3px; }
.thread-composer.thread-jacket-reply :is(.thread-composer-files, .error) { margin-left: 0; padding-left: calc(24px + var(--space-2)); }
.thread-composer.thread-jacket-reply .thread-composer-bar-row { padding-left: calc(24px + var(--space-2) - 6px); }
/* Rewording what was said: the page's buttons are a size too big for a line under a box. */
.thread-jacket-said .talk-post-edit-foot button { min-height: 36px; padding: var(--space-1) var(--space-3); font-size: var(--fs-sm); }

/* A paper's jacket keeps one tight scale of spaces, each step for one
   kind of nearness: 2px inside one thing said (its line, its words, its
   reactions), 6px between things that belong together (a heading and its
   field, the heading and the first dig, a dig and what is said back,
   one reply and the next, the tools and who keeps the paper), 10px from
   the feet of a dig's last line to the next dig, which reads as the
   space between two of its lines, and 12px between sections. No line
   parts the digs: each starts at its writer's face. */
.paper-jacket { --near: 2px; --with: 6px; --dig: 10px; --apart: var(--space-3); }
/* The paper's own lines over its jacket sit one section's space above it, as the sections sit apart. */
.app:has(.paper-way-head) .way-bar { margin-bottom: var(--space-3); }
.paper-jacket .paper-info > .nooks-row { margin: var(--with) 0 0; }
.paper-jacket .paper-info > .inline-thought,
.paper-jacket .paper-info > .nooks-row + .inline-thought { margin: var(--apart) 0 0; }
.paper-jacket .paper-notes { margin-top: var(--apart); }
.paper-jacket .paper-notes-unkept { padding-top: var(--apart); }
.paper-jacket .paper-notes > .summary-block { margin: 0; }
.paper-jacket .paper-notes > .summary-block + .paper-dig { margin-top: var(--apart); }
.paper-jacket :is(.inline-thought, .paper-notes) h4 { margin-bottom: var(--with); }
.paper-jacket .paper-dig .talk-post-head { margin-bottom: var(--near); }
.paper-jacket .paper-dig .talk-post-body :is(p, ol, ul) { margin-bottom: var(--prose-gap); }
.paper-jacket .paper-dig .talk-post-body > :last-child { margin-bottom: 0; }
/* A dig's last line ends at its letters' feet, so the space under it is the gap alone and not the line's own leading too; reactions under it keep the line whole. */
.paper-jacket .paper-dig .talk-post-body:last-child { text-box: trim-end cap alphabetic; }
.paper-jacket .paper-dig .reactions { margin-top: var(--near); }
.paper-jacket .paper-dig .talk-card.is-conversation .talk-post + .talk-post { margin-top: var(--with); }
.paper-jacket .friend-digs { gap: var(--dig); }
.paper-jacket .friend-digs > .friend-dig + .friend-dig { padding-top: 0; border-top: 0; }
.paper-jacket .friend-digs.paper-mark-digs, .paper-jacket .paper-friend-digs { margin-top: var(--dig); padding-top: 0; border-top: 0; }
/* A friend's dig on a paper's jacket: whose, where, then the dig itself. */
.paper-friend-digs { margin-top: var(--space-4); padding-top: var(--space-4); border-top: 1px solid var(--line); }
/* My own digs at places in the paper, under my dig on the paper itself, in the same section. */
.friend-digs.paper-mark-digs { margin-top: var(--space-4); padding-top: var(--space-4); border-top: 1px solid var(--line); }
/* What a link led to in a lounge (a reply, what unfolded under a row, or
   the row), marked for a moment: the gold is laid over it and fades. */
.room-rows .is-pointed { position: relative; }
.room-rows .is-pointed::after { content: ""; position: absolute; inset: 0; z-index: 1; border-radius: inherit; background: var(--gold-soft); box-shadow: 0 0 0 2px var(--gold-line); pointer-events: none; opacity: 0; animation: lounge-pointed 2.5s var(--ease-out); }
/* A reply's mark runs from edge to edge of its thread's card, which cuts it off at its own border while the mark is on. */
.room-rows .talk-post.is-pointed::after { inset: -6px -100vw; border-radius: 0; }
.room-row-open .thread-jacket .panel:has(.is-pointed) { overflow: clip; }
@keyframes lounge-pointed { 0%, 25% { opacity: 0.5; } 100% { opacity: 0; } }
.room-rows .room-row.is-open { scroll-margin-top: var(--space-4); }
@media (prefers-reduced-motion: reduce) { .room-rows .is-pointed::after { animation-duration: 1ms; } }
/* The dig a link from the inbox named, for a moment. */
:is(.friend-dig, #your-dig) { border-radius: var(--radius); transition: box-shadow var(--motion-fast) var(--ease-out); }
:is(.friend-dig, #your-dig).is-pointed { box-shadow: 0 0 0 6px var(--card), 0 0 0 8px var(--accent); }
.friend-digs { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--space-4); margin: 0; padding: 0; list-style: none; }
/* A dig on the jacket, mine or a friend's, top to bottom: what it is about, the dig itself,
   then what was posted under it and the box that
   posts, both stepped in so they read as under the dig. */
.friend-dig-focus { display: inline-flex; align-items: baseline; gap: 4px; min-width: 0; white-space: nowrap; }
.friend-dig-focus::before { content: '·'; margin-right: 2px; color: var(--ink-faint); }
/* On a dig's first line the dot has the row's 8px on each side of it. */
.talk-post-head .friend-dig-focus::before { margin-right: 4px; }
a.friend-dig-focus-on { color: var(--accent); font-weight: 600; text-decoration: none; }
a.friend-dig-focus-on:hover { text-decoration: underline; text-underline-offset: 2px; }
.friend-dig-focus-what { color: var(--ink-faint); }
/* No tint and no box: a dig is its writer's line and words on the page,
   what is said back is set in under those words, and Reply after it. */
.paper-dig .talk-card.is-conversation .talk-post { padding: 0; border-radius: 0; background: none; }
.paper-dig .talk-card.is-conversation .talk-post:first-child:hover { background: none; }
.paper-dig .talk-card.is-conversation .talk-post-body { font-size: var(--fs-md); }
.paper-dig .talk-card.is-conversation .talk-post-edit { gap: var(--space-2); margin-top: var(--space-1); }
.paper-dig .talk-card.is-conversation .talk-post-edit :is(textarea, .md-field) { padding: 8px 10px; }
.paper-dig .talk-card.is-conversation .talk-post + .talk-post .talk-post-body { font-size: var(--fs-sm); }
.paper-dig .talk-card.is-conversation .talk-post + .talk-post { margin: var(--space-2) 0 0 26px; }
.friend-digs > .friend-dig + .friend-dig { padding-top: var(--space-4); border-top: 1px solid var(--line); }
.paper-dig .talk-card.is-conversation .thread-composer.talk-reply-box { margin: var(--space-2) 0 0 26px; }
@media (max-width: 640px) {
  .room { gap: var(--space-4); }
  /* The faces and whatever else wraps under the words start on the words'
     edge, after the mark's gutter. */
  .room-row-head { flex-wrap: wrap; gap: var(--space-2) var(--space-3); padding-left: 36px; }
  .room-row-text { flex-basis: calc(100% + 36px); margin-left: -36px; }
  .room-who { position: static; }
  .room-head, .room-when { display: none; }
  .room-faces { width: auto; justify-content: flex-start; }
  /* On a phone the line is narrow, so the words get three of them, and the
     thread's own page has the rest. */
  .room-thread-about { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; line-clamp: 3; max-width: none; white-space: normal; }
  .room-pop { left: 0; right: 0; width: auto; max-width: none; }
    .their-head { flex-wrap: wrap; }
}

/* Product-wide motion preference. Component media rules can remove layout
   transitions more selectively, while this guarantees that no newly added
   animation escapes the user's operating-system preference. */
`;
