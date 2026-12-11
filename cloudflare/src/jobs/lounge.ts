// The email of the Lounge: to each user, as often as they chose in
// Preferences (every day to begin with, or every week, or never; the
// `lounge_activity` kind of src/emails.ts), what their friends did in the
// Lounge since the last: the papers friends added,
// their boards and projects, and the threads they started and replied
// in. A friend's dig is not in it (routes/room.ts isNews): it is read in
// the Lounge by whoever goes there. A run with nothing new sends nothing.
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
// uuid order, and queues the next chunk after itself. Someone with no friends has no Lounge and is passed over.
//
// The time is recorded once the batch is sent. A job that died between
// the two is taken up again and may say the same twice; the other order
// would lose it.

import type { User } from "../auth";
import { all, now, statement, type Row } from "../db";
import { frequencySql, type Frequency } from "../emails";
import { shortLinks } from "../linkPreview";
import { excerpt } from "../routes/projects";
import { isNews, latest } from "../routes/room";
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
  // Under the title, quietly: the paper a thread came from.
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
// under each as a conversation reads.
//
// `told` says the reader is emailed on its own, at once or daily
// (emails.ts), about talk they are in: a reply in a thread they started
// or replied in, a post in a dig they wrote or posted in. Those lines
// are left out, so nothing is said twice.
export function itemsOf(rows: RoomRow[], reader: string, since: string, told: { thread_activity?: boolean } = {}): Item[] {
  const items: Item[] = [];
  const put = (item: Omit<Item, "more">) => {
    if (!item.lines.length) return;
    items.push({ ...item, lines: item.lines.slice(0, LINES), more: Math.max(0, item.lines.length - LINES) });
  };
  for (const row of rows) {
    if (!row.is_new) continue;
    if (row.kind === "paper") {
      const paper = row.paper as Row;
      const said = (row.lines as Row[]).filter((line) => String(line.at) > since && isNews(line as { did: string })).reverse()
        .filter((line) => !(told.thread_activity && line.did === "posted" && (line.dig as { involved?: boolean } | undefined)?.involved));
      put({
        kind: "", title: String(paper.title || "Untitled paper"), path: paperPath(paper.sha256),
        lines: said.map((line) => ({ who: name(line.user), did: didWith(line, reader), words: quoted(line.words) })),
      });
    } else if (row.kind === "board") {
      const board = row.board as Row;
      put({ kind: "Board", title: String(board.name), path: `/board/${board.uuid}`, lines: [{ who: name(row.user), did: "made it" }] });
    } else if (row.kind === "project") {
      const project = row.project as Row;
      const said = (row.lines as Row[]).filter((line) => String(line.at) > since);
      // The project's own page, as the Lounge's row leads to: its desk to a
      // member, and to anyone else its door, where they ask to be let in.
      put({
        kind: "Project", title: String(project.name), path: `/project/${project.uuid}`,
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
      for (const reply of told.thread_activity && involved ? [] : thread.replies) {
        if (!reply.is_mine && String(reply.created_at) > since) lines.push({ who: name(reply.user), did: "replied", words: quoted(reply.body) });
      }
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
  const intro = "Here’s what your friends have been up to in the Lounge:";
  const rest = left > 0 ? `And ${left} more in the Lounge.` : "";
  // The HTML makes "profile" the link; plain text has only the address to give.
  const change = "Change your email preference in your";
  const said = (line: Item["lines"][number]) => `${line.who} ${line.did}${line.words ? `: “${line.words}”` : ""}`;
  const heading = (item: Item) => `${item.kind ? `${item.kind}: ` : ""}${item.title}`;
  const more = (item: Item) => (item.more > 0 ? `and ${item.more} more` : "");
  // A paper someone only added or rated is one sentence, "Ada added <title>.",
  // the title its link: [who, verb] for such a thing, and null for any other.
  const alone = (item: Item): [string, string] | null => {
    const [line] = item.lines;
    const verb = !item.kind && !item.about && item.lines.length === 1 && !item.more && /^(added|rated) it$/.exec(line.did)?.[1];
    return verb ? [line.who, verb] : null;
  };
  const after = (line: Item["lines"][number]) => (line.words ? `: “${line.words}”` : ".");

  const body = [
    `Hi ${to.display_name},`, "", intro, "",
    ...shown.flatMap((item) => alone(item) ? [
      // Plain text has no link to hang on the title: the address is under it.
      `${alone(item)!.join(" ")} ${item.title}${after(item.lines[0])}`,
      `  ${base}${item.path}`, "",
    ] : [
      heading(item),
      ...(item.about ? [`  ${item.about}`] : []),
      ...item.lines.map((line) => `  ${said(line)}`),
      ...(more(item) ? [`  ${more(item)}`] : []),
      `  ${base}${item.path}`, "",
    ]),
    ...(rest ? [rest, ""] : []),
    `Catch up in the Lounge: ${base}/lounge`, "", "— Papol", "",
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
      `${escape(alone(item)!.join(" "))} ${link(`${base}${item.path}`, item.title)}`
      + (item.lines[0].words ? `: <span style="${quiet}">“${linked(escape(item.lines[0].words), site)}”</span>` : ".")) : p(
      `${item.kind ? `<span style="${quiet}">${item.kind}:</span> ` : ""}<strong>${link(`${base}${item.path}`, item.title)}</strong>`
      + (item.about ? `<br><span style="${quiet}">${linked(escape(item.about), site)}</span>` : "")
      + item.lines.map((line) => `<br>${escape(`${line.who} ${line.did}`)}${line.words ? `: <span style="${quiet}">“${linked(escape(line.words), site)}”</span>` : ""}`).join("")
      + (more(item) ? `<br><span style="${quiet}">${more(item)}</span>` : ""))).join("")
    + (rest ? p(escape(rest)) : "")
    + p(`Catch up in the ${link(`${base}/lounge`, "Lounge")}.`)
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
       AND EXISTS (SELECT 1 FROM friendships f WHERE f.state = 'friends' AND (f.asker_uuid = users.uuid OR f.asked_uuid = users.uuid))
     ORDER BY uuid LIMIT ?`, ...oftens, after, CHUNK);
  const site = (await siteUrl(env)).replace(/\/$/, "");

  const mails: { user: User & { often: Frequency }; since: string; mail: Mail }[] = [];
  for (const user of users) {
    const since = newsSince(user, user.often, Date.parse(at));
    const items = itemsOf((await latest(env, user, since)).rows, user.uuid, since,
      { thread_activity: SOON.includes(user.talk) });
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
