import appLimits from '../../shared/appLimits.js';

const MIN_FRAME_WIDTH = appLimits.viewer.clip_frame_width_min;
const MIN_CLIP_WIDTH = appLimits.viewer.clip_width_px_min;
const MIN_CLIP_HEIGHT = appLimits.viewer.clip_height_px_min;
const MAX_FRAME_SIZE = appLimits.viewer.clip_frame_size_max;

// The widths a clip of this shape may take in this container, in CSS pixels.
function clipWidthLimits(aspect, container) {
  return {
    minimumWidth: Math.max(
      MIN_CLIP_WIDTH,
      MIN_CLIP_HEIGHT * aspect,
      MIN_FRAME_WIDTH * container.width,
    ),
    maximumWidth: Math.min(
      MAX_FRAME_SIZE * container.width,
      MAX_FRAME_SIZE * container.height * aspect,
    ),
  };
}

/**
 * Resize a clip by a pinch: `factor` times its size, about the point `at`
 * (in the window, as the container's box is), so what is under the pointer
 * stays under it. A clip already past a limit is not thrown back to it; it
 * only cannot go further past.
 */
export function pinchClipFrame(frame, factor, at, aspect, container) {
  if (!aspect || !container.width || !container.height || !(factor > 0)) return frame;
  const left = container.left + frame.x * container.width;
  const top = container.top + frame.y * container.height;
  const width = frame.w * container.width;
  const height = frame.h * container.height;
  if (!width || !height) return frame;
  const { minimumWidth, maximumWidth } = clipWidthLimits(aspect, container);
  const nextWidth = Math.min(
    Math.max(maximumWidth, width),
    Math.max(Math.min(minimumWidth, width), width * factor),
  );
  const nextHeight = nextWidth / aspect;
  // Where in the clip the pointer is, as a share of it.
  const px = Math.min(1, Math.max(0, (at.x - left) / width));
  const py = Math.min(1, Math.max(0, (at.y - top) / height));
  return {
    ...frame,
    x: (left + px * (width - nextWidth) - container.left) / container.width,
    y: (top + py * (height - nextHeight) - container.top) / container.height,
    w: nextWidth / container.width,
    h: nextHeight / container.height,
  };
}

/** Resize a bottom-right handle while restoring the PDF selection's ratio. */
export function resizeClipFrame(frame, rendered, delta, aspect, container) {
  if (!aspect || !container.width || !container.height) return frame;

  // Project the dragged corner onto the diagonal for the source selection.
  // Using its intrinsic ratio (rather than the current box ratio) also repairs
  // clips saved with distorted dimensions.
  const pointerWidth = rendered.width + delta.x;
  const pointerHeight = rendered.height + delta.y;
  const requestedWidth = (
    pointerWidth + pointerHeight / aspect
  ) / (1 + 1 / aspect ** 2);
  const { minimumWidth, maximumWidth } = clipWidthLimits(aspect, container);
  const width = Math.min(maximumWidth, Math.max(minimumWidth, requestedWidth));
  const height = width / aspect;

  return {
    ...frame,
    w: width / container.width,
    h: height / container.height,
  };
}

// How much of a floating clip stays inside the viewer, in CSS pixels, on
// each axis: enough to take hold of and bring back.
export const FLOAT_HOLD = 32;

/**
 * Where a floating clip may sit. It may hang over any edge of the viewer,
 * most of it out of sight, but never wholly: a clip that left entirely could
 * not be reached again. `shift` is how far the viewer shows its floating
 * clips from where their frames say, in CSS pixels (contentAcross.js): the
 * hold is on the clip as it is seen.
 */
export function floatClipFrame(frame, container, shift = 0) {
  if (!container?.width || !container?.height) return frame;
  const holdX = Math.min(FLOAT_HOLD / container.width, frame.w);
  const holdY = Math.min(FLOAT_HOLD / container.height, frame.h);
  const across = shift / container.width;
  return {
    ...frame,
    x: Math.min(1 - holdX, Math.max(holdX - frame.w, frame.x + across)) - across,
    y: Math.min(1 - holdY, Math.max(holdY - frame.h, frame.y)),
  };
}
