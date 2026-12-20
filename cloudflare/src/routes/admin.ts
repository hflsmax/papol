// The admin pages: every report, the emails sent and announcements to
// send, the tables as they are, and one raw statement at a time. What the database is made of is asked of the
// database, not of a model held beside it.

import limits from "../../../config/app_limits.json";
import { all, batch, insert, newUuid, now, one, statement, type Row } from "../db";
import { chosenSql, frequencyOf, isChosenKind } from "../emails";
import { json, readJson, refuse, type Router } from "../http";
import { HELD_SEEN, nextRun } from "../jobs/digests";
import { loungeMails } from "../jobs/lounge";
import { mailConfigured, sentEmail, sentEmails, type SentEmail } from "../jobs/mail";
import { queueAnnouncement } from "../jobs/notifications";
import { wake } from "../jobs/queue";
import { configured as aidsConfigured } from "../papers/aids";
import { SERVICES } from "../usage";
import * as validate from "../validate";
import { audienceOf, feedbackOut, requireAdmin } from "./inbox";

const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const RETURNS_ROWS = /^\s*(select|with|pragma|explain|values)\b/i;

interface Column { name: string; type: string; pk: number }

// The tables this schema declares. SQLite's own and D1's bookkeeping
// tables are not part of Papol.
async function tableNames(db: D1Database): Promise<string[]> {
  const rows = await all<{ name: string }>(db,
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' AND name != 'd1_migrations' ORDER BY name");
  return rows.map((r) => r.name);
}

async function columnsOf(db: D1Database, table: string): Promise<Column[]> {
  if (!NAME.test(table) || !(await tableNames(db)).includes(table)) refuse(404, "Table not found");
  return all<Column>(db, `PRAGMA table_info("${table}")`);
}

function singleKey(columns: Column[]): Column {
  const keys = columns.filter((c) => c.pk > 0);
  if (keys.length !== 1) refuse(400, "Table has no single-column primary key");
  return keys[0];
}

// A value typed into the admin UI, as the column's affinity would store
// it. Nothing typed is null; a number typed for a numeric column is a
// number; a date stays the ISO string every date here is.
function coerce(column: Column, value: unknown): unknown {
  if (value === null || value === "") return null;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value !== "string") return value;
  const affinity = column.type.toUpperCase();
  if (/INT|BOOL/.test(affinity)) {
    const n = Number(value);
    if (!Number.isInteger(n)) refuse(400, `Invalid value for ${column.name}`);
    return n;
  }
  if (/REAL|FLOA|DOUB|NUM|DEC/.test(affinity)) {
    const n = Number(value);
    if (Number.isNaN(n)) refuse(400, `Invalid value for ${column.name}`);
    return n;
  }
  return value;
}

// Emails sent within this long of each other, to the same subject from
// the same sender, are one send: an announcement's copies, one per
// recipient, arrive in Resend's record seconds apart.
const SEND_WINDOW_MS = 10 * 60 * 1000;

export interface Send {
  subject: string;
  from: string;
  sent_at: string;
  emails: { id: string; to: string; status: string | null }[];
}

// Resend's record, newest first, gathered into sends.
export function groupSends(emails: SentEmail[]): Send[] {
  const sends: Send[] = [];
  const time = (at: string) => Date.parse(at.replace(" ", "T").replace(/\+00$/, "Z"));
  for (const email of emails) {
    const last = sends[sends.length - 1];
    const copy = { id: email.id, to: email.to.join(", "), status: email.last_event };
    if (last && last.subject === email.subject && last.from === email.from && time(last.sent_at) - time(email.created_at) <= SEND_WINDOW_MS) {
      last.emails.push(copy);
      last.sent_at = email.created_at;
    } else {
      sends.push({ subject: email.subject, from: email.from, sent_at: email.created_at, emails: [copy] });
    }
  }
  return sends;
}

// The email Papol has yet to send: what is held for the day's or the
// week's email (jobs/digests.ts), each with the run it goes with. A held
// email goes with the run its user's choice names, asked now as the job
// will ask it then. One that will not go is left out: its user has since
// seen it in Papol, or chose never to be sent it, and the next run only
// lets it go. An email sent as it happens is not here either: it is in
// the queue for seconds. The Lounge's email is not held: it is made when
// it is sent, and is listed by pendingLoungeEmails below.
export interface PendingEmail {
  id: string;
  to: string;
  name: string | null;
  // The kind of email (src/emails.ts).
  kind: string;
  subject: string;
  body: string;
  // The email as a mail app shows it, where it has a form of its own.
  html?: string;
  // When it was held, or, of the Lounge's, when its news is counted from.
  since: string;
  // The run it waits for.
  state: "daily" | "weekly";
  // When that run is.
  at: string;
}

export async function pendingEmails(db: D1Database, from = new Date()): Promise<{ emails: PendingEmail[] }> {
  const iso = (at: unknown) => new Date(/(Z|[+-]\d\d:?\d\d)$/.test(String(at)) ? String(at) : `${String(at).replace(" ", "T")}Z`).toISOString();
  const held = await all<Row>(db, `SELECT h.uuid, h.kind, h.subject, h.body, h.created_at, u.email, u.display_name, ${HELD_SEEN} AS seen,
      (${chosenSql("h.user_uuid", "h.kind")}) AS chosen
    FROM email_held h JOIN users u ON u.uuid = h.user_uuid AND u.deleted_at IS NULL ORDER BY h.created_at, h.uuid LIMIT ?`, limits.counts.admin_table_rows);
  const daily = nextRun(false, from), weekly = nextRun(true, from);
  const emails: PendingEmail[] = [];
  for (const mail of held) {
    const kind = String(mail.kind);
    const often = isChosenKind(kind) ? frequencyOf(mail.chosen ? { [kind]: String(mail.chosen) } : {}, kind) : "never";
    if (mail.seen || often === "never") continue;
    // What its user now wants as it happens goes with whichever run is next.
    const state = often === "now" ? (daily < weekly ? "daily" : "weekly") : often;
    emails.push({
      id: String(mail.uuid), to: String(mail.email), name: mail.display_name ? String(mail.display_name) : null, kind,
      subject: String(mail.subject), body: String(mail.body), since: iso(mail.created_at), state,
      at: (state === "daily" ? daily : weekly).toISOString(),
    });
  }
  emails.sort((a, b) => a.at.localeCompare(b.at) || a.since.localeCompare(b.since));
  return { emails };
}

// The Lounge's email (jobs/lounge.ts) as it would be were its run now: to
// each user who chose it daily or weekly and has something new, what the
// job would send them. It is made as the job makes it, a chunk of users
// to a request as there is a chunk to a job, so the page asks again from
// `next` until there is none. Until the run, more may gather in one, and
// one whose user opens the Lounge first is not sent.
export async function pendingLoungeEmails(env: Env, after: string, from = new Date()): Promise<{ emails: PendingEmail[]; next: string | null }> {
  const { mails, next } = await loungeMails(env, ["daily", "weekly"], after, from.toISOString());
  return {
    next,
    emails: mails.map(({ user, since, mail }) => ({
      id: `lounge:${user.uuid}`, to: user.email, name: user.display_name, kind: "lounge_activity",
      subject: mail.subject, body: mail.body, html: mail.html, since,
      state: user.often === "weekly" ? "weekly" as const : "daily" as const, at: nextRun(user.often === "weekly", from).toISOString(),
    })),
  };
}

// Who has been using Papol lately, and who has just come: the open
// accounts last seen within a window, most recent first, and the ones made
// within another, newest first, each with what they have made. Seen is the
// latest of a signed-in request (auth_tokens.last_used_at, written at most
// once a minute) and the end of a stretch of reading (activity).
const USER_ROWS = 100;
const DAYS_MAX = 365;

function days(value: string | null, fallback: number): number {
  if (value === null || value === "") return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > DAYS_MAX) refuse(400, `Days must be a whole number from 1 to ${DAYS_MAX}`);
  return n;
}

// Every date here is written one way (migration 0074), so the dates are
// compared as they are, with a day counted back from now in the same form.
//
// Each table is gone through once, grouped by user, and the lists are put
// together here. Asked of the database user by user, the same page went
// through every session and every span of reading three times over, and
// then through each listed user's spans twice more.
const seconds = (at: unknown): string | null => (at ? `${new Date(String(at)).toISOString().slice(0, 19)}Z` : null);

export async function recentUsers(db: D1Database, activeDays: number, newDays: number) {
  const ago = (daysBack: number) => new Date(Date.now() - daysBack * 24 * 60 * 60 * 1000).toISOString();
  const activeSince = ago(activeDays), newSince = ago(newDays);
  const by = (sql: string, ...binds: unknown[]) => statement(db, sql, ...binds);
  const [users, sessions, read, lately, papers, digs, anchors, friends, projects] = (await db.batch<Row>([
    by("SELECT uuid, display_name, email, affiliation, avatar_path, is_admin, created_at FROM users WHERE deleted_at IS NULL"),
    by("SELECT user_uuid, platform, last_used_at FROM auth_tokens WHERE last_used_at IS NOT NULL"),
    // A paper's sum is kept (activity_totals); a user's is the sum of theirs.
    by("SELECT user_uuid, sum(seconds) AS n, max(last_at) AS at FROM activity_totals GROUP BY user_uuid"),
    // Only the spans begun within the window are read, user by user.
    by(`SELECT u.uuid AS user_uuid, sum(r.seconds) AS n FROM users u JOIN activity r ON r.user_uuid = u.uuid AND r.started_at >= ?
        WHERE u.deleted_at IS NULL GROUP BY u.uuid`, activeSince),
    by("SELECT user_uuid, count(*) AS n FROM copies WHERE deleted_at IS NULL AND kept GROUP BY user_uuid"),
    by("SELECT user_uuid, count(*) AS n FROM digs GROUP BY user_uuid"),
    by("SELECT user_uuid, count(*) AS n FROM annotations WHERE kind = 'anchor' AND deleted_at IS NULL GROUP BY user_uuid"),
    by("SELECT asker_uuid, asked_uuid FROM friendships WHERE state = 'friends'"),
    by("SELECT m.user_uuid, count(*) AS n FROM project_members m JOIN projects p ON p.uuid = m.project_uuid AND p.deleted_at IS NULL GROUP BY m.user_uuid"),
  ])).map((r) => r.results);
  const counted = (rows: Row[]) => new Map(rows.map((r) => [r.user_uuid as string, Number(r.n)]));
  const [readOf, latelyOf, papersOf, digsOf, anchorsOf, projectsOf] = [read, lately, papers, digs, anchors, projects].map(counted);
  const friendsOf = new Map<string, number>();
  for (const f of friends) for (const who of [f.asker_uuid, f.asked_uuid] as string[]) friendsOf.set(who, (friendsOf.get(who) ?? 0) + 1);
  // Seen: the latest of a signed-in request and the end of a stretch of
  // reading; the platform is that of the session used last.
  const seen = new Map<string, string>(), platform = new Map<string, { at: string; platform: unknown }>();
  const later = (uuid: string, at: string) => { if (at > (seen.get(uuid) ?? "")) seen.set(uuid, at); };
  for (const r of read) later(r.user_uuid as string, String(r.at));
  for (const t of sessions) {
    const uuid = t.user_uuid as string, at = String(t.last_used_at);
    later(uuid, at);
    if (at > (platform.get(uuid)?.at ?? "")) platform.set(uuid, { at, platform: t.platform });
  }
  const out = (u: Row) => {
    const uuid = u.uuid as string;
    return {
      uuid, display_name: u.display_name, email: u.email, affiliation: u.affiliation, avatar_path: u.avatar_path, is_admin: Boolean(u.is_admin),
      created_at: seconds(u.created_at), last_active_at: seconds(seen.get(uuid)), platform: platform.get(uuid)?.platform ?? null,
      papers: papersOf.get(uuid) ?? 0, digs: digsOf.get(uuid) ?? 0, anchors: anchorsOf.get(uuid) ?? 0,
      reading_recent_seconds: latelyOf.get(uuid) ?? 0, reading_seconds: readOf.get(uuid) ?? 0,
      friends: friendsOf.get(uuid) ?? 0, projects: projectsOf.get(uuid) ?? 0,
    };
  };
  const newestFirst = (at: (u: Row) => string) => (a: Row, b: Row) => (at(a) < at(b) ? 1 : at(a) > at(b) ? -1 : String(a.uuid) < String(b.uuid) ? -1 : 1);
  const seenAt = (u: Row) => seen.get(u.uuid as string) ?? "", madeAt = (u: Row) => String(u.created_at ?? "");
  const active = users.filter((u) => seenAt(u) >= activeSince).sort(newestFirst(seenAt));
  const joined = users.filter((u) => madeAt(u) >= newSince).sort(newestFirst(madeAt));
  return {
    active_days: activeDays, new_days: newDays,
    total_users: users.length, active_count: active.length, new_count: joined.length,
    active: active.slice(0, USER_ROWS).map(out), new: joined.slice(0, USER_ROWS).map(out),
  };
}

// What Papol asked of the services outside it within a window, by who
// caused it (usage.ts): every service with whether it is set up, the
// window's sums by service and by what was asked, and each user's share,
// the dearest first, then the busiest. `user` is null for what was
// nobody's: a reader not signed in, and Papol's own work.
const USAGE_SUMS = `sum(a.calls) AS calls, sum(a.failures) AS failures, sum(a.throttled) AS throttled, sum(a.units) AS units,
    sum(a.input_tokens) AS input_tokens, sum(a.output_tokens) AS output_tokens, sum(a.cost_micros) AS cost_micros`;

export async function usageReport(env: Env, windowDays: number) {
  // The window is whole UTC days, today among them.
  const since = new Date(Date.now() - (windowDays - 1) * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  const [totals, shares, first] = await Promise.all([
    all<Row>(env.DB, `SELECT a.service, a.operation, ${USAGE_SUMS} FROM api_usage a WHERE a.day >= ? GROUP BY a.service, a.operation ORDER BY a.service, a.operation`, since),
    all<Row>(env.DB, `SELECT a.user_uuid, u.display_name, u.email, u.affiliation, u.is_admin, u.deleted_at, a.service, a.operation, ${USAGE_SUMS}
      FROM api_usage a LEFT JOIN users u ON u.uuid = a.user_uuid WHERE a.day >= ?
      GROUP BY a.user_uuid, a.service, a.operation ORDER BY a.user_uuid, a.service, a.operation`, since),
    one<{ day: string | null }>(env.DB, "SELECT min(day) AS day FROM api_usage"),
  ]);
  const users = new Map<string, { user: Row | null; cost_micros: number; calls: number; usage: Row[] }>();
  for (const { user_uuid: uuid, display_name, email, affiliation, is_admin, deleted_at, ...usage } of shares) {
    const key = String(uuid ?? "");
    let entry = users.get(key);
    if (!entry) {
      entry = { user: key ? { uuid: key, display_name: display_name ?? "A removed user", email: email ?? null, affiliation: affiliation ?? null, is_admin: Boolean(is_admin), closed: Boolean(deleted_at) } : null, cost_micros: 0, calls: 0, usage: [] };
      users.set(key, entry);
    }
    entry.usage.push(usage);
    entry.cost_micros += Number(usage.cost_micros);
    entry.calls += Number(usage.calls);
  }
  return {
    days: windowDays, since, counted_since: first?.day ?? null,
    services: SERVICES.map(({ secrets, ...service }) => ({ ...service, configured: secrets.every((name) => Boolean(env[name])) })),
    totals,
    users: [...users.values()].sort((a, b) => b.cost_micros - a.cost_micros || b.calls - a.calls),
  };
}

// Who the admin chose to have reading aids prepared (papers/aids.ts,
// mayPrepare): the open accounts chosen, by name, and every project there
// is, the chosen ones first, each with its keeper and how much it holds.
// An admin prepares aids without being chosen, and is not listed for it.
export async function aidsChoices(env: Env) {
  const [people, projects] = await Promise.all([
    all<Row>(env.DB, `SELECT uuid, display_name, email, affiliation, avatar_path FROM users
      WHERE deleted_at IS NULL AND can_prepare_aids = 1 ORDER BY display_name COLLATE NOCASE, email, uuid`),
    all<Row>(env.DB, `SELECT p.uuid, p.name, p.can_prepare_aids, p.aids_auto,
        (SELECT u.display_name FROM project_members k JOIN users u ON u.uuid = k.user_uuid WHERE k.project_uuid = p.uuid AND k.is_keeper = 1) AS keeper,
        (SELECT count(*) FROM project_members m WHERE m.project_uuid = p.uuid) AS members,
        (SELECT count(*) FROM project_papers pp WHERE pp.project_uuid = p.uuid) AS papers
      FROM projects p WHERE p.deleted_at IS NULL ORDER BY p.can_prepare_aids DESC, p.name COLLATE NOCASE, p.uuid`),
  ]);
  return {
    configured: aidsConfigured(env),
    people,
    projects: projects.map(({ can_prepare_aids: chosen, aids_auto: auto, ...project }) => ({ ...project, can_prepare_aids: Boolean(chosen), aids_auto: Boolean(chosen && auto) })),
  };
}

// Choose a person, or take the choice back. `where` keeps it to what is
// still there: an open account.
async function choosePersonForAids(request: Request, env: Env, uuid: string): Promise<Response> {
  await requireAdmin(request, env);
  const data = await readJson<{ can_prepare_aids?: unknown }>(request);
  const check = validate.checking();
  const chosen = check.boolean("can_prepare_aids", data.can_prepare_aids);
  check.done();
  const result = await env.DB.prepare("UPDATE users SET can_prepare_aids = ? WHERE uuid = ? AND deleted_at IS NULL").bind(chosen ? 1 : 0, uuid).run();
  if (!result.meta.changes) refuse(404, "User not found");
  return json({ uuid, can_prepare_aids: Boolean(chosen) });
}

// Choose a project or take the choice back (`can_prepare_aids`), or say
// of a chosen one whether a paper put in it has its aids prepared unasked
// (`aids_auto`, migration 0085). Only a chosen project asks: taken off
// the list, it stops asking, and chosen again it starts out not asking.
async function chooseProjectForAids(request: Request, env: Env, uuid: string): Promise<Response> {
  await requireAdmin(request, env);
  const data = await readJson<{ can_prepare_aids?: unknown; aids_auto?: unknown }>(request);
  const check = validate.checking();
  const chosen = data.can_prepare_aids === undefined ? null : check.boolean("can_prepare_aids", data.can_prepare_aids);
  const auto = data.aids_auto === undefined ? null : check.boolean("aids_auto", data.aids_auto);
  if (data.can_prepare_aids === undefined && data.aids_auto === undefined) check.fail("can_prepare_aids or aids_auto is required");
  check.done();
  const project = await one<{ can_prepare_aids: number; aids_auto: number }>(env.DB, "SELECT can_prepare_aids, aids_auto FROM projects WHERE uuid = ? AND deleted_at IS NULL", uuid);
  if (!project) refuse(404, "Project not found");
  const isChosen = chosen ?? Boolean(project.can_prepare_aids);
  if (auto && !isChosen) refuse(409, "Choose the project to have aids prepared first");
  const asks = isChosen && (auto ?? (Boolean(project.can_prepare_aids) && Boolean(project.aids_auto)));
  await env.DB.prepare("UPDATE projects SET can_prepare_aids = ?, aids_auto = ? WHERE uuid = ?").bind(isChosen ? 1 : 0, asks ? 1 : 0, uuid).run();
  return json({ uuid, can_prepare_aids: isChosen, aids_auto: asks });
}

export function adminRoutes(router: Router) {
  // Who may have reading aids prepared, and the lists the admin keeps of them.
  router.on("GET", "/api/admin/aids", async ({ request, env }) => {
    await requireAdmin(request, env);
    return json(await aidsChoices(env));
  });

  router.on("PUT", "/api/admin/aids/users/:uuid", ({ request, env, params }) => choosePersonForAids(request, env, params.uuid));

  router.on("PUT", "/api/admin/aids/projects/:uuid", ({ request, env, params }) => chooseProjectForAids(request, env, params.uuid));

  // What was asked of the paid and the rate-limited services, by user.
  router.on("GET", "/api/admin/usage", async ({ request, env, url }) => {
    await requireAdmin(request, env);
    return json(await usageReport(env, days(url.searchParams.get("days"), 30)));
  });

  // The users seen lately and the users new lately, with their numbers.
  router.on("GET", "/api/admin/users", async ({ request, env, url }) => {
    await requireAdmin(request, env);
    return json(await recentUsers(env.DB, days(url.searchParams.get("active_days"), 7), days(url.searchParams.get("new_days"), 30)));
  });

  // Email an announcement to every open account, to the ones picked, or,
  // as a test, to the admin alone. One job sends every copy.
  router.on("POST", "/api/admin/announcements", async ({ request, env }) => {
    const admin = await requireAdmin(request, env);
    const data = await readJson<Row>(request);
    const check = validate.checking();
    const subject = check.string("subject", data.subject, { min: 1, max: limits.text.announcement_subject });
    const body = check.string("body", data.body, { min: 1, max: limits.text.announcement_body });
    const test = check.boolean("test", data.test ?? false);
    if (data.user_uuids !== undefined && data.user_uuids !== null && (!Array.isArray(data.user_uuids) || !data.user_uuids.length)) check.fail("user_uuids must name at least one user");
    check.done();
    if (!subject!.trim() || !body!.trim()) refuse(400, "An announcement needs a subject and a body");
    const audience = test ? [] : await audienceOf(env, data.user_uuids);
    const to = test ? [admin.email] : audience.map((r) => r.email);
    const job = queueAnnouncement(env.DB, to, subject!.trim(), body!.trim());
    // What is sent is kept, for its readers to find in Papol (GET
    // /api/announcements): everyone's when it went to every open account,
    // else the picked accounts'. A test is the admin's alone, and not kept.
    const kept = { uuid: newUuid(), subject: subject!.trim(), body: body!.trim(), to_everyone: Array.isArray(data.user_uuids) ? 0 : 1, sent_at: now() };
    await batch(env.DB, [
      job.statement,
      ...(test ? [] : [
        insert(env.DB, "announcements", kept),
        ...(kept.to_everyone ? [] : audience.map((r) => insert(env.DB, "announcement_recipients", { user_uuid: r.uuid, announcement_uuid: kept.uuid }))),
      ]),
    ]);
    await wake(env, [job.uuid]);
    return json({ job: job.uuid, recipient_count: to.length });
  });

  // Every email Papol has sent — announcements, digests, feedback — as
  // Resend recorded it, gathered into sends.
  router.on("GET", "/api/admin/emails", async ({ request, env }) => {
    await requireAdmin(request, env);
    if (!mailConfigured(env)) return json({ configured: false, from: null, sends: [] });
    return json({ configured: true, from: env.EMAIL_FROM, sends: groupSends(await sentEmails(env)) });
  });

  // What is yet to be sent. Asked of the database alone, so it answers
  // with no email API configured too. Declared before the route below,
  // which would take "pending" for an email's id.
  router.on("GET", "/api/admin/emails/pending", async ({ request, env }) => {
    await requireAdmin(request, env);
    return json(await pendingEmails(env.DB));
  });

  // The Lounge's emails as they stand, a chunk of users at a time.
  router.on("GET", "/api/admin/emails/pending/lounge", async ({ request, env, url }) => {
    await requireAdmin(request, env);
    return json(await pendingLoungeEmails(env, url.searchParams.get("after") ?? ""));
  });

  // What one email said.
  router.on("GET", "/api/admin/emails/:id", async ({ request, env, params }) => {
    await requireAdmin(request, env);
    if (!mailConfigured(env)) refuse(404, "Email is not configured");
    return json(await sentEmail(env, params.id));
  });

  // Every bug report and feature request, the open ones first, newest first.
  router.on("GET", "/api/admin/feedback", async ({ request, env }) => {
    await requireAdmin(request, env);
    const rows = await all<Row>(env.DB, "SELECT f.*, u.uuid AS u_uuid, u.display_name, u.affiliation, u.avatar_path, u.email FROM feedback f LEFT JOIN users u ON u.uuid = f.user_uuid ORDER BY f.resolved, f.created_at DESC, f.uuid DESC");
    return json(rows.map((fb) => feedbackOut(fb, fb.u_uuid ? { ...fb, uuid: fb.u_uuid } : null)));
  });

  // Mark a report done, or reopen it.
  router.on("PUT", "/api/admin/feedback/:uuid", async ({ request, env, params }) => {
    await requireAdmin(request, env);
    const data = await readJson<{ resolved?: unknown }>(request);
    const check = validate.checking();
    const resolved = check.boolean("resolved", data.resolved);
    check.done();
    const fb = await one<Row>(env.DB, "SELECT * FROM feedback WHERE uuid = ?", params.uuid);
    if (!fb) refuse(404, "Report not found");
    fb.resolved = resolved ? 1 : 0;
    await env.DB.prepare("UPDATE feedback SET resolved = ? WHERE uuid = ?").bind(fb.resolved, fb.uuid).run();
    const user = fb.user_uuid ? await one<Row>(env.DB, "SELECT * FROM users WHERE uuid = ?", fb.user_uuid) : null;
    return json(feedbackOut(fb, user));
  });

  router.on("GET", "/api/admin/tables", async ({ request, env }) => {
    await requireAdmin(request, env);
    return json({ tables: await tableNames(env.DB) });
  });

  router.on("GET", "/api/admin/tables/:table", async ({ request, env, params }) => {
    await requireAdmin(request, env);
    const columns = await columnsOf(env.DB, params.table);
    const rows = await all<Row>(env.DB, `SELECT * FROM "${params.table}" LIMIT ?`, limits.counts.admin_table_rows);
    return json({ columns: columns.map((c) => c.name), primary_key: columns.filter((c) => c.pk > 0).sort((a, b) => a.pk - b.pk).map((c) => c.name), rows });
  });

  router.on("PUT", "/api/admin/tables/:table/rows/:key", async ({ request, env, params }) => {
    await requireAdmin(request, env);
    const columns = await columnsOf(env.DB, params.table);
    const key = singleKey(columns);
    const data = await readJson<Record<string, unknown>>(request);
    const edits = columns.filter((c) => c.name !== key.name && c.name in data).map((c) => [c.name, coerce(c, data[c.name])] as const);
    if (!edits.length) refuse(400, "No editable columns in payload");
    const result = await env.DB.prepare(`UPDATE "${params.table}" SET ${edits.map(([name]) => `"${name}" = ?`).join(", ")} WHERE "${key.name}" = ?`)
      .bind(...edits.map(([, value]) => value), coerce(key, params.key)).run();
    if (!result.meta.changes) refuse(404, "Row not found");
    return json({ updated: result.meta.changes });
  });

  router.on("DELETE", "/api/admin/tables/:table/rows/:key", async ({ request, env, params }) => {
    await requireAdmin(request, env);
    const key = singleKey(await columnsOf(env.DB, params.table));
    const result = await env.DB.prepare(`DELETE FROM "${params.table}" WHERE "${key.name}" = ?`).bind(coerce(key, params.key)).run();
    if (!result.meta.changes) refuse(404, "Row not found");
    return json({ deleted: result.meta.changes });
  });

  // One raw SQL statement. Admin only, and the admin is trusted with it.
  router.on("POST", "/api/admin/sql", async ({ request, env }) => {
    await requireAdmin(request, env);
    const data = await readJson<{ query?: unknown }>(request);
    const check = validate.checking();
    const query = check.string("query", data.query, { min: 1, max: limits.text.admin_query })!;
    check.done();
    let result: D1Result<Row>;
    try {
      result = await env.DB.prepare(query).all<Row>();
    } catch (error) {
      return refuse(400, (error as Error).message);
    }
    if (RETURNS_ROWS.test(query)) {
      const rows = result.results.slice(0, limits.counts.admin_table_rows);
      return json({ rows, columns: rows.length ? Object.keys(rows[0]) : [] });
    }
    return json({ rowcount: result.meta.changes });
  });
}
