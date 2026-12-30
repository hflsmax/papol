// The email of the Lounge: to each user, as often as they chose in
// Preferences (every day to begin with, or every week, or never; the
// `lounge_activity` kind of src/emails.ts), what their friends did in the
// Lounge since the last: the papers friends added,
// their boards and projects, and the threads they started and replied
// in. A friend's dig is not in it (routes/room.ts isNews): it is read in
// the Lounge by whoever goes there. A run with nothing new sends nothing.
//
// A project its member lists in their Lounge (shows_in_lounge) is in the
// email as it is in the room: the papers its other members added, the
// boards they made and put cards on, and the threads of its lounge
// (projectRows), each saying which project it is from. A dig in it is
// not, as a friend's is not.
//
// Nothing is kept for it but a time. The email is made from the room's
// own rows (routes/room.ts `latest`), so it holds exactly what the
// Lounge would show its reader and nothing private can be in it. What is
// new is counted from the later of the last email (`lounge_mailed_at`)
// and the reader's last visit to the Lounge (`room_seen_at`): what they
// already read there is not sent after them. A user never yet written to
// is told of the last day, or the last week if they chose every week;
// nobody is told of more than a week.
//
// The daily cron trigger queues one job, which writes to those who chose
// every day; the weekly one, on Sunday evening, queues one for those who
// chose every week. A job writes to a chunk of users, in
// uuid order, and queues the next chunk after itself. Someone with no
// friends and no project listed in their Lounge has nothing in it and is
// passed over.
//
// The time is recorded once the batch is sent. A job that died between
// the two is taken up again and may say the same twice; the other order
// would lose it.

import type { User } from "../auth";
import { all, now, statement, type Row } from "../db";
import { frequencySql, type Frequency } from "../emails";
import { shortLinks } from "../linkPreview";
import { PERSON } from "../routes/friends";
import { excerpt } from "../routes/projects";
import { isNews, latest } from "../routes/room";
import { threadRows } from "../routes/threads";
import { userPublic } from "../routes/boards";
import { escape, linked, STYLE } from "./letter";
import { mailConfigured, sendEmails, type Mail } from "./mail";
import { siteUrl } from "./notifications";
import { enqueue, wake } from "./queue";

// An email of its own that comes at least as soon as this one does: what
// it says is left out here. One chosen weekly or never is not, so nobody
// waits a week for what the Lounge would have said today.
const SOON: Frequency[] = ["now", "daily"];

export const LOUNGE_NEWS = "lounge_news";

// Users to a job: each costs the room's queries, and one batch of mail.
const CHUNK = 20;
// Things to an email, and lines under one of them. The rest is counted.
const THINGS = 8;
const LINES = 4;

const DAY = 24 * 60 * 60 * 1000;
// Nobody is told of more than this, however long since the last email.
const FURTHEST = 7 * DAY;

type Person = { uuid: string; display_name: string };
type RoomRow = Awaited<ReturnType<typeof latest>>["rows"][number];

// One thing in the email: what it is, where it opens, and who did what.
export interface Item {
  // A word before the title, for what is not a paper.
  kind: "" | "Thread" | "Board" | "Project";
  title: string;
  // The project it is from, when it is from one the reader lists in
  // their Lounge and not from a friend.
  project?: string;
  // Under the title, quietly: the paper a thread came from, or a
  // project's description.
  about?: string;
  path: string;
  lines: { who: string; did: string; words?: string | null }[];
  // Lines there was no room for.
  more: number;
}

// The paper's name as its links carry it (shared/paperName.js).
const paperPath = (sha256: unknown) => `/paper/${String(sha256).slice(0, 32).toLowerCase()}`;
const name = (user: unknown) => String((user as Person).display_name);
const quoted = (words: unknown) => (typeof words === "string" && words.trim() ? excerpt(words) : null);
// A thread's words as its title: an address in them written short, as the
// Lounge's own row writes it, and before the line is cut to its length.
const titled = (words: unknown) => (typeof words === "string" && words.trim() ? excerpt(shortLinks(words)) : null);

// What the paper's line says its writer did, as the Lounge words it.
function didWith(line: Row, reader: string): string {
  const dig = line.dig as { page: number | null; owner: Person | null } | undefined;
  const place = dig?.page ? ` on page ${dig.page}` : "";
  if (line.did === "added") return "added it";
  if (line.did === "rated") return "rated it";
  if (line.did === "dug") return `dug${place}`;
  const whose = dig?.owner?.uuid === reader ? "your" : dig?.owner?.uuid === (line.user as Person).uuid ? "their" : dig?.owner ? `${name(dig.owner)}’s` : "a";
  return `posted in ${whose} dig${place}`;
}

// The room's new rows as the email's things, each with only what was
// done after `since` by someone other than the reader, oldest first
// under each as a conversation reads. Of the replies in one thread, or
// the posts in one dig, only the latest is in it.
//
// `told` says the reader is emailed on its own, at once or daily
// (emails.ts), about talk they are in: a reply in a thread they started
// or replied in, a post in a dig they wrote or posted in. Those lines
// are left out, so nothing is said twice.
export function itemsOf(rows: RoomRow[], reader: string, since: string, told: { thread_activity?: boolean } = {}): Item[] {
  const items: Item[] = [];
  // A project's row opens inside the project, and says which it is.
  let from: { uuid: string; name: string } | null = null;
  const put = (item: Omit<Item, "more">) => {
    if (!item.lines.length) return;
    items.push({
      ...item, lines: item.lines.slice(0, LINES), more: Math.max(0, item.lines.length - LINES),
      // A paper's row or a board's opens unfolded in the Lounge, where it
      // is news; a project's, inside the project.
      ...(from ? { project: from.name, path: `/project/${from.uuid}${item.path}` }
        : /^\/(paper|board)\//.test(item.path) ? { path: `/lounge${item.path}` } : {}),
    });
  };
  for (const row of rows) {
    if (!row.is_new) continue;
    from = row.kind === "project" ? null : (row as Row).project as typeof from ?? null;
    if (row.kind === "paper") {
      const paper = row.paper as Row;
      const said = (row.lines as Row[]).filter((line) => String(line.at) > since && isNews(line as { did: string })).reverse()
        .filter((line) => !(told.thread_activity && line.did === "posted" && (line.dig as { involved?: boolean } | undefined)?.involved))
        // Of the posts in one dig, only the latest.
        .filter((line, at, all_) => line.did !== "posted"
          || !all_.slice(at + 1).some((later) => later.did === "posted" && (later.dig as { uuid: string }).uuid === (line.dig as { uuid: string }).uuid));
      put({
        kind: "", title: String(paper.title || "Untitled paper"), path: paperPath(paper.sha256),
        lines: said.map((line) => ({ who: name(line.user), did: didWith(line, reader), words: quoted(line.words) })),
      });
    } else if (row.kind === "board") {
      const board = row.board as Row;
      // A friend's board is news once, when it is made; a project's says who made it and who put cards on it.
      const said = (row as Row).lines as Row[] | undefined;
      put({
        kind: "Board", title: String(board.name), path: `/board/${board.uuid}`,
        lines: said ? said.map((line) => ({ who: name(line.user), did: String(line.said) })) : [{ who: name(row.user), did: "made it" }],
      });
    } else if (row.kind === "project") {
      const project = row.project as Row;
      const said = (row.lines as Row[]).filter((line) => String(line.at) > since);
      // The project's own page, as the Lounge's row leads to: its desk to a
      // member, and to anyone else its door, where they ask to be let in.
      put({
        kind: "Project", title: String(project.name), path: `/project/${project.uuid}`,
        // What it is for, whole, as its keeper wrote it.
        ...(project.description ? { about: String(project.description) } : {}),
        lines: said.map((line) => ({ who: name(line.user), did: line.did === "started" ? "started it" : "joined it" })),
      });
    } else if (row.kind === "thread") {
      const thread = row.thread as Row & { replies: Row[]; files: Row[] };
      const paper = row.paper as Row | null;
      const files = thread.files ?? [];
      const carried = files.length === 0 ? "" : files.length === 1 ? String(files[0].name) : `${files.length} files`;
      const about = titled(thread.words) ?? (quoted(thread.excerpt) ? `“${quoted(thread.excerpt)}”` : carried || "A clip");
      const lines: Item["lines"] = [];
      if (!thread.is_mine && String(thread.created_at) > since) lines.push({ who: name(thread.user), did: "started it" });
      // In it: started it, replied in it, or set an emoji in it (tellThread).
      const reacted = (on: Row) => ((on.reactions ?? []) as { mine: boolean }[]).some((r) => r.mine);
      const involved = thread.is_mine || reacted(thread) || thread.replies.some((reply) => reply.is_mine || reacted(reply));
      // Of the new replies in it, only the latest.
      const reply = (told.thread_activity && involved ? [] : thread.replies).filter((one) => !one.is_mine && String(one.created_at) > since).at(-1);
      if (reply) lines.push({ who: name(reply.user), did: "replied", words: quoted(reply.body) });
      put({
        kind: "Thread", title: about, path: `/thread/${thread.uuid}`, lines,
        ...(paper ? { about: `${paper.title || "Untitled paper"}, page ${thread.page}` } : {}),
      });
    }
  }
  return items;
}

// The subject names nobody: who did what is in the email itself, and a
// friend's name is not shown on a lock screen or in a list of mail.
const SUBJECT = "New in the Lounge";

// One user's email, as text and as HTML. Names, titles and what was
// written are other people's words: escaped into the HTML, and never
// read as Markdown.
export function loungeMail(to: { email: string; display_name: string }, items: Item[], site: string): Mail {
  const base = site.replace(/\/$/, "");
  const shown = items.slice(0, THINGS);
  const left = items.length - shown.length;
  const intro = items.some((item) => item.project) ? "New in your Lounge:" : "New from your friends:";
  const rest = left > 0 ? `And ${left} more in the Lounge.` : "";
  // The HTML makes "profile" the link; plain text has only the address to give.
  const change = "Change your email preference in your";
  const said = (line: Item["lines"][number]) => `${line.who} ${line.did}${line.words ? `: “${line.words}”` : ""}`;
  // What a thing is and the project it is from, before its title: "Thread in Error dynamics".
  const label = (item: Item) => [item.kind, item.project ? `in ${item.project}` : ""].filter(Boolean).join(" ").replace(/^in /, "In ");
  const heading = (item: Item) => `${label(item) ? `${label(item)}: ` : ""}${item.title}`;
  const more = (item: Item) => (item.more > 0 ? `and ${item.more} more` : "");
  // A paper someone only added or rated is one sentence, "Ada added <title>.",
  // the title its link: [who, verb] for such a thing, and null for any other.
  const alone = (item: Item): [string, string] | null => {
    const [line] = item.lines;
    const verb = !item.kind && !item.about && item.lines.length === 1 && !item.more && /^(added|rated) it$/.exec(line.did)?.[1];
    return verb ? [line.who, verb] : null;
  };
  // "Ada added <title> to Error dynamics.": where it was added, for a project's.
  const where = (item: Item) => (item.project ? ` to ${item.project}` : "");
  const after = (line: Item["lines"][number]) => (line.words ? `: “${line.words}”` : ".");

  const body = [
    `Hi ${to.display_name},`, "", intro, "",
    ...shown.flatMap((item) => alone(item) ? [
      // Plain text has no link to hang on the title: the address is under it.
      `${alone(item)!.join(" ")} ${item.title}${where(item)}${after(item.lines[0])}`,
      `  ${base}${item.path}`, "",
    ] : [
      heading(item),
      ...(item.about ? [`  ${item.about}`] : []),
      ...item.lines.map((line) => `  ${said(line)}`),
      ...(more(item) ? [`  ${more(item)}`] : []),
      `  ${base}${item.path}`, "",
    ]),
    ...(rest ? [rest, ""] : []),
    `See more in the Lounge: ${base}/lounge`, "", "— Papol", "",
    `${change} profile: ${base}/profile`,
  ].join("\n");

  const link = (href: string, words: string) => `<a href="${escape(href)}" style="${STYLE.a}">${escape(words)}</a>`;
  const p = (inner: string, style = STYLE.p) => `<p style="${style}">${inner}</p>`;
  const quiet = "color:#555555;";
  const small = `${STYLE.p}font-size:13px;color:#666666;`;
  const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>`
    + `<body style="${STYLE.body}"><div style="${STYLE.sheet}">`
    + p(`Hi ${escape(to.display_name)},`) + p(escape(intro))
    + shown.map((item) => alone(item) ? p(
      `${escape(alone(item)!.join(" "))} ${link(`${base}${item.path}`, item.title)}${escape(where(item))}`
      + (item.lines[0].words ? `: <span style="${quiet}">“${linked(escape(item.lines[0].words), site)}”</span>` : ".")) : p(
      `${label(item) ? `<span style="${quiet}">${escape(label(item))}:</span> ` : ""}<strong>${link(`${base}${item.path}`, item.title)}</strong>`
      + (item.about ? `<br><span style="${quiet}">${linked(escape(item.about), site)}</span>` : "")
      + item.lines.map((line) => `<br>${escape(`${line.who} ${line.did}`)}${line.words ? `: <span style="${quiet}">“${linked(escape(line.words), site)}”</span>` : ""}`).join("")
      + (more(item) ? `<br><span style="${quiet}">${more(item)}</span>` : ""))).join("")
    + (rest ? p(escape(rest)) : "")
    + p(`See more in the ${link(`${base}/lounge`, "Lounge")}.`)
    + p("— Papol")
    + `<hr style="${STYLE.hr}">`
    + p(`${escape(change)} ${link(`${base}/profile`, "profile")}.`, small)
    + `</div></body></html>`;

  return { to: to.email, subject: SUBJECT, body, html };
}

// The time a user's news is counted from, at a run at `at`.
export function newsSince(user: Row, often: Frequency, at: number): string {
  const ago = (ms: number) => new Date(at - ms).toISOString();
  const last = typeof user.lounge_mailed_at === "string" ? user.lounge_mailed_at : ago(often === "weekly" ? 7 * DAY : DAY);
  const seen = typeof user.room_seen_at === "string" ? user.room_seen_at : "";
  return [last, seen, ago(FURTHEST)].reduce((a, b) => (a > b ? a : b));
}

// What was done since `since` in the projects a member lists in their
// Lounge, as rows of the room: a paper someone else added, a board
// someone else made or put cards on, and the threads of the project's
// lounge. Each names its project. What the member already read in the
// project itself (project_member_reads, and before any of those the
// project as they last saw it, which begins when they joined) is not
// sent after them; a project whose keeper has its lounge off lists
// nothing, and one with its boards off no board.
export async function projectRows(env: Env, me: User, since: string): Promise<RoomRow[]> {
  const listed = `FROM project_members m JOIN projects pr ON pr.uuid = m.project_uuid AND pr.deleted_at IS NULL AND pr.shows_lounge = 1`;
  const read = (kind: string, item: string) =>
    `max(?2, coalesce((SELECT r.seen_at FROM project_member_reads r WHERE r.member_uuid = m.uuid AND r.item_kind = '${kind}' AND r.item_uuid = ${item}), m.seen_at))`;
  const [projects, papers, boards] = (await env.DB.batch<Row>([
    statement(env.DB, `SELECT pr.uuid, pr.name, m.uuid AS member_uuid ${listed} WHERE m.user_uuid = ? AND m.shows_in_lounge = 1 ORDER BY m.joined_at`, me.uuid),
    statement(env.DB,
      `SELECT pr.uuid AS project_uuid, pp.paper_sha256, pp.added_at, p.title, ${PERSON}
       ${listed} JOIN project_papers pp ON pp.project_uuid = pr.uuid JOIN papers p ON p.sha256 = pp.paper_sha256 AND p.deleted_at IS NULL
       JOIN users u ON u.uuid = pp.added_by
       WHERE m.user_uuid = ?1 AND m.shows_in_lounge = 1 AND pp.added_by != ?1 AND pp.added_at > ${read("paper", "pp.paper_sha256")}`, me.uuid, since),
    // A board is made once and carded many times: a line for its making,
    // and one for each member who put cards on it since.
    statement(env.DB,
      `SELECT pr.uuid AS project_uuid, b.uuid AS board_uuid, b.name, 'Made' AS did, 1 AS n, b.created_at AS at, ${PERSON}
       ${listed} AND pr.shows_boards = 1 JOIN project_boards pb ON pb.project_uuid = pr.uuid JOIN boards b ON b.uuid = pb.board_uuid AND b.deleted_at IS NULL
       JOIN users u ON u.uuid = b.user_uuid
       WHERE m.user_uuid = ?1 AND m.shows_in_lounge = 1 AND b.user_uuid != ?1 AND b.created_at > ${read("board", "b.uuid")}
       UNION ALL
       SELECT pr.uuid, b.uuid, b.name, 'Carded', count(*), max(bi.created_at), ${PERSON}
       ${listed} AND pr.shows_boards = 1 JOIN project_boards pb ON pb.project_uuid = pr.uuid JOIN boards b ON b.uuid = pb.board_uuid AND b.deleted_at IS NULL
       JOIN board_items bi ON bi.board_uuid = b.uuid AND bi.deleted_at IS NULL AND NOT bi.staged JOIN users u ON u.uuid = bi.added_by
       WHERE m.user_uuid = ?1 AND m.shows_in_lounge = 1 AND bi.added_by != ?1 AND bi.created_at > ${read("board", "b.uuid")}
       GROUP BY pr.uuid, b.uuid, u.uuid
       ORDER BY at`, me.uuid, since),
  ])).map((r) => r.results);

  const rows: Row[] = [];
  const named = new Map(projects.map((p) => [String(p.uuid), { uuid: String(p.uuid), name: String(p.name) }]));
  for (const p of papers) {
    rows.push({
      kind: "paper", at: p.added_at, is_new: true, project: named.get(String(p.project_uuid)),
      paper: { sha256: p.paper_sha256, title: p.title }, lines: [{ user: userPublic(p), did: "added", at: p.added_at }],
    });
  }
  const carded = new Map<string, Row & { lines: Row[] }>();
  for (const b of boards) {
    const row = carded.get(String(b.board_uuid)) ?? {
      kind: "board", at: b.at, is_new: true, project: named.get(String(b.project_uuid)), board: { uuid: b.board_uuid, name: b.name }, lines: [],
    };
    row.lines.push({ user: userPublic(b), said: b.did === "Made" ? "made it" : Number(b.n) === 1 ? "added a card" : `added ${b.n} cards` });
    row.at = b.at;
    carded.set(String(b.board_uuid), row);
  }
  rows.push(...carded.values());
  for (const p of projects) {
    const threads = await threadRows(env, me, since, since, String(p.uuid), String(p.member_uuid));
    rows.push(...threads.map((row) => ({ ...row, project: named.get(String(p.uuid)) })));
  }
  return rows as RoomRow[];
}

// The cron trigger's part: one job, starting from the first user.
// `weekly` for the run that writes to those who chose every week.
export async function queueLoungeNews(env: Env, weekly: boolean): Promise<string> {
  const first = enqueue(env.DB, LOUNGE_NEWS, { weekly, after: "" });
  await first.statement.run();
  await wake(env, [first.uuid]);
  return first.uuid;
}

// A chunk of the users written to `often`, in uuid order after `after`,
// and the email each would be sent at `at`: none for one with nothing new.
// What the job sends, and what the admin page shows as yet to be sent
// (routes/admin.ts).
export async function loungeMails(env: Env, oftens: Frequency[], after: string, at: string) {
  const often = frequencySql("lounge_activity");
  const users = await all<User & { often: Frequency; talk: Frequency }>(env.DB,
    `SELECT users.*, ${often} AS often, ${frequencySql("thread_activity")} AS talk FROM users
     WHERE deleted_at IS NULL AND ${often} IN (${oftens.map(() => "?").join(",")}) AND uuid > ?
       AND (EXISTS (SELECT 1 FROM friendships f WHERE f.state = 'friends' AND (f.asker_uuid = users.uuid OR f.asked_uuid = users.uuid))
         OR EXISTS (SELECT 1 FROM project_members m WHERE m.user_uuid = users.uuid AND m.shows_in_lounge = 1))
     ORDER BY uuid LIMIT ?`, ...oftens, after, CHUNK);
  const site = (await siteUrl(env)).replace(/\/$/, "");

  const mails: { user: User & { often: Frequency }; since: string; mail: Mail }[] = [];
  for (const user of users) {
    const since = newsSince(user, user.often, Date.parse(at));
    // Friends' news and the projects' together, newest first, as the room lists them.
    const rows = [...(await latest(env, user, since)).rows, ...await projectRows(env, user, since)]
      .sort((a, b) => String(b.at).localeCompare(String(a.at)));
    const items = itemsOf(rows, user.uuid, since, { thread_activity: SOON.includes(user.talk) });
    if (items.length) mails.push({ user, since, mail: loungeMail(user, items, site) });
  }
  // The uuid to ask after for the next chunk, if there may be one.
  return { users, mails, next: users.length === CHUNK ? users[users.length - 1].uuid : null };
}

export async function loungeNewsJob(env: Env, payload: Row): Promise<Row> {
  // Nothing is recorded as said that could not be sent.
  if (!mailConfigured(env)) return { sent: false, skipped: "Email not configured" };
  const after = String(payload.after ?? "");
  const weekly = Boolean(payload.weekly);
  const at = now();
  const { users, mails: made, next: more } = await loungeMails(env, [weekly ? "weekly" : "daily"], after, at);
  const mails = made.map((one) => one.mail);
  if (mails.length) await sendEmails(env, mails);
  // Everyone looked at starts from here next time, written to or not.
  if (users.length) {
    await statement(env.DB, `UPDATE users SET lounge_mailed_at = ? WHERE uuid IN (${users.map(() => "?").join(",")})`, at, ...users.map((user) => user.uuid)).run();
  }

  if (more) {
    const next = enqueue(env.DB, LOUNGE_NEWS, { weekly, after: more });
    await next.statement.run();
    await wake(env, [next.uuid]);
  }
  return { sent: true, users: users.length, recipients: mails.length };
}
