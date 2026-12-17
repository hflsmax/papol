// The last column of the nook's papers (NookDesk.jsx): one thing about
// each paper, chosen in the column's own head, which the papers are then
// listed by. When the paper came to the nook, when the member last read
// it, or the year it was published. The choice is kept in this browser.

const KEY = 'papol.nookColumn';

const time = (at) => {
  const ms = Date.parse(at ?? '');
  return Number.isFinite(ms) ? ms : null;
};

const day = (at, now) => {
  const ms = time(at);
  if (ms == null) return null;
  const date = new Date(ms);
  const sameYear = date.getFullYear() === new Date(now).getFullYear();
  return date.toLocaleDateString('en', sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', year: 'numeric' });
};

// `of` is what a paper is listed by, null where it has none; `says` is
// what its cell reads.
export const NOOK_COLUMNS = [
  { value: 'added', label: 'Added', of: (paper) => time(paper.created_at), says: (paper, now) => day(paper.created_at, now) ?? '' },
  { value: 'read', label: 'Last read', of: (paper) => time(paper.effort?.last_at), says: (paper, now) => day(paper.effort?.last_at, now) ?? '—' },
  { value: 'published', label: 'Published', of: (paper) => (Number(paper.year) > 0 ? Number(paper.year) : null), says: (paper) => (paper.year ? String(paper.year) : '—') },
];

export const nookColumn = (value) => NOOK_COLUMNS.find((column) => column.value === value) ?? NOOK_COLUMNS[0];

// The columns a nook can show: when a paper was last read only where the
// nook says how its papers were read (the Mac's replica does not).
export const nookColumnsFor = (papers) => NOOK_COLUMNS.filter((column) => column.value !== 'read' || papers.some((paper) => paper.effort !== undefined));

export function nookCell(paper, value, now = Date.now()) {
  return nookColumn(value).says(paper, now);
}

// The nook's order under a column: the pinned first, then the latest of
// what the column says, a paper it says nothing of after those it does,
// and the newest in the nook first among equals.
export function byNookColumn(value) {
  const { of } = nookColumn(value);
  const added = NOOK_COLUMNS[0].of;
  return (a, b) => {
    const pins = Boolean(b.pinned) - Boolean(a.pinned);
    if (pins) return pins;
    const [x, y] = [of(a), of(b)];
    if (x !== y) {
      if (x == null) return 1;
      if (y == null) return -1;
      return y - x;
    }
    return (added(b) ?? 0) - (added(a) ?? 0);
  };
}

function storage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

export function rememberedNookColumn() {
  try { return nookColumn(storage()?.getItem(KEY)).value; } catch { return NOOK_COLUMNS[0].value; }
}

export function rememberNookColumn(value) {
  try {
    if (value === NOOK_COLUMNS[0].value) storage()?.removeItem(KEY);
    else storage()?.setItem(KEY, value);
  } catch { /* A private window may refuse storage; the choice lasts the visit. */ }
}
