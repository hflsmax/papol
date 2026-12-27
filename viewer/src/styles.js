import { commonStyles } from '../../shared/commonStyles.js';
import { themedTokens } from '../../shared/designTokens.js';
import { itemActionsStyles } from '../../shared/itemActionsStyles.js';
import { compatibilityStyles } from '../../shared/compatibilityStyles.js';
import { macHandoffStyles } from '../../shared/macHandoffStyles.js';
import { talkStyles } from '../../shared/talkStyles.js';
import { fileDropStyles } from '../../shared/fileDropStyles.js';

// Where a window stops being a desktop's and becomes a phone's. One
// measure, used by the styles below and by the Navigator, which draws the
// paper differently on either side of it.
export const PHONE = '(max-width: 560px)';

export const styles = `
${themedTokens(`
  /* Viewer-only annotation colors. These identify tools and annotations rather
     than product state, so they intentionally stay outside the core set. */
  --orange: #d2691e;
  --orange-soft: #fbeee2;
  --orange-line: #efd2b6;
`, `
  --orange: #e8894a;
  --orange-soft: #2e2118;
  --orange-line: #5a3b24;
`)}

${itemActionsStyles}

${commonStyles}

* { box-sizing: border-box; }

/* The viewer is one screenful: the bar on top, the pages filling the rest
   and scrolling inside themselves. dvh rather than vh so
   a phone's retracting address bar does not leave a strip of nothing at
   the bottom. */
#root {
  display: flex;
  flex-direction: column;
  /* height, not min-height, and the difference is not cosmetic. The pages
     below need a definite height to scroll inside. Given only a minimum,
     the flex item under it has no free space to divide, so it grows to the
     length of the whole document, .pages stops being a scroller, and
     nothing in the viewer scrolls at all. */
  height: 100vh;
  height: 100dvh;
}

/* The viewer's density: the shared button, one step smaller. */
button {
  font-size: var(--fs-xs);
  padding: calc(6px + var(--cap-room, 0px)) 12px;
}

${macHandoffStyles}

${compatibilityStyles}

${talkStyles}

${fileDropStyles}

/* ---------- A project on ----------

   The pages carry every member's annotations, each in its author's colour
   (project.js), and the bar says which project is on. The switch sits with
   the paper's own controls, since whose marks are shown is a fact about
   this paper; with a project on, the whole bar takes the project's wash so
   the state is read before any one control is. */
.viewer-bar.in-project {
  background: var(--accent-soft);
  border-bottom-color: var(--accent-line);
}
.project-switch { position: relative; display: flex; align-items: center; flex: none; }
/* The same 32px height and corner as the square buttons beside it; alone
   it is one such square, and with the project on it grows only by the
   faces it carries. */
.viewer-bar .bar-link.project-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  min-width: 32px;
  padding: 0 6px;
  background: var(--card);
  cursor: pointer;
}
.viewer-bar .bar-link.project-pill.on {
  padding-right: 7px;
  border-color: var(--accent);
  background: var(--accent);
  color: var(--ink-inverse);
}
.viewer-bar .bar-link.project-pill.on:hover { color: var(--ink-inverse); background: var(--accent-strong); }
.project-glyph { flex: none; width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; }
/* Who has marked the paper, each ringed in the colour their ink is drawn
   in, so the ring on the page and the face in the bar say the same name. */
.project-faces { display: inline-flex; align-items: center; gap: 5px; }
.project-faces .who { display: inline-flex; border-radius: 50%; box-shadow: 0 0 0 2px var(--who); }
.project-faces .mini-avatar { width: 18px; height: 18px; font-size: 10px; }
.viewer-bar .paper-info-pop.project-menu { right: 0; left: auto; width: max-content; min-width: 160px; max-width: min(320px, calc(100vw - 24px)); padding: 6px 6px 6px 6px; display: flex; flex-direction: column; }
.project-menu a { display: flex; align-items: center; gap: 8px; padding: 6px 10px 6px 26px; border-radius: 6px; color: var(--ink); font-size: var(--fs-sm); text-decoration: none; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; position: relative; }
.project-menu a:hover { background: var(--accent-soft); }
.project-menu a[aria-checked='true'] { font-weight: 600; }
.project-menu a[aria-checked='true']::before { content: ''; position: absolute; left: 10px; top: 50%; width: 7px; height: 7px; margin-top: -3.5px; border-radius: 50%; background: var(--accent); }

/* With a project on, each pin wears its member's colour, as their ink does. */
.pin.worn { color: var(--who); }
.pin.theirs { cursor: pointer; }
/* Stood for a visit to a friend's dig: looked at, and nothing to press. */
.pin.visiting { pointer-events: none; }
/* Where a friend's dig stands open for the visit: a place, with nothing drawn. */
.visiting-dig-at { position: absolute; width: 0; height: 0; pointer-events: none; }
/* The bar every picked thing wears — an anchor, ink, a clip: whose it is
   (another member's, with a project on), its dig as the spade, then the
   rest of what can be done to it, all in one pill. The actions come from
   ItemActions, laid into the bar rather than floating off it. */
.thing-bar { display: inline-flex; align-items: center; gap: 2px; padding: 3px; border: 1px solid var(--line); border-radius: 999px; background: var(--card); box-shadow: var(--shadow-md); color: var(--ink); font-family: var(--font-ui); white-space: nowrap; pointer-events: auto; cursor: default; }
.thing-bar .item-actions { position: static; width: auto; height: auto; }
.thing-bar .item-actions-surface { position: static; padding: 0; border: 0; border-radius: 0; background: none; box-shadow: none; -webkit-backdrop-filter: none; backdrop-filter: none; }
.thing-bar.is-theirs { padding: 2px; }
.thing-face { position: relative; display: inline-flex; align-items: center; gap: 4px; height: 32px; min-width: 32px; padding: 0 4px; border: 0; border-radius: 999px; background: none; box-shadow: none; color: var(--ink-soft); font: 600 var(--fs-2xs) var(--font-ui); cursor: pointer; }
.thing-face .mini-avatar { width: 24px; height: 24px; font-size: 11px; box-shadow: 0 0 0 2px var(--who); }
.thing-face:hover:not(:disabled), .thing-face:focus-visible, .thing-face.is-open { background: var(--accent-soft); outline: none; }
.thing-dig { display: inline-grid; min-width: 32px; height: 32px; padding: 0 2px; place-items: center; box-sizing: border-box; }
.thing-dig .talk-pin { padding: 0 4px; }
.thing-dig .talk-pin.is-empty { opacity: 1; }
/* Paint that has been dug opens its dig when picked, so its bar leaves the
   spade out: kept, unseen, at the bar's foot for the card to stand by. */
.thing-dig.is-unseen { position: absolute; left: 50%; bottom: 0; width: 0; min-width: 0; height: 0; padding: 0; overflow: hidden; visibility: hidden; pointer-events: none; }
/* The bar is for acting on the thing, not counting what is written on it. */
.thing-dig .talk-count { display: none; }
/* Over a clip, above its top edge at its right. */
.paper-clip.theirs { cursor: default; }
.clip-bar { position: absolute; z-index: 2; right: -1px; bottom: calc(100% + 6px); }
/* The gap between a clip and its bar counts as the bar, so a pointer
   resting on the clip can cross to the bar it brought. */
.clip-bar::after { content: ''; position: absolute; left: 0; right: 0; top: 100%; height: 8px; }
/* The bar's place while the bar is away, down to the clip's edge: resting
   there brings the bar as resting on the clip does. As wide and as high as
   the bar of the reader's own clip, or as the face on another member's.
   Only for a pointer that can rest: a finger picks the clip for its bar. */
.clip-reach { display: none; position: absolute; z-index: 2; right: -1px; bottom: 100%; width: 144px; height: 46px; cursor: default; }
.clip-reach.is-theirs { width: 38px; height: 44px; }
@media (hover: hover) { .clip-reach { display: block; } }
/* Over an anchor: centred above its pin. */
/* Scaled back while a zoom stretches the page, so it keeps its size (--unzoom, set with the stretch). */
.anchor-bar { position: absolute; transform: translate(-50%, calc(-100% - 20px)) scale(var(--unzoom, 1)); transform-origin: 50% 100%; z-index: 4; }

.shell { max-width: 480px; margin: 18vh auto 80px; padding: 0 16px; }
/* Why there is nothing to read. The title is the reason itself. */
.viewer-notice { padding: 28px 28px 24px; }
.viewer-notice h1 { margin: 0; font-size: var(--fs-xl); line-height: 1.3; }
.viewer-notice p { margin: var(--space-2) 0 0; color: var(--ink-soft); }
.viewer-notice .error-actions { margin-top: var(--space-4); }
/* Something failed while reading: said plainly, without taking the page
   away. */
.error-bar {
  position: fixed;
  z-index: 40;
  left: 50%;
  bottom: 18px;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 12px;
  max-width: 90vw;
  padding: 8px 14px;
  border: 1px solid var(--red-line);
  border-radius: var(--radius);
  background: var(--red-soft);
  color: var(--red);
  font-size: var(--fs-sm);
  box-shadow: 0 4px 16px rgba(var(--shade-rgb), 0.25);
}

.error-bar .link-button { color: var(--red); }

.error-actions {
  display: flex;
  gap: var(--space-2);
  margin-top: var(--space-3);
}

.error-actions button {
  min-height: 40px;
}

/* ---------- Bar ---------- */

/* The dress and the stacking number are .app-bar's; here only how the bar
   rides the page. Its 38 sits above everything that lies over the pages
   (the return pill, 36) and still under the error bar and the sheets,
   which are the things that should cover it. */
.viewer-bar {
  position: sticky;
  top: 0;
  flex: none;
  /* Half the shared bar's 10px above and below: the navigator is already
     the bar's tallest control and leaves its own room over the strip. Papol
     macOS keeps its own title-bar padding. */
  padding-block: 5px;
}

/* ---------- The bar put away ----------

   The bar's place in the window. It is nothing of its own while the bar is
   shown: the bar is laid out as #root's own child. With the bar put away
   under its gear (barHidden.js) the dock keeps the bar's place and none of
   its height, so the pages have the whole window, and the bar hangs from it
   over them, drawn up out of sight. A notch is left at the top centre. The
   bar comes back down while a mouse is near the window's top edge, anywhere
   along it (.peek, App.jsx), and then on the bar or on anything hanging
   from it; while a tool's sheet, a menu or the search box is open; while
   the keyboard is in it; and after a press on the notch, which is how a
   finger asks (.peek again). It leaves as soon as the pointer does.
   A phone's bar has no gear to bring it back with, so there it stays. */
.bar-dock { display: contents; }
.bar-notch { display: none; }

@media not all and ${PHONE} {
  .bar-dock.away {
    display: block;
    position: relative;
    z-index: 38;
    flex: none;
    height: 0;
  }
  .bar-dock.away .viewer-bar {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    visibility: hidden;
    transform: translateY(-100%);
    box-shadow: var(--shadow-md);
    transition: transform 0.18s ease, visibility 0s linear 0.18s;
  }
  .bar-dock.away.peek .viewer-bar,
  .bar-dock.away .bar-notch:hover ~ .viewer-bar,
  .bar-dock.away .viewer-bar:hover,
  .bar-dock.away .viewer-bar:focus-within,
  .bar-dock.away .viewer-bar:has([aria-expanded='true'], .pdf-search.open, .tools.open) {
    visibility: visible;
    transform: none;
    transition: transform 0.18s ease, visibility 0s;
  }
  .bar-dock.away .bar-notch,
  .bar-dock.away .bar-notch:hover:not(:disabled) {
    position: absolute;
    top: 0;
    left: 50%;
    display: grid;
    place-items: center;
    width: 64px;
    height: 14px;
    min-height: 0;
    margin-left: -32px;
    padding: 0;
    border: 1px solid var(--line-strong);
    border-top: 0;
    border-radius: 0 0 9px 9px;
    background: var(--card);
    color: var(--ink-faint);
    box-shadow: var(--shadow-sm);
    cursor: pointer;
  }
  .bar-notch svg {
    width: 16px;
    height: 6px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .bar-notch:focus-visible { outline: 2px solid var(--focus); outline-offset: 0; }
}

@media (prefers-reduced-motion: reduce) {
  .bar-dock.away .viewer-bar { transition-duration: 0s, 0s; }
}

/* In Papol macOS the bar is the window's title bar: the same height as
   the app's toolbar, draggable, and clear of the macOS traffic lights. */
/* Every control in the bar keeps its size; only the spacer gives way. */
[data-shell='desktop'] .viewer-bar > :not(.spacer) {
  flex-shrink: 0;
}

/* Only the bar's own controls keep to one line. Its wrappers also hold
   pop-ups (the paper's info, search, the brush), whose text must wrap. */
[data-shell='desktop'] .viewer-bar > :is(button, a),
[data-shell='desktop'] .viewer-bar > * > :is(button, a) {
  white-space: nowrap;
}

/* Feedback lives in the app's sidebar. */
[data-shell='desktop'] .feedback-button {
  display: none;
}

/* ---------- Navigator ---------- */

/* The paper drawn to length across the bar, in the room the spacer used to
   hold, as tall as the bar's other controls and centred among them. Two
   lanes at one scale: the strip of sections takes eight parts of the height
   to the lane's five, and the anchors stand in the lane, under
   it, each pointing up at its place — so a triangle under the middle of
   Results is in Results and nothing has to say so. Flat by construction — there is
   nothing to open. It is pressed and drawn along like a scrubber, so the
   browser's own gestures are kept off it. */
.navigator-frame {
  display: flex;
  align-items: center;
  flex: 1;
  align-self: center;
  min-width: 72px;
  /* Three lanes at one scale, inside the room the desktop title bar has
     to give (40px): the subsections' ticks over the strip, the strip, and
     the anchors under it. Strip to lower lane is eight parts to
     five. The frame is always as tall as all three (--nav-full), so the
     bar keeps one height whether or not there is anything to mark: a
     reader's first anchor lands in room that was already there, and the
     page under the bar does not move. The upper lane is kept even when
     it is empty, because it is also what sets the strip a little below
     centre: the strip is a solid band and the marks under it are specks on
     the bar's white, so a pair centred by the ruler reads as sitting
     high. */
  --nav-top: 10px;
  --nav-strip: 16px;
  --nav-lane: 10px;
  --nav-full: 36px;
  min-height: var(--nav-full);
  font-family: var(--font-ui);
}

.navigator {
  position: relative;
  flex: 1;
  min-width: 0;
  height: calc(var(--nav-top) + var(--nav-strip) + var(--nav-lane));
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
}

/* What is centred in the bar is what can be seen. A lane with nothing in it
   is not seen, so it takes no room in the map: no marks, no lower lane; and
   with neither marks nor ticks the box is only the strip, centred exactly.
   The frame around it keeps its full height all the same. */
.navigator-frame.unmarked { --nav-lane: 0px; }
.navigator-frame.unmarked.unticked { --nav-top: 0px; }
.navigator-frame.unmarked .navigator-lane { display: none; }

/* A groove, so the strip reads as one object on the bar's white ground and
   a section that is only a few pixels wide is still visibly a section. */
.navigator-track {
  position: absolute;
  inset: var(--nav-top) 0 auto;
  /* A stacking context of its own: the segments inside are ordered among
     themselves, and none of that should reach the marker laid over them. */
  z-index: 0;
  height: var(--nav-strip);
  border-radius: var(--radius);
  background: var(--paper-sunken);
  overflow: hidden;
}

.viewer-bar .navigator-seg,
.viewer-bar .navigator-seg:hover:not(:disabled) {
  /* Each at its own place on the scale, to the pixel: the left edge of a
     segment is where its section begins, and its rule is drawn inside the
     box so the edge and the rule are the same line. How wide it is comes
     from the Navigator's scale, which gives a short section a minimum and
     takes the room from the long ones. */
  position: absolute;
  top: 0;
  bottom: 0;
  box-sizing: border-box;
  min-width: 0;
  /* So its name can ask how much room there is (see .navigator-name). */
  container-type: inline-size;
  display: flex;
  align-items: center;
  /* Tight, because every section is named and the short ones have no room
     to spend on air. */
  padding: 0 0 0 4px;
  border: 0;
  border-left: 1px solid var(--card);
  border-radius: 0;
  background: var(--paper);
  box-shadow: none;
  color: var(--ink-faint);
  font-size: var(--fs-xs);
  line-height: 1;
  overflow: hidden;
  transition: background-color var(--motion-fast) var(--ease-out),
    color var(--motion-fast) var(--ease-out);
}

.navigator-seg:first-child { border-left: 0; }

/* The front of the paper — title, authors, abstract. The one stretch of a
   paper with no heading of its own, so it is set back from the sections
   rather than counted as one. */
.navigator-seg.front { background: var(--paper-sunken); }

/* Back matter. The appendix is a part of the document, not a state of it,
   so it takes a ground rather than a colour. */
.navigator-seg.back { background: var(--accent-soft); }

/* Every other section is a shade darker, so where one ends and the next
   begins is read off the grounds themselves and not off a hairline between
   them — which is all that separated two short sections side by side. The
   two grounds of the body and the two of the appendix keep to their own
   families, so the alternation never hides where the back matter starts.
   A name on the darker ground is set a step darker to stay legible. */
.viewer-bar .navigator-seg.alt { background: var(--line); color: var(--ink-soft); }
.viewer-bar .navigator-seg.alt.back { background: var(--accent-line); }

/* The end of the paper — the notices it closes on — is set back as the
   front is, whichever ground its turn in the alternation would give it. */
.viewer-bar .navigator-seg.end { background: var(--paper-sunken); color: var(--ink-faint); }

/* Hover names the section under the pointer. Nothing marks the section
   being read: the marker already says where the reader is, to the line,
   and a lit segment said the same thing again more loudly and less
   exactly. */
.viewer-bar .navigator-seg:hover:not(:disabled) {
  /* Darker than any ground a segment can have, the alternate ones
     included, so hover shows on all of them. */
  background: var(--line-strong);
  color: var(--ink);
}

.navigator-seg:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }

/* While the paper is read (see Navigator): the strip fills in grey from
   the left as the pages are read, with or without sections on it. The
   fill is a tint laid over the strip, so the sections' own grounds and
   names show through it a shade darker, and it is seen on every one of
   them. A paper with no outline has no sections yet, and the empty strip
   names what the fill is doing; the name gives way to the sections the
   moment they are found. */
.navigator-reading {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  padding-left: 6px;
  color: var(--ink-faint);
  font-size: var(--fs-xs);
  line-height: 1;
}
.navigator-loading {
  position: absolute;
  inset: 0 auto 0 0;
  z-index: 1;
  background: color-mix(in srgb, var(--ink) 22%, transparent);
  pointer-events: none;
  transition: width var(--motion-fast) var(--ease-out);
}

/* The subsections, in a lane over the strip: a small caret pointing down at
   the top edge of its section, at its place. Sections are the grounds and the
   names; this is the level below, kept to a mark so the two can never be
   taken for each other — drawn as segments of their own, subsections made
   a barcode of the strip and passed for chapters. The ticks stand above
   and the anchors hang below, so what the paper says about itself and what
   the reader has put on it are on opposite sides of it; and a tick is the
   smaller of the two, because it is the paper's detail and the marks are
   the reader's own. */
.navigator-subs {
  position: absolute;
  inset: 0 0 auto;
  height: var(--nav-top);
}

.viewer-bar .navigator-subs .navigator-sub,
.viewer-bar .navigator-subs .navigator-sub:hover:not(:disabled) {
  position: absolute;
  top: 0;
  /* Reaching a little into the strip, and wider than the caret it holds:
     the mark and the thing you press are not the same size. */
  height: calc(var(--nav-top) + 4px);
  width: 13px;
  margin-left: -6.5px;
  padding: 0;
  border-radius: 0;
  cursor: pointer;
}

/* Every kind's glyph is drawn in the same nine points (see Navigator's
   GLYPHS), standing on the strip's top edge. */
.navigator-sub svg {
  position: absolute;
  left: 2px;
  top: calc(var(--nav-top) - 9px);
  width: 9px;
  height: 9px;
  color: var(--ink-faint);
  transition: color var(--motion-fast) var(--ease-out);
}

.viewer-bar .navigator-sub:hover:not(:disabled) svg,
.navigator-sub:focus-visible svg { color: var(--ink); }

.navigator-sub:focus-visible { outline: 2px solid var(--focus); outline-offset: 0; }

.navigator-name {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

/* Safari, and so the Mac app, hangs a system tooltip with the whole text
   on anything cut short with an ellipsis: a third label under a strip that
   already says the name. It asks the block the pointer's text sits in, so
   an empty block after the text puts the text a block further down, where
   it does not look. Nothing is drawn by it. */
.navigator-name::after {
  content: '';
  display: block;
}

/* Every section is named, down to the width where what is left of the name
   is not a letter but the edge of one — a stray stroke in a sliver, which
   reads as a fault in the strip rather than as a word cut short. */
@container (max-width: 20px) {
  .navigator-name { display: none; }
}

/* The anchors, under the strip and at its scale. The lane is
   part of the scrubber like the strip above it: a press between two marks
   goes to that place, and only a mark itself keeps its own click. */
.navigator-lane {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: var(--nav-lane);
}

.viewer-bar .navigator-lane .navigator-anchor,
.viewer-bar .navigator-lane .navigator-anchor:hover:not(:disabled) {
  position: absolute;
  top: 0;
  bottom: 0;
  /* A little wider than the mark: the mark and the thing you press are
     not the same size. */
  width: 20px;
  margin-left: -10px;
  padding: 0;
  display: grid;
  /* Hard against the strip, so the point of each mark touches the place it
     is pointing at. */
  place-items: start center;
  border-radius: 0;
  /* The colour the pins wear on the page. */
  color: var(--accent);
  cursor: pointer;
  transition: color var(--motion-fast) var(--ease-out);
}

.navigator-anchor svg {
  display: block;
  width: 10px;
  height: 10px;
}

.viewer-bar .navigator-lane .navigator-anchor:hover:not(:disabled),
.viewer-bar .navigator-lane .navigator-anchor:focus-visible { color: var(--ink); }
/* With a project on, a mark wears its member's colour, as their pin does. */
.viewer-bar .navigator-lane .navigator-anchor.worn { color: var(--who); }
.viewer-bar .navigator-lane .navigator-anchor.worn:hover:not(:disabled),
.viewer-bar .navigator-lane .navigator-anchor.worn:focus-visible { color: color-mix(in srgb, var(--who) 70%, black); }

.navigator-anchor:focus-visible { outline: 2px solid var(--focus); outline-offset: 1px; }

/* The exact place: the middle of the window, on the strip's scale. It is
   moved by the scroll itself, a frame at a time, so it has no transition
   to lag behind the paper with. It crosses the strip and stops short of
   the lane, where the marks are doing their own pointing. The halo keeps
   it legible on the appendix's ground. */
.navigator-here {
  display: none;
  position: absolute;
  top: calc(var(--nav-top) - 2px);
  height: calc(var(--nav-strip) + 4px);
  left: var(--here, 0%);
  width: 2px;
  margin-left: -1px;
  border-radius: 1px;
  background: var(--ink);
  box-shadow: 0 0 0 1px var(--card);
  pointer-events: none;
}

.navigator[data-located] .navigator-here { display: block; }

/* The name of what is under the pointer, shown the moment it is there and
   moved with it (see Navigator's tell). It hangs under the bar, over the
   top of the page, where it covers nothing the pointer is choosing among. */
.navigator-tip {
  position: absolute;
  z-index: 2000;
  top: calc(100% + 8px);
  transform: translateX(-50%);
  width: max-content;
  max-width: min(420px, 100%);
  padding: 4px 8px;
  border-radius: 5px;
  background: var(--ink);
  color: var(--ink-inverse);
  font-size: var(--fs-xs);
  line-height: 1.35;
  /* A figure's caption can run past one line: the name wraps rather than
     losing its page at the end. */
  overflow-wrap: break-word;
  box-shadow: var(--shadow-md);
  pointer-events: none;
}

.navigator-tip[hidden] { display: none; }

/* In Papol macOS the bar is the title bar, and the map is the one control
   in it that should give way — it has a whole document to show and will
   use whatever it is given. */
[data-shell='desktop'] .viewer-bar > .navigator-frame {
  flex-shrink: 1;
  min-width: 72px;
}

/* The gear, at the strip's right end: the same 32px square as the bar's
   other buttons, centred in the bar as they are. What the bar marks over
   the strip is chosen here, and whether the pages are drawn dark. */
.navigator-choice {
  position: relative;
  flex: none;
  align-self: center;
  margin-left: 12px;
}

.viewer-bar .navigator-gear,
.viewer-bar .navigator-gear:hover:not(:disabled) {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  min-height: 0;
  padding: 0;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  background: var(--card);
  color: var(--ink);
  cursor: pointer;
}

.viewer-bar .navigator-gear:hover:not(:disabled),
.viewer-bar .navigator-gear.open { border-color: var(--accent); color: var(--accent); }
.navigator-gear:focus-visible { outline: 2px solid var(--focus); outline-offset: 0; }

.navigator-gear svg {
  width: 16px;
  height: 16px;
}

/* The choices, under the gear, dressed as the page's options bar is: every
   kind the bar can mark, each with its glyph, a check on the ones it does. */
.navigator-choices {
  position: absolute;
  z-index: 2000;
  top: calc(100% + 6px);
  right: 0;
  display: flex;
  flex-direction: column;
  padding: 4px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--card);
  box-shadow: var(--shadow-md);
}

.viewer-bar .navigator-choices .navigator-kind,
.viewer-bar .navigator-choices .navigator-kind:hover:not(:disabled) {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 0;
  padding: 5px 8px;
  border: 0;
  border-radius: 6px;
  background: none;
  color: var(--ink-faint);
  font-size: var(--fs-sm);
  white-space: nowrap;
  cursor: pointer;
}

.viewer-bar .navigator-choices .navigator-kind:hover:not(:disabled) { background: var(--paper-sunken); }
.viewer-bar .navigator-choices .navigator-kind[aria-pressed='true'] { color: var(--ink); }
.navigator-kind:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }

.navigator-kind > svg:first-child {
  flex: none;
  width: 11px;
  height: 11px;
}

/* The terms the reader defined, under the gear: each a row that goes to
   its definition, with the definition's name after it and a cross that
   removes the term. */
.navigator-terms { max-width: 300px; }
.navigator-terms-none {
  margin: 0;
  padding: 2px 8px 6px;
  color: var(--ink-faint);
  font: var(--fs-xs)/1.4 var(--font-ui);
  white-space: normal;
}
.navigator-term { display: flex; align-items: center; gap: 2px; }
.viewer-bar .navigator-choices .navigator-term-go,
.viewer-bar .navigator-choices .navigator-term-go:hover:not(:disabled) { flex: 1; min-width: 0; color: var(--ink); }
.navigator-term-go .navigator-kind-name { overflow: hidden; text-overflow: ellipsis; }
.navigator-term-where { flex: none; margin-left: auto; padding-left: 10px; color: var(--ink-faint); font-size: var(--fs-xs); }
.viewer-bar .navigator-choices .navigator-term-remove,
.viewer-bar .navigator-choices .navigator-term-remove:hover:not(:disabled) {
  display: grid;
  flex: none;
  place-items: center;
  width: 24px;
  height: 24px;
  min-height: 0;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: none;
  box-shadow: none;
  color: var(--ink-faint);
  cursor: pointer;
}
.viewer-bar .navigator-choices .navigator-term-remove:hover:not(:disabled) { background: var(--red-soft); color: var(--red); }
.navigator-term-remove:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }
.navigator-term-remove svg { width: 10px; height: 10px; }

/* Two sections that choose different things, each under its own name:
   how the pages are drawn, then what the bar marks over its strip. */
.navigator-section { display: flex; flex-direction: column; }
.navigator-section + .navigator-section {
  margin-top: 6px;
  padding-top: 6px;
  border-top: 1px solid var(--line);
}
.navigator-section-name {
  padding: 4px 8px 3px;
  color: var(--ink-faint);
  font-size: var(--fs-2xs);
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  white-space: nowrap;
}
/* A section still on trial says so beside its name. */
.navigator-section-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-right: 8px; }
.navigator-section-head .experimental-badge { flex: none; }

.navigator-kind-name { flex: 1; text-align: left; }

.navigator-kind-on {
  flex: none;
  width: 12px;
  height: 12px;
  margin-left: 12px;
  visibility: hidden;
}

.navigator-kind[aria-pressed='true'] .navigator-kind-on { visibility: visible; }


/* ---------- Reading aids (readingAids.js, ReadingAids.jsx) ---------- */

/* While a paper's reading aids are being written: a ring turning round
   the gear, and a small one beside the words under it. Both go when the
   aids arrive. Still for a reader who asked for less motion: the ring
   stays, as an arc. */
.viewer-bar .navigator-gear.working,
.viewer-bar .navigator-gear.working.open,
.viewer-bar .navigator-gear.working:hover:not(:disabled) { position: relative; border-color: transparent; }
.navigator-gear.working::after {
  content: '';
  position: absolute;
  inset: -1px;
  border: 2px solid color-mix(in srgb, var(--accent) 22%, transparent);
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: aid-spin 0.9s linear infinite;
  pointer-events: none;
}
.navigator-aids-note.is-working { display: flex; gap: 8px; align-items: flex-start; }
.aid-spinner {
  flex: none;
  width: 11px;
  height: 11px;
  margin-top: 2px;
  border: 2px solid color-mix(in srgb, var(--accent) 22%, transparent);
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: aid-spin 0.9s linear infinite;
}
@keyframes aid-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .navigator-gear.working::after, .aid-spinner { animation: none; }
}

/* Under the gear: the three levels, and how this paper's aids stand. */
.navigator-aids { max-width: 300px; }
.navigator-aids-note {
  margin: 0;
  padding: 4px 8px 6px;
  color: var(--ink-faint);
  font: var(--fs-xs)/1.4 var(--font-ui);
  white-space: normal;
}
.viewer-bar .navigator-choices .navigator-aids-prepare,
.viewer-bar .navigator-choices .navigator-aids-prepare:hover:not(:disabled) {
  display: flex;
  align-self: flex-start;
  align-items: center;
  justify-content: center;
  width: auto;
  min-height: 0;
  margin: 4px 8px 6px;
  padding: 6px 12px 5px;
  line-height: 1.2;
  text-align: center;
  border: 1px solid var(--line-strong);
  border-radius: 6px;
  background: var(--card);
  color: var(--ink);
  font-size: var(--fs-xs);
  box-shadow: none;
}
.viewer-bar .navigator-choices .navigator-aids-prepare:hover:not(:disabled) { border-color: var(--accent); }
.viewer-bar .navigator-choices .navigator-aids-prepare:disabled { color: var(--ink-faint); cursor: default; opacity: 0.7; }

/* What is drawn on the sheet is coloured for the sheet: white, or the soft
   black of dark pages. Both aids take the app's accent (--accent, as a
   link or a pin does), in its light or dark value with the page, and are
   told apart by form: a gloss is a dotted underline, a context a tint and
   no line. */
.pdf-page {
  --aid-sheet: #ffffff;
  --aid-ink: #1d2129;
  --aid-ink-soft: #4d5561;
  --aid-context: #2b4a6f;
  --aid-gloss: #2b4a6f;
  --aid-context-rgb: 43, 74, 111;
  --aid-rule: rgba(29, 33, 41, 0.14);
}
:root[data-pdf-pages='dark'] .pdf-page {
  --aid-sheet: #1a1a1a;
  --aid-ink: #e6e6e6;
  --aid-ink-soft: #b4b9c2;
  --aid-context: #7ea6d8;
  --aid-gloss: #7ea6d8;
  --aid-context-rgb: 126, 166, 216;
  --aid-rule: rgba(255, 255, 255, 0.16);
}

/* Over the page and its words, and letting the pointer through to them:
   a marked word is selected, copied and searched as any other. */
.aid-layer { position: absolute; inset: 0; z-index: 4; pointer-events: none; }
.aid-mark { position: absolute; box-sizing: border-box; }
/* A gloss: dotted, in the accent, heavy enough to be seen at a glance
   down the page, and as heavy as its word is tall: a page fitted to a
   phone prints small, and a line drawn for a desk's would be a row of
   blocks under it. A context whose card was read elsewhere keeps its
   underline and loses its tint. */
.aid-mark.is-gloss { container-type: size; }
.aid-mark.is-gloss::after {
  content: '';
  position: absolute;
  inset: 0;
  border-bottom: clamp(1px, 9cqh, 3px) dotted var(--aid-gloss);
}
.aid-mark.is-context {
  border-radius: 2px;
  background: rgba(var(--aid-context-rgb), 0.16);
}
.aid-mark.is-context.is-open { background: rgba(var(--aid-context-rgb), 0.3); }
/* A phrase with a card and a character's name answer a press, and the
   pointer over them is a hand: all that says a name can be pressed. */
.pdf-page[data-over-aid] .textLayer :is(span, br, .endOfContent) { cursor: pointer; }

/* A mark's key, for the keyboard: nothing to see until it is focused. */
.aid-key, .aid-key:hover:not(:disabled) {
  position: absolute;
  min-height: 0;
  padding: 0;
  border: 0;
  border-radius: 2px;
  background: none;
  box-shadow: none;
  pointer-events: none;
}
.aid-key:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
/* Focus handed back by a card put away with Escape wears no ring
   (data-quiet, until the focus leaves). */
.aid-key[data-quiet]:focus-visible { outline: none; }

/* A gloss's note: beside its word, over the page, moving nothing. Its
   row is the page's width; the gap beside it is how far its word is from
   the page's edge, and shrinks where the note would otherwise run past
   the other edge. */
.aid-note-row { position: absolute; left: 0; right: 0; z-index: 2; display: flex; pointer-events: none; }
.aid-note-row.is-right { justify-content: flex-end; }
.aid-note-gap { flex: 0 1 auto; min-width: 0; }
.aid-note {
  flex: none;
  box-sizing: border-box;
  width: max-content;
  max-width: min(300px, 86%);
  margin-top: 5px;
  padding: 7px 10px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--card);
  color: var(--ink);
  /* Material Design's type scale: body large (16px) here, body medium
     (14px, what it sets a rich tooltip's words in) on a phone. */
  font: 1rem/1.45 var(--font-ui);
  box-shadow: var(--shadow-md);
  pointer-events: auto;
  user-select: text;
}
.aid-note.is-above { margin-top: 0; margin-bottom: 5px; }
/* On a phone the page's own words are small and the note is most of the
   page's width: body medium, so it does not stand over them. */
@media (max-width: 560px) { .aid-note { font-size: 0.875rem; } }
/* Who a character is: their name over the words. */
.aid-note-name { display: block; margin-bottom: 2px; font-weight: 600; }
/* A note that is only under the pointer lets it through, so it goes the
   moment the pointer leaves its word. */
.aid-note.is-passing { pointer-events: none; user-select: none; }

/* A page cut in two (AidedPage): with a context card open, the page is
   there twice, each the whole page and each showing one side of the line
   the card opens under, the one its phrase ends on (--cut, a fraction down
   the page). The
   first is cut off below the line and gives back the room under it; the
   second is cut off above it and drawn up to meet the first, less the
   card's height (--card-h), which is what moves the rest of the page down.
   Each half keeps the page's own box, so a place on it is still a
   fraction of that box. */
.pdf-page[data-slice='head'] {
  /* Over the half below, and three pixels past the cut (blank page,
     between two lines): a layer of the half below can show a hair above
     its own clip, and this covers it. */
  z-index: 1;
  margin-bottom: calc(var(--page-h) * (var(--cut) - 1));
  clip-path: inset(-9999px -9999px calc((1 - var(--cut)) * 100% - 3px) -9999px);
}
.pdf-page[data-slice='tail'] {
  margin-top: calc(var(--card-h, 0px) - var(--page-h) * var(--cut));
  clip-path: inset(calc(var(--cut) * 100% - var(--card-h, 0px)) -9999px -9999px -9999px);
  transition: margin-top var(--motion-base, 220ms) var(--ease-out, ease-out), clip-path var(--motion-base, 220ms) var(--ease-out, ease-out);
}
.pages.zooming .pdf-page[data-slice='tail'] { transition: none; }
@media (prefers-reduced-motion: reduce) { .pdf-page[data-slice='tail'] { transition: none; } }

/* The card: a band of the sheet itself, between the line its phrase
   ends on and the next. Its foot stands on the cut. */
.aid-card {
  position: absolute;
  left: 0;
  right: 0;
  z-index: 6;
  box-sizing: border-box;
  padding: 16px 11% 14px;
  /* Its first three pixels are under the half above. */
  border-top: 3px solid transparent;
  border-bottom: 1px solid var(--aid-rule);
  background-color: color-mix(in srgb, var(--aid-context) 7%, var(--aid-sheet));
  color: var(--aid-ink);
  font: 1.05rem/1.55 var(--font-ui);
  cursor: auto;
  user-select: text;
}
/* Focus is moved to the card as it opens, for what reads it aloud; it is
   no control, so it wears no ring. */
.aid-card:focus, .aid-card:focus-visible { outline: none; }
.aid-card-body { max-width: 62ch; margin: 0 auto; border-left: 2px solid var(--aid-context); padding-left: 16px; }
.aid-card-body::after { content: ''; display: block; clear: both; }
.aid-card p { margin: 0 0 9px; }
.aid-card-kind {
  margin: 0 0 1px;
  color: var(--aid-context);
  font-size: 0.78rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
.aid-card .aid-card-kind { margin-bottom: 1px; }
.aid-card-title { margin: 0 0 8px; font: 600 1.25rem/1.3 var(--font-ui); color: var(--aid-ink); }

@media ${PHONE} {
  .aid-card { padding: 12px 5% 12px; font-size: 0.98rem; }
  .aid-card-body { padding-left: 12px; }
}

/* ---------- The story map ---------- */

/* A story's shape (storyMap.js), on the bar and down the pages. Each part
   of the story has one of six colours, which its segment on the bar, its
   edge down the pages and its tab in the margin all wear. */
:root {
  --story-1: #2f6db3;
  --story-2: #b25a1c;
  --story-3: #2e7d4f;
  --story-4: #7a4fb0;
  --story-5: #1b7f8c;
  --story-6: #b23a62;
}
[data-colour='1'] { --story: var(--story-1); }
[data-colour='2'] { --story: var(--story-2); }
[data-colour='3'] { --story: var(--story-3); }
[data-colour='4'] { --story: var(--story-4); }
[data-colour='5'] { --story: var(--story-5); }
[data-colour='6'] { --story: var(--story-6); }

.viewer-bar .navigator-choices .navigator-aids .navigator-kind:disabled { color: var(--ink-faint); cursor: default; opacity: 0.7; }

/* On the bar: a part is a segment filled with its colour, named as a
   section is. With the story map on the parts are the bar's segments,
   in place of the paper's own sections. */
.viewer-bar .navigator-seg.story,
.viewer-bar .navigator-seg.story.alt {
  /* No rule between two parts: their colours meet, and that is the edge. */
  border-left: 0;
  background: color-mix(in srgb, var(--story) 38%, var(--paper));
  color: var(--ink);
}
.viewer-bar .navigator-seg.story:hover:not(:disabled) {
  border-left: 0;
  background: color-mix(in srgb, var(--story) 55%, var(--paper));
  color: var(--ink);
}

/* On a page: a part's colour down the left edge of the lines it runs,
   and nothing over the text itself. The edge is wider to the pointer
   than to the eye, and rested on or pressed it says which part this is. */
.aid-layer .story-band,
.aid-layer .story-band:hover:not(:disabled) {
  position: absolute;
  left: 0;
  width: 14px;
  min-height: 0;
  box-sizing: border-box;
  padding: 0;
  border: 0;
  border-left: 5px solid var(--story);
  border-radius: 0;
  background: none;
  box-shadow: none;
  cursor: default;
  pointer-events: auto;
}
.aid-layer .story-band:hover:not(:disabled) { border-left-width: 7px; }
.story-band:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }
.story-band .story-pin-note { left: 14px; margin-top: -12px; }
.story-band:hover .story-pin-note, .story-band:focus .story-pin-note { display: block; }
.story-band .story-pin-kind { color: var(--story); }

/* What the map points out in the right margin: a pointer aimed at a
   turning point's line, centred on it, which says what it is when
   rested on or pressed. */
.aid-layer .story-pin,
.aid-layer .story-pin:hover:not(:disabled) {
  position: absolute;
  z-index: 1;
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  min-height: 0;
  padding: 0;
  border: 0;
  box-shadow: none;
  transform: translateY(-50%);
  color: #fff;
  font: 700 12px/1 var(--font-ui);
  cursor: pointer;
  pointer-events: auto;
}
.aid-layer .story-pin.is-turn, .aid-layer .story-pin.is-turn:hover:not(:disabled) {
  right: 10px;
  border-radius: 0 5px 5px 0;
  background: var(--aid-ink);
  color: var(--aid-sheet);
}
/* The pointer's point, toward the line. */
.story-pin.is-turn::before {
  content: '';
  position: absolute;
  right: 100%;
  top: 0;
  border: 11px solid transparent;
  border-right: 9px solid var(--aid-ink);
  border-left: 0;
}
.story-pin svg { width: 13px; height: 13px; }
.story-pin:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.story-pin-note {
  position: absolute;
  top: calc(100% + 6px);
  z-index: 8;
  display: none;
  width: max-content;
  max-width: min(300px, 60vw);
  padding: 8px 11px 9px;
  border: 1px solid var(--aid-rule);
  border-radius: 6px;
  background: var(--aid-sheet);
  box-shadow: var(--shadow-md);
  color: var(--aid-ink-soft);
  font: 400 0.84rem/1.45 var(--font-ui);
  text-align: left;
  white-space: normal;
  cursor: auto;
}
.story-pin.is-turn .story-pin-note { right: 0; }
.story-pin:hover .story-pin-note, .story-pin:focus .story-pin-note { display: block; }
.story-pin-note strong { display: block; margin-bottom: 2px; color: var(--aid-ink); font-weight: 600; }
.story-pin-kind {
  display: block;
  color: var(--aid-ink-soft);
  font-size: 0.7rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

@media ${PHONE} {
  .aid-layer .story-pin, .aid-layer .story-pin:hover:not(:disabled) { width: 18px; height: 18px; font-size: 10px; }
  .aid-layer .story-pin.is-turn, .aid-layer .story-pin.is-turn:hover:not(:disabled) { right: 4px; }
  .story-pin.is-turn::before { border-width: 9px; border-right-width: 7px; }
}

/* ---------- The phone's strip ---------- */

/* The sections by name, in a row, where the bar would be (see SectionStrip).
   It takes the room the bar takes, beside the house on the bar's one line,
   and scrolls sideways when the paper has more names than the screen has
   width: a name cut off at the right edge is the sign that there are
   more. */
.section-strip {
  /* The reading fill (.strip-reading) is laid over it. */
  position: relative;
  display: flex;
  flex: 1;
  align-items: center;
  gap: 8px;
  min-width: 0;
  font-family: var(--font-ui);
}

/* While the paper is read, the row fills in grey from the left as the
   pages are read: the bar's own fill (.navigator-loading), over the names. */
.strip-reading {
  position: absolute;
  inset: 0 auto 0 0;
  border-radius: var(--radius);
  background: color-mix(in srgb, var(--ink) 22%, transparent);
  pointer-events: none;
  transition: width var(--motion-fast) var(--ease-out);
}

.strip-row {
  /* So the stops' offsets are measured from the row, which is what keeps
     the lit one in view. */
  position: relative;
  display: flex;
  flex: 1;
  align-items: center;
  gap: 2px;
  min-width: 0;
  padding: 2px 0;
  overflow-x: auto;
  overflow-y: hidden;
  /* A sideways swipe scrolls the row; an up-and-down one is the page's. */
  touch-action: pan-x;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
  /* The names run off either end into nothing rather than against a hard
     edge, so a half name at the edge reads as more beyond it and not as a
     fault. Ten pixels: the width of a stop's own padding, so the fade
     never reaches a letter of the first or the last. */
  -webkit-mask-image: linear-gradient(to right, transparent, #000 10px, #000 calc(100% - 10px), transparent);
  mask-image: linear-gradient(to right, transparent, #000 10px, #000 calc(100% - 10px), transparent);
}

.strip-row::-webkit-scrollbar { display: none; }

.viewer-bar .strip-stop,
.viewer-bar .strip-stop:hover:not(:disabled) {
  flex: none;
  /* A name has to fit beside its neighbours: a long one is cut, and the
     tap still goes where it says. */
  max-width: 44vw;
  padding: 6px 10px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  box-shadow: none;
  color: var(--ink-soft);
  font-size: var(--fs-xs);
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: background-color var(--motion-fast) var(--ease-out),
    color var(--motion-fast) var(--ease-out);
}

/* The front and the back matter are set back from the sections, as they
   are on the bar: places to go, not places to look inside. */
.viewer-bar .strip-stop.front,
.viewer-bar .strip-stop.back { color: var(--ink-faint); }

/* The section being read. The one thing the row says about the reader,
   said in the accent so it is found without reading the row. */
.viewer-bar .strip-stop[aria-current],
.viewer-bar .strip-stop[aria-current]:hover:not(:disabled) {
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
}

.strip-stop:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }

/* Where in the paper that is: the page under the reading line, of how
   many. Set at the end of the row, out of the scroll, so it is always
   there to be read. */
.strip-page {
  flex: none;
  color: var(--ink-faint);
  font-size: var(--fs-2xs);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.strip-of { opacity: 0.7; }

.learn-papol {
  position: absolute;
  z-index: 42;
  top: calc(100% + 14px);
  left: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 6px;
  width: min(290px, calc(100vw - 24px));
  padding: 14px 16px;
  border-color: var(--accent);
  color: var(--ink-soft);
  font-family: var(--font-ui);
  font-size: var(--fs-sm);
  line-height: 1.4;
}

.learn-papol::before {
  content: '';
  position: absolute;
  left: 22px;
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
/* The teaching card announces itself in the accent it is outlined in. */
.learn-papol .kicker {
  color: var(--accent);
  margin-bottom: 0;
}
/* A lesson on something still on trial says so beside its kicker. */
.learn-papol .learn-papol-head { display: flex; align-items: center; gap: 8px; }
.learn-papol kbd {
  display: inline-block;
  min-width: 20px;
  padding: 0 4px;
  border: 1px solid var(--line-strong);
  border-bottom-width: 2px;
  border-radius: 3px;
  background: var(--paper);
  color: var(--ink);
  font: 600 var(--fs-xs) var(--font-ui);
  text-align: center;
}
.learn-papol .learn-papol-close {
  align-self: flex-end;
  margin-top: 2px;
  padding: 4px 9px;
  border-color: var(--accent);
  background: var(--accent);
  color: var(--ink-inverse);
}
/* Its words centred by their capitals, as a plain button's are
   (commonStyles): left to the line box they rode two pixels high. */
@supports (text-box: trim-both cap alphabetic) and (height: 1cap) and (height: 1lh) {
  .learn-papol .learn-papol-close {
    --cap-room: calc((1lh - 1cap) / 2);
    align-content: center;
    padding-block: calc(4px + var(--cap-room));
    text-box: trim-both cap alphabetic;
  }
}

.viewer-bar .spacer { flex: 1; }

/* Only somewhere for the search box to hang from: no width, and the bar's
   gap taken back, so the buttons either side stand one gap apart. */
.pdf-search { position: relative; flex: none; margin-left: -12px; font-family: var(--font-ui); }
.pdf-search-open, .viewer-undo { display: none; }
.viewer-undo svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
.viewer-bar .viewer-undo:disabled { opacity: .35; }
.pdf-search-open svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; }
.search-pop {
  position: absolute;
  z-index: 30;
  top: calc(100% + 9px);
  right: 0;
  display: flex;
  align-items: center;
  gap: 3px;
  width: max-content;
  padding: 3px;
}
.pdf-search input {
  width: 190px;
  min-width: 90px;
  padding: 4px 7px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  font: inherit;
  color: var(--ink);
  background: var(--card);
}
.pdf-search input:focus { outline: 2px solid var(--accent-soft); border-color: var(--accent); }
.search-pop button { min-width: 28px; height: 28px; padding: calc(2px + var(--cap-room, 0px)) 7px; }
.search-count { min-width: 58px; color: var(--ink-faint); font-size: var(--fs-2xs); text-align: center; white-space: nowrap; }

.search-wrap-sign {
  position: fixed;
  z-index: 50;
  left: 50%;
  top: 50%;
  display: grid;
  place-items: center;
  width: 112px;
  height: 112px;
  transform: translate(-50%, -50%);
  border: 1px solid rgba(255, 255, 255, 0.65);
  border-radius: 50%;
  background: rgba(30, 55, 82, 0.88);
  color: var(--ink-inverse);
  font: 74px/1 var(--font-ui);
  box-shadow: 0 8px 30px rgba(var(--shade-rgb), 0.3);
  pointer-events: none;
  animation: search-wrap-fade 1.15s ease-out forwards;
}

@keyframes search-wrap-fade {
  0% { opacity: 0; transform: translate(-50%, -50%) scale(0.78); }
  14% { opacity: 1; transform: translate(-50%, -50%) scale(1); }
  58% { opacity: 1; }
  100% { opacity: 0; transform: translate(-50%, -50%) scale(1.06); }
}

/* A bar action that navigates rather than acts on the page. */
.viewer-bar .bar-link {
  font-family: var(--font-ui);
  font-size: var(--fs-xs);
  padding: calc(6px + var(--cap-room, 0px)) 12px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius);
  color: var(--ink);
  text-decoration: none;
  line-height: 1.5;
}

.viewer-bar .bar-link:hover { border-color: var(--accent); color: var(--accent); }
/* min-width: 0, so that when the bar is short of room this block can be
   squeezed, instead of
   the whole block holding its width and pushing the bar wide. Its gap is
   the bar's own, so the info button and the project chip stand as far
   from each other as from the tool before them. */
.paper-menu { position: relative; display: flex; align-items: center; gap: 12px; min-width: 0; }
.viewer-bar button.bar-link { cursor: pointer; background: var(--card); }
.viewer-bar button.bar-link:disabled { cursor: default; opacity: 0.6; }
.viewer-bar .nook-add-button { border-color: var(--accent); color: var(--accent); }

.nook-ask { display: flex; flex-direction: column; gap: 8px; width: min(300px, calc(100vw - 24px)); }
.nook-ask strong { font-size: var(--fs-md); }
.nook-ask p { color: var(--ink-soft); font-size: var(--fs-sm); line-height: 1.45; }
.nook-ask-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 4px; }
/* The offer a link opens with can be closed from its corner as well as
   declined, so its title keeps clear of the ×. */
.sign-in-offer strong { padding-right: 22px; }
.sign-in-offer p { margin: 0; }
/* It is hung from nothing in the bar: it stands in the middle of the
   window, over the paper it is about. */
.paper-info-pop.sign-in-offer {
  position: fixed;
  top: 50%;
  left: 50%;
  right: auto;
  transform: translate(-50%, -50%);
  width: max-content;
  max-width: calc(100vw - 24px);
}
.tip-opt-out { display: flex; align-items: center; gap: 6px; color: var(--ink-soft); font-size: var(--fs-sm); cursor: pointer; }
.tip-opt-out input { margin: 0; }
/* The wait under the button while the paper is added (docs/waiting.md). */
.nook-adding { padding: 12px 14px; }
/* The gear is near the bar's right end, so its card hangs leftward too,
   its point under the gear's middle. */
.learn-papol.dark-pages-tip { left: auto; right: 0; z-index: 2000; width: max-content; white-space: nowrap; }
.learn-papol.dark-pages-tip::before { left: auto; right: 10px; }
/* The aids' card stands to the left of the gear's choices, level with their
   Aids section, its point aimed at the section's name. */
.navigator-aids { position: relative; }
.learn-papol.aids-tip { top: -6px; left: auto; right: calc(100% + 18px); z-index: 2001; width: 250px; white-space: normal; }
.learn-papol.aids-tip::before {
  top: 14px;
  left: auto;
  right: -7px;
  border-left: 0;
  border-right: 1px solid var(--accent);
}
/* The project pill is last in the bar, so its card hangs leftward from it. */
.learn-papol.project-visibility-tip, .learn-papol.project-view-tip { left: auto; right: 0; }
.learn-papol.project-visibility-tip::before, .learn-papol.project-view-tip::before { left: auto; right: 14px; }
.project-view-tip em { color: var(--ink); font-style: normal; }
/* On a private shelf it offers two things to do beside Dismiss: each keeps
   to one line, and the row breaks between them when the card is narrow. */
.project-visibility-tip .pdf-viewer-tip-actions { flex-wrap: wrap; justify-content: flex-end; }
.project-visibility-tip .pdf-viewer-tip-actions button { white-space: nowrap; }
/* The reader's shelves of the other kind, one row each, coloured as in the nook. */
.project-visibility-tip .shelf-choices { display: flex; flex-direction: column; align-self: stretch; gap: 4px; }
.learn-papol .shelf-choices button { display: flex; align-items: center; gap: 8px; width: 100%; padding: 7px 10px 4px; border-color: var(--line); box-shadow: none; font-size: var(--fs-sm); line-height: 1; text-align: left; --cap-room: 0px; }
.learn-papol .shelf-choices button:hover:not(:disabled) { border-color: var(--accent); background: var(--accent-soft); }
.shelf-choices .shelf-dot { flex: none; width: 10px; height: 10px; margin-top: -3px; border-radius: 3px; }
.pdf-viewer-tip-actions { display: flex; align-self: flex-end; align-items: center; gap: 6px; margin-top: 2px; }
/* Text in these small buttons sits by its line box, which puts the caps a
   little high; a flex box centred on a 1-line box puts them in the middle. */
.learn-papol .pdf-viewer-tip-actions button { display: inline-flex; align-items: center; justify-content: center; padding: 7px 10px 3px; line-height: 1; --cap-room: 0px; }
.learn-papol .pdf-viewer-tip-actions .learn-papol-close { margin-top: 0; }
/* The same 32px square as the tools it stands beside, holding the same 18px
   glyph. Three classes, because two were not enough: written as
   .paper-info-button alone, its padding of nothing lost to the bar-link's
   6px 12px, which left a 28px box two pixels of room and pushed the letter
   off to one side. */
.viewer-bar .bar-link.paper-info-button {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  padding: 0;
  background: var(--card);
  cursor: pointer;
}

/* A ringed i, drawn rather than set: a letter centres on its font's
   metrics, which is nowhere near its ink, and a drawing centres where it
   is put. */
.info-glyph {
  display: block;
  width: 18px;
  height: 18px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
}
.info-glyph .info-dot { fill: currentColor; stroke: none; }
.paper-info-pop {
  position: absolute;
  z-index: 30;
  top: calc(100% + 9px);
  right: 0;
  width: min(400px, calc(100vw - 24px));
  padding: 14px 16px 12px;
  color: var(--ink);
  text-align: left;
  font-family: var(--font-ui);
  -webkit-user-select: text;
  user-select: text;
}

/* An abstract can run to four hundred words, and a box that grows to hold
   one reaches the bottom of the window and covers the paper it describes.
   So the box stops well short of that and its contents scroll — the
   contents, not the box, because the × is pinned to the box's corner and
   has to stay there while the text moves. The band above the scroller is
   the ×'s own: nothing scrolls under it, so no line is ever read through
   it. And the scroller keeps the wheel to itself, so reaching the end of an
   abstract does not start turning the pages behind it. */
.paper-info-pop:not(.nook-ask):not(.project-menu) { padding-top: 26px; padding-right: 6px; }

.paper-info-scroll {
  max-height: min(60vh, 480px);
  padding-right: 10px;
  overflow-y: auto;
  overscroll-behavior: contain;
}
/* What the user is holding. Icon buttons rather than a menu: the choice
   changes often enough while marking a paper up that it should cost one
   click and no reading.
 *
 * At rest the rack shows that one tool and nothing else, because the rest
 * of the bar is a map of the paper and the paper deserves the room. The
 * others are a pointer-move away, not a click away, so choosing a tool
 * still costs the single click it always did.
 *
 * It opens downwards, out of the bar and over the page. Opening sideways
 * would have it reach back across the map it just made room for, and the
 * stretch it would cover is the map's end — the appendix, which is the
 * part of a paper a reader is least likely to be holding in mind and most
 * likely to be looking for. Below the bar it covers a few lines of a page
 * that is still there when the rack closes.
 *
 * The tool in hand is the face of the rack and stays at the top of it, so
 * the glyph under the pointer when the rack opens is the same glyph that
 * was under it a moment before. Letting the palette keep its printed order
 * instead would slide a different tool into that spot — hold the brush,
 * reach for the rack, click without looking, and you are holding the arrow.
 * The other five keep their order relative to one another.
 *
 * Hover is not the only way in — focus opens it too, and a touch screen,
 * which has no hover to give, is served the whole rack at the bottom of
 * this sheet. */
.tools {
  position: relative;
  flex: none;
  width: 32px;
  height: 32px;
}

.tools-rack {
  position: absolute;
  /* The same layer the bar's other sheets hang on. */
  z-index: 30;
  /* Back by its own border and padding, so the tool in hand stays exactly
     where it sat before the rack opened. */
  top: -2px;
  right: -2px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 1px;
  border: 1px solid transparent;
  border-radius: var(--radius);
}

/* Only the tool in hand, until the rack is opened — and it keeps the top
   of the rack once it is. */
.tools .tool-slot { display: none; }
.tools .tool-slot.held { display: flex; order: -1; }

.tools:hover .tool-slot,
.tools:focus-within .tool-slot,
.tools.open .tool-slot { display: flex; }

/* Open, it hangs off the bar over the page, which is what --shadow-md is
   for. */
.tools:hover .tools-rack,
.tools:focus-within .tools-rack,
.tools.open .tools-rack {
  border-color: var(--line);
  background: var(--card);
  box-shadow: var(--shadow-md);
}
.tool-slot { position: relative; display: flex; }

/* Hung under the brush, pointing at it.
 *
 * Every control is one cell of the same size, so the four rows line up
 * down the sheet however different the samples inside them are — a swatch,
 * a patch of ink, a nib and a weight are all different shapes, and only
 * the cells they sit in can make them a grid. */
.brush-pop {
  position: absolute;
  top: calc(100% + 8px);
  right: -6px;
  z-index: 30;
  /* A column of names beside a column of rows, so each row says what it is
     without a legend to look up. */
  display: grid;
  grid-template-columns: max-content 1fr;
  align-items: center;
  gap: 10px 12px;
  padding: 12px 14px;
}

.swatches, .weights { display: flex; align-items: center; gap: 6px; }

.brush-pop .swatch,
.brush-pop .shade,
.brush-pop .shape,
.brush-pop .weight {
  display: grid;
  place-items: center;
  width: 32px;
  height: 28px;
  padding: 0;
  border-radius: var(--radius);
  cursor: pointer;
}

/* Chosen, said with a soft ground rather than a hard edge. A black rule
   drawn round a sample competes with the sample — and in a sheet whose
   whole job is to show what the annotation will look like, nothing should be
   drawn on top of the annotation. */
.brush-pop .swatch.on,
.brush-pop .shade.on,
.brush-pop .shape.on,
.brush-pop .weight.on { background: var(--accent-soft); }

/* The colour itself, round, and rimmed so a pale one still has an edge. */
.brush-pop .swatch::after {
  content: '';
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--swatch);
  box-shadow: inset 0 0 0 1px rgba(var(--shade-rgb), 0.16);
}

/* The menagerie. Each animal shown as the drawing that will land
   on the page rather than as the button's glyph — the sheet has room for
   the animal, and the animal is what is being chosen between. Three
   across, which is one row and the whole choice at once. */
.beasts {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 4px;
}

.brush-pop .beast {
  display: grid;
  justify-items: center;
  gap: 1px;
  padding: 5px 4px 4px;
  border-radius: var(--radius);
  cursor: pointer;
}

.brush-pop .beast.on { background: var(--accent-soft); }

.brush-pop .beast svg {
  width: 46px;
  height: 32px;
  display: block;
}

.beast-name {
  font-size: var(--fs-xs);
  color: var(--ink-faint);
  line-height: 1;
}

.brush-pop .beast.on .beast-name { color: var(--ink); }

.animal-control {
  display: flex;
  align-items: center;
  min-width: 180px;
}

.animal-control input[type='range'] {
  width: 100%;
  margin: 0;
  accent-color: var(--accent);
}

.brush-pop .magic-wand-beast { color: var(--ink); }
.brush-pop .magic-wand-beast:hover {
  background: linear-gradient(145deg, var(--accent-soft), var(--paper));
}

.animal-follow-control {
  gap: 8px;
  color: var(--ink-faint);
  font-size: var(--fs-xs);
}

.animal-follow-control input {
  width: 18px;
  height: 18px;
  margin: 0;
  accent-color: var(--accent);
}

/* One colour at three strengths, on the white the ink will be on. Anything
   put underneath to show what survives — a rule of type, a half-black
   patch — reads as a second colour being offered, in a row whose whole
   point is that the colour is already settled. */
.brush-pop .shade-sample {
  position: relative;
  display: block;
  width: 24px;
  height: 16px;
  border-radius: 3px;
  overflow: hidden;
  background: var(--page);
  box-shadow: inset 0 0 0 1px rgba(var(--shade-rgb), 0.18);
}

.brush-pop .shade-ink { position: absolute; inset: 0; display: block; }

/* The nib's shape, at a size of its own: what is chosen here is which nib,
   and the row below already says how big it is. */
.brush-pop .nib { display: block; border-radius: 1px; }
.brush-pop .nib-flat { width: 8px; height: 24px; }
.brush-pop .nib-round { width: 24px; height: 24px; border-radius: 50%; }

.brush-pop .weight-strip { border-radius: 1px; display: block; }

/* How long a trail stays, in seconds, because that is what it is. */
.brush-pop .weight-strip.round { border-radius: 50%; }

.brush-pop .brush-label {
  font-family: var(--font-ui);
  font-size: var(--fs-xs);
  color: var(--ink-faint);
  text-align: right;
  white-space: nowrap;
}

.brush-pop .brush-tip {
  grid-column: 1 / -1;
  margin: 0;
  padding-top: 10px;
  border-top: 1px solid var(--line);
  font-family: var(--font-ui);
  font-size: var(--fs-xs);
  color: var(--ink-faint);
  white-space: nowrap;
}

.viewer-bar .tool {
  position: relative;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: var(--radius);
  background: none;
  color: var(--ink-soft);
  cursor: pointer;
}

.viewer-bar .tool svg { width: 18px; height: 18px; display: block; }

/* Tucked into the corner the glyph leaves empty, and small enough to be
   read as a label on the button rather than as part of the drawing. */
.viewer-bar .tool-key {
  position: absolute;
  left: 3px;
  bottom: 1px;
  font-family: var(--font-ui);
  font-size: 9px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: 0;
  opacity: 0.65;
  pointer-events: none;
}

.viewer-bar .tool.on .tool-key { opacity: 0.85; }

/* Two characters need the room a single one did not, and taking it from
   the left keeps the badge off the glyph above it. */
.viewer-bar .tool-key[data-wide] { left: 0; letter-spacing: -0.02em; }
.viewer-bar .tool:hover { border-color: var(--line-strong); color: var(--ink); }


/* The held tool, said with fill rather than only with a border: at this
   size a border alone is easy to miss, and which tool is in your hand is
   the thing the page's behaviour depends on. */
/* Held. Lighter than the hover below it, so that hovering a tool already
   in hand still visibly answers the pointer — the brush opens its colours
   on a second click, and a button that does not respond looks spent. */
.viewer-bar .tool.on {
  --glyph-cutout: var(--accent);
  background: var(--accent);
  border-color: var(--accent);
  color: var(--ink-inverse);
  opacity: 0.82;
}

.viewer-bar .tool.on:hover {
  --glyph-cutout: var(--accent-strong);
  background: var(--accent-strong);
  border-color: var(--accent-strong);
  color: var(--ink-inverse);
  opacity: 1;
}

/* The gold one keeps being gold when it is held, so it darkens instead. */
.viewer-bar .tool[aria-label='Here'].on,
.viewer-bar .tool[aria-label='Here'].on:hover { color: var(--ink-inverse); }


/* ---------- Pages ---------- */

.viewer-body {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0;
  /* Whatever the bar leaves — measured rather than assumed, so the bar can
     change height without the pages hanging off the bottom of the window. */
  flex: 1;
  min-height: 0;
}

/* ---------- Return pill ---------- */

/* Where a followed link ("see Section 3") left the user: a pill over the
   pages naming the page to go back to, the document's own history. It is
   kept apart from the bar, whose navigation only leaves for Papol, and it
   exists only while there is somewhere to return to. Centred over the pages,
   not the window. */
.link-return {
  position: absolute;
  z-index: 36;
  bottom: 20px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  padding: 3px;
  border-radius: var(--radius-pill);
  font-family: var(--font-ui);
  font-size: var(--fs-sm);
  white-space: nowrap;
}


.link-return .link-return-button,
.link-return .link-return-button:hover:not(:disabled) {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 5px 12px;
  border-radius: var(--radius-pill);
  color: var(--ink);
  font: inherit;
  line-height: 1.3;
  cursor: pointer;
}

.link-return .link-return-button:hover:not(:disabled) {
  background: var(--accent-soft);
  color: var(--accent);
}

.link-return-button svg {
  width: 14px;
  height: 14px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.link-return kbd {
  min-width: 16px;
  padding: 0 4px;
  border: 1px solid var(--line);
  border-bottom-width: 2px;
  border-radius: 3px;
  background: var(--paper);
  color: var(--ink-faint);
  font: 600 var(--fs-xs) var(--font-ui);
  line-height: 1.35;
  text-align: center;
}

.link-return-divider {
  align-self: stretch;
  width: 1px;
  margin: 5px 1px;
  background: var(--line);
}

/* The pill's own way out: quiet until pointed at, like a tab's close box. */
.link-return .link-return-hide,
.link-return .link-return-hide:hover:not(:disabled) {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  margin-right: 1px;
  padding: 0;
  border-radius: 50%;
  color: var(--ink-faint);
  cursor: pointer;
}

.link-return .link-return-hide:hover:not(:disabled) {
  background: var(--paper);
  color: var(--ink);
}

.link-return-hide svg {
  width: 12px;
  height: 12px;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
}

/* Where the pill stood, the tip card that explains hiding it: the
   same card as the pill's own lesson, drawn in place rather than hung off an
   anchor, since the pill it would point at is gone. */
.link-return-notice {
  position: absolute;
  z-index: 42;
  bottom: 20px;
  left: 50%;
  transform: translateX(-50%);
}


.link-return-notice .learn-papol {
  position: static;
  transform: none;
}

.link-return-notice .learn-papol::before { display: none; }

.learn-papol-actions {
  display: flex;
  align-self: stretch;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 2px;
}

.learn-papol .learn-papol-actions .learn-papol-close { margin-top: 0; }

.learn-papol .learn-papol-undo {
  padding: 4px 9px;
  border-color: var(--line-strong);
  background: var(--card);
  color: var(--ink);
}

/* The card's buttons keep their own colours under the pointer. The viewer's
   general button hover turns text accent, which on Got it's accent fill made
   the label vanish. */
.learn-papol .learn-papol-close:hover:not(:disabled) {
  border-color: var(--accent-strong);
  background: var(--accent-strong);
  color: var(--ink-inverse);
}

.learn-papol .learn-papol-undo:hover:not(:disabled) {
  border-color: var(--accent);
  background: var(--card);
  color: var(--accent);
}

/* The lesson on getting back opens above the pill it is about. */
.link-return .learn-papol {
  top: auto;
  bottom: calc(100% + 14px);
  left: 50%;
  transform: translateX(-50%);
  white-space: normal;
}

.link-return .learn-papol::before {
  top: auto;
  bottom: -7px;
  left: calc(50% - 6px);
  border: 0;
  border-right: 1px solid var(--accent);
  border-bottom: 1px solid var(--accent);
}


html { touch-action: pan-x pan-y; }
.pages {
  position: relative;
  overflow: auto;
  overscroll-behavior: contain;
  /* One finger scrolls. Two are read by the viewer (fingers.js), which
     zooms the pages and not the window; and a pinch begun on the bar or
     a card does not zoom the window either (html, below). */
  touch-action: pan-x pan-y;
  padding: 24px;
  display: flex;
  flex-direction: column;
  align-items: safe center;
  gap: 0;
  background: var(--paper-sunken);
}

/* With room beside the sheet, the dig margin (DigMargin.jsx) stands 20px
   from it in the room the page leaves; App.jsx sets the padding on the
   right to hold it, so the sheet and its margin are centred together. */
/* The margin's column runs to the window's foot, so the feedback chip
   steps to the other corner rather than sit over a dig. */
.pages[data-fits-across] { overflow-x: hidden; overscroll-behavior-x: none; }
body:has(.pages.with-margin) .feedback-button { right: auto; left: 20px; }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
/* A thing's digs: a column of their writers' faces, level with its place. */
.dig-margin-line { position: absolute; z-index: 5; display: flex; flex-direction: column; box-sizing: border-box; }
.dig-margin-face { position: relative; display: grid; width: 32px; height: 32px; place-items: center; padding: 0; border: 0; border-radius: 50%; background: none; box-shadow: none; cursor: pointer; }
.dig-margin-face .mini-avatar { width: 24px; height: 24px; font-size: 11px; }
/* With a project on, a face is ringed in its member's colour, as their
   marks are. */
.dig-margin-face.worn .mini-avatar { box-shadow: 0 0 0 2px var(--who); }
.dig-margin-face:hover, .dig-margin-face:focus-visible, .dig-margin-face.is-open { background: color-mix(in srgb, var(--ink) 9%, transparent); outline: none; }
/* The thing picked on the page: its faces stand out, ringed in their
   member's colour on a white ground, and every other line falls back. */
.dig-margin-line { transition: opacity var(--motion-fast) var(--ease-out); }
.pages:has(.dig-margin-line.is-picked) .dig-margin-line:not(.is-picked) { opacity: 0.35; }
.dig-margin-line.is-picked .dig-margin-face { background: var(--card); box-shadow: 0 0 0 2px var(--who, var(--ink)); }
/* The dig a face opens: beside the faces, over the page's edge when the
   window has no room past them. */
/* Over everything else on the page: anchors, ink, clips and their bars. */
/* The white card is the dig itself, so it is hidden with it: unseen until
   what it holds has come, it appears once, whole, rather than as a thin
   strip that then grows. */
.dig-margin-card { position: absolute; z-index: 20; }
.dig-margin-card > .talk-card.is-inline.is-conversation { box-sizing: border-box; padding: 8px 12px; border-radius: 10px; background: var(--card); box-shadow: var(--shadow-md); }
.dig-margin-card > .talk-card[data-blank] { visibility: hidden; }
/* It comes in once its words have: a short rise out of the margin, the
   same from a face as from the thing itself. */
.dig-margin-card > .talk-card:not([data-blank]) { animation: dig-margin-in var(--motion-base) var(--ease-out); }
@keyframes dig-margin-in { from { opacity: 0; transform: translateY(4px); } }
@media (prefers-reduced-motion: reduce) { .dig-margin-card > .talk-card:not([data-blank]) { animation: none; } }
.dig-margin-face { transition: background-color var(--motion-fast) var(--ease-out), box-shadow var(--motion-fast) var(--ease-out); }
/* Inside, the card keeps the margin's one column: owners, posts and the
   box all start where the line's name did. */
.dig-margin-card .talk-card.is-inline .talk-card-owners { flex-wrap: wrap; margin: 0 0 6px; padding: 0; }
/* The card ends close under the last post: the posts' own foot is not
   added to the card's edge. */
.dig-margin-card .talk-card.is-conversation .talk-posts { padding-bottom: 0; }
.dig-margin-card .talk-card.is-conversation .talk-posts > .talk-post:last-child { padding-bottom: 0; }
/* A dig being written wears no face of its own: the margin's face beside
   it is the writer's. */
.dig-margin-card .talk-dig-new { grid-template-columns: minmax(0, 1fr) auto; }
.dig-margin-card .talk-dig-new > .mini-avatar { display: none; }
.dig-margin-card .talk-dig-new.is-tucked { grid-template-columns: minmax(0, 1fr) auto; }

/* Only as wide as App.jsx's putAcross makes it: the paper and the clips
   past its edges, for a paper wider than the viewer to scroll across. */
.across-room { flex: none; align-self: flex-start; width: 0; height: 0; pointer-events: none; }

.animal-gutter {
  position: relative;
  z-index: 4;
  width: 100%;
  height: 20px;
  flex: 0 0 20px;
  background: transparent;
}

/* Over the page skeletons, saying what they alone do not: whether the
   file is actually moving, and how much of it is left. The wait itself is
   the shared one (docs/waiting.md); this is only the card it sits on. */
.pdf-loading {
  position: absolute;
  inset: 0;
  z-index: 20;
  display: grid;
  place-items: center;
  pointer-events: none;
}

.pdf-loading-card {
  display: grid;
  justify-items: center;
  width: min(280px, 80vw);
  padding: 14px 18px;
  border-radius: var(--radius);
  background: var(--card);
  box-shadow: 0 6px 20px rgba(var(--shade-rgb), 0.18);
}

/* The shape of a page before there is one, so the viewer opens into
   something rather than a sentence. */
.page-skeleton {
  flex: none;
  width: min(100%, 1100px);
  aspect-ratio: 1 / 1.294;
  border-radius: 2px;
  background: var(--card);
  box-shadow: 0 1px 6px rgba(var(--shade-rgb), 0.12);
}

.pdf-page {
  position: relative;
  background: var(--page);
  box-shadow: 0 1px 6px rgba(var(--shade-rgb), 0.18);
  flex: none;
}

.page-inner {
  position: relative;
  transform-origin: 0 0;
}

/* What is drawn on the paper itself (a citation's or a link's wash, the
   place a card came from, a selection) is drawn for a printed page, which
   is white in both themes, so it keeps the light theme's navy. */
.cite-layer, .link-layer, .provenance-box, .provenance-highlight, .text-selection-highlight {
  --accent: #2b4a6f;
  --accent-strong: #1e3752;
  --accent-rgb: 43, 74, 111;
  --shade-rgb: 29, 33, 41;
}

.pdf-page canvas { display: block; }
/* The drawing fills the page whatever scale it was made at, so between a
   zoom and the sharp redraw the last one stretches rather than jumps. */
.page-canvas { position: absolute; inset: 0; }
.page-canvas canvas { width: 100%; height: 100%; }
/* Over a limited drawing, the part on screen at full sharpness; placed in
   fractions of the page by PdfPage. */
.page-canvas .page-detail { position: absolute; }

/* Dark pages (shared/theme.js): the paper drawn light on dark, a member's
   choice apart from the theme. The drawing is inverted, short of all the way
   so the sheet is a soft black rather than a hole in the screen, and its
   hues turned back round, so a red curve in a figure is still red. Only the
   drawing: what Papol lays over it is coloured for a dark sheet below. */
:root[data-pdf-pages='dark'] .pdf-page { background-color: #1a1a1a; }
:root[data-pdf-pages='dark'] :is(.page-canvas, .clip-canvas) { filter: invert(0.9) hue-rotate(180deg); }
/* What is drawn on the paper takes the dark theme's accent, which was made
   to be read on a dark ground. */
:root[data-pdf-pages='dark'] :is(.cite-layer, .link-layer, .provenance-box, .provenance-highlight, .text-selection-highlight) {
  --accent: #7ea6d8;
  --accent-strong: #a3c1e6;
  --accent-rgb: 126, 166, 216;
  --shade-rgb: 0, 0, 0;
}
:root[data-pdf-pages='dark'] .text-selection-highlight path { fill: #7ea6d8; stroke: none; }
:root[data-pdf-pages='dark'] .pin:not(.worn) { color: #7ea6d8; }
:root[data-pdf-pages='dark'] .pin.active:not(.worn) { color: #a3c1e6; }
:root[data-pdf-pages='dark'] .pin.worn.active { color: color-mix(in srgb, var(--who) 75%, white); }
/* Ink the colour of print would vanish into the sheet, so it is drawn the
   colour print now is. The other inks are bright enough as they are. */
:root[data-pdf-pages='dark'] .ink-layer [fill='#14161a'] { fill: #e6e6e6; }
:root[data-pdf-pages='dark'] .ink-layer [stroke='#14161a'] { stroke: #e6e6e6; }
/* A wash over light words has to be thinner, or the words sink into it. */
:root[data-pdf-pages='dark'] .textLayer .search-highlight { background: rgba(246, 203, 65, 0.4); }
:root[data-pdf-pages='dark'] .textLayer .search-highlight-active { background: rgba(255, 145, 32, 0.55); }

.page-number {
  position: absolute;
  bottom: -18px;
  right: 0;
  font-family: var(--font-ui);
  font-size: var(--fs-2xs);
  color: var(--ink-faint);
}

/* Papol's own touches on pdf.js's text layer; the layout rules come from
   the library's stylesheet. */
/* Where PdfPage puts the text layer, above the drawing: laid out at one zoom
   and scaled to the zoom shown. */
.text-host { position: absolute; inset: 0; z-index: 2; }
.text-scale { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
/* While a pinch is under way. The spans are invisible anyway, but WebKit
   still paints them, and resizing pages under a dense paper's text layers
   cost about 10ms a frame; hidden, pinching out went from about 22 to 54
   frames a second. Every page's text, not only the text on screen: hiding
   just that measured slower, because text beside the view still repaints.
   Selection and search highlights come back once the view is still. */
/* content-visibility takes the spans out of style as well: each frame of
   a zoom changes --unzoom on the sheet, which every span inherits, and
   restyling them took about a third of a frame's script and style time
   (zoom-jiggle.mjs). Where it is not known, visibility alone still hides. */
.pages.zooming .text-host { visibility: hidden; content-visibility: hidden; }
/* The selection is shown by the band App paints under it (selectionInk.js),
   from the first movement of a drag to after the browser's selection is let
   go. The browser's own paint on top made two shades while dragging, and a
   math face's span shaded lines above and below its own. */
.textLayer ::selection { background: transparent; }
/* The words are all a selection is ever shown on. One dragged from a page
   onto the next also holds what lies between the two in the document: the
   next page's drawing, and this page's number. WebKit (Safari and the Mac
   app) tints a selected canvas whole, so the whole next page turned the
   selection colour for as long as the pointer was down, and cleared only
   when the selection was let go and the band took its place. Neither can
   be selected now, and neither would be tinted if it were. */
.page-canvas, .page-canvas *, .page-number {
  -webkit-user-select: none;
  user-select: none;
}
:is(.page-canvas, .page-canvas *, .page-number)::selection { background: transparent; }
/* A citation or link is found by where the pointer is, not by an element
   over the words (that would break selection), so the hand has to be
   given to the words themselves while the pointer is on one. */
.pdf-page.over-reference .textLayer :is(span, br, .endOfContent) { cursor: pointer; }
.provenance-box {
  position: absolute;
  z-index: 3;
  pointer-events: none;
  border: 3px solid #f0b822;
  background: rgba(246, 203, 65, .12);
  box-shadow: 0 0 0 1px rgba(255, 255, 255, .9) inset;
  animation: provenanceBoxFade 3.2s ease-out forwards;
}

@keyframes provenanceBoxFade {
  0%, 42% { opacity: 1; }
  100% { opacity: 0; }
}
.textLayer .search-highlight {
  position: absolute;
  z-index: -1;
  margin: 0;
  padding: 0;
  border-radius: 1px;
  background: rgba(246, 203, 65, 0.52);
  pointer-events: none;
}
.textLayer .search-highlight-active {
  background: rgba(255, 145, 32, 0.72);
  /* Keep a small reading margin when search navigation has to follow it. */
  scroll-margin: 72px 28px;
}

.selection-actions {
  position: absolute;
  z-index: 30;
  display: inline-flex;
  transform: translate3d(-50%, 0, 0);
  will-change: transform;
}
/* While the words are still being selected the bar is in place but unseen;
   it shows when the pointer lets go. */
.selection-actions.selecting {
  visibility: hidden;
  pointer-events: none;
}

/* WebKit occasionally leaves a newly mounted backdrop-filter surface waiting
   for a later pointer-driven composite. Selection actions must appear in the
   same frame as mouseup, so give this transient toolbar an opaque, dedicated
   compositing surface instead of sharing the generic blurred menu treatment. */
.selection-actions .item-actions-surface {
  -webkit-backdrop-filter: none;
  backdrop-filter: none;
  background: var(--card);
  transform: translateZ(0);
}

.provenance-highlight {
  pointer-events: none;
  animation: provenance-highlight-fade 6s 0.8s ease-out forwards;
}

.text-selection-highlight {
  pointer-events: none;
}

@keyframes provenance-highlight-fade {
  0%, 18% { opacity: 1; }
  100% { opacity: 0; }
}

/* Define: the selected words, and the paper's definitions to choose
   theirs from, each a row with its name, what it is about and its page. */
.define-sheet { width: min(680px, 100%); }
.define-sheet .send-selection-field input { width: 100%; font-size: var(--fs-sm); }
.define-ask {
  margin: 0 0 10px;
  color: var(--ink-soft);
  font: var(--fs-xs)/1.45 var(--font-ui);
}
.define-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: min(56vh, 520px);
  margin: 0 0 14px;
  padding: 4px;
  overflow-y: auto;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  list-style: none;
}
.sheet .define-choice,
.sheet .define-choice:hover:not(:disabled) {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 6px;
  width: 100%;
  min-height: 0;
  padding: 8px 9px 9px;
  border: 0;
  border-radius: 6px;
  background: none;
  box-shadow: none;
  color: var(--ink);
  font: var(--fs-sm) var(--font-ui);
  text-align: left;
  cursor: pointer;
}
.sheet .define-choice:hover:not(:disabled) { background: var(--accent-soft); }
.define-choice:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }
.define-head { display: flex; align-items: baseline; gap: 10px; }
.define-choice strong { flex: none; font-weight: 600; }
/* The definition itself, cut from its page: paper, whatever the theme,
   and dark with the pages when they are. */
.define-picture {
  display: block;
  width: 100%;
  overflow: hidden;
  border: 1px solid var(--line);
  border-radius: 4px;
  background: #fff;
}
.define-picture canvas { display: block; width: 100%; height: 100%; }
:root[data-pdf-pages='dark'] .define-picture canvas { filter: invert(0.9) hue-rotate(180deg); }
:root[data-pdf-pages='dark'] .define-picture { background: #1a1a1a; }
.define-about {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  color: var(--ink-soft);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.define-page { flex: none; color: var(--ink-faint); font-size: var(--fs-xs); font-variant-numeric: tabular-nums; }

.define-item { display: flex; flex-direction: column; }
/* Under a definition, and over the list: the box set by hand. */
.sheet .define-box,
.sheet .define-box:hover:not(:disabled) {
  align-self: flex-end;
  min-height: 0;
  margin: -2px 9px 4px;
  padding: 2px 0;
  border: 0;
  background: none;
  box-shadow: none;
  color: var(--accent);
  font: var(--fs-xs) var(--font-ui);
  cursor: pointer;
}
.sheet .define-box:hover:not(:disabled) { text-decoration: underline; }
.sheet .define-box.anywhere { align-self: flex-start; margin: 0 0 12px; }

/* A definition's box set by hand (TermBoxer.jsx): a layer over the pages'
   window to draw on, the box with its corners, and the bar that keeps it. */
.term-boxer {
  position: fixed;
  z-index: 40;
  overflow: hidden;
  cursor: crosshair;
  touch-action: none;
  user-select: none;
}
.term-box {
  position: absolute;
  box-sizing: border-box;
  border: 2px solid var(--accent);
  border-radius: 2px;
  background: rgba(var(--accent-rgb), 0.1);
  cursor: move;
}
.term-box-grip {
  position: absolute;
  width: 12px;
  height: 12px;
  border: 2px solid var(--accent);
  border-radius: 50%;
  background: var(--card);
}
.term-box-grip.nw { left: -7px; top: -7px; cursor: nwse-resize; }
.term-box-grip.se { right: -7px; bottom: -7px; cursor: nwse-resize; }
.term-box-grip.ne { right: -7px; top: -7px; cursor: nesw-resize; }
.term-box-grip.sw { left: -7px; bottom: -7px; cursor: nesw-resize; }
.term-boxer-bar {
  position: fixed;
  z-index: 41;
  left: 50%;
  bottom: 28px;
  display: flex;
  align-items: center;
  gap: 10px;
  max-width: min(640px, calc(100vw - 32px));
  padding: 10px 12px 10px 16px;
  transform: translateX(-50%);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--card);
  box-shadow: var(--shadow-overlay);
  font: var(--fs-sm)/1.4 var(--font-ui);
}
.term-boxer-bar p { flex: 1; margin: 0; }
.term-boxer-bar button { flex: none; }

.send-selection-sheet { width: min(520px, 100%); }
.send-selection-field {
  display: grid;
  gap: 5px;
  margin-bottom: 14px;
  color: var(--ink-soft);
  font-family: var(--font-ui);
  font-size: var(--fs-xs);
  font-weight: 600;
}
.send-selection-field .papol-select { width: 100%; }
.send-selection-field .papol-select > button.papol-select-field { font-size: var(--fs-sm); font-weight: 400; }
.send-selection-field small { color: var(--ink-faint); font-size: inherit; font-weight: 400; }
.send-selection-source {
  margin: 0 0 14px;
  color: var(--ink-faint);
  font: var(--fs-xs) var(--font-ui);
}
/* Where a send goes: a board or the Lounge, never both, so the two are
   the halves of one switch (a pair of radio buttons under the paint). The
   chosen half is the raised one, the Lounge's in the Lounge's gold. The
   list of boards sits under it while it is set to a board. */
.send-to {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 2px;
  padding: 3px;
  border-radius: var(--radius);
  background: color-mix(in srgb, var(--ink) 7%, var(--card));
}
.send-to-choice { position: relative; display: block; cursor: pointer; }
.send-to-choice input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
.send-to-choice span {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  height: 34px;
  border-radius: calc(var(--radius) - 2px);
  color: var(--ink-soft);
  font: 600 var(--fs-sm)/1 var(--font-ui);
}
.send-to-choice svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.send-to-choice:hover span { color: var(--ink); }
.send-to-choice input:checked + span { background: var(--card); color: var(--accent); box-shadow: 0 1px 2px rgba(var(--shade-rgb), .16), 0 0 0 1px var(--accent-line); }
.send-to-choice.is-lounge input:checked + span { background: var(--gold-soft); color: var(--gold-ink); box-shadow: 0 1px 2px rgba(var(--shade-rgb), .16), 0 0 0 1px var(--gold-line); }
.send-to-choice input:focus-visible + span { outline: 2px solid var(--accent); outline-offset: 1px; }
.send-selection-field .send-to + .papol-select { margin-top: 3px; }
@media (hover: none) { .send-to-choice span { height: 40px; } }
/* After a send to the Lounge: the way there, beside Done. */
.send-selection-lounge { align-self: center; margin-right: auto; color: var(--accent); font: 500 var(--fs-sm) var(--font-ui); text-decoration: none; }
.send-selection-lounge:hover, .send-selection-lounge:focus-visible { text-decoration: underline; }

/* The PDF's own links. Invisible until pointed at, like the citations:
   a paper is not improved by underlining every cross-reference in it. */
.link-layer { position: absolute; inset: 0; pointer-events: none; z-index: 2; }

.pdf-link {
  position: absolute;
  display: block;
  padding: 0;
  border-radius: 2px;
  /* Like a citation, pointer clicks are delegated from the page by
     coordinates: a box that caught the pointer would snap a text selection
     dragged across it. It remains a real link or button for keyboard focus
     and activation. */
  pointer-events: none;
  transition: background 0.12s ease, box-shadow 0.12s ease;
}

/* Translucent for the same reason as a citation's: this layer is drawn
   over the words the link sits on. */
.pdf-link.hovered,
.pdf-link:focus-visible {
  background: rgba(var(--accent-rgb), 0.14);
  box-shadow: 0 0 0 2px rgba(var(--accent-rgb), 0.14);
  outline: none;
}

/* ---------- Debug mode ---------- */

/* Everything the analyzer read on the page (DebugLayer.jsx): a box in its
   kind's colour round each thing found, a patch of that colour on each
   link to one. Over the links and citations and under the pins; it takes
   no press, so the page works as it does without it. The colours are the
   same on dark pages: they are a key, not a dress. */
.debug-layer { position: absolute; inset: 0; pointer-events: none; z-index: 3; }
.debug-lines { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.debug-lines line { stroke-width: 1; stroke-opacity: 0.45; stroke-dasharray: 3 2; }
.debug-lines line.lit { stroke-width: 2; stroke-opacity: 1; stroke-dasharray: none; }
.debug-layer.hovering .debug-lines line:not(.lit) { stroke-opacity: 0.15; }

.debug-mark { position: absolute; box-sizing: border-box; border-radius: 1px; }
.debug-found { border: 1.5px solid var(--kind); }
/* A definition read whole, round the line it opens on. */
.debug-whole { border: 1px dashed var(--kind); }
.debug-link {
  background: color-mix(in srgb, var(--kind) 22%, transparent);
  box-shadow: inset 0 -1.5px 0 var(--kind);
}
/* A citation whose reference was read from its number alone. */
.debug-link.guessed { box-shadow: none; outline: 1px dashed var(--kind); }
/* An outline heading has no box, only where it stands down the page. */
.debug-heading { border-top: 1.5px dashed var(--kind); }
.debug-layer.hovering .debug-mark:not(.lit) { opacity: 0.3; }
.debug-found.lit, .debug-whole.lit { border-width: 2.5px; background: color-mix(in srgb, var(--kind) 10%, transparent); }
.debug-link.lit { background: color-mix(in srgb, var(--kind) 45%, transparent); outline: 1.5px solid var(--kind); }
.debug-heading.lit { border-top-width: 3px; }

/* What a box is, on a tab over its corner; what a link leads to, small
   over the link. */
.debug-tag {
  position: absolute;
  left: -1.5px;
  bottom: 100%;
  padding: 0 3px;
  border-radius: 2px 2px 0 0;
  background: var(--kind);
  color: #fff;
  font: 600 8px/11px var(--font-ui);
  white-space: nowrap;
  max-width: 260px;
  overflow: hidden;
  text-overflow: ellipsis;
}
.debug-found.at-top > .debug-tag { bottom: auto; top: 0; border-radius: 0 0 2px 0; }
.debug-link > .debug-tag {
  left: 0;
  padding: 0 2px;
  border-radius: 2px;
  background: color-mix(in srgb, var(--kind) 82%, transparent);
  font: 600 6.5px/8px var(--font-ui);
}
.debug-link.lit > .debug-tag { background: var(--kind); font: 600 8px/11px var(--font-ui); z-index: 1; }
/* At the line's far end, clear of the tab of a section's own box. */
.debug-heading > .debug-tag { left: auto; right: 2px; border-radius: 2px 2px 0 0; }

/* The legend, at the foot of the window: the key to the colours, each kind
   pressed to put it away, and what is under the pointer said in full. */
.debug-legend {
  position: fixed;
  z-index: 1500;
  left: 12px;
  bottom: 12px;
  display: flex;
  flex-direction: column;
  width: 264px;
  padding: 6px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--card);
  box-shadow: var(--shadow-md);
  color: var(--ink);
  font: var(--fs-xs)/1.35 var(--font-ui);
}
.debug-legend-head { display: flex; align-items: baseline; gap: 6px; padding: 2px 4px 2px 6px; }
.debug-legend-head strong { font-size: var(--fs-sm); }
.debug-legend-head span { flex: 1; color: var(--ink-faint); }
.debug-legend .debug-legend-close,
.debug-legend .debug-legend-close:hover:not(:disabled) {
  display: grid;
  flex: none;
  align-self: center;
  place-items: center;
  width: 22px;
  height: 22px;
  min-height: 0;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: none;
  box-shadow: none;
  color: var(--ink-faint);
  cursor: pointer;
}
.debug-legend .debug-legend-close:hover:not(:disabled) { background: var(--paper-sunken); color: var(--ink); }
.debug-legend-close svg { width: 10px; height: 10px; }
.debug-legend-key {
  display: flex;
  align-items: center;
  gap: 5px;
  margin: 0 0 4px;
  padding: 2px 6px 6px;
  border-bottom: 1px solid var(--line);
  color: var(--ink-faint);
  --kind: var(--ink-faint);
}
.debug-legend-key .debug-swatch:not(:first-child) { margin-left: 8px; }
.debug-swatch {
  flex: none;
  box-sizing: border-box;
  width: 14px;
  height: 10px;
  border: 1.5px solid var(--kind);
  border-radius: 1px;
  background: color-mix(in srgb, var(--kind) 22%, transparent);
}
.debug-swatch-found { background: none; }
.debug-swatch-link { border: 0; box-shadow: inset 0 -1.5px 0 var(--kind); }
.debug-swatch-guess { border: 1px dashed var(--kind); }
.debug-swatch-tag {
  border: 0;
  border-radius: 2px;
  background: var(--ink-faint);
  color: var(--card);
  font: 600 8px/10px var(--font-ui);
  text-align: center;
}
.debug-legend .debug-legend-kind,
.debug-legend .debug-legend-kind:hover:not(:disabled) {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 0;
  padding: 3px 6px;
  border: 0;
  border-radius: 6px;
  background: none;
  box-shadow: none;
  color: var(--ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.debug-legend .debug-legend-kind:hover:not(:disabled) { background: var(--paper-sunken); }
.debug-legend-kind:focus-visible, .debug-legend-close:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }
.debug-legend .debug-legend-kind[aria-pressed='false'] { color: var(--ink-faint); text-decoration: line-through; }
.debug-legend-kind[aria-pressed='false'] .debug-swatch { opacity: 0.3; }
.debug-legend-name { flex: 1; }
.debug-legend-count { flex: none; color: var(--ink-faint); font-variant-numeric: tabular-nums; text-decoration: none; }
.debug-legend-under {
  margin: 4px 0 0;
  padding: 6px 6px 2px;
  border-top: 1px solid var(--line);
  min-height: 2.7em;
  max-height: 5.4em;
  overflow: hidden;
  color: var(--ink-faint);
  overflow-wrap: anywhere;
}
@media (max-width: 560px) {
  .debug-legend { left: 8px; right: 8px; bottom: 8px; width: auto; }
}

/* A citation marker in the text. Nothing is drawn over the page until the
   user is near it: the PDF already shows "[12]", and a box around every
   one of them would be a rash across the paper. */
.cite-layer { position: absolute; inset: 0; pointer-events: none; z-index: 3; }
/* A citation's pieces, where it breaks over a line: placed by the layer,
   lit together. */
.cite-group { display: contents; }

.cite {
  position: absolute;
  padding: 0;
  border-radius: 2px;
  /* Pointer clicks are delegated from the page by coordinates so this box
     never breaks a text selection dragged across a citation. It remains a
     real button for keyboard focus and activation. */
  pointer-events: none;
  transition: background 0.12s ease, box-shadow 0.12s ease;
}

/* The highlight has to be translucent, not merely pale: this layer is
   drawn over the page, so an opaque wash — however light — would hide the
   very "[12]" the user is pointing at. */
.cite.hovered,
.cite:focus-visible, .cite:hover:not(:disabled),
.cite-group:has(.cite:focus-visible) > .cite {
  background: rgba(var(--accent-rgb), 0.14);
  box-shadow: 0 0 0 2px rgba(var(--accent-rgb), 0.14);
  outline: none;
}

.cite.open {
  background: rgba(var(--accent-rgb), 0.16);
  box-shadow: 0 0 0 2px rgba(var(--accent-rgb), 0.16), inset 0 -2px 0 var(--accent);
}

/* Matched by counting rather than by the analyzer, so it is marked as the
   guess it is — a dotted underline instead of a solid one. */
.cite.guessed.open {
  box-shadow: 0 0 0 2px var(--accent-soft);
  border-bottom: 1px dotted var(--accent);
}

/* Where stepping through the places a work is cited has got to: lit as an
   open citation is, with one pulse so the eye finds it on the page. */
.cite-occurrence {
  position: absolute;
  border-radius: 2px;
  pointer-events: none;
  background: rgba(var(--accent-rgb), 0.16);
  box-shadow: 0 0 0 2px rgba(var(--accent-rgb), 0.16), inset 0 -2px 0 var(--accent);
  animation: cite-occurrence-pulse 0.7s ease-out 1;
}
@keyframes cite-occurrence-pulse {
  from { box-shadow: 0 0 0 9px rgba(var(--accent-rgb), 0.28), inset 0 -2px 0 var(--accent); }
}
@media (prefers-reduced-motion: reduce) {
  .cite-occurrence { animation: none; }
}

/* Back from a followed link: a ripple run backwards, one wide ring closing
   in on the spot the link was pressed at, so the eye is led to the line it
   left. Wide enough to be caught from anywhere on the page, and darkest as
   it arrives. */
.link-ripple {
  position: absolute;
  width: 0;
  height: 0;
  pointer-events: none;
  animation: link-ripple-life 1.5s linear 1 both;
}
.link-ripple::before {
  content: '';
  position: absolute;
  left: -130px;
  top: -130px;
  width: 260px;
  height: 260px;
  box-sizing: border-box;
  border-radius: 50%;
  /* Drawn thick, since the line thins as the ring closes. */
  border: 5px solid var(--accent);
  background: rgba(var(--accent-rgb), 0.2);
  opacity: 0;
  animation: link-ripple-ring 1.5s cubic-bezier(0.2, 0.55, 0.35, 1) 1 both;
}
/* There at its widest from the first frame and already closing: a ring that
   faded in while it had barely begun to move read as one growing first. */
@keyframes link-ripple-ring {
  0% { opacity: 1; transform: scale(1); }
  80% { opacity: 1; }
  100% { opacity: 0; transform: scale(0.1); }
}
/* The span's own clock: it ends when the ring has, and the page takes
   the ripple away then. */
@keyframes link-ripple-life { from { visibility: visible; } to { visibility: visible; } }
/* Nothing travels for a reader who asked for less motion: one still ring
   that fades where it stands. A fade is not a movement, so it keeps its
   time against the rule that cuts every animation short (commonStyles.js). */
@media (prefers-reduced-motion: reduce) {
  .link-ripple { animation-duration: 1.5s !important; }
  .link-ripple::before {
    transform: scale(0.28);
    animation: link-ripple-still 1.5s ease-out 1 both;
    animation-duration: 1.5s !important;
  }
}
@keyframes link-ripple-still {
  0%, 35% { opacity: 1; }
  100% { opacity: 0; }
}

/* And where it began, for a reader who scrolls back by hand. */
.cite-start {
  position: absolute;
  border-radius: 2px;
  pointer-events: none;
  outline: 1.5px dashed var(--accent);
  outline-offset: 2px;
}

/* The pages framed while an exploration lasts: the one sign of it that is
   in view wherever the card has got to, and gone the moment it ends. */
.viewer-body.exploring::after {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 30;
  border: 2px solid var(--accent);
  pointer-events: none;
}

.ref-card {
  position: absolute;
  z-index: 20;
  padding: 14px 16px 12px;
  /* A starting cap, for the pass that measures the card. ReferenceCard
     then sets the real one from the room beside the marker. */
  max-height: 62vh;
  max-width: calc(100vw - 24px);
  overflow-y: auto;
  font-family: var(--font-ui);
  font-size: var(--fs-lg);
}

.ref-card-header {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 24px;
  margin: -2px 24px 8px 0;
}
.ref-range-nav {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 20px;
  margin: 0;
  color: var(--ink-faint);
  font-size: var(--fs-base);
}
.ref-range-nav button {
  width: 28px;
  height: 24px;
  padding: var(--cap-room, 0px) 0;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--paper);
  color: var(--ink);
}
.ref-range-nav button:hover:not(:disabled) { border-color: var(--accent); color: var(--accent); }
.ref-range-nav button:disabled { opacity: .35; cursor: default; }

.ref-looking { margin: 2px 0; color: var(--ink-faint); font-style: italic; }

.ref-title {
  overflow-wrap: anywhere;
  font-family: var(--font-serif);
  font-size: var(--fs-2xl);
  line-height: 1.35;
  margin: 0 22px 6px 0;
}

.ref-title a { color: var(--accent); text-decoration: none; }
.ref-title a:hover { text-decoration: underline; }

.ref-authors { margin: 0 0 2px; color: var(--ink-soft); font-size: var(--fs-base); }

.ref-where {
  margin: 0 0 8px;
  color: var(--ink-faint);
  font-size: var(--fs-base);
  display: flex;
  gap: 10px;
  align-items: baseline;
  flex-wrap: wrap;
}

.ref-cited {
  color: var(--gold-ink);
  background: var(--gold-soft);
  border: 1px solid var(--gold-line);
  border-radius: var(--radius-pill);
  padding: 0 8px;
  white-space: nowrap;
}

.ref-abstract {
  margin: 0;
  font-family: var(--font-serif);
  font-size: var(--fs-lg);
  line-height: 1.55;
  color: var(--ink-soft);
  display: -webkit-box;
  -webkit-line-clamp: 5;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.ref-abstract.full { display: block; overflow: visible; }

.ref-more { margin: 2px 0 0; padding: 0; }

.ref-links {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
  padding-top: 9px;
  border-top: 1px solid var(--line);
}

.ref-link {
  font-size: var(--fs-base);
  color: var(--accent);
  text-decoration: none;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  padding: 2px 9px;
}

.ref-link:hover { background: var(--accent-soft); }

/* The one ref-link that acts rather than goes somewhere is a button, dressed
   the same as its neighbours. */
/* The PDF link of a paper whose file is withheld: in its place, greyed. */
.ref-link.is-forbidden,
.ref-link.is-forbidden:hover {
  opacity: 0.45;
  cursor: not-allowed;
  text-decoration: none;
}

button.ref-link {
  font: inherit;
  font-size: var(--fs-base);
  background: none;
  cursor: pointer;
}

button.ref-link:disabled { cursor: default; opacity: 0.6; }

/* A paper Papol already holds is the one link worth leading with. */
.ref-link.here {
  color: var(--ink-inverse);
  background: var(--accent);
  border-color: var(--accent);
}

.ref-link.here:hover { background: var(--accent-strong); }

.ref-unmatched { margin: 0 22px 6px 0; color: var(--ink-soft); }

.ref-report {
  display: flex;
  justify-content: flex-end;
  margin-top: 8px;
}
.ref-report-button.link-button { font-size: var(--fs-base); color: var(--ink-faint); }
.ref-report-button.link-button:hover { color: var(--accent); }
.ref-links .ref-report-button { margin-left: auto; align-self: center; }

/* Where else the paper cites the work. At the foot, apart from the range
   nav in the header: that one is which work, this one is where. */
.ref-places {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid var(--line);
  color: var(--ink-soft);
  font-size: var(--fs-base);
}
.ref-places-row { display: flex; align-items: center; gap: 8px; min-height: 24px; }
.ref-places-what { flex: 1; }
.ref-places-what strong { color: var(--accent); font-weight: 600; }
.ref-places-nav { display: flex; gap: 6px; }
.ref-places-nav button {
  width: 28px;
  height: 24px;
  padding: var(--cap-room, 0px) 0;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--paper);
  color: var(--ink);
}
.ref-places-nav button:hover { border-color: var(--accent); color: var(--accent); }
/* Back to where the exploration began: the pill's chevron, and its word. */
.ref-places-nav .ref-places-home {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  width: auto;
  padding: 0 9px 0 6px;
  font: inherit;
}
.ref-places-home svg {
  width: 12px;
  height: 12px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

/* An exploration: the row becomes a strip, tinted to the card's edges. */
.ref-places.exploring {
  margin: 10px -16px -12px;
  padding: 8px 16px 10px;
  border-top-color: var(--accent);
  background: var(--accent-soft);
}

.ref-raw {
  margin: 0;
  overflow-wrap: anywhere;
  font-family: var(--font-serif);
  font-size: var(--fs-lg);
  line-height: 1.5;
  color: var(--ink);
  background: var(--paper-sunken);
  border-left: 2px solid var(--line-strong);
  padding: 7px 10px;
}

.pin-layer { position: absolute; inset: 0; pointer-events: none; z-index: 3; }
/* The anchor in hand's bar stands over clips, as a clip's own bar does. */
.pin-layer:has(.anchor-bar) { z-index: 13; }


/* Under the eraser. The same lift a pointer gives it, and nothing else:
   an anchor about to be rubbed out is still that anchor, and recolouring
   it says something about it that is not true. */
.pin.going {
  transform: translate(-50%, -50%) scale(calc(var(--unzoom, 1) * 1.12));
}

/* ---------- Ink ---------- */

/* Over the page and under the pins: an annotation belongs to the paper, a pin is
   a control sitting on top of it. Never in the way of a pointer — the
   surface below is what listens. */
.ink-layer {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  /* The layer itself lets everything through; only .ink-grab inside it
     listens, and only while the arrow is in hand. */
  pointer-events: none;
  z-index: 3;
  /* Animals may stand in the gray gutter between sheets. Ink paths remain
     page-normalized and never use coordinates outside the viewBox. */
  overflow: visible;
}

/* A cow is taken hold of anywhere on it. */
.cow-grab { pointer-events: bounding-box; cursor: grab; }
.ink-layer .cow.going { opacity: 0.55; }

/* The handle on a stroke. pointer-events: stroke means only the line
   itself listens, so the page around it still selects as text. */
.ink-grab {
  pointer-events: stroke;
  cursor: grab;
}

/* A pointer that is already selecting words keeps selecting them across
   ink: the handles stand aside until it lets go (selectionEnd.js). */
.selecting-text .ink-layer :is(.ink-grab, .cow-grab) { pointer-events: none; }

.ink-layer g.carrying { cursor: grabbing; opacity: 0.85; }
.ink-layer g.carrying .ink-grab { cursor: grabbing; }

/* With a tool in hand, this covers the page above the text layer, so a
   drag lays ink instead of selecting words. It does not exist while the
   user is holding the arrow, and reading is then exactly as it was. */
.ink-surface {
  position: absolute;
  inset: 0;
  z-index: 5;
  touch-action: none;
  -webkit-user-select: none;
  user-select: none;
}

/* The brush has no cursor image: its annotation is drawn on the page itself, at
   the ink's own size, which a cursor cannot be past about 128px. */
.ink-surface.tool-brush { cursor: none; }
.ink-surface.tool-clipper { cursor: crosshair; }

.clipper-overlay {
  position: absolute;
  inset: 0;
  overflow: hidden;
  background: rgba(40, 45, 52, .48);
  pointer-events: none;
}
.clipper-overlay.selecting { background: transparent; }
.clip-window {
  position: absolute;
  display: none;
  border: 2px solid var(--accent);
  background: transparent;
  box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.8) inset;
}
.clipper-overlay.selecting .clip-window {
  box-shadow:
    0 0 0 1px rgba(255, 255, 255, 0.8) inset,
    0 0 0 9999px rgba(40, 45, 52, .48);
}
.clip-guide {
  position: absolute;
  z-index: 1;
  background: rgba(255, 255, 255, .9);
  box-shadow: 0 0 0 1px rgba(var(--accent-rgb), .48);
}
.clip-guide.vertical { top: 0; bottom: 0; width: 1px; display: none; }
.clip-guide.horizontal { left: 0; right: 0; height: 1px; display: none; }
.clip-window,
.clip-guide { pointer-events: none; }

.paper-clip {
  position: absolute;
  z-index: 12;
  /* No least size here: a clip is a share of its page, so it shrinks with
     the page as the reader zooms out and keeps its shape. Resizing has its
     own least size (clipResize.js). */
  display: flex;
  flex-direction: column;
  overflow: visible;
  background: var(--card);
  border: 1px solid var(--line-strong);
  border-radius: 5px;
  box-shadow: 0 5px 18px rgba(var(--shade-rgb), 0.28);
  touch-action: none;
  cursor: grab;
  user-select: none;
}

.paper-clip:active { cursor: grabbing; }
/* The telescope: a rule brought to its mention, looked at, not moved, and no
   bigger than the rule is printed. */
.paper-clip.telescope { z-index: 20; cursor: pointer; }
.paper-clip.telescope:active { cursor: pointer; }
/* Where more than one rule goes by the name, each is tagged with its page,
   on a tab over its top edge. */
/* The tab and its rule are one piece: the tab stands on the rule's square
   top-left corner, over the stretch of its top edge it covers. */
.paper-clip.telescope.tagged { border-top-left-radius: 0; }
.telescope-tag {
  position: absolute;
  z-index: 1;
  bottom: calc(100% - 1px);
  left: -1px;
  padding: 2px 7px;
  background: var(--card);
  border: 1px solid var(--line-strong);
  border-bottom: none;
  border-radius: 5px 5px 0 0;
  font: 12px/1.2 var(--font-ui);
  color: var(--ink-soft);
  white-space: nowrap;
}
.telescope-tag::after {
  /* The inner corner where the tab's side turns into the rule's top edge,
     rounded as the outer ones are: the edge drawn as a quarter circle,
     the card filled in under it. */
  content: '';
  position: absolute;
  left: calc(100% - 1px);
  bottom: 0;
  width: 6px;
  height: 7px;
  background: radial-gradient(circle at 100% 0, transparent 4.5px, var(--line-strong) 5px, var(--line-strong) 5.5px, var(--card) 6px);
}
.paper-clip.selected {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px rgba(var(--accent-rgb), .2), 0 5px 18px rgba(var(--shade-rgb), 0.28);
}
.clip-canvas {
  display: block;
  width: 100%;
  min-height: 0;
  flex: 1;
  border-radius: 4px;
}
.clip-resize {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 18px;
  height: 18px;
  cursor: nwse-resize;
  background: linear-gradient(135deg, transparent 52%, rgba(var(--accent-rgb), .65) 54%, rgba(var(--accent-rgb), .65) 62%, transparent 64%, transparent 72%, rgba(var(--accent-rgb), .65) 74%, rgba(var(--accent-rgb), .65) 82%, transparent 84%);
}

/* The other cursors are drawn rather than named, so the pointer is the
   tool: each has its hotspot at the end that touches the page. The brush's is not here —
   it is the width and colour of the ink it will lay down, which depends on
   the zoom, so PdfPage draws it. */

.ink-surface.tool-eraser {
  cursor: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24'%3E%3Crect x='4' y='11' width='15' height='9' rx='2' transform='rotate(-40 4 11)' fill='%23f5f6f8' stroke='%232b4a6f' stroke-width='1.6'/%3E%3C/svg%3E") 5 19, cell;
}

/* Holding an anchor: the pointer is the annotation it will leave, with its point
   at the hotspot so it lands where it looks like it will. */
.ink-surface.tool-anchor {
  cursor: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='26' height='26'%3E%3Cg stroke='%23ffffff' stroke-width='3.4' fill='none'%3E%3Ccircle cx='13' cy='5.6' r='2.6'/%3E%3Cpath d='M13 8.4v13M8 12.4h10M6.6 16.4a7 7 0 0 0 12.8 0'/%3E%3C/g%3E%3Cg stroke='%232b4a6f' stroke-width='1.9' fill='none' stroke-linecap='round'%3E%3Ccircle cx='13' cy='5.6' r='2.6'/%3E%3Cpath d='M13 8.4v13M8 12.4h10M6.6 16.4a7 7 0 0 0 12.8 0'/%3E%3C/g%3E%3C/svg%3E") 13 4, copy;
}

.pin {
  position: absolute;
  /* Centred on the spot it annotations. It used to hang from its ring, which put
     the drawing below the point and the point above the drawing — fine
     while a pin was only ever read, and wrong the moment one is aimed,
     dragged and rubbed out. */
  /* While a zoom stretches the page, --unzoom scales the pin back, so it
     keeps its size through the gesture as it does after it. */
  transform: translate(-50%, -50%) scale(var(--unzoom, 1));
  pointer-events: auto;
  width: 30px;
  height: 30px;
  padding: 0;
  color: var(--accent);
  cursor: grab;
  touch-action: none;
  /* Its size never eases: a zoom changes --unzoom every frame. */
  transition: color var(--motion-fast) var(--ease-out);
}

.pin svg { display: block; width: 100%; height: 100%; }

/* No lift on hover. The anchor in your hand is drawn at the size the pin
   will be, and the pin lands under the pointer — so growing it by a tenth
   the moment it arrived made the annotation disagree with the cursor that had
   just promised it. The pointer already turns to a grab over a pin, which
   says the same thing without resizing the annotation. */
.pin:hover:not(:disabled) {
  border: none;
  background: none;
}

/* Never a box. An anchor is an annotation on a page, not a control on a form, and
   a focus ring drawn around one reads as a selection the user did not
   make — which is exactly what it looked like after clicking one and then
   picking up another tool. Keyboard focus still shows, as the same lift a
   pointer gives it, so it is findable without being boxed. */
.pin:focus { outline: none; }

.pin:focus-visible {
  outline: none;
  transform: translate(-50%, -50%) scale(calc(var(--unzoom, 1) * 1.12));
}

/* The anchor in hand: the one whose pin was clicked, whose dig is open,
   and which Delete would take away. No ring around it: the glyph itself
   is picked out, drawn in the deeper accent and at the lift keyboard
   focus gives, so the pin is still that pin, only highlighted. */
.pin.active {
  opacity: 1;
  color: var(--accent-strong);
  transform: translate(-50%, -50%) scale(calc(var(--unzoom, 1) * 1.15));
}
.pin.worn.active { color: color-mix(in srgb, var(--who) 80%, black); }
.pin:not(.active) { opacity: 0.9; }

.pin.dragging { cursor: grabbing; opacity: 0.85; }

/* Closing buttons of the cards that have them. */
.card-x {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 20px;
  height: 20px;
  font-size: var(--fs-lg);
  transition: opacity 120ms ease, background 120ms ease, color 120ms ease;
}

.card-x:hover:not(:disabled) {
  border: none;
  background: var(--red-soft);
  color: var(--red);
}

/* ---------- Narrower windows ---------- */

@media (max-width: 860px) {
  .pages { padding: 12px; }
  .search-pop { position: fixed; left: 12px; right: 12px; top: 64px; width: auto; }
  .search-pop input { flex: 1; width: auto; }
}

/* A phone. The viewer is for reading and finding one's way: the bar holds
   the house and the sections' names (see SectionStrip, which the Navigator
   draws instead of the bar under this width) and nothing else. The tools
   and the paper's menu are put away — painting a paper and reading about
   it are desk work, and on a touch screen the tools stood in an open row
   that, with the menu, took a line of its own. The paddings tighten. */
@media ${PHONE} {
  .viewer-bar { gap: 8px; padding: 8px 12px; }
  .pdf-search { margin-left: -8px; }
  .viewer-bar .bar-link { padding: 6px 9px; }
  .search-pop { left: 8px; right: 8px; }
  .viewer-bar .tools,
  .viewer-bar .paper-menu { display: none; }
}

/* A figure's or a table's tick over the map is a speck: wherever there is
   a finger it is pressed over the lane's height and a little to either
   side (any-pointer: an iPad with a trackpad is still touched). */
@media (any-pointer: coarse) {
  .navigator-sub { overflow: visible; }
  .navigator-sub::after { content: ''; position: absolute; inset: -8px -5px 0; }
}

/* A touch screen has no hover, so anything that was only revealed by one
   is simply there, and the small annotations are given a finger's worth of
   room. */
@media (hover: none) {
  /* No hover to open the rack with, so it is never closed: the tools stand
     in a row across the bar, as they always did, and take their own room
     back from the map. */
  .tools { position: static; width: auto; height: auto; }
  .tools .tools-rack {
    position: static;
    flex-direction: row;
    padding: 0;
    border-color: transparent;
    background: none;
    box-shadow: none;
  }
  /* Nothing is ever hidden here, so nothing has to be lifted to the front
     of the row to be found: the palette keeps its printed order. */
  .tools .tool-slot { display: flex; }
  .tools .tool-slot.held { order: 0; }
  .card-x { width: 26px; height: 26px; }
  /* The notch is pressed, not rested on, so it is a finger's size. */
  .bar-dock.away .bar-notch,
  .bar-dock.away .bar-notch:hover:not(:disabled) { width: 88px; height: 22px; margin-left: -44px; border-radius: 0 0 12px 12px; }
}

/* Fingers and no pointer at all (hover: none alone is also a window
   with no mouse plugged in). */
@media (hover: none) and (pointer: coarse) {
  /* A tool's key is for a keyboard, and so is the pill's. */
  .viewer-bar .tool-key, .link-return kbd { display: none; }
  /* No keys to open search with: its button is in the bar, and the box's
     own are a finger's size. */
  .pdf-search { margin-left: 0; }
  .viewer-bar :is(.pdf-search-open, .viewer-undo) { display: inline-grid; flex: none; place-items: center; width: 36px; height: 32px; padding: 0; }
  /* A clip is moved once it is picked, and an anchor not by a finger at
     all: a finger that lands on one scrolls the paper, as anywhere else. */
  .paper-clip:not(.selected), .pin { touch-action: pan-x pan-y; }
  .search-pop button { min-width: 36px; min-height: 36px; }
}

`;
