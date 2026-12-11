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
 *            one always is, a locked one as far as its page has brought
 *            it into the viewer (clipsAcross)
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
 * How far the clips reach past the paper's edges, left and right, in CSS
 * pixels: the room a paper wider than the viewer is given either side to
 * scroll to them. Measured as contentShift's are.
 */
export function contentReach({ viewer, paper, clips }) {
  const paperLeft = (viewer - paper) / 2;
  let left = 0;
  let right = 0;
  for (const clip of clips ?? []) {
    left = Math.max(left, paperLeft - clip.left);
    right = Math.max(right, clip.right - paperLeft - paper);
  }
  return { left: Math.ceil(left), right: Math.ceil(right) };
}

/**
 * How far from the middle of the paper and its clips the paper will stand
 * the moment they come to fit the viewer, in CSS pixels: contentShift's
 * answer there, less the plain middle's. Nothing where the two agree; the
 * room kept beside the paper (`reserve`) is what parts them. A paper
 * zooming out towards fitting is brought there by degrees (App.jsx), so it
 * arrives where it will stand instead of leaping to it.
 *   room  contentReach's answer
 */
export function contentLanding({ viewer, room, reserve = 0 }) {
  const paper = viewer - room.left - room.right;
  if (!(paper > 0) || !(room.left || room.right)) return 0;
  const paperLeft = (viewer - paper) / 2;
  const shift = contentShift({
    viewer,
    paper,
    clips: [{ left: paperLeft - room.left, right: paperLeft + paper + room.right }],
    reserve,
  });
  return shift - Math.round((room.left - room.right) / 2);
}

/**
 * The clips that count, measured as contentShift wants them.
 *   clips      the clips shown, each { page, frame, floating }
 *   viewerBox  the viewer's box in the window
 *   viewer     the width the pages are centred in
 *   pageBox    (page number) => that page's box in the window, or null
 *   shift      how far the pages are moved now, to take back out
 */
// How much of a locked clip must be in the viewer for it to count in full,
// in CSS pixels.
const RAMP = 160;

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
    // It counts for as much as it has come into the viewer: nothing while
    // out of sight, all of it once RAMP of it (or the whole clip, if it is
    // taller) is in. Counted all or nothing, the pages leapt across the
    // moment a scroll or a zoom brought a clip's first pixel in.
    const inside = Math.min(bottom - viewerBox.top, viewerBox.bottom - top);
    const share = Math.min(1, inside / Math.max(RAMP, bottom - top));
    if (!(share > 0)) continue;
    // Each page stands in the middle, whatever its own width.
    const pageLeft = (viewer - page.width) / 2;
    found.push({
      left: pageLeft + Math.min(0, frame.x * page.width * share),
      right: pageLeft + page.width + Math.max(0, (frame.x + frame.w - 1) * page.width * share),
      floating: false,
    });
  }
  return found;
}
