// Papol macOS's styles (frontend/DESIGN.md, "Desktop shell"), appended to the
// shared application sheet. Rules scoped to [data-shell='desktop'] apply only
// in the desktop application shell.
export const desktopStyles = `

/* The window is the app: only the content pane scrolls, and the chrome
   never rubber-bands with it. */
[data-shell='desktop'] body {
  overflow: hidden;
  overscroll-behavior: none;
}

.desktop-app {
  display: grid;
  grid-template-columns: 220px minmax(0, 1fr);
  height: 100vh;
}

.desktop-sidebar,
.desktop-toolbar {
  font-family: var(--font-ui);
  line-height: 1.3;
  cursor: default;
  user-select: none;
  -webkit-user-select: none;
}

.desktop-sidebar {
  display: flex;
  flex-direction: column;
  min-height: 0;
  padding: 0 10px 10px;
  background: var(--chrome);
  border-right: 1px solid var(--line);
  font-size: var(--fs-sm);
}

.desktop-sidebar-drag {
  flex: none;
  height: 52px;
}

/* Only the list scrolls: nothing passes under the traffic lights, and the
   account stays at the window's foot. */
.desktop-sidebar-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: none;
  margin: 0 -10px;
  padding: 0 10px;
}

.desktop-sidebar-group {
  display: grid;
  gap: 1px;
}

.desktop-sidebar-group + .desktop-sidebar-group {
  margin-top: 18px;
}

.desktop-sidebar-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  min-height: 22px;
  padding: 0 4px 2px 8px;
  color: var(--ink-faint);
  font-size: var(--fs-xs);
  font-weight: 600;
}

.desktop-sidebar .desktop-sidebar-label-action {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border-radius: var(--chrome-radius);
  color: var(--ink-faint);
  cursor: default;
  transition: none;
}

.desktop-sidebar .desktop-sidebar-label-action:hover:not(:disabled) {
  background: var(--chrome-hover);
  color: var(--ink);
}

.desktop-sidebar-label-action svg {
  width: 15px;
  height: 15px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
}

/* Shelf identity, as on paper rows: a narrow vertical swatch. */
.desktop-sidebar-swatch {
  flex: none;
  width: 4px;
  height: 14px;
  margin: 0 6px;
  border-radius: 2px;
}

.desktop-sidebar-hash {
  flex: none;
  width: 16px;
  color: var(--accent);
  font-weight: 600;
  text-align: center;
}

.desktop-sidebar .desktop-sidebar-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 28px;
  padding: 4px 8px;
  border-radius: var(--chrome-radius);
  color: var(--ink);
  font: inherit;
  text-align: left;
  text-decoration: none;
  cursor: default;
  transition: none;
  -webkit-user-drag: none;
}

.desktop-sidebar .desktop-sidebar-item:hover {
  background: var(--chrome-hover);
  color: var(--ink);
}

.desktop-sidebar .desktop-sidebar-item.active {
  background: var(--chrome-selected);
}

/* A shelf with a paper dragged over it, lit in the accent the way a native
   sidebar lights a drop target. */
.desktop-sidebar .desktop-sidebar-item.drop-target {
  background: var(--accent);
  color: var(--ink-inverse);
}

.desktop-sidebar-item.drop-target .desktop-sidebar-count {
  color: inherit;
}

.desktop-sidebar-notice {
  margin: 12px 8px 0;
  color: var(--red);
  font-size: var(--fs-xs);
}

.desktop-sidebar .desktop-sidebar-item:focus-visible,
.desktop-toolbar .desktop-toolbar-button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.desktop-sidebar-item svg {
  flex: none;
  width: 16px;
  height: 16px;
  fill: none;
  stroke: var(--accent);
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
}

/* A face's initial is a letter, not a glyph: filled in its own white and
   as large as its disc, not outlined in the accent. */
.desktop-sidebar-item svg.avatar-letter {
  width: 100%;
  height: 100%;
  fill: currentColor;
  stroke: none;
}

.desktop-sidebar-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.desktop-sidebar-count {
  margin-left: auto;
  color: var(--ink-faint);
  font-size: var(--fs-xs);
  font-variant-numeric: tabular-nums;
}

.desktop-sidebar-item > .news-dot {
  margin: 0 4px 0 auto;
}

.desktop-sidebar-count.unread {
  color: var(--ink-soft);
  font-weight: 600;
}

.desktop-sidebar-footer {
  display: grid;
  gap: 1px;
  margin-top: auto;
  padding-top: 10px;
}

.desktop-sidebar-account {
  display: flex;
  align-items: center;
  min-width: 0;
}

.desktop-sidebar .desktop-sidebar-profile {
  flex: 1;
  min-width: 0;
}

.desktop-sync-control {
  flex: none;
}

.desktop-sidebar .desktop-sync-button {
  min-width: 0;
  height: 28px;
  border-radius: var(--chrome-radius);
  color: var(--ink-soft);
  font: inherit;
}

.desktop-sidebar .desktop-sync-button {
  display: grid;
  grid-template-columns: 16px auto;
  align-items: center;
  gap: 7px;
  width: auto;
  padding: 4px 8px;
  text-align: left;
}

.desktop-sidebar .desktop-sync-button:hover:not(:disabled) {
  background: var(--chrome-hover);
  color: var(--ink);
}

.desktop-sync-mark {
  display: inline-block;
  width: 16px;
  color: var(--accent);
  font-size: 18px;
  line-height: 1;
  text-align: center;
}

.desktop-sync-mark.spinning {
  animation: spin 1s linear infinite;
}

.desktop-sync-control.has-error .desktop-sync-mark {
  color: var(--red);
}

/* The window's two modes, My nook and Lounge, as a segmented control
   under the traffic lights: the chosen one is a raised white segment, as
   in a native toolbar. */
.desktop-mode {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 2px;
  flex: none;
  margin: 0 0 16px;
  padding: 2px;
  border-radius: calc(var(--chrome-radius) + 2px);
  background: var(--chrome-selected);
}

.desktop-sidebar .desktop-mode-item {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-width: 0;
  height: 26px;
  padding: 0 6px;
  border-radius: var(--chrome-radius);
  color: var(--ink-soft);
  font-weight: 500;
  text-decoration: none;
  cursor: default;
  -webkit-user-drag: none;
}

.desktop-sidebar .desktop-mode-item:hover {
  color: var(--ink);
}

.desktop-sidebar .desktop-mode-item.active {
  background: var(--card);
  box-shadow: 0 1px 2px rgba(var(--shade-rgb), 0.14);
  color: var(--ink);
}

.desktop-sidebar .desktop-mode-item:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}

.desktop-mode-item svg {
  flex: none;
  width: 15px;
  height: 15px;
  fill: none;
  stroke: var(--accent);
  stroke-width: 1.7;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.desktop-mode-item > .news-dot {
  margin-left: -2px;
}

/* The card saying what the Lounge holds, under the switch and as wide as
   it, its point under the Lounge's segment. */
.desktop-mode { position: relative; }
.desktop-mode > .learn-papol.lounge-tip { top: calc(100% + 10px); left: 0; right: 0; width: auto; max-width: none; }
.desktop-mode > .learn-papol.lounge-tip::before { left: calc(75% - 6px); right: auto; }

/* A friend's row carries their face where other rows carry a glyph. */
.desktop-sidebar-face {
  flex: none;
  width: 18px;
  height: 18px;
  margin-inline: -1px;
  font-size: var(--fs-2xs);
  object-fit: cover;
}

.desktop-sidebar .desktop-sidebar-label-action.active {
  background: var(--chrome-selected);
  color: var(--ink);
}

/* In Lounge mode the sidebar takes the Lounge's tint, so the whole window
   says which mode it is in. */
.desktop-app.is-lounge .desktop-sidebar {
  background: var(--chrome-lounge);
}

/* A row's words are centred by their capitals, not by the font's line
   box, which sits them high or low with the font: trimmed to cap height
   and baseline, the label, the count and the switch's words line up on
   the glyph, face and dot beside them, which are centred in the row. */
.desktop-sidebar-text,
.desktop-sidebar-count,
.desktop-sidebar-hash,
.desktop-sidebar-label > span,
.desktop-mode-word,
.desktop-sync-button > span:not(.desktop-sync-mark) {
  text-box: trim-both cap alphabetic;
}

/* The label cuts off a long name, so it keeps its line's height, the same
   above and below the trimmed words, for accents and descenders. */
.desktop-sidebar-text {
  padding-block: calc((1lh - 1cap) / 2);
}

.desktop-sidebar-avatar {
  width: 20px;
  height: 20px;
  margin-inline: -2px;
  font-size: var(--fs-xs);
  object-fit: cover;
}

.desktop-pane {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.desktop-toolbar {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  height: 52px;
  padding: 0 20px;
  border-bottom: 1px solid var(--line);
  background: var(--paper);
}

.desktop-toolbar .desktop-toolbar-button {
  display: grid;
  place-items: center;
  width: 30px;
  height: 28px;
  padding: 0;
  border-radius: var(--chrome-radius);
  color: var(--ink-soft);
  cursor: default;
  transition: none;
}

.desktop-toolbar .desktop-toolbar-button:hover:not(:disabled) {
  background: var(--chrome-hover);
  color: var(--ink);
}

.desktop-toolbar .desktop-toolbar-button:disabled {
  opacity: 0.35;
  cursor: default;
}

.desktop-toolbar-button svg {
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.desktop-toolbar-slot {
  display: flex;
  flex: 1;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
}

.desktop-toolbar:has(.desktop-toolbar-slot [data-toolbar-title]) > .desktop-toolbar-title {
  display: none;
}

/* The way back from a page opened on its own (a paper opened in Lounge
   mode) to where it was opened from, ahead of the page's title. */
.desktop-toolbar .desktop-toolbar-back {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 4px;
  height: 28px;
  margin-left: -8px;
  padding: 0 10px 0 6px;
  border: 0;
  border-radius: var(--chrome-radius);
  background: none;
  box-shadow: none;
  color: var(--ink-soft);
  font: 500 var(--fs-sm) var(--font-ui);
  cursor: default;
  transition: none;
}
.desktop-toolbar-back > span { font-size: 1.35em; line-height: 1; margin-top: -2px; }
.desktop-toolbar .desktop-toolbar-back:hover { background: var(--chrome-hover); color: var(--ink); }
.desktop-toolbar-back + .desktop-toolbar-title { padding-left: 10px; border-left: 1px solid var(--line); }

.desktop-toolbar-title {
  min-width: 0;
  overflow: hidden;
  color: var(--ink);
  font-size: var(--fs-base);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.desktop-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

.desktop-content {
  max-width: 820px;
  margin: 0 auto;
  padding: 28px 32px 48px;
}

/* The Lounge carries its own rail, so it is given the room for it. */
.desktop-content:has(.room) { max-width: 1080px; }

/* Three-pane browser: the list pane beside the paper. The list header is a
   toolbar too, so these follow the toolbar rules they override. */
.desktop-browser {
  display: grid;
  grid-template-columns: 320px minmax(0, 1fr);
  min-width: 0;
  min-height: 0;
}

.desktop-list-pane {
  display: flex;
  flex-direction: column;
  min-height: 0;
  border-right: 1px solid var(--line);
  background: var(--card);
  font-family: var(--font-ui);
}

.desktop-list-header {
  gap: 4px;
  padding: 0 10px;
  background: var(--card);
}

/* The search field leads the list pane, inside its toolbar band. */
.desktop-search {
  flex: 1;
  position: relative;
  display: block;
  min-width: 0;
}

.desktop-search svg {
  position: absolute;
  top: 50%;
  left: 8px;
  width: 15px;
  height: 15px;
  transform: translateY(-50%);
  fill: none;
  stroke: var(--ink-faint);
  stroke-width: 2;
  stroke-linecap: round;
  pointer-events: none;
}

.desktop-search input {
  width: 100%;
  height: 28px;
  padding: 0 8px 0 29px;
  border: 1px solid transparent;
  border-radius: var(--chrome-radius);
  background: var(--chrome);
  color: var(--ink);
  font-family: var(--font-ui);
  font-size: var(--fs-sm);
}

.desktop-search input:focus {
  outline: none;
  border-color: var(--accent-line);
  background: var(--card);
}

.desktop-list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 6px;
}

.desktop-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 9px 10px;
  border-radius: var(--chrome-radius);
  color: var(--ink);
  text-decoration: none;
  cursor: default;
  user-select: none;
  -webkit-user-select: none;
  -webkit-user-drag: none;
}

.desktop-row:hover {
  background: var(--chrome-hover);
}

.desktop-row:focus-visible {
  outline: none;
}

.desktop-row.selected {
  background: var(--chrome-selected);
}

/* A list with focus selects in the accent, as native lists do; once focus
   moves to the paper, the selection stays but turns quiet. */
.desktop-list:focus-within .desktop-row.selected {
  background: var(--accent);
  color: var(--ink-inverse);
}

/* The shelf's colour hugs the row's leading edge and its text: closer than
   the row's own padding and gap, so the bar reads as part of the row. */
.desktop-row-swatch {
  flex: none;
  align-self: stretch;
  width: 3px;
  margin: 0 -4px 0 -6px;
  border-radius: 2px;
}

.desktop-row-body {
  flex: 1;
  min-width: 0;
  display: grid;
  gap: 2px;
}

.desktop-row-title {
  display: -webkit-box;
  overflow: hidden;
  font-family: var(--font-serif);
  font-size: var(--fs-md);
  font-weight: 600;
  line-height: 1.3;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.desktop-row-meta,
.desktop-row-sub {
  overflow: hidden;
  font-size: var(--fs-xs);
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.desktop-row-meta {
  color: var(--ink-soft);
}

.desktop-row-sub {
  color: var(--ink-faint);
}

/* A pinned paper's mark, at the row's trailing edge beside its title. */
.desktop-row-pin {
  flex: none;
  margin-top: 2px;
  color: var(--accent);
  line-height: 0;
}

.desktop-row-pin svg {
  width: 14px;
  height: 14px;
}

.desktop-list:focus-within .desktop-row.selected .desktop-row-pin {
  color: inherit;
}

/* Digs: the tags in the member's digs in one line over the list, and a
   row per dig: its words, the tags in them tinted, then where it lives. */
.desktop-dig-tags {
  display: flex;
  flex: none;
  gap: 2px;
  overflow-x: auto;
  padding: 6px 8px;
  border-bottom: 1px solid var(--line);
  scrollbar-width: none;
}

.desktop-dig-tags::-webkit-scrollbar {
  display: none;
}

.desktop-dig-tags .desk-tag {
  flex: none;
  white-space: nowrap;
}

.desktop-row-title.desktop-dig-words {
  font-weight: 400;
  line-height: 1.4;
  -webkit-line-clamp: 3;
}

.desktop-list:focus-within .desktop-row.selected .dig-row-tag {
  color: inherit;
}

.desktop-row-tags > span + span {
  margin-left: var(--space-2);
}

.desktop-row-sub:empty {
  display: none;
}

.desktop-list:focus-within .desktop-row.selected .desktop-row-meta,
.desktop-list:focus-within .desktop-row.selected .desktop-row-sub {
  color: inherit;
  opacity: 0.8;
}

.desktop-row[draggable='true'] {
  -webkit-user-drag: element;
}

.desktop-row.dragging {
  opacity: 0.5;
}

.desktop-list-empty {
  padding: 32px 16px;
  color: var(--ink-faint);
  font-size: var(--fs-sm);
  text-align: center;
}

.desktop-detail-pane {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}

.desktop-empty {
  flex: 1;
  display: grid;
  justify-items: center;
  align-content: center;
  gap: 4px;
  padding: 32px;
  color: var(--ink-faint);
  font-family: var(--font-ui);
  font-size: var(--fs-sm);
  text-align: center;
  cursor: default;
  user-select: none;
  -webkit-user-select: none;
}

.desktop-empty svg {
  width: 48px;
  height: 48px;
  margin-bottom: 8px;
  fill: none;
  stroke: var(--line-strong);
  stroke-width: 1.2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.desktop-empty strong {
  color: var(--ink-soft);
  font-size: var(--fs-base);
  font-weight: 600;
}

.desktop-composer-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
}

.desktop-composer-head h2 {
  font-size: var(--fs-xl);
}

/* The paper or board beside the list is the window's own content, not a
   card on a card: the pane is white and the jacket sits flush in it. The
   board's canvas stays a document window of its own; its jacket here is
   for recognising it, placing what waits for it, and opening it. */
.desktop-detail-pane,
.desktop-detail-pane .desktop-toolbar {
  background: var(--card);
}

.desktop-detail-pane .paper-jacket > .panel,
.desktop-detail-pane .board-jacket > .panel {
  padding: 0;
  border: 0;
  background: transparent;
}

/* The Mac inbox sits in the window's own ground, its rows the sidebar's
   hover. */
[data-shell='desktop'] .inbox { margin: 0 auto; }
[data-shell='desktop'] .notification-item { border-radius: var(--chrome-radius); }
[data-shell='desktop'] .notification-item:hover { background: var(--chrome-hover); }

/* Signing in is the whole window's business: the form sits in its middle,
   lifted off the ground by a shadow rather than boxed by a rule. */
[data-shell='desktop'] .auth-page {
  min-height: calc(100vh - 140px);
  align-items: center;
  padding-top: 0;
}

[data-shell='desktop'] .auth-card {
  border: 0;
  border-radius: var(--radius-lg);
  box-shadow: 0 1px 3px rgba(var(--shade-rgb), 0.08), 0 10px 30px rgba(var(--shade-rgb), 0.08);
}

/* Beside a list pane a notice has less room than a website header:
   it keeps to one line and lets its sentence give way to its actions. */
[data-shell='desktop'] .notice-banner {
  flex: none;
  flex-wrap: nowrap;
  justify-content: flex-start;
  padding: 6px 16px;
  font-size: var(--fs-xs);
}

[data-shell='desktop'] .notice-banner > span:first-child {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

[data-shell='desktop'] .notice-banner-button {
  flex: none;
  padding: 1px 10px;
  font-size: var(--fs-xs);
}

/* The toolbar's Back and the sidebar's feedback item replace these. The
   upload review keeps its own back link: it is that form's Cancel. */
[data-shell='desktop'] .main-content {
  padding-bottom: 0;
}

/* A profile is structured configuration, so its account editor uses the
   compact two-column rhythm of a native preference pane. The same component
   remains stacked on the website and in narrow desktop windows. */
[data-shell='desktop'] .profile-editor {
  display: grid;
  grid-template-columns: 160px minmax(0, 1fr);
  gap: 24px;
  align-items: start;
  margin-top: 22px;
}

[data-shell='desktop'] .profile-editor .avatar-row {
  flex-direction: column;
  align-items: center;
  gap: 10px;
  margin: 0;
  text-align: center;
}

[data-shell='desktop'] .profile-editor .avatar-buttons {
  justify-content: center;
}

[data-shell='desktop'] .profile-form .form-group:last-of-type {
  margin-bottom: 0;
}

@media (max-width: 760px) {
  [data-shell='desktop'] .profile-editor {
    grid-template-columns: 1fr;
  }

  [data-shell='desktop'] .profile-editor .avatar-row {
    flex-direction: row;
    justify-content: flex-start;
    text-align: left;
  }

  [data-shell='desktop'] .profile-editor .avatar-buttons {
    justify-content: flex-start;
  }

}

[data-shell='desktop'] .back-button {
  display: none;
}

/* A board's toolbar is the window's title bar too. */
`;
