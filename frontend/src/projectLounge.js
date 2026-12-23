// A project's lounge: what its members did in the project, a paper, a
// board or a thread to a row, newest first. Who joined is not news here:
// the members are named at the head of the page. Nothing is kept for
// it but the threads (routes/threads.ts): the rest is read off what the
// project already says (routes/projects.ts, projectOut), so a row is new
// exactly when the thing it is about is new to its reader.
//
// The rows are the Lounge's own shapes (Room.jsx draws both). The
// project's digs are read and posted in from this list, which is the only
// list of them the desk has; so that a paper much dug on is still one row,
// its digs are gathered under it (`digs`), and a card's under its board,
// to be unfolded there. A dig on nothing the project lists (a paper taken
// out of it, a board no longer shown) has no row to be under, and is not
// in the lounge.
import { fondnessOf } from './paperFormat.js';

const newest = (lines) => lines.reduce((at, line) => (line.at > at ? line.at : at), '');

// A dig's row: its words, what it is about, and everyone who wrote in
// it, its writer first. It is as late as the last thing written in it.
function digRow(dig) {
  const lines = [];
  if (dig.owner) lines.push({ user: dig.owner, did: 'dug', said: 'Wrote the dig', at: dig.created_at });
  for (const voice of dig.voices ?? []) {
    if (!lines.some((line) => line.user.uuid === voice.uuid)) lines.push({ user: voice, did: 'posted', said: 'Posted in the dig', at: voice.uuid === dig.last_post?.user?.uuid ? dig.last_post.created_at : dig.updated_at ?? dig.created_at });
  }
  return { kind: 'dig', key: `dig:${dig.uuid}`, at: dig.news_through ?? dig.last_post?.created_at ?? dig.created_at, is_new: Boolean(dig.is_new), news_through: dig.news_through, dig, lines };
}

// What was last written in a dig: its latest post, or its own words.
const said = (dig) => dig.last_post?.excerpt ?? dig.excerpt ?? dig.text ?? null;

// The digs gathered under a row, the latest written in first.
const gathered = (digs) => digs.map(digRow).sort((a, b) => b.at.localeCompare(a.at) || a.key.localeCompare(b.key));

// The digs a paper's brief shows (PaperBrief.jsx): those on the paper and
// those inside it, on its anchors, ink and clips. The lounge says their
// news under the paper's row.
export const digsInBrief = (project, sha256) => (project.digs ?? []).filter((dig) => dig.subject?.paper_sha256 === sha256);

// When a paper was last active in a project: when it was added, or the last
// thing written in a dig on it or inside it, as its row in the lounge is dated.
export const paperLastActive = (project, paper) => digsInBrief(project, paper.sha256)
  .map(digRow).reduce((at, row) => (row.at > at ? row.at : at), paper.added_at);

// The project's papers in the order of the date its Library shows: as they
// came, the latest added first, or the latest active first.
const papersByDate = (project, dateBy) => (dateBy !== 'active' ? project.papers
  : project.papers.map((paper) => [paperLastActive(project, paper), paper])
    .sort(([a], [b]) => b.localeCompare(a)).map(([, paper]) => paper));

// What else a Library lists its papers by, the most first: how many digs
// a paper has, or how fond its members are of it, as one (the mean its
// row says), a paper nobody said anything of after those somebody did.
const PAPER_ORDERS = {
  digs: (project, paper) => digsInBrief(project, paper.sha256).length,
  fondness: (project, paper) => fondnessOf(paper.users)?.mean ?? 0,
};
export const paperOrder = (value) => (Object.hasOwn(PAPER_ORDERS, value) ? value : 'date');

// The project's papers as its Library lists them: by the date it shows,
// or by `order`, and by that date among equals.
export function papersBy(project, dateBy, order = 'date') {
  const dated = papersByDate(project, dateBy);
  const of = PAPER_ORDERS[paperOrder(order)];
  if (!of) return dated;
  return dated.map((paper) => [of(project, paper), paper]).sort(([a], [b]) => b - a).map(([, paper]) => paper);
}

export function loungeRows(project) {
  const digs = project.digs ?? [];
  const papers = new Set((project.papers ?? []).map((paper) => paper.sha256));
  const boards = new Set((project.boards ?? []).map((board) => board.uuid));
  const home = (dig) => (dig.subject?.paper_sha256 && papers.has(dig.subject.paper_sha256) ? dig.subject.paper_sha256
    : dig.subject?.board_uuid && boards.has(dig.subject.board_uuid) ? `board:${dig.subject.board_uuid}` : null);
  const rows = [];

  for (const paper of project.papers ?? []) {
    const under = gathered(digs.filter((dig) => home(dig) === paper.sha256));
    // Who added it, then who dug on it: each dig is a line of its writer's.
    const lines = [
      { user: paper.added_by, did: 'added', at: paper.added_at },
      ...under.filter((row) => row.dig.owner).map((row) => ({
        user: row.dig.owner, did: 'dug', at: row.dig.created_at, words: row.dig.excerpt ?? row.dig.text ?? null,
        dig: { uuid: row.dig.uuid, page: row.dig.subject.page ?? null, on: row.dig.subject.annotation_kind ?? null, owner: row.dig.owner, post_count: row.dig.post_count },
      })),
    ].sort((a, b) => b.at.localeCompare(a.at));
    rows.push({
      kind: 'paper', key: paper.sha256, at: [paper.added_at, ...under.map((row) => row.at)].reduce((a, b) => (b > a ? b : a)),
      is_new: Boolean(paper.is_new) || under.some((row) => row.is_new),
      // The dig that leads the row, in the words last written there, when a
      // dig is the latest thing done with the paper.
      dig_line: under[0] && under[0].at >= paper.added_at ? { words: said(under[0].dig), dig: { uuid: under[0].dig.uuid } } : null,
      paper: { sha256: paper.sha256, title: paper.title, authors: paper.authors, journal: paper.journal, year: paper.year },
      in_my_nook: paper.in_my_nook, lines, digs: under,
    });
  }

  for (const board of project.boards ?? []) {
    const lines = [];
    if (board.owner) lines.push({ user: board.owner, did: 'made', said: 'Made the board', at: board.created_at });
    const card = board.latest_card;
    if (card?.added_by && card.added_at > board.created_at) lines.push({ user: card.added_by, did: 'carded', said: 'Added a card', at: card.added_at });
    const under = gathered(digs.filter((dig) => home(dig) === `board:${board.uuid}`));
    for (const row of under) {
      if (row.dig.owner) lines.push({ user: row.dig.owner, did: `dug:${row.dig.uuid}`, said: 'Dug on a card', at: row.dig.created_at });
    }
    if (!lines.length) continue;
    lines.sort((a, b) => b.at.localeCompare(a.at));
    rows.push({
      kind: 'board', key: `board:${board.uuid}`, at: [newest(lines), ...under.map((row) => row.at)].reduce((a, b) => (b > a ? b : a)),
      is_new: Boolean(board.is_new) || under.some((row) => row.is_new),
      dig_line: under[0] && under[0].at >= newest(lines) ? { words: said(under[0].dig), dig: { uuid: under[0].dig.uuid } } : null,
      board: { uuid: board.uuid, name: board.name, description: board.description, item_count: board.item_count }, lines, digs: under,
    });
  }


  rows.push(...(project.threads ?? []));
  return rows.sort((a, b) => b.at.localeCompare(a.at) || a.key.localeCompare(b.key));
}

// The project after a thread was started in its lounge: its newest row,
// at once, before the project is read again.
export function withStarted(project, thread) {
  const row = {
    kind: 'thread', key: `thread:${thread.uuid}`, at: thread.created_at, is_new: false, news_through: thread.created_at, thread, paper: thread.paper ?? null,
    lines: [{ user: thread.user, did: 'started', at: thread.created_at }],
  };
  return { ...project, threads: [row, ...(project.threads ?? []).filter((each) => each.thread.uuid !== thread.uuid)] };
}

// The project after one of its things was read up to `through`: its dot
// goes, unless more was done with it since.
export function withRead(project, kind, item, through) {
  const read = (id) => (x) => (id(x) === item && x.news_through <= through ? { ...x, is_new: false, ...(kind === 'dig' ? { unread: 0 } : {}) } : x);
  return {
    ...project,
    papers: kind === 'paper' ? project.papers.map(read((x) => x.sha256)) : project.papers,
    boards: kind === 'board' ? project.boards.map(read((x) => x.uuid)) : project.boards,
    digs: kind === 'dig' ? project.digs.map(read((x) => x.uuid)) : project.digs,
    threads: kind === 'thread' ? (project.threads ?? []).map(read((x) => x.thread.uuid)) : project.threads,
  };
}

// A project's rows as the member's own Lounge lists them, when they asked
// for that in the project's Manage (shows_in_lounge): its papers, boards
// and threads since the Lounge's month began, each saying which project
// it is from. A dig is said by
// its paper's or its board's row. Each unfolds where it is, as it does in
// the project's own lounge (Room.jsx, InProject).
export function inLounge(project, since = '') {
  return loungeRows(project)
    .filter((row) => ['paper', 'board', 'thread'].includes(row.kind) && row.at >= since)
    .map((row) => ({ ...row, key: `in:${project.uuid}:${row.key}`, project: { uuid: project.uuid, name: project.name, color: project.color ?? null } }));
}
