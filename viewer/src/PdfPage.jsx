import React, { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
// The same legacy build as App.jsx (see there): one pdf.js, and one that
// runs in WebKit.
import { AnchorGlyph, AnimalJointed, ANCHOR_D, ANCHOR_HANG } from './glyphs';
import { animalFor } from './animals';
import { stepCow as stepAnimal, poseCow as poseAnimal } from './cow';
import { citationHolds, pageOverlays } from './references';
import { STRIP_RATIO } from '../../shared/ink.js';
import { wheelZoom } from '../../shared/wheelZoom.js';
import { floatClipFrame, pinchClipFrame, resizeClipFrame } from './clipResize';
import { anchorSpotAtPage } from './anchorDrag';
import { pageRenderQueue, SCROLL_QUIET_MS } from './pageRenderQueue';
import { pageWake, REDRAW_BACKOFF_MS } from './pageWake.js';
import { markViewerPerformance, measureViewerPerformance } from './performance.js';
import appLimits from '../../shared/appLimits.js';
import { pdfjsReady } from './pdfRuntime.js';
import { keepSelectionSteady } from './selectionEnd.js';
import { ocrTextContent } from '../../shared/ocrText.js';
import { texTextContent } from '../../shared/texText.js';
import { spanType } from './scriptText';
import { selectLineOnTripleClick } from './lineSelection.js';
import { withinSpan } from './selectionInk.js';
import { doubleClickMarksPlace, nearText, onBareGround } from './blankDoubleClick.js';
import ActionGlyph from '../../shared/ui/ActionGlyph.jsx';
import { memberInk } from './project.js';
import { darkShown, subscribeTheme } from '../../shared/theme.js';
import ThingBar, { VisitingDig } from './ThingBar.jsx';
import DebugLayer from './DebugLayer.jsx';
import { telescopeHolds } from './telescope.js';
import { AidLayer, ContextCard } from './ReadingAids.jsx';
import { TWO_FINGERS, createFingerScroll, pencilInHand, sawPointer } from './fingers.js';

/**
 * One rendered page, plus the pins that live on it.
 *
 * Two coordinate systems meet here and only here. pdf.js draws in device
 * pixels at whatever scale the user has chosen; an anchor is stored as a
 * fraction of the page in PDF user space, origin bottom-left. `viewport`
 * converts between them, so nothing above this component ever sees a pixel.
 */
// Points nearer than this to the last one add bytes and no shape. In page
// units, so it means the same thing on a tall page as on a wide one.
const MIN_STEP = appLimits.viewer.ink_point_step_min;
// How near the eraser has to pass. Generous, because rubbing something out
// is a gesture rather than a click on a one-pixel line — and the same for
// everything, whatever it was drawn at. It used to widen with the stroke,
// on the reasoning that a heavier line covers more page; what that meant in
// the hand was that the eraser reached further for some ink than for other
// ink, and reaching is the part the user has to aim.
const ERASE_REACH = 9;
// How far the glow stands out from a stroke the eraser is over. A margin,
// not a multiple: the halo used to be drawn at a multiple of the stroke's
// own width, so a heavy line got a heavy glow and a fine one got almost
// none — when what the glow is saying, "this one", is the same either way.
const HALO_SPREAD = 5;
// An anchor is a pin the size of a fingertip rather than a line, so the
// eraser has to be nearer its point before it counts as over it.
const ANCHOR_REACH = 13;
// The ceiling the API enforces, applied here so a stroke is never refused
// after it has been drawn.
const MAX_POINTS = appLimits.counts.ink_points;
// One object, so clearing the highlight does not count as a change.
const EMPTY_DOOMED = { ink: [], anchors: [], animals: [] };
// How wide a stroke is to take hold of, whatever it was drawn at.
const GRAB_WIDTH = 14;
// Draw, then stop and hold: the stroke snaps to a straight line from where
// it began, square to the page. Underlining a sentence and ruling a bar
// down a margin are most of what a brush is used for on a paper, and both
// want a line that is exactly level or exactly upright — which is the one
// thing a hand drawing freehand never manages. Long enough not to fire on
// someone drawing slowly and carefully.
const STRAIGHTEN_HOLD = 550;

// Near: within a screen of the view, so worth drawing now, before it
// arrives. Kept: within three, so what was drawn is worth keeping for the
// way back. Past that a page gives its bitmap back.
const NEAR_MARGIN = '100% 50%';
const KEPT_MARGIN = '300% 100%';

// A page's bitmap is never larger than this. Past it — a letter page beyond
// about 2.9× on a Retina screen — the drawing is stretched rather than drawn
// bigger. Not for drawing time: WebKit draws canvases in its GPU process,
// and even a 56-megapixel page costs the main thread a few milliseconds.
// For memory: that page holds about 225MB, and a scanned page at the same
// zoom was 178 megapixels, about 700MB.
const MAX_CANVAS_PIXELS = appLimits.viewer.canvas_pixels_max;
const outputRatio = (width, height) => Math.min(
  window.devicePixelRatio || 1,
  Math.sqrt(MAX_CANVAS_PIXELS / (width * height))
);
// Past that limit, the part of the page on screen is drawn again at full
// sharpness over the stretched whole: about a window's worth of pixels at
// any zoom. With this much margin round it, a little scrolling stays sharp.
const DETAIL_MARGIN = 0.25;

// A text layer laid out at one zoom is scaled to others, and rebuilt only
// once the zoom is more than this many times larger or smaller.
const TEXT_RESCALE_LIMIT = appLimits.viewer.text_rescale_ratio_max;

// A page's text, handed to pdf.js's TextLayer in slices: each in a task of
// its own, and each only once scrolling has paused, so building a dense page
// never holds a frame. The spans come out exactly as from the whole text —
// same items, same order — so search's span indexes still hold.
const TEXT_SLICE = 100;
const textInSlices = (textContent, queue, isCancelled) => {
  const { items, styles, lang } = textContent;
  let next = 0;
  return new ReadableStream({
    async pull(controller) {
      if (next > 0) await queue.quiet();
      if (isCancelled()) {
        controller.close();
        return;
      }
      controller.enqueue({ items: items.slice(next, next + TEXT_SLICE), styles, lang });
      next += TEXT_SLICE;
      if (next >= items.length) controller.close();
    },
  }, { highWaterMark: 0 });
};

// A canvas's memory goes back as soon as it has no size, without waiting for
// the collector to notice the element is gone.
// How much thicker a translucent stroke is laid on a dark page.
const DARK_PAGE_WASH = 1.6;

const releaseCanvas = (canvas) => {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
};

// How far a page is from being on screen, in pixels: 0 when it is, with the
// distance of its middle from the view's middle ordering those on screen.
// Null once it has left the document.
const distanceFromView = (el) => {
  const root = el?.closest('.pages');
  if (!root) return null;
  const view = root.getBoundingClientRect();
  const box = el.getBoundingClientRect();
  const gap = (from, to, start, end) => (to < start ? start - to : from > end ? from - end : 0);
  return gap(box.top, box.bottom, view.top, view.bottom)
    + gap(box.left, box.right, view.left, view.right)
    + Math.abs((box.top + box.bottom) / 2 - (view.top + view.bottom) / 2) / 1000;
};

// Whether a point, as fractions of the page, falls in a box stored the same way.
// `reach` lets the point be that far outside it, across and down.
const boxHolds = (box, x, y, reach = null) => (
  x >= box.x - (reach?.x || 0) && x <= box.x + box.w + (reach?.x || 0)
  && y >= box.y - (reach?.y || 0) && y <= box.y + box.h + (reach?.y || 0)
);

// What a PDF link says it does, for its tooltip and its label.
const EMPTY_TERMS = [];

const linkTitle = (link) => {
  if (link.href) return link.href;
  if (link.kind === 'term') return `Go to ${link.defined}, where you defined “${link.label}”`;
  if (link.name) return `Go to ${link.name}`;
  if (link.kind) return `Go to ${link.kind[0].toUpperCase()}${link.kind.slice(1)} ${link.label}`;
  return `Go to page ${link.spot.page}`;
};

// A telescoped rule, with the command (or control) key held, is kept here as a
// clip rather than gone to.
// A term the reader defined is telescoped as a rule is: its definition shown at the term.
const telescopes = (link) => link?.spot?.kind === 'rule' || link?.spot?.kind === 'term';
// Anything a link names with a box is kept the same way: a figure, a table,
// an algorithm, a footnote, a statement. A section is only its heading, and
// a bare place in the paper has no box: those are gone to, as ever.
const clipsHere = (link) => !!link?.spot?.box && link.spot.kind !== 'section';
const keepsTelescope = (link, event) => clipsHere(link) && (event.metaKey || event.ctrlKey);
// How far outside a citation or a link a finger's tap still reaches it.
const FINGER_REACH = 9;
// How far a finger may stray and still have tapped.
const TAP_SLOP = 10;
const KEEP_KEY = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform || globalThis.navigator?.userAgent || '') ? '⌘-click' : 'Ctrl-click';
// What the pointer is told over a link: where it leads, and that it can be kept here.
const linkTip = (link) => (clipsHere(link) ? `${linkTitle(link)} · ${KEEP_KEY} to clip it here` : linkTitle(link));

// A box stored as fractions of the page, as CSS.
// The middle of a link, for a press that has no point of its own: the
// keyboard's, or one on the rule a telescope shows under the link.
const boxMiddle = (box) => ({ x: box.x + box.w / 2, y: box.y + box.h / 2 });

// How far the viewer has moved its pages and floating clips across, in CSS
// pixels (App.jsx's settleAcross): a floating clip is seen that far from
// where its frame says.
const acrossOf = (element) => Number(element?.closest('.pages')?.dataset.across) || 0;
// The viewer's box as a floating clip's frame is a share of it.
const floatBox = (element) => {
  const viewer = element?.closest('.pages');
  const box = viewer?.getBoundingClientRect();
  if (!box) return box;
  return { left: box.left + acrossOf(viewer), top: box.top, width: box.width, height: box.height };
};

const boxStyle = (box) => ({
  left: `${box.x * 100}%`,
  top: `${box.y * 100}%`,
  width: `${box.w * 100}%`,
  height: `${box.h * 100}%`,
});

// `telescope` is a clip of a named rule shown while its name is under the
// pointer, not kept: the pointer may come onto it (`hold`), and pressed,
// it leads to the rule. Dragged, it is kept where it is let go (`keep`). A clip's source may be on another page than the
// clip sits on (`source.page`): a rule brought to where it is cited.
function ClipBox({ clip, doc, selected, readOnly, telescope = null, project, onChange, onCommit, onRemove, onSelect, onSend }) {
  const rootRef = useRef(null);
  const canvasRef = useRef(null);
  const renderRef = useRef(null);
  const clipPaintedRef = useRef(null);
  const paintClipRef = useRef(null);
  const resizeNeedsPaintRef = useRef(false);
  const resizePaintFrameRef = useRef(null);
  const gestureRef = useRef(null);
  const draggedRef = useRef(false);
  const [floatViewport, setFloatViewport] = useState(null);
  // A mouse resting on a clip brings its bar and its resize handle, as
  // picking it does, and they go when it leaves: resting picks nothing. A
  // finger has no resting, so on touch they still come with the tap that
  // picks the clip.
  const [hovered, setHovered] = useState(false);
  // Pointer movement is local to this one clip. Sending every pixel through
  // App rerendered every PDF page; the shared state only needs the result
  // once the clip is put down.
  const [liveFrame, setLiveFrame] = useState(clip.frame);

  // Before the next paint: a frame kept anew by the viewer (a clip carried
  // by the paper's edge, App.jsx's keepCarried) arrives as the move that
  // stood in for it is taken off.
  useLayoutEffect(() => {
    if (!gestureRef.current && !pinchRef.current) setLiveFrame(clip.frame);
  }, [clip.frame]);

  // A pinch with the pointer in a clip resizes the clip, about the pointer,
  // and leaves the paper's zoom alone. Chrome and Firefox deliver a trackpad
  // pinch as a wheel event with ctrlKey set; Safari sends its own gesture
  // events (as App.jsx's zoom has it). The listeners are the DOM's own: they
  // must not be passive, and they must stop the event before the pages'
  // zoom, which listens on the scroller above, hears it.
  const pinchRef = useRef(null);
  const pinchStateRef = useRef(null);
  pinchStateRef.current = { clip, liveFrame, onChange, onCommit };
  const pinchable = !readOnly && !telescope;
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !pinchable) return undefined;
    const settle = () => {
      const pinch = pinchRef.current;
      pinchRef.current = null;
      if (!pinch) return;
      window.clearTimeout(pinch.timer);
      // The bitmap was stretched while the pinch moved; draw it once at the
      // size it came to.
      paintClipRef.current?.();
      const state = pinchStateRef.current;
      state.onChange({ frame: pinch.frame });
      state.onCommit({ frame: pinch.frame });
    };
    const resize = (factor, at) => {
      const state = pinchStateRef.current;
      const pdfPage = root.closest('.pdf-page')?.getBoundingClientRect();
      const container = state.clip.floating ? floatBox(root) : root.closest('.pdf-page')?.getBoundingClientRect();
      if (!pdfPage?.height || !container) return;
      const pinch = pinchRef.current || { frame: state.liveFrame };
      pinch.frame = pinchClipFrame(
        pinch.frame,
        factor,
        at,
        (state.clip.source.w * pdfPage.width) / (state.clip.source.h * pdfPage.height),
        container,
      );
      pinchRef.current = pinch;
      setLiveFrame(pinch.frame);
    };
    // A zoom of the paper already under way keeps its pinch, though the
    // clip has come under the pointer.
    const papersPinch = () => !pinchRef.current && root.closest('.pages')?.classList.contains('zooming');
    const onWheel = (event) => {
      if ((!event.ctrlKey && !event.metaKey) || papersPinch() || !wheelZoom().zooms(event)) return;
      event.preventDefault();
      event.stopPropagation();
      resize(Math.exp(-event.deltaY / 100), { x: event.clientX, y: event.clientY });
      // A wheel says nothing of its end: the pinch is over when it pauses.
      window.clearTimeout(pinchRef.current?.timer);
      if (pinchRef.current) pinchRef.current.timer = window.setTimeout(settle, 160);
    };
    let gestureScale = 1;
    let gesturing = false;
    const onGestureStart = (event) => {
      if (papersPinch()) return;
      event.preventDefault();
      event.stopPropagation();
      gesturing = true;
      gestureScale = event.scale;
    };
    const onGestureChange = (event) => {
      if (!gesturing) return;
      event.preventDefault();
      event.stopPropagation();
      const factor = event.scale / gestureScale;
      gestureScale = event.scale;
      resize(factor, { x: event.clientX, y: event.clientY });
    };
    const onGestureEnd = (event) => {
      if (!gesturing) return;
      event.preventDefault();
      event.stopPropagation();
      gesturing = false;
      settle();
    };
    root.addEventListener('wheel', onWheel, { passive: false });
    root.addEventListener('gesturestart', onGestureStart, { passive: false });
    root.addEventListener('gesturechange', onGestureChange, { passive: false });
    root.addEventListener('gestureend', onGestureEnd, { passive: false });
    return () => {
      settle();
      root.removeEventListener('wheel', onWheel);
      root.removeEventListener('gesturestart', onGestureStart);
      root.removeEventListener('gesturechange', onGestureChange);
      root.removeEventListener('gestureend', onGestureEnd);
    };
  }, [pinchable]);

  useLayoutEffect(() => {
    // Floating, it goes across with the pages (App.jsx's settleAcross moves
    // it from here on); locked, its page carries it.
    const across = clip.floating ? acrossOf(rootRef.current) : 0;
    if (rootRef.current) rootRef.current.style.translate = across ? `${across}px` : '';
    if (!clip.floating) return undefined;
    const viewport = rootRef.current?.closest('.pages');
    let frame = null;
    const update = () => {
      const box = viewport?.getBoundingClientRect();
      if (box) setFloatViewport({ left: box.left, top: box.top, width: box.width, height: box.height });
    };
    const scheduleUpdate = () => {
      if (frame == null) frame = requestAnimationFrame(() => {
        frame = null;
        update();
      });
    };
    update();
    const observer = new ResizeObserver(scheduleUpdate);
    if (viewport) observer.observe(viewport);
    window.addEventListener('resize', scheduleUpdate);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', scheduleUpdate);
      if (frame != null) cancelAnimationFrame(frame);
    };
  }, [clip.floating]);

  // A clip's bitmap is lost with the page's (pageWake.js): forget what it
  // was drawn for, and draw it again.
  useEffect(() => {
    const output = canvasRef.current;
    const repaint = () => {
      clipPaintedRef.current = null;
      paintClipRef.current?.();
    };
    // Drawn again once restored: until then the lost context draws nothing.
    output?.addEventListener('contextrestored', repaint);
    const unsubscribe = pageWake().subscribe((reason) => {
      if (reason === 'wake') repaint();
    });
    return () => {
      output?.removeEventListener('contextrestored', repaint);
      unsubscribe();
    };
  }, []);

  useLayoutEffect(() => {
    const output = canvasRef.current;
    if (!output || !doc) return undefined;
    let cancelled = false;
    const paint = async () => {
      const bounds = output.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      const ratio = window.devicePixelRatio || 1;
      const width = Math.max(1, Math.round(bounds.width * ratio));
      const height = Math.max(1, Math.round(bounds.height * ratio));
      const wanted = {
        doc,
        page: clip.source.page ?? clip.page,
        source: `${clip.source.x}:${clip.source.y}:${clip.source.w}:${clip.source.h}`,
        width,
        height,
      };
      const painted = clipPaintedRef.current;
      if (painted?.doc === wanted.doc
        && painted.page === wanted.page
        && painted.source === wanted.source
        && painted.width === wanted.width
        && painted.height === wanted.height) return;
      // Record the requested bitmap before changing canvas dimensions: that
      // change can itself produce another ResizeObserver notification.
      clipPaintedRef.current = wanted;
      if (output.width !== width) output.width = width;
      if (output.height !== height) output.height = height;
      const page = await doc.getPage(clip.source.page ?? clip.page);
      if (cancelled) return;
      const viewport = page.getViewport({ scale: 1 });
      const sx = width / (clip.source.w * viewport.width);
      const sy = height / (clip.source.h * viewport.height);
      const context = output.getContext('2d');
      context.clearRect(0, 0, width, height);
      renderRef.current?.cancel();
      const task = page.render({
        canvasContext: context,
        viewport,
        transform: [
          sx, 0, 0, sy,
          -clip.source.x * viewport.width * sx,
          -clip.source.y * viewport.height * sy,
        ],
      });
      renderRef.current = task;
      try {
        await task.promise;
      } catch (error) {
        if (error?.name !== 'RenderingCancelledException') throw error;
      }
    };
    const requestPaint = () => paint().catch(() => {});
    paintClipRef.current = requestPaint;
    requestPaint();
    let observerFrame = null;
    const observer = new ResizeObserver(() => {
      // The existing bitmap scales cleanly while the handle is moving. A
      // fresh PDF.js render for every pointer sample only cancels the one
      // before it; paint once at the final size after the gesture instead.
      if (gestureRef.current?.kind === 'resize' || pinchRef.current) {
        resizeNeedsPaintRef.current = true;
        return;
      }
      resizeNeedsPaintRef.current = false;
      if (observerFrame == null) observerFrame = requestAnimationFrame(() => {
        observerFrame = null;
        requestPaint();
      });
    });
    observer.observe(output);
    return () => {
      cancelled = true;
      // A paint cut short here never reached the canvas, so the next one
      // must not take it for done.
      clipPaintedRef.current = null;
      if (paintClipRef.current === requestPaint) paintClipRef.current = null;
      if (resizePaintFrameRef.current != null) {
        cancelAnimationFrame(resizePaintFrameRef.current);
        resizePaintFrameRef.current = null;
      }
      renderRef.current?.cancel();
      observer.disconnect();
      if (observerFrame != null) cancelAnimationFrame(observerFrame);
    };
  }, [
    doc,
    clip.page,
    clip.source.page,
    clip.source.x,
    clip.source.y,
    clip.source.w,
    clip.source.h,
  ]);

  const begin = (event, kind) => {
    // A finger on a clip not yet picked scrolls the paper; its tap picks
    // the clip, and then it moves.
    if (event.pointerType === 'touch' && kind === 'move' && !selected) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    const container = clip.floating
      ? event.currentTarget.closest('.pages').getBoundingClientRect()
      : event.currentTarget.closest('.pdf-page').getBoundingClientRect();
    const pdfPage = event.currentTarget.closest('.pdf-page').getBoundingClientRect();
    gestureRef.current = {
      kind,
      x: event.clientX,
      y: event.clientY,
      page: container,
      frame: liveFrame,
      lastFrame: liveFrame,
      shift: clip.floating ? acrossOf(event.currentTarget) : 0,
      rendered: rootRef.current?.getBoundingClientRect(),
      aspect: (clip.source.w * pdfPage.width) / (clip.source.h * pdfPage.height),
    };
    if (kind === 'move' && rootRef.current) rootRef.current.style.willChange = 'transform';
    draggedRef.current = false;
  };

  const move = (event) => {
    const gesture = gestureRef.current;
    if (!gesture) return;
    event.stopPropagation();
    const dx = (event.clientX - gesture.x) / gesture.page.width;
    const dy = (event.clientY - gesture.y) / gesture.page.height;
    if (Math.abs(event.clientX - gesture.x) + Math.abs(event.clientY - gesture.y) > 5) {
      draggedRef.current = true;
    }
    if (gesture.kind === 'move') {
      const moved = { ...gesture.frame, x: gesture.frame.x + dx, y: gesture.frame.y + dy };
      // A floating clip goes over the viewer's edges as far as the reader
      // takes it, short of leaving altogether.
      const frame = clip.floating ? floatClipFrame(moved, gesture.page, gesture.shift) : moved;
      gesture.lastFrame = frame;
      // Moving does not change the clip's contents or dimensions. Let the
      // compositor carry the already-painted layer instead of asking React
      // and layout to reposition it for every pointer sample.
      if (rootRef.current) {
        rootRef.current.style.transform = `translate(${
          (frame.x - gesture.frame.x) * gesture.page.width}px, ${
          (frame.y - gesture.frame.y) * gesture.page.height}px)`;
      }
      return;
    }
    const resized = resizeClipFrame(gesture.frame, gesture.rendered, {
      x: event.clientX - gesture.x,
      y: event.clientY - gesture.y,
    }, gesture.aspect, gesture.page);
    const { w, h } = resized;
    const frame = { ...gesture.frame, w, h };
    gesture.lastFrame = frame;
    setLiveFrame(frame);
  };

  const finish = (event) => {
    event.stopPropagation();
    const gesture = gestureRef.current;
    gestureRef.current = null;
    // A telescope dragged is kept where it is let go, as a clip locked to
    // the page it is on.
    if (telescope && gesture && draggedRef.current) {
      telescope.keep(clip, gesture.lastFrame);
      return;
    }
    if (gesture?.kind === 'move' && rootRef.current) {
      setLiveFrame(draggedRef.current ? gesture.lastFrame : gesture.frame);
      rootRef.current.style.transform = '';
      rootRef.current.style.willChange = '';
    }
    if (gesture?.kind === 'resize') {
      if (resizePaintFrameRef.current != null) cancelAnimationFrame(resizePaintFrameRef.current);
      resizePaintFrameRef.current = requestAnimationFrame(() => {
        resizePaintFrameRef.current = null;
        resizeNeedsPaintRef.current = false;
        paintClipRef.current?.();
      });
    }
    if (gesture && draggedRef.current) {
      onChange({ frame: gesture.lastFrame });
      onCommit({ frame: gesture.lastFrame });
    }
  };

  const resizeWithKeyboard = (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    const root = rootRef.current;
    const pdfPage = root?.closest('.pdf-page')?.getBoundingClientRect();
    const container = (clip.floating ? root?.closest('.pages') : root?.closest('.pdf-page'))?.getBoundingClientRect();
    const rendered = root?.getBoundingClientRect();
    if (!pdfPage || !container || !rendered) return;
    const step = event.shiftKey ? 32 : 8;
    const direction = ['ArrowRight', 'ArrowDown'].includes(event.key) ? step : -step;
    const delta = ['ArrowLeft', 'ArrowRight'].includes(event.key)
      ? { x: direction, y: 0 }
      : { x: 0, y: direction };
    const resized = resizeClipFrame(
      liveFrame,
      rendered,
      delta,
      (clip.source.w * pdfPage.width) / (clip.source.h * pdfPage.height),
      container,
    );
    const frame = { ...resized, x: liveFrame.x, y: liveFrame.y };
    setLiveFrame(frame);
    onChange({ frame });
    onCommit({ frame });
  };

  const toggleFloating = (event) => {
    event.stopPropagation();
    const floating = !clip.floating;
    const element = rootRef.current.getBoundingClientRect();
    // The viewer's box is taken where its floating clips are seen from, so
    // the clip stays put on the screen as it changes hands.
    const destination = clip.floating
      ? rootRef.current.closest('.pdf-page').getBoundingClientRect()
      : floatBox(rootRef.current);
    const w = Math.min(0.9, element.width / destination.width);
    const h = Math.min(0.9, element.height / destination.height);
    const placed = {
      x: (element.left - destination.left) / destination.width,
      y: (element.top - destination.top) / destination.height,
      w,
      h,
    };
    // Let go of its page, the clip stays where it is on the screen, over the
    // viewer's edge or not.
    const frame = floating ? floatClipFrame(placed, destination, acrossOf(rootRef.current)) : placed;
    setLiveFrame(frame);
    onChange({ frame, floating });
    onCommit({ frame, floating });
  };

  const positionStyle = clip.floating && floatViewport
    ? {
        position: 'fixed',
        left: floatViewport.left + liveFrame.x * floatViewport.width,
        top: floatViewport.top + liveFrame.y * floatViewport.height,
        width: liveFrame.w * floatViewport.width,
        height: liveFrame.h * floatViewport.height,
      }
    : boxStyle(liveFrame);

  // Picked out, a clip wears the bar every picked thing wears: whose it is
  // with a project on, its dig, and — the reader's own — what else can be
  // done to it.
  // Nothing to reach for on a telescope, or on a clip the reader can
  // neither change nor dig.
  const reachable = !telescope && !(readOnly && !project);
  const bar = (selected || (hovered && reachable)) && (
    <ThingBar
      className="clip-bar"
      digs={project}
      annotation={clip}
      label={`a clip on page ${clip.page}`}
      // In a reading opened by link a clip is picked out for one thing,
      // to read what its sharer wrote on it: the dig comes up with the pick.
      startOpen={Boolean(project?.given) && selected}
      reopen={project?.given && selected ? clip.uuid : null}
      actionsLabel="Clip actions"
      actions={readOnly ? [] : [
        {
          label: clip.floating ? 'Lock clip to paper' : 'Let clip float with the viewport',
          title: clip.floating ? 'Lock to paper' : 'Free float',
          icon: <ActionGlyph name={clip.floating ? 'unlock' : 'lock'} />,
          pressed: clip.floating,
          onSelect: toggleFloating,
        },
        {
          label: 'Send clipped content to a board or the Lounge',
          icon: <ActionGlyph name="send" />,
          tone: 'accent',
          onSelect: () => canvasRef.current?.toBlob((blob) => { if (blob) onSend(blob); }, 'image/png'),
        },
        { label: 'Remove clipped view', title: 'Remove', icon: <ActionGlyph name="trash" />, danger: true, onSelect: onRemove },
      ]}
    />
  );

  return (<>
    <aside
      ref={rootRef}
      className={`paper-clip${selected ? ' selected' : ''}${clip.theirs ? ' theirs' : ''}${telescope ? ' telescope' : ''}${telescope?.tag ? ' tagged' : ''}`}
      style={positionStyle}
      data-float={clip.floating ? clip.uuid : undefined}
      aria-label={telescope ? telescope.title : 'Clipped paper content'}
      // Someone else's clip is a view they cut and placed. It is theirs to
      // move, so here it is simply part of the page — picked out, with a
      // project on, only to say whose it is.
      title={!telescope && readOnly && clip.user ? `${clip.user.display_name}’s clipped view` : undefined}
      onPointerDown={readOnly && !telescope ? undefined : (event) => begin(event, 'move')}
      onPointerMove={readOnly && !telescope ? undefined : move}
      onPointerUp={readOnly && !telescope ? undefined : finish}
      onPointerCancel={readOnly && !telescope ? undefined : finish}
      onPointerEnter={telescope
        ? (event) => telescope.hold(true, event)
        : (event) => { if (event.pointerType === 'mouse') setHovered(true); }}
      onPointerLeave={telescope ? (event) => telescope.hold(false, event) : () => setHovered(false)}
      // Using the bar's buttons holds nothing: the bar goes with the
      // pointer. A dig opened from it as a card of its own is the one
      // exception, since the card is the bar's and would go with it: that
      // picks the clip, so the dig is not lost to a pointer that wandered.
      onClickCapture={hovered && !selected && reachable
        ? (event) => {
            if (event.target.closest?.('.clip-bar :is(.talk-pin, .thing-face)') && !project?.inMargin?.(clip.uuid)) onSelect();
          }
        : undefined}
      onClick={readOnly && !project && !telescope ? undefined : (event) => {
        event.stopPropagation();
        if (!draggedRef.current) onSelect();
        draggedRef.current = false;
      }}
    >
      {telescope?.tag && <span className="telescope-tag">{telescope.tag}</span>}
      <canvas ref={canvasRef} className="clip-canvas" />
      {bar}
      {/* Where the bar will stand, kept for it while it is away: a pointer
          brought there straight from the page, not over the clip, has
          reached for the clip all the same and meets the bar. */}
      {!bar && reachable && <span className={`clip-reach${readOnly ? ' is-theirs' : ''}`} aria-hidden="true" />}
      {(selected || hovered) && !readOnly && (
        <span
          className="clip-resize"
          role="button"
          tabIndex="0"
          aria-label="Resize clipped view"
          title="Resize; use arrow keys for precise changes"
          onKeyDown={resizeWithKeyboard}
          onPointerDown={(event) => begin(event, 'resize')}
          onPointerMove={move}
          onPointerUp={finish}
          onPointerCancel={finish}
        />
      )}
    </aside>
  </>);
}

function PdfPage({
  doc,
  pageNumber,
  initiallyNear = false,
  initialSize,
  previewUrl,
  scale,
  renderScaleStore,
  anchors,
  activeAnchorUuid,
  analysis,
  ocrText,
  openReferenceUuid,
  onOpenReference,
  onFollowLink,
  onShowTelescope,
  onLetGoTelescope,
  onKeepTelescope,
  onDragTelescope,
  telescope = null,
  terms = EMPTY_TERMS,
  // The paper's reading aids, { sha, data, resolve } (readingAids.js), and,
  // while a context card is open on this page, which half of the page
  // this is: { part: 'head' | 'tail', cardId, cut } (AidedPage).
  aids = null,
  slice = null,
  onSelectAnchor,
  onMoveAnchor,
  readOnly = false,
  project = null,
  // A friend's dig open on this page for a visit: { dig, x, y, me }.
  visitingDig = null,
  onCloseVisitingDig,
  tool,
  ink,
  provenanceHighlights = [],
  selectionHighlights = [],
  provenanceBox = null,
  selectedInk,
  hoveredInkObjects,
  inkColor,
  inkWidth,
  inkOpacity,
  inkShape,
  onDrawStroke,
  onSelectInk,
  onHoverInkObjects,
  onEraseStroke,
  onEraseAnchor,
  onRemoveAnchor,
  onHover,
  onDropAnchor,
  onMarkPlace,
  clips = [],
  onCreateClip,
  onUpdateClip,
  onCommitClip,
  onRemoveClip,
  selectedClipUuid,
  onSelectClip,
  onSendClip,
  onMoveStroke,
  animal,
  animalSpeed,
  animalActivity,
  animals,
  onDropAnimal,
  onMoveAnimal,
  onEraseAnimal,
  searchMatches,
  activeSearchId,
  citationOccurrence = null,
  citationStart = null,
  onOccurrenceShown,
  linkRipple = null,
  onLinkRippleEnd,
}) {
  const holderRef = useRef(null);
  const occurrenceRef = useRef(null);
  useLayoutEffect(() => {
    if (citationOccurrence && occurrenceRef.current) onOccurrenceShown?.(occurrenceRef.current);
  }, [citationOccurrence]);
  const textHostRef = useRef(null);
  const textTaskRef = useRef(null);
  const [size, setSize] = useState(() => ({
    width: initialSize?.width || 0,
    height: initialSize?.height || 0,
  }));
  // The page at the opening position need not wait for IntersectionObserver's
  // first callback before claiming the otherwise idle drawing queue.
  const [near, setNear] = useState(initiallyNear);
  const [kept, setKept] = useState(false);
  const nearRef = useRef(initiallyNear);
  // The zoom pages are drawn at. A page near the view follows it; a page
  // away from it keeps the value it last had, so a settled zoom re-renders
  // only the pages about to be redrawn — re-rendering every page of a long
  // paper held that frame for up to 70ms. A page coming near catches up.
  const heldRenderScale = useRef(null);
  const renderScale = useSyncExternalStore(renderScaleStore.subscribe, () => {
    if (nearRef.current || heldRenderScale.current == null) heldRenderScale.current = renderScaleStore.get();
    return heldRenderScale.current;
  });
  // Where the drawing goes, and what is there now: { canvas, doc, scale }.
  const canvasHostRef = useRef(null);
  const paintedRef = useRef(null);
  // Set when the drawing on show can no longer be trusted — its canvas was
  // lost, the viewer is back from a night away, or drawing it failed — and
  // a count that goes up to ask for it again (pageWake.js).
  const staleRef = useRef(false);
  const [redraw, setRedraw] = useState(0);
  const failuresRef = useRef(0);
  // What the citations and links below were worked out for.
  const overlaysForRef = useRef(null);
  // What the drawing on show was made for, { doc, scale }: the text layer
  // waits for the first one, and the sharp detail for each.
  const [drawn, setDrawn] = useState(null);
  // The lower half of a page cut in two is a second drawing of the page,
  // which takes a moment: until it is in, it shows the first half's.
  useLayoutEffect(() => {
    if (slice?.part !== 'tail') return;
    const host = canvasHostRef.current;
    const shown = document.querySelector(`.pdf-page[data-page="${pageNumber}"]:not([data-slice="tail"]) .page-canvas > canvas:not(.page-detail)`);
    if (!host || host.firstChild || !shown?.width) return;
    const copy = document.createElement('canvas');
    copy.width = shown.width;
    copy.height = shown.height;
    try { copy.getContext('2d', { alpha: false }).drawImage(shown, 0, 0); } catch { return; }
    if (!host.firstChild) host.appendChild(copy);
  }, []);
  const darkPages = useSyncExternalStore(subscribeTheme, darkShown, () => false);
  // A sharper drawing of the part on screen, over a limited bitmap:
  // { canvas, doc, scale, region }, the region in fractions of the page.
  const detailRef = useRef(null);
  // The built text layer, { layer, doc, scale, wrapper, container }, and a
  // count that goes up whenever a new one is in, for the search highlights.
  const textLayerRef = useRef(null);
  const [textReady, setTextReady] = useState(0);
  // This page's words as a better eye read them, when it is a scan that
  // was: its text is laid from them, not from the PDF's own.
  const words = ocrText?.pages.get(pageNumber) ?? null;
  // Whether the user's selection reaches into this page's text. A page that
  // holds it keeps its text layer, however far away the user scrolls:
  // taking the spans away, or rebuilding them, would drop the selection.
  const [holdsSelection, setHoldsSelection] = useState(false);
  const renderScaleRef = useRef(renderScale);
  renderScaleRef.current = renderScale;
  // The citation markers on this page. Worked out when the page first
  // comes into view, because finding them means resolving the PDF's own
  // links, and a page nobody has reached should not cost that.
  const [citations, setCitations] = useState([]);
  const [hoveredCitation, setHoveredCitation] = useState(-1);
  // The PDF's own links: "see Section 3", "Figure 4", a URL in a footnote.
  const [links, setLinks] = useState([]);
  const [hoveredLink, setHoveredLink] = useState(-1);
  // The telescope: a rule's name under the pointer shows the rule beside it
  // at once; the pointer gone from the name, and not onto the rule, lets it
  // go at once. Nothing waits. The pointer reaches the rule over the gap
  // between the two, which counts as the name (telescopeHolds).
  const overTelescopeRef = useRef(false);
  // The name whose rule is shown, where the pointer is in the gap between them.
  const heldLink = (x, y) => (
    telescope?.link && telescopeHolds(telescope.link, telescope.clips.map(({ clip }) => clip.frame), x, y)
      ? links.indexOf(telescope.link)
      : -1
  );
  // Shown as the pointer comes onto the name, and not again while it stays:
  // a rule let go by Escape or a press stays gone.
  useLayoutEffect(() => {
    const link = hoveredLink >= 0 ? links[hoveredLink] : null;
    if (telescopes(link)) onShowTelescope(link, pageNumber, linkTitle(link));
    else if (telescope && !overTelescopeRef.current) onLetGoTelescope();
  }, [hoveredLink]);
  useLayoutEffect(() => {
    // A rule taken away under the pointer never saw it leave.
    if (!telescope) overTelescopeRef.current = false;
  }, [telescope]);
  const holdTelescope = (over, event) => {
    overTelescopeRef.current = over;
    if (over) return;
    // Off the rule and back onto its name, or the gap before it: the move
    // that follows says so, and the rule stays.
    const box = holderRef.current?.getBoundingClientRect();
    if (box?.width && box.height && telescope?.link) {
      const x = (event.clientX - box.left) / box.width;
      const y = (event.clientY - box.top) / box.height;
      if (boxHolds(telescope.link, x, y) || heldLink(x, y) >= 0) return;
    }
    onLetGoTelescope();
  };
  // The drag lives in a ref, because pointermove fires faster than React
  // re-renders and a stale `moved` flag would read a drag as a click. The
  // state alongside it exists only to redraw the pin under the pointer.
  const dragRef = useRef(null);
  const dragScrollRef = useRef(null);
  const [drag, setDrag] = useState(null);
  // Set when a drag ends, so the click that follows it is not also read as
  // "open the menu".
  const draggedRef = useRef(false);
  // Ink being laid down now. In a ref for the same reason the drag is:
  // pointermove outruns React, and the state beside it exists only to put
  // the wet stroke on screen while it is being made.
  const wetRef = useRef(null);
  const [wet, setWet] = useState(null);
  const clipRef = useRef(null);
  const clipOverlayRef = useRef(null);
  const clipWindowRef = useRef(null);
  const clipVerticalRef = useRef(null);
  const clipHorizontalRef = useRef(null);
  // Set once a stroke has snapped straight: from then on the pointer moves
  // the far end of the line rather than adding to a freehand path.
  const straightRef = useRef(false);
  const holdRef = useRef(null);
  // Shift, held now. Unlike the hold, this is not sticky: let go of shift
  // and the freehand line the hand actually drew comes back, because it was
  // never thrown away — only drawn over.
  const shiftRef = useRef(false);
  // What the eraser is over. Shown lit rather than left to be guessed at:
  // rubbing out is not undoable here, and a user should be able to see
  // what is about to go before they press.
  const [doomed, setDoomed] = useState(EMPTY_DOOMED);
  // Where the brush is hovering, so its own footprint can be drawn on the
  // page under it.
  const [brushAt, setBrushAt] = useState(null);
  // Where the pointer is over this page, and whether it is over it at all —
  // kept whatever tool is in hand, so that picking up the brush can show it
  // straight away instead of waiting to be told where the hand is.
  const overRef = useRef(false);
  const lastAtRef = useRef(null);
  // A stroke being carried. Like the pin's drag, in a ref because
  // pointermove outruns React, with state beside it only to redraw the ink
  // under the hand.
  const inkDragRef = useRef(null);
  const [inkDrag, setInkDrag] = useState(null);

  // Only pages near the view are drawn: a 40-page PDF should not cost 40
  // canvases up front. Measured against the scroller, which is what clips
  // the pages — against the window, a margin cannot reach past the
  // scroller's edge, and a page was only drawn once it was already showing.
  useEffect(() => {
    const el = holderRef.current;
    const root = el?.closest('.pages');
    if (!el || !root) return undefined;
    const watch = (rootMargin, set) => {
      const io = new IntersectionObserver(([entry]) => set(entry.isIntersecting), { root, rootMargin });
      io.observe(el);
      return io;
    };
    const observers = [
      watch(NEAR_MARGIN, (isNear) => {
        nearRef.current = isNear;
        setNear(isNear);
      }),
      watch(KEPT_MARGIN, setKept),
    ];
    return () => observers.forEach((io) => io.disconnect());
  }, []);

  // Measured once, unscaled: every size below is then arithmetic, so a
  // zoom changes the layout in the same frame instead of a promise later.
  useEffect(() => {
    let cancelled = false;
    doc.getPage(pageNumber).then((page) => {
      if (cancelled) return;
      const viewport = page.getViewport({ scale: 1 });
      setSize({ width: viewport.width, height: viewport.height });
    });
    return () => {
      cancelled = true;
    };
  }, [doc, pageNumber]);

  // A page can finish its first measurement during an active zoom after a
  // scale-only parent update was memoized away. Bring that newly measured
  // shell directly to the scroller's current scale before it is painted.
  useLayoutEffect(() => {
    const holder = holderRef.current;
    if (!holder || !size.width || !size.height || !renderScale) return;
    const currentScale = Number(holder.closest('.pages')?.dataset.scale) || scale;
    holder.style.width = `${size.width * currentScale}px`;
    holder.style.height = `${size.height * currentScale}px`;
    const inner = holder.querySelector(':scope > .page-inner');
    if (inner) {
      inner.style.transform = currentScale === renderScale
        ? ''
        : `scale(${currentScale / renderScale})`;
      inner.style.setProperty('--unzoom', String(renderScale / currentScale));
    }
  }, [size.width, size.height, renderScale, scale]);

  // Drawn into a canvas of its own and swapped in when finished, so a page
  // keeps showing its last drawing — stretched, after a zoom — instead of
  // going blank while the next is made. Drawing waits its turn in the queue
  // every page shares (pageRenderQueue.js). `data-painted` says at what
  // scale the drawing on show was made.
  useEffect(() => {
    if (!near || !renderScale || !size.width) return undefined;
    const painted = paintedRef.current;
    if (painted?.doc === doc && painted.scale === renderScale && !staleRef.current) return undefined;
    let cancelled = false;
    let task = null;
    let drawing = null;
    let retry = null;
    markViewerPerformance('first-page-render-requested', { page: pageNumber });
    const withdraw = pageRenderQueue().request({
      scrollSensitive: true,
      priority: () => (cancelled ? null : distanceFromView(holderRef.current)),
      // A zoom begun while this is drawing stops it (the queue's zooming):
      // the drawing is for the scale being left, and pdf.js would spend a
      // slice of each of the zoom's frames on it. It is asked for again
      // once the zoom is quiet, if this scale is still the one wanted.
      interrupt: () => {
        if (!task) return false;
        task.cancel();
        return true;
      },
      run: async () => {
        markViewerPerformance('first-page-render-started', { page: pageNumber });
        const page = await doc.getPage(pageNumber);
        if (cancelled) return;
        const viewport = page.getViewport({ scale: renderScale });
        const ratio = outputRatio(viewport.width, viewport.height);
        drawing = document.createElement('canvas');
        drawing.width = Math.floor(viewport.width * ratio);
        drawing.height = Math.floor(viewport.height * ratio);
        drawing.addEventListener('contextlost', () => drawingLostRef.current?.());
        markViewerPerformance('first-page-canvas-started', { page: pageNumber });
        task = page.render({
          canvasContext: drawing.getContext('2d', { alpha: false }),
          viewport,
          transform: ratio === 1 ? null : [ratio, 0, 0, ratio, 0, 0],
        });
        try {
          await task.promise;
        } catch (err) {
          if (err?.name === 'RenderingCancelledException') {
            releaseCanvas(drawing);
            drawing = null;
            return;
          }
          // Not drawn is not done: try again shortly, and after that on the
          // next wake or return of the network, instead of leaving the page
          // blank for as long as it stays near.
          staleRef.current = true;
          const wait = REDRAW_BACKOFF_MS[failuresRef.current];
          failuresRef.current += 1;
          if (wait != null && !cancelled) retry = setTimeout(() => setRedraw((n) => n + 1), wait);
          throw err;
        }
        const host = canvasHostRef.current;
        if (cancelled || !host) return;
        // The sharp detail over the last drawing belonged to its scale, and
        // goes with it.
        host.replaceChildren(drawing);
        releaseCanvas(paintedRef.current?.canvas);
        releaseCanvas(detailRef.current?.canvas);
        detailRef.current = null;
        delete holderRef.current.dataset.detail;
        paintedRef.current = { canvas: drawing, doc, scale: renderScale };
        staleRef.current = false;
        failuresRef.current = 0;
        drawing = null;
        holderRef.current.dataset.painted = String(renderScale);
        setDrawn({ doc, scale: renderScale });
        // Whichever near page wins the queue is what the user sees first.
        // This is deliberately not restricted to numbered page 1: restored
        // reading positions can open elsewhere in the document.
        markViewerPerformance('first-page-painted', { page: pageNumber, scale: renderScale });
        measureViewerPerformance('bootstrap-to-first-page-painted', 'bootstrap', 'first-page-painted');
      },
    });

    return () => {
      cancelled = true;
      clearTimeout(retry);
      withdraw();
      task?.cancel();
      releaseCanvas(drawing);
    };
  }, [doc, pageNumber, renderScale, near, size.width, redraw]);

  // What makes a drawing on show untrustworthy, and asks for it again. The
  // drawing stays up until the new one replaces it, so a canvas the browser
  // did keep never flickers. A page with nothing drawn has nothing to fix.
  const drawingLostRef = useRef(null);
  drawingLostRef.current = () => {
    if (!paintedRef.current && !staleRef.current) return;
    staleRef.current = true;
    failuresRef.current = 0;
    setRedraw((n) => n + 1);
  };
  useEffect(() => pageWake().subscribe((reason) => {
    // Back online, only a drawing that failed is worth another try.
    if (reason === 'online' && !(staleRef.current && failuresRef.current)) return;
    drawingLostRef.current?.();
  }), []);

  // Well away from the view, a page gives back its bitmap straight away.
  useEffect(() => {
    if (kept) return;
    canvasHostRef.current?.replaceChildren();
    releaseCanvas(paintedRef.current?.canvas);
    paintedRef.current = null;
    releaseCanvas(detailRef.current?.canvas);
    detailRef.current = null;
    if (holderRef.current) {
      delete holderRef.current.dataset.painted;
      delete holderRef.current.dataset.detail;
    }
    setDrawn(null);
    textTaskRef.current?.cancel();
  }, [kept]);

  useEffect(() => {
    const check = () => {
      const host = textHostRef.current;
      const selection = window.getSelection();
      let holds = false;
      if (host && textLayerRef.current && selection && !selection.isCollapsed) {
        for (let i = 0; i < selection.rangeCount && !holds; i += 1) {
          holds = selection.getRangeAt(i).intersectsNode(host);
        }
      }
      setHoldsSelection(holds);
    };
    document.addEventListener('selectionchange', check);
    return () => document.removeEventListener('selectionchange', check);
  }, []);

  // Its text layer goes once the user pauses: taking a dense page's
  // thousand spans out of the document held a frame for 37ms, and nothing
  // needs that memory back this instant. Coming near again first, it keeps
  // the text — and it keeps it while the selection, or the selected paint
  // annotation, is on it.
  useEffect(() => {
    if (kept || holdsSelection || selectedInk || !textLayerRef.current) return undefined;
    let cancelled = false;
    const withdraw = pageRenderQueue().request({
      idle: true,
      priority: () => (cancelled ? null : distanceFromView(holderRef.current)),
      run: () => {
        if (cancelled) return;
        textHostRef.current?.replaceChildren();
        textLayerRef.current = null;
        if (holderRef.current) delete holderRef.current.dataset.text;
      },
    });
    return () => {
      cancelled = true;
      withdraw();
    };
  }, [kept, holdsSelection, selectedInk]);

  useEffect(() => () => {
    releaseCanvas(paintedRef.current?.canvas);
    releaseCanvas(detailRef.current?.canvas);
  }, []);

  // A page whose bitmap was limited (MAX_CANVAS_PIXELS) goes soft past a
  // certain zoom. Once the user pauses, the part of it on screen is drawn
  // again at full resolution and laid over the whole — placed in fractions
  // of the page, so while a later zoom stretches the page it stays in place
  // until the next one replaces it.
  useEffect(() => {
    const releaseDetail = () => {
      const detail = detailRef.current;
      if (!detail) return;
      detail.canvas.remove();
      releaseCanvas(detail.canvas);
      detailRef.current = null;
      if (holderRef.current) delete holderRef.current.dataset.detail;
    };
    const root = holderRef.current?.closest('.pages');
    if (!near) releaseDetail();
    if (!near || drawn?.doc !== doc || !renderScale || !size.width || !root) return undefined;
    const dpr = window.devicePixelRatio || 1;
    if (outputRatio(size.width * renderScale, size.height * renderScale) >= dpr) {
      releaseDetail();
      return undefined;
    }
    let cancelled = false;
    let withdraw = null;
    let task = null;
    let drawing = null;
    let timer = null;

    // The part of the page on screen, and the part to draw: that, with a
    // margin, in fractions of the page.
    const onScreen = () => {
      const view = root.getBoundingClientRect();
      const box = holderRef.current.getBoundingClientRect();
      const left = Math.max(view.left, box.left);
      const right = Math.min(view.right, box.right);
      const top = Math.max(view.top, box.top);
      const bottom = Math.min(view.bottom, box.bottom);
      if (right <= left || bottom <= top) return null;
      const fraction = (x0, y0, x1, y1) => {
        const x = Math.max(0, (x0 - box.left) / box.width);
        const y = Math.max(0, (y0 - box.top) / box.height);
        return {
          x,
          y,
          w: Math.min(1, (x1 - box.left) / box.width) - x,
          h: Math.min(1, (y1 - box.top) / box.height) - y,
        };
      };
      const padX = (right - left) * DETAIL_MARGIN;
      const padY = (bottom - top) * DETAIL_MARGIN;
      return {
        visible: fraction(left, top, right, bottom),
        region: fraction(left - padX, top - padY, right + padX, bottom + padY),
      };
    };
    const covers = (outer, inner) => inner.x >= outer.x - 1e-6 && inner.y >= outer.y - 1e-6
      && inner.x + inner.w <= outer.x + outer.w + 1e-6 && inner.y + inner.h <= outer.y + outer.h + 1e-6;

    const refresh = () => {
      // Only over this scale's drawing, and not while a zoom stretches it.
      const shown = String(renderScale);
      if (cancelled || holderRef.current?.dataset.painted !== shown || root.dataset.scale !== shown) return;
      const wanted = onScreen();
      if (!wanted) return;
      const current = detailRef.current;
      if (current?.doc === doc && current.scale === renderScale && covers(current.region, wanted.visible)) return;
      withdraw?.();
      const { region } = wanted;
      withdraw = pageRenderQueue().request({
        idle: true,
        priority: () => (cancelled ? null : distanceFromView(holderRef.current)),
        // Stopped by a zoom, as the page's own drawing is.
        interrupt: () => {
          if (!task) return false;
          task.cancel();
          return true;
        },
        run: async () => {
          const page = await doc.getPage(pageNumber);
          if (cancelled) return;
          const viewport = page.getViewport({ scale: renderScale });
          const x = region.x * viewport.width;
          const y = region.y * viewport.height;
          const width = region.w * viewport.width;
          const height = region.h * viewport.height;
          const ratio = Math.min(dpr, Math.sqrt(MAX_CANVAS_PIXELS / (width * height)));
          drawing = document.createElement('canvas');
          drawing.className = 'page-detail';
          drawing.addEventListener('contextlost', () => drawingLostRef.current?.());
          drawing.width = Math.max(1, Math.floor(width * ratio));
          drawing.height = Math.max(1, Math.floor(height * ratio));
          task = page.render({
            canvasContext: drawing.getContext('2d', { alpha: false }),
            viewport,
            transform: [ratio, 0, 0, ratio, -x * ratio, -y * ratio],
          });
          try {
            await task.promise;
          } catch (err) {
            if (err?.name === 'RenderingCancelledException') {
              releaseCanvas(drawing);
              drawing = null;
              return;
            }
            throw err;
          } finally {
            task = null;
          }
          const host = canvasHostRef.current;
          if (cancelled || !host) return;
          Object.assign(drawing.style, {
            left: `${region.x * 100}%`,
            top: `${region.y * 100}%`,
            width: `${region.w * 100}%`,
            height: `${region.h * 100}%`,
          });
          host.append(drawing);
          const old = detailRef.current?.canvas;
          old?.remove();
          releaseCanvas(old);
          detailRef.current = { canvas: drawing, doc, scale: renderScale, region };
          drawing = null;
          holderRef.current.dataset.detail = String(renderScale);
        },
      });
    };

    const onScroll = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(refresh, SCROLL_QUIET_MS);
    };
    root.addEventListener('scroll', onScroll, { passive: true });
    refresh();
    return () => {
      cancelled = true;
      root.removeEventListener('scroll', onScroll);
      window.clearTimeout(timer);
      withdraw?.();
      task?.cancel();
      releaseCanvas(drawing);
    };
  }, [doc, pageNumber, near, drawn, renderScale, size.width, size.height]);

  // The text layer: invisible spans positioned over the drawing, which is
  // what makes the page's text selectable and searchable by the browser.
  // Nobody selects words mid-scroll or mid-zoom, so all of it waits: it
  // starts once the page is drawn — drawing registers the PDF's embedded
  // fonts the spans are measured in — and the user has stopped, and pdf.js
  // is handed the text a slice at a time, stepping aside again whenever
  // scrolling resumes. Built in one go, a text-dense page held the main
  // thread for 50ms. The layer is built out of sight and swapped in whole,
  // then kept through zooms (scaled, below) until the page is let go or the
  // zoom has moved too far from the one it was laid out at.
  useEffect(() => {
    const host = textHostRef.current;
    // A page holding the selected ink stroke builds its text whether or not
    // it is near: the annotation's text is read from it (paintText.js).
    if (!near && !selectedInk) return undefined;
    if ((drawn?.doc !== doc && !selectedInk) || !host || !renderScale || !size.width) return undefined;
    const built = textLayerRef.current;
    // A layer holding the selection is kept as it is, however far the zoom
    // has moved: a rebuild would drop the selection. One laid from the PDF's
    // own text is laid again when a scan's better words come in.
    if (built?.doc === doc && (holdsSelection || (
      built.words === words
      && renderScale / built.scale <= TEXT_RESCALE_LIMIT
      && built.scale / renderScale <= TEXT_RESCALE_LIMIT))) return undefined;
    let cancelled = false;
    const queue = pageRenderQueue();
    const withdraw = queue.request({
      idle: true,
      priority: () => (cancelled ? null : distanceFromView(holderRef.current)),
      run: async () => {
        const pdfjs = await pdfjsReady;
        if (cancelled) return;
        const page = await doc.getPage(pageNumber);
        if (cancelled) return;
        // Use the same text-content shape as the document-wide search index.
        // In particular, do not introduce marked-content wrapper items here:
        // they change rendered span indexes and make a correct match point at
        // an unrelated line.
        // A scanned page read by a better eye is given those words, each
        // in its own box, in place of the text the scanner left (ocrText.js).
        // A paper set in TeX's own fonts has its symbols spelled as they are
        // printed, where pdf.js reads a square cup as "t" (texText.js). The
        // page is drawn by now, which is what makes its fonts known.
        const textContent = words
          ? ocrTextContent(words, page.getViewport({ scale: 1 }), ocrText.helpers)
          : texTextContent(await page.getTextContent(), page);
        if (cancelled) return;
        // Canvas rendering has already registered pdf.js's converted embedded
        // fonts under these internal names. Measure and lay out selectable text
        // with those same faces instead of generic serif/sans-serif fallbacks.
        // That keeps browser Range boxes on the glyph advances in the PDF.
        if (!words) for (const [fontName, style] of Object.entries(textContent.styles)) {
          style.fontFamily = `"${fontName}", ${style.fontFamily}`;
        }
        const layoutScale = renderScaleRef.current;
        const wrapper = document.createElement('div');
        wrapper.className = 'text-scale';
        wrapper.style.width = `${size.width * layoutScale}px`;
        wrapper.style.height = `${size.height * layoutScale}px`;
        wrapper.style.visibility = 'hidden';
        const container = document.createElement('div');
        container.className = 'textLayer';
        // pdf.js sizes and positions its spans through this variable; without
        // it every span collapses and selection lands on the wrong words.
        container.style.setProperty('--total-scale-factor', String(layoutScale));
        wrapper.append(container);
        host.append(wrapper);
        const layer = new pdfjs.TextLayer({
          textContentSource: textInSlices(textContent, queue, () => cancelled),
          container,
          viewport: page.getViewport({ scale: layoutScale }),
        });
        textTaskRef.current = layer;
        try {
          await layer.render();
        } catch (err) {
          wrapper.remove();
          if (err?.name === 'AbortException') return;
          throw err;
        } finally {
          if (textTaskRef.current === layer) textTaskRef.current = null;
        }
        if (cancelled) {
          wrapper.remove();
          return;
        }
        // Which spans hold text from a TeX font, and which of those its
        // mathematics: copying joins an accent to its letter, writes a
        // subscript as one and a blackboard letter as that letter in those
        // alone (selectedTextWithoutPdfCitations).
        let spanAt = 0;
        // A font of drawings (Type 3) has its own units: the size its text
        // is set at says nothing next to another font's.
        const drawn = new Map();
        const drawnFont = (id) => {
          if (!drawn.has(id)) {
            let type = null;
            try {
              if (page.commonObjs.has(id)) type = page.commonObjs.get(id)?.type;
            } catch { type = null; }
            drawn.set(id, type === 'Type3');
          }
          return drawn.get(id);
        };
        for (const item of textContent.items) {
          if (item.str === undefined) continue;
          const span = layer.textDivs[spanAt];
          spanAt += 1;
          if (!span) continue;
          // Each span's size and baseline as the PDF sets them, for telling
          // a subscript from the letter it hangs on (scriptText.js). Text
          // set at an angle is left out.
          const [, slant, across, up, , height] = item.transform;
          if (Math.abs(slant) < 1e-3 && !drawnFont(item.fontName)) {
            spanType.set(span, { baseline: -height * layoutScale, size: Math.hypot(across, up) * layoutScale, font: item.fontName });
          }
          if (!item.tex) continue;
          span.setAttribute('data-tex', item.tex);
          if (item.face) span.setAttribute('data-tex-face', item.face);
          // pdf.js leaves a lone character at its own width, which was the
          // printed one while the span spelled the glyph's code in the
          // PDF's font. Respelled, it is set in whatever font has the
          // symbol: fitted to the printed width as longer runs are, so its
          // box is still the glyph's and no gap opens beside it.
          if (item.respelled && item.str.length === 1 && item.width > 0 && Math.abs(item.transform[1]) < 1e-3) {
            const set = span.offsetWidth;
            if (set > 0) span.style.setProperty('--scale-x', String((item.width * layoutScale) / set));
          }
        }
        keepSelectionSteady(container);
        // One span a word: a triple click would take the one word.
        if (words) selectLineOnTripleClick(container);
        textLayerRef.current?.wrapper.remove();
        const ratio = renderScaleRef.current / layoutScale;
        wrapper.style.transform = ratio === 1 ? '' : `scale(${ratio})`;
        wrapper.style.visibility = '';
        textLayerRef.current = { layer, doc, scale: layoutScale, wrapper, container, words };
        if (holderRef.current) holderRef.current.dataset.textFrom = words ? 'ocr' : 'pdf';
        if (holderRef.current) holderRef.current.dataset.text = String(layoutScale);
        setTextReady((count) => count + 1);
        if (pageNumber === 1) {
          markViewerPerformance('first-page-text-ready', { scale: layoutScale });
          measureViewerPerformance('bootstrap-to-first-page-text-ready', 'bootstrap', 'first-page-text-ready');
        }
      },
    });

    return () => {
      cancelled = true;
      withdraw();
      textTaskRef.current?.cancel();
    };
  }, [doc, pageNumber, near, drawn?.doc, renderScale, size.width, size.height, holdsSelection, selectedInk, words]);

  // A zoom scales the built layer with a transform, applied with the page's
  // new size: no layout at all, where changing pdf.js's scale variable
  // relaid every span (19ms on a dense page). Within TEXT_RESCALE_LIMIT of
  // the zoom it was laid out at that is precise; past it the layer is
  // rebuilt in the background, above, and this one serves until then.
  useLayoutEffect(() => {
    const built = textLayerRef.current;
    if (!built || !renderScale) return;
    const ratio = renderScale / built.scale;
    built.wrapper.style.transform = ratio === 1 ? '' : `scale(${ratio})`;
  }, [renderScale, textReady]);

  // Search matches, painted over the text layer's spans. Kept apart from
  // building the layer, so the next match, a new query or a zoom repaints a
  // few boxes rather than rebuilding the page's text.
  const followedSearchRef = useRef(null);
  useEffect(() => {
    const container = textLayerRef.current?.container;
    if (!container) return;
    for (const old of container.querySelectorAll(':scope > .search-highlight')) old.remove();
    if (!textLayerRef.current || !searchMatches.length) {
      if (!activeSearchId) followedSearchRef.current = null;
      return;
    }
    const spans = [...container.querySelectorAll(':scope > span:not(.search-highlight)')];
    const containerBox = container.getBoundingClientRect();
    // Between a zoom and its redraw the page is stretched on screen, and the
    // highlights are placed in the layer's own unstretched pixels.
    const visualScale = containerBox.width / container.offsetWidth || 1;
    let activeHighlight = null;
    for (const match of searchMatches) {
      for (const part of match.parts) {
        const span = spans[part.spanIndex];
        const textNode = span?.firstChild;
        if (!textNode || textNode.nodeType !== Node.TEXT_NODE) continue;
        const spanBox = span.getBoundingClientRect();
        const range = document.createRange();
        range.setStart(textNode, Math.min(part.start, textNode.length));
        range.setEnd(textNode, Math.min(part.end, textNode.length));
        for (const glyphs of range.getClientRects()) {
          const box = withinSpan(glyphs, spanBox);
          const highlight = document.createElement('span');
          const active = match.id === activeSearchId;
          highlight.className = `search-highlight${active ? ' search-highlight-active' : ''}`;
          highlight.style.left = `${(box.left - containerBox.left) / visualScale}px`;
          highlight.style.top = `${(box.top - containerBox.top) / visualScale}px`;
          highlight.style.width = `${box.width / visualScale}px`;
          highlight.style.height = `${box.height / visualScale}px`;
          container.appendChild(highlight);
          if (active && !activeHighlight) activeHighlight = highlight;
        }
        range.detach();
      }
    }
    // Follow a result when it becomes the current one, and only when it has
    // left the viewport. `nearest` asks the scroller for the shortest
    // possible movement instead of pulling every result to the middle of
    // the screen.
    if (activeHighlight && followedSearchRef.current !== activeSearchId) {
      activeHighlight.scrollIntoView({
        block: 'nearest',
        inline: 'nearest',
      });
    }
    followedSearchRef.current = activeSearchId;
  }, [textReady, renderScale, searchMatches, activeSearchId]);

  // Only that the page is on screen — not that the references are ready.
  // The PDF's own links are in the file itself: they need no analyzer.
  // Worked out once for a document and its analysis, not again every time
  // the page comes back near the view.
  useEffect(() => {
    if (!near) return undefined;
    const done = overlaysForRef.current;
    if (done?.doc === doc && done.pageNumber === pageNumber && done.analysis === analysis && done.terms === terms) return undefined;
    let cancelled = false;
    pageOverlays(doc, pageNumber, analysis, terms).then((found) => {
      if (cancelled) return;
      overlaysForRef.current = { doc, pageNumber, analysis, terms };
      setCitations(found.citations);
      setLinks(found.links);
    });
    return () => {
      cancelled = true;
    };
  }, [doc, pageNumber, near, analysis, terms]);

  // Anchors are placed with the explicit tool, at a spot the user can see
  // before committing to it. A double-click on bare paper with the arrow
  // marks the place to come back to with [ and drops nothing
  // (blankDoubleClick.js). A double-click on words still selects them.
  // What pressed last, since a double-click does not say whether it was a
  // mouse or a finger.
  const pressedWithRef = useRef(null);

  // A pin is dragged with the pointer captured, so the gesture survives
  // leaving the pin. A small movement is a click, not a drag — otherwise
  // opening the menu would nudge the anchor.
  const DRAG_SLOP = 6;

  const anchorAt = (clientX, clientY) => {
    const rect = holderRef.current.getBoundingClientRect();
    const clamp = (v) => Math.min(1, Math.max(0, v));
    return {
      type: 'point',
      x: clamp((clientX - rect.left) / rect.width),
      // Stored from the bottom of the page, drawn from the top.
      y: 1 - clamp((clientY - rect.top) / rect.height),
    };
  };

  const startDrag = (e, pin) => {
    // An anchor in a shared reading was placed by the user who shared it.
    // It can be pressed to go there, and not picked up.
    if (readOnly || pin.theirs || e.button !== 0) return;
    // A finger does not pick an anchor up: one that lands on it is as
    // likely scrolling, and its tap opens the anchor's dig over it. A
    // mouse moves it.
    if (e.pointerType === 'touch') return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    // Where the pointer sits relative to the anchor's own point, so the
    // shape keeps that offset instead of snapping its point to the cursor.
    const page = holderRef.current.getBoundingClientRect();
    const anchorScreen = {
      x: page.left + pin.anchor.x * page.width,
      y: page.top + (1 - pin.anchor.y) * page.height,
    };
    dragRef.current = {
      uuid: pin.uuid,
      from: { x: e.clientX, y: e.clientY },
      anchor: pin.anchor,
      page: pageNumber,
      spot: { page: pageNumber, anchor: pin.anchor },
      grab: { x: e.clientX - anchorScreen.x, y: e.clientY - anchorScreen.y },
      screen: anchorScreen,
      pointer: { x: e.clientX, y: e.clientY },
      moved: false,
    };
    setDrag({ uuid: pin.uuid, anchor: pin.anchor, moved: false });
  };

  const updateDraggedAnchor = (d) => {
    const pages = [...document.querySelectorAll('.pdf-page')].map((element) => ({
      page: Number(element.dataset.page),
      rect: element.getBoundingClientRect(),
    }));
    const spot = anchorSpotAtPage(pages, d.pointer.x, d.pointer.y, d.grab);
    if (spot) {
      d.spot = spot;
      d.page = spot.page;
      d.anchor = spot.anchor;
    }
    d.screen = { x: d.pointer.x - d.grab.x, y: d.pointer.y - d.grab.y };
    setDrag({ uuid: d.uuid, page: d.page, anchor: d.anchor, screen: d.screen, moved: d.moved });
  };

  const scrollWhileDragging = () => {
    const d = dragRef.current;
    if (!d?.moved) {
      dragScrollRef.current = null;
      return;
    }
    const scroller = holderRef.current?.closest('.pages');
    const box = scroller?.getBoundingClientRect();
    const edge = 72;
    let amount = 0;
    if (box && d.pointer.y < box.top + edge) {
      amount = -18 * (1 - Math.max(0, d.pointer.y - box.top) / edge);
    } else if (box && d.pointer.y > box.bottom - edge) {
      amount = 18 * (1 - Math.max(0, box.bottom - d.pointer.y) / edge);
    }
    if (amount) {
      scroller.scrollTop += amount;
      updateDraggedAnchor(d);
    }
    dragScrollRef.current = requestAnimationFrame(scrollWhileDragging);
  };

  // The pin follows from the first pixel, and the slop decides only what
  // the gesture turns out to have been. Holding the pin still until six
  // pixels had gone by and then catching up in one step is what made the
  // start of a drag feel like it was lagging behind the hand — the pin was
  // not moving yet, and then it was six pixels away.
  const onDragMove = (e) => {
    const d = dragRef.current;
    if (!d) return;
    d.moved =
      d.moved ||
      Math.abs(e.clientX - d.from.x) + Math.abs(e.clientY - d.from.y) > DRAG_SLOP;
    d.pointer = { x: e.clientX, y: e.clientY };
    updateDraggedAnchor(d);
    if (d.moved && dragScrollRef.current == null) {
      dragScrollRef.current = requestAnimationFrame(scrollWhileDragging);
    }
  };

  const endDrag = (e, pin) => {
    e.stopPropagation();
    const d = dragRef.current;
    dragRef.current = null;
    if (dragScrollRef.current != null) cancelAnimationFrame(dragScrollRef.current);
    dragScrollRef.current = null;
    // Dropping the drag state is also what puts a pin back that moved a
    // pixel or two and turned out to be a click: it is drawn from the
    // anchor's own point again.
    setDrag(null);
    if (!d) return;
    draggedRef.current = d.moved;
    if (d.moved) {
      onMoveAnchor(pin.uuid, d.spot);
      onSelectAnchor(null);
    }
    // A click that did not drag opens the menu — and it is left to the
    // click event, so pressing Enter on a focused pin works too.
  };

  // --- Ink ---------------------------------------------------------------
  //
  // Strokes are stored as fractions of the page, like every other annotation in
  // this file, so they sit where they were drawn at any zoom. The work
  // here is all in page units: x and y are fractions of different lengths,
  // and treating them as the same one makes a circle into an ellipse.

  const inPageUnits = (a, b) => Math.hypot(
    (a.x - b.x) * size.width,
    (a.y - b.y) * size.height
  );

  useEffect(() => () => {
    if (holdRef.current != null) clearTimeout(holdRef.current);
  }, []);

  // Putting the eraser down puts out what it was lighting. Otherwise the
  // highlight is left behind on whatever happened to be under it, and
  // stays there — nothing else lights it, so nothing else turns it off.
  useEffect(() => {
    if (tool !== 'eraser') {
      setDoomed(EMPTY_DOOMED);
      onHoverInkObjects(pageNumber, []);
    }
    // Reaching for the brush while the pointer is already over the page put
    // it in your hand and showed you nothing, because nothing had moved
    // since — so the annotation you were about to make only appeared once you
    // jogged the mouse. It is drawn where the pointer already is.
    if (tool !== 'brush') setBrushAt(null);
    else if (overRef.current) setBrushAt(lastAtRef.current);
    if (tool !== 'clipper') {
      clipRef.current = null;
    }
  }, [tool]);

  const paintClipper = (at, draft = clipRef.current) => {
    const vertical = clipVerticalRef.current;
    const horizontal = clipHorizontalRef.current;
    if (vertical && horizontal) {
      vertical.style.display = at ? 'block' : 'none';
      horizontal.style.display = at ? 'block' : 'none';
      if (at) {
        vertical.style.left = `${at.x * 100}%`;
        horizontal.style.top = `${(1 - at.y) * 100}%`;
      }
    }
    const overlay = clipOverlayRef.current;
    const windowEl = clipWindowRef.current;
    if (!overlay || !windowEl) return;
    if (!draft) {
      overlay.classList.remove('selecting');
      windowEl.style.display = 'none';
      return;
    }
    const x = Math.min(draft.from.x, draft.to.x);
    const y = Math.min(1 - draft.from.y, 1 - draft.to.y);
    overlay.classList.add('selecting');
    windowEl.style.display = 'block';
    windowEl.style.left = `${x * 100}%`;
    windowEl.style.top = `${y * 100}%`;
    windowEl.style.width = `${Math.abs(draft.to.x - draft.from.x) * 100}%`;
    windowEl.style.height = `${Math.abs(draft.to.y - draft.from.y) * 100}%`;
  };

  // Square to the page, along whichever axis the stroke went furthest —
  // recomputed as the pointer moves, so a line that snapped level can be
  // swung upright without lifting the hand.
  const axisSnap = (from, to) => {
    const across = Math.abs(to.x - from.x) * size.width;
    const down = Math.abs(to.y - from.y) * size.height;
    return across >= down ? { x: to.x, y: from.y } : { x: from.x, y: to.y };
  };

  // Restarted by every movement, so it only ever fires on a hand that has
  // come to rest with the button still down.
  const armStraighten = () => {
    if (holdRef.current != null) clearTimeout(holdRef.current);
    holdRef.current = setTimeout(() => {
      const points = wetRef.current;
      if (!points || points.length < 2) return;
      straightRef.current = true;
      wetRef.current = [points[0], axisSnap(points[0], points[points.length - 1])];
      setWet(wetRef.current);
    }, STRAIGHTEN_HOLD);
  };

  const stopStraighten = () => {
    if (holdRef.current != null) clearTimeout(holdRef.current);
    holdRef.current = null;
    straightRef.current = false;
  };

  // The eraser works by the stroke, not by the pixel: what the user drew
  // is what they undraw. A stroke counts as touched if the pointer passes
  // near any of its points, which for hand-drawn ink is every part of it.
  // How near the pointer came to the stroke — to the line, not to the
  // points it is described by. Measuring to the points alone was enough for
  // freehand ink, where they are a pixel or two apart, and wrong for
  // everything else: a line straightened by draw-and-hold is stored as its
  // two ends, so the whole length between them could not be rubbed out at
  // all, while the pointer could still take hold of it with the arrow.
  const nearStroke = (points, at, reach) => {
    const ax = at.x * size.width;
    const ay = at.y * size.height;
    for (let i = 0; i < points.length; i += 1) {
      const px = points[i].x * size.width;
      const py = points[i].y * size.height;
      if (i === points.length - 1) return Math.hypot(px - ax, py - ay) < reach;
      const qx = points[i + 1].x * size.width;
      const qy = points[i + 1].y * size.height;
      const dx = qx - px;
      const dy = qy - py;
      const len2 = dx * dx + dy * dy;
      // How far along this span the nearest point lies, kept on the span.
      const t = len2 ? Math.min(1, Math.max(0, ((ax - px) * dx + (ay - py) * dy) / len2)) : 0;
      if (Math.hypot(px + t * dx - ax, py + t * dy - ay) < reach) return true;
    }
    return false;
  };

  // The ink a reading opened by link holds a dig on (`project.given`):
  // each dug stroke, and the group painted with it.
  const readingDug = useMemo(() => {
    const dug = new Set();
    if (!project?.given) return dug;
    for (const stroke of ink) {
      if (!project.given[stroke.uuid]) continue;
      dug.add(stroke.uuid);
      if (stroke.group_uuid) dug.add(stroke.group_uuid);
    }
    return dug;
  }, [ink, project?.given]);

  // An anchor the eraser may take: the reader's own, with no dig on it.
  // Whose colour a pin wears: with a project on, its member's, the
  // reader's own included.
  const wearer = (pin) => (project?.uuid ? (pin.theirs ? pin.user : project.me) ?? null : null);
  const erasable = (pin) => pin.anchor && !pin.theirs && !project?.digs?.[pin.uuid];

  // The same reckoning the eraser itself uses, so what lights up is exactly
  // what would go.
  const under = (at) => {
    const found = { ink: [], anchors: [], animals: [] };
    const inkObjects = new Set();
    for (const stroke of ink) {
      if (stroke.theirs) continue;
      if (nearStroke(stroke.points, at, ERASE_REACH)) {
        inkObjects.add(stroke.group_uuid ? `group:${stroke.group_uuid}` : `stroke:${stroke.uuid}`);
      }
    }
    for (const stroke of ink) {
      const object = stroke.group_uuid ? `group:${stroke.group_uuid}` : `stroke:${stroke.uuid}`;
      if (inkObjects.has(object)) found.ink.push(stroke.uuid);
    }
    for (const pin of anchors) {
      if (!erasable(pin)) continue;
      if (inPageUnits(pin.anchor, at) < ANCHOR_REACH) found.anchors.push(pin.uuid);
    }
    for (const animalRecord of animals) {
      if (inPageUnits(animalRecord, at) < (animalFor(animalRecord.kind).size * size.width) / 2) found.animals.push(animalRecord.id);
    }
    return { ...found, inkObjects: [...inkObjects] };
  };

  // Another member's ink and anchors are not the reader's to rub out, so
  // the eraser passes over them.
  const eraseUnder = (at) => {
    for (const stroke of ink) {
      if (stroke.theirs) continue;
      if (nearStroke(stroke.points, at, ERASE_REACH)) onEraseStroke(stroke.uuid);
    }
    // An anchor is an annotation on the page, so the eraser takes it. What it does
    // not take is an anchor with a dig on it: that is writing, there is no
    // undo here, and a swipe of the hand is no way to lose it.
    for (const pin of anchors) {
      if (!erasable(pin)) continue;
      if (inPageUnits(pin.anchor, at) < ANCHOR_REACH) onEraseAnchor(pin.uuid);
    }
    for (const animalRecord of animals) {
      if (inPageUnits(animalRecord, at) < (animalFor(animalRecord.kind).size * size.width) / 2) onEraseAnimal(animalRecord.id);
    }
  };

  // Under fingers (fingers.js). A second finger means the two are moving
  // the paper: what the first began is given up, and nothing is laid until
  // a new press. A pencil that has drawn is what draws from then on, and a
  // finger on the surface scrolls the pages as it does everywhere else.
  // What a mouse or a pencil drops as it presses (an anchor, an animal) a
  // finger drops as it lifts, when it is known to have been a tap.
  const handsOffRef = useRef(false);
  const tapRef = useRef(null);
  // The pointer the surface is drawing with, if any.
  const drawingRef = useRef(null);
  const fingerScrollRef = useRef(null);
  if (!fingerScrollRef.current) fingerScrollRef.current = createFingerScroll(() => holderRef.current?.closest('.pages'));
  const giveUpInk = () => {
    handsOffRef.current = true;
    tapRef.current = null;
    fingerScrollRef.current.up(null, { glide: false });
    stopStraighten();
    wetRef.current = null;
    setWet(null);
    if (clipRef.current) {
      clipRef.current = null;
      paintClipper(null, null);
    }
    setBrushAt(null);
    setDoomed(EMPTY_DOOMED);
  };
  const giveUpInkRef = useRef(giveUpInk);
  giveUpInkRef.current = giveUpInk;
  useEffect(() => {
    if (tool === 'arrow') return undefined;
    const twoFingers = () => giveUpInkRef.current();
    window.addEventListener(TWO_FINGERS, twoFingers);
    return () => window.removeEventListener(TWO_FINGERS, twoFingers);
  }, [tool]);
  useEffect(() => () => fingerScrollRef.current?.still(), []);

  const dropAt = (at) => {
    if (tool === 'cow') {
      // Under its feet, not under its middle. The cursor is a cow standing
      // on the pointer, so that is where the cow has to end up standing —
      // and a cow is kept by its middle, which is this much above them.
      const held = animalFor(animal);
      const feet = ((held.ground - held.box.h / 2) * held.size * size.width)
        / (held.box.w * size.height);
      onDropAnimal(pageNumber, {
        x: Math.max(-0.08, Math.min(1.08, at.x)),
        y: Math.max(-0.10, Math.min(1.10, at.y + feet)),
      });
      return;
    }
    onDropAnchor({ page: pageNumber, anchor: { type: 'point', ...at } });
  };

  const inkDown = (e) => {
    if (e.button !== 0) return;
    sawPointer(e.pointerType);
    const finger = e.pointerType === 'touch';
    // A second finger on the surface begins nothing, and a finger put
    // down beside a pencil scrolls (below) without ending its stroke.
    if (finger && drawingRef.current != null && drawingRef.current !== e.pointerId) {
      if (!pencilInHand()) return;
    } else {
      drawingRef.current = e.pointerId;
      handsOffRef.current = false;
    }
    tapRef.current = null;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (finger && pencilInHand()) {
      if (drawingRef.current === e.pointerId) drawingRef.current = null;
      fingerScrollRef.current.down(e);
      return;
    }
    fingerScrollRef.current.still();
    const at = anchorAt(e.clientX, e.clientY);
    if (finger && (tool === 'cow' || tool === 'anchor')) {
      tapRef.current = { at, x: e.clientX, y: e.clientY };
      return;
    }
    if (tool === 'clipper') {
      clipRef.current = { from: at, to: at };
      paintClipper(at);
      return;
    }
    if (tool === 'cow' || tool === 'anchor') {
      dropAt(at);
      return;
    }
    if (tool === 'brush') {
      setBrushAt(at);
      stopStraighten();
      wetRef.current = [at];
      setWet(wetRef.current);
    } else if (tool === 'eraser') {
      eraseUnder(at);
    }
  };

  const inkMove = (e) => {
    if (fingerScrollRef.current.following(e.pointerId)) {
      fingerScrollRef.current.move(e);
      return;
    }
    if (handsOffRef.current) return;
    // A pointer that is not the one drawing only hovers.
    const drawing = drawingRef.current === e.pointerId;
    const tap = drawing ? tapRef.current : null;
    if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > TAP_SLOP) tapRef.current = null;
    const at = anchorAt(e.clientX, e.clientY);
    if (tool === 'clipper') {
      if (clipRef.current && e.currentTarget.hasPointerCapture?.(e.pointerId)) {
        clipRef.current = { ...clipRef.current, to: at };
      }
      paintClipper(at);
      return;
    }
    if (tool === 'brush') setBrushAt(at);
    // The eraser lights up what it is over whether or not it is pressed:
    // knowing what would go is most useful before deciding to press.
    if (tool === 'eraser') {
      const found = under(at);
      onHoverInkObjects(pageNumber, found.inkObjects);
      setDoomed((was) =>
        was.ink.join() === found.ink.join() &&
        was.anchors.join() === found.anchors.join() &&
        was.animals.join() === found.animals.join()
          ? was
          : found
      );
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) eraseUnder(at);
      return;
    }
    if (!e.currentTarget.hasPointerCapture?.(e.pointerId)) return;
    if (tool === 'brush') {
      const points = wetRef.current;
      if (!points) return;
      // Snapped already: the line keeps its start and follows the pointer
      // with its far end, so it can still be aimed after it has gone
      // straight.
      if (points.length >= MAX_POINTS) return;
      if (inPageUnits(points[points.length - 1], at) < MIN_STEP) return;
      wetRef.current = [...points, at];
      shiftRef.current = e.shiftKey;
      setWet(wetRef.current);
      // Holding shift is a decision, not a pause: it needs no waiting for.
      if (e.shiftKey) stopStraighten();
      else armStraighten();
    }
  };

  // Kept when the pointer lifts, not as it moves: a stroke is one annotation,
  // and half of one is not worth storing.
  const inkUp = (e) => {
    if (fingerScrollRef.current.following(e.pointerId)) {
      fingerScrollRef.current.up(e, { glide: e.type !== 'pointercancel' });
      return;
    }
    if (drawingRef.current !== e.pointerId) return;
    drawingRef.current = null;
    if (handsOffRef.current) return;
    const tap = tapRef.current;
    tapRef.current = null;
    if (tap && e.type !== 'pointercancel') dropAt(tap.at);
    if (tool === 'cow' || tool === 'anchor') return;
    if (tool === 'clipper') {
      const draft = clipRef.current;
      clipRef.current = null;
      paintClipper(null, null);
      if (!draft) return;
      const x = Math.min(draft.from.x, draft.to.x);
      const y = Math.min(1 - draft.from.y, 1 - draft.to.y);
      const w = Math.abs(draft.to.x - draft.from.x);
      const h = Math.abs(draft.to.y - draft.from.y);
      if (w < 0.01 || h < 0.01) return;
      let frameW = Math.min(0.7, Math.max(w, 0.18));
      let frameH = frameW * (h / w);
      if (frameH > 0.7) {
        frameH = 0.7;
        frameW = frameH * (w / h);
      }
      onCreateClip({
        page: pageNumber,
        source: { x, y, w, h },
        frame: {
          x: Math.min(0.98 - frameW, Math.max(0.02, x + w + 0.025)),
          y: Math.min(0.98 - frameH, Math.max(0.02, y)),
          w: frameW,
          h: frameH,
        },
      });
      return;
    }
    stopStraighten();
    const points = wetRef.current;
    wetRef.current = null;
    setWet(null);
    if (tool === 'brush' && points?.length) {
      onDrawStroke({
        page: pageNumber,
        points: laid(points),
        color: inkColor,
        width: inkWidth,
        opacity: inkOpacity,
        shape: inkShape,
      });
    }
    shiftRef.current = false;
  };

  // The shape a wet stroke is currently making: what the hand drew, or —
  // while shift is down, or once holding still has snapped it — the
  // straight line square to the page between where it started and where the
  // pointer is now.
  const laid = (points) =>
    points && points.length > 1 && (shiftRef.current || straightRef.current)
      ? [points[0], axisSnap(points[0], points[points.length - 1])]
      : points;

  // What a flat nib leaves behind.
  //
  // A stroke used to be drawn as a line of constant thickness, which is a
  // round pipe dragged over the page: it looked the same whichever way the
  // hand went, and so had nothing to do with the upright strip the user
  // was holding. A real flat brush is wide across and thin along, so moving
  // sideways leaves a broad band and moving up the page leaves a hairline,
  // and the annotation records the direction it was made in.
  //
  // The shape is the region the nib swept: for each step of the hand, the
  // convex hull of the nib in both places. Consecutive hulls overlap on the
  // point they share, so the joins fill themselves, and all of them wound
  // the same way means a nonzero fill unions the lot into one annotation.
  const convexHull = (pts) => {
    const by = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cross = (o, a, b) =>
      (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const half = (list) => {
      const out = [];
      for (const pt of list) {
        while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], pt) <= 0) {
          out.pop();
        }
        out.push(pt);
      }
      out.pop();
      return out;
    };
    return [...half(by), ...half([...by].reverse())];
  };

  const nibPath = (points, thick, shape) => {
    // A round nib sweeps a circle, which is a line of constant thickness
    // whichever way it goes — so it is drawn the way it always was, as a
    // stroked path, and only the flat one needs a swept outline.
    if (shape === 'round') return null;
    const w = Math.max(thick / STRIP_RATIO, 0.2) / 2;
    const h = thick / 2;
    const at = (p) => [p.x * size.width, (1 - p.y) * size.height];
    const corners = ([x, y]) => [
      [x - w, y - h],
      [x + w, y - h],
      [x + w, y + h],
      [x - w, y + h],
    ];
    const poly = (pts) =>
      `M${pts.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join('L')}Z`;

    if (points.length === 1) return poly(corners(at(points[0])));
    let d = '';
    for (let i = 1; i < points.length; i += 1) {
      d += poly(convexHull([...corners(at(points[i - 1])), ...corners(at(points[i]))]));
    }
    return d;
  };

  // A lone point is a dot the user meant to make, and a path that only
  // moves draws nothing — so it is given somewhere to go.
  const pathFor = (points) => {
    const at = (p) => `${(p.x * size.width).toFixed(2)} ${((1 - p.y) * size.height).toFixed(2)}`;
    if (points.length === 1) return `M${at(points[0])}L${at(points[0])}`;
    return points.map((p, i) => `${i ? 'L' : 'M'}${at(p)}`).join('');
  };

  // Ink is moved with the arrow, for the same reason an anchor is: the
  // tools each do their own thing to a stroke, and the hand that is not
  // holding one is the hand that rearranges what is already there.
  const startInkDrag = (e, stroke) => {
    if (readOnly || tool !== 'arrow' || e.button !== 0) return;
    e.stopPropagation();
    onSelectInk(stroke, { page: pageNumber, ...anchorAt(e.clientX, e.clientY) });
    e.currentTarget.setPointerCapture(e.pointerId);
    inkDragRef.current = {
      uuid: stroke.uuid,
      groupUuid: stroke.group_uuid,
      points: stroke.points,
      from: anchorAt(e.clientX, e.clientY),
      by: { x: 0, y: 0 },
      moved: false,
    };
    setInkDrag({ uuid: stroke.uuid, groupUuid: stroke.group_uuid, by: { x: 0, y: 0 } });
  };

  // No slop here, unlike the pin's drag. A pin needs one because a click on
  // it opens its menu, so a small movement has to be allowed to stay a
  // click; nothing happens when a stroke is clicked, so there is nothing to
  // protect — and the threshold is not free. Waiting for six units and then
  // applying the whole offset makes the stroke jump that distance the
  // instant it starts moving, which is what the first moment of carrying
  // one felt like. It now follows from the first pixel.
  const moveInkDrag = (e) => {
    const d = inkDragRef.current;
    if (!d) return;
    const at = anchorAt(e.clientX, e.clientY);
    const by = { x: at.x - d.from.x, y: at.y - d.from.y };
    if (by.x === 0 && by.y === 0) return;
    d.moved = true;
    d.by = by;
    setInkDrag({ uuid: d.uuid, groupUuid: d.groupUuid, by });
  };

  const endInkDrag = (e) => {
    const d = inkDragRef.current;
    inkDragRef.current = null;
    setInkDrag(null);
    if (!d || !d.moved) return;
    e.stopPropagation();
    const clamp = (v) => Math.min(1, Math.max(0, v));
    onMoveStroke(
      d.uuid,
      d.points.map((pt) => ({ x: clamp(pt.x + d.by.x), y: clamp(pt.y + d.by.y) }))
    );
    onSelectInk(null);
  };

  // Where a stroke is being drawn right now: its own points, plus however
  // far it has been carried.
  const shifted = (stroke) =>
    (inkDrag?.groupUuid
      ? inkDrag.groupUuid === stroke.group_uuid
      : inkDrag?.uuid === stroke.uuid)
      ? stroke.points.map((pt) => ({ x: pt.x + inkDrag.by.x, y: pt.y + inkDrag.by.y }))
      : stroke.points;

  // A cow is carried the way a stroke is: with the arrow, from wherever it
  // was taken hold of, and it goes on grazing where it is put down.
  const animalDragRef = useRef(null);

  const startAnimalDrag = (e, animalRecord) => {
    if (tool !== 'arrow' || e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    const at = anchorAt(e.clientX, e.clientY);
    animalDragRef.current = { id: animalRecord.id, grab: { x: at.x - animalRecord.x, y: at.y - animalRecord.y } };
    onMoveAnimal(animalRecord.id, { held: true });
  };

  const moveAnimalDrag = (e) => {
    const d = animalDragRef.current;
    if (!d) return;
    const at = anchorAt(e.clientX, e.clientY);
    const clamp = (v) => Math.min(0.95, Math.max(0.05, v));
    onMoveAnimal(d.id, { x: clamp(at.x - d.grab.x), y: clamp(at.y - d.grab.y) });
  };

  const endAnimalDrag = () => {
    const d = animalDragRef.current;
    animalDragRef.current = null;
    if (d) onMoveAnimal(d.id, { held: false, act: null, until: performance.now() + 1200 });
  };

  // Reduced motion means reduced motion. A cow wandering across a page is
  // a decoration, and a decoration is the kind of thing that setting is
  // about: it stands where it was put instead, and can still be picked up
  // and moved, because that is the user doing it and not the page.
  const [stillAnimals, setStillAnimals] = useState(
    () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  );

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return undefined;
    const onChange = () => setStillAnimals(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // The groups the frame loop writes to, found once when React puts a cow
  // on the page. The callback is kept and handed back for the same cow
  // every time, because a fresh one each render would have React take the
  // whole herd off the page and put it back on unnecessarily.
  const animalPartsRef = useRef(new Map());
  const animalRefsRef = useRef(new Map());

  const animalRef = (id) => {
    const made = animalRefsRef.current;
    if (!made.has(id)) {
      made.set(id, (node) => {
        if (!node) {
          animalPartsRef.current.delete(id);
          return;
        }
        animalPartsRef.current.set(id, {
          root: node,
          frame: node.querySelector('[data-cow="frame"]'),
          shadow: node.querySelector('[data-cow="shadow"]'),
          prop: node.querySelector('[data-cow="prop"]'),
          ball: node.querySelector('[data-cow="ball"]'),
          dirt: node.querySelector('[data-cow="dirt"]'),
          chase: node.querySelector('[data-cow="chase"]'),
          sound: node.querySelector('[data-cow="sound"]'),
          scratchLeg: node.querySelector('[data-cow="scratch-leg"]'),
          scratchHoof: node.querySelector('[data-cow="scratch-hoof"]'),
          // A rigged species has these instead of the groups above; see
          // AnimalJointed. Empty for the four that are still capsules.
          rig: node.querySelectorAll('[data-rig]'),
        });
      });
    }
    return made.get(id);
  };

  // One frame loop for the whole herd on this page, and nothing about a
  // cow in React state between one being put down and it being rubbed out.
  //
  // Before a frame, so a cow that has just been put down is in the right
  // place in the frame it appears in rather than the one after it. And a
  // loop only while the page is somewhere near the window: a cow four
  // screens up is still grazing when you get back to it, but it is not
  // grazing on the battery in between.
  useLayoutEffect(() => {
    for (const id of [...animalRefsRef.current.keys()]) {
      if (!animals.some((c) => c.id === id)) animalRefsRef.current.delete(id);
    }
    if (!animals.length || !size.width) return undefined;
    const paint = (now) => {
      // A low-frequency social preference, not collision physics. This
      // vector is merely consulted the next time an animal chooses to walk;
      // it never pushes a body already standing or changes a route mid-step.
      for (let i = 0; i < animals.length; i += 1) {
        const c = animals[i];
        let openX = 0;
        let openY = 0;
        for (let j = 0; j < animals.length; j += 1) {
          if (i === j) continue;
          let dx = c.x - animals[j].x;
          let dy = c.y - animals[j].y;
          let distance = Math.hypot(dx, dy);
          if (distance >= 0.30) continue;
          if (distance < 0.002) {
            const angle = ((c.seed || 0.3) - (animals[j].seed || 0.7)) * Math.PI * 2;
            dx = Math.cos(angle) * 0.002;
            dy = Math.sin(angle) * 0.002;
            distance = 0.002;
          }
          const weight = (1 - distance / 0.30) ** 2;
          openX += (dx / distance) * weight;
          openY += (dy / distance) * weight;
        }
        c.crowdX = openX;
        c.crowdY = openY;
      }
      for (const c of animals) {
        const parts = animalPartsRef.current.get(c.id);
        if (!parts) continue;
        c.speedScale = animalSpeed;
        const previousActivity = c.activityScale ?? 1;
        c.activityScale = animalActivity;
        if (animalActivity > previousActivity) {
          c.specialAt = 0;
          c.until = Math.min(c.until || Infinity, performance.now() + 600);
        }
        const spec = animalFor(c.kind);
        const k = (spec.size * size.width) / spec.box.w;
        poseAnimal(c, parts, now, k, c.x * size.width, (1 - c.y) * size.height);
      }
    };
    if (stillAnimals) {
      for (const c of animals) {
        c.turn = c.facing === 1 ? -1 : 1;
        c.gait = 0;
        c.head = 0;
        c.ear = 0;
        // Everything an activity was holding the body in, let go of: a
        // user who turns the setting on halfway through should get an
        // animal standing where it was put, not one frozen mid-scratch
        // with a foot in the air or sunk down into a loaf.
        c.paw = 0;
        c.pawWag = 0;
        c.tilt = 0;
        c.sink = 0;
        c.tailTill = 0;
        c.act = null;
        c.born = -1e6;
      }
      paint(performance.now());
      return undefined;
    }
    paint(performance.now());
    // Keep the lightweight animal clock running after its source page
    // scrolls out of view, otherwise a follower freezes before reaching
    // the gray gutter. PDF canvas and text work remain visibility-gated.
    let last = performance.now();
    let raf = 0;
    const frame = (now) => {
      // A tab in the background is given no frames at all, and comes back
      // holding a gap of minutes. Capped, because the herd should be where
      // it was left rather than somewhere across the field.
      const dt = Math.min(50, now - last);
      last = now;
      for (const c of animals) stepAnimal(c, dt, now);
      paint(now);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [animals, size.width, size.height, stillAnimals, animalSpeed, animalActivity]);

  // The anchor in hand is the anchor it drops: the same path, at the size
  // the pin is drawn, with the hotspot on the point the pin hangs from — so
  // where the cursor says it will land is where it lands. A margin round
  // the box, because the white it is outlined in has to go somewhere.
  const anchorCursor = (gold) => {
    const PAD = 1.2;
    const unit = 24 + PAD * 2;
    const px = 30 * (unit / 24);
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${px.toFixed(1)}" ` +
      `height="${px.toFixed(1)}" viewBox="${-PAD} ${-PAD} ${unit} ${unit}">` +
      `<path d="${ANCHOR_D}" fill="none" stroke="#ffffff" stroke-width="2.4" ` +
      `stroke-linejoin="round"/>` +
      `<path d="${ANCHOR_D}" fill="${gold ? '#b3923d' : '#2b4a6f'}" fill-rule="evenodd"/></svg>`;
    const hot = (v) => (((v + PAD) * px) / unit).toFixed(1);
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${hot(ANCHOR_HANG.x)} ${hot(
      ANCHOR_HANG.y
    )}, copy`;
  };

  // A cow in hand, at the size the cow will be, with the hotspot under its
  // feet — a cow is put down on the ground, not centred on a point.
  //
  // The line the cursor is inked at, in screen pixels rather than in the
  // animal's box, so that it is the same line whatever species is in hand
  // and whatever the clamp below did to the size. A fifth again the page's
  // own weight, because a cursor is small and a hairline in one is a
  // cursor with nothing in it.
  const CURSOR_PEN = 1.8;
  const cowCursor = () => {
    const held = animalFor(animal);
    const currentScale = holderRef.current && size.width
      ? holderRef.current.getBoundingClientRect().width / size.width
      : scale;
    const w = Math.min(96, Math.max(28, held.size * size.width * currentScale));
    const h = (w * held.box.h) / held.box.w;
    const svg =
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w.toFixed(1)}" height="${h.toFixed(1)}" ` +
      `viewBox="0 0 ${held.box.w} ${held.box.h}">` +
      // A fifth again the page's line, because a cursor is small and a
      // hairline in a cursor is a cursor with nothing in it. Worked out
      // from `w` rather than taken from the spec, because `w` is clamped:
      // a cat pinned to the twenty-eight-pixel floor is not being drawn at
      // its own size any more, and a stroke that assumed it was would come
      // out heavier on the small animals at exactly the sizes where it
      // shows most. This lands on the same pixels whatever the clamp did.
      `<g stroke-width="${((CURSOR_PEN * held.box.w) / w).toFixed(3)}">${held.painted}</g>` +
      `</svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${(w / 2).toFixed(1)} ${(
      (h * held.ground) / held.box.h
    ).toFixed(1)}, copy`;
  };

  // Ends that stop where the stroke stops. A round cap puts a half-disc of
  // ink past each end and a square cap puts half a square there, so with
  // either the paint began before the pointer did — by half the width of
  // the brush, which at the heaviest weight is most of a word. A butt cap
  // ends on the last point, which is where the hand was.
  //
  // Except for a stroke that is one point: a dot has no length for a butt
  // cap to end, and would draw nothing at all, so it keeps the square cap
  // that gives it a body.
  //
  // Joins stay round either way: a mitre spikes at an acute bend, and a
  // hand drawing freehand makes a great many acute bends.
  // A click leaves the brush's own footprint: the upright strip that was
  // under the hand, not a square. A square cap on a stroke with no length
  // draws a square block, which is neither the shape of the brush nor
  // anything the user was shown before they pressed.
  const markFor = (points, thick, shape, extra) => {
    const swept = nibPath(points, thick, shape);
    if (swept) return <path d={swept} fillRule="nonzero" stroke="none" {...extra} />;
    const { fill, ...rest } = extra;
    return (
      <path
        d={pathFor(points)}
        stroke={fill}
        strokeWidth={thick}
        {...strokeProps}
        // After the defaults, not before, and always round: this branch is
        // the round nib, and a circle sitting on the last point of a path
        // does put half a disc of ink past it. Cutting that off squared the
        // ends of a brush that has none. It is also the only cap that
        // renders a click at all, a subpath with no length being invisible
        // under the butt cap the defaults carry.
        strokeLinecap="round"
        {...rest}
      />
    );
  };

  const strokeProps = {
    fill: 'none',
    strokeLinecap: 'butt',
    strokeLinejoin: 'round',
  };

  const pointAt = (e, pin) => {
    e.stopPropagation();
    if (draggedRef.current) {
      draggedRef.current = false;
      return;
    }
    onSelectAnchor(pin.uuid);
  };

  // Whether a double-click here is one that marks the place
  // (blankDoubleClick.js). Where it landed decides, not what it selected.
  const marksPlaceAt = (e) => {
    if (tool !== 'arrow' || !onMarkPlace) return false;
    const box = holderRef.current?.getBoundingClientRect();
    if (!box?.width || !box.height) return false;
    const x = (e.clientX - box.left) / box.width;
    const y = (e.clientY - box.top) / box.height;
    return doubleClickMarksPlace({
      tool,
      button: e.button,
      pointerType: pressedWithRef.current,
      bare: onBareGround(e.target, holderRef.current),
      nearText: nearText(
        [...holderRef.current.querySelectorAll('.textLayer span')].map((span) => span.getBoundingClientRect()),
        e.clientX,
        e.clientY,
      ),
      overReference: citations.some((c) => citationHolds(c, x, y)) || links.some((l) => boxHolds(l, x, y)),
    });
  };

  const stretch = scale / renderScale;

  return (
    <div
      ref={holderRef}
      // Over a citation or a link the page says "press here": the class
      // reaches the words under it, whose own I-beam would otherwise win.
      className={hoveredCitation >= 0 || hoveredLink >= 0 ? 'pdf-page over-reference' : 'pdf-page'}
      style={{
        width: size.width ? size.width * scale : undefined,
        height: size.height ? size.height * scale : undefined,
        cursor: hoveredCitation >= 0 || hoveredLink >= 0 ? 'pointer' : undefined,
        // The page's height, for the half of it a context card moves
        // (styles.js, "A page cut in two"); App writes it with the zoom.
        '--page-h': size.height ? `${size.height * scale}px` : undefined,
        '--cut': slice ? slice.cut : undefined,
        // Do not advertise an invisible background image to paint/LCP while
        // an opaque sharp canvas is already present. It appears only in the
        // interval after that canvas is released and before its replacement.
        // With dark pages on, the preview is shown from the drawing's own
        // box below, which is what is darkened.
        backgroundImage: previewUrl && !drawn && !darkPages ? `url(${JSON.stringify(previewUrl)})` : undefined,
        backgroundSize: '100% 100%',
      }}
      onPointerMove={(e) => {
        const at = anchorAt(e.clientX, e.clientY);
        overRef.current = true;
        lastAtRef.current = at;
        onHover({ page: pageNumber, anchor: at });
        const box = holderRef.current?.getBoundingClientRect();
        if (tool !== 'arrow' || !e.target.closest?.('.textLayer') || !box?.width || !box.height) {
          setHoveredCitation(-1);
          setHoveredLink(-1);
          return;
        }
        const x = (e.clientX - box.left) / box.width;
        const y = (e.clientY - box.top) / box.height;
        const cite = citations.findIndex((c) => citationHolds(c, x, y));
        setHoveredCitation(cite);
        // Where a box is both a citation and a link, the card wins.
        const over = cite >= 0 ? -1 : links.findIndex((link) => boxHolds(link, x, y));
        setHoveredLink(cite >= 0 || over >= 0 ? over : heldLink(x, y));
      }}
      onPointerLeave={() => {
        overRef.current = false;
        setHoveredCitation(-1);
        setHoveredLink(-1);
        onHover(null);
        setDoomed(EMPTY_DOOMED);
        onHoverInkObjects(pageNumber, []);
        setBrushAt(null);
        if (tool === 'clipper' && !clipRef.current) paintClipper(null, null);
      }}
      onPointerDownCapture={(e) => { pressedWithRef.current = e.pointerType; }}
      onDoubleClick={(e) => {
        // The browser keeps its presses: on the text layer's bare ground it
        // selects something of its own on the way (a line break in Chrome,
        // the whole page in WebKit), and markPlace puts that away rather
        // than the page holding the second press back from the browser.
        if (!marksPlaceAt(e)) return;
        // As a followed link's press is kept: a fraction of the page from
        // its top left, where the ripple is drawn.
        const box = holderRef.current.getBoundingClientRect();
        onMarkPlace({ page: pageNumber, x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height });
      }}
      onClick={(e) => {
        if (tool !== 'arrow' || e.button !== 0 || !e.target.closest?.('.textLayer')) return;
        // Citation and link boxes must not sit between the pointer and
        // selectable PDF text: a drag passing over one would snap the
        // selection to the empty box. Resolve a genuine click by coordinates
        // instead; a completed drag has a non-collapsed selection and remains
        // purely a selection.
        if (!window.getSelection()?.isCollapsed) return;
        const box = holderRef.current?.getBoundingClientRect();
        if (!box?.width || !box.height) return;
        const x = (e.clientX - box.left) / box.width;
        const y = (e.clientY - box.top) / box.height;
        // A finger is wider than a line of print: its tap reaches what is
        // printed within a few pixels of it, when it is on nothing.
        const reach = pressedWithRef.current === 'touch' ? { x: FINGER_REACH / box.width, y: FINGER_REACH / box.height } : null;
        let index = citations.findIndex((c) => citationHolds(c, x, y));
        const onLink = index < 0 && links.find((l) => boxHolds(l, x, y));
        if (index < 0 && !onLink && reach) index = citations.findIndex((c) => citationHolds(c, x, y, reach));
        if (index < 0) {
          const link = onLink || (reach && links.find((l) => boxHolds(l, x, y, reach)));
          if (!link) return;
          if (link.href) window.open(link.href, '_blank', 'noopener,noreferrer');
          else if (keepsTelescope(link, e)) onKeepTelescope(link, pageNumber);
          else onFollowLink(link.spot, { page: pageNumber, x, y });
          return;
        }
        const cite = citations[index];
        // The card opens beside the piece clicked, where a citation is
        // broken over a line.
        const piece = Math.max(0, (cite.boxes || []).findIndex((b) => boxHolds(b, x, y)));
        const anchor = holderRef.current.querySelector(
          `[data-citation-index="${index}"][data-citation-piece="${piece}"]`
        ) || holderRef.current.querySelector(`[data-citation-index="${index}"]`);
        if (!anchor) return;
        onOpenReference(cite.referenceUuid, anchor, cite.reference || null, cite.referenceUuids, cite.label || null, placeOf(cite, pageNumber));
      }}
      data-page={pageNumber}
      data-slice={slice?.part}
      data-page-width={size.width || undefined}
      data-page-height={size.height || undefined}
      data-render-scale={renderScale}
      // The link boxes let the pointer through, so their tooltip is the
      // page's. A rule's name shows the rule itself and gets none.
      title={hoveredLink >= 0 && links[hoveredLink] && !telescopes(links[hoveredLink]) ? linkTip(links[hoveredLink]) : undefined}
    >
      {/* Drawn at renderScale and stretched to the scale being looked at:
          during a pinch this is a compositor transform, and the sharp
          re-render arrives when the gesture settles. */}
      <div
        className="page-inner"
        style={{
          width: size.width ? size.width * renderScale : undefined,
          height: size.height ? size.height * renderScale : undefined,
          transform: stretch === 1 ? undefined : `scale(${stretch})`,
          '--unzoom': stretch === 1 ? 1 : 1 / stretch,
        }}
      >
        <div
          className="page-canvas"
          ref={canvasHostRef}
          style={previewUrl && !drawn && darkPages
            ? { backgroundImage: `url(${JSON.stringify(previewUrl)})`, backgroundSize: '100% 100%' }
            : undefined}
        />
        {/* Selectable text sits above the drawing; a double-click passes
            through it to the page, so both reading and marking work. */}
        <div className="text-host" ref={textHostRef} />
        {provenanceBox && <div className="provenance-box" style={boxStyle(provenanceBox)} />}
        {/* Ink: over the page and under the pins, because an annotation belongs to
            the paper and a pin is a control sitting on top of it. Drawn in
            page units so a stroke keeps its weight at every zoom. */}
        {size.width > 0 && (
          <svg
            className="ink-layer"
            viewBox={`0 0 ${size.width} ${size.height}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {selectionHighlights.length > 0 && (
              <g className="text-selection-highlight">
                {selectionHighlights.map((stroke, index) => (
                  <React.Fragment key={`${stroke.page}-${index}`}>
                    {markFor(stroke.points, stroke.width * size.width, 'flat', {
                      fill: '#2b4a6f',
                      opacity: 0.3,
                    })}
                  </React.Fragment>
                ))}
              </g>
            )}
            {provenanceHighlights.length > 0 && (
              <g className="provenance-highlight">
                {provenanceHighlights.map((stroke, index) => (
                  <React.Fragment key={`${stroke.page}-${index}`}>
                    {markFor(stroke.points, stroke.width * size.width, 'flat', {
                      fill: '#f6cb41',
                      opacity: 0.7,
                    })}
                  </React.Fragment>
                ))}
              </g>
            )}
            {ink.map((stroke) => {
              const going = doomed.ink.includes(stroke.uuid);
              const object = stroke.group_uuid
                ? `group:${stroke.group_uuid}`
                : `stroke:${stroke.uuid}`;
              const eraserSelected = hoveredInkObjects.includes(object);
              const selected = selectedInk && (
                selectedInk.groupUuid
                  ? selectedInk.groupUuid === stroke.group_uuid
                  : selectedInk.uuid === stroke.uuid
              );
              const points = shifted(stroke);
              return (
                <g
                  key={stroke.uuid}
                  // The uuid, on the annotation. Ink that would not rub out has
                  // been hard to catch precisely because there was no way
                  // to ask the page which stroke it was looking at.
                  data-ink={stroke.uuid}
                  className={[
                    selected ? 'selected' : '',
                    (inkDrag?.groupUuid
                      ? inkDrag.groupUuid === stroke.group_uuid
                      : inkDrag?.uuid === stroke.uuid) ? 'carrying' : '',
                  ].filter(Boolean).join(' ') || undefined}
                >
                  {/* Lit from behind in its own colour, so a stroke about
                      to go still looks like the stroke it is. */}
                  {(going || eraserSelected || selected) &&
                    markFor(points, stroke.width * size.width + HALO_SPREAD * 2, stroke.shape, {
                      fill: stroke.color,
                      opacity: 0.3,
                    })}
                  {markFor(points, stroke.width * size.width, stroke.shape, {
                    fill: stroke.color,
                    // A wash made to tint white paper is faint on a dark
                    // sheet, so there it is laid on thicker.
                    opacity: darkPages ? Math.min(1, (stroke.opacity ?? 1) * DARK_PAGE_WASH) : stroke.opacity ?? 1,
                  })}
                  {/* Something to take hold of. A drawn line is a few pixels
                      wide and a hand is not that accurate, so the thing that
                      listens is a fat transparent copy of it. Only with the
                      arrow: the brush and the eraser have their own business
                      with a stroke. Ink drawn for a visit to a friend's dig
                      is only looked at, and so is ink in a reading opened
                      by link, but what its sharer dug, which is picked out
                      to read the dig. */}
                  {tool === 'arrow' && (!readOnly || readingDug.has(stroke.uuid) || readingDug.has(stroke.group_uuid)) && !stroke.visiting && (
                    <path
                      className="ink-grab"
                      d={pathFor(points)}
                      stroke="transparent"
                      strokeWidth={Math.max(stroke.width * size.width * 3, GRAB_WIDTH)}
                      strokeLinecap="square"
                      // Another member's stroke can be picked out, to see
                      // whose it is and dig into it, and not carried.
                      onPointerDown={stroke.theirs
                        ? (e) => { if (e.button !== 0) return; e.stopPropagation(); onSelectInk(stroke, { page: pageNumber, ...anchorAt(e.clientX, e.clientY) }); }
                        : (e) => startInkDrag(e, stroke)}
                      onPointerMove={stroke.theirs ? undefined : moveInkDrag}
                      onPointerUp={stroke.theirs ? undefined : endInkDrag}
                      onPointerCancel={stroke.theirs ? undefined : endInkDrag}
                      {...strokeProps}
                    />
                  )}
                </g>
              );
            })}
            {wet &&
              markFor(laid(wet), inkWidth * size.width, inkShape, {
                fill: inkColor,
                opacity: inkOpacity,
              })}
            {/* The brush itself, drawn on the page rather than handed to
                the browser as a cursor image. A cursor image is dropped
                past about 128px, so on a zoomed page it could not keep up
                with the ink and the two stopped agreeing — which is what
                capped the zoom. Here it is in the stroke's own coordinates,
                so it is the stroke's own thickness at any zoom, exactly,
                with nothing to clamp and no ceiling to reach. No rim: the
                brush is the annotation, and a white edge around it is a thing the
                annotation will not have. */}
            {tool === 'brush' && brushAt && (
              <g pointerEvents="none">
                {inkShape === 'round' ? (
                  <circle
                    cx={brushAt.x * size.width}
                    cy={(1 - brushAt.y) * size.height}
                    r={(inkWidth * size.width) / 2}
                    fill={inkColor}
                    opacity={inkOpacity}
                  />
                ) : (
                  <rect
                    x={brushAt.x * size.width - (inkWidth * size.width) / (2 * STRIP_RATIO)}
                    y={(1 - brushAt.y) * size.height - (inkWidth * size.width) / 2}
                    width={(inkWidth * size.width) / STRIP_RATIO}
                    height={inkWidth * size.width}
                    fill={inkColor}
                    opacity={inkOpacity}
                  />
                )}
              </g>
            )}
            {/* A cow is a set of groups with nothing on them: every
                transform here, down to where the animal is standing, is
                written by the frame loop above. Nothing React renders and
                the loop writes is ever the same attribute, so the two are
                never arguing over one. */}
            {animals.map((animalRecord) => (
              <g
                key={animalRecord.id}
                ref={animalRef(animalRecord.id)}
                className={doomed.animals.includes(animalRecord.id) ? 'cow going' : 'cow'}
              >
                <AnimalJointed spec={animalFor(animalRecord.kind)} />
                {/* Taken hold of anywhere on it. The box that listens sits
                    outside the turn, because halfway through one the animal
                    is edge-on and a box that turned with it would be a few
                    pixels wide just as a hand reached for it. */}
                {tool === 'arrow' && (
                  <rect
                    className="cow-grab"
                    x={-animalFor(animalRecord.kind).box.w / 2}
                    y={-animalFor(animalRecord.kind).box.h / 2}
                    width={animalFor(animalRecord.kind).box.w}
                    height={animalFor(animalRecord.kind).box.h}
                    fill="transparent"
                    onPointerDown={(e) => startAnimalDrag(e, animalRecord)}
                    onPointerMove={moveAnimalDrag}
                    onPointerUp={endAnimalDrag}
                    onPointerCancel={endAnimalDrag}
                  />
                )}
              </g>
            ))}
          </svg>
        )}
        {/* With a tool in hand the page is a surface to draw on: this sits
            over the text layer so a drag lays ink instead of selecting
            words. With the arrow it is not here at all, and reading is
            exactly as it was. */}
        {tool !== 'arrow' && (
          <div
            className={`ink-surface tool-${tool}`}
            style={
              tool === 'brush'
                ? undefined
                : tool === 'anchor'
                  ? { cursor: anchorCursor(false) }
                  : tool === 'cow'
                    ? { cursor: cowCursor() }
                    : undefined
            }
            onPointerDown={inkDown}
            onPointerMove={inkMove}
            onPointerUp={inkUp}
            onPointerCancel={inkUp}
          >
            {tool === 'clipper' && (
              <span className="clipper-overlay" ref={clipOverlayRef}>
                <i className="clip-window" ref={clipWindowRef} />
                <i className="clip-guide vertical" ref={clipVerticalRef} />
                <i className="clip-guide horizontal" ref={clipHorizontalRef} />
              </span>
            )}
          </div>
        )}
        {/* What the author linked: a place in the paper, or a page on the
            web. Under the citation layer, so where a link is both, the
            card wins over the jump. */}
        <div className="link-layer">
          {links.map((link, i) =>
            link.href ? (
              <a
                key={`u${i}`}
                className={`pdf-link${i === hoveredLink ? ' hovered' : ''}`}
                href={link.href}
                target="_blank"
                rel="noreferrer noopener"
                aria-label={linkTitle(link)}
                style={boxStyle(link)}
              />
            ) : (
              <button
                key={`d${i}`}
                type="button"
                className={`pdf-link${i === hoveredLink ? ' hovered' : ''}`}
                aria-label={linkTitle(link)}
                style={boxStyle(link)}
                onClick={(e) => {
                  e.stopPropagation();
                  if (keepsTelescope(link, e)) onKeepTelescope(link, pageNumber);
                  else onFollowLink(link.spot, { page: pageNumber, ...boxMiddle(link) });
                  e.currentTarget.blur();
                }}
              />
            )
          )}
        </div>
        {/* Citations sit above the text layer: a click on "[12]" belongs
            to the reference it names, not to the words beneath it. The
            layer itself lets everything else through. */}
        <div className="cite-layer">
          {citations.map((cite, i) => {
            const className = `cite${i === hoveredCitation ? ' hovered' : ''}${
              (cite.referenceUuids || [cite.referenceUuid]).includes(openReferenceUuid) ? ' open' : ''}${
              cite.exact ? '' : ' guessed'
            }`;
            const place = (box) => ({
              left: `${box.x * 100}%`,
              top: `${box.y * 100}%`,
              width: `${box.w * 100}%`,
              height: `${box.h * 100}%`,
            });
            // One button for one citation, however many lines it is printed
            // across; the later pieces only show where the rest of it is.
            const [first, ...rest] = cite.boxes || [cite];
            return (
              <span key={`${cite.referenceUuid}-${i}`} className="cite-group">
                <button
                  type="button"
                  data-citation-index={i}
                  data-citation-piece={0}
                  data-reference-uuid={cite.referenceUuid}
                  className={className}
                  style={place(first)}
                  title={cite.exact ? 'What is this?' : 'What is this? (matched by number)'}
                  aria-label={`Open reference ${cite.label || ''}`.trim()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenReference(
                      cite.referenceUuid,
                      e.currentTarget,
                      cite.reference || null,
                      cite.referenceUuids,
                      cite.label || null,
                      placeOf(cite, pageNumber)
                    );
                  }}
                />
                {rest.map((box, j) => (
                  <span
                    key={j}
                    data-citation-index={i}
                    data-citation-piece={j + 1}
                    className={className}
                    style={place(box)}
                    aria-hidden="true"
                  />
                ))}
              </span>
            );
          })}
          {/* Where a card stepping through the places a work is cited has
              got to, and where it began. Drawn from the analysis, so they
              are here as soon as the page is, whether or not its own
              citations have been worked out yet. */}
          {citationStart?.map((box, j) => (
            <span key={`start-${j}`} className="cite-start" style={boxStyle(box)} aria-hidden="true" />
          ))}
          {citationOccurrence?.boxes.map((box, j) => (
            <span
              key={`${citationOccurrence.key}-${j}`}
              ref={j === 0 ? occurrenceRef : undefined}
              className="cite-occurrence"
              style={boxStyle(box)}
              aria-hidden="true"
            />
          ))}
          {/* Back from a followed link: a ripple from where the link was
              pressed, so the eye lands on the line it left. The same at a
              place marked by a double-click, as it is marked and on the
              way back to it. */}
          {linkRipple && (
            <span
              key={linkRipple.key}
              className="link-ripple"
              style={{ left: `${linkRipple.x * 100}%`, top: `${linkRipple.y * 100}%` }}
              onAnimationEnd={(e) => { if (e.animationName === 'link-ripple-life') onLinkRippleEnd?.(linkRipple.key); }}
              aria-hidden="true"
            />
          )}
        </div>
        {/* Debug mode: what the analyzer read on this page (debugMode.js). */}
        <DebugLayer analysis={analysis} pageNumber={pageNumber} />
        <div className="pin-layer">
          {anchors.map((pin) => (
            <button
              key={pin.uuid}
              type="button"
              className={`pin${doomed.anchors.includes(pin.uuid) ? ' going' : ''}${
                pin.uuid === activeAnchorUuid ? ' active' : ''
              }${
                drag?.uuid === pin.uuid && drag.moved ? ' dragging' : ''
              }${pin.theirs ? ' theirs' : ''}${pin.visiting ? ' visiting' : ''}${wearer(pin) ? ' worn' : ''}`}
              style={drag?.uuid === pin.uuid && drag.moved ? {
                position: 'fixed',
                left: drag.screen.x,
                top: drag.screen.y,
                zIndex: 50,
              } : {
                // The y fraction is measured from the bottom in PDF space and
                // drawn from the top in CSS.
                left: `${(drag?.uuid === pin.uuid ? drag.anchor : pin.anchor).x * 100}%`,
                top: `${(1 - (drag?.uuid === pin.uuid ? drag.anchor : pin.anchor).y) * 100}%`,
                // With a project on, every pin wears its member's colour, as
                // their ink does: the reader's own too.
                ...(wearer(pin) ? { '--who': memberInk(wearer(pin)) } : {}),
              }}
              aria-label={`An anchor on page ${pin.page}`}
              data-annotation={pin.uuid}
              // A pin stood for a visit to a friend's dig is only looked at.
              onPointerDown={pin.visiting ? undefined : (e) => startDrag(e, pin)}
              onPointerMove={pin.visiting ? undefined : onDragMove}
              onPointerUp={pin.visiting ? undefined : (e) => endDrag(e, pin)}
              onClick={pin.visiting ? undefined : (e) => pointAt(e, pin)}
              tabIndex={pin.visiting ? -1 : undefined}
            >
              <AnchorGlyph />
            </button>
          ))}
          {visitingDig && (
            <VisitingDig
              dig={visitingDig.dig} currentUser={visitingDig.me} onClose={onCloseVisitingDig}
              // Under the mark: half a nib below ink's line, the pin's own
              // half below an anchor's point; a card stands a little left of
              // what it is beside, so ink's is set in to start where the ink does.
              style={{
                left: `calc(${visitingDig.x * 100}% + ${visitingDig.pin ? 0 : 28}px)`,
                top: `calc(${visitingDig.y * 100}% + ${Math.round(visitingDig.under * size.width) + (visitingDig.pin ? 12 : 0)}px)`,
              }}
            />
          )}
          {/* The anchor in hand wears the bar every picked thing wears:
              whose it is with a project on, its dig, and — the reader's
              own — the way to remove it. An anchor is the place of its
              digs, so its dig opens at once: with a project on, in the
              margin, level with it; alone, or with no margin, as a card
              beside the anchor. */}
          {anchors.filter((pin) => pin.uuid === activeAnchorUuid && !(drag?.uuid === pin.uuid && drag.moved)).map((pin) => (
            <ThingBar
              key={`bar-${pin.uuid}`}
              className="anchor-bar"
              style={{ left: `${pin.anchor.x * 100}%`, top: `${(1 - pin.anchor.y) * 100}%` }}
              digs={project}
              annotation={pin}
              label={`an anchor on page ${pin.page}`}
              startOpen={Boolean(project)}
              actionsLabel="Anchor actions"
              actions={readOnly || pin.theirs ? [] : [
                { label: 'Remove anchor', title: 'Remove anchor (Delete)', icon: <ActionGlyph name="trash" />, danger: true, onSelect: () => onRemoveAnchor(pin.uuid) },
              ]}
            />
          ))}
        </div>
      </div>
      {/* The reading aids: marks under glossed words and context phrases,
          and the context card open under its phrase. */}
      {aids && (
        <AidLayer
          doc={doc} pageNumber={pageNumber} near={near} aids={aids} holderRef={holderRef}
          tool={tool} slice={slice} onFollowLink={onFollowLink}
        />
      )}
      {aids && slice?.part === 'tail' && (
        <ContextCard doc={doc} aids={aids} slice={slice} onFollowLink={onFollowLink} />
      )}
      {clips.map((clip) => (
        <ClipBox
          key={clip._renderKey || clip.uuid}
          clip={clip}
          doc={doc}
          readOnly={readOnly || Boolean(clip.theirs)}
          // In a reading opened by link, only a clip its sharer dug has
          // anything to reach for.
          project={project?.given && !project.given[clip.uuid] ? null : project}
          selected={selectedClipUuid === clip.uuid}
          onChange={(change) => onUpdateClip(clip.uuid, change)}
          onCommit={(frame) => onCommitClip(clip.uuid, frame)}
          onRemove={() => onRemoveClip(clip.uuid)}
          onSelect={() => onSelectClip(clip.uuid)}
          onSend={(blob) => onSendClip(clip, blob)}
        />
      ))}
      {telescope?.clips.map(({ clip, spot, tag }) => (
        <ClipBox
          key={clip.uuid}
          clip={clip}
          doc={doc}
          readOnly
          telescope={{ ...telescope, tag, hold: holdTelescope, keep: (kept, frame) => onDragTelescope(kept, frame) }}
          selected={false}
          onSelect={() => onFollowLink(spot, { page: pageNumber, ...boxMiddle(telescope.link) })}
        />
      ))}
      <span className="page-number">{pageNumber}</span>
    </div>
  );
}

// Scale-only updates are applied to the page shell in App's layout phase.
// Everything else remains a normal shallow comparison: changing ink, tools,
// selection or renderScale must still update this page immediately.
function samePageProps(previous, next) {
  const keys = Object.keys(next);
  if (keys.length !== Object.keys(previous).length) return false;
  return keys.every((key) => key === 'scale' || Object.is(previous[key], next[key]));
}

export default React.memo(PdfPage, samePageProps);

// A citation as a place in the paper: the page, and where it is printed there.
function placeOf(cite, page) {
  return {
    page,
    boxes: (cite.boxes || [cite]).map(({ x, y, w, h }) => ({ x, y, w, h })),
    label: cite.label || null,
    exact: cite.exact,
  };
}
