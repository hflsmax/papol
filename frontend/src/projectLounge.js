// A project's lounge: what its members did in the project, a paper, a
// board, a member or a thread to a row, newest first. Nothing is kept for
// it but the threads (routes/threads.ts): the rest is read off what the
// project already says (routes/projects.ts, projectOut), so a row is new
// exactly when the thing it is about wears a dot in its own tab.
//
// The rows are the Lounge's own shapes (Room.jsx draws both), so a
// paper's row gathers who added it and who dug on it, as a friend's does
// there.

const newest = (lines) => lines.reduce((at, line) => (line.at > at ? line.at : at), '');

// Who dug on a paper and who last posted in that dig, as lines of the
// paper's row.
function digLines(dig) {
  if (!dig.owner) return [];
  const about = { uuid: dig.uuid, page: dig.subject.page ?? null, on: dig.subject.annotation_kind ?? null, owner: dig.owner, post_count: dig.post_count };
  const lines = [{ user: dig.owner, did: 'dug', at: dig.created_at, words: dig.excerpt, dig: about }];
  const last = dig.last_post;
  if (dig.post_count > 0 && last?.user) {
    lines.push({ user: last.user, did: 'posted', at: last.created_at, words: last.excerpt, dig: { uuid: dig.uuid, page: about.page, on: about.on, owner: dig.owner } });
  }
  return lines;
}

export function loungeRows(project) {
  const digs = project.digs ?? [];
  const rows = [];

  for (const paper of project.papers ?? []) {
    const about = digs.filter((dig) => dig.subject?.paper_sha256 === paper.sha256);
    const lines = [
      { user: paper.added_by, did: 'added', at: paper.added_at },
      ...about.flatMap(digLines),
    ].sort((a, b) => b.at.localeCompare(a.at));
    rows.push({
      kind: 'paper', key: paper.sha256, at: newest(lines), is_new: Boolean(paper.is_new) || about.some((dig) => dig.is_new),
      paper: { sha256: paper.sha256, title: paper.title, authors: paper.authors, journal: paper.journal, year: paper.year }, lines,
    });
  }

  for (const board of project.boards ?? []) {
    const lines = [];
    if (board.owner) lines.push({ user: board.owner, did: 'made', said: 'Made the board', at: board.created_at });
    const card = board.latest_card;
    if (card?.added_by && card.added_at > board.created_at) lines.push({ user: card.added_by, did: 'carded', said: 'Added a card', at: card.added_at });
    if (!lines.length) continue;
    lines.sort((a, b) => b.at.localeCompare(a.at));
    rows.push({
      kind: 'board', key: `board:${board.uuid}`, at: newest(lines), is_new: Boolean(board.is_new),
      board: { uuid: board.uuid, name: board.name, description: board.description, item_count: board.item_count }, lines,
    });
  }

  // Whoever was there when the project began started it; the rest joined.
  for (const member of project.members ?? []) {
    if (!member.joined_at) continue;
    rows.push({
      kind: 'member', key: `member:${member.user.uuid}`, at: member.joined_at, is_new: false,
      user: member.user, did: member.joined_at === project.created_at ? 'started' : 'joined',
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
