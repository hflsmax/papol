// The day's and the week's email: what users chose to be sent daily or
// weekly, held, and sent by the daily cron or the Sunday evening one.
import { createExecutionContext, createScheduledController, env, waitOnExecutionContext } from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";

import worker from "../src/index";
import { DAILY_CRON, WEEKLY_CRON } from "../src/jobs/digests";
import { claim, type Job } from "../src/jobs/queue";
import { runOne } from "../src/jobs/run";
import { count, exec, ok, register, row, rows, type Account } from "./helpers";

describe("email held for the day or the week", () => {
  const configured = { EMAIL_API_URL: "https://mail.example.test/emails", EMAIL_API_KEY: "key", EMAIL_FROM: "papol@example.test" };
  const calls: { url: string; body: any[] }[] = [];
  function emailApi(status = 200) {
    calls.length = 0;
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({ url, body: JSON.parse(String(init.body)) });
      return new Response('{"data":[]}', { status });
    });
  }
  const sent = () => calls.flatMap((c) => c.body);
  const SUNDAY = Date.UTC(2026, 10, 22, 23), TUESDAY = Date.UTC(2026, 10, 24, 14);

  // A day's cron (the week's, on Sunday evening), then the digest job it queued run with mail configured.
  async function day(scheduledTime: number, mailEnv: Env = { ...env, ...configured } as Env) {
    const ctx = createExecutionContext();
    await worker.scheduled(createScheduledController({ cron: scheduledTime === SUNDAY ? WEEKLY_CRON : DAILY_CRON, scheduledTime }), env, ctx);
    await waitOnExecutionContext(ctx);
    const queued = await rows<{ uuid: string }>("SELECT uuid FROM jobs WHERE kind = 'send_digests' AND status = 'queued' ORDER BY created_at");
    expect(queued.length).toBe(1);
    await runOne(mailEnv, await claim(env.DB, queued[0].uuid, "test") as Job);
    return row<Job>("SELECT * FROM jobs WHERE uuid = ?", queued[0].uuid);
  }
  const choose = (account: Account, emails: object) => ok("PUT", "/api/auth/profile", { headers: account.headers, json: { emails } });
  const ask = (asker: Account, asked: Account) => ok("POST", `/api/friends/${asked.uuid}`, { headers: asker.headers });

  it("goes daily to whoever chose every day, and on Sunday evening to whoever chose every week", async () => {
    const daily = await register("daily@example.test", "Daily"), weekly = await register("weekly@example.test", "Weekly");
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace");
    await choose(daily, { friend_request: "daily" });
    await choose(weekly, { friend_request: "weekly" });
    await ask(ada, daily);
    await ask(ada, weekly);
    await ask(grace, weekly);
    expect(await count("jobs", "kind = 'send_email'")).toBe(0);

    // Tuesday: the daily one, as the email it would have been. The weekly waits.
    emailApi();
    expect(await day(TUESDAY)).toMatchObject({ status: "done", result: JSON.stringify({ sent: true, users: 2, emails: 1 }) });
    expect(sent().map((m) => [m.to[0], m.subject])).toEqual([["daily@example.test", "Ada wants to be friends on Papol"]]);
    expect(sent()[0].text).toContain("Ada sent you a friend request on Papol.");
    expect(await rows("SELECT DISTINCT user_uuid FROM email_held")).toEqual([{ user_uuid: weekly.uuid }]);

    // Sunday evening: the week's, several of a kind as one email, signed
    // once. What is sent daily waits for the day's.
    await ask(grace, daily);
    emailApi();
    await day(SUNDAY);
    expect(sent().map((m) => [m.to[0], m.subject])).toEqual([["weekly@example.test", "2 new friend requests on Papol"]]);
    const text: string = sent()[0].text;
    expect(text).toContain("Ada wants to be friends on Papol\n\nAda sent you a friend request on Papol.");
    expect(text).toContain("Grace wants to be friends on Papol");
    expect(text.match(/— Papol/g)).toHaveLength(1);
    expect(await rows("SELECT DISTINCT user_uuid FROM email_held")).toEqual([{ user_uuid: daily.uuid }]);
    emailApi();
    await day(TUESDAY);
    expect(sent().map((m) => [m.to[0], m.subject])).toEqual([["daily@example.test", "Grace wants to be friends on Papol"]]);
    expect(await count("email_held")).toBe(0);

    // Nothing held, nothing sent.
    emailApi();
    expect(await day(SUNDAY)).toMatchObject({ result: JSON.stringify({ sent: true, users: 0, emails: 0 }) });
    expect(calls).toEqual([]);
  });

  it("asks how often when it sends: never lets go of what waited, at once sends it", async () => {
    const quiet = await register("quiet@example.test", "Quiet"), eager = await register("eager@example.test", "Eager"), ada = await register("ada@example.test", "Ada");
    await choose(quiet, { friend_request: "weekly" });
    await choose(eager, { friend_request: "weekly" });
    await ask(ada, quiet);
    await ask(ada, eager);
    await choose(quiet, { friend_request: "never" });
    await choose(eager, { friend_request: "now" });
    emailApi();
    await day(TUESDAY);
    expect(sent().map((m) => m.to[0])).toEqual(["eager@example.test"]);
    expect(await count("email_held")).toBe(0);
  });

  it("keeps what is held when the mail cannot be sent, or is not configured", async () => {
    const daily = await register("daily@example.test", "Daily"), ada = await register("ada@example.test", "Ada");
    await choose(daily, { friend_request: "daily" });
    await ask(ada, daily);
    expect(await day(TUESDAY, env)).toMatchObject({ status: "done", result: JSON.stringify({ sent: false, skipped: "Email not configured" }) });
    emailApi(502);
    expect(await day(TUESDAY)).toMatchObject({ status: "failed" });
    expect(await count("email_held")).toBe(1);
    emailApi();
    await day(TUESDAY);
    expect(sent().length).toBe(1);
    expect(await count("email_held")).toBe(0);
  });

  it("leaves out what was read in the inbox, or answered there, and sends nothing when that is all of it", async () => {
    const daily = await register("daily@example.test", "Daily"), ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace"), alan = await register("alan@example.test", "Alan");
    await choose(daily, { friend_request: "daily" });
    await ask(ada, daily);
    await ask(grace, daily);
    await ask(alan, daily);
    expect(await count("email_held", "notification_uuid IS NOT NULL")).toBe(3);
    // Ada's line is read, Grace's request is answered: Alan's alone is sent.
    const lines = (await ok("GET", "/api/notifications", { headers: daily.headers })).notifications as any[];
    await ok("POST", `/api/notifications/${lines.find((n) => n.actor.uuid === ada.uuid).uuid}/read`, { headers: daily.headers });
    await ok("POST", `/api/friends/${grace.uuid}/accept`, { headers: daily.headers });
    emailApi();
    await day(TUESDAY);
    expect(sent().map((m) => [m.to[0], m.subject])).toEqual([["daily@example.test", "Alan wants to be friends on Papol"]]);
    expect(await count("email_held")).toBe(0);

    // Everything read: no email, and nothing left held. A weekly one read goes on any day.
    await choose(daily, { friend_request: "weekly" });
    const eve = await register("eve@example.test", "Eve");
    await ask(eve, daily);
    expect(await count("email_held")).toBe(1);
    await ok("POST", "/api/notifications/read", { headers: daily.headers });
    emailApi();
    expect(await day(TUESDAY)).toMatchObject({ result: JSON.stringify({ sent: true, users: 1, emails: 0 }) });
    expect(calls).toEqual([]);
    expect(await count("email_held")).toBe(0);
  });

  it("gathers an admin's feedback reports", async () => {
    const admin = await register("admin@example.test", "Admin");
    await exec("UPDATE users SET is_admin = 1 WHERE uuid = ?", admin.uuid);
    await choose(admin, { feedback_report: "daily" });
    await ok("POST", "/api/feedback", { json: { content: "Cannot sign in" } });
    await ok("POST", "/api/feedback", { json: { content: "Boxes overlap" } });
    emailApi();
    await day(TUESDAY);
    expect(sent().map((m) => [m.to[0], m.subject])).toEqual([["admin@example.test", "2 new feedback reports for Papol"]]);
    expect(sent()[0].text).toContain("Papol feedback: Cannot sign in");
    expect(sent()[0].text).toContain("Papol feedback: Boxes overlap");
  });

  // The reminder job the daily cron queued, run with mail configured.
  async function remind(scheduledTime = TUESDAY) {
    const ctx = createExecutionContext();
    await worker.scheduled(createScheduledController({ cron: scheduledTime === SUNDAY ? WEEKLY_CRON : DAILY_CRON, scheduledTime }), env, ctx);
    await waitOnExecutionContext(ctx);
    const queued = await rows<{ uuid: string }>("SELECT uuid FROM jobs WHERE kind = 'remind_friend_requests' AND status = 'queued'");
    for (const job of queued) await runOne({ ...env, ...configured } as Env, await claim(env.DB, job.uuid, "test") as Job);
    return queued.length;
  }

  it("reminds once of a friend request that waited three days, with the link that answers it", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace");
    const quiet = await register("quiet@example.test", "Quiet"), old = await register("old@example.test", "Old"), late = await register("late@example.test", "Late");
    await choose(quiet, { friend_request: "never" });
    for (const asked of [grace, quiet, old, late]) await ask(ada, asked);
    // The week's run reminds nobody, and nothing is due yet on the day's.
    emailApi();
    expect(await remind(SUNDAY)).toBe(0);
    expect(await remind()).toBe(1);
    expect(calls).toEqual([]);

    // Three days on: Grace, and Old, whose request was made before requests had a link.
    // Not Quiet, who is never emailed of requests, nor Late, who answered.
    await exec("UPDATE friendships SET created_at = datetime('now', '-4 days')");
    await exec("UPDATE friendships SET answer_token = NULL WHERE asked_uuid = ?", old.uuid);
    await ok("POST", `/api/friends/${ada.uuid}/accept`, { headers: late.headers });
    const graceToken = (await row<{ answer_token: string }>("SELECT answer_token FROM friendships WHERE asked_uuid = ?", grace.uuid))!.answer_token;
    emailApi();
    await remind();
    expect(sent().map((m) => [m.to[0], m.subject]).sort()).toEqual([
      ["grace@example.test", "Ada is still waiting to be friends on Papol"], ["old@example.test", "Ada is still waiting to be friends on Papol"]]);
    const toGrace: string = sent().find((m) => m.to[0] === "grace@example.test").text;
    expect(toGrace).toContain("Ada sent you a friend request on Papol and is still waiting for your answer.");
    expect(toGrace).toContain(`/friend-request/${graceToken}\n`);
    expect(toGrace).toContain("We won’t remind you of this request again.");
    // Old's link was made for the reminder, and answers the request.
    const oldToken = sent().find((m) => m.to[0] === "old@example.test").text.match(/\/friend-request\/([0-9a-f]{64})\n/)[1];
    expect(await ok("POST", `/api/friend-requests/${oldToken}/accept`)).toMatchObject({ state: "friends" });

    // Once: the next day says nothing more to Grace.
    emailApi();
    await remind();
    expect(calls).toEqual([]);
    expect(await count("friendships", "reminded_at IS NOT NULL")).toBe(2);
  });
});
