import { sendUserPreferences } from '../../shared/api/userState.js';

// The last column of the nook's papers (NookDesk.jsx): one thing about
// each paper, chosen in the column's own head, which the papers are then
// listed by. When the paper came to the nook, or when the member last
// read it. The choice is the account's, kept in Papol's database with
// what else the user has answered or chosen (user_preferences): their
// nook says it (`column`), and a change goes there as it is made.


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

// The column a nook's papers are listed by as it opens: what the nook says.
export function nookColumnChosen(nook) {
  return nookColumn(nook?.column).value;
}

// Told to Papol at once, as a hint answered is (shared/featureStates.js).
export function rememberNookColumn(value) {
  void sendUserPreferences([{ name: 'nook.column', value: nookColumn(value).value, at: new Date().toISOString() }]).catch(() => {});
}
