// Where the pages stand across the viewer once clips hang over the paper's
// edge. The middle of the viewer is the middle of everything there is to
// read: from the leftmost edge of the paper or a clip to the rightmost. A
// clip set beside the paper then shows whole, beside a paper that shows
// whole, instead of being cut by the viewer's edge while the far side of
// the paper stands empty.

/**
 * How far the paper, and every floating clip with it, is moved from the
 * viewer's middle, in CSS pixels (to the right is positive).
 *
 * All of it is measured across the viewer from its left edge, as things
 * stand with the paper in the middle:
 *   viewer   its width
 *   paper    the widest page's width
 *   clips    [{ left, right, floating }], every clip in sight: a floating
 *            one always is, a locked one while its page has brought it
 *            into the viewer
 *   hold     how much of a floating clip must stay inside the viewer
 *   reserve  room kept right of the paper for what stands beside it (the
 *            dig margin)
 *   edge     the least room left between the paper and the viewer's edge
 *
 * The paper is never put over the viewer's edge to show a clip: a clip too
 * far out stays cut, by less. A paper wider than the viewer scrolls across
 * instead, and nothing is moved.
 */
export function contentShift({ viewer, paper, clips, hold = 0, reserve = 0, edge = 0 }) {
  if (!(viewer > 0) || !(paper > 0) || !clips?.length) return 0;
  const paperLeft = (viewer - paper) / 2;
  const paperRight = paperLeft + paper;
  let left = paperLeft;
  let right = paperRight;
  for (const clip of clips) {
    left = Math.min(left, clip.left);
    right = Math.max(right, clip.right);
  }
  // The middle of the content comes to the middle of the viewer.
  let shift = viewer / 2 - (left + right) / 2;
  // The paper stays whole in the viewer, and what stands beside it too.
  const room = Math.max(0, paperLeft - edge);
  shift = Math.min(Math.max(0, room - reserve), Math.max(-room, shift));
  // A floating clip is never taken out of reach by the move.
  for (const clip of clips) {
    if (!clip.floating) continue;
    const reach = Math.min(hold, clip.right - clip.left);
    shift = Math.min(viewer - reach - clip.left, Math.max(reach - clip.right, shift));
  }
  return Math.round(shift) || 0;
}

/**
 * The clips that count, measured as contentShift wants them.
 *   clips      the clips shown, each { page, frame, floating }
 *   viewerBox  the viewer's box in the window
 *   viewer     the width the pages are centred in
 *   pageBox    (page number) => that page's box in the window, or null
 *   shift      how far the pages are moved now, to take back out
 */
export function clipsAcross({ clips, viewerBox, viewer, pageBox, shift = 0 }) {
  const found = [];
  for (const clip of clips) {
    const frame = clip.frame;
    if (!frame) continue;
    if (clip.floating) {
      found.push({
        left: frame.x * viewerBox.width,
        right: (frame.x + frame.w) * viewerBox.width,
        floating: true,
      });
      continue;
    }
    // Wholly on its page, a locked clip moves nothing.
    if (frame.x >= 0 && frame.x + frame.w <= 1) continue;
    const page = pageBox(clip.page);
    if (!page?.width || !page.height) continue;
    const top = page.top + frame.y * page.height;
    const bottom = top + frame.h * page.height;
    if (bottom <= viewerBox.top || top >= viewerBox.bottom) continue;
    // Each page stands in the middle, whatever its own width.
    const pageLeft = (viewer - page.width) / 2;
    found.push({
      left: pageLeft + frame.x * page.width,
      right: pageLeft + (frame.x + frame.w) * page.width,
      floating: false,
    });
  }
  return found;
}

/**
 * How far a floating clip goes across with the paper's edge as the paper
 * changes width (a zoom), in CSS pixels. A clip over the paper's edge keeps
 * its place against that edge: beside the paper it stays beside it, lapping
 * it by as much, instead of the paper growing under it. A clip wholly on
 * the paper keeps its place in the viewer.
 *   clip      { left, right } across the viewer, the paper in the middle
 *   viewer    the width the pages are centred in
 *   from, to  the paper's width before and after
 */
export function edgeCarry(clip, viewer, from, to) {
  if (!(from > 0) || !(to > 0) || from === to) return 0;
  const paperLeft = (viewer - from) / 2;
  const overRight = clip.right - (paperLeft + from);
  const overLeft = paperLeft - clip.left;
  if (overRight > 0.5 && overRight >= overLeft) return (to - from) / 2;
  if (overLeft > 0.5) return (from - to) / 2;
  return 0;
}
