// A project's lounge: what its members did in the project, a paper, a
// board, a dig, a member or a thread to a row, newest first. Nothing is kept for
// it but the threads (routes/threads.ts): the rest is read off what the
// project already says (routes/projects.ts, projectOut), so a row is new
// exactly when the thing it is about is new to its reader.
//
// The rows are the Lounge's own shapes (Room.jsx draws both). A dig is a
// row of its own here, as a thread is: the project's digs are read and
// posted in from this list, which is the only list of them the desk has.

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

export function loungeRows(project) {
  const rows = (project.digs ?? []).map(digRow);

  for (const paper of project.papers ?? []) {
    const lines = [{ user: paper.added_by, did: 'added', at: paper.added_at }];
    rows.push({
      kind: 'paper', key: paper.sha256, at: newest(lines), is_new: Boolean(paper.is_new),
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
