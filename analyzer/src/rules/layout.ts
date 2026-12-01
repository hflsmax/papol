// Runs into lines, lines into reading order, and a page's text into one
// string whose every character still knows where it was printed.
//
// Everything a rule matches is matched against that string (the page's
// flow), and every match is turned back into boxes on the page through it.
// That is what lets a rule be a pattern over text while its answer stays a
// place on a page.

import { least, most } from "./numbers";
import type { Doc, Drawn, Page, Run, Turn } from "./page";

export interface Placed extends Run {
  sup: boolean; // raised and smaller than its line: a superscript
  sub: boolean;
}

export interface Line {
  page: number;
  index: number; // in reading order, within its page
  runs: Placed[];
  text: string;
  // Where each character of `text` came from: the run, and the character
  // within it. Spaces put between runs point at no run (-1).
  chars: { run: number; at: number }[];
  x0: number;
  x1: number;
  top: number;
  bottom: number;
  baseline: number;
  size: number; // the line's main font size, superscripts aside
  bold: boolean; // every letter of it is bold
  column: string; // the region of the page it was read in (see xyCut)
  furniture: boolean; // a running head, a footer, a page number
}

export interface Box { page: number; x: number; y: number; w: number; h: number }

export interface Layout {
  pages: { number: number; width: number; height: number; lines: Line[]; drawn: Drawn[]; twoColumn: boolean; turned?: Turn }[];
  bodySize: number;
}

// Two runs are on one line when their baselines are this close, in their
// font size.
const SAME_LINE = 0.3;
// Blank space this wide on one line, in font sizes, is a gutter between
// columns, not a space between words.
const GUTTER = 1.4;
// On a scanned page, where OCR spaces words unevenly, blank space this
// wide parts a row whatever is above and below it.
const SCAN_GUTTER = 2.5;
// A run this much smaller than the line beside it, and raised or lowered
// within this band of that line's size, is a superscript or a subscript.
const SCRIPT_SIZE = 0.86;
const RAISED = [0.12, 0.8] as const;
const LOWERED = [0.08, 0.5] as const;
// Delimiters stretched over a stack of lines (a brace set at 106pt
// beside 10pt text, a pair of angles at 26pt round two lines) base no
// scripts.
const DELIMITER = /^[(){}[\]⟨⟩⟪⟫|‖⌈⌉⌊⌋\s]+$/u;
// A word in the text's letters, not mathematical alphanumerics.
const TEXT_WORD = /[^\P{L}\u{1D400}-\u{1D7FF}]{5,}/u;
// Space between two runs this wide, in font sizes, is a word space.
const WORD_SPACE = 0.12;
// A small word this far from the line beside it, in that line's size, is
// not its script.
const APART_WORD = 0.25;
// A big operator set alone, its limits under or over it.
export const BIG_OPERATOR = /^\s*[∗∑∏∐⋃⋂⨁⨂⨀⨄⨆⋁⋀⊛]\s*$/u;
// The page margin running heads and footers sit in, as a fraction of its
// height, and on how many pages the same text has to recur there.
const MARGIN = 0.09;
const OUTER = 0.2;
const RECURS = 3;
// A line set this much larger than the body is a title, never a running
// head: ACM's sigplan pages print the title at the top of page one, inside
// the margin, and again as the running head of the odd pages.
const HEADLINE = 1.35;

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

// The size most of the words are set in, weighted by characters.
function bodySizeOf(doc: Doc): number {
  const counts = new Map<number, number>();
  for (const page of doc.pages) for (const run of page.runs) {
    const size = Math.round(run.size * 2) / 2;
    counts.set(size, (counts.get(size) ?? 0) + run.text.length);
  }
  let best = 10, most = -1;
  for (const [size, count] of counts) if (count > most) { best = size; most = count; }
  return best;
}

// Whether blank space between two runs on one baseline is a gutter between
// columns: the lines just above and below leave the same space blank, and
// have text on both sides of it.
function isGutter(runs: Placed[], left: number, right: number, baseline: number, size: number): boolean {
  let crossing = 0, before = 0, after = 0;
  for (const r of runs) {
    if (Math.abs(r.baseline - baseline) < SAME_LINE * size || Math.abs(r.baseline - baseline) > 5 * size) continue;
    if (r.x < right - 1 && r.x + r.width > left + 1) crossing += 1;
    else if (r.x + r.width <= left + 1) before += 1;
    else after += 1;
  }
  return crossing === 0 && before >= 2 && after >= 2;
}

// Whether blank space between two runs on one baseline opens a column:
// a line just above or below leaves a blank as wide there too, and its text before
// the blank starts where this line's does and its text after starts
// where the right run does (two labelled equations set side by side
// under their labels, "[MergeIdempotence]" over "merge(a, a, a)").
function opensColumn(runs: Placed[], from: number, left: number, right: number, baseline: number, size: number): boolean {
  const main = runs.filter((r) => r.size >= 0.8 * size && r.size <= 1.25 * size);
  return main.some((start) => {
    const lift = Math.abs(start.baseline - baseline);
    if (lift < SAME_LINE * size || lift > 2.5 * size || Math.abs(start.x - right) > 1) return false;
    const line = main.filter((r) => Math.abs(r.baseline - start.baseline) < SAME_LINE * size).sort((a, b) => a.x - b.x);
    if (line.some((r) => r.x < right - 1 && r.x + r.width > left + 1)) return false;
    // The text before the blank, back to the last blank as wide.
    const before = line.filter((r) => r.x + r.width <= left + 1);
    if (!before.length || start.x - most(before.map((r) => r.x + r.width)) < size) return false;
    let first = before.length - 1;
    while (first > 0 && before[first].x - (before[first - 1].x + before[first - 1].width) <= 0.5 * size) first -= 1;
    return Math.abs(before[first].x - from) <= 1;
  });
}

// The strokes a page draws by where they are, for the questions asked of
// those near a point: a plot's page draws hundreds of thousands
// (2024-OOPSLA2-281's scatter on p23), and asking each of them of every
// other one does not end. The page is cut into CELL-point squares, each
// listing the strokes reaching into it; a stroke spanning more than
// SPAN squares (an axis, a box's side) is kept apart and always asked.
// The strokes LONG points wide or more and thin, a bar's candidates, are
// listed again on their own: a plot's marks are none of them.
const CELL = 8, SPAN = 8, LONG = 4;
type Strokes = { cells: Map<number, number[]>; big: number[]; extent: [number, number, number, number] };
const strokeIndexes = new WeakMap<Drawn[], { all?: Strokes; long?: Strokes }>();
const cellOf = (v: number) => Math.floor(v / CELL);
const cellKey = (cx: number, cy: number) => (cx + 1024) * 4096 + cy + 1024;
function strokes(drawn: Drawn[], long: boolean): Strokes {
  let indexes = strokeIndexes.get(drawn);
  if (!indexes) strokeIndexes.set(drawn, indexes = {});
  let index = long ? indexes.long : indexes.all;
  if (!index) {
    const cells = new Map<number, number[]>(), big: number[] = [], extent: Strokes["extent"] = [Infinity, -Infinity, Infinity, -Infinity];
    drawn.forEach((d, i) => {
      if (long && !(d.h <= 1.5 && d.w >= LONG)) return;
      const [cx0, cx1, cy0, cy1] = [cellOf(d.x), cellOf(d.x + d.w), cellOf(d.y), cellOf(d.y + d.h)];
      if (!(cx1 - cx0 < SPAN && cy1 - cy0 < SPAN && cx0 > -1000 && cy0 > -1000 && cx1 < 3000 && cy1 < 3000)) { big.push(i); return; }
      extent[0] = Math.min(extent[0], cx0); extent[1] = Math.max(extent[1], cx1); extent[2] = Math.min(extent[2], cy0); extent[3] = Math.max(extent[3], cy1);
      for (let cx = cx0; cx <= cx1; cx += 1) for (let cy = cy0; cy <= cy1; cy += 1) {
        const key = cellKey(cx, cy), cell = cells.get(key);
        if (cell) cell.push(i); else cells.set(key, [i]);
      }
    });
    index = { cells, big, extent };
    if (long) indexes.long = index; else indexes.all = index;
  }
  return index;
}
// The strokes reaching into the box x0..x1 by y0..y1, in the page's
// order: every stroke a question of strokes near it can be answered by
// (the box a little larger than asked, for rounding). Asked only of
// strokes `wide` points wide or more and no thicker than a bar (1.5),
// it may leave out the rest.
export function drawnAt(drawn: Drawn[], x0: number, x1: number, y0: number, y1: number, wide = 0): Drawn[] {
  const { cells, big, extent } = strokes(drawn, wide >= LONG);
  x0 -= 0.01; x1 += 0.01; y0 -= 0.01; y1 += 0.01;
  const meets = (d: Drawn) => !(d.x > x1 || d.x + d.w < x0 || d.y > y1 || d.y + d.h < y0);
  const hit: number[] = [];
  const [cx0, cx1, cy0, cy1] = [Math.max(cellOf(x0), extent[0]), Math.min(cellOf(x1), extent[1]), Math.max(cellOf(y0), extent[2]), Math.min(cellOf(y1), extent[3])];
  for (let cx = cx0; cx <= cx1; cx += 1) for (let cy = cy0; cy <= cy1; cy += 1) {
    for (const i of cells.get(cellKey(cx, cy)) ?? []) if (meets(drawn[i])) hit.push(i);
  }
  for (const i of big) if (meets(drawn[i])) hit.push(i);
  hit.sort((a, b) => a - b);
  return hit.filter((i, k) => k === 0 || hit[k - 1] !== i).map((i) => drawn[i]);
}

// Whether blank space between two runs on one baseline parts two rules
// set side by side: one rule's bar ends in it and the next one's starts
// there, level, just under or over the baseline (T-Assert_I's premises
// beside T-Assert_S's, a word space apart).
function partsBars(drawn: Drawn[], left: number, right: number, baseline: number, size: number): boolean {
  const bars = drawnAt(drawn, -Infinity, Infinity, baseline - 2 * size, baseline + 2 * size).filter((d) => d.h <= 1 && d.w >= 3 * size && Math.abs(d.y - baseline) <= 2 * size);
  return bars.some((a) => a.x + a.w >= left - 0.5 * size && a.x + a.w <= right
    && bars.some((b) => b !== a && Math.abs(b.y - a.y) <= 0.5 && b.x >= left && b.x <= right + 0.5 * size && b.x >= a.x + a.w));
}

// Whether the blank on a baseline between two runs is taken by a script
// raised or lowered off it: "enables⁵⁻⁸, or" is one line with a
// superscript in it, not two lines either side of a gap.
function scriptFills(runs: Placed[], left: number, right: number, baseline: number, size: number): boolean {
  const scripts = runs.filter((r) => {
    if (r.size > SCRIPT_SIZE * size || r.x < left - 1 || r.x + r.width > right + 1) return false;
    const lift = (baseline - r.baseline) / size;
    // A script's own script ("σ_id" under "↑") sits further off.
    const deeper = r.size <= SCRIPT_SIZE * SCRIPT_SIZE * size ? RAISED[1] : LOWERED[1];
    return (lift >= RAISED[0] && lift <= RAISED[1]) || (-lift >= LOWERED[0] && -lift <= deeper);
  });
  if (!scripts.length) return false;
  // The script has to sit against the text on its left, and leave no more
  // than a word space before the text on its right: a gutter with a
  // superscript at its edge is still a gutter.
  // Nor may the scripts leave a gap between them: two rules' subscripts
  // either side of the blank parting them do not fill it.
  scripts.sort((a, b) => a.x - b.x);
  let reach = left;
  for (const r of scripts) {
    if (r.x - reach > (reach === left ? 0.5 : 0.8) * size) return false;
    reach = Math.max(reach, r.x + r.width);
  }
  return right - reach <= 0.8 * size;
}

// A scanned page: pictures cover it — one, or the strips a scanner cut it
// into — and its text is the layer OCR laid over them (layout.scanned).
export function scannedPage(page: { drawn: Drawn[]; width: number; height: number }): boolean {
  let covered = 0;
  for (const d of page.drawn) {
    if (!d.image) continue;
    const w = Math.min(page.width, d.x + d.w) - Math.max(0, d.x), h = Math.min(page.height, d.y + d.h) - Math.max(0, d.y);
    if (w > 0 && h > 0) covered += w * h;
  }
  return covered >= 0.8 * page.width * page.height;
}

export function buildLines(page: Page): Placed[][] {
  const scanned = scannedPage(page);
  // An accent some fonts set as a period, larger than the letter it dots
  // and over it (ExoTerra's ẋ and ė: an 11pt "." over 8pt letters), is
  // no text of a line of its own: it would bridge the gap from a formula
  // to a label level with it (". (TCTX)") or base the letters under it as
  // scripts.
  const dots = new Set(page.runs.filter((d) => d.text.trim() === "." && page.runs.some((r) => r !== d && /\p{L}/u.test(r.text) && d.size >= 1.2 * r.size
    && d.x + d.width / 2 >= r.x && d.x + d.width / 2 <= r.x + r.width && r.baseline - d.baseline >= 0.3 * r.size && r.baseline - d.baseline <= 1.2 * r.size)));
  const runs: Placed[] = page.runs.filter((run) => !dots.has(run)).map((run) => ({ ...run, sup: false, sub: false }));
  runs.sort((a, b) => a.baseline - b.baseline || a.x - b.x);
  // First every run on one baseline together, then each baseline cut
  // left to right wherever a gutter or a gap too wide for a word space
  // separates its runs. Grouping in two steps keeps the answer from
  // depending on which of two runs a hair apart in height came first.
  // A run is sized like the baseline's first run, or like the run it
  // touches: fake small capitals ("LT-V" at 8pt, "AR" at 6.4pt, "]" at
  // 8pt) are one word whichever run the baseline happened to open with
  // (layout.small-caps).
  const clusters: Placed[][] = [];
  // (A scan's sizes are OCR's guesses: an entry's label read at 13pt
  // beside its 9pt text is still on its row.)
  const near = (a: Placed, b: Placed) => Math.abs(a.size - b.size) <= (scanned ? 0.5 : 0.25) * Math.max(a.size, b.size);
  for (const run of runs) {
    const current = clusters[clusters.length - 1];
    const anchor = current?.[0];
    const last = current?.[current.length - 1];
    const touching = last && near(run, last) && run.x - (last.x + last.width) <= 0.5 * Math.min(run.size, last.size);
    // Touching it on its own baseline, a run stays with it however far the
    // first run's baseline sits (a line of the other column two points
    // higher opening the baseline, "[<:-V" then "AR" at 6.4pt).
    const abuts = touching && run.x >= last.x && Math.abs(last.baseline - run.baseline) <= SAME_LINE * Math.min(last.size, run.size);
    if (anchor && ((Math.abs(anchor.baseline - run.baseline) <= SAME_LINE * Math.min(anchor.size, run.size) && (near(run, anchor) || touching)) || abuts)) current.push(run);
    else clusters.push([run]);
  }
  const groups: { runs: Placed[] }[] = [];
  for (const cluster of clusters) {
    cluster.sort((a, b) => a.x - b.x);
    let line: Placed[] = [];
    for (const run of cluster) {
      const last = line[line.length - 1];
      if (last) {
        const size = Math.max(last.size, run.size);
        const gap = run.x - (last.x + last.width);
        const bridged = gap > GUTTER * size && scriptFills(runs, last.x + last.width, run.x, run.baseline, size);
        // Text that changes size across more than a word space, on the
        // same baseline (a superscript is raised), is two lines side by
        // side: a caption level with the column beside it.
        const resized = Math.abs(run.size - last.size) > 0.03 * size && gap > 0.5 * Math.min(run.size, last.size)
          && Math.abs(run.baseline - last.baseline) < 0.1 * Math.min(run.size, last.size);
        // So is text of one size whose baseline shifts across more than a
        // word space: two labels each set to its own rule (Comp-Var beside
        // Comp-Pref, a point lower).
        const shifted = !resized && Math.abs(run.size - last.size) <= 0.03 * size && gap > 0.5 * size
          && Math.abs(run.baseline - last.baseline) > 0.1 * size;
        // A scan's words wander: OCR sets each where it saw it, a size or a
        // baseline off its neighbours and any space apart. Its row parts
        // only at a real gutter, or at more blank than a justified line
        // leaves (layout.scanned).
        if (scanned) {
          // (Measured in the smaller of the two: a label OCR read large
          // must not widen what counts as a gutter beside it.)
          const em = Math.min(last.size, run.size);
          // Two lines read whole are two lines across any gutter: the eye
          // that read them never runs one over a column's edge.
          const apart = last.whole && run.whole && (gap > GUTTER * em || (gap > 0.5 * em && isGutter(runs, last.x + last.width, run.x, run.baseline, em)));
          if (apart || gap > SCAN_GUTTER * em || (gap > GUTTER * em && !bridged && isGutter(runs, last.x + last.width, run.x, run.baseline, em))) { groups.push({ runs: line }); line = []; }
          line.push(run);
          continue;
        }
        const split = (gap > GUTTER * size && !bridged) || (shifted && !scriptFills(runs, last.x + last.width, run.x, run.baseline, size))
          || (gap > 0.5 * size && !bridged && isGutter(runs, last.x + last.width, run.x, run.baseline, size))
          || (gap > size && !bridged && run.text.trim().length > 1 && opensColumn(runs, line[0].x, last.x + last.width, run.x, run.baseline, size))
          || (gap > 0.5 * size && partsBars(page.drawn, last.x + last.width, run.x, run.baseline, size))
          || (resized && !scriptFills(runs, last.x + last.width, run.x, run.baseline, size));
        if (split) { groups.push({ runs: line }); line = []; }
      }
      line.push(run);
    }
    if (line.length) groups.push({ runs: line });
  }
  // Scripts: a small line raised or lowered against a bigger one it
  // touches is part of that line. Delimiters stretched over a stack of
  // lines stand apart from the text beside them first.
  const lines = groups.flatMap((g) => {
    const text = g.runs.filter((r) => !DELIMITER.test(r.text));
    const size = median(text.map((r) => r.size));
    const tall = g.runs.filter((r) => DELIMITER.test(r.text) && r.text.trim() && text.length && r.size > 1.5 * size);
    return tall.length ? [tall, g.runs.filter((r) => !tall.includes(r))] : [g.runs];
  });
  const merged = new Set<number>();
  lines.forEach((small, i) => {
    const size = most(small.map((r) => r.size));
    const chars = small.reduce((n, r) => n + r.text.length, 0);
    if (chars > 16) return;
    const letters = small.reduce((n, r) => n + (r.text.match(/\p{L}/gu) ?? []).length, 0);
    const x0 = least(small.map((r) => r.x)), x1 = most(small.map((r) => r.x + r.width));
    const base = median(small.map((r) => r.baseline));
    let best = -1, bestGap = Infinity, bestLift = Infinity, raised = false;
    lines.forEach((big, j) => {
      if (j === i || merged.has(j)) return;
      const bigSize = median(big.map((r) => r.size));
      if (size > SCRIPT_SIZE * bigSize || DELIMITER.test(big.map((r) => r.text).join("").trim())) return;
      // A word of five letters or more set upright is no script of a bare
      // symbol, letterless: a symbol some fonts draw at a huge size (the
      // ∗ of VerusBelt's ⇛∗, read as 24pt) under a rule's name over it.
      if (TEXT_WORD.test(small.map((r) => r.text).join("")) && !big.some((r) => /\p{L}/u.test(r.text))) return;
      const bigBase = median(big.map((r) => r.baseline));
      const lift = (bigBase - base) / bigSize;
      const up = lift >= RAISED[0] && lift <= RAISED[1];
      const down = -lift >= LOWERED[0] && -lift <= LOWERED[1];
      if (!up && !down) return;
      // Touching: within a word space or so of one of the big line's runs.
      const gap = least(big.map((r) => Math.max(0, x0 - (r.x + r.width), r.x - x1)));
      if (gap > 0.6 * bigSize) return;
      // A script sits against its base; a word set a space apart past the
      // line's end is its own line — a rule's label raised to its bar
      // beside the conclusion (Ψ ⊢ a <: a  CS-TVar), not an exponent. One
      // between two of its runs stacks under a drawn arrow ("dir").
      const past = x0 >= most(big.map((r) => r.x + r.width)) || x1 <= least(big.map((r) => r.x));
      if (gap > APART_WORD * bigSize && letters >= 3 && past) return;
      // A superscript follows its base, and a limit is centred on its
      // operator: a word raised over a big operator standing alone, from
      // before its start and off its middle, is a label set over it (FREE-C
      // over its formula's big ∗, the operator rising to the label's
      // baseline).
      const start = least(big.map((r) => r.x)), end = most(big.map((r) => r.x + r.width));
      if (up && letters >= 3 && BIG_OPERATOR.test(big.map((r) => r.text).join("")) && x0 < start - 0.2 * size && Math.abs((x0 + x1) / 2 - (start + end) / 2) > 0.1 * bigSize) return;
      // Touching two lines alike, a script belongs to the nearer baseline
      // (Pₓ's subscript against the big operator under it).
      if (Math.abs(gap - bestGap) <= 0.5 ? Math.abs(lift) < bestLift : gap < bestGap) { best = j; bestGap = gap; bestLift = Math.abs(lift); raised = up; }
    });
    if (best < 0) return;
    for (const r of small) { r.sup = raised; r.sub = !raised; }
    lines[best].push(...small);
    merged.add(i);
  });
  const kept = lines.filter((_, i) => !merged.has(i)).map((l) => l.sort((a, b) => a.x - b.x));
  return joinLabels(kept, runs, scanned);
}

// A list's labels are often set in a column of their own: "2" at the left
// margin and the entry's text a gutter to its right, on one baseline. A
// line that is only such a label joins the text beside it.
const LABEL = /^\s*(?:\[?\d{1,4}[.\])]?|[•∙·▪◦–-]|\([a-z0-9]{1,3}\))\s*$/;
function joinLabels(lines: Placed[][], runs: Placed[], scanned: boolean): Placed[][] {
  const gone = new Set<number>();
  lines.forEach((label, i) => {
    const text = label.map((r) => r.text).join("");
    if (!LABEL.test(text)) return;
    const size = median(label.map((r) => r.size));
    const base = median(label.map((r) => r.baseline));
    const x0 = least(label.map((r) => r.x)), x1 = most(label.map((r) => r.x + r.width));
    // A number flush with a column's right edge — a line of prose just
    // above or below, ten sizes or more long and ending in a word where it
    // ends — is an equation's "(7)" at that edge, not the label of the
    // column beside it, which it would join across the gutter. (A table's
    // cells and a listing's numbered lines end where a number below them
    // ends too, in a number.)
    if (lines.some((other, j) => {
      if (j === i) return false;
      const lift = Math.abs(median(other.map((r) => r.baseline)) - base);
      return lift >= SAME_LINE * size && lift <= 3 * size
        && Math.abs(most(other.map((r) => r.x + r.width)) - x1) <= 1 && least(other.map((r) => r.x)) < x0 - 10 * size
        && /\p{L}\p{P}*\s*$/u.test(other.map((r) => r.text).join(""));
    })) return;
    let best = -1, bestGap = Infinity;
    lines.forEach((other, j) => {
      if (j === i || gone.has(j)) return;
      const otherBase = median(other.map((r) => r.baseline));
      if (Math.abs(otherBase - base) > SAME_LINE * size) return;
      // Another name in brackets is no entry: rules' labels set side by
      // side ("(1)" and "(𝜔)" over their bars).
      if (/^\s*\([^()]{1,6}\)\s*$/u.test(other.map((r) => r.text).join(""))) return;
      // A label is set at its entry's size, or is a heading's number set
      // large beside its bold title ("1  Problem Classification"). A number
      // at another size beside plain text is something else — an
      // equation's "(11)" at a column's right edge, level with a caption
      // (set smaller than the text) in the next column.
      const resized = Math.abs(median(other.map((r) => r.size)) - size) > 0.05 * size;
      if (resized && !other.filter((r) => /[A-Za-z]/.test(r.text)).every((r) => r.bold)) return;
      const gap = least(other.map((r) => r.x)) - x1;
      // (On a scanned page no further than a gutter is wide: an end-of-proof
      // box OCR read as "0" at one column's edge is no label of the next.)
      if (gap >= 0 && gap <= (scanned ? SCAN_GUTTER : 6) * size && gap < bestGap) { best = j; bestGap = gap; }
    });
    if (best < 0) return;
    lines[best].unshift(...label);
    gone.add(i);
  });
  return lines.filter((_, i) => !gone.has(i));
}

// A blank a short stroke fills at the baseline is an underscore some
// fonts draw rather than set (E_Beta in small capitals).
function underscored(drawn: Drawn[], from: number, to: number, baseline: number, size: number): boolean {
  const mid = (from + to) / 2;
  return to - from >= 0.1 * size && drawnAt(drawn, mid - 0.3 * size, mid + 0.3 * size, baseline - 0.05 * size, baseline + 0.3 * size).some((d) => d.h <= 1.5 && d.w >= 0.2 * size && d.w <= 0.8 * size && Math.abs(d.x + d.w / 2 - mid) <= 0.3 * size
    && d.y >= baseline - 0.05 * size && d.y <= baseline + 0.3 * size);
}

function lineOf(runs: Placed[], page: number, drawn: Drawn[] = []): Line {
  const main = runs.filter((r) => !r.sup && !r.sub);
  const body = main.length ? main : runs;
  const size = median(body.map((r) => r.size));
  const baseline = median(body.map((r) => r.baseline));
  let text = "";
  const chars: Line["chars"] = [];
  runs.forEach((run, index) => {
    if (index > 0) {
      const prev = runs[index - 1];
      const gap = run.x - (prev.x + prev.width);
      const joined = text.endsWith(" ") || run.text.startsWith(" ");
      // A script sits against the word it belongs to, whatever the gap.
      const afterScript = prev.sup || prev.sub;
      if (!joined && gap > WORD_SPACE * size && !(run.sup || run.sub) && !(afterScript && gap < 0.3 * size)) {
        // An underscore some fonts draw as a stroke in the gap (E_Beta
        // set in small capitals), not a space.
        text += underscored(drawn, prev.x + prev.width, run.x, run.baseline, size) ? "_" : " ";
        chars.push({ run: -1, at: 0 });
      }
    }
    for (let at = 0; at < run.text.length; at += 1) {
      const x = run.x + offsetIn(run, at), next = run.x + offsetIn(run, at + 1);
      text += run.text[at] === " " && underscored(drawn, x, next, run.baseline, size) ? "_" : run.text[at];
      chars.push({ run: index, at });
    }
  });
  const letters = body.filter((r) => /\p{L}/u.test(r.text));
  // A big operator with its scripts (MoSeL's ⁎ read as 34pt, its range
  // under it at 7pt) reaches no further than its letters would: the
  // size its font reads as overstates the glyph.
  const lettered = runs.filter((r) => /\p{L}/u.test(r.text));
  const cap = lettered.length && !letters.length ? 1.5 * most(lettered.map((r) => r.size)) : Infinity;
  const reach = (r: Placed) => Math.min(r.size, cap);
  return {
    page, index: 0, runs, text, chars,
    x0: least(runs.map((r) => r.x)),
    x1: most(runs.map((r) => r.x + r.width)),
    top: least(runs.map((r) => r.baseline - reach(r) * 0.8)),
    bottom: most(runs.map((r) => r.baseline + reach(r) * 0.22)),
    baseline, size,
    bold: letters.length > 0 && letters.every((r) => r.bold),
    column: "",
    furniture: false,
  };
}

// Reading order by recursive XY-cut: a region of the page is split at its
// widest blank vertical strip (columns, read left to right) if it has one,
// else at its widest blank horizontal band (read top to bottom), and each
// part is ordered the same way. A band must be wider than the space between
// lines, or two columns whose lines happen to align would be cut into rows.
// Each final region is a column, whatever the page's layout: two columns
// under a full-width title, a bibliography in three, a sidebar.
function xyCut(lines: Line[], bodySize: number, path: string, out: { lines: Line[]; regions: number; vertical: boolean }): void {
  if (lines.length <= 1) {
    for (const l of lines) l.column = path;
    out.lines.push(...lines);
    return;
  }
  const gapIn = (spans: [number, number][], minimum: number): [number, number] | null => {
    spans.sort((a, b) => a[0] - b[0]);
    let reach = spans[0][1], best: [number, number] | null = null;
    for (const [from, to] of spans.slice(1)) {
      if (from - reach >= minimum && (!best || from - reach > best[1] - best[0])) best = [reach, from];
      reach = Math.max(reach, to);
    }
    return best;
  };
  const vertical = gapIn(lines.map((l) => [l.x0, l.x1]), 0.8 * bodySize);
  if (vertical) {
    const cut = (vertical[0] + vertical[1]) / 2;
    const left = lines.filter((l) => l.x1 <= cut), right = lines.filter((l) => l.x0 >= cut);
    out.vertical = true;
    xyCut(left, bodySize, `${path}.0`, out);
    xyCut(right, bodySize, `${path}.1`, out);
    return;
  }
  const horizontal = gapIn(lines.map((l) => [l.top, l.bottom]), 0.9 * bodySize);
  if (horizontal) {
    const cut = (horizontal[0] + horizontal[1]) / 2;
    xyCut(lines.filter((l) => l.bottom <= cut), bodySize, `${path}.0`, out);
    xyCut(lines.filter((l) => l.top >= cut), bodySize, `${path}.1`, out);
    return;
  }
  const sorted = [...lines].sort((a, b) => a.top - b.top || a.x0 - b.x0);
  // No clean cut: often a line across the whole region (a wide caption, a
  // title) set too close to what is under it to leave a band. Set the wide
  // lines apart and cut the bands between them on their own.
  const left = least(lines.map((l) => l.x0)), right = most(lines.map((l) => l.x1));
  const wide = (l: Line) => l.x1 - l.x0 > 0.6 * (right - left);
  const narrow = sorted.filter((l) => !wide(l));
  if (narrow.length && narrow.length < sorted.length && gapIn(narrow.map((l) => [l.x0, l.x1]), 0.8 * bodySize)) {
    let band: Line[] = [], n = 0;
    const flush = () => { if (band.length) xyCut(band, bodySize, `${path}.b${n++}`, out); band = []; };
    for (const l of sorted) {
      if (wide(l)) { flush(); l.column = `${path}.w`; out.lines.push(l); } else band.push(l);
    }
    flush();
    return;
  }
  for (const l of sorted) l.column = path;
  out.lines.push(...sorted);
}

function readingOrder(lines: Line[], bodySize: number): { lines: Line[]; twoColumn: boolean } {
  // Page furniture is read last and cut apart from nothing.
  const content = lines.filter((l) => !l.furniture);
  const out = { lines: [] as Line[], regions: 0, vertical: false };
  xyCut(content, bodySize, "r", out);
  const furniture = lines.filter((l) => l.furniture).sort((a, b) => a.top - b.top);
  for (const l of furniture) l.column = "furniture";
  return { lines: [...out.lines, ...furniture], twoColumn: out.vertical };
}

const shape = (text: string) => text.replace(/\d+/g, "#").replace(/\s+/g, " ").trim().toLowerCase();

function markFurniture(pages: Layout["pages"], bodySize: number): void {
  const seen = new Map<string, number>();
  const marginal = (line: Line, height: number) => line.top < height * MARGIN || line.bottom > height * (1 - MARGIN);
  for (const page of pages) {
    const shapes = new Set(page.lines.filter((l) => marginal(l, page.height)).map((l) => shape(l.text)));
    for (const s of shapes) seen.set(s, (seen.get(s) ?? 0) + 1);
  }
  const recurring = Math.min(RECURS, Math.max(2, Math.ceil(pages.length / 3)));
  // A running head split in two on one page (its folio set apart) is still
  // part of the one that recurs.
  const recurs = [...seen].filter(([, n]) => n >= recurring).map(([s]) => s);
  // A page with wide margins sets its running head further in (ACM's
  // journals on a letter page, 12% down): further in, only a line that
  // recurs at the very height it sits at on a quarter of the pages is one
  // and is set apart from the text — not a margin's line number, which
  // recurs as much, nor a sentence a paper repeats.
  const outer = (line: Line, height: number) => line.top < height * OUTER || line.bottom > height * (1 - OUTER);
  // Set apart from the text as a running head is: smaller, or in italic.
  const apart = (line: Line) => line.size < bodySize - 0.5 || line.runs.filter((r) => /\p{L}/u.test(r.text)).every((r) => r.italic || /ital|obli/i.test(r.font));
  const placed = (line: Line) => `${shape(line.text)}\n${Math.round(line.top / 2)}`;
  const at = new Map<string, number>();
  for (const page of pages) {
    for (const s of new Set(page.lines.filter((l) => outer(l, page.height)).map(placed))) at.set(s, (at.get(s) ?? 0) + 1);
  }
  for (const page of pages) for (const line of page.lines) {
    if (!marginal(line, page.height)) {
      if (outer(line, page.height) && apart(line) && shape(line.text) !== "#" && (at.get(placed(line)) ?? 0) >= Math.max(RECURS, pages.length / 4)) line.furniture = true;
      continue;
    }
    if (line.size >= HEADLINE * bodySize && /\p{L}{3}/u.test(line.text)) continue;
    const s = shape(line.text);
    if ((seen.get(s) ?? 0) >= recurring || /^[#ivxlc.\s-]+$/i.test(s) || (s.length >= 3 && recurs.some((r) => r.includes(s)))) line.furniture = true;
  }
}

export function layout(doc: Doc): Layout {
  const bodySize = bodySizeOf(doc);
  const pages = doc.pages.map((page) => ({
    number: page.number, width: page.width, height: page.height, twoColumn: false, drawn: page.drawn, ...(page.turned ? { turned: page.turned } : {}),
    lines: buildLines(page).map((runs) => lineOf(runs, page.number, page.drawn)),
  }));
  markFurniture(pages, bodySize);
  for (const page of pages) {
    const ordered = readingOrder(page.lines, bodySize);
    page.lines = ordered.lines;
    page.twoColumn = ordered.twoColumn;
    page.lines.forEach((line, index) => { line.index = index; });
  }
  return { pages, bodySize };
}

// ------------------------------------------------------------ the flow

// A stretch of text in reading order, as one string, with each character's
// line and place in it. Lines are joined with a space, and a word broken
// across two lines by a hyphen is joined back without it: "Fig-" and
// "ure 2" read as "Figure 2", which is how the rules are written.
export interface Flow {
  text: string;
  at: { line: Line; char: number }[];
}

export function flowOf(lines: Line[]): Flow {
  let text = "";
  const at: Flow["at"] = [];
  lines.forEach((line, index) => {
    const body = line.text;
    let end = body.length;
    const next = lines[index + 1];
    const hyphenated = next && /[A-Za-z]-$/.test(body) && /^[a-z]/.test(next.text) && next.page === line.page;
    if (hyphenated) end -= 1;
    for (let i = 0; i < end; i += 1) { text += body[i]; at.push({ line, char: i }); }
    if (next && !hyphenated) { text += " "; at.push({ line, char: -1 }); }
  });
  return { text, at };
}

// How far into a run its character `at` begins: from the font's widths where
// they were read, and evenly otherwise.
export const offsetIn = (run: Run, at: number) => run.offsets?.[at] ?? (run.width * at) / Math.max(run.text.length, 1);

// The boxes a stretch of the flow was printed in, one per line it crosses,
// as fractions of the page.
export function boxesOf(flow: Flow, start: number, end: number, pageSize: (page: number) => [number, number]): Box[] {
  const spans = new Map<Line, { x0: number; x1: number; top: number; bottom: number }>();
  for (let i = start; i < end; i += 1) {
    const where = flow.at[i];
    if (!where || where.char < 0) continue;
    const ref = where.line.chars[where.char];
    if (!ref || ref.run < 0) continue;
    const run = where.line.runs[ref.run];
    const x0 = run.x + offsetIn(run, ref.at), x1 = run.x + offsetIn(run, ref.at + 1);
    const top = run.baseline - run.size * 0.8, bottom = run.baseline + run.size * 0.22;
    const span = spans.get(where.line);
    if (!span) spans.set(where.line, { x0, x1, top, bottom });
    else { span.x0 = Math.min(span.x0, x0); span.x1 = Math.max(span.x1, x1); span.top = Math.min(span.top, top); span.bottom = Math.max(span.bottom, bottom); }
  }
  const out: Box[] = [];
  for (const [line, s] of spans) {
    const [width, height] = pageSize(line.page);
    out.push({ page: line.page, x: s.x0 / width, y: s.top / height, w: (s.x1 - s.x0) / width, h: (s.bottom - s.top) / height });
  }
  return out;
}
