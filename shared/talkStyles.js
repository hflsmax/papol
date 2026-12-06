import { inDark } from './designTokens.js';

// The dig pin and the dig card, worn by anything in a project that can
// hold a dig: on the project pages, and in the viewer on another member's
// annotation once a project is on. One sheet, so the two apps draw them
// alike.
export const talkStyles = `
/* Talk: one pin and one card for discussing anything in a project. The pin
   is a spade; the card is a board card, lifted. */
.talk-pin-wrap { position: relative; display: inline-flex; flex: none; align-items: center; gap: var(--space-1); vertical-align: middle; }
/* The dig pin: a spade, then the dig's post count. The spade's size is the
   pin's height; the count sits beside it, so any number fits. */
.talk-pin { position: relative; display: inline-flex; flex: none; align-items: center; gap: 1px; height: 28px; min-width: 28px; justify-content: center; padding: 0 3px; border: 0; border-radius: 999px; background: none; box-shadow: none; color: var(--accent-strong); cursor: pointer; transition: opacity var(--motion-fast) var(--ease-out), color var(--motion-fast) var(--ease-out); }
.talk-sm .talk-pin { height: 24px; min-width: 24px; }
.talk-lg .talk-pin { height: 34px; min-width: 34px; padding: 0 4px; }
.talk-glyph path { fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
.talk-glyph .talk-glyph-blade { fill: var(--accent-soft); }
.talk-glyph.is-outline .talk-glyph-blade { fill: none; }
.talk-pin .talk-glyph { display: block; flex: none; width: 22px; height: 22px; overflow: visible; }
.talk-sm .talk-pin .talk-glyph { width: 19px; height: 19px; }
.talk-lg .talk-pin .talk-glyph { width: 28px; height: 28px; }
.talk-pin:hover:not(:disabled), .talk-pin:focus-visible { border: 0; background: none; color: var(--accent); }
.talk-pin:focus-visible { outline: none; }
.talk-pin:focus-visible::before, .talk-pin.is-open::before { content: ''; position: absolute; inset: -3px; z-index: -1; border: 2px solid var(--accent); border-radius: 999px; background: var(--accent-soft); box-shadow: 0 0 0 2px var(--focus-soft); }
.talk-count { color: var(--accent-strong); font: 650 var(--fs-xs)/1 var(--font-ui); font-variant-numeric: tabular-nums; pointer-events: none; }
.talk-sm .talk-count { font-size: var(--fs-2xs); }
.talk-lg .talk-count { font-size: var(--fs-sm); }
.talk-pin.is-empty { color: var(--accent); opacity: 0; }
.talk-pin.is-empty:hover, .talk-pin.is-empty:focus-visible, .talk-pin.is-empty.is-open { opacity: 1; }
.talk-host:hover .talk-pin.is-empty, .talk-host:focus-within .talk-pin.is-empty, .talk-host.selected .talk-pin.is-empty, .talk-host.is-selected .talk-pin.is-empty { opacity: .9; }
@media (hover: none) { .talk-pin.is-empty { opacity: .6; } }
.talk-pin.is-new::after { content: ''; position: absolute; top: -2px; right: -3px; box-sizing: content-box; width: 7px; height: 7px; border: 2px solid var(--card); border-radius: 50%; background: var(--gold); }


/* The talk card: a board card lifted off the canvas. */
.talk-card { position: fixed; z-index: 300; display: flex; flex-direction: column; max-height: min(560px, calc(100vh - 16px)); overflow: hidden; border: 1px solid var(--line-strong); border-radius: 10px; background: var(--card); box-shadow: var(--shadow-md), 0 2px 5px rgba(var(--shade-rgb), .09); color: var(--ink); font-family: var(--font-ui); opacity: 0; visibility: hidden; }
.talk-card.is-placed { visibility: visible; opacity: 1; }
/* A dig read for the first time opens once it is read, whole and in its
   place, rather than as a header that then grows. */
.talk-card.is-placed:not(.is-inline)[data-blank] { visibility: hidden; }
.talk-card.is-sheet { left: 0; right: 0; bottom: 0; max-height: 78vh; border-radius: 14px 14px 0 0; border-bottom: 0; transform-origin: 50% 100%; }
/* Hosted in a scrolling page, the card rides in it rather than over it. */
.talk-card.is-hosted { position: absolute; }
.talk-card.is-inline { position: relative; z-index: auto; max-height: min(640px, calc(100vh - 2 * var(--space-4))); opacity: 1; visibility: visible; box-shadow: var(--shadow-sm); }
[data-shell='desktop'] .talk-card.is-inline { max-height: calc(100vh - 52px - 2 * var(--space-4)); }
@media (prefers-reduced-motion: reduce) { .talk-pin { transition: none; } }
.talk-card-header { flex: none; display: flex; align-items: center; gap: var(--space-2); min-height: 36px; padding: 5px 7px 5px 10px; background: color-mix(in srgb, var(--paper) 72%, var(--card)); }
.talk-card-close { display: inline-grid; width: 26px; height: 26px; place-items: center; padding: 0; border: 0; border-radius: 50%; background: none; box-shadow: none; color: var(--ink-soft); font: 400 20px/1 var(--font-ui); }
.talk-card-close { margin-left: auto; }
.phase-glyph { flex: none; width: 15px; height: 15px; overflow: visible; }
.phase-glyph.is-digging { color: color-mix(in srgb, var(--green) 80%, var(--green-ink)); }
.phase-glyph.is-stashed { color: #5a6fa3; }
${inDark([['.phase-glyph.is-stashed', 'color: #95a6d6;']])}
.phase-glyph.is-gold { color: var(--gold); }
.phase-glyph path.is-solid { fill: currentColor; stroke-width: 1; }
.phase-glyph path.is-tinted { fill: currentColor; fill-opacity: .28; }
.phase-glyph path { fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
/* The phase and, pressed, the four phases in a list dropped under it. */
.dig-phase-pick { position: relative; display: inline-flex; flex: none; margin-left: auto; }
.dig-phase-word { display: inline-flex; align-items: center; gap: 6px; min-height: 0; height: 26px; padding: 0 10px; border: 0; border-radius: 999px; background: var(--paper-sunken); box-shadow: none; color: var(--ink-soft); font: 600 var(--fs-xs)/26px var(--font-ui); letter-spacing: 0; text-transform: none; white-space: nowrap; cursor: pointer; transition: background-color var(--motion-fast) var(--ease-out), color var(--motion-fast) var(--ease-out); --cap-room: 0px; }
.dig-phase-word:hover:not(:disabled) { border: 0; background: var(--paper-sunken); color: var(--ink); }
.dig-phase-word.is-busy { opacity: .6; }
/* Its list is Papol's dropdown's own, hung from the pill's right edge. */
.papol-select-list.dig-phase-menu { right: 0; left: auto; min-width: 9.5rem; font-size: var(--fs-xs); }
.dig-phase-word .papol-select-value { display: contents; }
.dig-phase-pick .dig-phase-word .papol-select-chevron { display: none; }
.dig-phase-word:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
/* Open, the list under it says where the keyboard is; the pill only darkens. */
.dig-phase-pick.is-open .dig-phase-word, .dig-phase-pick.is-open .dig-phase-word:focus-visible { outline: 0; color: var(--ink); }
@media (pointer: coarse) { .dig-phase-word { height: 32px; line-height: 32px; } .papol-select-list.dig-phase-menu { font-size: var(--fs-sm); } }
.dig-phase-pick + .talk-card-close { margin-left: 0; }
/* On a post's head line the phase sits level with the name and date, in
   every engine: no button margin or native look to lift it off the line. */
.talk-post-head .dig-phase-pick { align-self: center; align-items: center; margin: 0; }
.talk-post-head .dig-phase-word { -webkit-appearance: none; appearance: none; margin: 0; vertical-align: middle; }
/* The glyph stands on its ground line, which drops below the words'
   baseline; lifted a pixel its middle meets the middle of the capitals,
   as the face and the trash already do. */
.talk-post-head .dig-phase-word svg { flex: none; display: block; position: relative; top: -1px; }
.talk-card-close:hover:not(:disabled) { border: 0; background: var(--accent-soft); color: var(--accent); }
/* Over the page: the subject, the phase and the close on one line, no bar. */
.talk-card-top { flex: none; display: flex; align-items: flex-start; gap: var(--space-2); padding: var(--space-3) 8px var(--space-1) var(--space-4); }
.talk-card-top .talk-card-subject { flex: 1 1 auto; min-width: 0; padding: 0; }
.talk-card-top .dig-phase-pick { margin-top: -3px; }
/* With no name the line is only the phase and the way to close, kept slim. */
.talk-card-top.is-unnamed { align-items: center; justify-content: flex-end; padding-top: 6px; padding-bottom: 0; }
.talk-card-top.is-unnamed :is(.dig-phase-pick, .talk-card-close) { margin-top: 0; }
/* With no line at its head at all, the card keeps as much room over the
   dig's first row as under its last. */
.talk-card > .talk-card-body:first-child { padding-top: var(--space-1); }
.talk-card-top .talk-card-close { margin-top: -5px; margin-right: -2px; }
.talk-card-subject { flex: none; margin: 0; padding: var(--space-3) var(--space-4) var(--space-2); overflow: hidden; color: var(--ink); font: 600 var(--fs-md)/1.35 var(--font-serif); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }

/* Whose dig: a thing holds one per member who started one. */
.talk-card-owners { flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: 4px; padding: 0 var(--space-4) var(--space-2); }
.talk-card-owners button { display: inline-flex; align-items: center; gap: 5px; min-height: 26px; padding: 2px 9px 2px 3px; border: 1px solid transparent; border-radius: 999px; background: none; box-shadow: none; color: var(--ink-soft); font: 600 var(--fs-xs) var(--font-ui); --cap-room: 0px; }
.talk-card-owners button .mini-avatar { width: 20px; height: 20px; font-size: 10px; }
.talk-card-owners button:hover:not(:disabled) { border-color: var(--line); background: none; color: var(--ink); }
.talk-card-owners button.is-on { border-color: var(--accent); background: var(--accent-soft); color: var(--accent-strong); }
.talk-card-owners button.talk-card-yours:not(.is-on) { border-style: dashed; border-color: var(--line-strong); }
.talk-card-body { flex: 1 1 auto; min-height: 0; overflow: auto; overscroll-behavior: contain; padding: var(--space-2) var(--space-4) 0; }
.talk-posts { margin: 0; padding: 0 0 var(--space-1); list-style: none; }
.talk-post + .talk-post { margin-top: var(--space-2); }
.talk-post-head { display: flex; align-items: center; gap: var(--space-2); margin: 0 0 2px; color: var(--ink-faint); font: var(--fs-xs) var(--font-ui); }
.talk-post-head .mini-avatar { width: 18px; height: 18px; font-size: 10px; }
.talk-post-head b { color: var(--ink); font-weight: 600; }
.talk-post.is-mine .talk-post-head b { color: var(--accent); }
/* The dot after a new post's time, at the middle of its capitals (.news-dot). */
.talk-post.is-new .talk-post-head time::after { content: ''; display: inline-block; width: 7px; height: 7px; margin-left: 6px; border-radius: 50%; background: var(--gold); vertical-align: middle; }
@supports (height: 1cap) { .talk-post.is-new .talk-post-head time::after { vertical-align: baseline; margin-top: -7px; translate: 0 calc(3.5px - .5cap); } }
/* One dig read as a conversation, the same in the brief, the Digs tab and
   the viewer's margin: the dig's words, then its posts a step in, the
   phase a word after the dig's date, and the box that posts starting where
   the posts begin. */
.talk-card.is-inline.is-conversation { position: relative; border: 0; border-radius: 0; background: none; box-shadow: none; max-height: none; overflow: visible; }
.talk-card.is-conversation .talk-card-body { overflow: visible; padding: 0; }
.talk-card.is-conversation .talk-card-error { margin-left: 0; }
.talk-card.is-conversation .talk-post { margin: 0; padding: var(--space-1) 0; }
.talk-card.is-conversation .talk-post:hover { background: none; }
.talk-card.is-conversation .talk-post + .talk-post { margin-top: 0; padding-left: 24px; }
.talk-card.is-conversation .talk-post-head { margin-bottom: 2px; }
.talk-card.is-conversation .talk-post-head .mini-avatar { width: 18px; height: 18px; font-size: 9px; }
.talk-card.is-conversation .talk-post-body { font-size: var(--fs-sm); line-height: 1.45; }
.talk-card.is-conversation .talk-post-body :is(p, ol, ul) { margin-bottom: .3em; }
.talk-card.is-conversation .talk-post-body > :last-child { margin-bottom: 0; }
.talk-card.is-conversation .talk-post-head .dig-phase-word { height: auto; margin-left: 0; padding: 0; background: none; color: var(--ink-faint); font: inherit; line-height: inherit; }
/* The dot has as much room after it as the row leaves before it: the
   word's own gap (6px) and this make the row's 8px. */
.talk-card.is-conversation .talk-post-head .dig-phase-word::before { content: '·'; margin-right: 2px; color: var(--ink-faint); }
/* The phase's word stands on the line the name, the date and the place
   stand on: its line is as tall as theirs, so centring it in the row puts
   its baseline where theirs is. Here the word is no pill, so the pills'
   trimmed line (commonStyles) is undone, as firmly as it was set. */
.talk-card.is-conversation .talk-post-head .dig-phase-word { line-height: normal !important; }
.talk-card.is-conversation .talk-post-head .dig-phase-word:hover:not(:disabled) { background: none; color: var(--ink); }
.talk-card.is-conversation .talk-post-head .dig-phase-pick { margin-left: 0; }
.talk-card.is-conversation .talk-post-head .papol-select-list.dig-phase-menu { right: auto; left: 0; }
/* Edit and Delete sit on the post's own head line, at its end, in every
   place a dig is read: the brief, the Digs tab and the viewer's margin. */
.talk-post-actions { display: inline-flex; gap: 2px; margin: -3px -4px -3px auto; }
.talk-post-actions > button { display: grid; width: 24px; height: 24px; min-height: 0; padding: 0; place-items: center; border: 0; border-radius: 50%; background: none; box-shadow: none; color: var(--ink-faint); --cap-room: 0px; }
.talk-post-actions svg { display: block; width: 14px; height: 14px; }
.talk-post-actions .action-glyph { fill: none; stroke: currentColor; stroke-width: 1.9; stroke-linecap: round; stroke-linejoin: round; }
.talk-post-actions .action-glyph-fill { fill: currentColor; stroke: none; }
.talk-post-actions > button:hover:not(:disabled), .talk-post-actions > button:focus-visible { background: var(--accent-soft); color: var(--accent); outline: none; }
.talk-post-actions button.is-danger:hover:not(:disabled), .talk-post-actions button.is-danger:focus-visible { background: var(--red-soft); color: var(--red); }
@media (pointer: coarse) { .talk-post-actions { margin-block: -8px; } .talk-post-actions > button { width: 32px; height: 32px; } }
.talk-post-edit { display: grid; gap: var(--space-1); }
.talk-post-edit :is(textarea, .md-field) { width: 100%; margin: 0; padding: 6px 8px; border: 1px solid var(--accent); border-radius: 6px; background: var(--card); color: var(--ink); font: var(--fs-sm)/1.4 var(--font-serif); resize: vertical; }
.talk-post-edit :is(textarea, .md-field):focus { box-shadow: 0 0 0 2px var(--focus-soft); outline: none; }
.talk-post-edit-foot { display: flex; justify-content: flex-end; gap: var(--space-2); }
/* Your dig, still to be written: it stands in the body, where its words will go. */
.talk-dig-new { display: grid; grid-template-columns: 22px minmax(0, 1fr) auto; align-items: start; gap: var(--space-2); padding: var(--space-2) 0; }
.talk-dig-new .mini-avatar { width: 22px; height: 22px; margin-top: 7px; font-size: 11px; }
.talk-dig-new :is(textarea, .md-field) { width: 100%; min-height: 36px; margin: 0; padding: 6px 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--card); color: var(--ink); font: var(--fs-md)/1.45 var(--font-serif); resize: none; max-height: 40vh; overflow-y: auto; }
/* The box keeps its size as it is focused and written in, and grows a
   line at a time only as the words need (Talk.jsx), so nothing jumps under
   the hand, and nothing shrinks from under a press on Dig. */
.talk-dig-new :is(textarea, .md-field):focus { border-color: var(--accent); box-shadow: 0 0 0 2px var(--focus-soft); outline: none; }
/* Dig stands beside the box, level with its first line. */
.talk-dig-new-foot { display: flex; }
.talk-dig-new-foot .primary { min-height: 36px; }
/* Tucked: your face, one thin line and its send button. The line stays one
   line when pressed and grows only as the words wrap, so writing a dig
   moves nothing around it. */
.talk-dig-new.is-tucked { grid-template-columns: 22px minmax(0, 1fr) auto; gap: 6px; }
.talk-dig-new.is-tucked .mini-avatar { margin-top: 3px; }
.talk-dig-new.is-tucked :is(textarea, .md-field) { box-sizing: border-box; scroll-margin-bottom: 16px; min-height: 28px; padding: 4px 10px; font-size: var(--fs-sm); line-height: 1.35; }
.talk-dig-new.is-tucked .talk-send { width: 28px; height: 28px; }
.talk-dig-new.is-tucked .talk-send svg { width: 15px; height: 15px; }
.talk-post-body { color: var(--ink); font: var(--fs-sm)/1.32 var(--font-serif); overflow-wrap: anywhere; }
.talk-post-body p { margin: 0 0 3px; }
.talk-post-body :is(ol, ul) { margin: 0 0 3px; padding-left: 1.3em; }
.talk-post-body li { margin-bottom: 0; }
.talk-post-body > :first-child { margin-top: 0; }
.talk-post-body > :last-child { margin-bottom: 0; }
.talk-card-error { margin: 0 var(--space-4) var(--space-2); color: var(--red); font: var(--fs-xs) var(--font-ui); }
.talk-post { margin: 0 calc(-1 * var(--space-2)); padding: 6px var(--space-2); }

/* The box words are written in, wherever talk happens: the Lounge's, to
   start a thread; under a thread, to reply; under a dig, to post in it
   (ThreadComposer.jsx). Here, with the rest of what a dig needs, since a
   dig is read in the viewer and on a board too. */
/* The box the Lounge opens with: start a thread from no paper. Words on
   top, what is attached under them, then the bar: formatting and
   attaching on the left, sending on the right. */
.thread-composer { display: grid; gap: var(--space-2); scroll-margin-bottom: var(--space-4); margin: 0 0 var(--space-4); padding: var(--space-3); border: 1px solid var(--line-strong); border-radius: var(--radius-lg); background: var(--card); }
.thread-composer:not(.is-open) { padding: var(--space-3) var(--space-4); border-color: color-mix(in srgb, var(--accent) 28%, var(--line)); background: var(--accent-soft); box-shadow: var(--shadow-sm); cursor: text; transition: border-color .15s, box-shadow .15s; }
.thread-composer:not(.is-open):hover { border-color: var(--accent); box-shadow: 0 2px 10px rgb(0 0 0 / .1); }
.thread-composer:not(.is-open) .thread-composer-write { grid-template-columns: 30px minmax(0, 1fr) auto; align-items: center; gap: var(--space-3); }
.thread-composer:not(.is-open) .mini-avatar { width: 30px; height: 30px; margin-top: 0; font-size: 13px; }
.thread-composer:not(.is-open) .md-field { font-size: var(--fs-lg); overflow: hidden; white-space: nowrap; }
.thread-composer:not(.is-open) .md-field[data-empty]::before { color: var(--ink-soft); }
.thread-composer-cue { display: inline-grid; place-items: center; width: 30px; height: 30px; color: var(--accent); cursor: pointer; }
.thread-composer-cue svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.thread-composer.is-open .md-field { min-height: 3.2em; }
.thread-composer:focus-within { border-color: var(--accent); box-shadow: 0 0 0 2px var(--focus-soft); }
.thread-composer.is-over { border-style: dashed; border-color: var(--accent); background: var(--accent-soft); }
.thread-composer-write { display: grid; grid-template-columns: 22px minmax(0, 1fr); align-items: start; gap: var(--space-2); }
.thread-composer-write .mini-avatar { width: 22px; height: 22px; margin-top: 4px; font-size: 11px; }
.thread-composer-write .md-field { width: 100%; max-height: 22rem; margin: 0; padding: 3px 2px; border: 0; background: none; color: var(--ink); font: 400 var(--fs-md)/1.5 var(--font-serif); outline: none; box-shadow: none; }
.thread-composer-bar-row { display: flex; align-items: center; gap: var(--space-2); padding-left: calc(22px + var(--space-2) - 6px); }
.thread-composer-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; flex: 1; min-width: 0; }
.thread-composer-tool { display: inline-grid; place-items: center; width: 30px; height: 30px; padding: 0; border: 0; border-radius: 6px; background: none; box-shadow: none; color: var(--ink-soft); font: 500 var(--fs-sm)/1 var(--font-serif); }
.thread-composer-tool.has-gap { margin-left: var(--space-2); }
.thread-composer-tool svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
.thread-composer-tool svg circle { fill: currentColor; stroke: none; }
.thread-composer-tool svg rect + circle { fill: none; stroke: currentColor; }
.thread-composer-tool svg circle.is-open { fill: none; stroke: currentColor; }
.thread-composer-tool:hover:not(:disabled), .thread-composer-tool:focus-visible { border: 0; background: var(--accent-soft); color: var(--accent); }
.thread-composer-tool:disabled { opacity: .4; cursor: default; }
.thread-composer .error { margin: 0 0 0 calc(22px + var(--space-2)); }
.thread-composer-files { display: grid; gap: var(--space-2); padding-left: calc(22px + var(--space-2)); }
.thread-composer-pictures, .thread-composer-attached { display: flex; flex-wrap: wrap; gap: var(--space-2); margin: 0; padding: 0; list-style: none; }
.thread-composer-pictures li { position: relative; width: 84px; height: 84px; border: 1px solid var(--line); border-radius: var(--radius); overflow: hidden; background: var(--paper); }
.thread-composer-pictures img { display: block; width: 100%; height: 100%; object-fit: cover; }
.thread-composer-pictures li.is-storing img { opacity: .55; }
.thread-composer-pictures li.is-failed { border-color: var(--red); }
.thread-composer-bar { position: absolute; left: 6px; right: 6px; bottom: 6px; height: 4px; border-radius: 2px; background: rgb(255 255 255 / .8); overflow: hidden; }
.thread-composer-bar span { display: block; height: 100%; background: var(--accent); }
.thread-composer-attached li { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; padding: 4px 4px 4px 8px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--paper); color: var(--ink); font: 400 var(--fs-xs)/1.4 var(--font-ui); }
.thread-composer-attached li.is-failed { border-color: var(--red); color: var(--red); }
.thread-composer-attached svg, .thread-attached-files svg { flex: none; width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; color: var(--ink-soft); }
.thread-composer-name, .thread-attached-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.thread-composer-size, .thread-attached-size { flex: none; color: var(--ink-faint); }
.thread-composer-remove { display: inline-grid; place-items: center; width: 20px; height: 20px; padding: 0; border: 0; border-radius: 50%; background: none; box-shadow: none; color: var(--ink-soft); font: 400 16px/1 var(--font-ui); }
.thread-composer-remove:hover:not(:disabled) { border: 0; background: var(--red-soft); color: var(--red); }
.thread-composer-pictures .thread-composer-remove { position: absolute; top: 3px; right: 3px; background: rgb(255 255 255 / .9); color: var(--ink); }
/* What was attached, as the thread's jacket shows it under the starter's words. */
.thread-attached { display: grid; gap: var(--space-2); margin-top: var(--space-2); }
.thread-attached-pictures, .thread-attached-files { display: flex; flex-wrap: wrap; gap: var(--space-2); margin: 0; padding: 0; list-style: none; }
.thread-attached-pictures img { display: block; height: 11rem; max-width: 100%; border: 1px solid var(--line); border-radius: var(--radius); background: #fff; object-fit: cover; }
.thread-attached-pictures.is-one img { height: auto; max-height: 26rem; object-fit: contain; }
.thread-attached-files a { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; padding: 5px 10px 5px 8px; border: 1px solid var(--line); border-radius: var(--radius); background: var(--paper); color: var(--ink); font: 400 var(--fs-xs)/1.4 var(--font-ui); text-decoration: none; }
.thread-attached-files a:hover, .thread-attached-files a:focus-visible { border-color: var(--accent); color: var(--accent); }
/* The box a reply is written in, under a thread or a dig: quieter at rest,
   since it follows a conversation and does not open a page. */
.thread-composer.is-reply:not(.is-open) { padding: var(--space-2) var(--space-3); border-color: var(--line); background: var(--paper); box-shadow: none; }
.thread-composer.is-reply:not(.is-open):hover { border-color: var(--accent); box-shadow: none; }
.thread-composer.is-reply:not(.is-open) .thread-composer-write { grid-template-columns: 22px minmax(0, 1fr) auto; gap: var(--space-2); }
.thread-composer.is-reply:not(.is-open) .mini-avatar { width: 22px; height: 22px; font-size: 11px; }
.thread-composer.is-reply:not(.is-open) .md-field { font-size: var(--fs-md); }
.thread-composer.is-reply:not(.is-open) .md-field[data-empty]::before { color: var(--ink-faint); }
.thread-composer.is-reply .thread-composer-cue { width: 22px; height: 22px; color: var(--ink-faint); }
.thread-composer.is-reply .thread-composer-cue svg { width: 16px; height: 16px; }
/* Under a dig: in its card over the page, the box stands at the card's
   foot; in a dig read as a conversation, it starts where the posts do and
   is set at their size. */
/* Until it is pressed, that box is the word Reply, where the box will stand. */
.talk-card .talk-reply { flex: none; margin: var(--space-2) var(--space-3) var(--space-3); }
.talk-card.is-conversation .talk-reply { margin: var(--space-1) 0 0 24px; }
.talk-card .talk-reply button { display: inline-flex; align-items: center; gap: 6px; min-height: 0; padding: 2px 0; border: 0; background: none; box-shadow: none; color: var(--ink-faint); font: 500 var(--fs-sm) var(--font-ui); cursor: pointer; }
.talk-card .talk-reply button svg { width: 15px; height: 15px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.talk-card .talk-reply button:hover, .talk-card .talk-reply button:focus-visible { background: none; color: var(--accent); }
.talk-card .thread-composer.talk-reply-box { flex: none; margin: var(--space-2) var(--space-3) var(--space-3); padding: var(--space-2); }
.talk-card .thread-composer.talk-reply-box:not(.is-open) { padding: 5px var(--space-2); }
.talk-card.is-conversation .thread-composer.talk-reply-box { margin: var(--space-1) 0 0 24px; }
.talk-card .thread-composer.talk-reply-box .md-field { font-size: var(--fs-sm); line-height: 1.45; }
.talk-card .thread-composer.talk-reply-box.is-open .md-field { min-height: 2.9em; }
.talk-card .thread-composer.talk-reply-box .mini-avatar { width: 18px; height: 18px; margin-top: 3px; font-size: 9px; }
.talk-card .thread-composer.talk-reply-box .thread-composer-write { grid-template-columns: 18px minmax(0, 1fr); }
.talk-card .thread-composer.talk-reply-box:not(.is-open) .thread-composer-write { grid-template-columns: 18px minmax(0, 1fr) auto; }
.talk-card .thread-composer.talk-reply-box:not(.is-open) .mini-avatar { margin-top: 0; }
.talk-card .thread-composer.talk-reply-box .thread-composer-cue { width: 18px; height: 18px; }
.talk-card .thread-composer.talk-reply-box .thread-composer-cue svg { width: 14px; height: 14px; }
.talk-card .thread-composer.talk-reply-box .thread-composer-bar-row { padding-left: 0; }
.talk-card .thread-composer.talk-reply-box .thread-composer-tool { width: 26px; height: 26px; }
.talk-card .thread-composer.talk-reply-box .thread-composer-tool svg { width: 16px; height: 16px; }
.talk-card .thread-composer.talk-reply-box .thread-composer-tool.has-gap { margin-left: var(--space-1); }
.talk-card .thread-composer.talk-reply-box .talk-send { flex: none; align-self: end; width: 28px; height: 28px; }
.talk-card .thread-composer.talk-reply-box .talk-send svg { width: 15px; height: 15px; }
.talk-card .thread-composer.talk-reply-box :is(.thread-composer-files, .error) { margin-left: 0; padding-left: 0; }
/* What a post carries, at a dig's size. */
.talk-card .thread-attached-pictures img { height: 8rem; }
.talk-card .thread-attached-pictures.is-one img { height: auto; max-height: 16rem; }
.talk-send { display: inline-grid; width: 34px; height: 34px; place-items: center; padding: 0; border: 0; border-radius: 50%; background: var(--accent); box-shadow: none; color: var(--ink-inverse); transition: opacity var(--motion-fast) var(--ease-out); }
.talk-send svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.talk-send:hover:not(:disabled) { border: 0; background: var(--accent-strong); color: var(--ink-inverse); }
.talk-send:disabled { border: 1px solid var(--line-strong); background: none; color: var(--ink-faint); opacity: 1; cursor: default; }

/* Reactions: the emoji set on something said, in a dig and in a thread
   alike. The button that offers them sits with Edit and Delete on the
   line that says who and when; the chips sit under the words, there only
   once somebody has set one. The reader's own chips take the accent. */
.reaction-add { position: relative; display: inline-flex; }
.reaction-add-button { display: grid; width: 24px; height: 24px; min-height: 0; padding: 0; place-items: center; border: 0; border-radius: 50%; background: none; box-shadow: none; color: var(--ink-faint); cursor: pointer; --cap-room: 0px; }
.reaction-add-button svg { display: block; width: 15px; height: 15px; }
.reaction-add-button .action-glyph { fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.reaction-add-button .action-glyph-fill { fill: currentColor; stroke: none; }
.reaction-add-button:hover:not(:disabled), .reaction-add-button:focus-visible, .reaction-add.is-open .reaction-add-button { background: var(--accent-soft); color: var(--accent); outline: none; }
/* The button shows when the reader reaches for what it is on: the pointer
   over the post (or the thread's jacket, for a thread sent with no
   words), the keyboard inside it, or its emoji open. A finger has no
   hover, so there it always shows. */
@media (hover: hover) {
  .reaction-add-button { opacity: 0; transition: opacity .12s; }
  :is(.talk-post, .thread-jacket):hover .reaction-add-button, .talk-post:focus-within .reaction-add-button, .reaction-add-button:focus-visible, .reaction-add.is-open .reaction-add-button { opacity: 1; }
  .thread-jacket:hover .talk-post:not(:hover) .reaction-add:not(.is-open) .reaction-add-button:not(:focus-visible) { opacity: 0; }
}
.reaction-menu { position: absolute; top: calc(100% + 4px); right: -4px; z-index: 30; display: flex; flex-direction: column; gap: 4px; padding: 6px; border: 1px solid var(--line); border-radius: 16px; background: var(--card); box-shadow: var(--shadow-md); }
.reaction-grid { display: grid; grid-template-columns: repeat(8, max-content); gap: 2px; }
.reaction-add .reaction-grid button { display: grid; flex: none; width: 30px; height: 30px; min-height: 0; padding: 0; place-items: center; border: 0; border-radius: 50%; background: none; box-shadow: none; color: var(--ink); font: 17px/1 var(--font-ui); cursor: pointer; --cap-room: 0px; }
.reaction-add .reaction-grid button:hover, .reaction-add .reaction-grid button:focus-visible { background: var(--accent-soft); color: var(--ink); outline: none; }
.reaction-add .reaction-grid button.is-mine { background: var(--accent-soft); box-shadow: inset 0 0 0 1px var(--accent); }
.reaction-add .reaction-more svg { display: block; width: 18px; height: 18px; fill: currentColor; stroke: none; }
.reaction-add .reaction-more { display: grid; place-items: center; align-self: stretch; min-height: 0; height: 26px; margin: 0; padding: 0 8px; border: 0; border-top: 1px solid var(--line); border-radius: 0 0 10px 10px; background: none; box-shadow: none; color: var(--ink-faint); font: 500 12px/1 var(--font-ui); cursor: pointer; --cap-room: 0px; }
.reaction-add .reaction-more:hover, .reaction-add .reaction-more:focus-visible { background: var(--accent-soft); color: var(--accent); outline: none; }
.reaction-add .reaction-search { box-sizing: border-box; width: 100%; min-height: 0; height: 28px; margin: 0; padding: 0 8px; border: 1px solid var(--line); border-radius: 8px; background: var(--paper); color: var(--ink); font: var(--fs-xs)/1 var(--font-ui); }
.reaction-every { display: flex; flex-direction: column; gap: 6px; max-height: 232px; overflow-y: auto; overscroll-behavior: contain; outline: none; }
.reaction-group { display: flex; flex-direction: column; gap: 2px; }
.reaction-group-name { position: sticky; top: 0; z-index: 1; padding: 3px 4px; background: var(--card); color: var(--ink-faint); font: 600 11px/1.2 var(--font-ui); letter-spacing: .04em; text-transform: uppercase; }
.reaction-none { box-sizing: border-box; width: 254px; padding: 12px 4px; color: var(--ink-faint); font: 13px/1.3 var(--font-ui); }
.reactions { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin: 4px 0 0; }
/* A chip as chat apps draw one: the emoji the larger of the two and the
   count a small, quieter number after it, both set on a line of their own
   height and centred by the row. */
.reaction { display: inline-flex; align-items: center; justify-content: center; gap: 5px; box-sizing: border-box; height: 24px; min-width: 34px; min-height: 0; margin: 0; padding: 0 8px; border: 2px solid var(--line); border-radius: 999px; background: var(--paper); box-shadow: none; color: var(--ink-faint); font: 600 12px/1 var(--font-ui); cursor: pointer; --cap-room: 0px; }
.reaction-emoji, .reaction-count { display: block; flex: none; line-height: 1; }
.reaction-emoji { font-size: 15px; }
/* A digit has no descender, so a line box centred would leave its ink
   high: the count's box is trimmed to the digit itself, from its cap
   height to its baseline, and that is what the row centres, in any font.
   Where the trim is not known the count is nudged down by the half
   descender it carries. */
.reaction-count { position: relative; top: 1px; font-variant-numeric: tabular-nums; }
@supports (text-box: trim-both cap alphabetic) { .reaction-count { top: 0; text-box: trim-both cap alphabetic; } }
.reaction:hover:not(:disabled), .reaction:focus-visible { border-color: var(--accent); background: var(--paper); color: var(--ink); outline: none; }
.reaction.is-mine { border-color: var(--accent); background: var(--accent-soft); color: var(--accent-strong); }
/* At the end of a row of chips the emoji open from the row's start. */
.reactions .reaction-menu { right: auto; left: -4px; }
.reaction-tally { display: inline-flex; gap: 6px; white-space: nowrap; }
/* Papol's own hint (shared/tip.js): the name of what is under the pointer,
   in the Navigator's dark label, hung on the body over the thing. */
.papol-tip { position: fixed; z-index: 2000; top: 0; left: 0; box-sizing: border-box; width: max-content; max-width: min(280px, calc(100vw - 16px)); padding: 4px 8px; border-radius: 5px; background: var(--ink); color: var(--ink-inverse); font: 500 var(--fs-xs)/1.35 var(--font-ui); overflow-wrap: break-word; box-shadow: var(--shadow-md); pointer-events: none; }
/* Its words stand midway in the label by their capitals, not by the line's
   box, which leaves more under them than over. */
@supports (text-box: trim-both cap alphabetic) { .papol-tip { padding: 7px 8px; text-box: trim-both cap alphabetic; } }
.papol-tip[hidden] { display: none; }
@media (pointer: coarse) { .reaction-add-button { width: 32px; height: 32px; } .reaction { height: 30px; padding: 0 10px; } .reaction-add .reaction-grid button { width: 34px; height: 34px; } .reaction-grid { grid-template-columns: repeat(7, max-content); } .reaction-none { width: 250px; } }
`;
