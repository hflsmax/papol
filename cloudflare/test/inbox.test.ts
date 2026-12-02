// Notifications, admin messages and feedback.
import { describe, expect, it } from "vitest";

import { call, count, exec, ok, register, rows, uuid } from "./helpers";

describe("notifications", () => {
  it("lists a user's own, newest first, and marks them read one at a time or all at once", async () => {
    const account = await register("reader@example.test", "Reader"), other = await register();
    const at = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
    await exec("INSERT INTO notifications (uuid, user_uuid, content, read, created_at) VALUES (?, ?, 'older', 0, ?)", uuid(), account.uuid, at(2));
    const newer = uuid();
    await exec("INSERT INTO notifications (uuid, user_uuid, content, read, created_at) VALUES (?, ?, 'newer', 0, ?)", newer, account.uuid, at(1));
    const listed = await ok("GET", "/api/notifications", { headers: account.headers });
    // The welcome from signing up is the newest of the three.
    expect(listed.notifications.map((n: any) => [n.content, n.read])).toEqual([[expect.stringContaining("Welcome"), false], ["newer", false], ["older", false]]);
    expect((await ok("GET", "/api/notifications", { headers: other.headers })).notifications.map((n: any) => n.content)).toEqual([expect.stringContaining("Welcome")]);

    await ok("POST", `/api/notifications/${newer}/read`, { headers: account.headers });
    expect((await ok("GET", "/api/notifications", { headers: account.headers })).notifications.map((n: any) => n.read)).toEqual([false, true, false]);
    expect((await call("POST", `/api/notifications/${newer}/read`, { headers: other.headers })).status).toBe(404);
    await ok("POST", "/api/notifications/read", { headers: account.headers });
    expect(await count("notifications", "user_uuid = ? AND read = 0", account.uuid)).toBe(0);
    expect(await count("notifications", "user_uuid = ? AND read = 0", other.uuid)).toBe(1);
  });

  it("marks read what the Inbox showed, and leaves unread what came after", async () => {
    const account = await register("seer@example.test", "Seer"), other = await register();
    const at = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();
    const shown = uuid(), later = uuid();
    await exec("INSERT INTO notifications (uuid, user_uuid, content, read, created_at) VALUES (?, ?, 'shown', 0, ?)", shown, account.uuid, at(1));
    await exec("INSERT INTO notifications (uuid, user_uuid, content, read, created_at) VALUES (?, ?, 'later', 0, ?)", later, account.uuid, at(2));
    // Nobody marks another's lines by naming one of them.
    expect((await call("POST", "/api/notifications/seen", { headers: other.headers, json: { through: shown } })).status).toBe(404);
    expect((await call("POST", "/api/notifications/seen", { headers: account.headers, json: {} })).status).toBe(422);
    await ok("POST", "/api/notifications/seen", { headers: account.headers, json: { through: shown } });
    // The welcome and the line shown are read; the one that came after is not.
    expect((await ok("GET", "/api/notifications", { headers: account.headers })).notifications.map((n: any) => [n.content, n.read]))
      .toEqual([["later", false], ["shown", true], [expect.stringContaining("Welcome"), true]]);
    expect(await count("notifications", "user_uuid = ? AND read = 0", other.uuid)).toBe(1);
  });
});

describe("admin messages", () => {
  it("are broadcast once to the accounts that exist, dismissed idempotently, and never reach a later user", async () => {
    const admin = await register("admin@example.com", "Admin"), user = await register("user@example.com", "User");
    await exec("UPDATE users SET is_admin = 1 WHERE uuid = ?", admin.uuid);
    expect((await call("POST", "/api/admin/messages", { headers: user.headers, json: { content: "Nope" } })).status).toBe(403);
    const sent = await ok("POST", "/api/admin/messages", { headers: admin.headers, json: { content: "  Papol will be read-only tonight.  " } });
    expect(sent).toMatchObject({ content: "Papol will be read-only tonight.", recipient_count: 2 });

    expect((await ok("GET", "/api/admin-messages/pending", { headers: user.headers })).map((m: any) => m.uuid)).toEqual([sent.uuid]);
    expect((await call("POST", `/api/admin-messages/${sent.uuid}/dismiss`, { headers: user.headers })).status).toBe(200);
    expect(await ok("GET", "/api/admin-messages/pending", { headers: user.headers })).toEqual([]);
    expect((await call("POST", `/api/admin-messages/${sent.uuid}/dismiss`, { headers: user.headers })).status).toBe(200);

    const late = await register("late@example.com", "Late user");
    expect(await ok("GET", "/api/admin-messages/pending", { headers: late.headers })).toEqual([]);
    expect((await call("POST", `/api/admin-messages/${sent.uuid}/dismiss`, { headers: late.headers })).status).toBe(404);

    const recipients = await ok("GET", "/api/admin/message-recipients", { headers: admin.headers });
    expect(new Set(recipients.map((u: any) => u.email))).toEqual(new Set(["admin@example.com", "user@example.com", "late@example.com"]));
    expect((await call("POST", "/api/admin/messages", { headers: admin.headers, json: { content: "To nobody", user_uuids: [uuid()] } })).status).toBe(400);
    expect((await call("POST", "/api/admin/messages", { headers: admin.headers, json: { content: "To nobody", user_uuids: [] } })).status).toBe(422);
    const targeted = await ok("POST", "/api/admin/messages", { headers: admin.headers, json: { content: "Just you", user_uuids: [late.uuid] } });
    expect(targeted.recipient_count).toBe(1);
    expect((await ok("GET", "/api/admin-messages/pending", { headers: late.headers })).map((m: any) => m.content)).toEqual(["Just you"]);
    expect((await ok("GET", "/api/admin-messages/pending", { headers: user.headers })).map((m: any) => m.content)).toEqual([]);
  });
});

describe("feedback", () => {
  it("is stored, put in every admin's inbox, and mailed to each by a job, from a user or a visitor", async () => {
    const admin = await register("admin@example.test", "Admin"), reporter = await register("reporter@example.test", "Reporter");
    await exec("UPDATE users SET is_admin = 1 WHERE uuid = ?", admin.uuid);
    const signedIn = await ok("POST", "/api/feedback", { headers: reporter.headers, json: { content: "The cow is upside down\nSecond line", page: "/lounge" } });
    expect(signedIn).toMatchObject({ content: "The cow is upside down\nSecond line", page: "/lounge", resolved: false, user: { uuid: reporter.uuid }, user_email: "reporter@example.test" });
    const anonymous = await ok("POST", "/api/feedback", { json: { content: "Cannot sign in", contact: " me@example.test " } });
    expect(anonymous).toMatchObject({ user: null, user_email: null, contact: "me@example.test" });
    expect(await count("feedback")).toBe(2);

    const inbox = (await rows("SELECT content FROM notifications WHERE user_uuid = ? AND content LIKE 'Feedback%' ORDER BY created_at", admin.uuid)).map((n) => n.content as string);
    expect(inbox[0]).toBe("Feedback from Reporter <reporter@example.test> (from /lounge):\n\nThe cow is upside down\nSecond line");
    expect(inbox[1]).toBe("Feedback from a visitor <me@example.test>:\n\nCannot sign in");
    const mail = (await rows("SELECT payload FROM jobs WHERE kind = 'send_email' ORDER BY created_at")).map((j) => JSON.parse(j.payload as string));
    expect(mail.map((m) => [m.to, m.subject])).toEqual([["admin@example.test", "Papol feedback: The cow is upside down"], ["admin@example.test", "Papol feedback: Cannot sign in"]]);
    expect(mail[0].body).toContain("Page: /lounge");
    expect((await call("POST", "/api/feedback", { json: { content: "" } })).status).toBe(422);
  });

  it("is emailed to each admin as often as they chose, and reaches every admin's inbox all the same", async () => {
    const admin = await register("admin@example.test", "Admin"), other = await register("other@example.test", "Other"), weekly = await register("weekly@example.test", "Weekly");
    await exec("UPDATE users SET is_admin = 1 WHERE uuid IN (?, ?, ?)", admin.uuid, other.uuid, weekly.uuid);
    expect((await ok("GET", "/api/auth/me", { headers: admin.headers })).emails).toEqual({ friend_request: "now", friend_suggestions: "weekly", lounge_activity: "daily", friend_dig: "daily", dig_reply: "now", mention: "now", feedback_report: "now" });
    await ok("PUT", "/api/auth/profile", { headers: admin.headers, json: { emails: { feedback_report: "never" } } });
    await ok("PUT", "/api/auth/profile", { headers: weekly.headers, json: { emails: { feedback_report: "weekly" } } });
    await ok("POST", "/api/feedback", { json: { content: "Cannot sign in" } });
    expect(await count("notifications", "content LIKE 'Feedback%'")).toBe(3);
    expect((await rows("SELECT payload FROM jobs WHERE kind = 'send_email'")).map((j) => JSON.parse(j.payload as string).to)).toEqual(["other@example.test"]);
    expect(await rows("SELECT user_uuid, kind, subject FROM email_held")).toEqual([{ user_uuid: weekly.uuid, kind: "feedback_report", subject: "Papol feedback: Cannot sign in" }]);
  });

  it("keeps where the reporter was and what they had just done, and mails it", async () => {
    const admin = await register("admin@example.test", "Admin"), reporter = await register("reporter@example.test", "Reporter");
    await exec("UPDATE users SET is_admin = 1 WHERE uuid = ?", admin.uuid);
    const context = {
      app: "viewer", runtime: "web", window: null, version: "abc1234", page: "/viewer/p1", title: "Effect Handlers, Evidently",
      project: "Effects", viewport: "1440×900 at 2x", browser: "Chrome 131", system: "macOS", language: "en-US", online: true, sent_at: 100_000,
      trail: [{ at: 10_000, kind: "open", what: "/nook" }, { at: 95_000, kind: "click", what: 'button "Feedback"' }],
    };
    const sent = await ok("POST", "/api/feedback", { headers: reporter.headers, json: { content: "Boxes overlap", page: "/viewer/p1", context } });
    expect(sent.context).toEqual(context);
    const listed = (await ok("GET", "/api/admin/feedback", { headers: admin.headers }))[0];
    expect(listed.context).toEqual(context);
    const [mail] = (await rows("SELECT payload FROM jobs WHERE kind = 'send_email'")).map((j) => JSON.parse(j.payload as string));
    expect(mail.body).toContain('Where: /viewer/p1 "Effect Handlers, Evidently" in Effects');
    expect(mail.body).toContain("App: Web · viewer · abc1234");
    expect(mail.body).toContain("Device: Chrome 131 on macOS · 1440×900 at 2x · en-US");
    expect(mail.body).toContain('  1m 30s before: opened /nook\n  5s before: pressed button "Feedback"');
    const bad = await call("POST", "/api/feedback", { json: { content: "x", context: { ...context, trail: [{ at: 1, kind: "typed", what: "secret" }] } } });
    expect(bad.status).toBe(422);
  });
});
