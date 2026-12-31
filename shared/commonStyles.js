// Rules Papol and its viewer state identically: the text and focus
// treatment every page owes its user, the experimental sign, the sheet a
// dialog stands on, and the feedback dialog's whole costume. Each app keeps
// its own voice for the rest — buttons, type scale on the page, chrome —
// which is why this module is these rules and no more.
export const commonStyles = `
body {
  margin: 0;
  font-family: var(--font-serif);
  background: var(--paper);
  color: var(--ink);
  line-height: 1.65;
  /* A word longer than its line (an address, an identifier) breaks rather
     than runs out of its box. */
  overflow-wrap: break-word;
}

/* Said once, at the root: letters are drawn with the same weight on a
   light ground and a dark one. */
html {
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

/* A sideways swipe scrolls what can scroll and never goes back through the
   browser's history (swipeBack.js). */
html, body { overscroll-behavior-x: none; }

::selection {
  background: var(--accent-line);
  color: var(--ink);
}

/* One dependable keyboard treatment for ordinary controls. More specific
   component rules may adapt the shape (for example, annotations placed on a PDF),
   but focus must never rely on hover styling alone. */
:where(a[href], button, input, textarea, select, summary, [role='button'], [tabindex]):focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}

:where(input, textarea)::placeholder {
  color: var(--ink-faint);
  opacity: 1;
}

h1, h2, h3, h4, h5, h6 {
  font-weight: 600;
  line-height: 1.3;
}

/* A heading that wraps has lines of like length; a paragraph does not end
   on a word alone. Where a browser knows neither, nothing changes. */
:where(h1, h2, h3, h4, h5, h6) { text-wrap: balance; }
:where(p, li, blockquote, dd, figcaption) { text-wrap: pretty; }

/* Links take their colour from the app, never from the browser's
   blue/purple/red link states — a chip flashing red on click is the
   browser's :active default leaking through. Anything that should look
   like a link says so with its own colour. */
:where(a, a:visited, a:active) {
  color: inherit;
}

/* No grey flash box when tapping a control on a touch screen. */
a,
button,
label,
input[type='checkbox'] {
  -webkit-tap-highlight-color: transparent;
}

/* Every control inherits its context's type rather than falling back to
   a browser default — a bare <textarea> would otherwise render in
   monospace. Inheriting means a field picks up prose serif in a panel,
   mono inside an admin data table, and UI sans in the announce form. */
input,
textarea,
select {
  font-family: inherit;
  font-size: var(--fs-base);
  color: var(--ink);
}

/* On a touch screen a page is never wider than the screen. iOS zooms the
   page in on a focused field whose words are under sixteen pixels, and
   leaves it zoomed and loose from side to side; so there every field's
   words are sixteen pixels at least: the small steps of the type scale
   are one rem inside a field, whichever rule picks the step, and a field
   that names no step takes one rem too. (A board's cards keep their own
   sizes: they are scaled with the canvas.) And anything that still runs
   past the screen's edge is cut there rather than scrolled to. */
@media (pointer: coarse) {
  html, body { overflow-x: hidden; overflow-x: clip; }
  :is(input, textarea, select, [contenteditable], .hint-field):not(.board-viewport *) {
    --fs-2xs: 1rem;
    --fs-xs: 1rem;
    --fs-sm: 1rem;
    --fs-md: 1rem;
    --fs-base: 1rem;
  }
  :where(input, textarea, select, [contenteditable]):not(.board-viewport *) { font-size: 1rem; }
}

/* Papol's dropdown (shared/ui/Select.jsx): a field that shows what is
   chosen, and the list that drops under it. One dress wherever something
   is picked from a list; a place sets only the field's width and density.
   The selector is heavy on purpose, so no place's rule for its buttons
   reaches the field. */
.papol-select { position: relative; display: inline-flex; min-width: 0; max-width: 100%; vertical-align: middle; }
.papol-select > button.papol-select-field {
  display: flex;
  box-sizing: border-box;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  min-width: 0;
  min-height: 36px;
  margin: 0;
  padding: 7px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--card);
  box-shadow: none;
  color: var(--ink);
  font-family: inherit;
  font-size: var(--fs-base);
  font-weight: 400;
  line-height: 1.3;
  letter-spacing: 0;
  text-align: left;
  text-transform: none;
  transform: none;
  cursor: pointer;
  --cap-room: 0px;
}
.papol-select > button.papol-select-field:hover:not(:disabled) { border-color: var(--line-strong); background: var(--paper); color: var(--ink); }
.papol-select > button.papol-select-field:focus-visible,
.papol-select.is-open > button.papol-select-field { outline: 0; border-color: var(--accent); }
.papol-select > button.papol-select-field:disabled { cursor: default; opacity: .65; }
.papol-select-value { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.papol-select-chevron { flex: none; width: 16px; height: 16px; fill: none; stroke: var(--ink-soft); stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; transition: transform var(--motion-fast) var(--ease-out); }
.papol-select.is-open .papol-select-chevron { transform: rotate(180deg); }
.papol-select-list {
  position: absolute;
  top: calc(100% + 4px);
  left: 0;
  z-index: 400;
  box-sizing: border-box;
  display: block;
  width: max-content;
  min-width: 100%;
  max-width: min(26rem, calc(100vw - 24px));
  max-height: 20rem;
  padding: 4px;
  overflow-y: auto;
  overscroll-behavior: contain;
  border: 1px solid var(--line);
  border-radius: var(--radius-lg);
  background: var(--card);
  box-shadow: var(--shadow-md);
  color: var(--ink-soft);
  font: 500 var(--fs-sm)/1.3 var(--font-ui);
  text-align: left;
}
.papol-select-list.is-up { top: auto; bottom: calc(100% + 4px); }
.papol-select-option { display: flex; align-items: center; gap: 6px; min-height: 32px; box-sizing: border-box; padding: 4px 10px; overflow: hidden; border-radius: var(--radius); text-overflow: ellipsis; white-space: nowrap; cursor: pointer; }
/* One line is lit at a time, the one the pointer or the keys are on; the
   chosen line is the one in bold. */
.papol-select-option.is-active { background: var(--paper-sunken); color: var(--ink); }
.papol-select-option.is-on { color: var(--ink); font-weight: 600; }
.papol-select-option[aria-disabled='true'] { opacity: .5; cursor: default; }
@media (any-pointer: coarse) {
  .papol-select > button.papol-select-field { min-height: 40px; font-size: 1rem; }
  .papol-select-list { font-size: 1rem; }
  .papol-select-option { min-height: 40px; }
}
@media (prefers-reduced-motion: reduce) { .papol-select-chevron { transition: none; } }

/* One button across the Desk, the board, and the viewer: the same dress,
   the same hover, the same meanings of primary, danger and disabled. Only
   the density is the surface's business — the viewer sets a smaller size
   for its chrome, and nothing else. */
button {
  padding: calc(8px + var(--cap-room, 0px)) 18px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  background: var(--card);
  color: var(--ink);
  cursor: pointer;
  font-family: var(--font-ui);
  font-size: var(--fs-md);
  line-height: 1.5;
  box-shadow: 0 1px 0 rgba(var(--shade-rgb), 0.12);
  transition: color var(--motion-fast) var(--ease-out),
    background-color var(--motion-fast) var(--ease-out),
    border-color var(--motion-fast) var(--ease-out),
    box-shadow var(--motion-fast) var(--ease-out),
    transform var(--motion-fast) var(--ease-out);
}

/* A control's words are centred by their capitals. Centring the font's
   line box can leave them riding a pixel or two high, because that box
   keeps room for descenders the capitals never use, and how much room
   differs from one font and one browser to the next. Where the browser can trim a line to
   its capitals and baseline, the words of a plain button (and of each
   family that asks for it below) are trimmed, and the room the trim took
   comes back as padding, --cap-room on each side, so no control changes
   height. --cap-room is unset everywhere else, including every browser
   that cannot trim, so calc(6px + var(--cap-room, 0px)) in a padding is
   always safe. A plain button that a rule lays out as flex or grid is not
   trimmed (its words are an anonymous item), so that rule sets --cap-room
   back to 0. A label inside a flex control wears .cap-text instead: the
   same trim, its room given back as its own padding. (Not an @property:
   WebKit doubles a registered length made of lh and cap.) */
@supports (text-box: trim-both cap alphabetic) and (height: 1cap) and (height: 1lh) {
  :is(button:not([class]), button[class='primary'], button[class='danger'],
    button[class='primary full-width'], .cap-text, .feedback-button,
    .landing-button, .viewer-bar button.bar-link) {
    --cap-room: calc((1lh - 1cap) / 2);
    align-content: center;
    text-box: trim-both cap alphabetic;
  }
  .cap-text { padding-block: var(--cap-room, 0px); }
}

/* A field's hint is centred by its capitals too, but a field cannot be
   trimmed the way a button is: no browser trims a field's own placeholder
   (WebKit trims it and leaves it riding high), and what is typed is either
   not trimmed (WebKit) or trimmed and its descenders cut off (Chromium).
   So a field that wears .hint-field shows its hint as words of the page
   laid over it, a .cap-text trimmed and centred like any label; the
   placeholder itself stays for whoever is read the field aloud, unpainted.
   What is typed keeps the font's own line in padding that is the same
   above and below, which on Apple's system font sits within a third of a
   pixel of centre. Where nothing can be trimmed the hint is not shown and
   the placeholder is, as it always was. --hint-inset is where the field's
   words start: its padding and its border. */
.hint-field { --hint-inset: 2px; display: grid; align-items: center; min-width: 0; }
.hint-field > * { grid-area: 1 / 1; min-width: 0; }
.hint-field > input { width: 100%; font-family: inherit; font-size: inherit; }
.hint-field-hint { display: none; }
@supports (text-box: trim-both cap alphabetic) and (height: 1cap) and (height: 1lh) {
  .hint-field > input::placeholder { color: transparent; }
  .hint-field > input:placeholder-shown + .hint-field-hint {
    display: block;
    overflow: hidden;
    padding-inline: var(--hint-inset);
    color: var(--ink-faint);
    white-space: nowrap;
    text-overflow: ellipsis;
    pointer-events: none;
    user-select: none;
  }
}

button:hover:not(:disabled) {
  border-color: var(--accent);
  color: var(--accent);
  background: var(--accent-soft);
}

button.danger {
  background: var(--red-soft);
  border-color: var(--red-line);
  color: var(--red);
}

button.danger:hover:not(:disabled) {
  background: var(--red-soft);
  border-color: var(--red);
  color: var(--red);
}

button.primary {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--ink-inverse);
}

button.primary:hover:not(:disabled) {
  background: var(--accent-strong);
  color: var(--ink-inverse);
}

button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* An action written as prose: a control dressed as an inline dotted-underline
   link, whatever element it is. Dotted at rest, solid under the pointer. */
.link-button {
  border: none;
  background: none;
  box-shadow: none;
  padding: 0;
  color: var(--accent);
  text-decoration: underline;
  text-decoration-style: dotted;
  text-underline-offset: 3px;
  font-size: inherit;
  cursor: pointer;
}

.link-button:hover {
  border: none;
  background: none;
  text-decoration-style: solid;
}

.link-button.danger { color: var(--red); }

/* One way to wait (docs/waiting.md). A wait that can be measured is a
   bar, .wait-progress; one that cannot is the spinner, .wait-working. Both
   are the same secondary line, sit where the result will appear, and are
   the components in shared/ui/Waiting.js: nothing else draws a wait. */
.wait {
  color: var(--ink-faint);
  font-family: var(--font-ui);
  font-size: var(--fs-sm);
  line-height: 1.4;
}

.wait-working {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  max-width: 100%;
}

.wait-progress {
  display: grid;
  gap: 6px;
  width: 100%;
  min-width: 0;
}

.wait-text {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  min-width: 0;
}

.wait-label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wait-detail {
  flex: none;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

/* The bar: a hairline's height, the accent on the muted track. */
.wait-track {
  height: 3px;
  overflow: hidden;
  border-radius: var(--radius-pill);
  background: var(--line);
}

.wait-fill {
  height: 100%;
  border-radius: inherit;
  background: var(--accent);
  transition: width .15s linear;
}

/* One turning ring for every wait, one size everywhere. */
.spinner {
  display: inline-block;
  flex: 0 0 auto;
  width: 16px;
  height: 16px;
  border: 2px solid var(--line);
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: spin .8s linear infinite;
}

@keyframes spin { to { transform: rotate(360deg); } }

/* A page that is not here yet: its wait, centred where it will be. */
.loading {
  display: flex;
  justify-content: center;
  padding: 48px;
}

.error {
  background: var(--red-soft);
  color: var(--red);
  border: 1px solid var(--red-line);
  padding: 10px 14px;
  border-radius: var(--radius);
  margin-bottom: 16px;
  font-size: var(--fs-md);
}

.warning {
  background: var(--gold-soft);
  color: var(--gold-ink);
  border: 1px solid var(--gold-line);
  padding: 10px 14px;
  border-radius: var(--radius);
  margin-bottom: 16px;
  font-size: var(--fs-md);
}

/* The way out, drawn as the same house in the board toolbar and the
   viewer bar so the two shells read the same. It is an anchor where it can
   be, so a middle click or Command-click still opens Papol in a new tab. */
.board-toolbar .board-home,
.viewer-bar .home {
  display: grid;
  place-items: center;
  flex: none;
  width: 32px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--accent);
  text-decoration: none;
}

.board-toolbar .board-home:hover,
.viewer-bar .home:hover {
  background: color-mix(in srgb, var(--ink) 7%, transparent);
}

.board-toolbar .board-home:active,
.viewer-bar .home:active {
  background: color-mix(in srgb, var(--ink) 13%, transparent);
}

.board-toolbar .board-home svg,
.viewer-bar .home svg {
  width: 19px;
  height: 19px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}

/* The bar over a document, in the board and the viewer alike. It sits
   above everything that lies over the pages and makes a stacking context,
   so nothing hanging off a button in it can rise past this number. Each
   app states only how its bar rides the page: the viewer's sticks, the
   board's is pinned. */
.app-bar, .viewer-bar, .board-toolbar {
  z-index: 38;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 18px;
  border-bottom: 1px solid var(--line);
  background: var(--card);
  font-family: var(--font-ui);
}

/* A desktop window's bar is chrome, so its text is furniture, not copy —
   and on a Mac the traffic lights come first. */
[data-shell='desktop'] .board-toolbar,
[data-shell='desktop'] .viewer-bar {
  min-height: 52px;
  padding-block: 6px;
  user-select: none;
  -webkit-user-select: none;
}

[data-shell='desktop'][data-platform='mac'] .board-toolbar,
[data-shell='desktop'][data-platform='mac'] .viewer-bar {
  padding-left: 88px;
}

/* News in a project, anywhere it shows: one gold dot, never a count. */
/* A dot beside words sits at the middle of their capitals. The middle of
   a line is not that: it moves with each font's room over and under its
   letters, and with how a browser rounds it. So such a dot stands on the
   words' own baseline and is raised half a cap-height, less half itself
   ("cap-middle" below, wherever a dot or small mark is set this way). The
   raise is a translate because a browser rounds a raised baseline to a
   whole pixel and paints a translate where it falls. Its height is taken
   back in a margin, so it never makes its line taller. Where the cap unit is
   unknown the dot keeps the middle of the small letters, a little lower.
   The rule names the places a dot follows words in a line of text; a dot
   that is a badge on a face, or stands alone at a row's end, is not one. */
.news-dot { display: inline-block; flex: none; width: 7px; height: 7px; border-radius: 50%; background: var(--gold); vertical-align: middle; }
@supports (height: 1cap) {
  :is(.room-row, .room-request-ask, .notification-mark, .projects-row-text, .desk-project-name) .news-dot { vertical-align: baseline; margin-top: -7px; translate: 0 calc(3.5px - .5cap); }
}
.experimental-badge { border-color: var(--gold-line); background: var(--gold-soft); color: var(--gold-ink); }
.experimental-badge svg { width: 12px; height: 12px; fill: none; stroke: currentColor; stroke-width: 1.35; stroke-linecap: round; stroke-linejoin: round; }

/* Where a surface crashed and the boundary is standing in for it. Sized
   like a page's own notice, not a full-screen event: the crash is the
   surface's, and everything around it is still Papol. */
.render-error { max-width: 520px; margin: 48px auto; padding: 24px; }
@media (max-width: 560px) { .render-error { margin: 32px 16px; } }
.render-error h2 { margin-top: 0; }
.render-error-actions { display: flex; gap: 10px; margin-top: 14px; }

/* A sheet over a dimmed page: the feedback form everywhere, and the
   viewer's send-to-board box. The backdrop centres the sheet and swallows
   scrolling; the sheet is the one card allowed to scroll if it must. */
.sheet-back {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgba(var(--shade-rgb), 0.42);
  overscroll-behavior: contain;
}

.sheet {
  width: min(440px, 100%);
  max-height: 100%;
  overflow: auto;
  overscroll-behavior: contain;
  padding: 20px 22px;
  border-radius: var(--radius);
  background: var(--card);
  box-shadow: var(--shadow-overlay);
}

.sheet h3 { margin: 0 0 14px; font-size: var(--fs-lg); }

/* The one costume a floating card wears, whichever app it floats over. A
   new pop joins this list — or wears .pop-surface outright — instead of
   restating the costume; a member states only its own deviation (an accent
   border, a pill radius) beside its geometry. */
.card-surface, .panel, .auth-card, .learn-lesson, .board-staging-card,
.pop-surface,
.chip-pop, .share-menu, .tag-dropdown, .shelf-palette,
.board-actions-popover, .board-selection-menu, .board-new-hint,
.board-group-options-surface, .board-notice,
.search-pop, .paper-info-pop, .brush-pop, .ref-card, .note-pop,
.learn-papol, .link-return {
  background: var(--card);
  border: 1px solid var(--line);
  border-radius: var(--radius);
}

/* Floating adds the lift; everything else about the surface is above. */
.pop-surface,
.chip-pop, .share-menu, .tag-dropdown, .shelf-palette,
.board-actions-popover, .board-selection-menu, .board-new-hint,
.board-group-options-surface, .board-notice,
.search-pop, .paper-info-pop, .brush-pop, .ref-card, .note-pop,
.learn-papol, .link-return {
  box-shadow: var(--shadow-md);
}

/* A chip: something small enough to sit in a line, rounded to a pill so
   it reads as an object, not a word of the sentence around it. */
.chip, .nook-chip, .tag-chip,
.user-filter, .author-tag, .friend-tag {
  display: inline-flex;
  box-shadow: none;
  align-items: center;
  border: 1px solid var(--line);
  border-radius: var(--radius-pill);
  background: var(--card);
  color: var(--ink);
  text-decoration: none;
}

/* Text inside every compact pill uses one centering mechanism. Component
   rules still choose each chip's height, padding, colour and border; this
   rule trims the inherited line box and centres that box in the pill.
   New chip families wear .text-chip instead of rebuilding this geometry. */
.text-chip,
:where(
  .chip, .nook-chip, .tag-chip, .user-filter, .author-tag, .friend-tag, .badge,
  .chip-pop-tag, .nook-effort,
  .project-tab, .project-tab-new, .nook-projects-chip, .desk-tag,
  .board-toolbar-project, .board-selection-menu button,
  .board-group-arrange button, .board-notice button,
  .talk-card-owners button,
  .project-pill, .thing-face
) {
  display: inline-flex;
  box-sizing: border-box;
  align-items: center !important;
  line-height: 1 !important;
}

/* The identity disc. Sizes come from the place it sits. */
.avatar-initial,
.avatar-img {
  flex: none;
  border-radius: 50%;
}

.avatar-initial {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: var(--accent);
  color: var(--ink-inverse);
  /* One small letter, light on a colour: the interface's face, and heavy,
     where the prose face's thin strokes all but vanish. */
  font-family: var(--font-ui);
  font-weight: 600;
}

/* The initial sits on the circle's centre: the middle of the letter's
   width at the middle of the disc, and its capital's height about the
   middle too (a capital stands some .72em tall). */
.avatar-letter {
  display: block;
  flex: none;
  width: 100%;
  height: 100%;
  overflow: visible;
  fill: currentColor;
  /* In the picture's own units, a hundred to the disc: the letter is six
     tenths of the disc high, on a disc of any size. */
  font-size: 60px;
}

/* A user without a picture shows their initial on a colour of their
   own, so two initials are told apart at a glance. Two classes, so these
   beat the plain size classes but still yield to role colouring such as
   an author's gold. */
.avatar-initial.avatar-tint-0 { background: var(--identity-0); }
.avatar-initial.avatar-tint-1 { background: var(--identity-1); }
.avatar-initial.avatar-tint-2 { background: var(--identity-2); }
.avatar-initial.avatar-tint-3 { background: var(--identity-3); }
.avatar-initial.avatar-tint-4 { background: var(--identity-4); }
.avatar-initial.avatar-tint-5 { background: var(--identity-5); }

.mini-avatar {
  width: 22px;
  height: 22px;
}

/* A meta line: when or by whom, quiet under the thing it describes. */
.meta, .notification-date {
  color: var(--ink-faint);
  font-size: var(--fs-xs);
}

/* A hint: an aside the page can afford to whisper. */
.hint {
  color: var(--ink-faint);
}

/* A badge: one word in a small pill, uppercase so it reads as a stamp
   rather than a sentence. Each badge states only its palette. */
.badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  width: max-content;
  padding: 2px 7px;
  border: 1px solid transparent;
  border-radius: var(--radius-pill);
  font: 600 var(--fs-2xs) var(--font-ui);
  letter-spacing: .03em;
  text-transform: uppercase;
  vertical-align: middle;
  white-space: nowrap;
}

/* A kicker: the quiet small-caps line that names what sits under it. */
.kicker {
  font-size: var(--fs-sm);
  font-variant: small-caps;
  letter-spacing: 0.04em;
  color: var(--ink-soft);
  margin-bottom: 8px;
}

/* Bare: a control with no costume of its own — what it looks like is its
   content. The word the switch and the pin already used, now the word for
   every stripped control; hover repainting stays each member's business. */
.bare,
.switch-toggle, .paper-browser-toggle, .tag-input,
.back-button, .icon-button,
.notification-toggle, .board-booklet-spine,
.board-group-more, .board-group-arrange button, .board-notice button,
.shelf-name-input, .notice-banner-link, .admin-sort,
.tag-dropdown button, .shelf-palette button,
.share-menu > button, .share-menu > a,
.board-actions-popover button, .board-new-hint button,
.board-staging-card button, .board-inline-format button,
.manage-tag-row .tag-chip,
.navigator-sub, .navigator-anchor, .navigator-gear, .navigator-kind, .swatch, .shade, .shape, .weight,
.beast, .link-return-button, .link-return-hide, .pdf-link, .cite, .pin,
.note-pop-delete,
.desktop-sidebar-label-action, .desktop-sidebar-item,
.desktop-sync-button, .desktop-toolbar-button {
  border: 0;
  background: none;
  box-shadow: none;
}

/* The small way out of a transient surface: an unadorned ×, centered,
   quiet until pointed at. Each × states its own place and size. */
.dismiss-button {
  display: grid;
  place-items: center;
  flex: none;
  padding: 0;
  border: 0;
  background: none;
  box-shadow: none;
  color: var(--ink-faint);
  line-height: 1;
  cursor: pointer;
}

/* The same corner of every surface, so leaving a note about one of them is
   not a different habit from leaving one about another. */
.feedback-button {
  position: fixed;
  right: 20px;
  bottom: 20px;
  z-index: 90;
  /* A flex row, so the word sits centred in the chip's height. */
  display: inline-flex;
  align-items: center;
  height: 30px;
  padding: 0 14px;
  line-height: 1;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-pill);
  background: var(--card);
  color: var(--ink-soft);
  font-family: var(--font-ui);
  font-size: var(--fs-sm);
  cursor: pointer;
  box-shadow: 0 3px 12px rgba(var(--shade-rgb), 0.16);
}

/* Where its line can be trimmed to its capitals (see --cap-room above), the
   chip is a block that centres them in its height. */
@supports (text-box: trim-both cap alphabetic) {
  .feedback-button { display: inline-block; }
}

.feedback-button:hover {
  color: var(--accent);
  border-color: var(--accent);
  box-shadow: 0 4px 16px rgba(var(--shade-rgb), 0.22);
}

.feedback-sheet { width: min(420px, 100%); }

.feedback-field { margin-bottom: 12px; }

.feedback-field label {
  display: block;
  margin-bottom: 6px;
  font-family: var(--font-ui);
  font-size: var(--fs-sm);
  color: var(--ink-soft);
}

/* One writing field, wherever writing happens: a Desk form, the feedback
   sheet, the send-to-board box. */
.form-group input, .form-group textarea, .form-group .md-field,
.feedback-field input, .feedback-field textarea,
.send-selection-field textarea {
  width: 100%;
  padding: 9px 11px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--card);
  color: var(--ink);
  font-size: var(--fs-base);
  font-family: inherit;
}

.form-group input:focus, .form-group textarea:focus, .form-group .md-field:focus-within,
.feedback-field input:focus, .feedback-field textarea:focus,
.send-selection-field textarea:focus {
  outline: none;
  border-color: var(--accent);
}

.form-group textarea,
.feedback-field textarea, .send-selection-field textarea {
  resize: vertical;
}

.feedback-error {
  margin: 0 0 12px;
  font-size: var(--fs-sm);
  color: var(--red);
}

.feedback-diagnostics {
  margin: 0 0 14px;
  color: var(--ink-soft);
  font: var(--fs-sm)/1.4 var(--font-ui);
}

.feedback-diagnostics > label { display: flex; align-items: center; gap: 7px; }
.feedback-diagnostics input { width: auto; margin: 0; }
.feedback-diagnostics details { margin-top: 8px; }
.feedback-diagnostics summary { cursor: pointer; }
.feedback-diagnostics pre {
  max-height: 180px;
  overflow: auto;
  margin: 8px 0 0;
  padding: 9px;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--paper-sunken);
  color: var(--ink-soft);
  font: 11px/1.4 ui-monospace, SFMono-Regular, Menlo, monospace;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  user-select: text;
}

/* The row of ways out at the foot of a form or a sheet. */
.form-actions, .feedback-actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

.feedback-actions { margin-top: 4px; }

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    scroll-behavior: auto !important;
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
  }
}

/* A box for writing Markdown (shared/ui/MarkdownField.jsx): the words as
   typed, with what each mark does shown on them and the marks kept faint.
   It stands where a textarea would and takes the same rules; the words
   in it are CodeMirror's to lay out. */
.md-field {
  display: block;
  box-sizing: border-box;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  overflow-y: auto;
  cursor: text;
  text-align: left;
}
.md-field .mdf-mark { color: var(--ink-faint); font-weight: 400; font-style: normal; }
.md-field .mdf-code {
  padding: 1px 2px;
  border-radius: 3px;
  background: color-mix(in srgb, var(--ink) 7%, transparent);
  font-family: var(--font-mono);
  font-size: .88em;
}
.md-field .mdf-b, .md-field .mdf-h { font-weight: 650; }
.md-field .mdf-i { font-style: italic; }
.md-field .mdf-s { text-decoration: line-through; }
.md-field .mdf-link { color: var(--accent); }
.md-field .mdf-q { color: var(--ink-soft); }
/* A friend named in the words ("@Ana Reyes", shared/mentions.js): tinted
   as it is typed, a link to their nook once said, and the list to pick
   from under the caret (ui/MentionPicker.jsx). */
.md-field .mdf-mention, .md .md-mention { padding: 0 3px; border-radius: 4px; background: var(--accent-soft); color: var(--accent-strong); font: 400 .9em var(--font-ui); }
/* The tint is fitted to the name's capitals, top and foot, and padded
   alike on both sides, so the name sits in the middle of it and level with
   the words around it, whatever room the type keeps over and under its
   letters. The tint is then set by its middle on the middle of the small
   letters beside it, not stood on their line: a name is mostly capitals in
   a smaller type, and stood on the line its tint rides high over prose
   that is mostly small letters. Where a browser cannot fit a box so, the
   tint is the line's. */
@supports (text-box-trim: trim-both) {
  .md-field .mdf-mention, .md .md-mention { display: inline-block; max-width: 100%; padding: 4px 4px; vertical-align: middle; text-box-edge: cap alphabetic; text-box-trim: trim-both; }
}
/* A paper named the same way: its title, which is long where a name is
   short, so it is set in the line and breaks with it, tinted on each line
   it runs to. In the writing box the title stands for the whole of its
   link (mentions.js). */
.md-field .mdf-mention.is-paper, .md .md-mention.is-paper { display: inline; padding: 1px 3px; -webkit-box-decoration-break: clone; box-decoration-break: clone; text-box-trim: none; vertical-align: baseline; }
.md .md-mention { text-decoration: none; }
.md .md-mention:hover, .md .md-mention:focus-visible { color: var(--accent); text-decoration: underline; }
.mention-list { position: fixed; z-index: 400; box-sizing: border-box; max-height: 250px; margin: 0; padding: 4px; overflow-y: auto; overscroll-behavior: contain; border: 1px solid var(--line-strong); border-radius: var(--radius-lg, 10px); background: var(--card); box-shadow: var(--shadow-md); color: var(--ink); font: 400 var(--fs-sm)/1.3 var(--font-ui); list-style: none; }
.mention-list li { display: flex; align-items: center; gap: 8px; min-height: 40px; box-sizing: border-box; padding: 4px 8px; border-radius: var(--radius, 6px); cursor: pointer; }
.mention-list li.is-on { background: var(--accent-soft); color: var(--accent-strong); }
.mention-list .mini-avatar { flex: none; width: 24px; height: 24px; }
.mention-list-name { flex: none; max-width: 100%; overflow: hidden; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
/* A paper in the list: its title over who wrote it and when, under the
   people where there are both. */
.mention-list li.is-paper.is-first:not(:first-child) { margin-top: 3px; border-top: 1px solid var(--line); border-radius: 0 0 var(--radius, 6px) var(--radius, 6px); }
.mention-list-glyph { flex: none; width: 24px; height: 24px; fill: none; stroke: currentColor; stroke-width: 1.4; stroke-linecap: round; stroke-linejoin: round; color: var(--ink-faint); }
.mention-list li.is-on .mention-list-glyph { color: var(--accent); }
.mention-list-paper { display: flex; flex: 1 1 auto; flex-direction: column; min-width: 0; }
.mention-list-paper .mention-list-name { flex: none; }
.mention-list-from { min-width: 0; overflow: hidden; color: var(--ink-faint); font-size: var(--fs-xs); text-overflow: ellipsis; white-space: nowrap; }
/* A tag in a dig's own words, as its writer sees it: in the box while it
   is written, and in the words once read, where it leads to their digs
   that carry it. Whoever else reads the dig reads plain words. */
.md-field .mdf-tag, .md .md-tag { color: var(--accent); font: 400 .9em var(--font-ui); }
.md .md-tag { text-decoration: none; }
.md .md-tag:hover, .md .md-tag:focus-visible { color: var(--accent-strong); text-decoration: underline; }
/* The writer's tags, offered under the caret: a small list, a tag a line. */
.mention-list.is-tags { width: max-content; min-width: 96px; padding: 3px; border-radius: var(--radius, 6px); font-size: var(--fs-xs); }
/* Small letters sit high in their line, so the words are set a pixel down
   to stand in the middle of the row's tint. */
.mention-list.is-tags li { justify-content: space-between; gap: 12px; min-height: 24px; padding: 2px 7px 0; border-radius: 4px; }
@media (any-pointer: coarse) { .mention-list.is-tags li { min-height: 32px; } }
.mention-list.is-tags .mention-list-name { flex: 0 1 auto; min-width: 0; color: var(--accent); font-weight: 500; }
.mention-list.is-tags .mention-list-hash { margin-right: 5px; opacity: .7; }
.mention-list.is-tags li.is-on .mention-list-name { color: var(--accent-strong); }
.mention-list.is-tags .mention-list-from { flex: none; }
.mention-list.is-tags li.is-fresh:not(:first-child) { margin-top: 3px; border-top: 1px solid var(--line); border-radius: 0 0 var(--radius, 6px) var(--radius, 6px); }
`;
