// The admin pages: every report, the emails sent and announcements to
// send, the tables as they are, and one raw statement at a time. What the database is made of is asked of the
// database, not of a model held beside it.

import limits from "../../../config/app_limits.json";
import { all, one, type Row } from "../db";
import { frequencyOf, isChosenKind } from "../emails";
import { json, readJson, refuse, type Router } from "../http";
import { HELD_SEEN, nextRun, SEND_DIGESTS } from "../jobs/digests";
import { LOUNGE_NEWS, loungeMails } from "../jobs/lounge";
import { mailConfigured, sentEmail, sentEmails, type SentEmail } from "../jobs/mail";
import { queueAnnouncement, SEND_ANNOUNCEMENT, SEND_EMAIL } from "../jobs/notifications";
import { wake } from "../jobs/queue";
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
// week's email (jobs/digests.ts), and the sends still in the queue. Each
// says when it goes, as far as can be told now. A held email goes with
// the run its user's choice names, asked now as the job will ask it then;
// one its user has since seen in Papol, or chose never to be sent, is not
// sent, and the next run only lets it go. The Lounge's email is not held:
// it is made when it is sent, and is listed by pendingLoungeEmails below.
export interface PendingEmail {
  id: string;
  to: string;
  name: string | null;
  // The kind of email (src/emails.ts).
  kind: string;
  subject: string;
  body: string;
  // An announcement's copies are one job.
  recipients: number;
  since: string;
  // "daily" and "weekly" wait for that run, "queued" for the queue and
  // "sending" is being sent; "seen" and "never" will not be sent, and
  // "failed" was tried and was not.
  state: "daily" | "weekly" | "queued" | "sending" | "seen" | "never" | "failed";
  // When it goes, or, unsent, when the run lets it go; failed, when it failed.
  at: string;
  // Why it was not sent, of one that failed.
  error?: string;
}

// How far back a send that failed is still shown.
const FAILED_DAYS = 7;
const FAILED_ROWS = 100;
const RUNS: Record<string, string> = { [SEND_DIGESTS]: "A run of the held emails", [LOUNGE_NEWS]: "A run of the Lounge’s emails" };

export async function pendingEmails(db: D1Database, from = new Date()): Promise<{ emails: PendingEmail[]; total: number; failed: PendingEmail[] }> {
  const most = limits.counts.admin_table_rows;
  const iso = (at: unknown) => new Date(/(Z|[+-]\d\d:?\d\d)$/.test(String(at)) ? String(at) : `${String(at).replace(" ", "T")}Z`).toISOString();
  // What was tried lately and not sent: a send the email API refused or
  // that was abandoned, and one skipped for want of an email API, which
  // its job records as done. Such an email is not tried again. A run of
  // the held emails or of the Lounge's that failed is here too: what it
  // was to send is still listed above, and waits for the next run.
  const failures = await all<Row>(db, `SELECT uuid, kind, payload, status, error, result, created_at, finished_at FROM jobs
    WHERE kind IN (?, ?, ?, ?) AND (status = 'failed' OR (status = 'done' AND result LIKE '%"sent":false%'))
      AND julianday(finished_at) >= julianday(?, ?) ORDER BY julianday(finished_at) DESC, uuid LIMIT ?`,
    SEND_EMAIL, SEND_ANNOUNCEMENT, SEND_DIGESTS, LOUNGE_NEWS, from.toISOString(), `-${FAILED_DAYS} days`, FAILED_ROWS);
  const [jobs, held, counts] = await Promise.all([
    all<Row>(db, `SELECT uuid, kind, payload, status, run_at, created_at FROM jobs
      WHERE kind IN (?, ?) AND status IN ('queued', 'running') ORDER BY run_at, created_at LIMIT ?`, SEND_EMAIL, SEND_ANNOUNCEMENT, most),
    all<Row>(db, `SELECT h.uuid, h.kind, h.subject, h.body, h.created_at, u.email, u.display_name, ${HELD_SEEN} AS seen,
        (SELECT p.frequency FROM email_preferences p WHERE p.user_uuid = h.user_uuid AND p.kind = h.kind) AS chosen
      FROM email_held h JOIN users u ON u.uuid = h.user_uuid ORDER BY h.created_at, h.uuid LIMIT ?`, most),
    one<{ jobs: number; held: number }>(db, `SELECT
      (SELECT count(*) FROM jobs WHERE kind IN (?, ?) AND status IN ('queued', 'running')) AS jobs,
      (SELECT count(*) FROM email_held) AS held`, SEND_EMAIL, SEND_ANNOUNCEMENT),
  ]);
  const daily = nextRun(false, from), weekly = nextRun(true, from);
  const sooner = (daily < weekly ? daily : weekly).toISOString();
  const emails: PendingEmail[] = [];
  const names = new Map<string, string>();
  const addresses = [...new Set([...jobs, ...failures].flatMap((job) => [JSON.parse(String(job.payload || "{}")).to].flat().map(String)))].slice(0, 90);
  if (addresses.length) {
    for (const user of await all<{ email: string; display_name: string }>(db,
      `SELECT email, display_name FROM users WHERE deleted_at IS NULL AND email IN (${addresses.map(() => "?").join(",")})`, ...addresses)) names.set(user.email, user.display_name);
  }
  for (const job of jobs) {
    const payload = JSON.parse(String(job.payload || "{}"));
    const to = [payload.to].flat().map(String);
    emails.push({
      id: String(job.uuid), to: to.length === 1 ? to[0] : "", name: to.length === 1 ? names.get(to[0]) ?? null : null,
      // A send queued before the job carried its kind has none.
      kind: job.kind === SEND_ANNOUNCEMENT ? "announcement" : String(payload.kind ?? ""), subject: String(payload.subject ?? ""), body: String(payload.body ?? ""),
      recipients: to.length, since: iso(job.created_at), state: job.status === "running" ? "sending" : "queued", at: iso(job.run_at),
    });
  }
  for (const mail of held) {
    const kind = String(mail.kind);
    const often = isChosenKind(kind) ? frequencyOf(mail.chosen ? { [kind]: String(mail.chosen) } : {}, kind) : "never";
    // What its user now wants as it happens goes with whichever run is next.
    const state = mail.seen ? "seen" : often === "now" ? (daily < weekly ? "daily" : "weekly") : often;
    emails.push({
      id: String(mail.uuid), to: String(mail.email), name: mail.display_name ? String(mail.display_name) : null, kind,
      subject: String(mail.subject), body: String(mail.body), recipients: 1, since: iso(mail.created_at), state,
      at: state === "daily" ? daily.toISOString() : state === "weekly" ? weekly.toISOString() : sooner,
    });
  }
  // What the queue is about to send, then what is held, then what will not go.
  const order = (email: PendingEmail) => (email.state === "queued" || email.state === "sending" ? 0 : email.state === "seen" || email.state === "never" ? 2 : 1);
  emails.sort((a, b) => order(a) - order(b) || a.at.localeCompare(b.at) || a.since.localeCompare(b.since));
  const failed = failures.map((job): PendingEmail => {
    const payload = JSON.parse(String(job.payload || "{}"));
    const run = RUNS[String(job.kind)];
    const to = run ? [] : [payload.to].flat().map(String);
    const skipped = job.status === "done" ? JSON.parse(String(job.result || "{}")).skipped : null;
    return {
      id: String(job.uuid), to: to.length === 1 ? to[0] : "", name: to.length === 1 ? names.get(to[0]) ?? null : null,
      kind: run ? "run" : job.kind === SEND_ANNOUNCEMENT ? "announcement" : String(payload.kind ?? ""),
      subject: run ?? String(payload.subject ?? ""), body: run ? "" : String(payload.body ?? ""), recipients: to.length,
      since: iso(job.created_at), state: "failed", at: iso(job.finished_at), error: String(skipped ?? job.error ?? "Failed"),
    };
  });
  return { emails, total: (counts?.jobs ?? 0) + (counts?.held ?? 0), failed };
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
      subject: mail.subject, body: mail.body, recipients: 1, since,
      state: user.often === "weekly" ? "weekly" as const : "daily" as const, at: nextRun(user.often === "weekly", from).toISOString(),
    })),
  };
}

// Who has been using Papol lately, and who has just come: the open
// accounts last seen within a window, most recent first, and the ones made
// within another, newest first, each with what they have made. Seen is the
// latest of a signed-in request (auth_tokens.last_used_at, written at most
// once a minute), the visible-tab heartbeat (user_presence) and the end of
// a stretch of reading (activity).
const USER_ROWS = 100;
const DAYS_MAX = 365;

function days(value: string | null, fallback: number): number {
  if (value === null || value === "") return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > DAYS_MAX) refuse(400, `Days must be a whole number from 1 to ${DAYS_MAX}`);
  return n;
}

// Every date here is an ISO string, some written without their Z; julianday
// reads both, and strftime writes the one form back.
const SEEN = `SELECT user_uuid, max(at) AS at FROM (
    SELECT user_uuid, julianday(last_used_at) AS at FROM auth_tokens WHERE last_used_at IS NOT NULL
    UNION ALL SELECT user_uuid, julianday(last_seen_at) FROM user_presence
    UNION ALL SELECT user_uuid, julianday(max(ended_at)) FROM activity GROUP BY user_uuid
  ) GROUP BY user_uuid`;

const USER_STATS = `u.uuid, u.display_name, u.email, u.affiliation, u.avatar_path, u.is_admin,
    strftime('%Y-%m-%dT%H:%M:%SZ', u.created_at) AS created_at,
    strftime('%Y-%m-%dT%H:%M:%SZ', seen.at) AS last_active_at,
    (SELECT platform FROM auth_tokens t WHERE t.user_uuid = u.uuid AND t.last_used_at IS NOT NULL ORDER BY julianday(t.last_used_at) DESC LIMIT 1) AS platform,
    (SELECT count(*) FROM copies c WHERE c.user_uuid = u.uuid AND c.deleted_at IS NULL AND c.kept) AS papers,
    (SELECT count(*) FROM digs d WHERE d.user_uuid = u.uuid) AS digs,
    (SELECT count(*) FROM annotations a WHERE a.user_uuid = u.uuid AND a.kind = 'anchor' AND a.deleted_at IS NULL) AS anchors,
    (SELECT coalesce(sum(seconds), 0) FROM activity r WHERE r.user_uuid = u.uuid AND julianday(r.started_at) >= julianday('now', ?)) AS reading_recent_seconds,
    (SELECT coalesce(sum(seconds), 0) FROM activity r WHERE r.user_uuid = u.uuid) AS reading_seconds,
    (SELECT count(*) FROM friendships f WHERE f.state = 'friends' AND u.uuid IN (f.asker_uuid, f.asked_uuid)) AS friends,
    (SELECT count(*) FROM project_members m JOIN projects p ON p.uuid = m.project_uuid AND p.deleted_at IS NULL WHERE m.user_uuid = u.uuid) AS projects`;

export async function recentUsers(db: D1Database, activeDays: number, newDays: number) {
  const recent = `-${activeDays} days`;
  const [active, joined, totals] = await Promise.all([
    all<Row>(db, `SELECT ${USER_STATS} FROM users u JOIN (${SEEN}) seen ON seen.user_uuid = u.uuid
      WHERE u.deleted_at IS NULL AND seen.at >= julianday('now', ?) ORDER BY seen.at DESC, u.uuid LIMIT ?`, recent, recent, USER_ROWS),
    all<Row>(db, `SELECT ${USER_STATS} FROM users u LEFT JOIN (${SEEN}) seen ON seen.user_uuid = u.uuid
      WHERE u.deleted_at IS NULL AND julianday(u.created_at) >= julianday('now', ?) ORDER BY julianday(u.created_at) DESC, u.uuid LIMIT ?`, recent, `-${newDays} days`, USER_ROWS),
    one<{ users: number; active: number; joined: number }>(db, `SELECT count(*) AS users,
      coalesce(sum(seen.at >= julianday('now', ?)), 0) AS active,
      coalesce(sum(julianday(u.created_at) >= julianday('now', ?)), 0) AS joined
      FROM users u LEFT JOIN (${SEEN}) seen ON seen.user_uuid = u.uuid WHERE u.deleted_at IS NULL`, recent, `-${newDays} days`),
  ]);
  const out = (r: Row) => ({ ...r, is_admin: Boolean(r.is_admin) });
  return {
    active_days: activeDays, new_days: newDays,
    total_users: totals?.users ?? 0, active_count: totals?.active ?? 0, new_count: totals?.joined ?? 0,
    active: active.map(out), new: joined.map(out),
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

export function adminRoutes(router: Router) {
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
    const to = test ? [admin.email] : (await audienceOf(env, data.user_uuids)).map((r) => r.email);
    const job = queueAnnouncement(env.DB, to, subject!.trim(), body!.trim());
    await job.statement.run();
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
