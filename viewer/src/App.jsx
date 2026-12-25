import React, { Suspense, lazy, useEffect, useLayoutEffect, useCallback, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Progress, Working } from '../../shared/ui/Waiting.js';
import { formatBytes, formatProgressDetail, progressFraction } from '../../shared/waiting.js';
import { uploadProgressView } from '../../shared/api/files.js';
import { flushSync } from 'react-dom';
// The legacy build, not the modern one: the modern build calls JavaScript
// that WebKit does not have yet (Map.prototype.getOrInsertComputed), so it
// fails in Safari and in Papol macOS's macOS webview. The legacy build
// carries polyfills for exactly that, in the document and in the worker.
// pdf.js's own text-layer rules: the spans are laid out by CSS variables it
// sets on each one, so its stylesheet is part of the library, not decoration.
import 'pdfjs-dist/legacy/web/pdf_viewer.css';
import { documentWorker, pdfjsReady, pdfViewerReady } from './pdfRuntime.js';
import { downloadPdf } from './pdfDownload.js';
import {
  pdfHref, pdfLoadInput, getViewerPaperInfo, lookUpViewerReference,
  submitFeedback, listBoards, stageBoardExcerpt, stageBoardClip, takeNookNotice,
  getReader, keepNavMarks,
  betterWords,
} from './api';
import { NAV_SHOWN } from './navMarks';
import { identifierWithin } from '../../shared/identifiers.js';
import { printedInDocument } from '../../shared/printed.js';
import { anchorsIn, annotationKinds, clipsIn, inkIn } from './annotationKinds.js';
import { annotationDown, inMemberInk, marginLinesOf, memberInk, readingDigView, sortAnnotations, visitingAnchors, visitingDigAt, visitingInk, whoMarked, withProject } from './project.js';
import { getDig, listProjects } from '../../shared/api/projects.js';
import { listShelves, mayDownloadPdf, pdfFileName, savePdfBytes, updatePaper } from '../../shared/api/papers.js';
import Avatar from '../../shared/ui/Avatar.jsx';
import { Select } from '../../shared/ui/Select.jsx';
import ThingBar from './ThingBar.jsx';
import { selectionBarPlace } from './selectionBar.js';
import DigMargin, { MARGIN_GAP, MARGIN_WIDTH } from './DigMargin.jsx';
import {
  resolveSource, getToken, handoffOpenedFileToNookViewer, nookViewerHref,
  signedIn as signedInHere,
} from './source';
import { appPath, backendPath, stripAppBase } from './base';
import { paperName } from '../../shared/paperName.js';
import { IS_DESKTOP } from '../../shared/appEnvironment.js';
import {
  nativeDataActive,
  recordDiagnosticEvent, requestSignIn,
} from '../../shared/nativeData.js';
import { unexpectedDesktopErrorReport } from '../../shared/errorReport.js';
import { recordActivity } from '../../shared/activity.js';
import { placeFromPapol, rememberState, sendUserStateNow } from '../../shared/userState.js';
import { nextPlace, papolPlace, samePlace } from './readingPlace.js';
import { useModalDialog } from '../../shared/useModalDialog.js';
import { useDismiss } from '../../shared/useDismiss.js';
import ItemActions from '../../shared/ui/ItemActions.jsx';
import { pinRead, TalkGlyph } from '../../shared/ui/Talk.jsx';
import ActionGlyph from '../../shared/ui/ActionGlyph.jsx';
import FeedbackDialog from '../../shared/ui/FeedbackDialog.jsx';
import { hydrateCredential } from '../../shared/credentials.js';
import { ANIMALS } from './animals';
import ReferenceCard from './ReferenceCard';
import ExperimentalBadge from '../../shared/ui/ExperimentalBadge.jsx';
import { citationProblemReport } from './citationReport.js';
import { citationOccurrences, placeAmong, readNamedReference, stillToLookUp } from './references';
import { fitsFloat, floatScroll, floatZoom, sectionScroll, sectionZoom } from './floatView.js';
import { KEPT_FLOAT, telescopeFrame } from './telescope.js';
import { definableTerm, definitionsIn, termKey, termSpot } from './definedTerms.js';
import { AidedPage } from './ReadingAids.jsx';
import { hasStory, storyPlaces } from './storyMap.js';
import { openCard, openNote, paperText } from './readingAids.js';
import DefinitionPicture from './DefinitionPicture.jsx';
import TermBoxer from './TermBoxer.jsx';
import { ToolGlyph } from './glyphs';
import { copySelectionSnapshot } from './selectionCopy.js';
import { citationAt, superscriptCitationIndexes } from './citationText.js';
import { STRIP_RATIO } from '../../shared/ink.js';
import { selectionRects, selectionStrokes } from './selectionInk';
import { createPlacedAnimal, randomViewportPlacements } from './animalPlacement';
import { createPdfFinder, firstResultFrom } from './pdfSearch';
import { ocrTextPages, withOcrText } from '../../shared/ocrText.js';
import { holdTexAccents, inTexFace, joinTexAccents, joinTexMarks, withTexText } from '../../shared/texText.js';
import { DOWNLOAD_FORBIDDEN, ORIGINAL, hasOcrWords, whichPdfCopy } from '../../shared/pdfCopy.js';
import { sheetIsUp } from '../../shared/confirmAction.js';
import { cleanExcerptText, wordsIn } from './excerptText';
import { spanType, withScripts } from './scriptText';
import { joinTextPieces, strokeBounds, pageCharacters, textUnderStrokes } from './paintText';
import { linkHistoryDirection } from './linkHistoryShortcut';
import { paperEdgeDirection } from './paperEdgeShortcut';
import { nearMarkedPlace } from './blankDoubleClick.js';
import { anchorKeyAction, isEditingTarget } from './anchorKeys';
import { pageAtLine } from './readingPage';
import { readSections } from './sections';
import { entryFields, printedCard, readPaper, READING, UNREAD } from './paperReading.js';
import ReturnPill from './ReturnPill';
import PaperDrop from './PaperDrop.jsx';
import Navigator from './Navigator';
import { DebugLegend } from './DebugLayer.jsx';
import { createValueStore } from './valueStore';
import { barHidden, subscribeBarHidden } from './barHidden.js';
import { pageRenderQueue } from './pageRenderQueue';
import {
  markViewerPerformance, observeViewerPerformanceMark, viewerOpeningTimings,
} from './performance.js';
import {
  DESKTOP, DOCUMENT_WINDOW, MAC, closeDesktopDocumentWindow, focusDesktopDeskWindow,
} from '../../shared/desktopShell';
import {
  FEATURE_STATES_TAKEN, LINK_CLIP_TIP, LINK_NAVIGATION_TIP, PROJECT_VIEW_TIP, PROJECT_VISIBILITY_TIP, RETURN_PILL_HIDDEN,
  isFeatureStateSet,
  isHintDue,
  setFeatureState,
} from '../../shared/featureStates';
import { useHintsKnown } from '../../shared/useHintsKnown.js';
import DesktopNav from '../../shared/ui/DesktopNav.jsx';
import DesktopSyncingStatus from '../../shared/ui/DesktopSyncingStatus.jsx';
import CompatibilityGate from '../../shared/ui/CompatibilityGate.jsx';
import MacHandoffBar from '../../shared/ui/MacHandoffBar.jsx';
import {
  DOWNLOAD_URL, attemptHandoff, handoffAddressAt, handoffCapableMac,
} from '../../shared/macHandoff.js';
import '../../shared/contextMenu.js';
import appLimits from '../../shared/appLimits.js';
import { clipsAcross, contentLanding, contentReach, contentShift } from './contentAcross.js';
import { FLOAT_HOLD } from './clipResize.js';
import { wheelScroll, wheelZoom } from '../../shared/wheelZoom.js';
import { TWO_FINGERS, watchTwoFingers } from './fingers.js';
import { touchOnly } from '../../shared/touchOnly.js';
import { PAGES_ZOOMED, createPinchScheduler, createZoomPageCache, easeAcross, easeSlack } from './pinchZoom.js';
import { showInNookTarget } from './nookOffer.js';
import PaperTitle from '../../shared/ui/PaperTitle.jsx';
import { plainTitle } from '../../shared/texTitle.js';

// A full page carries the canvas, text layer, annotations, clips, and animal
// renderer. None of that is needed to draw the real toolbar. Keep it out of
// the entry module, then start fetching it just after the browser has had a
// chance to paint the first React commit. By the time PDF.js has opened the
// document it is normally already here; if it is not, the same page shell
// remains in place until it is.
let pdfPageModule;
export const preloadPdfPage = () => {
  pdfPageModule ||= import('./PdfPage');
  return pdfPageModule;
};
const PdfPage = lazy(preloadPdfPage);

const MIN_SCALE = appLimits.viewer.zoom_min;
const MAX_SCALE = appLimits.viewer.zoom_max;
// How far down the window a link's destination is put: the upper middle.
const LINK_LANDING = 0.3;

const hasAnchor = (annotation) => annotation.anchor != null;

// What a press may land on without putting down the thing picked out: its
// bar, the dig card that bar opened, the margin line writing its dig, the
// question a removal asks, and the list a tag or a name is picked from
// while a dig is written, which is drawn over the page and not in the card.
const KEEPS_PICKED = '.thing-bar, .talk-card, .dig-margin-line, .dig-margin-fold, .papol-confirm-overlay, .mention-list';

// Preserve each unchanged page's array as annotation state changes. PdfPage
// uses shallow prop comparison, so rebuilding every bucket made a move on one
// page reconcile the overlays on every other annotated page too.
function usePageGroups(items, include = null) {
  const previousRef = useRef(new Map());
  return useMemo(() => {
    const next = new Map();
    for (const item of items) {
      if (include && !include(item)) continue;
      if (!next.has(item.page)) next.set(item.page, []);
      next.get(item.page).push(item);
    }
    for (const [page, members] of next) {
      const previous = previousRef.current.get(page);
      if (previous?.length === members.length
        && members.every((member, index) => Object.is(member, previous[index]))) {
        next.set(page, previous);
      }
    }
    previousRef.current = next;
    return next;
  }, [items, include]);
}
// How wide a page is allowed to open. Fitting the window is right up to a
// point; past it a two-column paper on a large monitor is blown to a size
// nobody reads at. The user can still zoom past this — it only bounds
// the scale the viewer chooses on its own, and .page-skeleton is the same
// width so the shape shown while loading is the shape that arrives.
const FIT_MAX_WIDTH = appLimits.viewer.fit_width_max;
// The pages' padding on every side (`.pages` in styles.js).
const PAGES_PADDING = 24;
// Up to this wide the viewer is a phone's: digs open from their pins, with
// no margin beside the page.
const PHONE_WIDTH = 560;

// A page that fits inside the window leaves nothing to scroll sideways:
// the pages hold still across, centred, with no give at their edges, even
// when the room kept for the margin either side does not all fit. They
// only scroll sideways once a zoom makes a page wider than the window, or
// the page and the clips past its edges together are (`content`,
// contentAcross.js): a clip is then scrolled to as the page's own edge is.
function holdAcross(scroller, widest, content = widest) {
  if (widest > 0 && content <= scroller.clientWidth + 0.5) {
    scroller.dataset.fitsAcross = '';
    // The middle is the page's, reckoned from the padding it starts after
    // when the margin's room does not fit. The scroller's own width is no
    // guide: a clip hanging over the paper's edge adds to it.
    const middle = scroller.scrollWidth > scroller.clientWidth
      ? Math.max(0, (parseFloat(getComputedStyle(scroller).paddingLeft) || 0) - (scroller.clientWidth - widest) / 2)
      : 0;
    // Only when they have left it. Safari stops a glide the moment the
    // scroll is set, even to where it already is, and this is asked while
    // the reader scrolls: for every page made on the way, and frame by
    // frame beside a clip.
    if (Math.abs(scroller.scrollLeft - middle) >= 1) scroller.scrollLeft = middle;
  } else delete scroller.dataset.fitsAcross;
}
// Five colours, not a colour wheel. Ink goes over a printed page, so each
// has to be legible across black type — but they also have to be legible
// against *each other*, and Papol's own palette is a set of muted siblings
// that were hard to tell apart at the size of a swatch. These are brighter
// and further apart. Picked with 1 to 5 while the brush is in hand.
const INK_COLORS = [
  { hex: '#e0a020', name: 'Gold' },
  { hex: '#d92b1f', name: 'Red' },
  { hex: '#1668dc', name: 'Blue' },
  { hex: '#1f9d55', name: 'Green' },
  { hex: '#14161a', name: 'Ink' },
];

// Fractions of the page width, so a stroke keeps its weight at any zoom.
//
// Even steps apart. They used to double and then nearly treble — 2, 4, 8
// and 22 pixels on an ordinary page — so the last was as big as the other
// three together and the first two were hard to tell apart at all. Four
// weights only work as a scale if the rungs are the same distance up.
const INK_WIDTHS = [0.003, 0.009, 0.015, 0.021];

// Three, one of them solid. Anything less than solid lets the words
// underneath show through, which is what marking a line wants and what
// crossing one out does not.
const INK_OPACITIES = [
  { value: 1, name: 'Solid' },
  { value: 0.5, name: 'Half' },
  { value: 0.25, name: 'Faint' },
];
// What the brush is loaded with before anyone has said otherwise: red, as
// faint as it goes, the flat nib, and the heaviest weight — a broad wash of
// red over a paragraph that leaves every word of it readable, which is what
// marking a paper up mostly is.
const INK_COLOR = INK_COLORS[1].hex;
const INK_WIDTH = INK_WIDTHS[INK_WIDTHS.length - 1];
const INK_OPACITY = INK_OPACITIES[INK_OPACITIES.length - 1].value;
const INK_SHAPE = 'flat';

// The size row is drawn to fill its cell rather than to scale: the heaviest
// weight spans the button and the rest are its true fractions, so the four
// read as a ramp instead of as four specks at the bottom of the range. What
// is being chosen there is which of four, and the brush on the page is what
// says how big that is in pixels.
const SAMPLE_MAX = 24;

// Which tools keep a sheet of settings under them, so that reaching for one
// already in your hand opens it.
const SHEETS = new Set(['brush', 'cow']);

const sampleSize = (width) => {
  const tall = (width / INK_WIDTHS[INK_WIDTHS.length - 1]) * SAMPLE_MAX;
  return { tall, wide: Math.max(2, tall / STRIP_RATIO) };
};

// The nib. Flat is a chisel held upright — broad across the page, thin
// along it, so an annotation says which way the hand went. Round is the same
// weight in every direction, which is what a pen does.
const INK_SHAPES = [
  { id: 'flat', name: 'Flat' },
  { id: 'round', name: 'Round' },
];
// One array, so a page with no ink does not get a new one every render.
const EMPTY_INK = [];
const NO_TERMS = [];
// The Lounge, among the places a selection is sent to; the others are
// boards, named by their uuids.
const LOUNGE = 'lounge';
const NO_RESULTS = [];
const PAGE_PREVIEW_WIDTH = 320;
const PAGE_PREVIEW_QUALITY = 0.72;

// A file opened from Finder always begins at page one and carries no saved
// reading position. Keep the rest of the document as cheap geometry until
// page one is visible, then turn nearby shells into full PdfPages as the
// user approaches them. This avoids mounting every page's effects — and,
// in particular, avoids calling pdf.js getPage() for the whole document —
// on the opening frame.
// Whether the window has room for something beside the sheets.
// How wide an element is, kept as it changes.
function useWidth(ref) {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    let frame = null;
    const measure = () => setWidth((was) => {
      const next = el.clientWidth;
      return was === next ? was : next;
    });
    const scheduleMeasure = () => {
      if (frame == null) frame = requestAnimationFrame(() => {
        frame = null;
        measure();
      });
    };
    const observer = new ResizeObserver(scheduleMeasure);
    observer.observe(el);
    measure();
    return () => {
      observer.disconnect();
      if (frame != null) cancelAnimationFrame(frame);
    };
  }, [ref.current]); // eslint-disable-line react-hooks/exhaustive-deps
  return width;
}

// A dig's words as one plain line, as the Worker gives them.
// The words the paper's laid-out pages spell, for unwrapping an excerpt the
// way the paper spells them. Each text-layer run is read on its own, so a
// word cut at a line's end ("represen-") is never taken for a compound.
function paperWords(scroller) {
  const words = new Set();
  for (const span of scroller?.querySelectorAll('.textLayer > span') || []) wordsIn(span.textContent, words);
  return words;
}

// Selected or painted text as a reader means it: PDF line wrapping undone,
// hyphenated line breaks rejoined, paragraphs kept.
function excerptFromPaper(text, scroller) {
  // "≠" and "↦" are each two glyphs in TeX's fonts, one after the other.
  return joinTexMarks(cleanExcerptText(text, { knownWords: paperWords(scroller) }));
}

function plainExcerpt(text = '') {
  const flat = String(text).replace(/\[([^\]]*)\]\((?:[^()\s]|\([^()\s]*\))*\)/g, '$1').replace(/(\*\*|__|`|^\s*>\s?)/gm, '').replace(/\s+/g, ' ').trim();
  return flat.length > 180 ? `${flat.slice(0, 177).trimEnd()}…` : flat;
}

function LazyPageShell({ pageNumber, size, scale, previewUrl }) {
  return (
    <div
      className="pdf-page lazy-page"
      style={{
        width: size?.width ? size.width * scale : undefined,
        height: size?.height ? size.height * scale : undefined,
        backgroundImage: previewUrl ? `url(${JSON.stringify(previewUrl)})` : undefined,
        backgroundSize: '100% 100%',
      }}
      data-page={pageNumber}
      data-page-width={size?.width || undefined}
      data-page-height={size?.height || undefined}
      data-render-scale={scale}
      data-lazy-page=""
      aria-hidden="true"
    >
      <span className="page-number">{pageNumber}</span>
    </div>
  );
}

// What the user can be holding. The arrow is reading: text selects, and
// what is already on the page can be picked up and moved. The rest put
// something in their hand, and the page stops being selectable while they
// hold it.
// z x v c, in the order the tools sit in the bar: four keys under
// the hand that is not holding the mouse, so switching costs nothing in
// the middle of marking a paper up. Each carries a way to remember it, for
// the help sheet — a shortcut nobody can recall is a shortcut nobody uses,
// and "it is the third key along" is not something anyone recalls.
const TOOLS = [
  { id: 'arrow', key: 'z', badge: 'Z', label: 'Read', hint: 'Select text, drag anchors and ink about, and double-click bare paper to mark a place to come back to with [' },
  { id: 'clipper', key: 'x', badge: 'X', label: 'Clipper', hint: 'Draw a rectangle and keep a movable view of it on the paper' },
  { id: 'brush', key: 'v', badge: 'V', label: 'Brush', hint: 'Draw on the page' },
  { id: 'eraser', key: 'c', badge: 'C', label: 'Eraser', hint: 'Rub out ink, animals, and anchors with no dig' },
  { id: 'anchor', key: 'a', badge: 'A', label: 'Anchor', hint: 'Click the page to drop an anchor' },
  { id: 'cow', key: 'm', badge: 'M', label: 'Animal', hint: 'Put an animal on the page. It wanders, and is not kept' },
];

// Drop tools are one-shot: they are a thing you are holding until you put
// it down, and then the ordinary reading cursor comes back.
const DROP_TOOLS = new Set(['anchor', 'clipper']);
const ANNOTATION_TOOLS = new Set(['clipper', 'brush', 'eraser', 'anchor']);

// Keyed by the letter as typed, so a and A are two tools rather than one
// tool and a modifier — which also means caps lock picks the capital's.
const TOOL_KEYS = Object.fromEntries(TOOLS.map((t) => [t.key, t.id]));

const clampScale = (v) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, v));

// A picked stroke's bar stands this far clear of the pointer that picked
// it, and is at most twice this wide.
const INK_BAR_REACH = 10;
// With the bar put away, a mouse this close to the top of the window, in
// px, brings it back down.
const BAR_REACH = 28;
const INK_BAR_HALF = 84;

// A page should not rerender merely because App produced a fresh closure.
// The wrapper stays stable while always invoking the newest implementation,
// which lets memoized PdfPages respond only to data that actually changed.
function useEvent(handler) {
  const ref = useRef(handler);
  ref.current = handler;
  return useMemo(() => (...args) => ref.current(...args), []);
}

// Native commands reject with a bare string rather than an Error.
const messageOf = (failure) => String(failure?.message ?? failure);

// The wait while an opened file is added to the nook: a bar over the
// upload of its bytes to Papol while storeFile reports one, the spinner
// before that and for the reading and the rows that follow.
function NookAddingWait({ progress }) {
  const view = uploadProgressView(progress);
  if (!view || view.fraction >= 1) return <Working label="Adding to nook…" />;
  return <Progress fraction={view.fraction} label="Adding to nook" detail={view.detail} />;
}

function numberParam(name) {
  const v = new URLSearchParams(window.location.search).get(name);
  return v && /^\d+$/.test(v) ? v : null;
}

function fractionParam(name) {
  const value = Number(new URLSearchParams(window.location.search).get(name));
  return Number.isFinite(value) && value >= 0 && value <= 1 ? value : null;
}

function selectionParam() {
  const encoded = new URLSearchParams(window.location.search).get('mark');
  if (!encoded) return [];
  try {
    const rows = JSON.parse(atob(encoded));
    if (!Array.isArray(rows) || rows.length > 100) return [];
    return rows.map(([page, x1, x2, y, width]) => ({
      page, width, shape: 'flat', points: [{ x: x1, y }, { x: x2, y }],
    })).filter((stroke) => (
      Number.isInteger(stroke.page) && stroke.page > 0 &&
      Number.isFinite(stroke.width) && stroke.width > 0 &&
      stroke.points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y))
    ));
  } catch {
    return [];
  }
}

function boundingBoxParam() {
  const encoded = new URLSearchParams(window.location.search).get('box');
  if (!encoded) return null;
  try {
    const [page, x, y, w, h] = JSON.parse(atob(encoded));
    if (!Number.isInteger(page) || page < 1 || [x, y, w, h].some((value) => !Number.isFinite(value)) ||
        x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > 1.001 || y + h > 1.001) return null;
    return { page, x, y, w, h };
  } catch {
    return null;
  }
}

function selectedTextWithoutPdfCitations(range, scroller) {
  if (!range || range.collapsed || !scroller) return '';
  const citationBoxes = [...scroller.querySelectorAll('.cite')]
    .map((citation) => citation.getBoundingClientRect())
    .filter((box) => box.width > 0 && box.height > 0);
  const spans = [];
  const characters = [];

  for (const span of scroller.querySelectorAll('.textLayer > span')) {
    const node = span.firstChild;
    if (!node || node.nodeType !== Node.TEXT_NODE) continue;
    try {
      if (!range.intersectsNode(node)) continue;
    } catch {
      continue;
    }
    const start = node === range.startContainer ? range.startOffset : 0;
    const end = node === range.endContainer ? range.endOffset : node.length;
    if (end <= start) continue;
    const selectedRange = document.createRange();
    selectedRange.setStart(node, start);
    selectedRange.setEnd(node, end);
    const pieceBox = selectedRange.getBoundingClientRect();
    selectedRange.detach();
    const selectedCharacters = [];
    for (let offset = start; offset < end; offset += 1) {
      const characterRange = document.createRange();
      characterRange.setStart(node, offset);
      characterRange.setEnd(node, offset + 1);
      const boxes = [...characterRange.getClientRects()];
      characterRange.detach();
      const box = boxes[0];
      if (!box) continue;
      const character = {
        text: node.data[offset],
        box,
        citation: citationAt(box, citationBoxes),
      };
      selectedCharacters.push(character);
      characters.push(character);
    }
    spans.push({
      characters: selectedCharacters,
      box: pieceBox,
      span: span.getBoundingClientRect(),
      type: spanType.get(span),
      tex: span.getAttribute('data-tex'),
      face: span.getAttribute('data-tex-face'),
    });
  }

  const omitted = superscriptCitationIndexes(characters, citationBoxes);
  const pieces = spans.map(({ characters: spanCharacters, box, span, type, tex, face }) => {
    let text = spanCharacters
      .filter(({ citation }) => !omitted.has(citation))
      .map(({ text: character }) => character)
      .join('');
    // A blackboard "E" is on the page as a plain one (texText.js).
    if (face) text = inTexFace(text, face);
    // TeX sets an accent before its letter, and in a span before the
    // letter's: "Poincar´" and "e".
    return { text: tex ? holdTexAccents(text) : text, box, span, type, tex };
  }).filter(({ text }) => text);
  // "r" and a smaller, lower "2" are "r₂" (scriptText.js).
  return joinTexAccents(joinTextPieces(withScripts(pieces)));
}

function paperAuthors(authors) {
  return authors ? JSON.parse(authors) : [];
}

const paperDoiHref = (doi) => `https://doi.org/${doi}`;

function savedReadingView() {
  const pdf = new URLSearchParams(window.location.search).get('pdf');
  if (!pdf) return { key: null, paper: null, view: null };
  const paper = pdf.toLowerCase();
  const key = `papol_viewer_position_${paper}`;
  try {
    const view = JSON.parse(localStorage.getItem(key));
    if (
      Number.isInteger(view?.page) && view.page > 0 &&
      Number.isFinite(view?.x) && Number.isFinite(view?.y) &&
      (Number.isFinite(view?.scale) || view?.scale == null)
    ) return { key, paper, view };
  } catch {
    // A damaged preference is no reason not to open the paper.
  }
  return { key, paper, view: null };
}

export default function App() {
  // Decided from the URL once, and changed at most once more: a paper URL
  // for someone who turns out not to keep the paper opens it as a lean link.
  const [source, setSource] = useState(resolveSource);
  // Someone else's reading, opened by link. Everything on these pages was
  // put there by them: it can be read, followed and searched, and nothing
  // in the viewer may change it.
  const readOnly = Boolean(source?.readOnly);
  // Anchors, ink and clips are one interface underneath and three things to
  // draw. This is where the one becomes the three.
  const annotations = useMemo(() => annotationKinds(source?.annotations), [source]);
  // Whether an annotation this user makes would have somewhere to live. A
  // shared paper and a file opened from disk both read fully and hold
  // nothing yet, so the tools are offered and reaching for one asks for
  // the paper first.
  const annotationsNeedANook = Boolean(source?.annotationsRequireNook);
  // Read-only says the annotations already on the page are not this user's to
  // change. It says nothing about annotations they have not made yet — those are
  // a question for the nook. Only where both are true is the paper one
  // nobody can ever write on, and only then is an affordance worth
  // withholding rather than offering and asking.
  const neverAnnotatable = readOnly && !annotationsNeedANook;
  // What the bar offers. A paper nobody can write on keeps the arrow,
  // which is reading — text selects, citations open — and the menagerie,
  // whose animals are nobody's annotation: they wander and are never kept. Where
  // the annotations could be made once the paper is theirs, the whole bar stays:
  // a user should meet the tools, not an absence they have no way to
  // read.
  const availableTools = useMemo(
    // Under fingers alone the animal is left out: a toy, and the bar is
    // narrow there.
    () => TOOLS.filter((t) => !(neverAnnotatable && ANNOTATION_TOOLS.has(t.id)) && !(t.id === 'cow' && touchOnly())),
    [neverAnnotatable],
  );
  const immediatePdfPaper = useMemo(() => {
    if (source?.openedFile) return source.initialPaper;
    if (nativeDataActive() && source?.pdfHash) {
      return { sha256: source.pdfHash };
    }
    return null;
  }, [source]);
  // File-system viewers do not read or write state keyed to the PDF. Once a
  // paper is added to the nook, its canonical viewer may remember its place.
  const readingView = useRef(source?.openedFile
    ? { key: null, paper: null, view: null }
    : savedReadingView());
  // The place the reader was put at when the paper opened. Until they move
  // from it, a newer place from another device may still take them there.
  const openedPlace = useRef(null);
  // Papol's place arrived before the pages could show it: the restore runs
  // again for it.
  const [placeArrived, setPlaceArrived] = useState(0);
  const openingPage = Number(numberParam('page')) || readingView.current.view?.page || 1;
  const [firstPageReady, setFirstPageReady] = useState(false);
  const [firstPageInteractive, setFirstPageInteractive] = useState(false);
  const [materializedPages, setMaterializedPages] = useState(() => ({
    doc: null,
    pages: new Set([openingPage]),
  }));
  const [pagePreviews, setPagePreviews] = useState(() => ({
    doc: null,
    urls: new Map(),
  }));
  useLayoutEffect(() => {
    markViewerPerformance('shell-committed');
  }, []);

  // Optional native queries and analysis wait until a page is visible. The
  // same milestone starts diagnostic recording, after the measured path, so
  // neither kind of background work competes with opening the document.
  useEffect(() => {
    return observeViewerPerformanceMark('first-page-painted', () => {
      setFirstPageReady(true);
      if (DESKTOP && source?.openedFile) {
        for (const fields of viewerOpeningTimings(source.openingTimings)) {
          void recordDiagnosticEvent({
            component: 'viewer', event: 'local_pdf_open_timing', fields,
          });
        }
      }
    });
  }, [source]);
  useEffect(() => observeViewerPerformanceMark(
    'first-page-text-ready',
    () => setFirstPageInteractive(true)
  ), []);

  // A link to one anchor, ?anchor=<uuid>: the reading goes to its place.
  const wantedAnchorUuid = new URLSearchParams(window.location.search).get('anchor');
  // A project's link to a dig on an annotation, ?annotation=<uuid>&dig=<uuid>:
  // the annotation, whichever kind, picked out in the middle of the view
  // with that dig open beside it.
  const wantedAnnotationUuid = new URLSearchParams(window.location.search).get('annotation');
  const wantedDigUuid = new URLSearchParams(window.location.search).get('dig');
  const [landing, setLanding] = useState(null);
  // A friend's dig on their ink or their anchor, opened from the paper's
  // jacket (?page=&y=&dig=<uuid>, no annotation: the mark is not the
  // reader's): that ink, or a pin at that anchor, is drawn on its page for
  // this visit, and is on none of the reader's lists (visitingInk,
  // visitingAnchors). The dig stands open beside it, until a press
  // elsewhere puts it away (visitingDigAt).
  const [visitInk, setVisitInk] = useState(EMPTY_INK);
  const [visitAnchors, setVisitAnchors] = useState(EMPTY_INK);
  const [visitDig, setVisitDig] = useState(null);
  const closeVisitDig = useCallback(() => setVisitDig(null), []);
  useEffect(() => {
    if (!wantedDigUuid || wantedAnnotationUuid) return undefined;
    let gone = false;
    getDig(wantedDigUuid)
      .then((dig) => {
        if (gone) return;
        setVisitInk(visitingInk(dig));
        setVisitAnchors(visitingAnchors(dig));
        const at = visitingDigAt(dig);
        setVisitDig(at ? { ...at, dig } : null);
      })
      .catch(() => {});
    return () => { gone = true; };
  }, [wantedDigUuid, wantedAnnotationUuid]);
  // Whether the dig margin takes room beside the sheets, which the fitted
  // zoom has to leave for it.
  // The margin's open line: { key, dig, writing } (DigMargin.jsx).
  const [marginOpen, setMarginOpen] = useState(null);
  const wantedPage = numberParam('page');
  const wantedY = fractionParam('y');
  const wantedSelection = useMemo(selectionParam, []);
  const wantedBox = useMemo(boundingBoxParam, []);
  const wantedSelectionByPage = useMemo(() => {
    const byPage = new Map();
    wantedSelection.forEach((stroke) => {
      byPage.set(stroke.page, [...(byPage.get(stroke.page) || []), stroke]);
    });
    return byPage;
  }, [wantedSelection]);
  const [paper, setPaper] = useState(null);
  const [doc, setDoc] = useState(null);
  // The bar put away under its gear (barHidden.js), a notch left in its
  // place. A pointer brings the bar back by coming near the window's top
  // edge anywhere along it (`barNear`), and keeps it by resting on it, which
  // the styles see to alone; `barPeek` is for a finger or a key, which press
  // the notch and have the bar stay until something outside it is pressed.
  const barAway = useSyncExternalStore(subscribeBarHidden, barHidden, () => false);
  const [barPeek, setBarPeek] = useState(false);
  const [barNear, setBarNear] = useState(false);
  const barDockRef = useRef(null);
  useEffect(() => {
    if (!barAway) setBarPeek(false);
  }, [barAway]);
  useEffect(() => {
    if (!barAway) return undefined;
    // A mouse only: a finger put down near the top is reading, not asking.
    const moved = (event) => {
      if (event.pointerType !== 'mouse') return;
      const top = barDockRef.current?.getBoundingClientRect().top ?? 0;
      setBarNear(event.clientY - top <= BAR_REACH);
    };
    const left = () => setBarNear(false);
    window.addEventListener('pointermove', moved, { passive: true });
    document.documentElement.addEventListener('pointerleave', left);
    return () => {
      window.removeEventListener('pointermove', moved);
      document.documentElement.removeEventListener('pointerleave', left);
      setBarNear(false);
    };
  }, [barAway]);
  useEffect(() => {
    if (!barPeek) return undefined;
    const away = (event) => {
      if (!barDockRef.current?.contains(event.target)) setBarPeek(false);
    };
    document.addEventListener('pointerdown', away, true);
    return () => document.removeEventListener('pointerdown', away, true);
  }, [barPeek]);
  // Page 1 is already read to choose the initial zoom. Its unscaled size is
  // also a reliable shell for the rest of a normally uniform document, so
  // pages do not mount at zero height and then shove one another down while
  // their individual metadata promises resolve.
  const [defaultPageSize, setDefaultPageSize] = useState(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  // pdf.js's find controller for the open document, made when search is
  // first opened, with what it has found for the current query.
  const [searchFinder, setSearchFinder] = useState(null);
  const [searchResults, setSearchResults] = useState(NO_RESULTS);
  const [searchIndexing, setSearchIndexing] = useState(false);
  const [activeSearchResult, setActiveSearchResult] = useState(0);
  const [searchWrap, setSearchWrap] = useState(null);
  // The paper's own headings, which the Navigator draws across the bar.
  const [sections, setSections] = useState([]);
  // How far the paper has been read, 0 to 1, while its pages are read for
  // its references, links and headings (paperReading.js); null otherwise.
  const [paperReading, setPaperReading] = useState(null);
  // What the Navigator marks over its strip: the reader's choice, kept on
  // their account, or the default set for someone reading by link. Only an
  // account has somewhere to keep a choice, so only an account gets the
  // gear (`navChoosable`).
  const [navKinds, setNavKinds] = useState(NAV_SHOWN);
  const [navChoosable, setNavChoosable] = useState(false);
  // Debug mode (debugMode.js) is a tool for tuning the analyzer, so the
  // gear offers it to an admin and to nobody else.
  const [debugOffered, setDebugOffered] = useState(false);
  useEffect(() => {
    if (!signedInHere()) return undefined;
    let gone = false;
    getReader()
      .then((me) => {
        if (gone || !me) return;
        if (Array.isArray(me.nav_marks)) setNavKinds(me.nav_marks);
        setNavChoosable(true);
        setDebugOffered(Boolean(me.is_admin));
      })
      .catch(() => {});
    return () => { gone = true; };
  }, []);
  const chooseNavKinds = useCallback((kinds) => {
    setNavKinds(kinds);
    // Shown at once and kept on the account; where the account cannot be
    // reached, the choice holds for this window.
    keepNavMarks(kinds).catch(() => {});
  }, []);
  const searchWrapId = useRef(0);
  const searchInputRef = useRef(null);
  // Where the current search began: { page, y }, set when its first letter
  // is typed.
  const searchOriginRef = useRef(null);
  const paperMenuRef = useRef(null);
  const learnLinkTipRef = useRef(null);
  // How much of the PDF has arrived, while it has not: null until the
  // first progress event, since a bar at 0% before the request has even
  // answered reads as stalled rather than as "not yet known".
  const [pdfProgress, setPdfProgress] = useState(null);
  const [pdfSyncing, setPdfSyncing] = useState(false);
  // A quick open should feel immediate, not flash a modal-looking card for a
  // fraction of a second. Local files keep the stable page-shaped skeleton;
  // detailed progress is reserved for slower downloads.
  const [showPdfLoading, setShowPdfLoading] = useState(false);
  const [anchors, setAnchors] = useState([]);
  const [error, setError] = useState(null);
  // Null until the page is measured: the document opens at the width of
  // the viewer, so nothing is drawn at a guessed scale first.
  const [scale, setScale] = useState(null);
  // Stay fitted through actual window resizes until the user picks a zoom.
  const chosenZoom = useRef(false);
  // What the pages are actually drawn at. It follows `scale` once the
  // user stops zooming, so a pinch costs a transform rather than a
  // re-render of every visible page.
  const [renderScale, setRenderScale] = useState(null);
  // Handed to the pages rather than the value itself, so that a new drawing
  // zoom reaches only the pages that follow it (see PdfPage).
  const renderScaleStore = useMemo(() => createValueStore(null), []);
  useLayoutEffect(() => {
    renderScaleStore.set(renderScale);
  }, [renderScale]);
  const [selectionPaint, setSelectionPaint] = useState(null);
  const selectionActionsRef = useRef(null);
  const selectionHighlightsByPage = useMemo(() => {
    const byPage = new Map();
    for (const stroke of selectionPaint?.strokes || []) {
      byPage.set(stroke.page, [...(byPage.get(stroke.page) || []), stroke]);
    }
    return byPage;
  }, [selectionPaint]);

  // The copy handler lives with the selection's own bookkeeping, further
  // down; this is how it reads the words of the selection now shown.
  const selectionPaintRef = useRef(null);
  selectionPaintRef.current = selectionPaint;
  // A finger's selection is left with the browser while its actions are up
  // (the selection effect, below). When they go, by one of them or by a
  // press elsewhere, it goes too; not while a finger is down on the words,
  // which is a new selection beginning.
  const fingerRange = useRef(false);
  const fingerDown = useRef(false);
  useEffect(() => {
    if (selectionPaint || !fingerRange.current || fingerDown.current) return;
    fingerRange.current = false;
    window.getSelection()?.removeAllRanges();
  }, [selectionPaint]);
  const [sendSelection, setSendSelection] = useState(null);
  const [sendBoards, setSendBoards] = useState([]);
  // Where a send goes: one of the reader's boards, by its uuid, or the
  // Lounge. Kept from the last send.
  const [sendTo, setSendTo] = useState('');
  // The board the sheet was set to when it was turned to the Lounge, so
  // that turning back to a board finds it again.
  const [sendBoardKept, setSendBoardKept] = useState('');
  const [sendBusy, setSendBusy] = useState(false);
  const [sendError, setSendError] = useState(null);
  const [sendComplete, setSendComplete] = useState(false);
  // The anchor in hand: the one whose pin was pressed.
  const [activeAnchorUuid, setActiveAnchorUuid] = useState(null);
  // It is put down by pressing anywhere that is not it — the page, the
  // bar, the gutter. Pins are left out: they pick and put down themselves,
  // and putting down here first would turn every second press on a pin
  // into a picking up.
  useDismiss(
    activeAnchorUuid != null,
    (event) => Boolean(event.target.closest?.(`.pin, .context-menu, ${KEEPS_PICKED}`)),
    () => setActiveAnchorUuid(null),
    { escape: false },
  );
  // The paper's bibliography, and where it is cited in the PDF. Null until
  // it has been asked for; `status` says whether it is worth waiting on.
  // What the user is holding. Remembered: someone marking
  // up a paper puts the brush down between sittings, not between pages.
  const [tool, setTool] = useState(() => {
    if (source?.annotationsRequireNook || source?.readOnly) return 'arrow';
    const kept = localStorage.getItem('papol_viewer_tool');
    return TOOLS.some((candidate) => candidate.id === kept) ? kept : 'arrow';
  });
  // Which animal the menagerie is set to. Remembered like the tool and the
  // ink: whoever put a cat on one paper is putting a cat on the next one.
  const [animal, setAnimal] = useState(() => {
    const kept = localStorage.getItem('papol_viewer_animal');
    return ANIMALS.some((a) => a.id === kept) ? kept : 'cow';
  });
  const [animalSpeed, setAnimalSpeed] = useState(() => {
    const n = Number(localStorage.getItem('papol_viewer_animal_speed'));
    return Number.isFinite(n) && n >= 0.4 && n <= 1.8 ? n : 1;
  });
  const [animalActivity, setAnimalActivity] = useState(() => {
    const n = Number(localStorage.getItem('papol_viewer_animal_activity'));
    return Number.isFinite(n) && n >= 0 && n <= 3 ? n : 1;
  });
  const [animalFollow, setAnimalFollow] = useState(() => {
    const kept = localStorage.getItem('papol_viewer_animal_follow');
    return kept == null ? true : kept === 'true';
  });

  // Their ink on this paper.
  const [ink, setInk] = useState([]);
  const [selectedInk, setSelectedInk] = useState(null);
  const [hoveredInk, setHoveredInk] = useState({ pages: new Set(), objects: EMPTY_INK });
  // Private views cut from this paper. Their source and placement use
  // page fractions, so they survive zoom and are restored with the paper.
  const [clips, setClips] = useState([]);
  const [selectedClipUuid, setSelectedClipUuid] = useState(null);
  // The telescope: a named rule shown at its mention while the name is under the pointer:
  // one at a time, looked at and let go of, never kept.
  const [telescope, setTelescope] = useState(null);
  // The project on, once it has answered (project.js): its name and
  // members, the reader among them, what the other members left on this
  // paper, and the digs open on any of it. Null while no project is on,
  // and again if the one in the URL will not open for this reader.
  const [projectView, setProjectView] = useState(null);
  // The reader's projects that hold this paper: the ones the bar offers.
  const [projectsHolding, setProjectsHolding] = useState([]);
  const [projectMenuOpen, setProjectMenuOpen] = useState(false);
  const projectSwitchRef = useRef(null);
  useDismiss(projectMenuOpen, projectSwitchRef, () => setProjectMenuOpen(false));
  const clipSaving = useRef(new Map());
  const [paperInfoOpen, setPaperInfoOpen] = useState(false);
  // 'idle' | 'trying' | 'missing': the info window's own way to Papol for Mac.
  const [macHandoffStep, setMacHandoffStep] = useState('idle');
  const [paperInfo, setPaperInfo] = useState(null);
  const [paperInfoError, setPaperInfoError] = useState(null);
  const [learnLinkNavigation, setLearnLinkNavigation] = useState(false);
  // The lesson that a link to a figure or a table can be kept as a clip:
  // where in the viewer's body it is shown, under the link pressed.
  const [learnLinkClip, setLearnLinkClip] = useState(null);
  const clipTipTold = useRef(false);
  // Who sees what you write with a project on, told beside the project pill
  // the first time a paper opens that way, until the reader dismisses it.
  // No hint is shown before it is known which this reader has answered.
  const hintsAreKnown = useHintsKnown();
  const [projectVisibilityTipAnswered, setProjectVisibilityTipDismissed] = useState(
    () => isFeatureStateSet(PROJECT_VISIBILITY_TIP));
  const projectVisibilityTipDismissed = projectVisibilityTipAnswered || !hintsAreKnown;
  // Dismiss hides it for this paper; with "Do not show again" ticked it
  // stays hidden on every paper after.
  const [projectVisibilityTipNever, setProjectVisibilityTipNever] = useState(false);
  const dismissProjectVisibilityTip = () => {
    if (projectVisibilityTipNever) setFeatureState(PROJECT_VISIBILITY_TIP, true);
    setProjectVisibilityTipDismissed(true);
  };
  // That the project pill switches whose view the pages show, said under it
  // the first time the reader opens, on their own, a paper one of their
  // projects holds: once for the reader, not once a paper. They have been
  // told once they dismiss the card or press the pill.
  const [projectViewTipTold, setProjectViewTipTold] = useState(() => isFeatureStateSet(PROJECT_VIEW_TIP));
  const tellProjectViewTip = () => {
    if (projectViewTipTold) return;
    setFeatureState(PROJECT_VIEW_TIP, true);
    setProjectViewTipTold(true);
  };
  const projectViewTipUp = hintsAreKnown && !projectViewTipTold && !projectView && projectsHolding.length > 0 && !projectMenuOpen;
  const [movingShelf, setMovingShelf] = useState(false);
  // The shelves of the other kind, offered once the reader asks to move:
  // null while not choosing.
  const [shelfChoices, setShelfChoices] = useState(null);
  const chooseOtherShelf = async () => {
    if (!projectView?.myShelf) return;
    const wantPublic = projectView.myShelf === 'private';
    setMovingShelf(true);
    try {
      const shelves = await listShelves();
      setShelfChoices(shelves.filter((shelf) => Boolean(shelf.is_public) === wantPublic));
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setMovingShelf(false);
    }
  };
  // Moves the reader's copy to the shelf chosen, whose kind decides
  // whether the project sees their digs and ink, unless they chose that
  // it reads their private shelves too.
  const moveToShelf = async (shelf) => {
    if (!paper?.sha256) return;
    setMovingShelf(true);
    try {
      await updatePaper(paper.sha256, { shelf_uuid: shelf.uuid });
      setProjectView((view) => (view ? { ...view, myShelf: shelf.is_public ? 'public' : 'private' } : view));
      setShelfChoices(null);
    } catch (failure) {
      setError(messageOf(failure));
    } finally {
      setMovingShelf(false);
    }
  };
  // A PDF opened from disk: adding it to a nook is the one step that needs
  // an account. idle | ask (sign in first?) | waiting (for the library
  // window's sign-in) | adding.
  const [nookStep, setNookStep] = useState('idle');
  // The upload of an opened file to Papol, as storeFile reports it, while
  // the paper is being added; null before the first event.
  const [nookProgress, setNookProgress] = useState(null);
  // Kept apart from the sign-in step so clicking away can hide the prompt
  // without cancelling a sign-in already under way in the Desk window.
  const [nookPromptOpen, setNookPromptOpen] = useState(false);
  // The invitation a visitor with no account sees when a link opens. Offered
  // once per opening; putting it away is final for this page.
  const [signInOffer, setSignInOffer] = useState(false);
  // This user's own copy of the paper in front of them, when they keep
  // one. What turns "add to nook" into "show in nook": the offer should be
  // the one they can still act on.
  const [nookCopy, setNookCopy] = useState(null);
  // Time with the paper open counts toward the reader's activity. A file
  // opened from disk is not announced to Papol, so it counts only once it
  // is a nook paper.
  const activitySubject = source?.openedFile && !nookCopy ? null : (paper?.sha256 ?? null);
  useEffect(() => recordActivity(activitySubject), [activitySubject]);
  const [returnPillHidden, setReturnPillHidden] = useState(() => isFeatureStateSet(RETURN_PILL_HIDDEN));
  // A tip dismissed on another device, heard of after this one opened, is
  // put away here too.
  useEffect(() => {
    const look = () => {
      if (isFeatureStateSet(PROJECT_VISIBILITY_TIP)) setProjectVisibilityTipDismissed(true);
      if (isFeatureStateSet(PROJECT_VIEW_TIP)) setProjectViewTipTold(true);
      setReturnPillHidden(isFeatureStateSet(RETURN_PILL_HIDDEN));
    };
    window.addEventListener(FEATURE_STATES_TAKEN, look);
    return () => window.removeEventListener(FEATURE_STATES_TAKEN, look);
  }, []);
  const [returnPillNotice, setReturnPillNotice] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackReportError, setFeedbackReportError] = useState(false);
  const [feedbackContent, setFeedbackContent] = useState('');
  const reportedPdfErrors = useRef(new Set());
  // A paper just added from an opened file, without the details the
  // reading would have given it, says why here, once (api.js).
  useEffect(() => {
    const notice = takeNookNotice();
    if (!notice) return;
    setError(notice.message);
    if (!notice.report) return;
    setFeedbackReportError(true);
    setFeedbackContent(notice.report);
    setFeedbackOpen(true);
  }, []);
  const sendDialogRef = useModalDialog(Boolean(sendSelection), () => closeSendSelection());
  // Cows. Nowhere near the server and gone on reload: they are not an annotation
  // on the paper, they are company.
  const [placedAnimals, setPlacedAnimals] = useState([]);
  const anchorsRef = useRef(anchors);
  const inkRef = useRef(ink);
  const animalsRef = useRef(placedAnimals);
  anchorsRef.current = anchors;
  inkRef.current = ink;
  animalsRef.current = placedAnimals;
  const nextAnimalId = useRef(0);
  // What the brush is loaded with. Remembered like the tool itself: someone
  // who annotations a paper up in red goes on doing it in red.
  const [inkColor, setInkColor] = useState(
    () => localStorage.getItem('papol_viewer_ink') || INK_COLOR
  );
  const [inkWidth, setInkWidth] = useState(() => {
    const kept = Number(localStorage.getItem('papol_viewer_ink_width'));
    return INK_WIDTHS.includes(kept) ? kept : INK_WIDTH;
  });
  // The little sheet under the brush. It exists only while the brush is
  // held, which is the point of it: this is not a setting about the viewer.
  const [inkOpacity, setInkOpacity] = useState(() => {
    const kept = Number(localStorage.getItem('papol_viewer_ink_opacity'));
    return INK_OPACITIES.some((o) => o.value === kept) ? kept : INK_OPACITY;
  });
  const [inkShape, setInkShape] = useState(
    () => localStorage.getItem('papol_viewer_ink_shape') || INK_SHAPE
  );
  // The sheet that is open, if any: 'brush', 'cow', or nothing. One at a
  // time, because it hangs off the tool it belongs to and only one tool is
  // ever in hand.
  const [sheet, setSheet] = useState(null);
  const brushOpen = sheet === 'brush';
  const promptToAddForAnnotations = async () => {
    if (!source?.annotationsRequireNook || nookStep === 'adding') return false;
    setTool('arrow');
    setSheet(null);
    await hydrateCredential();
    setNookStep(signedInHere() ? 'confirm' : 'ask');
    setNookPromptOpen(true);
    return true;
  };
  const tempInkUuid = useRef(0);
  const tempAnchorUuid = useRef(0);
  // Strokes already asked to go, so the eraser cannot ask twice.
  const erasing = useRef(new Set());
  // Strokes still being saved, by the temporary uuid they are wearing until
  // the server gives them a real one.
  const inkSaving = useRef(new Map());
  const history = useRef({ undo: [], redo: [], running: false });

  // Whether there is something to undo, for the button a touch screen has
  // in place of the keys.
  const [undoable, setUndoable] = useState(false);
  const remember = (command) => {
    if (history.current.running) return;
    history.current.undo.push(command);
    history.current.redo = [];
    setUndoable(true);
  };

  const runHistory = async (direction) => {
    const state = history.current;
    if (state.running) return;
    const from = direction === 'undo' ? state.undo : state.redo;
    const to = direction === 'undo' ? state.redo : state.undo;
    const command = from.pop();
    if (!command) return;
    state.running = true;
    try {
      await command[direction]();
      to.push(command);
    } catch (err) {
      from.push(command);
      setError(err.message || `Could not ${direction} that change.`);
    } finally {
      state.running = false;
      setUndoable(state.undo.length > 0);
    }
  };
  // Where the pointer last was over a page. A ref, not state: it changes
  // with every mouse move and nothing renders from it — it is read once,
  // when a key asks for an anchor where the user is looking.
  const hoverRef = useRef(null);
  // The tool that was in hand when an anchor was dropped, to be given back
  // when the user is done with the card the anchor opened.
  const toolBefore = useRef(null);
  const [analysis, setAnalysis] = useState(null);
  // A scan's pages as a better eye read them, { doc, pages, helpers }: the
  // text its pages are given to select and search (ocrText.js).
  const [ocrText, setOcrText] = useState(null);
  // The terms the reader defined in this paper (definedTerms.js): each a
  // link to its definition wherever it is printed. Papol keeps them; only a
  // paper the reader keeps has any.
  const [terms, setTerms] = useState(NO_TERMS);
  useEffect(() => {
    setTerms(NO_TERMS);
    if (!source?.terms) return undefined;
    let gone = false;
    source.terms.list()
      .then((list) => { if (!gone && list.length) setTerms(list); })
      .catch(() => {});
    return () => { gone = true; };
  }, [source]);
  // The paper's reading aids (readingAids.js): word glosses and context
  // cards, written once for the paper by Papol. `aids` is how they stand:
  // { status: 'ready', data } with them, 'pending' while they are written,
  // 'none' (with whether this reader may have them prepared, and why not)
  // or 'failed'.
  const [aids, setAids] = useState(null);
  const aidsAskRef = useRef(() => {});
  useEffect(() => {
    setAids(null);
    openCard.set(null);
    openNote.set(null);
    if (!source?.aids) return undefined;
    let gone = false;
    let timer = null;
    let tries = 0;
    const ask = async () => {
      let asked;
      try { asked = await source.aids.ask(); } catch { return; }
      if (gone) return;
      // Told "off", there are none and this reader may not have them
      // prepared (the admin chooses who may): the gear says so.
      if (asked?.status === 'ready') {
        try {
          const data = await source.aids.fetch(asked.url);
          if (!gone) setAids({ status: 'ready', data });
        } catch { /* None to show; the paper reads as it always has. */ }
        return;
      }
      setAids(asked);
      // Being written: asked after again, less and less often.
      if (asked?.status === 'pending' && tries < 60) {
        tries += 1;
        timer = window.setTimeout(ask, Math.min(20000, 4000 + tries * 1000));
      }
    };
    aidsAskRef.current = () => { tries = 0; window.clearTimeout(timer); ask(); };
    ask();
    return () => { gone = true; window.clearTimeout(timer); };
  }, [source]);
  const [aidsPreparing, setAidsPreparing] = useState(false);
  const prepareAids = async () => {
    if (!source?.aids || !doc || aidsPreparing) return;
    setAidsPreparing(true);
    try {
      const asked = await source.aids.prepare(await paperText(doc));
      setAids(asked);
      if (asked?.status === 'pending' || asked?.status === 'ready') aidsAskRef.current();
    } catch (e) {
      setAids({ status: 'none', can_prepare: e.status !== 401 && e.status !== 422, why: e.status === 401 ? 'Sign in to prepare reading aids.' : e.status === 422 ? 'This paper has no text to prepare aids from.' : e.message });
    } finally {
      setAidsPreparing(false);
    }
  };
  // A paper put on a shelf that asks for aids (`auto`) has them prepared
  // without the reader asking, once, as soon as its text can be read here.
  const aidsAutoRef = useRef(null);
  useEffect(() => {
    if (!doc || !source?.aids || aids?.status !== 'none' || !aids.can_prepare || !aids.auto || aidsAutoRef.current === source) return;
    aidsAutoRef.current = source;
    prepareAids();
  }, [aids, doc, source]);
  // What a page is given of them, once they are ready.
  // The story map (storyMap.js): where the aids say the story's shape, its
  // parts and turning points as places on these pages, for the bar and
  // the pages to draw.
  const [story, setStory] = useState(null);
  useEffect(() => {
    setStory(null);
    if (aids?.status !== 'ready' || !doc || !hasStory(aids.data)) return undefined;
    let gone = false;
    storyPlaces(doc, aids.data).then((places) => { if (!gone && places.parts.length > 1) setStory(places); }).catch(() => {});
    return () => { gone = true; };
  }, [aids, doc]);
  const pageAidsProp = useMemo(() => (aids?.status === 'ready' && doc ? { data: aids.data, story } : null), [aids, doc, story]);
  // The term being defined: the words, while the reader chooses which of
  // the paper's definitions is theirs.
  const [defining, setDefining] = useState(null);
  const definitions = useMemo(() => definitionsIn(analysis?.floats), [analysis]);
  const closeDefining = () => setDefining(null);
  const definingDialogRef = useModalDialog(Boolean(defining), () => closeDefining());
  // A term kept, pointed at a place in the paper. A term defined again is
  // the same term, pointed somewhere else.
  const keepTerm = async (term, { label, page, box }) => {
    const made = await source.terms.define({ term, label, page, box });
    setTerms((held) => [...held.filter((t) => t.uuid !== made.uuid && termKey(t.term) !== termKey(made.term)), made]);
  };
  const cannotDefine = (e) => (e.status === 401 ? 'Sign in to define terms.' : e.message);
  const defineTerm = async (definition) => {
    const term = definableTerm(defining?.term);
    if (!term || defining.busy) return;
    setDefining({ ...defining, busy: true, error: null });
    try {
      await keepTerm(term, definition);
      setDefining(null);
    } catch (e) {
      setDefining((now) => now && { ...now, busy: false, error: cannotDefine(e) });
    }
  };
  // The term whose definition is being boxed by hand (TermBoxer.jsx): from
  // one of the paper's definitions, to set its box right, or from nothing,
  // to draw one on any page. `value` is the box and its page, once there
  // is one; `label` the definition it began from.
  const [boxing, setBoxing] = useState(null);
  const boxTerm = (definition) => {
    const term = definableTerm(defining?.term);
    if (!term) return;
    // Where the reader was, to be brought back to: boxing is an errand
    // off the page they were reading, not a going somewhere.
    setBoxing({ term, label: definition?.label ?? null, value: definition ? { page: definition.page, box: definition.box } : null, from: currentView() });
    setDefining(null);
    // The definition's box, near the top of the window.
    const scroller = scrollerRef.current;
    const pageEl = definition && scroller?.querySelector(`[data-page="${definition.page}"]`);
    if (pageEl) {
      const page = pageEl.getBoundingClientRect(), view = scroller.getBoundingClientRect();
      const top = scroller.scrollTop + page.top + definition.box.y * page.height - view.top - Math.min(96, view.height * 0.15);
      scroller.scrollTo({ top: Math.max(0, top), behavior: 'auto' });
    }
  };
  const setBoxValue = useCallback((value) => setBoxing((now) => now && { ...now, value }), []);
  // Given up, the reader is back where they were with the chooser open
  // again, to choose another way.
  const closeBoxing = () => {
    if (!boxing) return;
    restoreView(boxing.from);
    setDefining({ term: boxing.term });
    setBoxing(null);
  };
  const saveBox = async () => {
    if (!boxing?.value || boxing.busy) return;
    setBoxing({ ...boxing, busy: true, error: null });
    try {
      // A box drawn on a page of the reader's choosing is named by the page.
      await keepTerm(boxing.term, { label: boxing.label ?? `Page ${boxing.value.page}`, ...boxing.value });
      setBoxing(null);
      // Kept, the reader is back where they were reading.
      restoreView(boxing.from);
    } catch (e) {
      setBoxing((now) => now && { ...now, busy: false, error: cannotDefine(e) });
    }
  };
  const removeTerm = useCallback((uuid) => {
    let was = NO_TERMS;
    setTerms((held) => { was = held; return held.filter((t) => t.uuid !== uuid); });
    // Gone at once; back if Papol could not be told.
    source?.terms?.remove(uuid).catch(() => setTerms((held) => (held.some((t) => t.uuid === uuid) ? held : was)));
  }, [source]);
  // The reference whose card is open, and the marker it was opened from —
  // the card is placed beside that box.
  const [openCite, setOpenCite] = useState(null);
  // Stepping through the places a work is cited, from its card: where the
  // reader was when they took the first step, and the marker they had
  // clicked. Null when they have not stepped.
  const [exploring, setExploring] = useState(null);
  const [reference, setReference] = useState(null);
  // Where the user was before a link took them somewhere. Following a
  // cross-reference is only useful if coming back is exact. The scroll
  // offsets belong to the scale at which they were recorded, so keep that
  // scale with them and restore the offsets after React has laid it out.
  const linkHistory = useRef({ back: [], forward: [] });
  const [, renderLinkHistory] = useState(0);
  const restoringView = useRef(null);
  // Back from a link: the ripple drawn where the link was pressed, as a
  // place on its page, so it is right at whatever zoom the return restores.
  const [linkRipple, setLinkRipple] = useState(null);
  const linkRippleKey = useRef(0);
  // A float or section a link zoomed to, placed once the pages are laid out at the
  // new zoom (the layout effect on `scale`).
  const placingSpot = useRef(null);
  const [referenceError, setReferenceError] = useState(null);
  const scrollerRef = useRef(null);
  // Do not mount off-screen pages. A full PdfPage carries drawing, text,
  // annotation and gesture effects; mounting one for every page puts that
  // React/DOM work directly on the opening path of a long nook PDF. One
  // observer handles every lightweight shell, and the generous forward margin
  // makes the next sheet ready before an ordinary scroll reaches it.
  useEffect(() => {
    const root = scrollerRef.current;
    if (!doc || !scale || !root) return undefined;
    let cancelled = false;
    const deferred = new Set();
    let waitingForQuiet = false;
    const materialize = (arrived) => {
      if (!arrived.length || cancelled) return;
      setMaterializedPages((previous) => {
        const before = previous.doc === doc ? previous.pages : new Set([openingPage]);
        if (arrived.every((page) => before.has(page))) return previous;
        const pages = new Set(before);
        for (const page of arrived) pages.add(page);
        return { doc, pages };
      });
    };
    const materializeWhenQuiet = () => {
      if (waitingForQuiet) return;
      waitingForQuiet = true;
      pageRenderQueue().quiet().then(() => {
        waitingForQuiet = false;
        if (cancelled) return;
        const arrived = [...deferred];
        deferred.clear();
        materialize(arrived);
      });
    };
    const observer = new IntersectionObserver((entries) => {
      const arrived = entries
        .filter((entry) => entry.isIntersecting)
        .map((entry) => Number(entry.target.dataset.page))
        .filter((page) => Number.isInteger(page) && page > 0);
      if (root.classList.contains('zooming')) {
        for (const page of arrived) deferred.add(page);
        materializeWhenQuiet();
      } else {
        materialize(arrived);
      }
    }, { root, rootMargin: '125% 50%' });
    for (const shell of root.querySelectorAll('[data-lazy-page]')) observer.observe(shell);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [doc, scale, openingPage]);
  // Once page one is completely interactive, warm a tiny retained image for
  // every page, whether the PDF came from disk or the nook. Full canvases are
  // intentionally released far from the view; these compressed previews
  // remain underneath them, so a fast scroll never exposes an empty sheet
  // while the sharp canvas catches up. Preview work uses the idle lane and
  // visible page drawing always remains the priority.
  useEffect(() => {
    if (!doc || !firstPageInteractive) return undefined;
    let cancelled = false;
    const withdraws = [];
    const tasks = new Set();
    const objectUrls = new Set();
    setPagePreviews({ doc, urls: new Map() });

    for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
      let task = null;
      const withdraw = pageRenderQueue().request({
        idle: true,
        // PDF.js preview rendering occupies the main thread in slices. If a
        // user scrolls and immediately pinches during initial warm-up, stop
        // that disposable work and retry it after the gesture is quiet.
        interrupt: () => {
          if (!task) return false;
          performance.mark('papol-viewer:preview-interrupted');
          task.cancel();
          return true;
        },
        priority: () => (cancelled ? null : pageNumber),
        run: async () => {
          const page = await doc.getPage(pageNumber);
          if (cancelled) return;
          const natural = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({
            scale: Math.min(1, PAGE_PREVIEW_WIDTH / natural.width),
          });
          const canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(viewport.width));
          canvas.height = Math.max(1, Math.round(viewport.height));
          const context = canvas.getContext('2d', { alpha: false });
          context.fillStyle = '#fff';
          context.fillRect(0, 0, canvas.width, canvas.height);
          task = page.render({ canvasContext: context, viewport });
          tasks.add(task);
          try {
            await task.promise;
          } catch (error) {
            if (error?.name === 'RenderingCancelledException') return;
            throw error;
          } finally {
            tasks.delete(task);
            task = null;
          }
          if (cancelled) return;
          const blob = await new Promise((resolve) => {
            canvas.toBlob(resolve, 'image/jpeg', PAGE_PREVIEW_QUALITY);
          });
          canvas.width = 0;
          canvas.height = 0;
          if (!blob || cancelled) return;
          const url = URL.createObjectURL(blob);
          objectUrls.add(url);
          setPagePreviews((previous) => {
            const urls = new Map(previous.doc === doc ? previous.urls : []);
            urls.set(pageNumber, url);
            if (urls.size === doc.numPages) {
              markViewerPerformance('page-previews-ready', { pages: doc.numPages });
            }
            return { doc, urls };
          });
        },
      });
      withdraws.push(withdraw);
    }

    return () => {
      cancelled = true;
      for (const withdraw of withdraws) withdraw();
      for (const task of tasks) task.cancel();
      for (const url of objectUrls) URL.revokeObjectURL(url);
    };
  }, [doc, firstPageInteractive, source]);
  const readingViewRestored = useRef(false);
  // Anchors placed but not yet acknowledged, keyed by their temporary id.
  const pending = useRef(new Map());

  useEffect(() => {
    let cancelled = false;
    if (!source) {
      setError('Open a paper from your nook.');
      return undefined;
    }
    if (source.requiresSignIn && !getToken() && !nativeDataActive()) {
      if (source.leanFallback) setSource(source.leanFallback());
      else setError('Sign in to see this paper.');
      return undefined;
    }
    const loaded = source.load();
    const loadedAnchors = source.loadAnchors?.();
    // Not this user's paper, or not a user at all: the URL still names the
    // PDF, which anyone may read.
    const notKept = (e) => source.leanFallback && (e?.status === 401 || e?.status === 403);
    loaded
      .then(({ doc: paperDoc, anchors: loaded }) => {
        if (cancelled) return;
        setPaper(paperDoc);
        setAnchors(loaded);
        markViewerPerformance('paper-loaded');
      })
      .catch((e) => {
        if (cancelled) return;
        // 403 is the service knowing the reader and that the paper is not
        // in their nook; 401 is not knowing them at all.
        if (notKept(e)) setSource(source.leanFallback(e.status === 403));
        else setError(e.message);
      });
    if (loadedAnchors) {
      Promise.all([loaded, loadedAnchors])
        .then(([, found]) => {
          if (!cancelled) setAnchors(found);
        })
        .catch((e) => { if (!cancelled && !notKept(e)) setError(e.message); });
    }
    // Do not delay an opened file while checking its exact-hash nook
    // membership. If it is already there, replace the ephemeral URL with the
    // canonical nook URL so anchors, ink, clips, and the rest of its paper state
    // are loaded by the same source as when it is opened from the library.
    if (source.loadNookPaper) {
      const nookPaper = source.loadNookPaper();
      Promise.all([loaded, nookPaper])
        .then(([, found]) => {
          if (cancelled || !found) return;
          setNookCopy(found);
          // The same bytes opened from disk go straight to their canonical
          // nook URL. A shared reading does not: the visitor came to read
          // what someone else marked up, and moving them to their own
          // blank copy would take that away without being asked. The bar
          // offers it instead.
          if (source.openedFile) handoffOpenedFileToNookViewer(found);
        })
        .catch(() => {});
    }
    return () => { cancelled = true; };
  }, [source]);

  useEffect(() => {
    if (paper?.title) document.title = `${plainTitle(paper.title)} — Papol`;
  }, [paper?.title]);

  // A desktop viewer already has enough content identity in the URL to read
  // its local blob. Start that work alongside annotations and nook metadata
  // instead of putting those local database reads in front of PDF.js. Hosted
  // viewers still wait for the authorized paper response and its file path.
  const pdfPaper = immediatePdfPaper || paper;

  useLayoutEffect(() => {
    if (!pdfPaper) return undefined;
    let cancelled = false;
    let task = null;
    let syncingPdf = false;
    const downloading = new AbortController();
    setPdfProgress(null);
    setPdfSyncing(false);
    markViewerPerformance('pdf-bytes-requested');
    const inputReady = pdfLoadInput(pdfPaper, {
      onSyncProgress: (progress) => {
        if (cancelled) return;
        syncingPdf = true;
        setPdfSyncing(true);
        setPdfProgress({ fraction: progress.fraction, loaded: progress.bytes || 0, total: 0 });
      },
    }).then(async (input) => {
      if (!cancelled) {
        if (syncingPdf) setPdfProgress((current) => ({ fraction: 1, loaded: current?.loaded || 0, total: 0 }));
        setPdfSyncing(false);
      }
      // A hosted PDF starts downloading now, not once pdf.js has loaded
      // (pdfDownload.js), so the bar is up while pdf.js is still arriving.
      if (input?.url && !input.data) {
        input = {
          data: await downloadPdf(input.url, {
            signal: downloading.signal,
            headers: input.headers,
            onProgress: (progress) => { if (!cancelled) setPdfProgress(progress); },
          }),
        };
      }
      markViewerPerformance('pdf-bytes-ready', {
        bytes: input?.data?.byteLength ?? null,
      });
      return input;
    });
    Promise.all([inputReady, pdfjsReady])
      .then(([input, pdfjs]) => {
        if (!input?.url && !input?.data) throw new Error('This paper has no PDF.');
        if (cancelled) return null;
        // The settings the pdf.js viewer opens a document with. The data
        // folders are absolute: with every one of them on http(s), pdf.js
        // fetches from its worker, where a relative path would be read
        // against the worker's script instead of this page.
        const asset = (dir) => new URL(`${dir}/`, document.baseURI).href;
        task = pdfjs.getDocument({
          ...input,
          worker: documentWorker(),
          standardFontDataUrl: asset('standard_fonts'),
          wasmUrl: asset('wasm'),
          // Character maps for CJK text whose font does not carry its own.
          cMapUrl: asset('cmaps'),
          cMapPacked: true,
          // A CMYK profile, so print-ready figures keep their colours. If
          // it cannot be read, pdf.js falls back to its rough conversion.
          iccUrl: asset('iccs'),
          // Lets pdf.js's own scratch canvases (soft masks, patterns) stay
          // on the GPU rather than being kept readable on the CPU.
          enableHWA: true,
          // The fonts' glyph names, which the reading rules need to spell a
          // ligature the text layer shortens (analyzer page.ts, layout.ligature).
          fontExtraProperties: true,
        });
        task.onProgress = ({ loaded, total }) => {
          if (!cancelled) setPdfProgress({ loaded, total });
        };
        return task.promise;
      })
      .then(async (d) => {
        if (!d || cancelled) return;
        markViewerPerformance('document-loaded', { pages: d.numPages });
        // PDF.js has already parsed enough to expose page one. Resolve its
        // geometry before mounting every PdfPage, then commit document, page
        // shape, and fitted scale together without an intermediate render.
        const firstPage = await d.getPage(1);
        if (cancelled) return;
        const viewport = firstPage.getViewport({ scale: 1 });
        const pageSize = { width: viewport.width, height: viewport.height };
        setDefaultPageSize(pageSize);
        const el = scrollerRef.current;
        if (el && !chosenZoom.current) {
          const style = getComputedStyle(el);
          const room = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
          if (room > 0) {
            const next = clampScale(Math.min(room, FIT_MAX_WIDTH) / pageSize.width);
            setScale(next);
            setRenderScale(next);
          }
        }
        setDoc(d);
      })
      .catch((failure) => {
        if (cancelled) return;
        const message = messageOf(failure);
        if (/blob is not available offline|pdf is not available in the local replica/i.test(message)) {
          setError('This PDF has not finished downloading to this Mac. Connect to the internet and choose Sync, then open it again.');
          return;
        }
        if (/requires a network connection/i.test(message)) {
          setError(message);
          return;
        }
        setError(`PDF failed to open: ${message}`);
        if (!DESKTOP) return;
        const report = unexpectedDesktopErrorReport(failure, 'opening a PDF in the viewer', {
          surface: window.__PAPOL_ENV__?.surface,
          platform: navigator.platform,
        });
        if (reportedPdfErrors.current.has(report.signature)) return;
        reportedPdfErrors.current.add(report.signature);
        void recordDiagnosticEvent({
          level: 'error', component: 'viewer', event: 'pdf_open_failed',
          message, fields: { operation: 'pdf_open' },
        });
        setFeedbackReportError(true);
        setFeedbackContent(report.content);
        setFeedbackOpen(true);
      });
    return () => {
      cancelled = true;
      downloading.abort();
      task?.destroy();
    };
  }, [pdfPaper]);

  useEffect(() => {
    if (doc || source?.openedFile) {
      setShowPdfLoading(false);
      return undefined;
    }
    const timer = window.setTimeout(() => setShowPdfLoading(true), 350);
    return () => window.clearTimeout(timer);
  }, [doc, source]);

  useEffect(() => {
    if (!paperInfoOpen || paperInfo) return undefined;
    const pdfHash = paper?.sha256;
    if (!pdfHash) return undefined;
    let cancelled = false;
    setPaperInfoError(null);
    // A shared reading and an opened file answer for themselves; a nook
    // paper is looked up.
    (source?.info ? source.info() : getViewerPaperInfo(pdfHash))
      .then((info) => {
        if (!cancelled) setPaperInfo(info);
      })
      .catch((e) => {
        if (!cancelled) setPaperInfoError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [paper, paperInfo, paperInfoOpen, source]);

  // Whose reading this is. The one thing on the page that is about a
  // person rather than a paper, and it is only ever set by a shared source.
  const userName = paper?.shared_by?.display_name || null;
  // A lean link carries the paper alone. Someone handed it over, but there
  // is no reading here and nothing of theirs to attribute.
  const sharedReading = paper?.shared_kind === 'rich';
  // Whether this paper arrived by link at all, either kind. Distinct from
  // read-only, which is about whose the annotations are: a file opened from disk
  // is read-only too — vacuously, having no annotations on it — and nobody
  // shared it with anyone.
  const fromALink = Boolean(paper?.shared_kind);

  // A link reads without an account, but what a visitor can do with the
  // paper — keep it, write on it — starts with one. So the link says so
  // once, as it opens, and the reading goes on behind it either way.
  const offeredSignIn = useRef(false);
  useEffect(() => {
    if (!fromALink || offeredSignIn.current || signedInHere()) return;
    offeredSignIn.current = true;
    setSignInOffer(true);
  }, [fromALink]);

  const paperPopupOpen = paperInfoOpen || nookPromptOpen || signInOffer;

  // Everything hung from the paper menu is the same kind of transient
  // window, even though the contents differ. A click beyond the menu puts
  // whichever one is showing away; Escape is handled with the viewer's
  // other keyboard dismissals below.
  useDismiss(paperPopupOpen, paperMenuRef, () => {
    setPaperInfoOpen(false);
    setNookPromptOpen(false);
    setSignInOffer(false);
  }, { escape: false });

  // The lesson stands under the link it is about: once the page moves
  // from under it, it is put away.
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!learnLinkClip || !scroller) return undefined;
    const away = () => setLearnLinkClip(null);
    scroller.addEventListener('scroll', away, { passive: true });
    return () => scroller.removeEventListener('scroll', away);
  }, [learnLinkClip]);

  useDismiss(learnLinkNavigation || !!learnLinkClip, learnLinkTipRef,
    () => { setLearnLinkNavigation(false); setLearnLinkClip(null); }, { escape: false });

  useEffect(() => {
    setSearchFinder(null);
    setSearchResults(NO_RESULTS);
    setSections([]);
    setPaperReading(null);
    setAnalysis(null);
    setOcrText(null);
  }, [doc]);

  // The paper read, once the document is open: its headings, and its
  // references, citation markers and links (paperReading.js).
  //
  // Both wait for an idle moment rather than competing with the first
  // render: the bar can stand empty for a moment, and the reader gets their
  // first page sooner. The outline costs a destination lookup per heading
  // and is drawn as soon as it is read. Every page is then read, in idle
  // moments too, for the rest; a paper with no outline takes its headings
  // from that same reading.
  const wordsFor = useRef(null);
  wordsFor.current = source?.openedFile ? null : (paper?.sha256 ?? null);
  useEffect(() => {
    if (!doc) return undefined;
    let cancelled = false;
    let reading = null;
    const read = () => {
      reading ??= readPaper(doc, {
        cancelled: () => cancelled,
        // A paper in the library that is a scan is read from better words
        // than its own, where Papol has them or can send for them.
        words: wordsFor.current ? betterWords(wordsFor.current) : null,
        onProgress: (done) => { if (!cancelled) setPaperReading(done); },
      }).finally(() => { if (!cancelled) setPaperReading(null); });
      return reading;
    };
    // A scan read from better words has them laid over its pages too, in
    // place of the text the scanner left: what is selected, copied and
    // searched is then what was read.
    const layWords = (paperRead) => {
      paperRead.words?.then(async (ocr) => {
        const pages = ocrTextPages(ocr, paperRead.scanned);
        if (cancelled || !pages) return;
        const [pdfjs, { plain }] = await Promise.all([pdfjsReady, import('../../analyzer/src/rules/latex.ts')]);
        if (!cancelled) setOcrText({ doc, pages, helpers: { plain, normalize: pdfjs.normalizeUnicode } });
      }).catch(() => {});
    };
    // The printed headings go with the analysis: the Navigator only falls
    // back on them, and debug mode draws them all (debugBoxes.js).
    const withHeadings = (paperRead) => ({ ...paperRead.analysis, headings: paperRead.headings });
    const start = () => {
      if (cancelled) return;
      readSections(doc, {
        cancelled: () => cancelled,
        readPrinted: () => read().then((paperRead) => paperRead && paperRead.headings),
      })
        .then((sectionsRead) => {
          if (cancelled || !sectionsRead) return;
          setSections(sectionsRead.sections);
        })
        // A paper whose outline cannot be read is a paper without a
        // Navigator, not a paper that failed to open.
        .catch(() => {});
      setAnalysis(READING);
      read()
        .then((paperRead) => {
          if (cancelled || !paperRead) return;
          setAnalysis(withHeadings(paperRead));
          layWords(paperRead);
          // A scan's better words came in while it was open: read again,
          // its contents too.
          paperRead.better?.then((better) => {
            if (cancelled || !better) return;
            setAnalysis(withHeadings(better));
            layWords(better);
            readSections(doc, { cancelled: () => cancelled, readPrinted: () => better.headings })
              .then((sectionsRead) => { if (!cancelled && sectionsRead) setSections(sectionsRead.sections); })
              .catch(() => {});
          });
        })
        // References are an extra. Failing to read them is not worth an
        // error bar over the user's paper.
        .catch(() => { if (!cancelled) setAnalysis(UNREAD); });
    };
    const idle = window.requestIdleCallback
      ? window.requestIdleCallback(start, { timeout: 2000 })
      : window.setTimeout(start, 400);
    return () => {
      cancelled = true;
      if (window.requestIdleCallback) window.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
    };
  }, [doc]);

  // Search is optional and reading every page's text is not free. The
  // finder is made when search is first opened, reads the text on its first
  // query, and is kept for the rest of this document's session.
  useEffect(() => {
    const words = ocrText?.doc === doc ? ocrText : null;
    // A finder made before a scan's better words came in read the PDF's
    // own text: it is made again, and the query asked again of it.
    if (!doc || !searchOpen || (searchFinder?.doc === doc && searchFinder.words === words)) return undefined;
    let cancelled = false;
    Promise.all([pdfjsReady, pdfViewerReady()])
      .then(([pdfjs, viewer]) => {
        if (cancelled) return;
        setSearchFinder({
          doc,
          words,
          // The text search reads is the text the pages are laid with: a
          // scan's better words, and TeX's symbols as printed (texText.js).
          finder: createPdfFinder(withTexText(withOcrText(doc, words?.pages, words?.helpers)), {
            EventBus: viewer.EventBus,
            PDFFindController: viewer.PDFFindController,
            normalizeUnicode: pdfjs.normalizeUnicode,
          }),
        });
      })
      .catch((e) => {
        if (cancelled) return;
        // Nothing is being indexed any more: say so, not "Indexing…".
        setSearchIndexing(false);
        setError(`PDF search failed: ${e.message}`);
      });
    return () => { cancelled = true; };
  }, [doc, searchOpen, searchFinder, ocrText]);

  useEffect(() => () => searchFinder?.finder.destroy(), [searchFinder]);

  useEffect(() => {
    const query = searchQuery.trim();
    const finder = searchFinder?.doc === doc ? searchFinder.finder : null;
    if (!query) {
      setSearchResults(NO_RESULTS);
      setActiveSearchResult(0);
      setSearchIndexing(false);
      searchOriginRef.current = null;
      return undefined;
    }
    // The search begins at the middle of the view as the reader starts
    // typing, and stays anchored there while they refine the phrase: a
    // longer phrase does not throw them back to the first page.
    if (!searchOriginRef.current) {
      const focusAt = captureFocus();
      searchOriginRef.current = focusAt
        ? { page: Number(focusAt.page), y: focusAt.fy }
        : null;
    }
    // Only the first query waits on reading the text; after that an answer
    // is a few milliseconds away, and the count is left standing meanwhile.
    if (!finder || !finder.warm) setSearchIndexing(true);
    if (!finder) return undefined;
    let cancelled = false;
    finder.find(query)
      .then((pages) => {
        if (cancelled || !pages) return;
        const results = pages.flatMap((matches, page) => (
          matches.map((match, occurrence) => ({
            ...match,
            page: page + 1,
            id: `${page + 1}-${occurrence}`,
          }))
        ));
        setSearchResults(results);
        setActiveSearchResult(firstResultFrom(results, searchOriginRef.current));
        setSearchIndexing(false);
      })
      .catch((e) => {
        if (cancelled) return;
        setSearchIndexing(false);
        setError(`PDF search failed: ${e.message}`);
      });
    return () => { cancelled = true; };
  }, [doc, searchFinder, searchQuery]);
  const searchResultsByPage = useMemo(() => {
    const byPage = new Map();
    for (const result of searchResults) {
      const matches = byPage.get(result.page) || [];
      matches.push(result);
      byPage.set(result.page, matches);
    }
    return byPage;
  }, [searchResults]);

  // The current result is chosen when a query's results come in, not here:
  // setting it to the first while the last query's results still stand
  // would scroll the reader to the top of the paper.
  useEffect(() => {
    setSearchWrap(null);
  }, [searchQuery]);

  const moveThroughSearch = (direction) => {
    if (!searchResults.length) return;
    const next = activeSearchResult + direction;
    if (next < 0 || next >= searchResults.length) {
      setSearchWrap({ id: ++searchWrapId.current, direction });
    }
    setActiveSearchResult((next + searchResults.length) % searchResults.length);
  };

  useEffect(() => {
    if (!searchOpen) return;
    searchInputRef.current?.focus();
  }, [searchOpen]);

  useEffect(() => {
    const result = searchResults[activeSearchResult];
    if (!result) return;
    const scroller = scrollerRef.current;
    const pageEl = scroller?.querySelector(`.pdf-page[data-page="${result.page}"]`);
    if (!pageEl) return;
    // A page already in view stays where it is: its text layer moves the
    // view only if the match itself is out of sight. A page out of view is
    // brought close enough to render, but not centered.
    const view = scroller.getBoundingClientRect();
    const box = pageEl.getBoundingClientRect();
    if (box.bottom > view.top && box.top < view.bottom) return;
    pageEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [searchResults, activeSearchResult]);

  useEffect(() => {
    if (source?.annotationsRequireNook) return;
    localStorage.setItem('papol_viewer_tool', tool);
  }, [source, tool]);

  useEffect(() => {
    localStorage.setItem('papol_viewer_animal', animal);
  }, [animal]);

  useEffect(() => {
    localStorage.setItem('papol_viewer_animal_speed', String(animalSpeed));
    localStorage.setItem('papol_viewer_animal_activity', String(animalActivity));
    localStorage.setItem('papol_viewer_animal_follow', String(animalFollow));
  }, [animalSpeed, animalActivity, animalFollow]);

  useEffect(() => {
    localStorage.setItem('papol_viewer_ink', inkColor);
    localStorage.setItem('papol_viewer_ink_width', String(inkWidth));
    localStorage.setItem('papol_viewer_ink_opacity', String(inkOpacity));
    localStorage.setItem('papol_viewer_ink_shape', inkShape);
  }, [inkColor, inkWidth, inkOpacity, inkShape]);

  // Putting a tool down closes the sheet that belonged to it.
  useEffect(() => {
    setSheet((open) => (open === tool ? open : null));
  }, [tool]);

  // So does looking away. On the way down rather than the way up, and in
  // the capture phase, so that the click which closes the sheet is also the
  // click that does whatever it was for — reaching past an open sheet to
  // draw should not cost a click.
  //
  // The brush's own button is left out of this: it toggles the sheet on
  // click, and closing here first would only let that reopen it.
  useEffect(() => {
    if (!sheet) return undefined;
    const away = (e) => {
      const el = e.target;
      if (el?.closest?.('.brush-pop') || el?.closest?.('.tool-slot')) return;
      setSheet(null);
    };
    document.addEventListener('pointerdown', away, true);
    return () => document.removeEventListener('pointerdown', away, true);
  }, [sheet]);

  // Through a ref that is refreshed every render, because the listener is
  // bound once and would otherwise go on reading the first render's `tool`
  // and `placeAt` for the life of the page — which looked like it worked,
  // since placing an anchor does not depend on either, and quietly did not.
  const onKeyRef = useRef(null);

  // Not while the user is writing: in a textarea, x is an x.
  onKeyRef.current = (e) => {
      // An open dropdown's list takes Escape for itself.
      if (e.key === 'Escape' && e.target?.closest?.('[role="combobox"][aria-expanded="true"]')) return;
      // And a sheet that asks something has the whole keyboard.
      if (sheetIsUp()) return;
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key?.toLowerCase() === 'f') {
        e.preventDefault();
        setSearchOpen(true);
        window.requestAnimationFrame(() => searchInputRef.current?.select());
        return;
      }
      if (e.key === 'Escape' && telescope) {
        e.preventDefault();
        setTelescope(null);
        return;
      }
      if (e.key === 'Escape' && (learnLinkNavigation || learnLinkClip)) {
        e.preventDefault();
        setLearnLinkNavigation(false);
        setLearnLinkClip(null);
        return;
      }
      if (e.key === 'Escape' && returnPillNotice) {
        e.preventDefault();
        setReturnPillNotice(false);
        return;
      }
      if (e.key === 'Escape' && paperPopupOpen) {
        e.preventDefault();
        setPaperInfoOpen(false);
        setNookPromptOpen(false);
        setSignInOffer(false);
        return;
      }
      if (e.key === 'Escape' && marginOpen) {
        e.preventDefault();
        closeMargin({ refocus: true });
        return;
      }
      if (e.key === 'Escape' && selectedClipUuid != null) {
        e.preventDefault();
        setSelectedClipUuid(null);
        return;
      }
      if (e.key === 'Escape' && searchOpen) {
        e.preventDefault();
        setSearchOpen(false);
        setSearchQuery('');
        return;
      }
      if (e.key === 'Escape' && selectedInk) {
        e.preventDefault();
        setSelectedInk(null);
        return;
      }
      if (isEditingTarget(e.target)) return;
      const isUndoKey = e.code === 'KeyZ' || e.key?.toLowerCase() === 'z';
      if ((e.metaKey || e.ctrlKey) && !e.altKey && isUndoKey) {
        e.preventDefault();
        e.stopPropagation();
        runHistory(e.shiftKey ? 'redo' : 'undo');
        return;
      }
      // A viewer in Papol's Desk window can return to the Library. Native
      // document windows use the standard Close Window command instead.
      if (DESKTOP && !DOCUMENT_WINDOW && (MAC ? e.metaKey : e.ctrlKey) && !e.altKey && !e.shiftKey && e.key === '[') {
        e.preventDefault();
        returnToPapol();
        return;
      }
      const historyDirection = linkHistoryDirection(e);
      if (historyDirection) {
        e.preventDefault();
        moveThroughLinks(historyDirection);
        return;
      }
      // Cmd+Up and Cmd+Down: the front and the foot of the paper. A jump
      // like any other, so [ comes back from it.
      const edge = paperEdgeDirection(e);
      if (edge) {
        e.preventDefault();
        byNavigator(edge === 'start' ? goToTop : goToEnd)();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      // The anchor in hand — the one whose pin was pressed. Delete and
      // Backspace take it away; Escape puts it down. Beside the clip
      // and the ink, which the same keys serve the same way; and only with
      // an anchor in hand, so Backspace on the bare page stays whatever
      // the browser makes of it.
      const anchorAction = anchorKeyAction(e, { selected: activeAnchorUuid != null, readOnly });
      if (anchorAction === 'deselect') {
        e.preventDefault();
        pointAtAnchor(null);
        return;
      }
      if (anchorAction === 'delete') {
        e.preventDefault();
        pageRemoveAnchor(activeAnchorUuid);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setSheet(null);
        takeTool('arrow');
        return;
      }
      if (selectedClipUuid != null && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        removeClip(selectedClipUuid);
        return;
      }
      if (selectedInk && !readOnly && (
        e.key.toLowerCase() === 'd' ||
        e.key === 'Delete' ||
        e.key === 'Backspace'
      )) {
        const selected = inkRef.current.find((stroke) => (
          selectedInk.groupUuid
            ? stroke.group_uuid === selectedInk.groupUuid
            : stroke.uuid === selectedInk.uuid
        ));
        if (selected) {
          e.preventDefault();
          setSelectedInk(null);
          eraseStroke(selected.uuid);
        }
        return;
      }
      // Keys are looked up by their lower case, so shifted shortcuts still
      // choose the same tool.
      // Loading the brush, while the brush is what is in hand. Digits, so
      // nothing here is a letter another tool wanted.
      if (tool === 'brush') {
        const slot = Number(e.key);
        if (slot >= 1 && slot <= INK_COLORS.length) {
          e.preventDefault();
          setInkColor(INK_COLORS[slot - 1].hex);
          return;
        }
      }

      const picked = TOOL_KEYS[e.key] ?? TOOL_KEYS[e.key?.toLowerCase()];
      if (!picked) return;
      e.preventDefault();
      takeTool(picked);
    };

  useEffect(() => {
    const onKey = (e) => onKeyRef.current?.(e);
    // Capture before pdf.js's selectable text layer or the browser consumes
    // editing shortcuts. onKeyRef still leaves actual form fields alone, so
    // typing a dig keeps its native undo history.
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  useEffect(() => {
    const clearInkSelection = (event) => {
      if (!event.target.closest?.(`.ink-grab, ${KEEPS_PICKED}`)) setSelectedInk(null);
      if (!event.target.closest?.(`.paper-clip, ${KEEPS_PICKED}`)) setSelectedClipUuid(null);
    };
    document.addEventListener('pointerdown', clearInkSelection, true);
    return () => document.removeEventListener('pointerdown', clearInkSelection, true);
  }, []);

  useEffect(() => {
    // A file opened from disk is in no nook, so there is nothing on it.
    // Asked for once the paper is known, as ink is below.
    if (!paper || !annotations?.clips) return undefined;
    let cancelled = false;
    annotations.clips.list()
      .then((loaded) => { if (!cancelled) setClips(loaded); })
      .catch((e) => { if (!cancelled) setError(e.message); });
    return () => { cancelled = true; };
  }, [paper?.sha256, source]);

  // The ink already on this paper, asked for once the paper is known.
  useEffect(() => {
    if (!paper || !annotations?.ink) return undefined;
    let cancelled = false;
    annotations.ink
      .list()
      .then((loaded) => {
        if (!cancelled) setInk(loaded);
      })
      .catch(() => {
        // Ink is an addition to a paper, not the paper. Failing to load it
        // is not worth an error bar over what the user came to read.
        if (!cancelled) setInk([]);
      });
    return () => {
      cancelled = true;
    };
  }, [paper, source]);

  // What the project on reads: asked for once the paper is known, as the
  // ink is. A project that will not open (left, ended, or never this
  // reader's) leaves the paper as it opens alone, and the URL says so.
  useEffect(() => {
    if (!paper || !source?.loadProject) return undefined;
    let cancelled = false;
    source.loadProject()
      .then((read) => {
        if (cancelled) return;
        const members = read.project.members.map((m) => m.user);
        const { theirs } = sortAnnotations(read);
        setProjectView({
          uuid: read.project.uuid, name: read.project.name, members,
          me: members.find((u) => u.uuid === read.me) ?? null,
          digs: read.digs ?? {},
          paperDigs: read.paper_digs ?? null,
          anchors: anchorsIn(theirs), ink: inkIn(theirs), clips: clipsIn(theirs),
          // Others' anchors and clips are never drawn: one that carries a
          // dig the reader can see comes as a place, for its margin line.
          places: read.places ?? [],
          // 'public', 'private', or null while the reader doesn't keep it.
          myShelf: read.my_shelf ?? null,
          // Whether the reader chose that this project reads what they
          // write on papers they keep on a private shelf.
          showsPrivateShelf: Boolean(read.shows_private_shelf),
        });
      })
      .catch(() => {
        if (cancelled) return;
        setProjectView(null);
        window.history.replaceState(null, '', withProject(window.location.href, null));
      });
    return () => { cancelled = true; };
  }, [paper?.sha256, source]);

  // With no project on, the digs on the paper are the reader's own
  // (personal digs), and they are read, pinned and kept in the margin the
  // same way a project's are. Only for a paper the reader can write on.
  const [personalView, setPersonalView] = useState(null);
  useEffect(() => {
    if (!paper?.sha256 || !source?.loadPersonalDigs || readOnly) return undefined;
    let cancelled = false;
    source.loadPersonalDigs()
      .then((read) => {
        if (cancelled) return;
        setPersonalView({ uuid: null, me: read.me ?? null, digs: read.digs ?? {}, paperDigs: read.paper_digs ?? null });
      })
      .catch(() => { if (!cancelled) setPersonalView(null); });
    return () => { cancelled = true; };
  }, [paper?.sha256, source, readOnly]);
  // A reading opened by link carries what its sharer wrote at their marks
  // (source.js): read as a project's digs are, each on its mark, and only
  // read.
  const [linkedView, setLinkedView] = useState(null);
  useEffect(() => {
    if (!paper?.sha256 || !source?.loadReadingDigs) return undefined;
    let cancelled = false;
    source.loadReadingDigs()
      .then((digs) => { if (!cancelled) setLinkedView(readingDigView(digs)); })
      .catch(() => { if (!cancelled) setLinkedView(null); });
    return () => { cancelled = true; };
  }, [paper?.sha256, source]);
  // Everything about digs reads this: the project's when one is on, else
  // the reader's own, else those of the reading a link opened.
  // `projectView` still says whether a project is on.
  const digView = projectView ?? personalView ?? linkedView;

  // Which of the reader's projects hold this paper, so the bar can offer
  // them. Only a paper of the reader's own has a project to be read in.
  useEffect(() => {
    if (!paper?.sha256 || source?.project === undefined) return undefined;
    let cancelled = false;
    listProjects({ paperSha256: paper.sha256 })
      .then((list) => { if (!cancelled) setProjectsHolding(list.filter((p) => p.is_member && p.has_paper)); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [paper?.sha256, source]);

  // A dig opened or grown from the viewer shows on its pin at once.
  // The margin keeps the words of the dig it shows, so a dig just written
  // shows there at once too.
  // The line keeps leading with the dig it led with (the reader's own,
  // else the latest) unless that is the dig just changed, or the reader's
  // own was just written.
  const digChanged = useEvent((key, next, discussion) => {
    (projectView ? setProjectView : setPersonalView)((view) => {
      if (!view) return view;
      const paperKey = key.startsWith('paper:');
      const was = paperKey ? view.paperDigs : view.digs[key.slice('annotation:'.length)];
      const fresh = discussion && { owner: discussion.owner, excerpt: plainExcerpt(discussion.text) };
      const keep = was?.lead?.owner && discussion && was.lead.owner.uuid !== discussion.owner?.uuid && !discussion.is_mine;
      const summary = next && (next.post_count || next.dig_count || next.uuid) ? {
        ...next,
        lead: keep ? was.lead : (fresh ?? next.lead ?? was?.lead),
        voices: next.voices?.length ? next.voices : was?.voices ?? [],
        digs: next.digs ?? was?.digs ?? [],
      } : undefined;
      if (paperKey) return { ...view, paperDigs: summary ?? null };
      return { ...view, digs: { ...view.digs, [key.slice('annotation:'.length)]: summary } };
    });
  });
  const marginDigChanged = useEvent((key, discussion, total) => digChanged(key, discussion ? {
    uuid: discussion.uuid, dig_count: total?.digs ?? 1, post_count: total?.posts ?? discussion.posts?.length ?? 0, is_new: false, digs: total?.list,
  } : null, discussion));
  // A dig read in the margin is read on its thing's pin and face too.
  const marginDigRead = useEvent((key, uuid) => {
    (projectView ? setProjectView : setPersonalView)((view) => {
      if (!view) return view;
      if (key.startsWith('paper:')) return { ...view, paperDigs: pinRead(view.paperDigs, uuid) };
      const id = key.slice('annotation:'.length);
      return view.digs[id] ? { ...view, digs: { ...view.digs, [id]: pinRead(view.digs[id], uuid) } } : view;
    });
  });
  // What PdfPage needs to pin a dig on an annotation, and nothing else of
  // the project: one object, so the pages are not redrawn for the bar.
  // Whether an annotation is another member's: theirs to keep, not the
  // reader's to move, reword or erase.
  const theirs = (uuid) => Boolean(projectView) && (
    projectView.anchors.some((n) => n.uuid === uuid)
    || projectView.ink.some((s) => s.uuid === uuid)
    || projectView.clips.some((c) => c.uuid === uuid));

  const referencesByUuid = useMemo(
    () => new Map((analysis?.references || []).map((r) => [r.uuid, r])),
    [analysis]
  );
  // Lookups under way, so a marker opened twice asks once.
  const lookingUp = useRef(new Set());

  // A looked-up reference is kept, so opening the same marker again, or
  // stepping back to it, costs nothing.
  const keepReference = (full) => setAnalysis((prev) =>
    prev
      ? { ...prev, references: prev.references.map((r) => (r.uuid === full.uuid ? full : r)) }
      : prev
  );

  // Opening a citation. What is already known is shown at once — the raw
  // reference always, and the looked-up work if anyone has opened this
  // reference before — and the lookup fills the rest in.
  const openReference = (referenceUuid, anchor, inlineReference = null, referenceUuids = null, label = null, place = null) => {
    const known = referencesByUuid.get(referenceUuid) || inlineReference || null;
    const ids = referenceUuids?.length ? referenceUuids : [referenceUuid];
    // Every place the paper cites the work, from the analysis. A citation
    // read off the PDF before the analysis came has no uuid in it to count.
    const among = place && !String(referenceUuid).startsWith('pdf:')
      ? placeAmong(citationOccurrences(analysis, referenceUuid), place)
      : null;
    setOpenCite({
      referenceUuid,
      referenceUuids: ids,
      index: Math.max(0, ids.indexOf(referenceUuid)),
      anchor,
      label,
      place,
      places: among?.places ?? null,
      at: among?.at ?? 0,
    });
    setReference(known);
    setReferenceError(null);
    // A PDF-native `cite.*` destination names its entry before the reading
    // is done. Read the printed bibliography entry straight from the PDF so
    // its card is useful without waiting for the reading or an index.
    if (String(referenceUuid).startsWith('pdf:')) {
      if (doc && inlineReference?.dest) {
        readNamedReference(doc, inlineReference.dest)
          .then(async (raw) => {
            if (!raw) {
              setReference((current) => current?.uuid === referenceUuid
                ? { ...current, resolved_status: 'error' }
                : current);
              setReferenceError('Reference unreadable.');
              return;
            }
            setReference((current) => current?.uuid === referenceUuid
              ? { ...current, raw, resolved_status: 'resolving' }
              : current);
            if (!paper?.sha256) return;
            // Looked up like any reference read off the page, by what is
            // printed; "27" is entry 27, the 27th of the list.
            const key = String(inlineReference.key ?? '');
            const ask = source?.references?.lookUp || lookUpViewerReference;
            const printed = raw.split(/\s+/).filter(Boolean).join(' ');
            // Its title and year as the rules read them in the line: the
            // indexes are searched by title. A line they cannot read is
            // still looked up as printed.
            const fields = await entryFields(printed).catch(() => ({}));
            const full = await ask(paper.sha256, {
              ...fields,
              key: key || raw.slice(0, 40),
              index: /^\d+$/.test(key) ? Math.max(0, Number(key) - 1) : 0,
              raw: printed,
            });
            setReference((current) => current?.uuid === referenceUuid ? { ...current, ...full, uuid: referenceUuid } : current);
          })
          .catch(() => {
            // The card is already open. An unusual PDF text layout should
            // not turn a citation click into an error or a bibliography jump.
            setReference((current) => current?.uuid === referenceUuid
              ? { ...current, resolved_status: current.raw ? 'pdf_text' : 'error' }
              : current);
          });
      }
      return;
    }
    // Show what is printed at once, and ask the Worker, which looks the
    // printed reference up the first time anyone opens it and keeps what it
    // found by what is printed. A paper Papol does not hold, or no network,
    // leaves the card with what the page says.
    const lookUp = (uuid) => {
      const printed = referencesByUuid.get(uuid);
      if (!printed) return Promise.reject(new Error('Reference not found.'));
      if (!paper?.sha256) return Promise.resolve(printedCard(printed));
      const ask = source?.references?.lookUp || lookUpViewerReference;
      return ask(paper.sha256, printed)
        .then((found) => ({ ...printed, ...found, uuid }))
        .catch(() => printedCard(printed));
    };
    lookUp(referenceUuid)
      .then((full) => {
        setReference((current) =>
          current && current.uuid !== referenceUuid ? current : full
        );
        keepReference(full);
      })
      .catch((e) => setReferenceError(e.message));
    // A marker that cites several works ("119–122", "76,77") has the rest
    // looked up at the same time, so stepping to each finds it ready.
    for (const other of stillToLookUp(ids, referenceUuid, referencesByUuid, lookingUp.current)) {
      lookingUp.current.add(other);
      lookUp(other)
        .then(keepReference)
        .catch(() => { /* its own card asks again when it is shown */ })
        .finally(() => lookingUp.current.delete(other));
    }
  };

  // Scroll so a float sits in the middle of the window, across and down —
  // or a section's heading near its top, its column in the middle — measured
  // from the pages as they are laid out now (floatView.js).
  const placeSpot = (page, float, place = 'float') => {
    const scroller = scrollerRef.current;
    const pageEl = scroller?.querySelector(`[data-page="${page}"]`);
    if (!scroller || !pageEl) return;
    const pageBox = pageEl.getBoundingClientRect();
    const box = scroller.getBoundingClientRect();
    const at = (place === 'section' ? sectionScroll : floatScroll)(float, {
      left: scroller.scrollLeft + pageBox.left - box.left,
      top: scroller.scrollTop + pageBox.top - box.top,
      width: pageBox.width,
      height: pageBox.height,
    }, { width: scroller.clientWidth, height: scroller.clientHeight }, { width: scroller.scrollWidth, height: scroller.scrollHeight });
    scroller.scrollTo({ ...at, behavior: 'auto' });
  };

  // A link in the PDF: "see Section 3.2", "Figure 4". The destination is a
  // fraction down a page, so it survives any zoom. A link to a figure, a
  // table or a box carries the float's box: the viewer zooms until the
  // whole float fills the window and puts it in the middle, across as well
  // as down (floatView.js). A footnote carries a box too, but only a line
  // or two: it is brought into view at the zoom the reader chose.
  // `pressed` is where on a page the link was pressed, kept with the way
  // back so the return can show the reader the spot they left.
  const followLink = ({ page, y, kind = null, box: float = null }, pressed = null) => {
    // A link can be activated while text remains selected in the PDF. Once
    // the document jumps, that old highlight no longer describes the place
    // the user is looking at and its paint action should not follow them.
    window.getSelection()?.removeAllRanges();
    setSelectionPaint(null);
    const scroller = scrollerRef.current;
    const pageEl = scroller?.querySelector(`[data-page="${page}"]`);
    if (!scroller || !pageEl) return;
    // The first press on a link to a figure or a table does not go there:
    // it says, under the link, that the link can be kept as a clip or
    // pressed again to be followed. Told once; every later press goes.
    // Not under fingers alone: the lesson is of a click with a key held.
    if (pressed && float && fitsFloat(kind) && !touchOnly() && isHintDue(LINK_CLIP_TIP) && !clipTipTold.current) {
      const from = scroller.querySelector(`[data-page="${pressed.page}"]`)?.getBoundingClientRect();
      const body = scroller.parentElement?.getBoundingClientRect();
      if (from && body) {
        // Unremembered, the lesson is still given once this visit.
        setFeatureState(LINK_CLIP_TIP, true);
        clipTipTold.current = true;
        setLearnLinkNavigation(false);
        setLearnLinkClip({
          left: Math.max(12, Math.min(from.left - body.left + pressed.x * from.width - 28, body.width - 302)),
          top: from.top - body.top + pressed.y * from.height + 22,
        });
        return;
      }
    }
    setLearnLinkClip(null);
    const from = scroller.scrollTop;
    const leaving = currentView();
    const viewBeforeJump = leaving && pressed ? { ...leaving, origin: pressed } : leaving;
    const pageBox = pageEl.getBoundingClientRect();
    const box = scroller.getBoundingClientRect();
    const pageTop = from + pageBox.top - box.top;
    if (float && kind === 'section') {
      const style = getComputedStyle(scroller);
      const target = sectionZoom(float, {
        width: Number(pageEl.dataset.pageWidth),
        height: Number(pageEl.dataset.pageHeight),
      }, {
        width: scroller.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
        height: scroller.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom),
      }, { min: MIN_SCALE, max: MAX_SCALE });
      if (target != null) {
        chosenZoom.current = true;
        if (target !== scale) {
          placingSpot.current = { page, box: float, place: 'section' };
          setScale(target);
        } else {
          placeSpot(page, float, 'section');
        }
        rememberJump(viewBeforeJump);
        return;
      }
    }
    if (float && fitsFloat(kind)) {
      const style = getComputedStyle(scroller);
      const target = floatZoom(float, {
        width: Number(pageEl.dataset.pageWidth),
        height: Number(pageEl.dataset.pageHeight),
      }, {
        width: scroller.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
        height: scroller.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom),
      }, { min: MIN_SCALE, max: MAX_SCALE });
      if (target != null) {
        // The reader's zoom is now the link's: a window resize does not
        // fit the page back over it, and the way back restores the old one.
        chosenZoom.current = true;
        if (target !== scale) {
          placingSpot.current = { page, box: float, place: 'float' };
          setScale(target);
        } else {
          placeSpot(page, float);
        }
        rememberJump(viewBeforeJump);
        return;
      }
    }
    let top, left = scroller.scrollLeft;
    if (float) {
      const floatTop = pageTop + float.y * pageBox.height;
      const floatHeight = float.h * pageBox.height;
      // Its middle at three fifths of the window; a float taller than the
      // window starts near the top instead, so its beginning is seen.
      top = floatHeight > box.height * 0.85
        ? floatTop - box.height * 0.05
        : floatTop + floatHeight / 2 - box.height * 0.6;
      if (scroller.scrollWidth > scroller.clientWidth + 1) {
        const pageLeft = scroller.scrollLeft + pageBox.left - box.left;
        left = pageLeft + (float.x + float.w / 2) * pageBox.width - box.width / 2;
        left = Math.max(0, Math.min(scroller.scrollWidth - scroller.clientWidth, left));
      }
    } else {
      // What was linked to in the upper middle of the window, where the
      // eye already is: what leads up to it above, and most of the window
      // for the thing itself. A definition met at the window's edge has to
      // be looked for.
      top = pageTop + y * pageBox.height - box.height * LINK_LANDING;
    }
    top = Math.max(0, top);
    const far = Math.abs(top - from) > box.height * 1.5;
    scroller.scrollTo({ top, left, behavior: far ? 'auto' : 'smooth' });
    // Only worth offering the way back when the jump actually went
    // somewhere; a link to what is already on screen has not lost anyone.
    // A quarter of the window is enough to have lost it, though — the
    // paragraph being read rarely survives that much movement.
    if (Math.abs(top - from) > box.height * 0.25) rememberJump(viewBeforeJump);
  };

  // The telescope. A named rule's mention under the pointer: the rule as printed, as a
  // clip under the mention's line. Pressed, the clip leads to the rule; the
  // pointer gone, a press anywhere else, or Escape lets it go. Cmd-click on
  // the name keeps that clip: a clip on this page cut from the rule's.
  // Cmd-click keeps a clip of anything else a link names with a box as
  // well (a figure, a table, a footnote, a statement), though only a rule
  // or a term is shown while the pointer rests on its name.
  // A name more than one rule goes by shows them all, in reading order, one
  // under another, each tagged with its page over it (sameNamedRules.js).
  const TELESCOPE_TAG_PX = 26;
  const telescopeOf = (link, page) => {
    const scroller = scrollerRef.current;
    const pageEl = (number) => scroller?.querySelector(`[data-page="${number}"]`);
    const sizeOf = (number) => {
      const el = pageEl(number);
      return el ? { width: Number(el.dataset.pageWidth), height: Number(el.dataset.pageHeight) } : null;
    };
    const spots = link.named ?? [link.spot];
    const tagged = spots.length > 1;
    // Room for a tag over each rule, as a fraction of the mention's page.
    const tag = tagged ? TELESCOPE_TAG_PX / (pageEl(page)?.getBoundingClientRect().height || 1000) : 0;
    let under = { ...link, h: link.h + tag };
    const shown = spots.map((spot) => {
      const { box, page: rulePage } = spot;
      // A rule, a term's definition or a statement reads at its printed
      // size; a figure or a table is made to fit beside its mention.
      const frame = telescopeFrame(under, box, { mention: sizeOf(page), rule: sizeOf(rulePage) }, fitsFloat(spot.kind) ? KEPT_FLOAT : null);
      under = { ...under, y: frame.y, h: frame.h + tag };
      return { spot, tag: tagged ? `p. ${rulePage}` : null, source: { page: rulePage, x: box.x, y: box.y, w: box.w, h: box.h }, frame };
    });
    // One under another, they share a left edge: the widest one's.
    const x = Math.min(...shown.map((s) => s.frame.x));
    for (const s of shown) s.frame.x = x;
    return shown;
  };
  const showTelescope = (link, page, title) => {
    setTelescope((shown) => (shown?.link === link && shown.page === page ? shown : {
      page, title, spot: link.spot, link,
      clips: telescopeOf(link, page).map(({ spot, tag, source, frame }, i) => ({ spot, tag, clip: { uuid: `telescope-${i}`, page, source, frame, floating: false } })),
    }));
  };
  const letGoTelescope = () => setTelescope(null);
  const keepTelescope = (link, page) => {
    setTelescope(null);
    // Whoever keeps a clip this way needs no telling that they can.
    if (!isFeatureStateSet(LINK_CLIP_TIP)) setFeatureState(LINK_CLIP_TIP, true);
    clipTipTold.current = true;
    setLearnLinkClip(null);
    for (const { source, frame } of telescopeOf(link, page)) createClip({ page, source, frame, floating: false });
  };
  // A telescope dragged off its mention is kept where it is let go: a clip
  // of the rule, locked to the page as any new clip is.
  const dragTelescope = (clip, frame) => {
    setTelescope(null);
    createClip({ page: clip.page, source: clip.source, frame, floating: false });
  };
  useEffect(() => {
    if (!telescope) return undefined;
    const letGo = (e) => {
      if (!e.target.closest?.('.paper-clip.telescope')) setTelescope(null);
    };
    document.addEventListener('pointerdown', letGo, true);
    return () => document.removeEventListener('pointerdown', letGo, true);
  }, [telescope]);

  // A jump the way back returns from. A fitted float always counts: even
  // on screen already, the zoom has changed under the reader.
  const rememberJump = (view, { teach = true } = {}) => {
    linkHistory.current.back.push(view);
    linkHistory.current.forward = [];
    renderLinkHistory((version) => version + 1);
    // The lesson on getting back belongs to the first time there is
    // somewhere to get back to, beside the pill that does it.
    // Where storage is unavailable the lesson cannot be remembered, but it
    // is still useful for this visit. A step through the places a work is
    // cited teaches [ on its own card, and the lesson would sit over the
    // buttons the reader is stepping with.
    if (teach && isHintDue(LINK_NAVIGATION_TIP)) {
      setFeatureState(LINK_NAVIGATION_TIP, true);
      setLearnLinkNavigation(true);
    }
  };

  // A place in the document: where it was scrolled, at what zoom, and the
  // page being read there, so the way back to it can be named by its page.
  const currentView = () => {
    const scroller = scrollerRef.current;
    if (!scroller) return null;
    const box = scroller.getBoundingClientRect();
    const pages = [...scroller.querySelectorAll('.pdf-page[data-page]')].map((el) => {
      const rect = el.getBoundingClientRect();
      return { page: Number(el.dataset.page), top: rect.top, bottom: rect.bottom };
    });
    const page = pageAtLine(box.top + box.height * 0.3, pages);
    return { top: scroller.scrollTop, left: scroller.scrollLeft, scale, page };
  };

  const restoreView = (view) => {
    const scroller = scrollerRef.current;
    if (!scroller || !view) return;
    if (view.scale !== scale) {
      restoringView.current = view;
      setScale(view.scale);
    } else {
      scroller.scrollTo({
        top: view.top,
        left: view.left,
        behavior: 'auto',
      });
    }
  };

  const moveThroughLinks = (direction) => {
    const history = linkHistory.current;
    const from = direction === 'back' ? history.back : history.forward;
    const to = direction === 'back' ? history.forward : history.back;
    if (from.length === 0) return;
    if (exploring) {
      setExploring(null);
      setOpenCite(null);
      setReference(null);
      setReferenceError(null);
    }
    const here = currentView();
    const destination = from.pop();
    // The press belongs to the hop, not to either end of it: it goes along
    // to the other stack, so back, forward and back again still shows it.
    if (here) to.push({ ...here, origin: destination.origin, marked: destination.marked });
    renderLinkHistory((version) => version + 1);
    restoreView(destination);
    setLinkRipple(direction === 'back' && destination.origin
      ? { ...destination.origin, key: (linkRippleKey.current += 1) }
      : null);
  };
  const endLinkRipple = useEvent((key) => {
    setLinkRipple((ripple) => (ripple?.key === key ? null : ripple));
  });

  // Hiding the return pill is for good, in this browser: the user has
  // said they do not want it, so later jumps do not bring it back. What
  // they lose is only the button — [ and ] still move through the jumps,
  // and the message that confirms the choice says so.
  const hideReturnPill = () => {
    setReturnPillHidden(true);
    setReturnPillNotice(true);
    setLearnLinkNavigation(false);
    setLearnLinkClip(null);
    // Unremembered, the choice still holds for this visit.
    setFeatureState(RETURN_PILL_HIDDEN, true);
  };

  const showReturnPill = () => {
    setReturnPillHidden(false);
    setReturnPillNotice(false);
    setFeatureState(RETURN_PILL_HIDDEN, false);
  };

  // A marker clicked on the page. Another citation is somewhere the reader
  // chose to read, so an exploration ends where it is.
  const openCitation = (...args) => {
    endExploration();
    openReference(...args);
  };

  // A step to the previous or next place the paper cites the work. The next
  // marker is brought to where this one is, so the card stays put and the
  // button just pressed is under the pointer again. The first step is the
  // whole exploration's one entry in the paper's history: [ goes back to
  // where the reader was, however many steps they take.
  const stepOccurrence = (direction) => {
    const cite = openCite;
    const scroller = scrollerRef.current;
    if (!cite?.places || cite.places.length < 2 || !cite.anchor || !scroller) return;
    const at = (cite.at + direction + cite.places.length) % cite.places.length;
    const place = cite.places[at];
    const pageEl = scroller.querySelector(`[data-page="${place.page}"]`);
    if (!pageEl) return;
    if (!exploring) {
      const startView = currentView();
      if (startView) rememberJump(startView, { teach: false });
      setExploring({ startView, startPlace: cite.place });
    }
    const box = scroller.getBoundingClientRect();
    const from = cite.anchor?.isConnected ? cite.anchor.getBoundingClientRect() : null;
    const pageBox = pageEl.getBoundingClientRect();
    const target = place.boxes[0];
    const top = pageBox.top + target.y * pageBox.height;
    const left = pageBox.left + target.x * pageBox.width;
    // Across as well only when the page is wider than the window; otherwise
    // the card keeps its place across by itself (ReferenceCard).
    const wide = scroller.scrollWidth > scroller.clientWidth + 1;
    scroller.scrollTo({
      top: scroller.scrollTop + top - (from ? from.top : box.top + box.height * 0.4),
      left: scroller.scrollLeft + (wide ? left - (from ? from.left : box.left + box.width / 2) : 0),
      // At once: the card is placed against the marker as soon as it is
      // drawn, which a smooth scroll would still be carrying along.
      behavior: 'auto',
    });
    // The card waits, hidden, for the page to draw the marker it goes to.
    setOpenCite({ ...cite, place, at, anchor: null });
  };

  // The page has drawn the marker a step went to: the card hangs off it.
  const occurrenceShown = useEvent((el) => {
    setOpenCite((cite) => (cite && !cite.anchor ? { ...cite, anchor: el } : cite));
  });

  // However an exploration ends, the reader stays where it has got to; [ is
  // the way back. One that ends where it began went nowhere, and takes its
  // entry out of the history again.
  const endExploration = () => {
    if (!exploring) return;
    const back = linkHistory.current.back;
    const here = currentView();
    const start = exploring.startView;
    if (here && start && back[back.length - 1] === start && here.scale === start.scale
      && Math.abs(here.top - start.top) < 2 && Math.abs(here.left - start.left) < 2) {
      back.pop();
      renderLinkHistory((version) => version + 1);
    }
    setExploring(null);
  };

  const closeReference = () => {
    endExploration();
    setOpenCite(null);
    setReference(null);
    setReferenceError(null);
  };

  // The card is put away and the feedback dialog opens already holding
  // what the card knew, so the reader only has to say what is wrong.
  const reportCitationProblem = () => {
    setFeedbackReportError(false);
    setFeedbackContent(citationProblemReport({
      paper,
      page: openReferencePage,
      label: openCite?.label,
      referenceUuid: openCite?.referenceUuid,
      reference,
      error: referenceError,
      href: window.location.href,
    }));
    setFeedbackOpen(true);
    closeReference();
  };

  // The card closes on Escape, like every other transient thing here.
  // While exploring, ↑ and ↓ step as the card's buttons do; before the
  // first step they scroll the page as ever.
  // Fits the page again when the room beside it changes (the margin comes
  // or goes), as a resize of the window would.
  const refit = useRef(null);
  useEffect(() => {
    if (!openCite) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        closeReference();
        return;
      }
      if (exploring && (e.key === 'ArrowUp' || e.key === 'ArrowDown')
        && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && !isEditingTarget(e.target)) {
        e.preventDefault();
        stepOccurrence(e.key === 'ArrowDown' ? 1 : -1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openCite, exploring]);

  // Open at the width of the viewer, and stay fitted through actual window
  // resizes until the user picks a zoom.
  useLayoutEffect(() => {
    const el = scrollerRef.current;
    if (!doc || !el) return undefined;
    let gone = false;
    let pageWidth = defaultPageSize?.width ?? null;

    const fit = () => {
      if (gone || pageWidth == null || chosenZoom.current) return;
      // The pages' own padding on both sides: the margin, when it shows,
      // takes only room the page does not need, never room from the page.
      const room = el.clientWidth - 2 * parseFloat(getComputedStyle(el).paddingLeft);
      if (room <= 0) return; // laid out but not yet given a size
      const next = clampScale(Math.min(room, FIT_MAX_WIDTH) / pageWidth);
      setScale(next);
      setRenderScale(next);
    };

    fit();
    refit.current = fit;

    window.addEventListener('resize', fit);
    return () => {
      gone = true;
      refit.current = null;
      window.removeEventListener('resize', fit);
    };
  }, [doc, defaultPageSize]);

  useEffect(() => {
    if (scale == null) return;
    markViewerPerformance('layout-ready', { scale });
  }, [scale]);

  // Anchors run in page order, and within a page in the order they were
  // made.
  // With a project on, what the other members left joins the reader's own
  // on the pages, and every stroke is drawn in its author's colour.
  const shownAnchors = useMemo(
    () => (projectView ? [...anchors, ...projectView.anchors] : anchors),
    [anchors, projectView],
  );
  const shownInk = useMemo(
    () => (projectView
      ? [...ink.map((stroke) => inMemberInk(stroke, projectView.me)), ...projectView.ink.map((stroke) => inMemberInk(stroke, null))]
      : ink),
    [ink, projectView],
  );
  const shownClips = useMemo(
    () => (projectView ? [...clips, ...projectView.clips] : clips),
    [clips, projectView],
  );
  const numbered = useMemo(
    () => [...shownAnchors].sort(
      (a, b) =>
        (a.page ?? Infinity) - (b.page ?? Infinity) ||
        String(a.created_at).localeCompare(String(b.created_at)) ||
        String(a.uuid).localeCompare(String(b.uuid))
    ),
    [shownAnchors]
  );

  const pageVisitDig = useMemo(() => (visitDig ? { ...visitDig, me: digView?.me ?? null } : null), [visitDig, digView?.me]);
  const drawnAnchors = useMemo(() => {
    const visiting = visitAnchors.filter((pin) => !numbered.some((n) => `visiting:${n.uuid}` === pin.uuid));
    return visiting.length ? [...numbered, ...visiting] : numbered;
  }, [numbered, visitAnchors]);
  const anchorsByPage = usePageGroups(drawnAnchors, hasAnchor);
  // With a project on that shares the friend's ink, it is on the page already.
  const drawnInk = useMemo(() => {
    const visiting = visitInk.filter((stroke) => !shownInk.some((s) => `visiting:${s.uuid}` === stroke.group_uuid));
    return visiting.length ? [...shownInk, ...visiting] : shownInk;
  }, [shownInk, visitInk]);
  const inkByPage = usePageGroups(drawnInk);
  const clipsByPage = usePageGroups(shownClips);
  // The clips that can move the pages across (contentAcross.js): a floating
  // one, and a locked one over its page's edge.
  const acrossClips = useMemo(
    () => shownClips.filter((clip) => clip.frame && (clip.floating || clip.frame.x < 0 || clip.frame.x + clip.frame.w > 1)),
    [shownClips],
  );

  // The margin: every dig on the paper (the project's, else the reader's
  // own) beside the page it is about (DigMargin.jsx). One line per thing
  // dug, the paper's own at the head of the first page, the rest in
  // reading order by where their annotation sits, each dig as its
  // writer's face. It shows at every size of page and window but a
  // phone's, and the page keeps the window's middle: the margin's room is
  // kept on both sides, so a page too wide for the window with it fits a
  // little narrower.
  const viewWidth = useWidth(scrollerRef);
  const marginWriting = marginOpen?.writing ? marginOpen.key : null;
  const marginLines = useMemo(
    () => (digView && paper ? marginLinesOf({
      paper, paperDigs: digView.paperDigs, digs: digView.digs, writing: marginWriting,
      anchors: [...shownAnchors, ...anchorsIn(projectView?.places ?? [])], ink: shownInk, clips: [...shownClips, ...clipsIn(projectView?.places ?? [])],
    }) : []),
    [digView, projectView, paper?.sha256, paper?.title, shownAnchors, shownInk, shownClips, marginWriting],
  );
  const withMargin = Boolean(digView) && viewWidth > PHONE_WIDTH && marginLines.length > 0;
  useLayoutEffect(() => { refit.current?.(); }, [withMargin]);
  const marginLinesRef = useRef([]);
  marginLinesRef.current = withMargin ? marginLines : [];
  // Opening a line picks out its thing on the page, as a press on it would.
  const openInMargin = useEvent((line, dig = null, writing = false, landed = false) => {
    setMarginOpen({ key: line.key, dig, writing, landed });
    // A face opens only the dig. A link that lands on a thing picks it out
    // too, so the reader sees where they arrived.
    if (!landed) return;
    if (line.kind === 'anchor') setActiveAnchorUuid(line.annotation);
    if (line.kind === 'ink') {
      const stroke = shownInk.find((x) => x.uuid === line.annotation);
      if (stroke) setSelectedInk({ uuid: stroke.uuid, groupUuid: stroke.group_uuid || null });
    }
    if (line.kind === 'clip') setSelectedClipUuid(line.annotation);
  });
  // With a project on and the margin shown, a pin opens its thing's line
  // there rather than a card of its own; on a thing nobody has dug, a line
  // for the reader's dig, level with it, for as long as they write.
  // Reading alone, the margin has no faces to open a dig from, and the dig
  // is a card beside its thing: at the anchor, or where the ink was
  // pressed.
  const marginDigs = withMargin && Boolean(projectView);
  const inMargin = useCallback((uuid) => {
    if (!marginDigs) return null;
    const line = marginLines.find((l) => l.annotation === uuid);
    if (line) return () => openInMargin(line);
    const kind = shownAnchors.some((a) => a.uuid === uuid) ? 'anchor'
      : shownInk.some((a) => a.uuid === uuid) ? 'ink'
      : shownClips.some((a) => a.uuid === uuid) ? 'clip' : null;
    return kind ? () => openInMargin({ key: uuid, annotation: uuid, kind }, 'mine', true) : null;
  }, [marginDigs, marginLines, shownAnchors, shownInk, shownClips]);
  // Escape folds the open line and hands the keyboard back to it.
  const closeMargin = useEvent(({ refocus = false } = {}) => {
    const key = marginOpen?.key;
    setMarginOpen(null);
    if (refocus && key) {
      window.requestAnimationFrame(() => {
        scrollerRef.current?.querySelector(`.dig-margin-line[data-key="${CSS.escape(key)}"] .dig-margin-face`)?.focus({ preventScroll: true });
      });
    }
  });
  // The thing picked on the page, whose line answers it.
  const marginPicked = activeAnchorUuid ?? selectedInk?.uuid ?? selectedClipUuid ?? null;
  const pageProject = useMemo(() => (digView ? {
    uuid: digView.uuid, me: digView.me, digs: digView.digs, given: digView.given ?? null, onDigChanged: digChanged, landing, inMargin,
    // The thing whose dig the margin holds open, which opens no second
    // card beside itself.
    marginKey: marginOpen?.key ?? null,
  } : null), [digView?.uuid, digView?.me, digView?.digs, digView?.given, landing, inMargin, marginOpen?.key]);


  // A stroke appears the instant the pointer lifts and is saved behind it.
  // Waiting for the server first would make the brush feel like it was
  // dragging something heavy; if the save fails the stroke is taken back,
  // which is the honest thing to do with an annotation that was not kept.
  const drawStroke = async (stroke, record = true) => {
    if (await promptToAddForAnnotations()) return null;
    if (!annotations?.ink) return;
    const provisional = `wet-${++tempInkUuid.current}`;
    setInk((all) => [...all, { ...stroke, uuid: provisional }]);
    const saving = annotations.ink.create(stroke);
    inkSaving.current.set(provisional, saving);
    try {
      const saved = await saving;
      setInk((all) => all.map((s) => (
        s.uuid === provisional ? { ...saved, ...s, uuid: saved.uuid } : s
      )));
      if (record && saved) {
        const entry = { uuid: saved.uuid, stroke };
        remember({
          undo: async () => eraseStroke(entry.uuid, false),
          redo: async () => {
            const restored = await drawStroke(entry.stroke, false);
            entry.uuid = restored.uuid;
          },
        });
      }
      return saved;
    } catch (err) {
      setInk((all) => all.filter((s) => s.uuid !== provisional));
      setError(err.message || 'Stroke not saved.');
    } finally {
      inkSaving.current.delete(provisional);
    }
    return null;
  };

  // A browser selection is a collection of visual line fragments, sometimes
  // spanning columns or pages. Preview its page-relative geometry during the
  // drag, then finalize it as soon as the drag finishes. Off-screen PDF text
  // layers are rebuilt while the user scrolls, which invalidates a native
  // Range; Papol's snapshot remains selected until the user starts another
  // selection or uses an action.
  useEffect(() => {
    let pointerSelecting = false;
    let finishTimer = null;
    let captureQueued = false;
    let textFrame = null;
    let textTimer = null;
    let pendingTextRange = null;
    let captureVersion = 0;
    let previewingSelection = false;
    const cancelTextPreparation = () => {
      captureVersion += 1;
      if (textFrame != null) cancelAnimationFrame(textFrame);
      if (textTimer != null) window.clearTimeout(textTimer);
      textFrame = null;
      textTimer = null;
      pendingTextRange?.detach();
      pendingTextRange = null;
    };
    let lastPointer = 'mouse';
    const update = (synchronous = false, finalize = true) => {
      const selection = window.getSelection();
      const scroller = scrollerRef.current;
      if (!selection || selection.isCollapsed || !selection.rangeCount || !scroller) return false;
      const elementFor = (node) =>
        node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
      const anchor = elementFor(selection.anchorNode);
      const focusNode = elementFor(selection.focusNode);
      if (!anchor?.closest('.textLayer') || !focusNode?.closest('.textLayer')) return false;
      const range = selection.getRangeAt(0);
      const rects = selectionRects(range);
      const usable = rects.filter((rect) => rect.width > 0.5 && rect.height > 1);
      if (!usable.length) return false;
      const pageBoxes = [...scroller.querySelectorAll('.pdf-page')].map((page) => ({
        page: Number(page.dataset.page),
        box: page.getBoundingClientRect(),
      }));
      const strokes = selectionStrokes(usable, pageBoxes);
      if (!strokes.length) return false;
      const scrollerBox = scroller.getBoundingClientRect();
      const backward = !range.collapsed
        && range.startContainer === selection.focusNode
        && range.startOffset === selection.focusOffset;
      const place = selectionBarPlace(usable, {
        backward,
        bounds: { top: scrollerBox.top, bottom: scrollerBox.bottom, left: 0, right: window.innerWidth },
      });
      const snapshot = {
        strokes,
        text: null,
        left: place.left - scrollerBox.left + scroller.scrollLeft,
        top: place.top - scrollerBox.top + scroller.scrollTop,
        placement: place.placement,
        // The actions wait, mounted and placed but unseen, until the
        // selection is finished: a bar that follows the pointer along the
        // words covers the next line to be selected.
        selecting: !finalize,
      };
      if (synchronous === true) {
        flushSync(() => setSelectionPaint(snapshot));
        // WKWebView can defer compositing a newly inserted floating surface
        // until the next pointer event. A layout read here makes the toolbar
        // part of the same visual update as the completed selection.
        selectionActionsRef.current?.getBoundingClientRect();
      } else {
        setSelectionPaint(snapshot);
      }
      if (!finalize) {
        previewingSelection = true;
        return true;
      }
      previewingSelection = false;
      cancelTextPreparation();
      const textRange = range.cloneRange();
      const version = captureVersion;
      // The snapshot above now owns both the text and its page geometry. Do
      // not leave the browser Range attached to text-layer nodes that will be
      // discarded when this page scrolls out of the render window.
      // Not a finger's: on a touch screen a selection begins as one word
      // and is made longer by its handles, which are the Range's. It is
      // left, each change of it is taken up as it comes, and it is put
      // away with the actions (fingerRange, below).
      if (lastPointer === 'touch') fingerRange.current = true;
      else selection.removeAllRanges();
      // Citation-aware text cleanup measures individual characters and can be
      // expensive for a long selection. Start it only after the browser has
      // had a chance to paint the already-complete action toolbar.
      pendingTextRange = textRange;
      textFrame = requestAnimationFrame(() => {
        textFrame = null;
        textTimer = window.setTimeout(() => {
          textTimer = null;
          const text = selectedTextWithoutPdfCitations(textRange, scroller).trim();
          textRange.detach();
          if (pendingTextRange === textRange) pendingTextRange = null;
          if (version !== captureVersion) return;
          setSelectionPaint((current) => current ? { ...current, text } : current);
        }, 0);
      });
      return true;
    };
    const selectionChanged = () => {
      // Mount and position the actions, hidden, while the drag is still
      // producing a native Range. By mouseup the surface already has its
      // layer and only has to be shown, so a WebKit compositor delay cannot
      // trail the completed selection.
      if (pointerSelecting) update(!previewingSelection, false);
      else update(true);
    };
    const pointerDown = (event) => {
      lastPointer = event.pointerType;
      if (!event.target.closest?.('.textLayer')) return;
      fingerDown.current = true;
      pointerSelecting = true;
      previewingSelection = false;
      cancelTextPreparation();
      setSelectionPaint(null);
    };
    const captureFinishedSelection = () => {
      if (captureQueued) return;
      captureQueued = true;
      // Capture as soon as pointerup dispatch finishes, before the next paint.
      // Waiting for requestAnimationFrame made the actions trail the selection
      // by a visible frame, especially on slower displays.
      queueMicrotask(() => {
        captureQueued = false;
        if (update(true)) return;
        // WebKit can finish the native Range after the pointer microtask.
        // A zero-delay task is the earliest reliable fallback and still runs
        // before the next user interaction.
        if (finishTimer != null) window.clearTimeout(finishTimer);
        finishTimer = window.setTimeout(() => update(true), 0);
      });
    };
    const pointerFinished = () => {
      fingerDown.current = false;
      if (!pointerSelecting) return;
      pointerSelecting = false;
      captureFinishedSelection();
    };
    const mouseFinished = () => {
      // Safari/WebKit finalizes native text selection on mouseup, after its
      // pointerup range can still be stale. Capture again at that boundary.
      pointerSelecting = false;
      captureFinishedSelection();
    };
    // A completed PDF selection is represented by our own paint geometry and
    // text snapshot, not a live DOM Range (the selected pages may be
    // virtualized afterward), so Copy is answered here with the words as a
    // reader means them. Copy can come at any moment in a selection's life,
    // and each has its own source for the words: a Range the browser still
    // holds (the pointer is down, or WebKit has not finished it), the Range
    // set aside for the text preparation that has not run yet, or the
    // prepared snapshot. Left to itself the browser would copy the first
    // with the PDF's line breaks in it, and nothing at all for the second.
    const copy = (event) => {
      const selection = window.getSelection();
      const scroller = scrollerRef.current;
      let text = null;
      if (selection && !selection.isCollapsed && selection.rangeCount) {
        const inPaper = (node) => Boolean(
          (node?.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement)?.closest('.textLayer'),
        );
        // A selection anywhere else in the app is the browser's to copy.
        if (!inPaper(selection.anchorNode) || !inPaper(selection.focusNode)) return;
        text = selectedTextWithoutPdfCitations(selection.getRangeAt(0), scroller).trim();
      } else if (pendingTextRange) {
        text = selectedTextWithoutPdfCitations(pendingTextRange, scroller).trim();
      } else {
        text = selectionPaintRef.current?.text;
      }
      if (text) copySelectionSnapshot(event, excerptFromPaper(text, scroller));
    };
    update();
    document.addEventListener('copy', copy);
    document.addEventListener('selectionchange', selectionChanged);
    window.addEventListener('pointerdown', pointerDown, true);
    window.addEventListener('pointerup', pointerFinished, true);
    window.addEventListener('pointercancel', pointerFinished, true);
    window.addEventListener('mouseup', mouseFinished, true);
    window.addEventListener('resize', update);
    return () => {
      if (finishTimer != null) window.clearTimeout(finishTimer);
      cancelTextPreparation();
      document.removeEventListener('copy', copy);
      document.removeEventListener('selectionchange', selectionChanged);
      window.removeEventListener('pointerdown', pointerDown, true);
      window.removeEventListener('pointerup', pointerFinished, true);
      window.removeEventListener('pointercancel', pointerFinished, true);
      window.removeEventListener('mouseup', mouseFinished, true);
      window.removeEventListener('resize', update);
    };
  }, [doc, scale, paper?.sha256, source]);

  // Every stroke of the ink stroke in hand, and the pages they lie on.
  const selectedStrokes = useMemo(() => (selectedInk
    ? shownInk.filter((stroke) => (
      selectedInk.groupUuid ? stroke.group_uuid === selectedInk.groupUuid : stroke.uuid === selectedInk.uuid
    ))
    : []), [shownInk, selectedInk]);
  const selectedInkPages = useMemo(
    () => new Set(selectedStrokes.map((stroke) => stroke.page)), [selectedStrokes],
  );
  // Paint that has been dug brings its dig up when it is picked: with a
  // project on, in the margin, the same card its face there opens; alone,
  // or with no margin (a phone), as the card of its bar's pin or face,
  // where the paint was pressed. Paint nobody has dug only shows its bar.
  // A link's landing has opened the dig it asked for already, in the
  // margin, and that one is left be.
  const inkDug = useMemo(
    () => selectedStrokes.find((stroke) => digView?.digs[stroke.uuid]?.uuid) ?? null,
    [selectedStrokes, digView?.digs],
  );
  // Whether the paint in hand was dug already when it was picked. A dig
  // written while it is in hand leaves its bar, and so its card, as they
  // stand: the box stays where the reader wrote in it.
  const inkPick = useRef({ pick: null, dug: false });
  if (inkPick.current.pick !== selectedInk && (!selectedInk || selectedStrokes.length)) {
    inkPick.current = { pick: selectedInk, dug: Boolean(inkDug) };
  }

  // A selected ink stroke offers to be removed, or to send the text under it
  // to a board. The text is worked out from the annotation's shape and the text
  // layers of its pages (paintText.js); PdfPage builds those for a selected
  // annotation even where scrolling has kept them waiting, so this waits for them.
  const [inkActions, setInkActions] = useState(null);
  // Before the paint, so the stroke shows as picked and its bar together.
  useLayoutEffect(() => {
    const scroller = scrollerRef.current;
    if (!selectedStrokes.length || !scroller) {
      setInkActions(null);
      return undefined;
    }
    let cancelled = false;
    let frame = null;
    const pageElement = (n) => scroller.querySelector(`.pdf-page[data-page="${n}"]`);
    const pageSize = (el) => ({ width: Number(el.dataset.pageWidth), height: Number(el.dataset.pageHeight) });

    // Where the stroke was pressed, so the bar is under the hand: just
    // above the pointer where there is room, else just below it. Picked
    // out with no press (a link's landing), beside the end of the
    // annotation, as a selection's actions sit.
    const pressed = selectedInk?.at;
    const pressedPage = pressed && pageElement(pressed.page);
    const last = selectedStrokes[selectedStrokes.length - 1];
    const lastPage = pressedPage || pageElement(last.page);
    if (!lastPage) {
      setInkActions(null);
      return undefined;
    }
    const size = pageSize(lastPage);
    const pageBox = lastPage.getBoundingClientRect();
    const bounds = strokeBounds(last, size);
    const right = pressedPage
      ? pageBox.left + pressed.x * pageBox.width
      : pageBox.left + (bounds.right / size.width) * pageBox.width;
    const top = pressedPage
      ? pageBox.top + (1 - pressed.y) * pageBox.height - INK_BAR_REACH
      : pageBox.top + (bounds.top / size.height) * pageBox.height;
    const bottom = pressedPage
      ? pageBox.top + (1 - pressed.y) * pageBox.height + INK_BAR_REACH
      : pageBox.top + (bounds.bottom / size.height) * pageBox.height;
    const scrollerBox = scroller.getBoundingClientRect();
    const above = top - 48;
    // The bar is centred on its place; a pressed one is kept whole in the
    // window.
    const edge = pressedPage ? INK_BAR_HALF : 22;
    const position = {
      left: Math.max(edge, Math.min(window.innerWidth - edge, right)) - scrollerBox.left + scroller.scrollLeft,
      top: (above >= 8 ? above : Math.min(window.innerHeight - 44, bottom + 8)) - scrollerBox.top + scroller.scrollTop,
    };
    setInkActions({ ...position, text: null, bands: [] });

    const pageNumbers = [...new Set(selectedStrokes.map((stroke) => stroke.page))].sort((a, b) => a - b);
    const began = performance.now();
    const readText = () => {
      if (cancelled) return;
      const elements = pageNumbers.map(pageElement);
      if (!elements.every((el) => el?.dataset.text) && performance.now() - began < 4000) {
        frame = requestAnimationFrame(readText);
        return;
      }
      const pages = new Map();
      const characters = [];
      pageNumbers.forEach((n, index) => {
        const el = elements[index];
        if (!el?.dataset.text) return;
        const pageUnits = pageSize(el);
        pages.set(n, pageUnits);
        const within = selectedStrokes
          .filter((stroke) => stroke.page === n)
          .map((stroke) => strokeBounds(stroke, pageUnits))
          .reduce((a, b) => ({
            left: Math.min(a.left, b.left),
            right: Math.max(a.right, b.right),
            top: Math.min(a.top, b.top),
            bottom: Math.max(a.bottom, b.bottom),
          }));
        characters.push(...pageCharacters(el, within));
      });
      const { text, bands } = textUnderStrokes(characters, selectedStrokes, pages);
      setInkActions((current) => current && { ...current, text: excerptFromPaper(text, scrollerRef.current), bands });
    };
    readText();
    return () => {
      cancelled = true;
      if (frame != null) cancelAnimationFrame(frame);
    };
  }, [selectedStrokes, scale]);

  const removeSelectedInk = () => {
    const [first] = selectedStrokes;
    if (!first) return;
    setSelectedInk(null);
    eraseStroke(first.uuid);
  };

  const openSendPaint = () => {
    if (!inkActions?.text || !inkActions.bands.length) return;
    const { text, bands } = inkActions;
    setSelectedInk(null);
    openSendText(text, bands);
  };

  // The selected words, painted: every line of them one stroke of a group.
  // Answers the strokes as they were saved.
  const inkSelection = async () => {
    if (!selectionPaint) return [];
    if (await promptToAddForAnnotations()) return [];
    const groupUuid = crypto.randomUUID();
    const specs = selectionPaint.strokes.map((fragment) => ({
        ...fragment,
        group_uuid: groupUuid,
        color: inkColor,
        opacity: inkOpacity,
        shape: 'flat',
      }));
    window.getSelection()?.removeAllRanges();
    setSelectionPaint(null);
    const results = await Promise.all(specs.map((stroke) => drawStroke(stroke, false)));
    const entries = results
      .map((stroke, index) => stroke && ({ uuid: stroke.uuid, stroke: specs[index] }))
      .filter(Boolean);
    if (!entries.length) return [];
    remember({
      undo: async () => Promise.all(entries.map((entry) => eraseStroke(entry.uuid, false))),
      redo: async () => {
        const restored = await Promise.all(
          entries.map((entry) => drawStroke(entry.stroke, false))
        );
        restored.forEach((stroke, index) => { entries[index].uuid = stroke.uuid; });
      },
    });
    return entries.map((entry) => ({ uuid: entry.uuid, groupUuid }));
  };

  // Paint only paints: the paint is not picked out, so no bar shows over
  // it until the reader presses it.
  const paintSelection = async () => { await inkSelection(); };

  // Dig: the selected words are painted, and the paint is picked out with
  // its dig open beside it, ready to be written.
  const digSelection = async () => {
    const [first] = await inkSelection();
    if (first) setSelectedInk({ ...first, dig: true });
  };

  // The boards stay from the last send, so the sheet opens with them and
  // refreshes them in place.
  const closeSendSelection = () => {
    setSendSelection(null);
    setSendError(null);
    setSendComplete(false);
  };

  // Define: the selected words, and then which definition is theirs.
  const openDefine = () => {
    const term = definableTerm(selectionPaint?.text);
    if (!term) return;
    window.getSelection()?.removeAllRanges();
    setSelectionPaint(null);
    setDefining({ term, busy: false, error: null });
  };

  const openSendSelection = () => {
    if (!selectionPaint?.text) return;
    if (source?.annotationsRequireNook) {
      void promptToAddForAnnotations();
      return;
    }
    const { text, strokes } = selectionPaint;
    window.getSelection()?.removeAllRanges();
    setSelectionPaint(null);
    openSendText(text, strokes);
  };

  // Where the sheet opens set to: where the last send went, if that is
  // still there, else the first board, else the Lounge.
  const sendPick = (picked, boards) => {
    if (picked === LOUNGE && source?.threads) return picked;
    if (boards.some((board) => board.uuid === picked)) return picked;
    return boards[0]?.uuid || (source?.threads ? LOUNGE : '');
  };

  // The send sheet for text and the line bands it sits in: what a selection,
  // or an ink stroke, sends to a board. The bands become the backlink's
  // highlight.
  const openSendText = async (text, strokes) => {
    const first = strokes[0];
    setSendSelection({
      text: excerptFromPaper(text, scrollerRef.current),
      comment: '',
      page: first.page,
      y: first.points[0]?.y ?? 0.5,
      strokes,
    });
    setSendError(null);
    setSendComplete(false);
    try {
      const boards = await listBoards();
      setSendBoards(boards);
      setSendTo((picked) => sendPick(picked, boards));
    } catch (e) {
      setSendError(e.status === 401 ? 'Sign in to send this.' : e.message);
    }
  };

  // Sends what the sheet holds where it is set to: staged on a board, with
  // a backlink to this place, or started as a thread in the Lounge, which
  // keeps the place itself.
  const sendSelectionOn = async () => {
    if (!sendSelection || !sendTo || (sendSelection.kind !== 'clip' && !sendSelection.text.trim())) return;
    setSendBusy(true);
    setSendError(null);
    // The place as the viewer writes it in its address: the page, how far
    // down it, and the highlight drawn on arriving there.
    const place = { page: sendSelection.page, y: sendSelection.y };
    if (sendSelection.kind === 'clip') {
      const box = sendSelection.box;
      place.box = btoa(JSON.stringify([
        sendSelection.page, box.x, box.y, box.w, box.h,
      ].map((value) => Number(value.toFixed(5)))));
    } else {
      place.mark = btoa(JSON.stringify(sendSelection.strokes.map((stroke) => [
        stroke.page,
        Number(stroke.points[0].x.toFixed(5)),
        Number(stroke.points[1].x.toFixed(5)),
        Number(stroke.points[0].y.toFixed(5)),
        Number(stroke.width.toFixed(5)),
      ])));
    }
    try {
      if (sendTo === LOUNGE) {
        await source.threads.start({
          ...place,
          y: Math.min(1, Math.max(0, place.y)),
          words: sendSelection.comment.trim() || null,
          ...(sendSelection.kind === 'clip' ? { blob: sendSelection.blob } : { excerpt: sendSelection.text.trim() }),
        });
        setSendComplete(LOUNGE);
        return;
      }
      // The desktop viewer itself has a tauri:// URL, which the backend rejects
      // (and which would be useless outside this Mac). Keep board backlinks on
      // the canonical hosted viewer while preserving the current paper query.
      const backlink = new URL(backendPath('/viewer/'), window.location.href);
      backlink.search = window.location.search;
      backlink.hash = window.location.hash;
      backlink.searchParams.delete('anchor');
      backlink.searchParams.delete('mark');
      backlink.searchParams.set('page', String(place.page));
      backlink.searchParams.set('y', String(place.y));
      if (place.box) backlink.searchParams.set('box', place.box);
      else backlink.searchParams.set('mark', place.mark);
      const sourceLabel = `${paper?.title || 'Paper'}, page ${sendSelection.page}`;
      if (sendSelection.kind === 'clip') {
        await stageBoardClip(sendTo, {
          blob: sendSelection.blob,
          comment: sendSelection.comment.trim(),
          sourceUrl: backlink.href,
          sourceLabel,
        });
      } else {
        await stageBoardExcerpt(sendTo, {
          excerpt_text: sendSelection.text.trim(),
          content: sendSelection.comment.trim() || null,
          source_url: backlink.href,
          source_label: sourceLabel,
        });
      }
      setSendComplete(true);
    } catch (e) {
      setSendError(e.status === 401 ? 'Sign in to send this.' : e.message);
    } finally {
      setSendBusy(false);
    }
  };

  // The uuid the server knows this stroke by, waiting for it if the stroke is
  // still on its way there.
  //
  // Rubbing out a stroke drawn a moment ago used to send its temporary uuid
  // to the server, which refused it — and refusing is not a 404, so the
  // stroke was put back. Worse, the save landing in the meantime tried to
  // swap the temporary uuid for the real one on a list the stroke had already
  // been taken out of, so it came back wearing a name the server had never
  // heard of and could not be erased again until the page was reloaded.
  // Which is exactly what it looked like from the outside.
  const settledInkUuid = async (uuid) => {
    if (!String(uuid).startsWith('wet-')) return uuid;
    const saving = inkSaving.current.get(uuid);
    if (!saving) return null;
    try {
      return (await saving)?.uuid ?? null;
    } catch {
      return null; // it was never saved, so there is nothing to erase
    }
  };

  // Carried on screen as it is dragged and written down when it is put
  // down, so the page keeps up with the hand and the server hears once.
  const moveStroke = async (uuid, points, record = true) => {
    if (!annotations?.ink?.move) return;
    const was = inkRef.current.find((s) => s.uuid === uuid);
    if (!was) return;
    const members = was.group_uuid
      ? inkRef.current.filter((s) => s.group_uuid === was.group_uuid)
      : [was];
    const dx = points[0].x - was.points[0].x;
    const dy = points[0].y - was.points[0].y;
    const clamp = (value) => Math.min(1, Math.max(0, value));
    const moves = members.map((stroke) => ({
      uuid: stroke.uuid,
      before: stroke.points,
      after: stroke.uuid === uuid
        ? points
        : stroke.points.map((point) => ({
            x: clamp(point.x + dx),
            y: clamp(point.y + dy),
          })),
    }));
    const movedByUuid = new Map(moves.map((move) => [move.uuid, move.after]));
    setInk((all) => all.map((stroke) => (
      movedByUuid.has(stroke.uuid)
        ? { ...stroke, points: movedByUuid.get(stroke.uuid) }
        : stroke
    )));
    try {
      const saved = await Promise.all(moves.map(async (move) => {
        const real = await settledInkUuid(move.uuid);
        return real == null ? null : annotations.ink.move(real, move.after);
      }));
      if (record && saved.some(Boolean)) {
        const first = moves[0];
        remember({
          undo: () => moveStroke(first.uuid, first.before, false),
          redo: () => moveStroke(first.uuid, first.after, false),
        });
      }
      return saved.find((stroke) => stroke?.uuid === uuid) || saved.find(Boolean);
    } catch (err) {
      const beforeByUuid = new Map(moves.map((move) => [move.uuid, move.before]));
      setInk((all) => all.map((stroke) => (
        beforeByUuid.has(stroke.uuid)
          ? { ...stroke, points: beforeByUuid.get(stroke.uuid) }
          : stroke
      )));
      setError(err.message || 'Stroke not moved.');
    }
  };

  const eraseStroke = async (uuid, record = true) => {
    // Ink in a reading opened by link is picked out to read its dig, and
    // is not the reader's to erase: its source removes nothing.
    if (!annotations?.ink?.remove) return;
    // Only while this one is in the air. The eraser asks on every movement
    // of the pointer, several times in a frame, and `ink` is whatever it
    // was when the render began — so without this the same stroke is asked
    // for twice, the first delete succeeds, the second comes back "no such
    // stroke", and the error path puts the stroke back.
    //
    // It has to be let go of afterwards, and for a while it was not: ids
    // stayed in here for the life of the page. SQLite hands out the uuid of
    // the last row again when that row has been deleted, so the next stroke
    // drawn after erasing one is very often given the same number — and
    // arrived already on the list of things not to erase. It could not be
    // rubbed out at all until the page was reloaded, which emptied the set.
    // That is the bug this looked like from the outside, and an uuid is the
    // server's business anyway: nothing here should assume one is never
    // used twice.
    if (erasing.current.has(uuid)) return;
    // Whatever the eraser was over, it was over: the page is rendering it,
    // which is a better witness than this render's copy of the list.
    const target = inkRef.current.find((s) => s.uuid === uuid);
    const gone = target?.group_uuid
      ? inkRef.current.filter((s) => s.group_uuid === target.group_uuid)
      : target ? [target] : [];
    if (!gone.length) return;
    const goneUuids = new Set(gone.map((stroke) => stroke.uuid));
    gone.forEach((stroke) => erasing.current.add(stroke.uuid));
    setInk((all) => all.filter((s) => !goneUuids.has(s.uuid)));
    try {
      const realUuids = await Promise.all(gone.map((stroke) => settledInkUuid(stroke.uuid)));
      await Promise.all(realUuids.filter((real) => real != null).map((real) => annotations.ink.remove(real)));
      if (record) {
        const entries = gone.map((stroke, index) => ({
          uuid: realUuids[index],
          stroke: (({ uuid: _id, ...spec }) => spec)(stroke),
        }));
        remember({
          undo: async () => {
            const restored = await Promise.all(
              entries.map((entry) => drawStroke(entry.stroke, false))
            );
            restored.forEach((stroke, index) => { entries[index].uuid = stroke.uuid; });
          },
          redo: () => eraseStroke(entries[0].uuid, false),
        });
      }
    } catch (err) {
      // A stroke the server does not have is a stroke that is gone, which
      // is what was wanted; anything else is a failure worth undoing.
      if (err.status === 404) return;
      setInk((all) => [...all, ...gone]);
      setError(err.message || 'Stroke not erased.');
    } finally {
      gone.forEach((stroke) => erasing.current.delete(stroke.uuid));
    }
  };

  const animalsByPage = useMemo(() => {
    const map = new Map();
    for (const animalRecord of placedAnimals) {
      if (!map.has(animalRecord.page)) map.set(animalRecord.page, []);
      map.get(animalRecord.page).push(animalRecord);
    }
    return map;
  }, [placedAnimals]);

  // React owns arrivals and departures; PdfPage mutates motion between them.
  const dropAnimal = (page, at, kind = animal, record = true) => {
    const placed = createPlacedAnimal({
      id: `animal-${(nextAnimalId.current += 1)}`,
      kind,
      page,
      x: at.x,
      y: at.y,
      activityScale: animalActivity,
    });
    setPlacedAnimals((herd) => [...herd, placed]);
    if (record) {
      const entry = { animal: placed };
      remember({
        undo: () => eraseAnimal(entry.animal.id, false),
        redo: () => {
          entry.animal = dropAnimal(
            entry.animal.page,
            { x: entry.animal.x, y: entry.animal.y },
            entry.animal.kind,
            false,
          );
        },
      });
    }
    return placed;
  };

  // Scatter a little menagerie through what the user can see right now.
  // Screen points are converted back into coordinates belonging to the
  // nearest sheet, so animals may also land naturally in a visible gutter.
  const waveAnimalWand = () => {
    const placements = randomViewportPlacements(
      scrollerRef.current,
      ANIMALS.map(({ id }) => id),
      10
    );
    const now = performance.now();
    const arrivals = placements.map((placement) => createPlacedAnimal({
      ...placement,
      id: `animal-${(nextAnimalId.current += 1)}`,
      activityScale: animalActivity,
      now,
    }));
    if (arrivals.length) {
      setPlacedAnimals((herd) => [...herd, ...arrivals]);
      const entry = { animals: arrivals };
      remember({
        undo: () => {
          const ids = new Set(entry.animals.map((placed) => placed.id));
          setPlacedAnimals((herd) => herd.filter((placed) => !ids.has(placed.id)));
        },
        redo: () => {
          entry.animals = entry.animals.map((placed) => createPlacedAnimal({
            ...placed,
            id: `animal-${(nextAnimalId.current += 1)}`,
          }));
          setPlacedAnimals((herd) => [...herd, ...entry.animals]);
        },
      });
    }
  };

  const moveAnimal = (id, at, record = true) => {
    const animalRecord = animalsRef.current.find((candidate) => candidate.id === id);
    if (!animalRecord) return;
    const before = { x: animalRecord.x, y: animalRecord.y, page: animalRecord.page };
    Object.assign(animalRecord, at);
    setPlacedAnimals((herd) => [...herd]);
    if (record) remember({
      undo: () => moveAnimal(id, before, false),
      redo: () => moveAnimal(id, at, false),
    });
  };

  const eraseAnimal = (id, record = true) => {
    const gone = animalsRef.current.find((placed) => placed.id === id);
    setPlacedAnimals((herd) => herd.filter((placed) => placed.id !== id));
    if (record && gone) {
      const entry = { animal: gone };
      remember({
        undo: () => setPlacedAnimals((herd) => [...herd, entry.animal]),
        redo: () => eraseAnimal(entry.animal.id, false),
      });
    }
  };

  useEffect(() => {
    if (!animalFollow || placedAnimals.length === 0) {
      for (const cow of placedAnimals) {
        cow.followTarget = null;
        cow.followPage = false;
        cow.viewportFollowing = false;
        cow.viewportOutsideAt = 0;
      }
      return undefined;
    }
    const guide = () => {
      const scroller = scrollerRef.current;
      if (!scroller) return;
      const box = scroller.getBoundingClientRect();
      let crossed = false;
      for (const cow of placedAnimals) {
        let cowCrossed = false;
        cow.followPage = true;
        let currentEl = scroller.querySelector(`[data-page="${cow.page}"]`);
        if (!currentEl) continue;
        let currentRect = currentEl.getBoundingClientRect();

        // Coordinate ownership changes only after the animal itself walks
        // through the physical midpoint of a gutter. It is unrelated to
        // which page happens to cross the browser's centre line.
        const nextEl = scroller.querySelector(`[data-page="${cow.page + 1}"]`);
        if (nextEl) {
          const nextRect = nextEl.getBoundingClientRect();
          const halfGap = Math.max(0, nextRect.top - currentRect.bottom) / 2;
          const edge = -halfGap / currentRect.height;
          if (cow.y <= edge && cow.vy < -1e-7) {
            cow.page += 1;
            cow.y = 1 + halfGap / nextRect.height;
            currentEl = nextEl;
            currentRect = nextRect;
            crossed = true;
            cowCrossed = true;
          }
        }
        const previousEl = scroller.querySelector(`[data-page="${cow.page - 1}"]`);
        if (!cowCrossed && previousEl) {
          const previousRect = previousEl.getBoundingClientRect();
          const halfGap = Math.max(0, currentRect.top - previousRect.bottom) / 2;
          const edge = 1 + halfGap / currentRect.height;
          if (cow.y >= edge && cow.vy > 1e-7) {
            cow.page -= 1;
            cow.y = -halfGap / previousRect.height;
            currentEl = previousEl;
            currentRect = previousRect;
            crossed = true;
            cowCrossed = true;
          }
        }

        // Focus is a continuous rectangle in browser coordinates. If the
        // animal is already comfortably visible it stays where it is. If
        // not, steer to the nearest point inside that rectangle, expressed
        // in the current page's coordinates—even when that point lies
        // beyond the page and across one or more gray gutters.
        const outerLeft = box.left + box.width * 0.10;
        const outerRight = box.right - box.width * 0.10;
        const outerTop = box.top + box.height * 0.10;
        const outerBottom = box.bottom - box.height * 0.10;
        const settleLeft = box.left + box.width * 0.13;
        const settleRight = box.right - box.width * 0.13;
        const settleTop = box.top + box.height * 0.13;
        const settleBottom = box.bottom - box.height * 0.13;
        const screenX = currentRect.left + cow.x * currentRect.width;
        const screenY = currentRect.top + (1 - cow.y) * currentRect.height;
        const outside = screenX < outerLeft || screenX > outerRight
          || screenY < outerTop || screenY > outerBottom;
        const settleSlop = 6;
        const settled = screenX >= settleLeft - settleSlop && screenX <= settleRight + settleSlop
          && screenY >= settleTop - settleSlop && screenY <= settleBottom + settleSlop;
        if (cow.viewportFollowing && settled) {
          cow.viewportFollowing = false;
          cow.viewportOutsideAt = 0;
        } else if (!cow.viewportFollowing && outside) {
          if (!cow.viewportOutsideAt) cow.viewportOutsideAt = performance.now();
          // Different animals notice that they have fallen behind at
          // different times. This grace period prevents a scroll from
          // producing an immediate, conspicuous synchronized response.
          const grace = 650 + (cow.seed || 0.5) * 950;
          if (performance.now() - cow.viewportOutsideAt >= grace) cow.viewportFollowing = true;
        } else if (!outside) {
          cow.viewportOutsideAt = 0;
        }
        if (cow.viewportFollowing) {
          const targetX = Math.max(settleLeft, Math.min(settleRight, screenX));
          const targetY = Math.max(settleTop, Math.min(settleBottom, screenY));
          cow.followTarget = {
            x: (targetX - currentRect.left) / currentRect.width,
            y: 1 - (targetY - currentRect.top) / currentRect.height,
          };
          cow.followPrecision = Math.max(0.003, 4 / currentRect.width);
        } else {
          cow.followTarget = null;
          cow.followPrecision = null;
        }

        if (cow.act && cow.followTarget && !cow.act.walks) cow.until = 0;
      }
      if (crossed) setPlacedAnimals((herd) => [...herd]);
    };
    guide();
    const timer = window.setInterval(guide, 50);
    return () => window.clearInterval(timer);
  }, [animalFollow, placedAnimals]);

  // Zooming keeps the spot under the cursor under the cursor.
  //
  // The focal point is recorded as a fraction of a particular page, and the
  // scroll is corrected in a layout effect — after React has committed the
  // new sizes, before the browser paints. Page sizes are arithmetic from
  // `scale`, so by then the DOM is already correct and nothing has to be
  // waited for. Polling for the resize instead let overlapping zooms and
  // scrolls each apply a stale correction, which is what made zooming
  // drift.
  const focus = useRef(null);
  const zoomPages = useRef(null);
  if (zoomPages.current == null) {
    zoomPages.current = createZoomPageCache();
  }

  const captureFocus = (at) => {
    const el = scrollerRef.current;
    if (!el) return null;
    const box = el.getBoundingClientRect();
    const cx = at ? at.x : box.left + box.width / 2;
    const cy = at ? at.y : box.top + box.height / 2;

    // Binary-search the vertically ordered sheets: a handful of rectangle
    // reads. Asking the browser what is under the pointer instead
    // (elementFromPoint) hit-tests every span of every text layer — about
    // 4ms a zoom frame in WebKit on a text-dense paper, against almost
    // nothing for the reads.
    const pages = zoomPages.current.get(el).map(({ page }) => page);
    const boxes = new Map();
    const boxFor = (index) => {
      if (!boxes.has(index)) boxes.set(index, pages[index].getBoundingClientRect());
      return boxes.get(index);
    };
    let pageEl = null;
    let low = 0;
    let high = pages.length - 1;
    while (low <= high) {
      const middle = (low + high) >> 1;
      const r = boxFor(middle);
      if (cy < r.top) high = middle - 1;
      else if (cy > r.bottom) low = middle + 1;
      else {
        pageEl = pages[middle];
        break;
      }
    }
    if (!pageEl && pages.length) {
      const candidates = [low - 1, low].filter((index) => index >= 0 && index < pages.length);
      pageEl = candidates.reduce((nearest, index) => {
        const r = boxFor(index);
        const gap = cy < r.top ? r.top - cy : Math.max(0, cy - r.bottom);
        return !nearest || gap < nearest.gap ? { el: pages[index], gap } : nearest;
      }, null)?.el;
    }
    if (!pageEl) return null;

    const r = pageEl.getBoundingClientRect();
    return {
      page: pageEl.dataset.page,
      element: pageEl,
      fx: (cx - r.left) / r.width,
      fy: (cy - r.top) / r.height,
      cx,
      cy,
    };
  };

  // The zoom a gesture has reached. While fingers move it runs ahead of
  // `scale`: each frame goes straight into the pages' geometry, and the rest
  // of the viewer — React, and every effect that reads the zoom — hears of
  // it once, when the gesture pauses, which is also when the pages are
  // redrawn sharp.
  const liveScale = useRef(null);
  const zoomCommit = useRef(null);
  // The spot a gesture zooms about, held while the pointer stays put:
  // measured again every frame, each scroll position's rounding would be
  // taken for movement and the page would creep out from under the pointer.
  const gestureFocus = useRef(null);

  // Page geometry for a zoom: three style values a page, straight onto the
  // DOM, so React does not reconcile every stroke, pin, clip and link on
  // every sheet for a scale-only change. PdfPage's memo comparator mirrors
  // this boundary.
  const widestPage = useRef(0);
  const applyScale = (value) => {
    const el = scrollerRef.current;
    if (!el || value == null) return;
    if (el.dataset.scale != null && el.dataset.scale !== String(value)) pinFloating(el);
    el.dataset.scale = String(value);
    let widest = 0;
    for (const { page: pageEl, inner } of zoomPages.current.get(el)) {
      const width = Number(pageEl.dataset.pageWidth);
      const height = Number(pageEl.dataset.pageHeight);
      const drawnAt = Number(pageEl.dataset.renderScale);
      if (!width || !height) continue;
      widest = Math.max(widest, width * value);
      pageEl.style.width = `${width * value}px`;
      pageEl.style.height = `${height * value}px`;
      pageEl.style.setProperty('--page-h', `${height * value}px`);
      if (inner && drawnAt) {
        inner.style.transform = value === drawnAt ? '' : `scale(${value / drawnAt})`;
        // Pins and their bar scale back by as much, so they keep their size.
        inner.style.setProperty('--unzoom', value === drawnAt ? '1' : String(drawnAt / value));
      }
    }
    widestPage.current = widest;
    settleAcross();
    // What sits beside a spot on a page moves with it in this same frame.
    el.dispatchEvent(new Event(PAGES_ZOOMED));
  };

  // Across, the viewer's middle is the middle of everything in it to read:
  // the paper and the clips over its edge (contentAcross.js). The pages
  // and the floating clips are moved together by that much, straight onto
  // the DOM as a zoom is: `left` on each sheet, which a floating clip's own
  // place in the window does not follow, and `translate` on each floating
  // clip. ClipBox reads data-across to reckon a gesture from where its clip
  // is seen.
  const across = useRef({ at: 0, nudge: 0, land: 0, frame: null, room: null, pushed: null, settled: false });
  // Through a zoom, each of the reader's floating clips keeps its middle on
  // the spot of the paper it was over: a clip set by a word stays by that
  // word as the paper grows or shrinks under it, and a clip whose middle is
  // off the paper stays as far from the paper's edge. The spot is taken once, as
  // the zoom begins (pinFloating), and the clip is put back over it after
  // every step (followPins). How far each clip has gone since its frame
  // was last kept, in CSS pixels by clip, is written with the pages' move
  // in its `translate`; once the scale settles the frames are kept
  // (keepCarried) and this is emptied. A clip is never followed out of
  // reach: FLOAT_HOLD of it stays in the viewer.
  const carried = useRef(new Map());
  const pins = useRef(null);
  const ownClips = useRef(clips);
  ownClips.current = clips;
  // A middle on the paper is a share of the page; one off the paper is as
  // many pixels from the edge it is past, and stays that far from it.
  const pinAlong = (at, start, length) => (at < start ? { from: 0, off: at - start }
    : at > start + length ? { from: 1, off: at - start - length }
      : { from: (at - start) / length, off: 0 });
  // Across, all of it is reckoned from the clips' frames and the paper's
  // width, with the paper in the viewer's middle, and none of it read off
  // the page: a clip's box is a frame behind its frame when the viewer has
  // just changed size, and the pages may be mid-glide.
  const middleAcross = (clip, viewerWidth) => {
    const held = carried.current.get(clip.uuid);
    return (clip.frame.x + clip.frame.w / 2) * viewerWidth + (held?.frame === clip.frame ? held.by : 0);
  };
  const ownFloating = () => ownClips.current.filter((clip) => clip.floating && clip.frame && !theirs(clip.uuid));
  const pinFloating = (el) => {
    if (pins.current) return;
    // A viewer that has just changed width has carried them off already.
    restoreRest(el);
    pins.current = [];
    const paper = widestPage.current;
    const own = paper > 0 ? ownFloating() : [];
    if (!own.length) return;
    const viewer = el.getBoundingClientRect();
    const sheets = [...el.children].filter((child) => child.classList.contains('pdf-page'));
    for (const clip of own) {
      const held = carried.current.get(clip.uuid);
      const y = viewer.top + (clip.frame.y + clip.frame.h / 2) * viewer.height + (held?.frame === clip.frame ? held.down : 0);
      let sheet = null;
      let away = Infinity;
      for (const candidate of sheets) {
        const r = candidate.getBoundingClientRect();
        const d = y < r.top ? r.top - y : Math.max(0, y - r.bottom);
        if (d < away) { away = d; sheet = candidate; }
      }
      const r = sheet?.getBoundingClientRect();
      if (!r?.height) continue;
      pins.current.push({
        clip,
        sheet,
        across: pinAlong(middleAcross(clip, viewer.width), (el.clientWidth - paper) / 2, paper),
        down: pinAlong(y, r.top, r.height),
      });
    }
  };
  const shownAcross = useRef(acrossClips);
  shownAcross.current = acrossClips;
  const followPins = (el) => {
    if (!pins.current?.length) {
      // No clip to move; the step's scroll can still have brought a locked
      // clip further into sight, or out of it.
      if (!shownAcross.current.length) return false;
      putAcross(el, across.current.at);
      return settleAcross();
    }
    const viewer = el.getBoundingClientRect();
    const paper = widestPage.current;
    for (const pin of pins.current) {
      if (!pin.sheet.isConnected) continue;
      const { frame } = pin.clip;
      const r = pin.sheet.getBoundingClientRect();
      // Across, the clip goes wherever its spot does: past the viewer's
      // edge it is scrolled to, as the paper's own edge is. Down, where
      // nothing scrolls to it, it stays in reach.
      const by = (el.clientWidth - paper) / 2 + pin.across.from * paper + pin.across.off
        - (frame.x + frame.w / 2) * viewer.width;
      const height = frame.h * viewer.height;
      const holdY = Math.min(FLOAT_HOLD, height);
      const top = Math.min(viewer.bottom - holdY, Math.max(viewer.top + holdY - height, r.top + pin.down.from * r.height + pin.down.off - height / 2));
      carried.current.set(pin.clip.uuid, { frame, by, down: top - (viewer.top + frame.y * viewer.height) });
    }
    putAcross(el, across.current.at);
    // The clips where they now are can change how the pages stand (whether
    // they fit with their clips, and where): true then, for the step to
    // put the spot under the pointer back.
    return settleAcross();
  };
  const carriedBy = (clip) => {
    const held = carried.current.get(clip.uuid);
    return held?.frame === clip.frame ? held.by : 0;
  };
  // A floating clip's frame says where it is with the paper in the viewer's
  // middle; `seen` is how far the paper is from there now (the move above,
  // or how far a paper wider than the viewer is scrolled), which the clip
  // goes with: across, a floating clip is the paper's.
  const putFloating = (el, seen) => {
    if (seen) el.dataset.across = String(seen);
    else delete el.dataset.across;
    for (const clip of el.querySelectorAll('.paper-clip[data-float]')) {
      const gone = carried.current.get(clip.dataset.float);
      const by = seen + (gone?.by ?? 0);
      const down = gone?.down ?? 0;
      clip.style.translate = by || down ? `${by}px ${down}px` : '';
    }
  };
  // How far the paper is seen from the viewer's middle, measured.
  const seenAcross = (el) => {
    const sheet = el.querySelector(':scope > .pdf-page');
    if (!sheet) return 0;
    const r = sheet.getBoundingClientRect();
    return Math.round(r.left - el.getBoundingClientRect().left - (el.clientWidth - r.width) / 2);
  };
  const acrossRoom = useRef(null);
  const putAcross = (el, value) => {
    const state = across.current;
    state.at = value;
    // The paper and the clips past its edges, wider together than the
    // viewer, scroll across: a spacer as wide as the paper and the room
    // the clips take either side (state.room), and each sheet set in it
    // after the room on the left, so a clip is scrolled to as the paper's
    // own edge is. `nudge` is what is left of a glide (settleAcross).
    const fits = 'fitsAcross' in el.dataset;
    const room = fits ? null : state.room;
    const roomy = Boolean(room && (room.left || room.right));
    const widest = widestPage.current;
    let inner = 0;
    if (roomy) {
      const style = getComputedStyle(el);
      inner = el.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
    }
    if (acrossRoom.current) acrossRoom.current.style.width = roomy ? `${room.left + widest + room.right}px` : '';
    const scaleNow = Number(el.dataset.scale) || 0;
    for (const child of el.children) {
      const sheet = child.classList.contains('pdf-page');
      if (!sheet && !child.classList.contains('animal-gutter')) continue;
      let by = fits ? value : 0;
      if (roomy) {
        // Where the sheet would lie of itself (in the middle, or from the
        // start once it is wider than the room there is), to where it
        // belongs in the spacer.
        const width = sheet ? (Number(child.dataset.pageWidth) * scaleNow || widest) : inner;
        by = Math.round(room.left + (widest - width) / 2 - Math.max(0, (inner - width) / 2) + state.land);
      }
      by += state.nudge;
      child.style.left = by ? `${by}px` : '';
    }
    // The room on the left pushes the paper along: scrolled by as much, it
    // stays where it was seen.
    const pushed = roomy ? room.left : 0;
    if (state.pushed != null && !fits && pushed !== state.pushed) el.scrollLeft += pushed - state.pushed;
    state.pushed = fits ? null : pushed;
    putFloating(el, fits ? value + state.nudge : seenAcross(el));
  };
  // Settled again whenever what it is reckoned from changes: a clip, the
  // scale, the window, and the pages scrolling a locked clip in or out of
  // sight. `glide` carries the pages there over a moment, for a change the
  // reader made or scrolled into; a zoom or a window resizing is already
  // moving everything, and they go at once.
  const settleAcross = useEvent((glide = false) => {
    const el = scrollerRef.current;
    if (!el) return false;
    const state = across.current;
    const widest = widestPage.current
      || Math.max(0, ...[...el.children].map((child) => (child.classList.contains('pdf-page') ? child.offsetWidth : 0)));
    const viewer = el.clientWidth;
    let found = [];
    if (acrossClips.length && widest > 0) {
      const viewerBox = el.getBoundingClientRect();
      const seen = carried.current.size
        ? acrossClips.map((clip) => {
            const gone = carriedBy(clip);
            return gone ? { ...clip, frame: { ...clip.frame, x: clip.frame.x + gone / viewerBox.width } } : clip;
          })
        : acrossClips;
      found = clipsAcross({
        clips: seen,
        viewerBox,
        viewer,
        pageBox: (n) => el.querySelector(`:scope > .pdf-page[data-page="${n}"]`)?.getBoundingClientRect(),
      });
    }
    const room = contentReach({ viewer, paper: widest, clips: found });
    const fits = widest > 0 && widest + room.left + room.right <= viewer + 0.5;
    // Fitting, the paper and its clips stand in the middle together; not,
    // they scroll.
    const to = fits && found.length
      ? contentShift({ viewer, paper: widest, clips: found, reserve: withMargin ? MARGIN_GAP + MARGIN_WIDTH : 0 })
      : 0;
    // Coming to fit, the paper is brought by degrees to where it will
    // stand then (contentLanding), over the last of what it overhangs.
    let land = 0;
    if (!fits && widest > 0) {
      const landing = contentLanding({ viewer, room, reserve: withMargin ? MARGIN_GAP + MARGIN_WIDTH : 0 });
      const over = widest + room.left + room.right - viewer;
      land = landing * Math.min(1, Math.max(0, 1 - over / (96 + 2 * Math.abs(landing))));
    }
    const fitted = 'fitsAcross' in el.dataset;
    const same = state.settled && fits === fitted && to === state.at && widest === state.widest && land === state.land
      && (fits || (state.room?.left === room.left && state.room?.right === room.right));
    if (same) {
      // Nothing of the clips' has changed; the pages are still held in
      // the middle of whatever room the window now has.
      holdAcross(el, widest, widest + room.left + room.right);
      return false;
    }
    state.widest = widest;
    const gliding = glide && state.settled && !el.classList.contains('zooming')
      && !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    // Where the paper is seen before and after: a glide starts from the
    // difference and lets it out.
    const sheet = gliding ? el.querySelector(':scope > .pdf-page') : null;
    const before = sheet ? sheet.getBoundingClientRect().left : 0;
    state.room = room;
    state.land = land;
    state.settled = true;
    holdAcross(el, widest, widest + room.left + room.right);
    putAcross(el, to);
    if (fitted && !fits && widest <= viewer && !el.classList.contains('zooming')) {
      // The paper fits and its clips do not: it is shown whole, as near
      // the middle of them all as that allows.
      const pad = parseFloat(getComputedStyle(el).paddingLeft) || 0;
      const content = widest + room.left + room.right;
      const left = Math.min(viewer - widest, Math.max(0, room.left - (content - viewer) / 2));
      el.scrollLeft = pad + room.left - left;
      putAcross(el, to);
    }
    el.dispatchEvent(new Event(PAGES_ZOOMED));
    if (!sheet) return true;
    const moved = before - sheet.getBoundingClientRect().left + state.nudge;
    if (Math.abs(moved) < 1) return true;
    if (state.frame != null) cancelAnimationFrame(state.frame);
    let began = null;
    const step = (now) => {
      began ??= now;
      const t = Math.min(1, (now - began) / 200);
      state.nudge = t === 1 ? 0 : Math.round(moved * (1 - t) ** 3);
      putAcross(el, state.at);
      el.dispatchEvent(new Event(PAGES_ZOOMED));
      state.frame = t < 1 ? requestAnimationFrame(step) : null;
    };
    state.nudge = Math.round(moved);
    putAcross(el, state.at);
    state.frame = requestAnimationFrame(step);
    return true;
  });
  // A clip put down, let float or removed glides the pages to their new
  // place; clips that only arrive (the paper opening) do not.
  const glideAcross = useRef(false);
  // Where each of the reader's floating clips stands against the paper,
  // across, at rest: the viewer changing width (the window resized, a
  // panel opened) would otherwise carry them off, their frames being
  // shares of the viewer, and they are put back as a zoom would keep them.
  const restAcross = useRef(new Map());
  const seenWidth = useRef(0);
  const restoreRest = (el) => {
    if (!seenWidth.current || seenWidth.current === el.clientWidth || !restAcross.current.size) return false;
    seenWidth.current = el.clientWidth;
    const paper = widestPage.current;
    if (!(paper > 0)) return false;
    const width = el.getBoundingClientRect().width;
    let moved = false;
    for (const clip of ownFloating()) {
      const pin = restAcross.current.get(clip.uuid);
      if (!pin) continue;
      const by = (el.clientWidth - paper) / 2 + pin.from * paper + pin.off - middleAcross(clip, width);
      if (Math.abs(by) < 0.5) continue;
      const held = carried.current.get(clip.uuid);
      const gone = held?.frame === clip.frame ? held : { by: 0, down: 0 };
      carried.current.set(clip.uuid, { frame: clip.frame, by: gone.by + by, down: gone.down });
      moved = true;
    }
    if (moved) putAcross(el, across.current.at);
    return moved;
  };
  useLayoutEffect(() => {
    // A frame kept anew is where its clip was carried to: nothing is left
    // to add to it.
    for (const [uuid, held] of carried.current) {
      if (clips.find((clip) => clip.uuid === uuid)?.frame !== held.frame) carried.current.delete(uuid);
    }
    const el = scrollerRef.current;
    if (el) putAcross(el, across.current.at);
    settleAcross(glideAcross.current);
    glideAcross.current = false;
    if (!el || zoomCommit.current != null) return;
    if (restoreRest(el)) {
      settleAcross();
      keepCarried();
      return;
    }
    restAcross.current.clear();
    seenWidth.current = el.clientWidth;
    const paper = widestPage.current;
    if (!(paper > 0)) return;
    const width = el.getBoundingClientRect().width;
    for (const clip of ownFloating()) {
      restAcross.current.set(clip.uuid, pinAlong(middleAcross(clip, width), (el.clientWidth - paper) / 2, paper));
    }
  }, [acrossClips, scale, withMargin, viewWidth, doc]);
  // The scale settled: the clips that followed their spot of the paper are
  // kept where they came to.
  const keepCarried = useEvent(() => {
    const el = scrollerRef.current;
    pins.current = null;
    const viewer = el?.getBoundingClientRect();
    if (!viewer?.width || !viewer.height || !carried.current.size) return;
    const moved = new Map();
    for (const clip of clips) {
      const held = carried.current.get(clip.uuid);
      if (held?.frame !== clip.frame || Math.abs(held.by) + Math.abs(held.down) < 0.5) continue;
      moved.set(clip.uuid, { ...clip.frame, x: clip.frame.x + held.by / viewer.width, y: clip.frame.y + held.down / viewer.height });
    }
    if (!moved.size) return;
    setClips((all) => all.map((clip) => (moved.has(clip.uuid) ? { ...clip, frame: moved.get(clip.uuid) } : clip)));
    for (const [uuid, frame] of moved) commitClip(uuid, { frame });
  });
  useEffect(() => {
    if (zoomCommit.current == null) keepCarried();
  }, [scale]);
  const lockedAcross = acrossClips.some((clip) => !clip.floating);
  const floatingAcross = acrossClips.some((clip) => clip.floating);
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || !acrossClips.length) return undefined;
    let frame = null;
    let wasLeft = el.scrollLeft;
    const onScroll = () => {
      // A paper wider than the viewer, scrolled across, takes its floating
      // clips with it, in the same breath.
      if (floatingAcross && el.scrollLeft !== wasLeft && !('fitsAcross' in el.dataset) && !el.classList.contains('zooming')) {
        putFloating(el, seenAcross(el));
      }
      wasLeft = el.scrollLeft;
      if (!lockedAcross) return;
      if (frame == null) frame = requestAnimationFrame(() => {
        frame = null;
        // A locked clip counts by degrees as it comes into sight
        // (clipsAcross), so the pages follow the scroll itself.
        settleAcross();
      });
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      if (frame != null) cancelAnimationFrame(frame);
    };
  }, [lockedAcross, floatingAcross, doc]);
  useEffect(() => () => {
    if (across.current.frame != null) cancelAnimationFrame(across.current.frame);
  }, []);

  // Scroll so a spot captured by captureFocus is back under the point it
  // was taken at.
  //
  // Across, a page that fits is held in the window's middle instead, so
  // the spot drifts from under the pointer as the page grows. The spot is
  // then taken again where it has come to: the moment the page outgrows
  // the window it carries on from the middle, about the pointer, rather
  // than leap back to where the gesture began. Zooming out (`easing`), the
  // pages are let no further off the middle than they will be when they
  // fit again, so they arrive there instead of being thrown.
  // The paper's width with the room its clips take either side.
  const contentAcrossNow = () => {
    const room = across.current.room;
    return widestPage.current + (room?.left ?? 0) + (room?.right ?? 0);
  };
  const keepFocus = (f, easing = false) => {
    const el = scrollerRef.current;
    const pageEl = f?.element?.isConnected
      ? f.element
      : f && el?.querySelector(`[data-page="${f.page}"]`);
    if (!pageEl) return;
    const r = pageEl.getBoundingClientRect();
    if ('fitsAcross' in el.dataset) {
      f.fx = (f.cx - r.left) / r.width;
      f.slack = 0;
    } else {
      const left = el.scrollLeft + r.left + f.fx * r.width - f.cx;
      // What comes to fit is the paper with the clips past its edges
      // (settleAcross): eased as one, they arrive where they will stand.
      const content = contentAcrossNow();
      // Pages that began the gesture beyond the eased room (f.slack,
      // applyZoomFrame) give that up as they come to fit.
      const over = content - el.clientWidth;
      const slack = f.slack > 0 && f.over > 0 ? f.slack * Math.min(1, Math.max(0, over) / f.over) : 0;
      el.scrollLeft = easing ? easeAcross(left, el.scrollWidth, el.clientWidth, content, slack) : left;
    }
    el.scrollTop += r.top + f.fy * r.height - f.cy;
  };

  const finishZoom = () => {
    zoomCommit.current = null;
    gestureFocus.current = null;
    // The pages may be drawn again, at the scale now kept.
    pageRenderQueue().zoomSettled();
    pageRenderQueue().quiet().then(() => {
      if (zoomCommit.current == null) scrollerRef.current?.classList.remove('zooming');
    });
    if (liveScale.current == null) return;
    setScale(liveScale.current);
    setRenderScale(liveScale.current);
    keepCarried();
  };

  const applyZoomFrame = (combinedFactor, latestAt) => {
    const frameStarted = performance.now();
    const el = scrollerRef.current;
    if (!el) return;
    const from = liveScale.current;
    const next = from == null ? null : clampScale(from * combinedFactor);
    if (next == null || next === from) return;
    const held = gestureFocus.current;
    // The spot is held while the pointer stays put and the pages are where
    // the last frame left them. Scrolled since (two fingers pinching also
    // move, and the wheel steps of that come between the zoom's), the spot
    // under the pointer is another one: held on to, every zoom frame took
    // the pages back to the old spot and undid the scroll, a few pixels
    // down and back each frame.
    const stayed = held && latestAt && Math.abs(held.cx - latestAt.x) < 2 && Math.abs(held.cy - latestAt.y) < 2
      && Math.abs(el.scrollTop - held.top) < 1 && Math.abs(el.scrollLeft - held.left) < 1;
    const captured = stayed ? held : captureFocus(latestAt);
    if (!captured) return;
    if (captured !== held) {
      // How far beyond the eased room the pages stand as the gesture takes
      // this spot, and how much wider than the viewer they are then.
      const content = contentAcrossNow();
      const fitted = 'fitsAcross' in el.dataset;
      captured.over = fitted ? 0 : content - el.clientWidth;
      captured.slack = fitted ? 0 : easeSlack(el.scrollLeft, el.scrollWidth, el.clientWidth, content);
    }
    if (next > from && 'fitsAcross' in el.dataset) {
      // A step that takes the pages from fitting to wider than the viewer
      // takes the spot as it is the moment they stop fitting. Until then
      // they stand in the middle and the spot under the pointer changes;
      // taken where the step began instead, a fast pinch (a seventh wider
      // in a frame) left the middle by as much as it overshot, differently
      // each time, and came back to it with a jolt.
      const content = contentAcrossNow();
      const until = content > 0 ? el.clientWidth / content : 0;
      const sheet = captured.element?.isConnected ? captured.element : null;
      if (sheet && until >= 1 && until < next / from) {
        const r = sheet.getBoundingClientRect();
        const width = r.width * until;
        captured.fx = (captured.cx - (r.left + r.width / 2 - width / 2)) / width;
      }
    }
    gestureFocus.current = captured;
    liveScale.current = next;
    // Text layers are hidden until the gesture pauses (.zooming, styles.js).
    el.classList.add('zooming');
    applyScale(next);
    // Eased in both directions: where the pages stand is then the same at
    // a scale whichever way it was come to, so a pinch turned round goes
    // back the way it came.
    keepFocus(captured, true);
    if (followPins(el)) {
      keepFocus(captured, true);
      putAcross(el, across.current.at);
    }
    captured.top = el.scrollTop;
    captured.left = el.scrollLeft;
    performance.measure('papol-viewer:pinch-frame-work', {
      start: frameStarted,
      end: performance.now(),
    });
  };

  useLayoutEffect(() => {
    // A gesture still under way owns the geometry, and this commit is
    // already behind it.
    if (zoomCommit.current != null || scale == null) return;
    liveScale.current = scale;
    applyScale(scale);
  }, [scale]);

  useLayoutEffect(() => {
    const restore = restoringView.current;
    const placing = placingSpot.current;
    const f = focus.current;
    const el = scrollerRef.current;
    restoringView.current = null;
    placingSpot.current = null;
    focus.current = null;
    if (placing || (restore && el)) {
      // Going to another place is no zoom of this one: the floating clips
      // stay where they are in the viewer.
      if (zoomCommit.current == null) pins.current = null;
      if (placing) placeSpot(placing.page, placing.box, placing.place);
      else el.scrollTo({ top: restore.top, left: restore.left, behavior: 'auto' });
      return;
    }
    keepFocus(f);
    // A scale chosen outright (a button, a fit) is a zoom of one step.
    if (el && zoomCommit.current == null && followPins(el)) {
      keepFocus(f);
      putAcross(el, across.current.at);
    }
  }, [scale]);

  // While a wheel or pinch gesture is moving, PdfPage stretches the current
  // bitmap with a compositor transform so zoom stays under the pointer. Once
  // input pauses, redraw visible pages at the chosen scale for sharp text.
  useEffect(() => {
    if (scale == null || renderScale === scale) return undefined;
    const timer = window.setTimeout(() => setRenderScale(scale), 160);
    return () => window.clearTimeout(timer);
  }, [scale, renderScale]);

  // Trackpad pinch. Chrome and Firefox deliver it as a wheel event with
  // ctrlKey set; Safari sends its own gesture events. Both are handled so
  // the browser never zooms the whole page underneath the user.
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return undefined;

    const scheduler = createPinchScheduler({
      onActivity: () => {
        chosenZoom.current = true;
        zoomCommit.current = scheduler;
        // Hide selectable PDF text before the first gesture frame. In WebKit
        // a scroll can otherwise schedule an expensive text repaint in the
        // narrow interval between the pinch event and requestAnimationFrame.
        scrollerRef.current?.classList.add('zooming');
        pageRenderQueue().zooming();
      },
      onFrame: applyZoomFrame,
      onCommit: finishZoom,
    });
    // Lazy shells are replaced in place as pages approach the viewport.
    // Invalidate once for that structural change; canvas/text mutations are
    // descendants and deliberately do not disturb the geometry cache.
    wheelZoom();
    const pageObserver = new MutationObserver(() => {
      zoomPages.current.invalidate();
      // A sheet that has just come takes the others' place across.
      putAcross(el, across.current.at);
      settleAcross();
    });
    pageObserver.observe(el, { childList: true });

    const onWheel = (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      // A key pressed while the paper still glides from a flick, as Cmd+Tab
      // or Ctrl+Tab is, leaves it gliding: only a run of the wheel that
      // began as a zoom is one (shared/wheelZoom.js).
      if (!wheelZoom().zooms(e)) {
        // Scrolled here only where the browser was kept from it. Safari
        // lets no wheel event but a gesture's first be prevented: it goes
        // on scrolling for the rest, and scrolled here as well the paper
        // went twice as far and its glide was stopped.
        if (e.defaultPrevented) el.scrollBy({ ...wheelScroll(e, el), behavior: 'instant' });
        return;
      }
      scheduler.update(Math.exp(-e.deltaY / 100), { x: e.clientX, y: e.clientY });
    };

    // Two fingers on the glass (fingers.js): they zoom about their middle
    // and carry the paper with them. The scheduler holds the gesture open
    // while they rest, as it does a native one.
    const fingers = watchTwoFingers(el, {
      onStart: () => {
        scheduler.startNative();
        window.dispatchEvent(new Event(TWO_FINGERS));
      },
      onChange: (factor, at, dx, dy) => {
        if (dx || dy) el.scrollBy({ left: -dx, top: -dy, behavior: 'instant' });
        if (factor !== 1) scheduler.update(factor, at);
      },
      onEnd: () => scheduler.endNative(),
      apart: (target) => Boolean(target?.closest?.('.paper-clip')),
    });

    // Safari's own word of a pinch. On a trackpad it is the only one; under
    // fingers the touches have said it already, and it is only kept from
    // zooming the window.
    let gestureScale = 1;
    const onGestureStart = (e) => {
      e.preventDefault();
      if (fingers.held()) return;
      gestureScale = e.scale;
      scheduler.startNative();
    };
    const onGestureChange = (e) => {
      e.preventDefault();
      if (fingers.held()) return;
      const factor = e.scale / gestureScale;
      gestureScale = e.scale;
      scheduler.update(factor, { x: e.clientX, y: e.clientY });
    };
    const onGestureEnd = (e) => {
      e.preventDefault();
      if (fingers.held()) return;
      scheduler.endNative();
    };

    // passive: false — a passive listener is forbidden from calling
    // preventDefault, and without that the page itself zooms.
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('gesturestart', onGestureStart, { passive: false });
    el.addEventListener('gesturechange', onGestureChange, { passive: false });
    el.addEventListener('gestureend', onGestureEnd, { passive: false });
    return () => {
      fingers.stop();
      scheduler.cancel();
      pageObserver.disconnect();
      zoomCommit.current = null;
      zoomPages.current.invalidate();
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('gesturestart', onGestureStart);
      el.removeEventListener('gesturechange', onGestureChange);
      el.removeEventListener('gestureend', onGestureEnd);
    };
  }, [doc]);

  // An anchor appears on screen at once and is saved in the background, so
  // a slow server never makes the user wait to see their own annotation.
  // Temporary ids are negative, so they can never collide with the
  // server's.
  const handlePlace = (spot) => {
    if (source?.annotationsRequireNook) {
      void promptToAddForAnnotations();
      return null;
    }
    // Counted, not clocked. This was -Date.now(), so two anchors dropped in
    // the same millisecond took the same temporary uuid: two anchors with
    // one key, and a `pending` entry for the second standing in for the
    // first, whose real uuid could then never be found — leaving an anchor
    // that could not be moved or deleted until the page was reloaded.
    // Negative still, so it can never be mistaken for one of the server's.
    const tempUuid = -(tempAnchorUuid.current += 1);
    const optimistic = {
      uuid: tempUuid,
      ...spot,
      created_at: new Date().toISOString(),
    };
    setAnchors((prev) => [...prev, optimistic]);
    // An anchor is a place to dig: once saved, the reader's dig there opens
    // to be written, off its pin where it was dropped, margin or none.
    // Left without one, the anchor stays, a place marked.
    setActiveAnchorUuid(tempUuid);

    const saving = annotations.anchors
      .create(spot)
      .then((saved) => {
        setAnchors((prev) => prev.map((n) => (
          n.uuid === tempUuid ? { ...saved, ...n, uuid: saved.uuid } : n
        )));
        setActiveAnchorUuid((uuid) => (uuid === tempUuid ? saved.uuid : uuid));
        setLanding({ annotation: saved.uuid, dig: 'mine' });
        return saved;
      })
      .catch((e) => {
        // Nothing was saved, so the annotation should not linger.
        setAnchors((prev) => prev.filter((n) => n.uuid !== tempUuid));
        pending.current.delete(tempUuid);
        setError(e.message);
        return null;
      });
    pending.current.set(tempUuid, saving);
    return tempUuid;
  };

  // Picking up an anchor remembers what was put down for it, so that
  // dropping one in the middle of marking a paper up does not cost the
  // brush that was in hand.
  const takeTool = (picked) => {
    // Asking for the paper comes first, when there is a nook for it to go
    // into. Only a reading that can never be written on ignores the reach
    // — its marking tools are not in the bar, so nothing should be
    // reaching for one, though a remembered shortcut still might.
    if (ANNOTATION_TOOLS.has(picked) && annotationsNeedANook) {
      void promptToAddForAnnotations();
      return;
    }
    if (ANNOTATION_TOOLS.has(picked) && neverAnnotatable) return;
    // Reaching for what is already in your hand opens what belongs to it,
    // whether you reached with the pointer or with the key.
    if (picked === tool && SHEETS.has(picked)) {
      setSheet((open) => (open === picked ? null : picked));
      return;
    }
    if (DROP_TOOLS.has(picked) && !DROP_TOOLS.has(tool)) toolBefore.current = tool;
    if (!DROP_TOOLS.has(picked)) toolBefore.current = null;
    setTool(picked);
  };

  // The drop itself: the anchor lands where it was clicked, and the hand
  // goes back to whatever it was holding.
  const dropAnchor = (spot) => {
    handlePlace(spot);
    setTool(toolBefore.current || 'arrow');
    toolBefore.current = null;
  };

  // A double-click on bare paper with the arrow marks the place: a location
  // point. Not an anchor, and nothing written on the paper or kept past the
  // visit: where the reader is goes into the paper's history as a followed
  // link's leaving does, so [ comes back to it, to the same scroll and
  // zoom, with the ripple closing on the spot that was double-clicked. The
  // ripple plays once as the place is marked too, which is all that says
  // so on the page; the return pill says the rest.
  const markPlace = (spot) => {
    // What the double-click selected on the way (the whole page, in
    // WebKit) is no reading: put it away, with its highlight and actions.
    window.getSelection()?.removeAllRanges();
    setSelectionPaint(null);
    const here = currentView();
    if (!here) return;
    const back = linkHistory.current.back;
    const last = back[back.length - 1];
    // Marked again close to the place marked last: more presses than were
    // meant, or a second aim at the same place. The newer one stands for
    // both, so one [ is still one place back.
    const pageBox = scrollerRef.current?.querySelector(`.pdf-page[data-page="${spot.page}"]`)?.getBoundingClientRect();
    if (last?.marked && pageBox && nearMarkedPlace(last.origin, spot, pageBox)) back.pop();
    // The pill teaches itself here: its lesson is worded for a link.
    rememberJump({ ...here, origin: spot, marked: true }, { teach: false });
    setLinkRipple({ ...spot, key: (linkRippleKey.current += 1) });
  };

  const createClip = async (clip) => {
    if (await promptToAddForAnnotations()) return;
    const provisional = `clip-${Date.now()}`;
    setClips((all) => [...all, { ...clip, uuid: provisional, _renderKey: provisional }]);
    // A clipper is a one-shot form of the reading cursor. Put it down as
    // soon as the rectangle lands; persistence must not keep it in hand.
    setTool('arrow');
    toolBefore.current = null;
    try {
      const saving = annotations.clips.create(clip);
      clipSaving.current.set(provisional, saving);
      const saved = await saving;
      setClips((all) => all.map((candidate) => (
        candidate.uuid === provisional
          ? {
              ...saved,
              page: candidate.page,
              source: candidate.source,
              frame: candidate.frame,
              floating: candidate.floating,
              _renderKey: candidate._renderKey,
            }
          : candidate
      )));
      setSelectedClipUuid((selected) => (selected === provisional ? saved.uuid : selected));
    } catch (e) {
      setClips((all) => all.filter((candidate) => candidate.uuid !== provisional));
      setError(e.message);
    } finally {
      clipSaving.current.delete(provisional);
    }
  };

  const settledClipUuid = async (uuid) => {
    const saving = clipSaving.current.get(uuid);
    return saving ? (await saving).uuid : uuid;
  };

  const updateClip = (uuid, change) => {
    if (theirs(uuid)) return;
    glideAcross.current = true;
    setClips((all) => all.map((clip) => (clip.uuid === uuid ? { ...clip, ...change } : clip)));
  };

  const commitClip = async (uuid, change) => {
    if (theirs(uuid)) return;
    try {
      const realUuid = await settledClipUuid(uuid);
      const current = clips.find((clip) => clip.uuid === uuid || clip.uuid === realUuid);
      const frame = change.frame || current?.frame;
      const floating = change.floating ?? current?.floating ?? false;
      // updateClip already put the finished gesture in local state. Replacing
      // it again with the persistence response needlessly repaints its clip
      // canvas (and can overwrite a newer gesture if saves resolve out of
      // order). A successful move has nothing else to reconcile.
      await annotations.clips.move(realUuid, frame, floating);
    } catch (e) {
      setError(e.message);
    }
  };

  const removeClip = async (uuid) => {
    if (readOnly || theirs(uuid)) return;
    setSelectedClipUuid((selected) => (selected === uuid ? null : selected));
    setClips((all) => all.filter((clip) => clip.uuid !== uuid));
    try {
      await annotations.clips.remove(await settledClipUuid(uuid));
    } catch (e) {
      setError(e.message);
    }
  };

  const openSendClip = async (clip, blob) => {
    setSendSelection({
      kind: 'clip',
      text: '',
      comment: '',
      page: clip.page,
      y: 1 - clip.source.y - clip.source.h / 2,
      strokes: [],
      box: clip.source,
      blob,
    });
    setSendError(null);
    setSendComplete(false);
    try {
      const boards = await listBoards();
      setSendBoards(boards);
      setSendTo((picked) => sendPick(picked, boards));
    } catch (e) {
      setSendError(e.status === 401 ? 'Sign in to send this.' : e.message);
    }
  };

  // Editing, moving or deleting an anchor that is still in flight waits for
  // its real uuid rather than failing.
  const settledUuid = async (uuid) => {
    // Temporary anchors wear negative numbers; saved ones, their UUID.
    if (typeof uuid !== 'number') return uuid;
    const saved = await pending.current.get(uuid);
    return saved ? saved.uuid : null;
  };

  // Dragging a pin moves the anchor, and its digs go with it.
  const moveAnchor = async (uuid, spot, record = true) => {
    if (theirs(uuid)) return;
    const was = anchorsRef.current.find((anchor) => anchor.uuid === uuid);
    setAnchors((prev) => prev.map((n) => (n.uuid === uuid ? { ...n, ...spot } : n)));
    try {
      const real = await settledUuid(uuid);
      if (real == null) return;
      const saved = await annotations.anchors.move(real, spot);
      if (record && was && saved) {
        remember({
          undo: () => moveAnchor(saved.uuid, { page: was.page, anchor: was.anchor }, false),
          redo: () => moveAnchor(saved.uuid, spot, false),
        });
      }
    } catch (e) {
      setError(e.message);
    }
  };

  // Pressing a pin picks it up, and pressing it again puts it down.
  const pointAtAnchor = (uuid) => {
    setActiveAnchorUuid((open) => (uuid == null || open === uuid ? null : uuid));
  };

  // An anchor taken away takes its digs out of sight with it; undo brings
  // the anchor back under its own name, and its digs with it. So nothing
  // asks first.
  const removeAnchor = async (uuid, record = true) => {
    if (theirs(uuid)) return;
    const was = anchors.find((n) => n.uuid === uuid);
    setAnchors((prev) => prev.filter((n) => n.uuid !== uuid));
    // Let go of it everywhere. SQLite hands out a deleted row's uuid again,
    // so a number kept here after the anchor it named has gone will one day
    // name a different anchor — and pick it out for no reason anyone could
    // see.
    setActiveAnchorUuid((open) => (open === uuid ? null : open));
    try {
      const real = await settledUuid(uuid);
      if (real == null) return;
      await annotations.anchors.remove(real);
      if (record && was && annotations.anchors.restore) {
        remember({
          undo: async () => {
            await annotations.anchors.restore(real, { page: was.page, anchor: was.anchor });
            setAnchors((prev) => (prev.some((n) => n.uuid === real) ? prev : [...prev, { ...was, uuid: real }]));
          },
          redo: () => removeAnchor(real, false),
        });
      }
    } catch (e) {
      setError(e.message);
    }
  };

  // Reading position is implicit: remember the point at the centre of the
  // viewport, in page coordinates, together with its zoom. Page coordinates
  // survive a different window size; raw scroll offsets do not.

  // Puts a place's point in the middle of the view once its page is laid
  // out, then calls `done`. Returns what stops it waiting.
  const centreOnPlace = (place, done = () => {}) => {
    let frame = null;
    let cancelled = false;
    const whenLaidOut = () => {
      if (cancelled) return;
      const scroller = scrollerRef.current;
      const pageEl = scroller?.querySelector(`[data-page="${place.page}"]`);
      const page = pageEl?.getBoundingClientRect();
      if (!scroller || !page || page.height < 10) {
        frame = requestAnimationFrame(whenLaidOut);
        return;
      }
      const box = scroller.getBoundingClientRect();
      scroller.scrollLeft += page.left + place.x * page.width - (box.left + box.width / 2);
      scroller.scrollTop += page.top + place.y * page.height - (box.top + box.height / 2);
      done();
    };
    whenLaidOut();
    return () => {
      cancelled = true;
      if (frame != null) cancelAnimationFrame(frame);
    };
  };
  useLayoutEffect(() => {
    if (readingViewRestored.current || wantedAnchorUuid || wantedAnnotationUuid || wantedPage || !doc || !scale) return;
    const saved = readingView.current.view;
    if (!saved) {
      readingViewRestored.current = true;
      return;
    }
    if (saved.page > doc.numPages) {
      readingViewRestored.current = true;
      return;
    }
    // A place from another device carries no zoom: the page stays fitted.
    if (saved.scale != null) {
      const savedScale = clampScale(saved.scale);
      if (savedScale !== scale) {
        chosenZoom.current = true;
        setScale(savedScale);
        return;
      }
    }
    return centreOnPlace(saved, () => {
      readingViewRestored.current = true;
      openedPlace.current = saved;
    });
  }, [doc, scale, wantedAnchorUuid, wantedAnnotationUuid, wantedPage, placeArrived]); // eslint-disable-line react-hooks/exhaustive-deps

  // Papol's place for this paper, which another device may have left
  // later than this one did. Asked once the paper is open here, and taken
  // only while the reader is still where the paper opened: never for a
  // link to somewhere in it, a shared reading, or a file from disk. A move
  // made here and not yet sent is newer, and Papol's is not asked for.
  useEffect(() => {
    const { key, paper: sha256 } = readingView.current;
    if (!key || !sha256 || readOnly || wantedAnchorUuid || wantedAnnotationUuid || wantedPage) return undefined;
    let cancelled = false;
    let stop = null;
    (async () => {
      if (!await hydrateCredential()) return;
      // Offline, or nothing newer: this device's own place stands.
      const state = await placeFromPapol(sha256);
      if (cancelled) return;
      const place = papolPlace(readingView.current.view, state);
      if (!place) return;
      if (!readingViewRestored.current) {
        // The pages are not shown yet: the restore takes this place instead.
        readingView.current.view = place;
        setPlaceArrived((n) => n + 1);
        return;
      }
      // The reader has already moved: their reading here is the newer.
      const now = readingView.current.view;
      if (openedPlace.current && now && !samePlace(now, openedPlace.current)) return;
      readingView.current.view = place;
      openedPlace.current = place;
      try {
        localStorage.setItem(key, JSON.stringify(place));
      } catch {
        // Kept for this window, if not for the next.
      }
      stop = centreOnPlace(place);
    })();
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [readOnly]); // eslint-disable-line react-hooks/exhaustive-deps

  // Excerpts sent to a board link back to the selected line, without
  // needing to create a permanent anchor merely to preserve provenance.
  // Once for the document: a later zoom must not pull the user back.
  const revealedWantedPage = useRef(null);
  useEffect(() => {
    const pageNumber = Number(wantedPage);
    if (!pageNumber || !doc || !scale || pageNumber > doc.numPages) return undefined;
    if (revealedWantedPage.current === doc) return undefined;
    let frame = null;
    let cancelled = false;
    const reveal = () => {
      const scroller = scrollerRef.current;
      const pageEl = scroller?.querySelector(`[data-page="${pageNumber}"]`);
      const pageBox = pageEl?.getBoundingClientRect();
      if (!scroller || !pageBox || pageBox.height < 10) {
        if (!cancelled) frame = requestAnimationFrame(reveal);
        return;
      }
      const box = scroller.getBoundingClientRect();
      const y = wantedY ?? 0.5;
      const target = scroller.scrollTop + pageBox.top + (1 - y) * pageBox.height
        - box.top - box.height / 2;
      scroller.scrollTo({ top: Math.max(0, target), behavior: 'auto' });
      readingViewRestored.current = true;
      revealedWantedPage.current = doc;
    };
    reveal();
    return () => {
      cancelled = true;
      if (frame != null) cancelAnimationFrame(frame);
    };
  }, [doc, scale, wantedPage, wantedY]);

  // Subscribed once the pages have a zoom, not again at every zoom: a zoom
  // moves the scroll position, and that is what saves.
  const hasScale = scale != null;
  useEffect(() => {
    const scroller = scrollerRef.current;
    const { key, paper: sha256 } = readingView.current;
    if (!scroller || !key || !doc || !hasScale) return undefined;
    let timer = null;
    // A shared reading is someone else's: where a visitor reads it is kept
    // on their device alone.
    const shared = !readOnly && Boolean(sha256);
    const save = () => {
      if (!readingViewRestored.current && !wantedAnchorUuid && !wantedAnnotationUuid) return;
      const box = scroller.getBoundingClientRect();
      const cx = box.left + box.width / 2;
      const cy = box.top + box.height / 2;
      const nearest = [...scroller.querySelectorAll('.pdf-page')].reduce((best, pageEl) => {
        const rect = pageEl.getBoundingClientRect();
        const dx = cx < rect.left ? rect.left - cx : Math.max(0, cx - rect.right);
        const dy = cy < rect.top ? rect.top - cy : Math.max(0, cy - rect.bottom);
        const distance = Math.hypot(dx, dy);
        return !best || distance < best.distance ? { pageEl, rect, distance } : best;
      }, null);
      if (!nearest || nearest.rect.width < 10 || nearest.rect.height < 10) return;
      const seen = {
        page: Number(nearest.pageEl.dataset.page),
        x: Math.max(0, Math.min(1, (cx - nearest.rect.left) / nearest.rect.width)),
        y: Math.max(0, Math.min(1, (cy - nearest.rect.top) / nearest.rect.height)),
        scale: liveScale.current,
      };
      const kept = readingView.current.view;
      const { place, moved } = nextPlace(kept, seen);
      if (!openedPlace.current) openedPlace.current = place;
      if (place === kept) return;
      readingView.current.view = place;
      localStorage.setItem(key, JSON.stringify(place));
      if (moved && shared) {
        rememberState('place', sha256, { page: place.page, x: place.x, y: place.y, scale: place.scale });
      }
    };
    const schedule = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(save, 250);
    };
    // A window going away keeps and sends its place now rather than after
    // the pause.
    const leave = () => {
      window.clearTimeout(timer);
      save();
      sendUserStateNow();
    };
    const hidden = () => {
      if (document.visibilityState === 'hidden') leave();
    };
    scroller.addEventListener('scroll', schedule, { passive: true });
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', leave);
    schedule();
    return () => {
      scroller.removeEventListener('scroll', schedule);
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', leave);
      window.clearTimeout(timer);
      save();
    };
  }, [doc, hasScale, wantedAnchorUuid, wantedAnnotationUuid, readOnly]); // eslint-disable-line react-hooks/exhaustive-deps

  // Arriving from a link to one anchor: show it, once the pages exist.
  useEffect(() => {
    if (!wantedAnchorUuid || !doc || anchors.length === 0) return;
    const anchor = anchors.find((n) => String(n.uuid) === wantedAnchorUuid);
    if (anchor) goToAnchorWhenLaid(anchor);
  }, [wantedAnchorUuid, doc, anchors]);

  // Arriving from a project's link to a dig on an annotation: once the
  // annotation is known and its page laid, bring it to the middle of the
  // view, pick it out as a press would, and open the dig on it. Once.
  const landed = useRef(false);
  useEffect(() => {
    if (!wantedAnnotationUuid || landed.current || !doc || !scale) return;
    const anchor = shownAnchors.find((n) => n.uuid === wantedAnnotationUuid);
    const stroke = anchor ? null : shownInk.find((s) => s.uuid === wantedAnnotationUuid);
    const clip = anchor || stroke ? null : shownClips.find((c) => c.uuid === wantedAnnotationUuid);
    // Another member's anchor or clip is not drawn here, and comes as a
    // place alone, for the dig written at it: the page is brought there and
    // the dig opened, with no mark to pick out.
    const places = projectView?.places ?? [];
    const place = anchor || stroke || clip ? null : [...anchorsIn(places), ...clipsIn(places)].find((a) => a.uuid === wantedAnnotationUuid);
    const found = anchor ?? stroke ?? clip ?? place;
    if (!found) return;
    landed.current = true;
    const down = annotationDown(found);
    const land = (tries = 0) => {
      const scroller = scrollerRef.current;
      const pageEl = scroller?.querySelector(`[data-page="${found.page}"]`);
      if (!pageEl || pageEl.getBoundingClientRect().height < 10) {
        if (tries < 60) requestAnimationFrame(() => land(tries + 1));
        return;
      }
      const page = pageEl.getBoundingClientRect();
      const box = scroller.getBoundingClientRect();
      scroller.scrollTo({ top: scroller.scrollTop + page.top + down * page.height - box.top - box.height / 2 });
      const line = projectView ? marginLinesRef.current.find((l) => l.annotation === found.uuid) : null;
      if (line) openInMargin(line, wantedDigUuid, false, true);
      else if (!place) setLanding({ annotation: found.uuid, dig: wantedDigUuid });
      if (anchor) setActiveAnchorUuid(anchor.uuid);
      if (stroke) setSelectedInk({ uuid: stroke.uuid, groupUuid: stroke.group_uuid || null });
      if (clip) setSelectedClipUuid(clip.uuid);
    };
    land();
  }, [wantedAnnotationUuid, doc, scale, shownAnchors, shownInk, shownClips, projectView]);
  // The landing opens its dig once: when the reader moves off the
  // annotation, picking it again later opens its pin as any press does.
  useEffect(() => {
    if (!landing) return;
    const still = activeAnchorUuid === landing.annotation || selectedInk?.uuid === landing.annotation || selectedClipUuid === landing.annotation;
    if (!still) setLanding(null);
  }, [activeAnchorUuid, selectedInk?.uuid, selectedClipUuid]);

  // Each page learns its size from pdf.js a moment after the document
  // opens, so scrolling to an anchor on load has to wait for the page to
  // have a height — otherwise it scrolls to where the page will be, which
  // is nowhere.
  const goToAnchorWhenLaid = (anchor, tries = 0) => {
    const pageEl = scrollerRef.current?.querySelector(`[data-page="${anchor.page}"]`);
    if (pageEl && pageEl.getBoundingClientRect().height > 10) {
      goToAnchor(anchor);
      return;
    }
    if (tries < 60) requestAnimationFrame(() => goToAnchorWhenLaid(anchor, tries + 1));
  };

  // Go to the anchor's own place on the page, not merely the page: the
  // anchor lands in the middle of the view.
  //
  // Going is not opening. A mark on the Navigator and a link to an anchor
  // are ways of getting to a place; its dig opens from the pin — or on its
  // own for an anchor just dropped. Arriving anywhere puts down whatever
  // anchor was in hand where the reader came from.
  const goToAnchor = (anchor) => {
    setActiveAnchorUuid(null);
    if (!anchor.anchor) return;
    const scroller = scrollerRef.current;
    const pageEl = scroller?.querySelector(`[data-page="${anchor.page}"]`);
    if (!scroller || !pageEl) return;
    const page = pageEl.getBoundingClientRect();
    const box = scroller.getBoundingClientRect();
    // The anchor's y is a fraction from the bottom of the page in PDF
    // space; on screen it is that far down from the top.
    const anchorY = page.top + (1 - anchor.anchor.y) * page.height;
    const top = scroller.scrollTop + anchorY - box.top - box.height / 2;
    // A short hop is easier to follow when it glides; a jump of several
    // pages is just waiting, so it lands at once.
    const far = Math.abs(top - scroller.scrollTop) > box.height * 1.5;
    scroller.scrollTo({ top, behavior: far ? 'auto' : 'smooth' });
    return top;
  };

  // A section begins at its heading, so the heading lands near the top of
  // the view rather than in its middle: what you asked to see is what comes
  // after it, and centring the heading would give half the screen to the
  // section you were leaving. The near/far rule is the anchors' own.
  const goToSection = (section) => {
    const scroller = scrollerRef.current;
    const pageEl = scroller?.querySelector(`[data-page="${section.page}"]`);
    if (!scroller || !pageEl) return;
    const page = pageEl.getBoundingClientRect();
    const box = scroller.getBoundingClientRect();
    const headingY = page.top + (1 - section.y) * page.height;
    const top = scroller.scrollTop + headingY - box.top - Math.min(64, box.height * 0.1);
    const far = Math.abs(top - scroller.scrollTop) > box.height * 1.5;
    scroller.scrollTo({ top: Math.max(0, top), behavior: far ? 'auto' : 'smooth' });
    return Math.max(0, top);
  };

  // The front of the paper, which is a place on the map like any other.
  const goToTop = () => {
    scrollerRef.current?.scrollTo({ top: 0, behavior: 'auto' });
    return 0;
  };

  // And its last line.
  const goToEnd = () => {
    const scroller = scrollerRef.current;
    if (!scroller) return undefined;
    const top = scroller.scrollHeight - scroller.clientHeight;
    scroller.scrollTo({ top, behavior: 'auto' });
    return top;
  };

  // A going by the Navigator is a jump, as a link is: [ comes back to where
  // the reader left. Kept from the press, so a drag along the strip is one
  // jump however far it wanders, and only when it went somewhere: a nudge
  // of a quarter of the window is still reading, not leaving (the rule a
  // link in the paper keeps too).
  const navigatorLeft = useRef(null);
  const leaveByNavigator = () => {
    navigatorLeft.current = currentView();
  };
  const arriveByNavigator = (top) => {
    const from = navigatorLeft.current;
    navigatorLeft.current = null;
    const scroller = scrollerRef.current;
    if (!from || !scroller || typeof top !== 'number') return;
    if (Math.abs(top - from.top) > scroller.clientHeight * 0.25) rememberJump(from);
  };
  const byNavigator = (go) => (...args) => {
    leaveByNavigator();
    arriveByNavigator(go(...args));
  };

  // An anchor in the contents is one line, so it says the shortest true
  // thing about itself: the opening of the dig on it, else the page it
  // holds.
  const contentsAnchors = useMemo(
    () => numbered.filter(hasAnchor).map((anchor) => {
      const written = (digView?.digs[anchor.uuid]?.lead?.excerpt || '').trim().split('\n')[0].trim();
      return {
        uuid: anchor.uuid,
        page: anchor.page,
        // The map places an anchor at the point it holds, not merely on
        // its page, so a paper of few pages still spreads its anchors out.
        anchorY: anchor.anchor?.y ?? 0.5,
        anchor,
        label: (written && (written.length > 60 ? `${written.slice(0, 59)}…` : written))
          || `Page ${anchor.page}`,
        // With a project on, the mark wears its member's colour.
        who: projectView && (anchor.user ?? projectView.me) ? memberInk(anchor.user ?? projectView.me) : null,
      };
    }),
    [numbered, digView?.digs, projectView?.me],
  );

  // Once imported, leave the ephemeral file URL. The canonical nook viewer
  // is the only surface allowed to load or persist paper state.
  const addToNook = async () => {
    await hydrateCredential();
    if (!signedInHere()) {
      setNookStep('ask');
      setNookPromptOpen(true);
      return;
    }
    setNookStep('adding');
    setNookPromptOpen(false);
    setNookProgress(null);
    try {
      // What the open document prints — its DOI or arXiv id, its title
      // block — goes with the PDF, as the upload form's does.
      const identifier = source.openedFile && doc ? identifierWithin(pdfjsReady.then((lib) => printedInDocument(doc, lib.OPS))) : null;
      const added = await source.addToNook({ onProgress: setNookProgress, identifier });
      // Where the paper now is. A file opened from disk becomes the
      // ordinary nook URL it was always destined for; a shared paper
      // becomes this user's own copy of that PDF, which is the only
      // place their annotations can go.
      window.location.assign(source.nookHref?.(added) || nookViewerHref());
    } catch (failure) {
      setNookStep('idle');
      setError(`Could not add this paper: ${messageOf(failure)}`);
    }
  };
  const addToNookOnceSignedIn = useEvent(addToNook);
  // Whether there is a copy of this paper to be shown at all: what the
  // nook lookup its source made found, for an opened file and a shared
  // paper alike (nookOffer.js says why not the paper's own digest).
  const showInNookHref = showInNookTarget(source, nookCopy);
  const showInNook = () => {
    // The desktop keeps the library in its own window, so showing a paper
    // means raising that window rather than leaving this one.
    if (source?.openedFile) {
      focusDesktopDeskWindow(showInNookHref);
      return;
    }
    window.location.assign(showInNookHref);
  };
  const askToSignIn = () => {
    // On the desktop the Desk window does the signing in and this one
    // waits for it. On the web there is no other window: the visitor goes
    // to the sign-in page and is brought back to the link they were
    // reading, where the paper is still theirs to add.
    if (!IS_DESKTOP) {
      const back = `${stripAppBase(window.location.pathname)}${window.location.search}`;
      window.location.assign(appPath(`/signin?next=${encodeURIComponent(back)}`));
      return;
    }
    setNookStep('waiting');
    setNookPromptOpen(true);
    requestSignIn().catch(() => setNookStep('ask'));
  };
  // Signing in from the offer a link opens with, which asks for nothing
  // more: on the web the visitor comes back to this link, and on the
  // desktop the Desk window does it while the reading stays where it is.
  const signInFromOffer = () => {
    setSignInOffer(false);
    if (!IS_DESKTOP) {
      const back = `${stripAppBase(window.location.pathname)}${window.location.search}`;
      window.location.assign(appPath(`/signin?next=${encodeURIComponent(back)}`));
      return;
    }
    requestSignIn().catch(() => {});
  };
  // Signing in happens in the Desk window. This window hears of it when
  // the account is written to shared storage, or when it is focused again.
  useEffect(() => {
    if (nookStep !== 'waiting') return undefined;
    const check = () => {
      if (nativeDataActive()) addToNookOnceSignedIn();
    };
    window.addEventListener('storage', check);
    window.addEventListener('focus', check);
    return () => {
      window.removeEventListener('storage', check);
      window.removeEventListener('focus', check);
    };
  }, [nookStep, addToNookOnceSignedIn]);

  const closeFeedback = () => {
    setFeedbackOpen(false);
    setFeedbackReportError(false);
    setFeedbackContent('');
  };

  const pageOpenReference = useEvent(openCitation);
  const pageFollowLink = useEvent(followLink);
  const pageShowTelescope = useEvent(showTelescope);
  const pageLetGoTelescope = useEvent(letGoTelescope);
  const pageKeepTelescope = useEvent(keepTelescope);
  const pageDragTelescope = useEvent(dragTelescope);
  const pageSelectAnchor = useEvent(pointAtAnchor);
  const pageMoveAnchor = useEvent(moveAnchor);
  const pageDrawStroke = useEvent(drawStroke);
  // `at` is where on its page the stroke was pressed, which is where its
  // bar goes.
  const pageSelectInk = useEvent((stroke, at = null) => {
    setSelectedInk(stroke ? {
      uuid: stroke.uuid,
      groupUuid: stroke.group_uuid || null,
      at,
    } : null);
  });
  const pageHoverInk = useEvent((_page, objects) => {
    const wanted = new Set(objects);
    const pages = new Set();
    for (const stroke of inkRef.current) {
      const object = stroke.group_uuid ? `group:${stroke.group_uuid}` : `stroke:${stroke.uuid}`;
      if (wanted.has(object)) pages.add(stroke.page);
    }
    setHoveredInk({ pages, objects });
  });
  const pageEraseStroke = useEvent(eraseStroke);
  const pageEraseAnchor = useEvent(removeAnchor);
  // Removed from its bar or with Delete; undo brings it back.
  const pageRemoveAnchor = useEvent((uuid) => removeAnchor(uuid));
  const pageHover = useEvent((spot) => { hoverRef.current = spot; });
  const pageDropAnchor = useEvent(dropAnchor);
  const pageMarkPlace = useEvent(markPlace);
  const pageCreateClip = useEvent(createClip);
  const pageUpdateClip = useEvent(updateClip);
  const pageCommitClip = useEvent(commitClip);
  const pageRemoveClip = useEvent(removeClip);
  const pageSendClip = useEvent(openSendClip);
  const pageMoveStroke = useEvent(moveStroke);
  const pageDropAnimal = useEvent(dropAnimal);
  const pageMoveAnimal = useEvent(moveAnimal);
  const pageEraseAnimal = useEvent(eraseAnimal);

  const signInForPaper = () => {
    const current = `${stripAppBase(window.location.pathname || '/viewer/')}${window.location.search}${window.location.hash}`;
    window.location.assign(appPath(`/signin?next=${encodeURIComponent(current)}`));
  };

  // The marker an exploration has got to, drawn by its page; the key makes
  // a step to another marker on the same page light it afresh.
  const occurrencePlace = exploring && openCite?.place ? openCite.place : null;
  const citationOccurrence = useMemo(
    () => (occurrencePlace ? { boxes: occurrencePlace.boxes, key: `place-${openCite.at}` } : null),
    [occurrencePlace, openCite?.at],
  );

  // Every hook stands above this return: a viewer that fails before its
  // PDF arrives renders fewer of them, and React takes that for a crash.
  // Nothing to read, and the reason why: a card of its own in the middle
  // of the window, not an alarm. Most of these are no fault of the reader
  // — a link its sharer took back, a paper that asks for an account — so
  // the reason is the title and the way on is the button.
  if (error && !doc) {
    const needsSignIn = /sign in to see this paper|sign in to view this paper/i.test(error);
    const linkTakenBack = /no longer shared/i.test(error);
    return (
      <>
        <CompatibilityGate />
        <div className="shell">
          <div className="card-surface viewer-notice" role="alert">
            <h1>{error}</h1>
            {linkTakenBack && (
              <p>Whoever sent you this link has stopped sharing it. Ask them for a new one.</p>
            )}
            {(needsSignIn || !DOCUMENT_WINDOW) && (
              <div className="error-actions">
                {needsSignIn && (
                  <button type="button" className="primary" onClick={signInForPaper}>
                    Sign in
                  </button>
                )}
                {!DOCUMENT_WINDOW && (
                  <button
                    type="button"
                    className={needsSignIn ? undefined : 'primary'}
                    onClick={() => {
                      if (!closeDesktopDocumentWindow()) window.location.assign(source?.homeHref || appPath('/'));
                    }}
                  >
                    Back to Papol
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </>
    );
  }

  const pages = doc ? Array.from({ length: doc.numPages }, (_, i) => i + 1) : [];
  const initiallyVisiblePage = Number(wantedPage) || readingView.current.view?.page || 1;
  const mountedPages = materializedPages.doc === doc
    ? materializedPages.pages
    : new Set([initiallyVisiblePage]);
  const previewUrls = pagePreviews.doc === doc
    ? pagePreviews.urls
    : new Map();

  // A bar once the server has said how big the file is; the spinner while
  // that is still unknown, which reads as "under way" rather than "stuck
  // at zero". A native sync knows its fraction but not the file's size,
  // so its detail is the bytes that have arrived.
  const pdfFraction = pdfProgress
    ? (pdfProgress.fraction ?? progressFraction(pdfProgress.loaded, pdfProgress.total))
    : null;
  const pdfDetail = pdfProgress
    ? (pdfProgress.total > 0
      ? formatProgressDetail({ loaded: pdfProgress.loaded, total: pdfProgress.total })
      : formatBytes(pdfProgress.loaded))
    : null;
  const openReferencePage = Number(openCite?.anchor?.closest?.('.pdf-page')?.dataset.page)
    || openCite?.place?.page || null;
  const startPlace = exploring?.startPlace ?? null;

  // The way out is a place, not a step backwards. Each source names where
  // its document lives in Papol — a nook paper's own page, the front door
  // for a paper that is only passing through — and going home goes there,
  // whether the user arrived from Papol, from a link in a mail, from a
  // new tab or from a reload. Reading history to guess a destination is
  // what made this ambiguous, and every way of arriving got it wrong in a
  // different way. The page stays in history, so the browser's own Back
  // still returns to the paper the user was just reading.
  const returnToPapol = () => {
    // Papol macOS opens papers as document windows. Closing that window
    // returns to the library that has remained mounted behind it.
    if (closeDesktopDocumentWindow()) return;
    window.location.assign(source?.homeHref || appPath('/'));
  };
  // The document's own history, kept apart from the window's Back: the return
  // pill over the pages names the page each way leads to.
  const returnView = linkHistory.current.back[linkHistory.current.back.length - 1] || null;
  const onwardView = linkHistory.current.forward[linkHistory.current.forward.length - 1] || null;

  const learnClipTip = learnLinkClip && (
    <span
      ref={learnLinkTipRef}
      className="learn-papol link-clip-tip"
      role="dialog"
      aria-labelledby="learn-clip-title"
      style={{ left: learnLinkClip.left, top: learnLinkClip.top }}
    >
      <span className="learn-papol-head">
        <span className="kicker">Tip</span>
        <ExperimentalBadge />
      </span>
      <strong id="learn-clip-title">See it without leaving your place</strong>
      <span>
        <kbd>{MAC ? '⌘' : 'Ctrl'}</kbd>-click this link to clip the figure or table here, under
        the line you are reading. Click it again to go there.
      </span>
      <button
        type="button"
        className="learn-papol-close"
        onClick={() => setLearnLinkClip(null)}
        aria-label="Dismiss this tip"
      >
        Got it
      </button>
    </span>
  );
  const learnLinkTip = learnLinkNavigation && (
    <span ref={learnLinkTipRef} className="learn-papol" role="dialog" aria-labelledby="learn-link-title">
      <span className="kicker">Tip</span>
      <strong id="learn-link-title">Jump back to where you were</strong>
      <span>
        {touchOnly()
          ? 'Use this pill after following a link to move back and forward.'
          : <>Use this pill after following a link, or press <kbd>[</kbd> and <kbd>]</kbd>{' '}to move back and forward.</>}
      </span>
      <button
        type="button"
        className="learn-papol-close"
        onClick={() => setLearnLinkNavigation(false)}
        aria-label="Dismiss this tip"
      >
        Got it
      </button>
    </span>
  );

  return (
    <>
      <CompatibilityGate />
      <MacHandoffBar />
      <PaperDrop />
      {/* The bar's place in the window. With the bar put away it has no
          height, and holds the notch that brings the bar back over the
          pages. */}
      <div
        ref={barDockRef}
        className={`bar-dock${barAway ? ' away' : ''}${barAway && (barPeek || barNear) ? ' peek' : ''}`}
      >
      {barAway && (
        <button
          type="button"
          className="bar-notch"
          aria-label="Show the top bar"
          aria-expanded={barPeek}
          onClick={() => setBarPeek((was) => !was)}
        >
          <svg viewBox="0 0 16 6" aria-hidden="true">
            <path d="m4 1.25 4 3.5 4-3.5" />
          </svg>
        </button>
      )}
      <header
        className={`viewer-bar${projectView ? ' in-project' : ''}`}
        // Empty stretches of the bar move the window in Papol macOS;
        // everywhere else the attribute is inert.
        data-tauri-drag-region="deep"
        // A tool taken with the pointer should not be left holding keyboard
        // focus. Nothing shows while the pointer is what moved, but the
        // moment a key is pressed the browser promotes that parked focus to
        // a ring around a tool that is no longer in hand.
        // Two selections, disagreeing. Focus that arrives by Tab is left
        // alone, so the bar is still walkable and still says where you are.
        onClick={(e) => {
          if (e.detail === 0) return;
          e.target.closest?.('button')?.blur();
        }}
      >
        {/* The bar is the window's navigation: back to Papol and a quick way
            to bring the Desk back to the front. */}
        {DESKTOP ? (
          <DesktopNav
            desk={{
              // The same errand the web glyph runs: the Desk, showing
              // this paper. A paper only passing through — shared, or
              // opened from disk — has no page in this user's Papol, so
              // the Desk is simply brought forward as it was.
          onClick: () => focusDesktopDeskWindow(
                readOnly ? undefined : paper?.sha256,
              ),
              label: 'Open Desk',
            }}
          />
        ) : (
          // The home button: the same house the desktop toolbar wears, for
          // the same errand — out of this document and into Papol itself.
          // It names no paper, which is what makes it usable from a shared
          // reading, where there is no paper page to send anyone to. The
          // href stays for a direct visit, and for opening in a new tab.
          <a
            className="home"
            href={source?.homeHref || appPath('/')}
            aria-label="Papol home"
            title="Papol home"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
              e.preventDefault();
              returnToPapol();
            }}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="m2.25 7.25 5.75-4.5 5.75 4.5" />
              <path d="M3.75 6.5v6.75h8.5V6.5M6.5 13.25V9h3v4.25" />
            </svg>
          </a>
        )}
        {/* The paper itself, drawn to length across the middle of the bar.
            It takes the room the spacer used to hold, and falls back to
            being that spacer while there is nothing yet to draw. */}
        <Navigator
          pages={doc?.numPages || 0}
          sections={sections}
          reading={paperReading}
          anchors={contentsAnchors}
          floats={analysis?.floats}
          kinds={navKinds}
          onShown={navChoosable ? chooseNavKinds : null}
          debug={debugOffered}
          terms={source?.terms ? terms : null}
          aids={source?.aids ? (aidsPreparing ? { status: 'pending' } : aids) : null}
          onPrepareAids={prepareAids}
          story={story}
          onRemoveTerm={removeTerm}
          onTerm={(term) => followLink(termSpot(term))}
          // The gear's own tip stands where the paper's cards and the
          // project's tip do, so it waits for them; and for a citation's
          // card, over whose buttons no lesson may sit.
          hint={!paperPopupOpen && !projectMenuOpen && !openCite && !exploring
            && !(projectView?.myShelf && !projectVisibilityTipDismissed) && !projectViewTipUp}
          scrollerRef={scrollerRef}
          live={Boolean(doc && hasScale)}
          onSection={byNavigator(goToSection)}
          onAnchor={byNavigator((mark) => goToAnchor(mark.anchor))}
          onTop={byNavigator(goToTop)}
          onJumpStart={leaveByNavigator}
          onJumpEnd={arriveByNavigator}
        />
        {/* A failed sync is reported, not offered again: the viewer is for
            reading, and the Desk is where sync is driven from. */}
        <DesktopSyncingStatus retry={false} />
        {/* Search is opened with Ctrl/Command+F, and the box that opens is
            anchored here. */}
        <div className={`pdf-search${searchOpen ? ' open' : ''}`}>
          {/* Under fingers alone the keys are not there: a button opens it
              (styles.js shows it on a touch screen). */}
          <button
            type="button"
            className="pdf-search-open bar-link"
            aria-label="Search PDF"
            aria-expanded={searchOpen}
            onClick={() => {
              if (searchOpen) { setSearchOpen(false); setSearchQuery(''); return; }
              setSearchOpen(true);
              window.requestAnimationFrame(() => searchInputRef.current?.focus());
            }}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.25" /><path d="m10.2 10.2 3.3 3.3" /></svg>
          </button>
          {searchOpen && (
            <div className="search-pop" role="search">
              <input
                ref={searchInputRef}
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    moveThroughSearch(e.shiftKey ? -1 : 1);
                  }
                }}
                placeholder="Search PDF"
                aria-label="Search PDF"
              />
              <span className="search-count" role="status">
                {searchIndexing ? 'Indexing…' : searchQuery.trim()
                  ? searchResults.length
                    ? `${activeSearchResult + 1} / ${searchResults.length}`
                    : 'No results'
                  : ''}
              </span>
              <button type="button" onClick={() => moveThroughSearch(-1)} disabled={!searchResults.length} aria-label="Previous result">↑</button>
              <button type="button" onClick={() => moveThroughSearch(1)} disabled={!searchResults.length} aria-label="Next result">↓</button>
              <button type="button" onClick={() => { setSearchOpen(false); setSearchQuery(''); }} aria-label="Close search">×</button>
            </div>
          )}
        </div>
        {/* Undo is Ctrl/Command+Z; where there are no keys it is a button
            (styles.js shows it on a touch screen). */}
        {!neverAnnotatable && (
          <button type="button" className="viewer-undo bar-link" aria-label="Undo" disabled={!undoable} onClick={() => runHistory('undo')}>
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 3 2.5 6l3 3" /><path d="M2.5 6h7a4 4 0 0 1 0 8H6" /></svg>
          </button>
        )}
        <span className={`tools${sheet ? ' open' : ''}`} role="group" aria-label="Tool">
          {/* The rack sits over the map rather than pushing it: reaching
              for a tool should not redraw the paper's shape. */}
          <span className="tools-rack">
          {availableTools.map((t) => (
            <span className={`tool-slot${tool === t.id ? ' held' : ''}`} key={t.id}>
              <button
                type="button"
                className={`tool${tool === t.id ? ' on' : ''}`}
                // The brush wears what it is loaded with, so the bar answers
                // "what will I draw with" without anything being opened.
                style={t.id === 'brush' ? { '--loaded': inkColor } : undefined}
                aria-pressed={tool === t.id}
                aria-label={t.label}
                aria-expanded={SHEETS.has(t.id) ? sheet === t.id : undefined}
                title={
                  t.id === 'brush'
                    ? `${t.label} (V) — ${t.hint}. V again for colour and width`
                    : t.id === 'cow'
                      ? `${t.label} (M) — ${t.hint}. M again to choose which`
                      : `${t.label} (${t.badge}) — ${t.hint}`
                }
                // Once to pick it up, again to open what belongs to it.
                onClick={() => takeTool(t.id)}
              >
                <ToolGlyph id={t.id} animal={animal} />
                {/* The key, on the thing it presses. A shortcut written only
                    in a tooltip is one nobody finds. */}
                <span
                  className="tool-key"
                  data-wide={t.badge.length > 1 ? 'true' : undefined}
                  aria-hidden="true"
                >
                  {t.badge}
                </span>
              </button>

              {/* Hung off the brush rather than put in the bar: how heavy
                  the ink is and what colour it is are facts about the
                  brush, and mean nothing while anything else is in hand.

                  Colour, then how much it hides, then the nib, then the
                  weight — and each row is drawn in everything chosen above
                  it, so by the last row the sample is the annotation itself: this
                  colour, this strong, from this nib, at that size. */}
              {t.id === 'brush' && brushOpen && (
                <div className="brush-pop" role="group" aria-label="The brush">
                  <span className="brush-label">Colour</span>
                  <div className="swatches">
                    {INK_COLORS.map((c, i) => (
                      <button
                        key={c.hex}
                        type="button"
                        className={`swatch${c.hex === inkColor ? ' on' : ''}`}
                        style={{ '--swatch': c.hex }}
                        aria-pressed={c.hex === inkColor}
                        aria-label={c.name}
                        title={`${c.name} (${i + 1})`}
                        onClick={() => setInkColor(c.hex)}
                      />
                    ))}
                  </div>
                  <span className="brush-label">Strength</span>
                  <div className="weights" role="group" aria-label="Transparency">
                    {INK_OPACITIES.map((o) => (
                      <button
                        key={o.value}
                        type="button"
                        className={`shade${o.value === inkOpacity ? ' on' : ''}`}
                        aria-pressed={o.value === inkOpacity}
                        aria-label={o.name}
                        title={o.name}
                        onClick={() => setInkOpacity(o.value)}
                      >
                        {/* One colour at three strengths, on the page the
                            ink will be on. It was half over white and half
                            over black, to show what survives underneath —
                            which said it, and looked like two colours were
                            being offered rather than one. */}
                        <span className="shade-sample">
                          <span
                            className="shade-ink"
                            style={{ background: inkColor, opacity: o.value }}
                          />
                        </span>
                      </button>
                    ))}
                  </div>
                  <span className="brush-label">Nib</span>
                  <div className="weights" role="group" aria-label="Nib">
                    {INK_SHAPES.map((sh) => (
                      <button
                        key={sh.id}
                        type="button"
                        className={`shape${sh.id === inkShape ? ' on' : ''}`}
                        aria-pressed={sh.id === inkShape}
                        aria-label={sh.name}
                        title={
                          sh.id === 'flat'
                            ? 'Flat — broad across the page, thin along it'
                            : 'Round — the same weight in every direction'
                        }
                        onClick={() => setInkShape(sh.id)}
                      >
                        {/* The nib's shape, at a size of its own. What is
                            being chosen here is which nib, and the row
                            below already says how big it is — a sample
                            that changed size too would be answering a
                            question that has been asked once already. */}
                        <span
                          className={`nib nib-${sh.id}`}
                          style={{ background: inkColor, opacity: inkOpacity }}
                        />
                      </button>
                    ))}
                  </div>
                  <span className="brush-label">Size</span>
                  <div className="weights">
                    {INK_WIDTHS.map((w, i) => (
                      <button
                        key={w}
                        type="button"
                        className={`weight${w === inkWidth ? ' on' : ''}`}
                        aria-pressed={w === inkWidth}
                        aria-label={`Width ${i + 1}`}
                        title={i === 0 ? 'Finest ([ and ])' : `Width ${i + 1}`}
                        onClick={() => setInkWidth(w)}
                      >
                        {/* The annotation itself, at the size and the strength
                            and the colour it will be made in — the same
                            strip the cursor shows, from the same
                            arithmetic. Nobody judges a stroke width from a
                            number, or from a dot that only ranks it. */}
                        <span
                          className={`weight-strip${inkShape === 'round' ? ' round' : ''}`}
                          // Fixed, and in proportion. The zoom is not part
                          // of what is being chosen here, and a row of
                          // controls that grew and shrank as the user
                          // zoomed the paper would be answering a question
                          // nobody asked. The brush on the page is what
                          // follows the zoom, because it is the only thing
                          // that has to agree with the ink.
                          style={{
                            width:
                              inkShape === 'round'
                                ? sampleSize(w).tall
                                : sampleSize(w).wide,
                            height: sampleSize(w).tall,
                            background: inkColor,
                            opacity: inkOpacity,
                          }}
                        />
                      </button>
                    ))}
                  </div>
                  {/* The one thing about the brush that is not in this
                      sheet, said where someone setting the brush up will
                      see it. */}
                  <p className="brush-tip">Try holding shift while drawing.</p>
                </div>
              )}

              {/* Hung off the animal rather than put in the bar: which
                  animal it is is a fact about this one tool, and means
                  nothing while anything else is in hand. */}
              {t.id === 'cow' && sheet === 'cow' && (
                <div className="brush-pop" role="group" aria-label="The menagerie">
                  <span className="brush-label">Animal</span>
                  <div className="beasts">
                    {ANIMALS.map((a) => (
                      <button
                        key={a.id}
                        type="button"
                        className={`beast${a.id === animal ? ' on' : ''}`}
                        aria-pressed={a.id === animal}
                        aria-label={a.label}
                        title={`${a.label} — ${a.hint}`}
                        onClick={() => setAnimal(a.id)}
                      >
                        {/* The animal itself, not its glyph: the sheet has
                            room for the drawing, and the drawing is what
                            the user is choosing between. */}
                        <svg viewBox={`0 0 ${a.box.w} ${a.box.h}`} aria-hidden="true">
                          {/* Scaled to the size the family is drawn at, not
                              left at whatever fraction of its own box the
                              species happens to fill: see `fitFor` in
                              animals.js. It is what makes a cat as big as a
                              cow here, and — since the pen is the same
                              fraction of the animal — what makes its line
                              the same number of pixels too. */}
                          <g
                            transform={`translate(${a.box.w / 2} ${a.box.h / 2}) scale(${a.fit.toFixed(
                              3
                            )}) translate(${-a.box.w / 2} ${-a.box.h / 2})`}
                          >
                            {/* A species arrives already painted — it has
                                parts that are filled and not stroked and
                                parts that are stroked and not filled. All
                                it wants from the sheet is the pen. */}
                            <g
                              strokeWidth={a.fitStroke}
                              dangerouslySetInnerHTML={{ __html: a.painted }}
                            />
                          </g>
                        </svg>
                        <span className="beast-name">{a.label}</span>
                      </button>
                    ))}
                    <button
                      type="button"
                      className="beast magic-wand-beast"
                      aria-label="Magic wand"
                      title="Magic wand — conjure ten random animals into the current view"
                      onClick={waveAnimalWand}
                    >
                      <svg viewBox="0 0 72 48" aria-hidden="true">
                        <g transform="rotate(-36 36 24)">
                          <path d="M19 30 L53 16" fill="none" stroke="currentColor" strokeWidth="4.5" strokeLinecap="round" />
                          <path d="M16 31 L22 27" fill="none" stroke="#d7a72d" strokeWidth="6" strokeLinecap="round" />
                        </g>
                        <path d="M54 7v10M49 12h10M62 18v7M58.5 21.5h7M48 23v6M45 26h6" fill="none" stroke="#d7a72d" strokeWidth="2" strokeLinecap="round" />
                      </svg>
                      <span className="beast-name">Magic wand</span>
                    </button>
                  </div>
                  <label className="brush-label" htmlFor="animal-speed">Speed</label>
                  <div className="animal-control">
                    <input
                      id="animal-speed"
                      type="range"
                      min="0.4"
                      max="1.8"
                      step="0.1"
                      value={animalSpeed}
                      onChange={(e) => setAnimalSpeed(Number(e.target.value))}
                    />
                  </div>
                  <label className="brush-label" htmlFor="animal-activity">Activities</label>
                  <div className="animal-control">
                    <input
                      id="animal-activity"
                      type="range"
                      min="0"
                      max="3"
                      step="0.25"
                      value={animalActivity}
                      onChange={(e) => setAnimalActivity(Number(e.target.value))}
                    />
                  </div>
                  <label className="brush-label" htmlFor="animal-follow">Follow page</label>
                  <div className="animal-control animal-follow-control">
                    <input
                      id="animal-follow"
                      type="checkbox"
                      checked={animalFollow}
                      onChange={(e) => setAnimalFollow(e.target.checked)}
                    />
                  </div>
                </div>
              )}

            </span>
          ))}
          </span>
        </span>
        {/* The paper page no longer offers the raw file, so the way to keep
            a copy lives here, beside the reading of it — and at the end of
            the bar, because everything before it acts on the page in front
            of you and this one leaves with a copy of it. */}
        {paper && (
          <span className="paper-menu" ref={paperMenuRef}>
            {/* The bar says nothing of whose reading a link opened: the
                card the link opens with does, for someone with no account,
                and each dug mark wears its sharer's face. */}
            <button
              type="button"
              className="bar-link paper-info-button"
              onClick={() => {
                setPaperInfoOpen((open) => !open);
                setNookPromptOpen(false);
                setSignInOffer(false);
              }}
              aria-expanded={paperInfoOpen}
              aria-haspopup="dialog"
              aria-label="Paper information"
              title="Paper information"
            >
              <svg className="info-glyph" viewBox="0 0 24 24" aria-hidden="true">
                <circle cx="12" cy="12" r="9.1" />
                <path d="M12 11.2v5.6" />
                <circle className="info-dot" cx="12" cy="7.7" r="1.15" />
              </svg>
            </button>
            {/* A paper that is not yet this user's, and could be: a file
                they opened, or one somebody shared with them. Either way
                the offer is the same two-sided one — go to your copy, or
                make one. A visitor with no account sees "Add to nook" too,
                and pressing it is where they are asked to sign in. */}
            {source?.addToNook && (
              showInNookHref ? (
                <button
                  type="button"
                  className="bar-link nook-add-button"
                  onClick={showInNook}
                >
                  Show in nook
                </button>
              ) : (
                <button
                  type="button"
                  className="bar-link nook-add-button"
                  onClick={addToNook}
                  disabled={nookStep === 'adding'}
                >
                  {nookStep === 'adding' ? 'Adding to nook…' : 'Add to nook'}
                </button>
              )
            )}
            {/* Whose annotations the pages carry: the reader's own, or a
                project's. Only where the reader has a project holding this
                paper is there anything to choose, so only then is it here;
                with a project on, it wears the project's colour and shows who
                has marked the paper, each in the colour their ink is drawn
                in; the name is in the menu and the tooltip, so the chip stays
                small. Last in the bar, after the paper's own controls, so it
                stands clear of the square buttons on its own. */}
            {(projectView || projectsHolding.length > 0) && (
              <span className="project-switch" ref={projectSwitchRef}>
                <button
                  type="button"
                  className={`bar-link project-pill${projectView ? ' on' : ''}`}
                  aria-haspopup="menu"
                  aria-expanded={projectMenuOpen}
                  title={projectView ? `Reading in ${projectView.name}` : 'Read with a project on'}
                  onClick={() => { setProjectMenuOpen((open) => !open); setPaperInfoOpen(false); tellProjectViewTip(); }}
                >
                  <svg className="project-glyph" viewBox="0.5 0.65 24 24" aria-hidden="true">
                    <circle cx="8.5" cy="9" r="3.2" /><circle cx="16.5" cy="9" r="3.2" />
                    <path d="M3 19.5c.6-3.4 2.9-5 5.5-5s4.9 1.6 5.5 5M11 19.5c.6-3.4 2.9-5 5.5-5s4.9 1.6 5.5 5" />
                  </svg>
                  {projectView && (
                    <span className="project-faces">
                      {whoMarked([...projectView.anchors, ...projectView.ink, ...projectView.clips], projectView.me).map((user) => (
                        <span key={user.uuid} className="who" style={{ '--who': memberInk(user) }} title={user.display_name}>
                          <Avatar user={user} className="mini-avatar" />
                        </span>
                      ))}
                    </span>
                  )}
                </button>
                {projectViewTipUp && (
                  <span className="learn-papol project-view-tip" role="dialog" aria-labelledby="project-view-tip-title">
                    <span className="kicker">Tip</span>
                    <strong id="project-view-tip-title">Switch views here</strong>
                    <span>
                      {projectsHolding.length === 1
                        ? <>This paper is also in <em>{projectsHolding[0].name}</em>. </>
                        : <>This paper is also in {projectsHolding.length} of your projects. </>}
                      Choose to see others’ remarks by selecting a project view.
                    </span>
                    <button type="button" className="learn-papol-close" onClick={tellProjectViewTip} aria-label="Dismiss this tip">
                      Got it
                    </button>
                  </span>
                )}
                {projectView?.myShelf && !projectVisibilityTipDismissed && !projectMenuOpen && (
                  <span className="learn-papol project-visibility-tip" data-shelf={projectView.myShelf} data-choosing={shelfChoices ? 'true' : undefined} role="dialog" aria-label="Who sees your digs">
                    {shelfChoices ? (
                      <>
                        <span>
                          {projectView.myShelf === 'public' ? 'Pick a private shelf.' : 'Pick a public shelf.'}
                        </span>
                        {shelfChoices.length > 0 ? (
                          <span className="shelf-choices" role="list">
                            {shelfChoices.map((shelf) => (
                              <button key={shelf.uuid} type="button" role="listitem" onClick={() => moveToShelf(shelf)} disabled={movingShelf}>
                                <span className="shelf-dot" style={{ background: shelf.color }} aria-hidden="true" />
                                {shelf.name}
                              </button>
                            ))}
                          </span>
                        ) : (
                          <span>{projectView.myShelf === 'public' ? 'You have no private shelf yet.' : 'You have no public shelf yet.'}</span>
                        )}
                        <span className="pdf-viewer-tip-actions">
                          <button type="button" onClick={() => setShelfChoices(null)}>Back</button>
                        </span>
                      </>
                    ) : (
                      <>
                        <span>
                          {projectView.myShelf === 'public'
                            ? 'Members of this project can see your digs and ink because this paper is on a public shelf.'
                            : projectView.showsPrivateShelf
                              ? 'Members of this project can see your digs and ink on your private-shelf papers, like this one.'
                              : 'Only you can see your digs and ink because this paper is on a private shelf.'}
                        </span>
                        <label className="tip-opt-out">
                          <input
                            type="checkbox"
                            checked={projectVisibilityTipNever}
                            onChange={(event) => setProjectVisibilityTipNever(event.target.checked)}
                          />
                          Do not show again
                        </label>
                        <span className="pdf-viewer-tip-actions">
                          {/* The choice itself is on the project's Manage tab. */}
                          {projectView.myShelf === 'private' && projectView.showsPrivateShelf && (
                            <button type="button" onClick={() => window.location.assign(appPath(`/project/${projectView.uuid}#manage`))}>Manage</button>
                          )}
                          {!(projectView.myShelf === 'private' && projectView.showsPrivateShelf) && (
                            <button type="button" onClick={chooseOtherShelf} disabled={movingShelf}>
                              {projectView.myShelf === 'public' ? 'Move to a private shelf' : 'Move to a public shelf'}
                            </button>
                          )}
                          <button type="button" className="learn-papol-close" onClick={dismissProjectVisibilityTip}>
                            Dismiss
                          </button>
                        </span>
                      </>
                    )}
                  </span>
                )}
                {projectMenuOpen && (
                  <div className="paper-info-pop project-menu" role="menu" data-tauri-drag-region="false">
                    <a role="menuitemradio" aria-checked={!projectView} href={withProject(window.location.href, null)}>Yours</a>
                    {projectsHolding.map((p) => (
                      <a key={p.uuid} role="menuitemradio" aria-checked={projectView?.uuid === p.uuid} href={withProject(window.location.href, p.uuid)}>
                        {p.name}
                      </a>
                    ))}
                  </div>
                )}
              </span>
            )}
            {nookStep === 'adding' && (
              <div className="paper-info-pop nook-ask nook-adding" data-tauri-drag-region="false">
                <NookAddingWait progress={nookProgress} />
              </div>
            )}
            {nookPromptOpen && ['confirm', 'ask', 'waiting'].includes(nookStep) && (
              <div className="paper-info-pop nook-ask" role="dialog" aria-labelledby="nook-ask-title" data-tauri-drag-region="false">
                <strong id="nook-ask-title">Add this paper to your nook</strong>
                <p>
                  {nookStep === 'waiting'
                    ? 'Continue in the Papol window. The paper is added as soon as you are signed in.'
                    : nookStep === 'confirm'
                      ? 'Anchors, ink, clips and digs are available after this file is added to your nook.'
                      : 'Sign in first. Anchors, ink, clips and digs are available after the paper is added to your nook.'}
                </p>
                <div className="nook-ask-actions">
                  <button type="button" onClick={() => { setNookPromptOpen(false); setNookStep('idle'); }}>Not now</button>
                  <button
                    type="button"
                    className={nookStep === 'waiting' ? '' : 'primary'}
                    onClick={nookStep === 'confirm' ? addToNook : askToSignIn}
                  >
                    {nookStep === 'confirm' ? 'Add to nook' : nookStep === 'ask' ? 'Sign in' : 'Show sign-in'}
                  </button>
                </div>
              </div>
            )}
            {signInOffer && nookStep === 'idle' && !nookPromptOpen && !paperInfoOpen && (
              <div className="paper-info-pop nook-ask sign-in-offer" role="dialog" aria-labelledby="sign-in-offer-title" data-tauri-drag-region="false">
                <button type="button" className="dismiss-button card-x" onClick={() => setSignInOffer(false)} aria-label="Close" title="Close">
                  ×
                </button>
                {/* A reading says whose it is, and what an account is for
                    here: the visitor's own marks on the paper. A link to
                    the paper alone is nobody's, and has Papol's own offer. */}
                <strong id="sign-in-offer-title">
                  {!sharedReading ? 'Sign in to Papol' : userName ? `Showing ${userName}’s annotations` : 'Showing shared annotations'}
                </strong>
                <p>
                  {sharedReading ? 'Sign in to add your own.' : 'Sign in to enjoy the full functionality of Papol.'}
                </p>
                <div className="nook-ask-actions">
                  <button type="button" onClick={() => setSignInOffer(false)}>Not now</button>
                  <button type="button" className="primary" onClick={signInFromOffer}>Sign in</button>
                </div>
              </div>
            )}
            {paperInfoOpen && (
              <div className="paper-info-pop" role="dialog" aria-label="Current paper information" data-tauri-drag-region="false">
                <button type="button" className="dismiss-button card-x" onClick={() => setPaperInfoOpen(false)} aria-label="Close" title="Close">
                  ×
                </button>
                {/* What scrolls, apart from what closes it: the × stays in its
                    corner of the box while an abstract moves beneath. */}
                <div className="paper-info-scroll">
                <h3 className="ref-title"><PaperTitle title={paperInfo?.title || paper.title} /></h3>
                {(paperInfo?.authors || paperAuthors(paper.authors)).length > 0 && (
                  <p className="ref-authors">
                    {(paperInfo?.authors || paperAuthors(paper.authors)).join(', ')}
                  </p>
                )}
                {(paperInfo?.venue || paper.journal || paperInfo?.year || paper.year) && (
                  <p className="ref-where">
                    {[paperInfo?.venue || paper.journal, paperInfo?.year || paper.year].filter(Boolean).join(' · ')}
                    {typeof paperInfo?.citations === 'number' && (
                      <span className="ref-cited">Cited by {paperInfo.citations.toLocaleString()}</span>
                    )}
                  </p>
                )}
                {!paperInfo && !paperInfoError && <p className="ref-looking">Looking up paper details…</p>}
                {paperInfoError && <p className="ref-unmatched">Details unavailable.</p>}
                {paperInfo?.abstract && <p className="ref-abstract full">{paperInfo.abstract}</p>}
                <div className="ref-links">
                  {paper.sha256 && (
                    <a
                      className="ref-link here"
                      href={appPath(`/paper/${paperName(paper.sha256)}`)}
                      onClick={(event) => {
                        if (focusDesktopDeskWindow(paper.sha256)) event.preventDefault();
                      }}
                    >Show in Papol</a>
                  )}
                  {/* The same handoff the bar offers, asked for here on
                      purpose: so it is shown whether or not the bar was put
                      away, and only where Papol for Mac could answer it. */}
                  {!DESKTOP && handoffCapableMac(window.navigator) && (
                    <button
                      type="button"
                      className="ref-link"
                      disabled={macHandoffStep === 'trying'}
                      title="Open in Papol for Mac"
                      onClick={() => {
                        const address = handoffAddressAt(window.location.href, {
                          page: currentView()?.page, openingPage,
                        });
                        if (!address) return;
                        setMacHandoffStep('trying');
                        attemptHandoff(address).then((verdict) => {
                          setMacHandoffStep(verdict === 'opened' ? 'idle' : 'missing');
                        });
                      }}
                    >{macHandoffStep === 'trying' ? 'Opening…' : 'Open in app'}</button>
                  )}
                  {/* An offer, not a verdict (US-7.34): nothing was seen to
                      open, which is not the same as nothing having opened. */}
                  {macHandoffStep === 'missing' && (
                    <a className="ref-link" href={DOWNLOAD_URL} target="_blank" rel="noreferrer" title="Download Papol for Mac">
                      Download app
                    </a>
                  )}
                  {(paperInfo?.url || paper.doi) && (
                    <a
                      className="ref-link"
                      href={paperInfo?.url || paperDoiHref(paper.doi)}
                      target="_blank"
                      rel="noreferrer"
                    >{paperInfo?.doi || paper.doi ? 'DOI' : 'Page'}</a>
                  )}
                  {/* A copy of the file to keep, saved under the paper's
                      title: the bytes the viewer already holds, so nothing
                      is fetched twice and the Mac app can save it too: the
                      file's own address asks who is asking and is no link
                      to follow, so the link waits for the bytes. A
                      scan whose pages are read here from better words is
                      offered with those words in it (shared/ocrPdf.js).
                      A file opened from disk is its opener's already; a
                      paper whose uploader asked that nobody download
                      it (mayDownloadPdf) keeps the link in its place,
                      greyed, saying so. */}
                  {!source?.openedFile && !mayDownloadPdf(paper) && (
                    <span className="ref-link is-forbidden" aria-disabled="true" title={DOWNLOAD_FORBIDDEN}>PDF</span>
                  )}
                  {!source?.openedFile && doc && mayDownloadPdf(paper) && (
                    <a
                      className="ref-link"
                      href={pdfHref(paper)}
                      download={pdfFileName({ title: paperInfo?.title || paper.title })}
                      target="_blank"
                      rel="noreferrer"
                      title="Download this PDF"
                      onClick={(event) => {
                        event.preventDefault();
                        const named = { title: paperInfo?.title || paper.title };
                        const words = ocrText?.doc === doc ? [...ocrText.pages.values()] : null;
                        (async () => {
                          const which = hasOcrWords(words) ? await whichPdfCopy() : ORIGINAL;
                          if (!which) return;
                          const bytes = await doc.getData();
                          if (which === ORIGINAL) return savePdfBytes(bytes, named);
                          const { ocrPdfBytes } = await import('../../shared/ocrPdf.js');
                          return savePdfBytes(await ocrPdfBytes(bytes, words), named, { ocr: true });
                        })().catch((err) => setError(`PDF download failed: ${err?.message || err}`));
                      }}
                    >PDF</a>
                  )}
                </div>
                </div>
              </div>
            )}
          </span>
        )}
      </header>
      </div>

      {error && (
        <div className="error-bar">
          {error}
          <button className="link-button" onClick={() => setError(null)}>
            dismiss
          </button>
        </div>
      )}


      {debugOffered && <DebugLegend analysis={analysis} />}
      <div className={`viewer-body${exploring ? ' exploring' : ''}`}>
        <ReturnPill
          returnView={returnView}
          onwardView={onwardView}
          hidden={returnPillHidden}
          notice={returnPillNotice}
          onBack={() => moveThroughLinks('back')}
          onForward={() => moveThroughLinks('forward')}
          onHide={hideReturnPill}
          onUndo={showReturnPill}
          onDismiss={() => setReturnPillNotice(false)}
        >
          {learnLinkTip}
        </ReturnPill>
        {learnClipTip}
        <div
          className={`pages${withMargin ? ' with-margin' : ''}`}
          style={withMargin ? { paddingLeft: PAGES_PADDING + MARGIN_GAP + MARGIN_WIDTH, paddingRight: PAGES_PADDING + MARGIN_GAP + MARGIN_WIDTH } : undefined}
          ref={scrollerRef}
          data-talk-host
          aria-busy={!doc}
          onPointerDown={(e) => {
            if (tool !== 'cow' || e.target.closest('.pdf-page')) return;
            const pages = [...e.currentTarget.querySelectorAll('.pdf-page')];
            const nearest = pages.reduce((best, el) => {
              const r = el.getBoundingClientRect();
              const dx = e.clientX < r.left ? r.left - e.clientX : Math.max(0, e.clientX - r.right);
              const dy = e.clientY < r.top ? r.top - e.clientY : Math.max(0, e.clientY - r.bottom);
              const distance = Math.hypot(dx, dy);
              return !best || distance < best.distance ? { el, r, distance } : best;
            }, null);
            if (!nearest) return;
            const x = Math.max(-0.08, Math.min(1.08, (e.clientX - nearest.r.left) / nearest.r.width));
            const y = Math.max(-0.10, Math.min(1.10, 1 - (e.clientY - nearest.r.top) / nearest.r.height));
            dropAnimal(Number(nearest.el.dataset.page), { x, y });
          }}
        >
          {!doc && showPdfLoading && (
            <div className="pdf-loading">
              <div className="pdf-loading-card">
                {pdfFraction != null
                  ? <Progress fraction={pdfFraction} label={pdfSyncing ? 'Syncing' : 'Downloading'} detail={pdfDetail} />
                  : <Working label={pdfSyncing ? 'Syncing…' : 'Loading…'} />}
              </div>
            </div>
          )}
          {(!doc || !scale) && (
            <>
              <div className="page-skeleton" />
              <div className="page-skeleton" />
            </>
          )}
          {scale && pages.map((n, index) => (
            <React.Fragment key={n}>
              {index > 0 && (
                <div
                  className="animal-gutter"
                  aria-hidden="true"
                  onPointerDown={(e) => {
                    if (tool !== 'cow') return;
                    e.stopPropagation();
                    const pageEl = e.currentTarget.nextElementSibling;
                    if (!pageEl?.classList.contains('pdf-page')) return;
                    const r = pageEl.getBoundingClientRect();
                    const x = Math.max(-0.08, Math.min(1.08, (e.clientX - r.left) / r.width));
                    // Stored against the lower sheet but physically above
                    // its top edge, in the gray inter-page margin.
                    const y = Math.max(1.01, Math.min(1.10, 1 - (e.clientY - r.top) / r.height));
                    dropAnimal(n, { x, y });
                  }}
                />
              )}
              {!mountedPages.has(n) ? (
                <LazyPageShell
                  pageNumber={n}
                  size={defaultPageSize}
                  scale={scale}
                  previewUrl={previewUrls.get(n)}
                />
              ) : <Suspense fallback={(
                <LazyPageShell
                  pageNumber={n}
                  size={defaultPageSize}
                  scale={scale}
                  previewUrl={previewUrls.get(n)}
                />
              )}><AidedPage
              Page={PdfPage}
              aids={pageAidsProp}
              doc={doc}
              pageNumber={n}
              initiallyNear={n === initiallyVisiblePage}
              initialSize={defaultPageSize}
              previewUrl={previewUrls.get(n)}
              scale={scale}
              renderScaleStore={renderScaleStore}
              anchors={anchorsByPage.get(n) || EMPTY_INK}
              activeAnchorUuid={anchorsByPage.get(n)?.some((anchor) => anchor.uuid === activeAnchorUuid) ? activeAnchorUuid : null}
              analysis={analysis}
              ocrText={ocrText?.doc === doc && ocrText.pages.has(n) ? ocrText : null}
              terms={terms}
              openReferenceUuid={openReferencePage === n ? openCite?.referenceUuid ?? null : null}
              onOpenReference={pageOpenReference}
              onFollowLink={pageFollowLink}
              onShowTelescope={pageShowTelescope}
              onLetGoTelescope={pageLetGoTelescope}
              onKeepTelescope={pageKeepTelescope}
              onDragTelescope={pageDragTelescope}
              telescope={telescope?.page === n ? telescope : null}
              onSelectAnchor={pageSelectAnchor}
              onMoveAnchor={pageMoveAnchor}
              readOnly={readOnly}
              tool={tool}
              ink={inkByPage.get(n) || EMPTY_INK}
              provenanceHighlights={wantedSelectionByPage.get(n) || EMPTY_INK}
              selectionHighlights={selectionHighlightsByPage.get(n) || EMPTY_INK}
              provenanceBox={wantedBox?.page === n ? wantedBox : null}
              selectedInk={selectedInkPages.has(n) ? selectedInk : null}
              hoveredInkObjects={hoveredInk.pages.has(n) ? hoveredInk.objects : EMPTY_INK}
              inkColor={inkColor}
              inkWidth={inkWidth}
              inkOpacity={inkOpacity}
              inkShape={inkShape}
              onDrawStroke={pageDrawStroke}
              onSelectInk={pageSelectInk}
              onHoverInkObjects={pageHoverInk}
              onEraseStroke={pageEraseStroke}
              onEraseAnchor={pageEraseAnchor}
              onRemoveAnchor={pageRemoveAnchor}
              onHover={pageHover}
              onDropAnchor={pageDropAnchor}
              onMarkPlace={pageMarkPlace}
              clips={clipsByPage.get(n) || EMPTY_INK}
              project={pageProject}
              visitingDig={visitDig?.page === n ? pageVisitDig : null}
              onCloseVisitingDig={closeVisitDig}
              onCreateClip={pageCreateClip}
              onUpdateClip={pageUpdateClip}
              onCommitClip={pageCommitClip}
              onRemoveClip={pageRemoveClip}
              selectedClipUuid={clipsByPage.get(n)?.some((clip) => clip.uuid === selectedClipUuid)
                ? selectedClipUuid
                : null}
              onSelectClip={setSelectedClipUuid}
              onSendClip={pageSendClip}
              onMoveStroke={pageMoveStroke}
              animal={animal}
              animalSpeed={animalSpeed}
              animalActivity={animalActivity}
              animals={animalsByPage.get(n) || EMPTY_INK}
              onDropAnimal={pageDropAnimal}
              onMoveAnimal={pageMoveAnimal}
              onEraseAnimal={pageEraseAnimal}
              searchMatches={searchResultsByPage.get(n) || EMPTY_INK}
              activeSearchId={searchResults[activeSearchResult]?.page === n
                ? searchResults[activeSearchResult].id
                : null}
              citationOccurrence={occurrencePlace?.page === n ? citationOccurrence : null}
              citationStart={startPlace?.page === n ? startPlace.boxes : null}
              onOccurrenceShown={occurrenceShown}
              linkRipple={linkRipple?.page === n ? linkRipple : null}
              onLinkRippleEnd={endLinkRipple}
              /></Suspense>}
            </React.Fragment>
          ))}
          {/* The room a paper wider than the viewer is given across for the
              clips past its edges (putAcross): no height, only width. */}
          <div className="across-room" ref={acrossRoom} aria-hidden="true" />
          {withMargin && scale && (
            <DigMargin
              scrollerRef={scrollerRef} lines={marginLines} layoutKey={scale}
              open={marginOpen} picked={marginPicked} onOpen={(line, dig) => openInMargin(line, dig)} onClose={() => closeMargin()} onRead={marginDigRead}
              project={digView} onChanged={marginDigChanged}
            />
          )}
          {openCite && (
            <ReferenceCard
              anchor={openCite.anchor}
              reference={reference}
              error={referenceError}
              requiresNook={source?.openedFile && !paper?.copy_uuid}
              onClose={closeReference}
              position={openCite.index}
              count={openCite.referenceUuids.length}
              onPrevious={openCite.index > 0 ? () => openReference(
                openCite.referenceUuids[openCite.index - 1],
                openCite.anchor,
                null,
                openCite.referenceUuids,
                openCite.label,
                openCite.place
              ) : null}
              onNext={openCite.index < openCite.referenceUuids.length - 1 ? () => openReference(
                openCite.referenceUuids[openCite.index + 1],
                openCite.anchor,
                null,
                openCite.referenceUuids,
                openCite.label,
                openCite.place
              ) : null}
              onReportProblem={reportCitationProblem}
              places={openCite.places ? {
                count: openCite.places.length,
                at: openCite.at,
                page: openCite.place.page,
                exact: openCite.place.exact,
              } : null}
              exploring={!!exploring}
              backTo={exploring?.startView?.page ?? null}
              onBack={() => moveThroughLinks('back')}
              onPreviousPlace={() => stepOccurrence(-1)}
              onNextPlace={() => stepOccurrence(1)}
            />
          )}
          {selectionPaint && !neverAnnotatable && (
            <span
              ref={selectionActionsRef}
              className={`selection-actions${selectionPaint.selecting ? ' selecting' : ''}`}
              style={{
                left: selectionPaint.left,
                top: selectionPaint.top,
              }}
            >
              <ItemActions
                key={selectionPaint.placement}
                label="Selected text actions"
                placement={selectionPaint.placement}
                preserveFocus
                actions={[
                  {
                    label: 'Paint selected text',
                    title: selectionPaint.text == null
                      ? 'Preparing selected text…'
                      : 'Paint selected text',
                    icon: <ToolGlyph id="brush" />,
                    style: { color: inkColor, '--loaded': inkColor },
                    disabled: selectionPaint.text == null,
                    onSelect: paintSelection,
                  },
                  // Where the reader can dig: paint these words and open
                  // the paint's dig.
                  ...(pageProject ? [{
                    label: 'Dig selected text',
                    title: selectionPaint.text == null
                      ? 'Preparing selected text…'
                      : 'Dig: paint selected text and write about it',
                    icon: <TalkGlyph outline />,
                    disabled: selectionPaint.text == null,
                    onSelect: digSelection,
                  }] : []),
                  {
                    label: 'Send selected text to a board or the Lounge',
                    title: selectionPaint.text == null
                      ? 'Preparing selected text…'
                      : 'Send selected text to a board or the Lounge',
                    icon: <ActionGlyph name="send" />,
                    tone: 'accent',
                    disabled: selectionPaint.text == null,
                    onSelect: openSendSelection,
                  },
                  // On a paper the reader keeps: point these words at
                  // their definition.
                  ...(source?.terms ? [{
                    label: 'Define selected text',
                    title: selectionPaint.text == null
                      ? 'Preparing selected text…'
                      : definableTerm(selectionPaint.text)
                        ? 'Define: choose this term’s definition in the paper'
                        : selectionPaint.text.length > appLimits.defined_terms.term_length_max
                          ? 'Select fewer words to define them'
                          : 'Select words to define them',
                    icon: <ActionGlyph name="define" />,
                    disabled: !definableTerm(selectionPaint.text),
                    onSelect: openDefine,
                  }] : []),
                ]}
              />
            </span>
          )}
          {inkActions && !neverAnnotatable && (
            <span
              className="selection-actions ink-actions"
              style={{ left: inkActions.left, top: inkActions.top }}
            >
              {/* The bar every picked thing wears: whose it is with a
                  project on, its dig, and — the reader's own — sending
                  what is under it, or removing it. */}
              <ThingBar
                key={selectedStrokes[0]?.uuid}
                digs={pageProject}
                annotation={inkDug ?? selectedStrokes[0] ?? {}}
                startOpen={Boolean(inkDug) || Boolean(selectedInk?.dig)}
                unseen={Boolean(inkDug) && inkPick.current.dug}
                reopen={inkDug ? selectedInk?.at : null}
                label={`ink on page ${selectedStrokes[0]?.page}`}
                actionsLabel="Paint actions"
                actions={selectedStrokes[0]?.theirs ? [] : [
                  {
                    label: 'Send painted text to a board or the Lounge',
                    title: inkActions.text == null
                      ? 'Reading the text under this paint…'
                      : inkActions.text ? 'Send painted text to a board or the Lounge' : 'No text under this paint',
                    icon: <ActionGlyph name="send" />,
                    tone: 'accent',
                    disabled: !inkActions.text,
                    onSelect: openSendPaint,
                  },
                  {
                    label: 'Remove paint',
                    title: 'Remove paint (Delete)',
                    icon: <ActionGlyph name="trash" />,
                    danger: true,
                    onSelect: removeSelectedInk,
                  },
                ]}
              />
            </span>
          )}
        </div>

        <button
          type="button"
          className="feedback-button"
          onClick={() => {
            setFeedbackReportError(false);
            setFeedbackContent('');
            setFeedbackOpen(true);
          }}
        >
          Feedback
        </button>

        {feedbackOpen && (
          <FeedbackDialog
            submit={submitFeedback}
            prompt="What went wrong, or what would you like the viewer to do?"
            errorNote="Papol encountered an unexpected error while opening this PDF. Review the details below and choose whether to send them to the developer."
            initialContent={feedbackContent}
            reportError={feedbackReportError}
            context={{ project: projectView?.name }}
            onClose={closeFeedback}
          />
        )}

        {searchWrap && (
          <div
            key={searchWrap.id}
            className="search-wrap-sign"
            role="status"
            aria-label={searchWrap.direction > 0 ? 'Wrapped to first result' : 'Wrapped to last result'}
          >
            <span aria-hidden="true">{searchWrap.direction > 0 ? '↻' : '↺'}</span>
          </div>
        )}

        {defining && (
          <div
            ref={definingDialogRef}
            className="sheet-back"
            role="dialog"
            aria-modal="true"
            aria-label="Define a term"
            tabIndex="-1"
            onClick={closeDefining}
          >
            <div className="sheet define-sheet" onClick={(event) => event.stopPropagation()}>
              <h3>Define a term</h3>
              <label className="send-selection-field">
                <span>Term</span>
                <input
                  type="text"
                  maxLength={appLimits.defined_terms.term_length_max}
                  value={defining.term}
                  onChange={(event) => setDefining({ ...defining, term: event.target.value })}
                />
              </label>
              {definitions.length ? (
                <>
                  <p className="define-ask" id="define-ask">Choose its definition in this paper, each shown as printed, or draw a box around it yourself. Wherever the term is printed, pointing at it will show the definition and a press will go there.</p>
                  <ul className="define-list" aria-labelledby="define-ask">
                    {definitions.map((definition) => (
                      <li key={definition.uuid} className="define-item">
                        <button
                          type="button"
                          className="define-choice"
                          disabled={defining.busy || !definableTerm(defining.term)}
                          onClick={() => defineTerm(definition)}
                        >
                          <span className="define-head">
                            <strong>{definition.label}</strong>
                            <span className="define-about">{definition.title || ''}</span>
                            <span className="define-page">p. {definition.page}</span>
                          </span>
                          {/* The definition as printed, to read before choosing. */}
                          <DefinitionPicture doc={doc} page={definition.page} box={definition.box} />
                        </button>
                        <button
                          type="button"
                          className="define-box"
                          aria-label={`Adjust the box of ${definition.label}`}
                          disabled={defining.busy || !definableTerm(defining.term)}
                          onClick={() => boxTerm(definition)}
                        >
                          Adjust its box
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="define-ask">
                  {analysis?.status === 'pending'
                    ? 'Papol is still reading this paper for its definitions. Try again in a moment.'
                    : 'Papol found no definitions in this paper: nothing headed “Definition”.'}
                </p>
              )}
              {analysis?.status !== 'pending' && (
                <button
                  type="button"
                  className="define-box anywhere"
                  disabled={defining.busy || !definableTerm(defining.term)}
                  onClick={() => boxTerm(null)}
                >
                  Draw a box on any page instead
                </button>
              )}
              {defining.error && <p className="feedback-error">{defining.error}</p>}
              <div className="feedback-actions">
                <button type="button" onClick={closeDefining} disabled={defining.busy}>Cancel</button>
              </div>
            </div>
          </div>
        )}

        {boxing && (
          <TermBoxer
            scrollerRef={scrollerRef}
            term={boxing.term}
            value={boxing.value}
            scale={scale}
            busy={Boolean(boxing.busy)}
            error={boxing.error}
            onChange={setBoxValue}
            onSave={saveBox}
            onCancel={closeBoxing}
          />
        )}

        {sendSelection && (
          <div
            ref={sendDialogRef}
            className="sheet-back"
            role="dialog"
            aria-modal="true"
            aria-label={`Send ${sendSelection.kind === 'clip' ? 'clipped area' : 'selected text'} to ${source?.threads ? 'a board or the Lounge' : 'a board'}`}
            tabIndex="-1"
            onClick={closeSendSelection}
          >
            <div className="sheet send-selection-sheet" onClick={(event) => event.stopPropagation()}>
              <h3>{sendComplete === LOUNGE ? 'Sent to the Lounge' : sendComplete ? 'Sent to staging' : source?.threads ? 'Send' : 'Send to a board'}</h3>
              {sendComplete === LOUNGE ? (
                <>
                  <div className="feedback-actions">
                    {!IS_DESKTOP && <a className="send-selection-lounge" href={appPath('/lounge')}>Open the Lounge</a>}
                    <button type="button" className="primary" onClick={closeSendSelection}>Done</button>
                  </div>
                </>
              ) : sendComplete ? (
                <>
                  <p>{sendSelection.kind === 'clip' ? 'The clip' : 'The excerpt'} is waiting in the board’s staging area.</p>
                  <div className="feedback-actions">
                    <button type="button" className="primary" onClick={closeSendSelection}>Done</button>
                  </div>
                </>
              ) : (
                <>
                  {sendSelection.kind !== 'clip' && <label className="send-selection-field">
                    <span>Text</span>
                    <textarea
                      rows="7"
                      maxLength={sendTo === LOUNGE ? appLimits.text.thread_excerpt : appLimits.text.board_content}
                      value={sendSelection.text}
                      onChange={(event) => setSendSelection({ ...sendSelection, text: event.target.value })}
                      autoFocus
                    />
                  </label>}
                  {/* Where it goes: one of the reader's own boards, or the
                      Lounge, for friends to reply to. One or the other, so
                      the two are the halves of one switch, and what belongs
                      to a board sits under it: the list of boards. */}
                  {source?.threads ? (
                    <div className="send-selection-field">
                      <span id="send-to-label">Send to</span>
                      <div className="send-to" role="radiogroup" aria-labelledby="send-to-label">
                        <label className="send-to-choice">
                          <input
                            type="radio"
                            name="send-to"
                            className="send-to-board"
                            checked={sendTo !== LOUNGE}
                            onChange={() => setSendTo(sendBoards.some((board) => board.uuid === sendBoardKept) ? sendBoardKept : sendBoards[0]?.uuid || '')}
                          />
                          <span>
                            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2" /><rect x="7" y="8" width="4.5" height="5" rx=".8" /><rect x="14" y="10.5" width="3.5" height="5.5" rx=".8" /></svg>
                            A board
                          </span>
                        </label>
                        <label className="send-to-choice is-lounge">
                          <input
                            type="radio"
                            name="send-to"
                            className="send-to-lounge"
                            checked={sendTo === LOUNGE}
                            onChange={() => { setSendBoardKept(sendTo); setSendTo(LOUNGE); }}
                          />
                          <span>
                            <svg viewBox="0 0 24 24" aria-hidden="true"><g transform="translate(0 -0.5)"><circle cx="9" cy="9" r="3" /><path d="M3.5 19c.4-3.2 2.6-5 5.5-5s5.1 1.8 5.5 5" /><circle cx="16.8" cy="8.2" r="2.4" /><path d="M16.6 13.2c2.2.2 3.7 1.7 4 4.3" /></g></svg>
                            The Lounge
                          </span>
                        </label>
                      </div>
                      {sendTo !== LOUNGE && <Select
                        aria-label="Board"
                        value={sendTo}
                        onChange={setSendTo}
                        disabled={!sendBoards.length}
                        options={sendBoards.length ? sendBoards.map((candidate) => ({ value: candidate.uuid, label: candidate.name })) : [{ value: '', label: 'No boards yet' }]}
                      />}
                    </div>
                  ) : (
                    <div className="send-selection-field">
                      <label htmlFor="send-to-board">Board</label>
                      <Select
                        id="send-to-board"
                        value={sendTo}
                        onChange={setSendTo}
                        disabled={!sendBoards.length}
                        options={sendBoards.length ? sendBoards.map((candidate) => ({ value: candidate.uuid, label: candidate.name })) : [{ value: '', label: 'No boards available' }]}
                      />
                    </div>
                  )}
                  <label className="send-selection-field">
                    <span>{sendTo === LOUNGE ? 'My words' : 'Comment'} <small>optional</small></span>
                    <textarea
                      rows="3"
                      maxLength={sendTo === LOUNGE ? appLimits.text.thread_words : appLimits.text.board_content}
                      value={sendSelection.comment}
                      onChange={(event) => setSendSelection({ ...sendSelection, comment: event.target.value })}
                    />
                  </label>
                  {sendTo !== LOUNGE && <p className="send-selection-source">
                    {sendSelection.kind === 'clip'
                      ? `Source: Page ${sendSelection.page}`
                      : <>Source: <PaperTitle title={paper?.title || 'Paper'} />, page {sendSelection.page}.</>}
                  </p>}
                  {sendError && <p className="feedback-error">{sendError}</p>}
                  <div className="feedback-actions">
                    <button type="button" onClick={closeSendSelection} disabled={sendBusy}>Cancel</button>
                    <button
                      type="button"
                      className="primary"
                      disabled={sendBusy || !sendTo || (sendSelection.kind !== 'clip' && !sendSelection.text.trim())}
                      onClick={sendSelectionOn}
                    >
                      {sendBusy ? 'Sending…' : sendTo === LOUNGE ? 'Send to the Lounge' : 'Send to board'}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        )}

      </div>
    </>
  );
}
