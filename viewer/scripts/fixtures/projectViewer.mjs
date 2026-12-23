import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { HINTS_IN_STORAGE } from '../../../scripts/fixtures/hintsInStorage.mjs';

// The viewer, with a project on or none, as the real app renders it over a
// pretend server: a Vite server for the viewer that answers `/api/…` itself
// with one paper the reader keeps, the reader's own digs on it, one project
// holding it, and what three of its members left on the pages — and signs
// the tab in as one of them before the app loads. No account or Worker is needed. project-shots.mjs
// photographs it.

const ME = 'a1b2c3d4-0000-4000-8000-000000000001';
const ANA = 'a1b2c3d4-0000-4000-8000-000000000002';
const BEN = 'a1b2c3d4-0000-4000-8000-000000000003';
export const PROJECT = 'b1b2c3d4-0000-4000-8000-000000000010';
const OTHER = 'b1b2c3d4-0000-4000-8000-000000000011';
const DIG = 'e1b2c3d4-0000-4000-8000-000000000050';

const user = (uuid, display_name, affiliation) => ({ uuid, display_name, affiliation, avatar_path: null, email: null });
const me = user(ME, 'Dana Okafor', 'Leiden Observatory');
const ana = user(ANA, 'Ana Reyes', 'ESO');
const ben = user(BEN, 'Ben Hall', 'Leiden Observatory');

// Another paper stands in for the fixture's when a picture needs one (a
// paper with named rules, for telescope-shots.mjs): PAPOL_FIXTURE_PDF names it.
const pdfFile = process.env.PAPOL_FIXTURE_PDF || fileURLToPath(new URL('../../../frontend/scripts/fixtures/attention.pdf', import.meta.url));
const pdfBytes = readFileSync(pdfFile);
// PAPOL_FIXTURE_OCR names a scan's pages as a better eye read them (the
// file the Worker keeps beside a scanned PDF): the paper's better words are
// then ready when the viewer asks (scan-text-smoke.mjs).
const ocrBytes = process.env.PAPOL_FIXTURE_OCR ? readFileSync(process.env.PAPOL_FIXTURE_OCR) : null;
export const PAPER = 'f1'.repeat(32);
// The code of a share link to it.
export const SHARE = 'Fixture0Sh';

const hoursAgo = (h) => new Date(Date.now() - h * 3600e3).toISOString();
const daysAgo = (d) => hoursAgo(d * 24);

const paper = {
  sha256: PAPER, title: process.env.PAPOL_FIXTURE_TITLE || 'Attention Is All You Need', authors: '["A. Vaswani", "N. Shazeer", "N. Parmar"]',
  journal: process.env.PAPOL_FIXTURE_TITLE ? '' : 'NeurIPS', year: 2017, doi: null, file_path: `${PAPER}.pdf`, file_url: '/uploads/attention.pdf',
  copy_uuid: 'c0000000-0000-4000-8000-000000000001', shelf_uuid: 'ab000000-0000-4000-8000-000000000001', is_public: true,
  summary: null, thought: null, tags: [], also_read_by: [], sharable_uuid: null, created_at: daysAgo(30),
};

// A line of paint across a page: PDF-space fractions, y up. `at` is the
// line's height from the bottom, x from `from` to `to`.
const paint = (uuid, u, page, at, from, to, color, created) => ({
  uuid, kind: 'ink', page, group_uuid: null, created_at: created, user: u,
  body: { points: [{ x: from, y: at }, { x: to, y: at }], color, width: 0.021, opacity: 0.25, shape: 'flat' },
});
const anchor = (uuid, u, page, x, y, created) => ({
  uuid, kind: 'anchor', page, group_uuid: null, created_at: created, user: u, body: { anchor: { type: 'point', x, y } },
});
const id = (n) => `d1b2c3d4-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;

// The reader's own marks on page 1, as the paper opens alone.
const mine = [
  paint(id(1), me, 1, 0.612, 0.13, 0.87, '#d92b1f', daysAgo(2)),
  paint(id(2), me, 1, 0.596, 0.13, 0.62, '#d92b1f', daysAgo(2)),
  anchor(id(3), me, 1, 0.885, 0.604, daysAgo(2)),
  // A view of the abstract's opening, set in the blank head of the page.
  {
    uuid: id(12), kind: 'clip', page: 1, group_uuid: null, created_at: daysAgo(2), user: me,
    body: { source: { x: 0.24, y: 0.592, w: 0.54, h: 0.069 }, frame: { x: 0.32, y: 0.035, w: 0.36, h: 0.046 }, floating: false },
  },
];
// What the others left.
const theirs = [
  paint(id(4), ana, 1, 0.505, 0.13, 0.87, '#e0a020', daysAgo(1)),
  paint(id(5), ana, 1, 0.489, 0.13, 0.87, '#e0a020', daysAgo(1)),
  paint(id(6), ana, 1, 0.473, 0.13, 0.42, '#e0a020', daysAgo(1)),
  anchor(id(7), ana, 1, 0.885, 0.49, daysAgo(1)),
  paint(id(8), ben, 1, 0.352, 0.13, 0.87, '#1668dc', hoursAgo(6)),
  paint(id(9), ben, 1, 0.336, 0.13, 0.55, '#1668dc', hoursAgo(6)),
  anchor(id(10), ben, 1, 0.115, 0.35, hoursAgo(6)),
  anchor(id(11), ben, 2, 0.5, 0.6, hoursAgo(5)),
];

const digPosts = [
  { uuid: 'f0000000-0000-4000-8000-000000000010', user: ana, body: 'Is this still true at 8 heads? Their ablation in Table 3 says the gain flattens.', created_at: hoursAgo(20), edited_at: null, is_mine: false },
  { uuid: 'f0000000-0000-4000-8000-000000000011', user: me, body: 'It flattens for translation. For our loop the heads would be doing different work, so I would not read Table 3 as a ceiling.', created_at: hoursAgo(20), edited_at: null, is_mine: true },
  { uuid: 'f0000000-0000-4000-8000-000000000012', user: ana, body: 'Fair. Then the claim to test is whether the heads specialise at all on our data.', created_at: hoursAgo(3), edited_at: null, is_mine: false },
];
const digSubject = {
  key: `annotation:${id(7)}`, kind: 'annotation', annotation_uuid: id(7), paper_sha256: PAPER, paper_title: paper.title,
  annotation_kind: 'anchor', page: 1, user_uuid: ANA, by: 'Ana Reyes', label: 'On page 1',
};
const dig = {
  uuid: DIG, created_at: hoursAgo(20), updated_at: hoursAgo(3), project: { uuid: PROJECT, name: 'Adaptive optics control' },
  subject: digSubject, owner: ana, is_mine: false, text: digPosts[0].body, can_moderate: true, posts: digPosts.slice(1),
};
// Ben's dig on his own paint, the one a project's link lands on.
const INK_DIG = 'e1b2c3d4-0000-4000-8000-000000000051';
const inkDig = {
  uuid: INK_DIG, created_at: hoursAgo(6), updated_at: hoursAgo(2), project: dig.project,
  subject: { key: `annotation:${id(8)}`, kind: 'annotation', annotation_uuid: id(8), paper_sha256: PAPER, paper_title: paper.title, annotation_kind: 'ink', page: 1, user_uuid: BEN, by: 'Ben Hall', label: 'On page 1' },
  owner: ben, is_mine: false, text: '3.5 days on eight GPUs is the number to beat for our budget.', can_moderate: true,
  posts: [{ uuid: 'f0000000-0000-4000-8000-000000000013', user: me, body: 'We have two. Call it a week.', created_at: hoursAgo(2), edited_at: null, is_mine: true }],
};
// Ana's dig on the paper itself, which heads the margin; Ben has one too.
const PAPER_DIG = 'e1b2c3d4-0000-4000-8000-000000000052';
const paperSubject = { key: `paper:${PAPER}`, kind: 'paper', paper_sha256: PAPER, label: paper.title };
const paperDig = {
  uuid: PAPER_DIG, created_at: daysAgo(2), updated_at: daysAgo(1), project: dig.project, subject: paperSubject,
  owner: ana, is_mine: false, text: 'The parallelism argument carries the whole paper, and it is the part we can test on our own loop first.', can_moderate: true, posts: [],
};
const paperDigBen = {
  uuid: 'e1b2c3d4-0000-4000-8000-000000000053', created_at: daysAgo(1), updated_at: daysAgo(1), project: dig.project, subject: paperSubject,
  owner: ben, is_mine: false, text: 'Section 6 is where they admit the limits.', can_moderate: true, posts: [],
};

// The reader's own digs, with no project on: on their anchor, on their
// paint, and on the paper itself. Nobody else sees them.
const personal = (n, subject, text, created) => ({
  uuid: `e1b2c3d4-0000-4000-8000-0000000000${n}`, created_at: created, updated_at: created, project: null,
  subject, owner: me, is_mine: true, text, can_moderate: false, posts: [],
});
const annotationSubject = (a, label) => ({
  key: `annotation:${a.uuid}`, kind: 'annotation', annotation_uuid: a.uuid, paper_sha256: PAPER, paper_title: paper.title,
  annotation_kind: a.kind, page: a.page, user_uuid: ME, by: me.display_name, label,
});
const personalDigs = [
  personal(60, annotationSubject(mine[2], 'On page 1'), 'The whole argument in one sentence: attention alone, no recurrence, and it trains faster.', daysAgo(2)),
  personal(61, annotationSubject(mine[0], 'On page 1'), 'Check this against the timing we measured on the bench.', daysAgo(2)),
  personal(62, paperSubject, 'Read for the loop redesign. Section 3.2 is the part that matters.', daysAgo(3)),
];
// A friend's dig on their own paint, outside any project, as the paper's
// jacket lists it: the reader's pages carry none of that paint, and the dig
// says what it is on (`shows`, measured from the top of the page), which the
// viewer draws when the paper is opened from the dig (friend-ink-smoke.mjs).
export const FRIEND_DIG = 'e1b2c3d4-0000-4000-8000-000000000054';
export const FRIEND_INK = { page: 2, down: 0.288, from: 0.176, to: 0.824 };
const friendDig = {
  uuid: FRIEND_DIG, created_at: hoursAgo(9), updated_at: hoursAgo(9), project: null,
  subject: {
    key: `annotation:${id(20)}`, kind: 'annotation', annotation_uuid: id(20), paper_sha256: PAPER, paper_title: paper.title,
    annotation_kind: 'ink', page: FRIEND_INK.page, down: FRIEND_INK.down, user_uuid: ANA, by: 'Ana Reyes', label: `On page ${FRIEND_INK.page}`,
    shows: {
      page: FRIEND_INK.page, x: FRIEND_INK.from, y: FRIEND_INK.down - 0.008, w: FRIEND_INK.to - FRIEND_INK.from, h: 0.016,
      ink: [{ points: [[FRIEND_INK.from, FRIEND_INK.down], [FRIEND_INK.to, FRIEND_INK.down]], color: '#d92b1f', width: 0.016, opacity: 0.25, shape: 'flat' }],
    },
  },
  owner: ana, is_mine: false, text: 'typo?', can_moderate: false, posts: [],
};
// And their dig at an anchor of theirs, beside the same line: it says
// where the anchor stands (`point`, from the top), and covers nothing.
export const FRIEND_ANCHOR_DIG = 'e1b2c3d4-0000-4000-8000-000000000055';
export const FRIEND_ANCHOR = { page: 2, x: 0.853, down: 0.288 };
const friendAnchorDig = {
  uuid: FRIEND_ANCHOR_DIG, created_at: hoursAgo(8), updated_at: hoursAgo(8), project: null,
  subject: {
    key: `annotation:${id(21)}`, kind: 'annotation', annotation_uuid: id(21), paper_sha256: PAPER, paper_title: paper.title,
    annotation_kind: 'anchor', page: FRIEND_ANCHOR.page, down: FRIEND_ANCHOR.down, point: { x: FRIEND_ANCHOR.x, y: FRIEND_ANCHOR.down }, shows: null,
    user_uuid: ANA, by: 'Ana Reyes', label: `On page ${FRIEND_ANCHOR.page}`,
  },
  owner: ana, is_mine: false, text: 'Which latter?', can_moderate: false, posts: [],
};
const each = (d, isNew = false) => ({ uuid: d.uuid, owner: d.owner, created_at: d.created_at, is_new: isNew });
const personalPin = (d) => ({ uuid: d.uuid, mine: d.uuid, dig_count: 1, post_count: 0, unread: 0, is_new: false, voices: [me], lead: { owner: me, excerpt: d.text }, digs: [each(d)] });

const allDigs = [dig, inkDig, paperDig, paperDigBen, friendDig, friendAnchorDig, ...personalDigs];
// The digs the reader has read in the project, as Papol keeps them a
// member (`POST /projects/<uuid>/reads`): one read is news no longer,
// here or anywhere. `/dig-reads` says which.
const read = new Set();

const members = [
  { user: me, is_keeper: true, joined_at: daysAgo(20) },
  { user: ana, is_keeper: true, joined_at: daysAgo(19) },
  { user: ben, is_keeper: false, joined_at: daysAgo(12) },
];
const projects = [
  { uuid: PROJECT, name: 'Adaptive optics control', created_at: daysAgo(20), members, is_member: true, is_keeper: true, new_count: 0, has_paper: true },
  { uuid: OTHER, name: 'Reading group', created_at: daysAgo(60), members: [members[0]], is_member: true, is_keeper: false, new_count: 0, has_paper: true },
];

// What the pretend server says to each request the viewer makes.
let saved = 0;
// PAPOL_FIXTURE_NOT_KEPT=1: the paper is in the project but not in the
// reader's nook, as it is when another member added it: the nook's viewer
// route refuses it, and the reader has left nothing on it.
const NOT_KEPT = process.env.PAPOL_FIXTURE_NOT_KEPT === '1';
const REFUSED = Symbol('refused');
// PAPOL_FIXTURE_BARE=1: the reader keeps the paper and has left nothing on
// it, for a picture of the paper alone (term-shots.mjs).
const BARE = process.env.PAPOL_FIXTURE_BARE === '1';

function answer(method, path, search) {
  if (ocrBytes && method === 'POST' && path === `/papers/${PAPER.slice(0, 32)}/ocr`) return { status: 'ready', url: '/uploads/scan.ocr.json' };
  // PAPOL_FIXTURE_ADMIN=1: the reader is an admin, whom the gear offers
  // debug mode (debug-shots.mjs).
  if (path === '/auth/me') return { ...me, is_admin: process.env.PAPOL_FIXTURE_ADMIN === '1', email: 'dana@example.org' };
  // The reader's nook, for the papers an "@" offers where words are written.
  if (path === `/users/${ME}/nook` && method === 'GET') return { user: me, papers: [paper], project_papers: [], boards: [] };
  if (NOT_KEPT && path === `/viewer/${PAPER}`) return REFUSED;
  if (BARE && path === `/viewer/${PAPER}`) return { ...paper, anchors: [] };
  if (BARE && path === `/papers/${PAPER.slice(0, 32)}/annotations` && method === 'GET') return [];
  if (BARE && path === `/papers/${PAPER.slice(0, 32)}/digs`) return { digs: {}, paper_digs: null };
  // Someone's reading of the paper, handed over by link: the paper and
  // what they left on it (aid-shots.mjs).
  if (path === `/shared/${SHARE}`) {
    return { uuid: SHARE, kind: 'rich', created_at: daysAgo(1), user: ana, paper: { ...paper, file_url: paper.file_url ?? `/uploads/${PAPER}.pdf` }, annotations: BARE ? [] : mine };
  }
  if (path === `/shared/${SHARE}/nook`) return REFUSED;
  if (path === `/viewer/${PAPER}/lean`) {
    return { uuid: null, kind: 'lean', created_at: null, user: null, paper: { ...paper, file_url: paper.file_url ?? `/uploads/${PAPER}.pdf` }, annotations: [] };
  }
  if (NOT_KEPT && path === `/papers/${PAPER.slice(0, 32)}/annotations` && method === 'GET') return [];
  if (path === `/viewer/${PAPER}`) return { ...paper, anchors: mine.filter((a) => a.kind === 'anchor') };
  if (path === `/viewer/${PAPER}/info`) return { paper: { ...paper }, references_status: 'done' };
  // An anchor the reader drops is saved under a name of its own; each
  // later one (clips a scene keeps) under the next name.
  if (method === 'POST' && path === `/papers/${PAPER.slice(0, 32)}/annotations`) {
    return { uuid: id(90 + saved++), kind: 'anchor', page: 1, body: {}, created_at: daysAgo(0), updated_at: daysAgo(0), revision: 1 };
  }
  // The reader's personal digs on the paper, by annotation, and the one on
  // the paper itself.
  if (path === `/papers/${PAPER.slice(0, 32)}/digs`) {
    const on = (a) => personalDigs.find((d) => d.subject.key === `annotation:${a.uuid}`);
    return {
      digs: Object.fromEntries(mine.filter(on).map((a) => [a.uuid, personalPin(on(a))])),
      paper_digs: personalPin(personalDigs[2]),
    };
  }
  if (path === '/digs' && method === 'GET') {
    const key = search.get('subject');
    const on = personalDigs.filter((d) => d.subject.key === key);
    const [, uuid] = key.split(':');
    const about = mine.find((a) => a.uuid === uuid) ?? { uuid: id(90), kind: 'anchor', page: 1 };
    const subject = on[0]?.subject ?? (key.startsWith('paper:') ? paperSubject : annotationSubject(about, about.kind === 'ink' ? `On page ${about.page}` : `On page ${about.page}`));
    return { mine: on[0]?.uuid ?? null, digs: on.map(({ posts, ...d }) => ({ ...d, post_count: posts.length })), project: null, subject };
  }
  if (path === `/papers/${PAPER.slice(0, 32)}/annotations`) {
    const kind = search.get('kind');
    return mine.filter((a) => !kind || a.kind === kind);
  }
  if (path === '/shelves') return [
    { uuid: 'f1b2c3d4-0000-4000-8000-000000000001', name: 'Display', color: '#7ba26c', is_public: true, is_default: true, position: 0, paper_count: 12, board_count: 0 },
    { uuid: 'f1b2c3d4-0000-4000-8000-000000000002', name: 'Personal', color: '#2b4a6f', is_public: false, is_default: false, position: 1, paper_count: 4, board_count: 0 },
    { uuid: 'f1b2c3d4-0000-4000-8000-000000000003', name: 'Drafts to review', color: '#b5683a', is_public: false, is_default: false, position: 2, paper_count: 2, board_count: 0 },
    { uuid: 'f1b2c3d4-0000-4000-8000-000000000004', name: 'Reading group', color: '#8a5cb5', is_public: true, is_default: false, position: 3, paper_count: 7, board_count: 0 },
  ];
  // Something sent to the Lounge comes back as the reader's own thread.
  if (path === '/threads' && method === 'POST') {
    return { uuid: 'e2b2c3d4-0000-4000-8000-000000000070', user: me, is_mine: true, paper_sha256: PAPER, page: 1, y: 0.5, mark: null, box: null, excerpt: 'Sent from the viewer.', picture_url: null, words: null, created_at: hoursAgo(0), replies: [] };
  }
  if (path === '/boards') return [{ uuid: 'b0b2c3d4-0000-4000-8000-000000000001', name: 'Loop redesign' }, { uuid: 'b0b2c3d4-0000-4000-8000-000000000002', name: 'Reading notes' }];
  if (path === '/projects') return projects;
  if (path === `/projects/${PROJECT}/papers/${PAPER}/annotations`) {
    return {
      project: { uuid: PROJECT, name: 'Adaptive optics control', members },
      me: ME,
      // As the service answers since digs follow the shelf: of the others'
      // marks only ink is drawn; an anchor or clip with a dig on it comes as
      // a place alone.
      annotations: [...(NOT_KEPT ? [] : mine), ...theirs.filter((a) => a.kind === 'ink')],
      places: theirs.filter((a) => a.kind !== 'ink' && [id(7), id(8)].includes(a.uuid)),
      my_shelf: NOT_KEPT ? null : (process.env.PAPOL_FIXTURE_SHELF || 'public'),
      digs: {
        [id(7)]: { uuid: DIG, dig_count: 1, post_count: 1, unread: read.has(DIG) ? 0 : 1, is_new: !read.has(DIG), voices: [me, ana], lead: { owner: ana, excerpt: dig.text }, digs: [each(dig, !read.has(DIG))] },
        [id(8)]: { uuid: INK_DIG, dig_count: 1, post_count: 1, is_new: false, voices: [ben, me], lead: { owner: ben, excerpt: inkDig.text }, digs: [each(inkDig)] },
      },
      paper_digs: { uuid: PAPER_DIG, dig_count: 2, post_count: 0, is_new: false, voices: [ana, ben], lead: { owner: ana, excerpt: paperDig.text }, digs: [each(paperDig), each(paperDigBen)] },
    };
  }
  if (path === `/projects/${PROJECT}`) return { ...projects[0], boards: [], discussions: [], papers: [] };
  if (path === `/projects/${PROJECT}/digs`) {
    const key = search.get('subject');
    const on = allDigs.filter((d) => d.subject.key === key);
    if (on.length) return { mine: null, digs: on.map(({ posts, ...d }) => ({ ...d, post_count: posts.length })), project: dig.project, subject: on[0].subject };
    const [, uuid] = key.split(':');
    const about = [...mine, ...theirs].find((a) => a.uuid === uuid);
    const label = about?.kind === 'ink' ? `On page ${about.page}` : `On page ${about?.page}`;
    return { mine: null, digs: [], project: dig.project, subject: { key, kind: 'annotation', annotation_uuid: uuid, paper_sha256: PAPER, page: about?.page, annotation_kind: about?.kind, by: about?.user.display_name, label } };
  }
  // A post comes back in its dig, as the reader wrote it (the words stand in).
  const posting = method === 'POST' && allDigs.find((d) => path === `/digs/${d.uuid}/posts`);
  if (posting) return { ...posting, posts: [...posting.posts, { uuid: id(95), user: me, body: 'Posted from the box.', created_at: hoursAgo(0), edited_at: null, is_mine: true }] };
  const asked = allDigs.find((d) => path === `/digs/${d.uuid}`);
  if (asked) return asked;
  if (path.startsWith('/client-requirements') || path.startsWith('/compat')) return { ok: true };
  return method === 'GET' ? {} : { ok: true };
}

function viewerFixture(server) {
  server.middlewares.use('/uploads', (req, res) => {
    if (ocrBytes && req.url.split('?')[0].endsWith('.ocr.json')) {
      res.setHeader('Content-Type', 'application/json');
      res.end(ocrBytes);
      return;
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Length', pdfBytes.length);
    res.end(pdfBytes);
  });
  // A scan's words as a better eye read them (PAPOL_FIXTURE_OCR names the
  // kept JSON): asked for, they are ready.
  if (process.env.PAPOL_FIXTURE_OCR) {
    const words = readFileSync(process.env.PAPOL_FIXTURE_OCR);
    server.middlewares.use('/ocr-words.json', (req, res) => { res.setHeader('Content-Type', 'application/json'); res.end(words); });
    server.middlewares.use(`/api/papers/${PAPER.slice(0, 32)}/ocr`, (req, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ status: 'ready', url: '/ocr-words.json' }));
    });
  }
  // The paper's reading aids, kept and ready (PAPOL_FIXTURE_AIDS names
  // the JSON as the Worker keeps it): word glosses, context cards and
  // who each character is (aid-shots.mjs).
  // PAPOL_FIXTURE_AIDS=none: none kept yet, and the reader may have them prepared.
  // =off: none kept, and the admin has not chosen this reader or a project
  // that holds the paper. =nook: chosen, of a paper not in their nook.
  const NO_AIDS = {
    none: { status: 'none', can_prepare: true },
    off: { status: 'off' },
    nook: { status: 'none', can_prepare: false, why: 'Add this paper to your nook to prepare its reading aids.' },
  };
  if (NO_AIDS[process.env.PAPOL_FIXTURE_AIDS]) {
    server.middlewares.use(`/api/papers/${PAPER.slice(0, 32)}/aids`, (req, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(NO_AIDS[process.env.PAPOL_FIXTURE_AIDS]));
    });
  } else if (process.env.PAPOL_FIXTURE_AIDS) {
    const aids = readFileSync(process.env.PAPOL_FIXTURE_AIDS);
    server.middlewares.use('/reading-aids.json', (req, res) => { res.setHeader('Content-Type', 'application/json'); res.end(aids); });
    server.middlewares.use(`/api/papers/${PAPER.slice(0, 32)}/aids`, (req, res) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ status: 'ready', url: '/reading-aids.json' }));
    });
  }
  // Where the reader left each paper, as Papol keeps it: the change made
  // last wins.
  const places = new Map();
  server.middlewares.use('/api/reading-places', (req, res) => {
    const paper = req.url.split('?')[0].replace(/^\//, '');
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'GET') {
      res.end(JSON.stringify({ place: places.get(paper) ?? null }));
      return;
    }
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      const { changes = [] } = JSON.parse(body || '{}');
      let recorded = 0;
      for (const change of changes) {
        const kept = places.get(change.sha256);
        if (kept && Date.parse(change.at) <= Date.parse(kept.at)) continue;
        places.set(change.sha256, change);
        recorded += 1;
      }
      res.end(JSON.stringify({ recorded, skipped: changes.length - recorded }));
    });
  });
  // What looking a reference up answers (PAPOL_FIXTURE_WORKS names a JSON
  // of the works found, by the reference as printed): a work it holds is
  // found, and any other is answered as the Worker answers a reference no
  // index knows, with what is printed (cited-shots.mjs).
  if (process.env.PAPOL_FIXTURE_WORKS) {
    const works = JSON.parse(readFileSync(process.env.PAPOL_FIXTURE_WORKS, 'utf8'));
    server.middlewares.use(`/api/viewer-references/${PAPER}/resolve`, (req, res) => {
      let body = '';
      req.on('data', (chunk) => { body += chunk; });
      req.on('end', () => {
        const { key, index, raw } = JSON.parse(body || '{}');
        const work = works[raw] ?? null;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ uuid: `fixture-${key}`, key, index, raw, title: null, year: null, resolved_status: work ? 'ok' : 'bibliography', resolution: work ?? { title: raw, authors: [], year: null, venue: null, url: null, source: 'bibliography' }, papol_paper_sha256: null }));
      });
    });
  }
  // The terms the reader defined in the paper, as Papol keeps them: one a
  // term, defined again to point it elsewhere, removed one at a time.
  const terms = [];
  server.middlewares.use('/api', (req, res, next) => {
    const path = req.url.split('?')[0];
    const send = (body) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)); };
    if (path === `/papers/${PAPER.slice(0, 32)}/terms` && req.method === 'GET') return send({ terms });
    if (path === `/papers/${PAPER.slice(0, 32)}/terms` && req.method === 'POST') {
      let body = '';
      req.on('data', (chunk) => { body += chunk; });
      req.on('end', () => {
        const { term, label, page, box } = JSON.parse(body || '{}');
        const held = terms.find((t) => t.term.toLowerCase() === term.toLowerCase());
        const made = Object.assign(held ?? { uuid: `7e000000-0000-4000-8000-0000000000${String(terms.length).padStart(2, '0')}`, created_at: daysAgo(0) }, { term, label, page, box });
        if (!held) terms.push(made);
        send(made);
      });
      return undefined;
    }
    if (path.startsWith('/terms/') && req.method === 'DELETE') {
      const at = terms.findIndex((t) => t.uuid === path.slice('/terms/'.length));
      if (at >= 0) terms.splice(at, 1);
      return send({ message: 'Defined term removed' });
    }
    return next();
  });
  // A dig of the reader's own, started or reworded with no project on, is
  // kept as written and read back so (dig-away-smoke.mjs); `/dig-writes`
  // says what was kept, in order.
  const writes = [];
  server.middlewares.use('/api', (req, res, next) => {
    const path = req.url.split('?')[0];
    const send = (body) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(body)); };
    if (path === '/dig-writes') return send(writes);
    if (path === '/dig-reads') return send([...read]);
    if (req.method === 'POST' && path === `/projects/${PROJECT}/reads`) {
      let said = '';
      req.on('data', (chunk) => { said += chunk; });
      req.on('end', () => {
        const { kind, item, through } = JSON.parse(said || '{}');
        if (kind === 'dig') read.add(item);
        send({ kind, item, seen_at: through });
      });
      return undefined;
    }
    const reworded = req.method === 'PUT' && personalDigs.find((d) => path === `/digs/${d.uuid}`);
    if (!reworded && !(req.method === 'POST' && path === '/digs')) return next();
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      const { subject, text } = JSON.parse(body || '{}');
      writes.push({ method: req.method, subject: subject ?? reworded.subject.key, text });
      if (reworded) {
        Object.assign(reworded, { text, edited_at: hoursAgo(0) });
        return send(reworded);
      }
      const about = mine.find((a) => `annotation:${a.uuid}` === subject) ?? { uuid: subject.split(':')[1], kind: 'anchor', page: 1 };
      const made = personal(70 + writes.length, subject.startsWith('paper:') ? paperSubject : annotationSubject(about, `On page ${about.page}`), text, hoursAgo(0));
      personalDigs.push(made);
      allDigs.push(made);
      return send(made);
    });
    return undefined;
  });
  server.middlewares.use('/api', (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const body = answer(req.method, url.pathname, url.searchParams);
    res.setHeader('Content-Type', 'application/json');
    if (body === REFUSED) {
      res.statusCode = 403;
      res.end(JSON.stringify({ error: 'Add this paper to your nook first' }));
      return;
    }
    res.statusCode = body === null ? 404 : 200;
    res.end(JSON.stringify(body ?? { error: 'Not found' }));
  });
}

// The tab is the reader's before the app loads: a token where the app
// keeps it, and no Mac banner. Their hints are answered from the tab's
// storage (hintsInStorage.mjs).
const signIn = () => ({
  name: 'viewer-fixture-sign-in',
  transformIndexHtml: (html) => html.replace('<head>', `<head><script>
    localStorage.setItem('papol_token', 'fixture');
    localStorage.setItem('papol.macosDownloadBannerDismissed', '1');
    // The three lessons most pictures are not about, seen once as the tab
    // first opens: the app asks for hints as it opens and not again, so a
    // script cannot set them under an open page. One that is about a
    // lesson removes its key and opens the page again.
    if (!sessionStorage.getItem('fixture.lessons')) {
      sessionStorage.setItem('fixture.lessons', 'seen');
      localStorage.setItem('papol_learn_link_navigation', 'seen');
      localStorage.setItem('papol_learn_dark_pages', 'seen');
      localStorage.setItem('papol_learn_reading_aids', 'seen');
    }
    ${HINTS_IN_STORAGE}
  </script>`),
});

// A Vite server for the viewer with the project on it, not yet listening.
export function viewerServer() {
  return createServer({
    root: fileURLToPath(new URL('../..', import.meta.url)),
    // React as it ships (no development checks), for a measurement that asks.
    ...(process.env.PAPOL_FIXTURE_MODE ? { mode: process.env.PAPOL_FIXTURE_MODE } : {}),
    server: { host: '127.0.0.1', port: 0, proxy: {} },
    plugins: [signIn(), { name: 'viewer-fixture', configureServer: viewerFixture }],
  });
}
