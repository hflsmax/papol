import { sendUserPreferences } from '../../shared/api/userState.js';

// The last column of the nook's papers (NookDesk.jsx): one thing about
// each paper, chosen in the column's own head, which the papers are then
// listed by. When the paper last saw activity (it came to the nook or
// the member read it, whichever is later), when it came, or when the
// member last read it. The choice is the account's, kept in Papol's database with
// what else the user has answered or chosen (user_preferences): their
// nook says it (`column`), and a change goes there as it is made.


const time = (at) => {
  const ms = typeof at === 'number' ? at : Date.parse(at ?? '');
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
const added = (paper) => time(paper.created_at);
const read = (paper) => time(paper.effort?.last_at);
// The later of a paper's coming to the nook and its last reading.
const active = (paper) => {
  const at = [added(paper), read(paper)].filter((ms) => ms != null);
  return at.length ? Math.max(...at) : null;
};

// The first is the one a nook opens on where nothing was chosen.
export const NOOK_COLUMNS = [
  { value: 'activity', label: 'Last activity', of: active, says: (paper, now) => day(active(paper), now) ?? '' },
  { value: 'added', label: 'Added', of: added, says: (paper, now) => day(paper.created_at, now) ?? '' },
  { value: 'read', label: 'Last read', of: read, says: (paper, now) => day(paper.effort?.last_at, now) ?? '—' },
];

export const nookColumn = (value) => NOOK_COLUMNS.find((column) => column.value === value) ?? NOOK_COLUMNS[0];

// The columns a nook can show: what turns on a paper's reading only where
// the nook says how its papers were read (the Mac's replica does not).
export const nookColumnsFor = (papers) => NOOK_COLUMNS.filter((column) => column.value === 'added' || papers.some((paper) => paper.effort !== undefined));

export function nookCell(paper, value, now = Date.now()) {
  return nookColumn(value).says(paper, now);
}

// The nook's order under a column: the pinned first, then the latest of
// what the column says, a paper it says nothing of after those it does,
// and the newest in the nook first among equals.
export function byNookColumn(value) {
  const { of } = nookColumn(value);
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

// The column a nook's papers are listed by as it opens: what the nook
// says, or the last activity.
export function nookColumnChosen(nook) {
  return nookColumn(nook?.column).value;
}

// Told to Papol at once, as a hint answered is (shared/featureStates.js).
export function rememberNookColumn(value) {
  void sendUserPreferences([{ name: 'nook.column', value: nookColumn(value).value, at: new Date().toISOString() }]).catch(() => {});
}
