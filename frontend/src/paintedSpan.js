// Where painted words begin and end across the page: the span of ink laid
// along lines of text, one level stroke to a line, as a selection of words
// is painted. Null for ink drawn by hand, which follows no line. The room
// left beside such ink holds the neighbouring words cut wherever the room
// ends ("ever. H"), so it is left blank: the piece ends where the paint does.
const LEVEL = 0.002;
export function paintedSpan(shows) {
  const strokes = shows.ink ?? [];
  if (!strokes.length || !strokes.every((stroke) => stroke.points.length > 1 && stroke.points.every((point) => Math.abs(point[1] - stroke.points[0][1]) <= LEVEL))) return null;
  const xs = strokes.flatMap((stroke) => stroke.points.map((point) => point[0]));
  return { left: Math.min(...xs), right: Math.max(...xs) };
}
