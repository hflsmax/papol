import test from 'node:test';
import assert from 'node:assert/strict';
import { digsInBrief, inLounge, loungeRows, withRead, withStarted } from './projectLounge.js';

const dana = { uuid: 'u-dana', display_name: 'Dana Okafor' };
const ana = { uuid: 'u-ana', display_name: 'Ana Reyes' };
const ben = { uuid: 'u-ben', display_name: 'Ben Hall' };
const day = (n) => `2026-12-0${n}T10:00:00.000Z`;

const project = {
  uuid: 'p', created_at: day(1),
  members: [{ user: dana, joined_at: day(1) }, { user: ana, joined_at: day(2) }],
  papers: [
    { sha256: 'a'.repeat(64), title: 'Error dynamics', authors: '[]', journal: null, year: 2024, added_by: dana, added_at: day(2), is_new: false },
    { sha256: 'b'.repeat(64), title: 'Wavefront control', authors: '[]', journal: null, year: 2025, added_by: ana, added_at: day(3), is_new: true },
  ],
  digs: [
    {
      uuid: 'd1', owner: ana, created_at: day(4), excerpt: 'The loop delay is half ours.', is_new: true, post_count: 1, news_through: day(5), voices: [ana, ben],
      subject: { kind: 'annotation', paper_sha256: 'a'.repeat(64), page: 4 },
      last_post: { user: ben, excerpt: 'Agreed.', created_at: day(5) },
    },
    { uuid: 'd2', owner: dana, created_at: day(3), excerpt: 'On a card.', is_new: false, post_count: 0, news_through: day(3), voices: [dana], subject: { kind: 'card', board_uuid: 'b1' }, last_post: { user: dana, excerpt: 'On a card.', created_at: day(3) } },
  ],
  boards: [
    { uuid: 'b1', name: 'Plan', description: null, item_count: 3, owner: dana, created_at: day(2), is_new: false, latest_card: { added_by: ana, added_at: day(6) } },
    { uuid: 'b2', name: 'Empty', description: null, item_count: 0, owner: dana, created_at: day(1), is_new: false, latest_card: null },
  ],
  threads: [
    { kind: 'thread', key: 'thread:t1', at: day(7), is_new: true, news_through: day(7), thread: { uuid: 't1', replies: [] }, paper: null, lines: [{ user: ana, did: 'started', at: day(7) }] },
  ],
};

test("a project's lounge lists its threads, papers and boards, newest first, and not who joined", () => {
  const rows = loungeRows(project);
  assert.deepEqual(rows.map((row) => row.key), [
    'thread:t1', 'board:b1', 'a'.repeat(64), 'b'.repeat(64), 'board:b2',
  ]);
});

test("a paper's digs are gathered under its row, and a card's under its board", () => {
  const rows = loungeRows(project);
  const paper = rows.find((row) => row.key === 'a'.repeat(64));
  assert.deepEqual(paper.digs.map((row) => row.key), ['dig:d1']);
  assert.deepEqual(paper.digs[0].lines.map((line) => [line.user.uuid, line.said, line.at]), [
    ['u-ana', 'Wrote the dig', day(4)], ['u-ben', 'Posted in the dig', day(5)],
  ]);
  // The row is as late, and as new, as what was last written under it.
  assert.equal(paper.at, day(5));
  assert.equal(paper.is_new, true);
  // The dig is the latest thing done with the paper, so it leads the row, in the words last written in it.
  assert.deepEqual(paper.dig_line, { words: 'Agreed.', dig: { uuid: 'd1' } });
  // A paper nobody dug on is its own row; so is a board whose latest is a card, not its dig.
  assert.equal(rows.find((row) => row.key === 'b'.repeat(64)).dig_line, null);
  assert.equal(rows.find((row) => row.key === 'board:b1').dig_line, null);
  assert.deepEqual(paper.lines.map((line) => [line.user.uuid, line.did]), [['u-ana', 'dug'], ['u-dana', 'added']]);
  assert.deepEqual(paper.lines[0].dig, { uuid: 'd1', page: 4, on: null, owner: ana, post_count: 1 });
  assert.deepEqual(rows.find((row) => row.key === 'b'.repeat(64)).digs, []);
  assert.deepEqual(rows.find((row) => row.key === 'board:b1').digs.map((row) => row.key), ['dig:d2']);
  // No dig is a row of its own while its paper or board has one.
  assert.equal(rows.some((row) => row.kind === 'dig'), false);
});

test('a dig on nothing the project lists is not in the lounge', () => {
  const rows = loungeRows({ ...project, boards: [] });
  assert.equal(rows.some((row) => row.kind === 'dig'), false);
  assert.equal(rows.some((row) => row.digs?.some((each) => each.dig.uuid === 'd2')), false);
});

test('a board says who made it and who last added a card', () => {
  const rows = loungeRows(project);
  const plan = rows.find((row) => row.key === 'board:b1');
  assert.deepEqual(plan.lines.map((line) => [line.user.uuid, line.said]), [['u-ana', 'Added a card'], ['u-dana', 'Dug on a card'], ['u-dana', 'Made the board']]);
  assert.deepEqual(rows.find((row) => row.key === 'board:b2').lines.map((line) => line.said), ['Made the board']);
});

test('a project with nothing in it yet has no rows', () => {
  assert.deepEqual(loungeRows({ created_at: day(1), members: [{ user: dana, joined_at: day(1) }] }).map((row) => row.key), []);
});

test('a thread just started leads the lounge, once', () => {
  const thread = { uuid: 't2', user: dana, created_at: day(8), replies: [] };
  const next = withStarted(withStarted(project, thread), thread);
  assert.deepEqual(next.threads.map((row) => row.key), ['thread:t2', 'thread:t1']);
  assert.equal(loungeRows(next)[0].key, 'thread:t2');
  assert.equal(next.threads[0].is_new, false);
});

test("a project listed in the member's Lounge gives its papers, boards and threads since the month began, each naming it", () => {
  const rows = inLounge({ ...project, name: 'Error dynamics' }, day(2));
  assert.ok(rows.length > 0);
  assert.ok(rows.every((row) => ['paper', 'board', 'thread'].includes(row.kind)));
  assert.ok(rows.every((row) => row.at >= day(2) && row.key.startsWith('in:p:')));
  assert.deepEqual(rows[0].project, { uuid: 'p', name: 'Error dynamics', color: null });
  assert.equal(inLounge(project, day(9)).length, 0);
});

test("a paper's brief shows the digs on it and inside it, whose news its row in the lounge says", () => {
  const paper = 'a'.repeat(64);
  const on = { uuid: 'd3', owner: ben, created_at: day(6), is_new: true, news_through: day(6), voices: [ben], subject: { kind: 'paper', key: `paper:${paper}`, paper_sha256: paper } };
  const held = { ...project, digs: [...project.digs, on] };
  assert.deepEqual(digsInBrief(held, paper).map((dig) => dig.uuid), ['d1', 'd3']);
  assert.deepEqual(digsInBrief(held, 'b'.repeat(64)), []);
  // Read, as the page marks them once the brief is open, the row is news no longer.
  const row = (from) => loungeRows(from).find((each) => each.key === paper);
  assert.equal(row(held).is_new, true);
  const shown = new Set(digsInBrief(held, paper).map((dig) => dig.uuid));
  assert.equal(row({ ...held, digs: held.digs.map((dig) => (shown.has(dig.uuid) ? { ...dig, is_new: false } : dig)) }).is_new, false);
});

test('a paper was last active when it was added or when a dig on it was last written in', async () => {
  const { paperLastActive } = await import('./projectLounge.js');
  const paper = { sha256: 'aa', added_at: '2026-01-02T00:00:00Z' };
  const on = (extra) => ({ uuid: 'd1', subject: { paper_sha256: 'aa' }, created_at: '2026-01-03T00:00:00Z', ...extra });
  assert.equal(paperLastActive({ digs: [] }, paper), paper.added_at);
  assert.equal(paperLastActive({ digs: [on({})] }, paper), '2026-01-03T00:00:00Z');
  assert.equal(paperLastActive({ digs: [on({ last_post: { created_at: '2026-01-05T00:00:00Z' } })] }, paper), '2026-01-05T00:00:00Z');
  assert.equal(paperLastActive({ digs: [{ ...on({}), subject: { paper_sha256: 'bb' } }] }, paper), paper.added_at);
});

test('papers are listed by last active, the latest first, when that is the date shown', async () => {
  const { papersBy } = await import('./projectLounge.js');
  const papers = [
    { sha256: 'cc', added_at: '2026-01-04T00:00:00Z' },
    { sha256: 'bb', added_at: '2026-01-03T00:00:00Z' },
    { sha256: 'aa', added_at: '2026-01-02T00:00:00Z' },
  ];
  const project = { papers, digs: [{ uuid: 'd1', subject: { paper_sha256: 'aa' }, created_at: '2026-01-02T12:00:00Z', last_post: { created_at: '2026-01-06T00:00:00Z' } }] };
  assert.deepEqual(papersBy(project, 'active').map((paper) => paper.sha256), ['aa', 'cc', 'bb']);
  assert.deepEqual(papersBy(project, 'added').map((paper) => paper.sha256), ['cc', 'bb', 'aa']);
  assert.deepEqual(papers.map((paper) => paper.sha256), ['cc', 'bb', 'aa']);
});

test('papers are listed by their digs or their fondness, the most first, and by the date among equals', async () => {
  const { paperOrder, papersBy } = await import('./projectLounge.js');
  const said = (...levels) => levels.map((fondness, i) => ({ user: { uuid: `u${i}` }, fondness }));
  const papers = [
    { sha256: 'dd', added_at: '2026-01-05T00:00:00Z', users: said(3) },
    { sha256: 'cc', added_at: '2026-01-04T00:00:00Z', users: said(5, 4) },
    { sha256: 'bb', added_at: '2026-01-03T00:00:00Z', users: said(null) },
    { sha256: 'aa', added_at: '2026-01-02T00:00:00Z', users: said(5, 2, 2) },
  ];
  const dig = (uuid, sha256) => ({ uuid, subject: { paper_sha256: sha256 }, created_at: '2026-01-02T12:00:00Z' });
  const project = { papers, digs: [dig('d1', 'aa'), dig('d2', 'aa'), dig('d3', 'bb')] };
  const listed = (order) => papersBy(project, 'added', order).map((paper) => paper.sha256);
  assert.deepEqual(listed('digs'), ['aa', 'bb', 'dd', 'cc']);
  assert.deepEqual(listed('fondness'), ['cc', 'dd', 'aa', 'bb']);
  assert.deepEqual(listed('date'), ['dd', 'cc', 'bb', 'aa']);
  assert.deepEqual(listed('nonsense'), listed('date'));
  assert.equal(paperOrder('fondness'), 'fondness');
  assert.equal(paperOrder(null), 'date');
  assert.deepEqual(papers.map((paper) => paper.sha256), ['dd', 'cc', 'bb', 'aa']);
});

test('something read loses its dot, unless more was done with it since', () => {
  const project = {
    papers: [{ sha256: 'aa', is_new: true, news_through: '2026-01-02' }, { sha256: 'bb', is_new: true, news_through: '2026-01-02' }],
    boards: [{ uuid: 'b1', is_new: true, news_through: '2026-01-02' }],
    digs: [{ uuid: 'd1', is_new: true, unread: 2, news_through: '2026-01-05' }],
    threads: [{ thread: { uuid: 't1' }, is_new: true, news_through: '2026-01-02' }],
  };
  const paper = withRead(project, 'paper', 'aa', '2026-01-02');
  assert.deepEqual(paper.papers.map((each) => each.is_new), [false, true]);
  assert.equal(paper.boards, project.boards);
  assert.equal(withRead(project, 'board', 'b1', '2026-01-03').boards[0].is_new, false);
  assert.equal(withRead(project, 'thread', 't1', '2026-01-02').threads[0].is_new, false);
  // More was written in the dig after what was read.
  assert.equal(withRead(project, 'dig', 'd1', '2026-01-04').digs[0].is_new, true);
  assert.deepEqual(withRead(project, 'dig', 'd1', '2026-01-05').digs[0], { uuid: 'd1', is_new: false, unread: 0, news_through: '2026-01-05' });
});
