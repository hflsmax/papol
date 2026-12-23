import { STRIP_RATIO } from '../../shared/ink.js';

// How far a stroke's nib reaches to either side of its points, as a
// fraction of the page's width: half its thickness for a round nib, and a
// third of that for a flat one, which is thin along the line (a stroke
// painted over words begins and ends that far inside them, selectionInk.js).
export function nibReach(stroke) {
  return stroke.shape === 'round' ? stroke.width / 2 : stroke.width / STRIP_RATIO / 2;
}

// Where painted words begin and end across the page: the span of ink laid
// along lines of text, one level stroke to a line, as a selection of words
// is painted, out to where its nib reaches. Null for ink drawn by hand,
// which follows no line. The room left beside such ink holds the
// neighbouring words cut wherever the room ends ("ever. H"), so it is left
// blank: the piece ends where the paint does.
const LEVEL = 0.002;
export function paintedSpan(shows) {
  const strokes = shows.ink ?? [];
  if (!strokes.length || !strokes.every((stroke) => stroke.points.length > 1 && stroke.points.every((point) => Math.abs(point[1] - stroke.points[0][1]) <= LEVEL))) return null;
  const ends = strokes.flatMap((stroke) => stroke.points.flatMap((point) => [point[0] - nibReach(stroke), point[0] + nibReach(stroke)]));
  return { left: Math.min(...ends), right: Math.max(...ends) };
}

// What a flat nib leaves behind, as the viewer draws it (nibPath in
// PdfPage.jsx): for each step of the stroke, the outline around the nib in
// both places, every one wound the same way, so that filled together they
// are one shape. `points` are in pixels; the nib is `wide` by `tall`.
export function sweptOutlines(points, wide, tall) {
  const w = wide / 2, h = tall / 2;
  const corners = ([x, y]) => [[x - w, y - h], [x + w, y - h], [x + w, y + h], [x - w, y + h]];
  if (points.length === 1) return [corners(points[0])];
  return points.slice(1).map((point, index) => hull([...corners(points[index]), ...corners(point)]));
}

function hull(points) {
  const by = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list) => {
    const out = [];
    for (const point of list) {
      while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], point) <= 0) out.pop();
      out.push(point);
    }
    out.pop();
    return out;
  };
  return [...half(by), ...half([...by].reverse())];
}
