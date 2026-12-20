// The admin pages: reports, email, tables, and raw SQL, asked of the Worker.
import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import { nextRun } from "../src/jobs/digests";
import { groupSends, pendingEmails, pendingLoungeEmails } from "../src/routes/admin";
import { call, count, exec, ok, paperWithCopy, register, row, rows, uuid, type Account, type Json } from "./helpers";

async function admin(): Promise<Account> {
  const account = await register("admin@example.test", "Admin");
  await exec("UPDATE users SET is_admin = 1 WHERE uuid = ?", account.uuid);
  return account;
}

describe("the admin pages", () => {
  it("are for admins only", async () => {
    const user = await register();
    for (const [method, path] of [["GET", "/api/admin/feedback"], ["GET", "/api/admin/tables"], ["GET", "/api/admin/tables/users"], ["POST", "/api/admin/sql"],
      ["POST", "/api/admin/announcements"], ["GET", "/api/admin/usage"], ["GET", "/api/admin/emails"], ["GET", "/api/admin/emails/pending"], ["GET", "/api/admin/emails/pending/lounge"], ["GET", "/api/admin/emails/some-id"], ["GET", "/api/admin/users"],
      ["GET", "/api/admin/aids"], ["PUT", `/api/admin/aids/users/${user.uuid}`], ["PUT", "/api/admin/aids/projects/some-project"]]) {
      expect((await call(method, path, { headers: user.headers, ...(method !== "GET" ? { json: { can_prepare_aids: true } } : {}) })).status, `${method} ${path}`).toBe(403);
    }
    expect((await call("GET", "/api/admin/tables")).status).toBe(401);
  });

  it("choose who may have reading aids prepared: people by name, and every project, the chosen first", async () => {
    const boss = await admin(), zed = await register("zed@example.test", "Zed"), amy = await register("amy@example.test", "Amy"), gone = await register("left@example.test");
    const loops = await ok("POST", "/api/projects", { headers: amy.headers, json: { name: "Loops" } });
    const birds = await ok("POST", "/api/projects", { headers: zed.headers, json: { name: "Birds" } });
    await paperWithCopy(zed, "c".repeat(64), "A paper");
    await ok("POST", `/api/projects/${birds.uuid}/papers`, { headers: zed.headers, json: { paper_sha256: "c".repeat(64) } });

    // Nobody and no project until the admin says so; an admin is not listed for being one.
    expect(await ok("GET", "/api/admin/aids", { headers: boss.headers })).toEqual({
      configured: false, people: [],
      projects: [{ uuid: birds.uuid, name: "Birds", keeper: "Zed", members: 1, papers: 1, can_prepare_aids: false, aids_auto: false }, { uuid: loops.uuid, name: "Loops", keeper: "Amy", members: 1, papers: 0, can_prepare_aids: false, aids_auto: false }],
    });
    for (const user of [zed, amy]) await ok("PUT", `/api/admin/aids/users/${user.uuid}`, { headers: boss.headers, json: { can_prepare_aids: true } });
    await ok("PUT", `/api/admin/aids/projects/${loops.uuid}`, { headers: boss.headers, json: { can_prepare_aids: true } });
    const chosen = await ok("GET", "/api/admin/aids", { headers: boss.headers });
    expect(chosen.people.map((p: any) => [p.display_name, p.email])).toEqual([["Amy", "amy@example.test"], ["Zed", "zed@example.test"]]);
    expect(chosen.projects.map((p: any) => [p.name, p.can_prepare_aids])).toEqual([["Loops", true], ["Birds", false]]);
    await ok("PUT", `/api/admin/aids/users/${zed.uuid}`, { headers: boss.headers, json: { can_prepare_aids: false } });
    expect((await ok("GET", "/api/admin/aids", { headers: boss.headers })).people.map((p: any) => p.display_name)).toEqual(["Amy"]);

    // Only what is there, and only yes or no.
    await exec("UPDATE users SET deleted_at = ? WHERE uuid = ?", new Date().toISOString(), gone.uuid);
    expect((await call("PUT", `/api/admin/aids/users/${gone.uuid}`, { headers: boss.headers, json: { can_prepare_aids: true } })).status).toBe(404);
    expect((await call("PUT", "/api/admin/aids/projects/no-such-project", { headers: boss.headers, json: { can_prepare_aids: true } })).status).toBe(404);
    expect((await call("PUT", `/api/admin/aids/users/${amy.uuid}`, { headers: boss.headers, json: { can_prepare_aids: "yes" } })).status).toBe(422);
    await ok("DELETE", `/api/projects/${loops.uuid}`, { headers: amy.headers });
    expect((await ok("GET", "/api/admin/aids", { headers: boss.headers })).projects.map((p: any) => p.name)).toEqual(["Birds"]);
  });

  it("list every report, open ones first and newest first, and mark one done or open again", async () => {
    const boss = await admin(), reporter = await register("reporter@example.test", "Reporter");
    const older = await ok("POST", "/api/feedback", { headers: reporter.headers, json: { content: "The cow is upside down" } });
    await exec("UPDATE feedback SET created_at = ? WHERE uuid = ?", new Date(Date.now() - 60_000).toISOString(), older.uuid);
    const newer = await ok("POST", "/api/feedback", { json: { content: "Cannot sign in", contact: "me@example.test" } });

    expect((await ok("GET", "/api/admin/feedback", { headers: boss.headers })).map((f: any) => [f.content, f.resolved, f.user?.uuid ?? null, f.user_email]))
      .toEqual([["Cannot sign in", false, null, null], ["The cow is upside down", false, reporter.uuid, "reporter@example.test"]]);

    const done = await ok("PUT", `/api/admin/feedback/${newer.uuid}`, { headers: boss.headers, json: { resolved: true } });
    expect(done).toMatchObject({ uuid: newer.uuid, resolved: true, contact: "me@example.test" });
    expect((await ok("GET", "/api/admin/feedback", { headers: boss.headers })).map((f: any) => f.uuid)).toEqual([older.uuid, newer.uuid]);
    expect((await ok("PUT", `/api/admin/feedback/${newer.uuid}`, { headers: boss.headers, json: { resolved: false } })).resolved).toBe(false);
    expect((await call("PUT", `/api/admin/feedback/${newer.uuid}`, { headers: boss.headers, json: { resolved: "yes" } })).status).toBe(422);
    expect((await call("PUT", "/api/admin/feedback/no-such-report", { headers: boss.headers, json: { resolved: true } })).status).toBe(404);
  });

  it("show the tables the schema declares, their columns and keys, and edit or delete a row by its key", async () => {
    const boss = await admin();
    const { tables } = await ok("GET", "/api/admin/tables", { headers: boss.headers });
    expect(tables).toEqual(expect.arrayContaining(["users", "papers", "copies", "settings"]));
    expect(tables).toEqual([...tables].sort());
    expect(tables.some((t: string) => t.startsWith("sqlite_") || t.startsWith("_cf_") || t === "d1_migrations")).toBe(false);
    expect((await call("GET", "/api/admin/tables/no_such_table", { headers: boss.headers })).status).toBe(404);
    expect((await call("GET", "/api/admin/tables/users%3B%20DROP", { headers: boss.headers })).status).toBe(404);

    const users = await ok("GET", "/api/admin/tables/users", { headers: boss.headers });
    expect(users.columns).toEqual(expect.arrayContaining(["uuid", "email", "display_name", "is_admin"]));
    expect(users.primary_key).toEqual(["uuid"]);
    expect(users.rows).toHaveLength(1);
    expect(users.rows[0].email).toBe("admin@example.test");

    // A typed value takes the column's type: "0" for an integer column is
    // 0, and nothing typed is null. The key itself is not editable.
    const edited = await ok("PUT", `/api/admin/tables/users/rows/${boss.uuid}`, { headers: boss.headers, json: { display_name: "The Boss", affiliation: "", is_admin: "0", uuid: "not-this" } });
    expect(edited).toEqual({ updated: 1 });
    expect(await row("SELECT uuid, display_name, affiliation, is_admin FROM users WHERE uuid = ?", boss.uuid)).toEqual({ uuid: boss.uuid, display_name: "The Boss", affiliation: null, is_admin: 0 });
    await exec("UPDATE users SET is_admin = 1 WHERE uuid = ?", boss.uuid);
    expect((await call("PUT", `/api/admin/tables/users/rows/${boss.uuid}`, { headers: boss.headers, json: { is_admin: "maybe" } })).status).toBe(400);
    expect((await call("PUT", `/api/admin/tables/users/rows/${boss.uuid}`, { headers: boss.headers, json: { not_a_column: 1 } })).status).toBe(400);
    expect((await call("PUT", "/api/admin/tables/users/rows/nobody", { headers: boss.headers, json: { display_name: "x" } })).status).toBe(404);

    const tag = (await row("SELECT uuid FROM tags WHERE user_uuid = ?", boss.uuid))!.uuid as string;
    expect(await ok("DELETE", `/api/admin/tables/tags/rows/${tag}`, { headers: boss.headers })).toEqual({ deleted: 1 });
    expect((await call("DELETE", `/api/admin/tables/tags/rows/${tag}`, { headers: boss.headers })).status).toBe(404);
    expect(await count("tags", "user_uuid = ?", boss.uuid)).toBe(0);
  });

  it("email an announcement to every open account, to the ones picked, or to the admin alone", async () => {
    const boss = await admin(), reader = await register("reader@example.test"), gone = await register("gone@example.test");
    await exec("UPDATE users SET deleted_at = ? WHERE uuid = ?", new Date().toISOString(), gone.uuid);
    // An announcement is not a kind anyone chooses: whoever chose never for what they could still gets it.
    await ok("PUT", "/api/auth/profile", { headers: reader.headers, json: { emails: { friend_request: "never", lounge_activity: "never" } } });
    const announced = async (json: object) => {
      const sent = await ok("POST", "/api/admin/announcements", { headers: boss.headers, json });
      return { count: sent.recipient_count, payload: JSON.parse((await row<{ payload: string }>("SELECT payload FROM jobs WHERE uuid = ? AND kind = 'send_announcement'", sent.job))!.payload) };
    };

    const everyone = await announced({ subject: " Papol is live ", body: "Hello\n" });
    expect(everyone.count).toBe(2);
    expect({ ...everyone.payload, to: everyone.payload.to.sort() }).toEqual({ to: ["admin@example.test", "reader@example.test"], subject: "Papol is live", body: "Hello" });
    expect((await announced({ subject: "S", body: "B", user_uuids: [reader.uuid] })).payload.to).toEqual(["reader@example.test"]);
    expect((await announced({ subject: "S", body: "B", test: true, user_uuids: [reader.uuid] })).payload.to).toEqual(["admin@example.test"]);

    for (const json of [{ subject: "", body: "B" }, { subject: "S" }, { subject: "S", body: "B", user_uuids: [] }, { subject: "S", body: "B", test: "yes" }]) {
      expect((await call("POST", "/api/admin/announcements", { headers: boss.headers, json })).status, JSON.stringify(json)).toBe(422);
    }
    expect((await call("POST", "/api/admin/announcements", { headers: boss.headers, json: { subject: "S", body: "B", user_uuids: [gone.uuid] } })).status).toBe(400);
    expect(await rows("SELECT uuid FROM jobs WHERE kind = 'send_announcement'")).toHaveLength(3);
  });

  it("keep what was announced for its readers: everyone's for all, a picked one for the picked, a test for nobody", async () => {
    const boss = await admin(), reader = await register("kept-reader@example.test"), other = await register("kept-other@example.test");
    const read = async (account: Account) => (await ok("GET", "/api/announcements", { headers: account.headers })).map((a: any) => a.subject);
    // The letters sent before announcements were kept, written again as
    // migration 0075 wrote them (every test starts on empty tables): six
    // statements, whole, read newest first.
    const letters = env.TEST_MIGRATIONS.find((m) => m.name.startsWith("0075_"))!.queries.filter((q) => /^INSERT INTO announcements\b/.test(q));
    expect(letters).toHaveLength(6);
    await env.DB.batch(letters.map((q) => env.DB.prepare(q)));
    const before = await read(reader);
    const first = await row<{ body: string }>("SELECT body FROM announcements WHERE subject = 'What''s new in Papol'");
    expect(first!.body).toContain("\"Cited 7 times in this paper\"; ↑ and ↓ take you");
    expect(first!.body.startsWith("# What's new in Papol\n\n*September 25, 2026*")).toBe(true);
    expect(first!.body.endsWith("\n\nThe Papol team")).toBe(true);
    expect(before).toEqual(["Organize your digs with tags", "Papol's navigation now works on scanned papers", "Dark mode in Viewer",
      "Papol's new feature: Friends", "Telescoping: Papol is built for PL researchers", "What's new in Papol"]);

    const send = (json: object) => ok("POST", "/api/admin/announcements", { headers: boss.headers, json });
    await send({ subject: " To all ", body: "# To all\n\nHello\n" });
    await send({ subject: "To one", body: "Only you", user_uuids: [reader.uuid] });
    await send({ subject: "A test", body: "Not kept", test: true });

    expect(await read(reader)).toEqual(expect.arrayContaining(["To one", "To all", ...before]));
    expect((await read(reader)).slice(2)).toEqual(before);
    expect(await read(other)).toEqual(["To all", ...before]);
    expect(await read(boss)).toEqual(["To all", ...before]);
    // Someone who joins afterwards reads what went to everyone.
    expect(await read(await register("kept-late@example.test"))).toEqual(["To all", ...before]);
    const newest = (await ok("GET", "/api/announcements", { headers: other.headers }) as unknown as Json[])[0];
    expect(newest).toEqual({ uuid: expect.any(String), subject: "To all", body: "# To all\n\nHello", sent_at: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/) });
    expect((await call("GET", "/api/announcements")).status).toBe(401);

    // Closing an account takes its name off what it was picked for.
    await ok("DELETE", "/api/auth/account", { headers: reader.headers, json: { confirm_email: reader.email } });
    expect(await rows("SELECT 1 FROM announcement_recipients WHERE user_uuid = ?", reader.uuid)).toHaveLength(0);
  });

  it("say so when no email API is configured, rather than showing an empty record", async () => {
    const boss = await admin();
    expect(await ok("GET", "/api/admin/emails", { headers: boss.headers })).toEqual({ configured: false, from: null, sends: [] });
    expect((await call("GET", "/api/admin/emails/some-id", { headers: boss.headers })).status).toBe(404);
  });

  it("list the email held for the day's or the week's, soonest first, and not what will not be sent", async () => {
    const boss = await admin();
    const daily = await register("daily@example.test", "Daily"), weekly = await register("weekly@example.test", "Weekly"),
      never = await register("never@example.test", "Never"), grace = await register("grace@example.test", "Grace"), seen = await register("seen@example.test", "Seen"), ada = await register("ada@example.test", "Ada");
    const choose = (account: Account, emails: object) => ok("PUT", "/api/auth/profile", { headers: account.headers, json: { emails } });
    await choose(daily, { friend_request: "daily" });
    await choose(weekly, { friend_request: "weekly" });
    await choose(never, { friend_request: "daily" });
    await choose(seen, { friend_request: "daily" });
    for (const asked of [daily, weekly, never, seen]) await ok("POST", `/api/friends/${asked.uuid}`, { headers: ada.headers });
    // Never has since chosen never; Seen read the request in their inbox.
    await choose(never, { friend_request: "never" });
    await exec("UPDATE notifications SET read = 1 WHERE user_uuid = ?", seen.uuid);
    // Grace is sent a friend request as it happens: that is the queue's, and not listed.
    await ok("POST", `/api/friends/${grace.uuid}`, { headers: ada.headers });

    // A Tuesday morning: the day's run is that afternoon, the week's on Sunday evening.
    const tuesday = new Date(Date.UTC(2026, 10, 24, 9));
    expect(nextRun(false, tuesday).toISOString()).toBe("2026-11-24T14:00:00.000Z");
    expect(nextRun(true, tuesday).toISOString()).toBe("2026-11-29T23:00:00.000Z");
    expect(nextRun(false, new Date(Date.UTC(2026, 10, 24, 14))).toISOString()).toBe("2026-11-25T14:00:00.000Z");
    expect(nextRun(true, new Date(Date.UTC(2026, 10, 29, 23))).toISOString()).toBe("2026-12-06T23:00:00.000Z");
    expect(nextRun(true, new Date(Date.UTC(2026, 10, 29, 22))).toISOString()).toBe("2026-11-29T23:00:00.000Z");

    const { emails } = await pendingEmails(env.DB, tuesday);
    expect(emails.map((e) => [e.to, e.kind, e.state])).toEqual([
      ["daily@example.test", "friend_request", "daily"], ["weekly@example.test", "friend_request", "weekly"],
    ]);
    expect(emails[0]).toMatchObject({ name: "Daily", subject: "Ada wants to be friends on Papol", at: "2026-11-24T14:00:00.000Z" });
    expect(emails[0].body).toContain("Ada wants to be friends on Papol.");
    expect(emails[1].at).toBe("2026-11-29T23:00:00.000Z");

    // With no email API configured, what waits is still listed.
    const asked = await ok("GET", "/api/admin/emails/pending", { headers: boss.headers });
    expect(asked.emails).toHaveLength(2);
  });

  it("list the Lounge's daily and weekly emails as they stand, made as the job makes them and without sending or recording anything", async () => {
    const boss = await admin();
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace"),
      weekly = await register("weekly@example.test", "Weekly"), off = await register("off@example.test", "Off");
    for (const friend of [ada, weekly, off]) {
      await ok("POST", `/api/friends/${friend.uuid}`, { headers: grace.headers });
      await ok("POST", `/api/friends/${grace.uuid}/accept`, { headers: friend.headers });
    }
    await ok("PUT", "/api/auth/profile", { headers: weekly.headers, json: { emails: { lounge_activity: "weekly" } } });
    await ok("PUT", "/api/auth/profile", { headers: off.headers, json: { emails: { lounge_activity: "never" } } });
    // Grace starts a thread in the Lounge: news to her friends, not to her.
    await ok("POST", "/api/threads", { headers: grace.headers, json: { words: "Split a poster session?" } });

    const tuesday = new Date(Date.now() + 1000);
    const { emails, next } = await pendingLoungeEmails(env, "", tuesday);
    expect(next).toBeNull();
    expect(emails.map((e) => [e.to, e.name, e.kind, e.state, e.subject]).sort()).toEqual([
      ["ada@example.test", "Ada", "lounge_activity", "daily", "New in the Lounge"],
      ["weekly@example.test", "Weekly", "lounge_activity", "weekly", "New in the Lounge"],
    ]);
    const hers = emails.find((e) => e.to === "ada@example.test")!;
    expect(hers.body).toContain("Thread: Split a poster session?");
    // With the HTML a mail app shows, for the page to show it so.
    expect(hers.html).toContain('href="https://papol.io/lounge"');
    expect(hers.at).toBe(nextRun(false, tuesday).toISOString());
    expect(emails.find((e) => e.to === "weekly@example.test")!.at).toBe(nextRun(true, tuesday).toISOString());
    // Looking sends nothing and moves nobody's last email.
    expect(await count("users", "lounge_mailed_at IS NOT NULL")).toBe(0);
    expect(await count("jobs", "kind = 'lounge_news'")).toBe(0);

    const asked = await ok("GET", "/api/admin/emails/pending/lounge", { headers: boss.headers });
    expect(asked.next).toBeNull();
    expect(asked.emails).toHaveLength(2);
  });

  it("gather Resend's record into sends: an announcement's copies are one send", () => {
    const email = (id: string, subject: string, created_at: string, to = `${id}@example.test`, from = "Papol <admin@papol.io>") => ({ id, to: [to], from, subject, created_at, last_event: "delivered" });
    const sends = groupSends([
      email("t", "Test", "2026-09-22 09:50:31.069000+00"),
      email("a2", "Update", "2026-09-02 21:59:12.669000+00"),
      email("a1", "Update", "2026-09-02 21:59:12.044000+00"),
      email("d2", "Digest", "2026-08-27 02:00:00.000000+00"),
      email("d1", "Digest", "2026-08-25 02:00:00.000000+00"),
    ]);
    expect(sends.map((s) => [s.subject, s.sent_at.slice(0, 10), s.emails.map((e) => e.id)])).toEqual([
      ["Test", "2026-09-22", ["t"]], ["Update", "2026-09-02", ["a2", "a1"]], ["Digest", "2026-08-27", ["d2"]], ["Digest", "2026-08-25", ["d1"]],
    ]);
    expect(sends[1].emails[0]).toEqual({ id: "a2", to: "a2@example.test", status: "delivered" });
  });

  it("run one raw statement, answering rows for a query and a count for a change", async () => {
    const boss = await admin();
    const asked = await ok("POST", "/api/admin/sql", { headers: boss.headers, json: { query: "SELECT email, is_admin FROM users ORDER BY email" } });
    expect(asked).toEqual({ rows: [{ email: "admin@example.test", is_admin: 1 }], columns: ["email", "is_admin"] });
    expect(await ok("POST", "/api/admin/sql", { headers: boss.headers, json: { query: "SELECT 1 WHERE 0" } })).toEqual({ rows: [], columns: [] });
    expect(await ok("POST", "/api/admin/sql", { headers: boss.headers, json: { query: "UPDATE users SET affiliation = 'Papol' WHERE is_admin = 1" } })).toEqual({ rowcount: 1 });
    expect((await row("SELECT affiliation FROM users WHERE uuid = ?", boss.uuid))!.affiliation).toBe("Papol");
    const broken = await call("POST", "/api/admin/sql", { headers: boss.headers, json: { query: "SELECT * FROM no_such_table" } });
    expect(broken.status).toBe(400);
    expect(((await broken.json()) as any).detail).toContain("no_such_table");
    expect((await call("POST", "/api/admin/sql", { headers: boss.headers, json: { query: "" } })).status).toBe(422);
  });
  it("list the users seen lately, most recent first, and the users new lately, newest first, each with their numbers", async () => {
    const boss = await admin();
    const old = await register("old@example.test", "Old Reader"), fresh = await register("fresh@example.test", "Fresh"),
      quiet = await register("quiet@example.test", "Quiet"), gone = await register("gone@example.test", "Gone");
    const ago = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
    // Old Reader joined long ago and read an hour ago; Fresh joined two days
    // ago and was last here yesterday; Quiet joined twenty days ago and has
    // not been here for ten; Gone closed their account.
    await exec("UPDATE users SET created_at = ? WHERE uuid = ?", ago(200), old.uuid);
    await exec("UPDATE users SET created_at = ? WHERE uuid = ?", ago(2), fresh.uuid);
    await exec("UPDATE users SET created_at = ? WHERE uuid = ?", ago(20), quiet.uuid);
    await exec("UPDATE users SET created_at = ? WHERE uuid = ?", ago(200), boss.uuid);
    await exec("UPDATE users SET deleted_at = ? WHERE uuid = ?", ago(0), gone.uuid);
    await exec("UPDATE auth_tokens SET last_used_at = ? WHERE user_uuid = ?", ago(30), old.uuid);
    await exec("UPDATE auth_tokens SET last_used_at = ? WHERE user_uuid = ?", ago(1), fresh.uuid);
    await exec("UPDATE auth_tokens SET last_used_at = ? WHERE user_uuid = ?", ago(10), quiet.uuid);
    await exec("INSERT INTO activity (uuid, user_uuid, kind, subject, started_at, ended_at, seconds) VALUES (?, ?, 'paper', 'a', ?, ?, 600)", uuid(), old.uuid, ago(1 / 12), ago(1 / 24));
    await exec("INSERT INTO activity (uuid, user_uuid, kind, subject, started_at, ended_at, seconds) VALUES (?, ?, 'paper', 'b', ?, ?, 3000)", uuid(), old.uuid, ago(40), ago(40));
    // The spans were written past the route that keeps their sums, so the sums are written as it would have.
    await exec("INSERT INTO activity_totals (user_uuid, subject, seconds, last_at, last_read_at) SELECT user_uuid, subject, sum(seconds), max(ended_at), max(ended_at) FROM activity GROUP BY user_uuid, subject");

    await paperWithCopy(old, "a".repeat(64), "One");
    await paperWithCopy(old, "b".repeat(64), "Two");
    await exec("INSERT INTO digs (uuid, user_uuid, subject, paper_sha256, text, created_at, updated_at) VALUES (?, ?, ?, ?, 'x', ?, ?)", uuid(), old.uuid, `paper:${"a".repeat(64)}`, "a".repeat(64), ago(0), ago(0));
    await exec("INSERT INTO annotations (uuid, kind, user_uuid, paper_sha256, page, content, created_at, updated_at) VALUES (?, 'anchor', ?, ?, 1, '', ?, ?)", uuid(), old.uuid, "a".repeat(64), ago(0), ago(0));
    await exec("INSERT INTO friendships (uuid, asker_uuid, asked_uuid, state, created_at) VALUES (?, ?, ?, 'friends', ?)", uuid(), fresh.uuid, old.uuid, ago(0));
    await exec("INSERT INTO friendships (uuid, asker_uuid, asked_uuid, state, created_at) VALUES (?, ?, ?, 'asked', ?)", uuid(), quiet.uuid, old.uuid, ago(0));

    const users = await ok("GET", "/api/admin/users", { headers: boss.headers });
    expect(users).toMatchObject({ active_days: 7, new_days: 30, total_users: 4, active_count: 3, new_count: 2 });
    expect(users.active.map((u: any) => u.display_name)).toEqual(["Admin", "Old Reader", "Fresh"]);
    expect(users.new.map((u: any) => u.display_name)).toEqual(["Fresh", "Quiet"]);
    expect(users.active[1]).toMatchObject({ email: "old@example.test", papers: 2, digs: 1, anchors: 1, friends: 1, projects: 0, reading_recent_seconds: 600, reading_seconds: 3600, platform: "web", is_admin: false });
    expect(Date.parse(users.active[1].last_active_at)).toBeGreaterThan(Date.now() - 2 * 3_600_000);
    expect(users.active[0].is_admin).toBe(true);

    const wider = await ok("GET", "/api/admin/users?active_days=30&new_days=1", { headers: boss.headers });
    expect(wider.active.map((u: any) => u.display_name)).toEqual(["Admin", "Old Reader", "Fresh", "Quiet"]);
    expect(wider.new).toEqual([]);
    expect((await call("GET", "/api/admin/users?active_days=0", { headers: boss.headers })).status).toBe(400);
    expect((await call("GET", "/api/admin/users?new_days=1.5", { headers: boss.headers })).status).toBe(400);
  });
});
