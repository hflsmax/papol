// The queue on Workers: what the API writes, what a wake-up runs, what
// the sweep rescues, and the mail.
import { createExecutionContext, createMessageBatch, createScheduledController, env, getQueueResult, waitOnExecutionContext } from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";

import worker from "../src/index";
import { sentEmails } from "../src/jobs/mail";
import { queueAnnouncement, queueEmail } from "../src/jobs/notifications";
import { claim, enqueue, forgetFinished, JobError, LEASE_MS, type Job } from "../src/jobs/queue";
import { HANDLERS, runOne, SWEEP_CRON, type Wakeup } from "../src/jobs/run";
import { call, count, exec, ok, register, row, rows, uuid } from "./helpers";

// The email API, stood in for: what was posted, and what it answers.
const posted: unknown[] = [];
function emailApi(status = 200, body = '{"id":"m1"}') {
  posted.length = 0;
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    expect(new Headers(init.headers).get("user-agent")).toBe("Papol/1.0");
    posted.push(JSON.parse(String(init.body)));
    return new Response(body, { status });
  });
}

async function job(id: string): Promise<Job> {
  return (await row<Job>("SELECT * FROM jobs WHERE uuid = ?", id))!;
}

// A wake-up arriving at the consumer for these jobs.
async function woken(...uuids: string[]) {
  const batch = createMessageBatch<Wakeup>("papol-jobs", uuids.map((id) => ({ id: uuid(), timestamp: new Date(), body: { job: id }, attempts: 1 })));
  const ctx = createExecutionContext();
  await worker.queue(batch, env, ctx);
  return getQueueResult(batch, ctx);
}

async function cron(expression: string, at = new Date()) {
  const ctx = createExecutionContext();
  await worker.scheduled(createScheduledController({ cron: expression, scheduledTime: at.getTime() }), env, ctx);
  await waitOnExecutionContext(ctx);
}

const noop = async () => ({ ran: true });

describe("the queue", () => {
  it("runs a job a wake-up names, once, and acks the message either way", async () => {
    HANDLERS.noop = noop;
    const queued = enqueue(env.DB, "noop", { n: 1 });
    await queued.statement.run();
    expect((await job(queued.uuid)).status).toBe("queued");
    const result = await woken(queued.uuid);
    expect(result.ackAll || result.explicitAcks.length === 1).toBe(true);
    expect((await job(queued.uuid))).toMatchObject({ status: "done", result: JSON.stringify({ ran: true }), attempts: 1 });
    // The same wake-up again finds nothing to claim.
    await woken(queued.uuid, uuid());
    expect((await job(queued.uuid)).attempts).toBe(1);
  });

  it("holds one live job under a key, and lets a finished one free it", async () => {
    HANDLERS.noop = noop;
    const first = enqueue(env.DB, "noop", {}, { key: "once" });
    const again = enqueue(env.DB, "noop", {}, { key: "once" });
    await env.DB.batch([first.statement, again.statement]);
    expect(await count("jobs", "\"key\" = 'once'")).toBe(1);
    await woken(first.uuid, again.uuid);
    const after = enqueue(env.DB, "noop", {}, { key: "once" });
    await after.statement.run();
    expect(await count("jobs", "\"key\" = 'once'")).toBe(2);
  });

  it("is not due before its time", async () => {
    const later = enqueue(env.DB, "noop", {}, { runAt: new Date(Date.now() + 3600_000).toISOString() });
    await later.statement.run();
    expect(await claim(env.DB, later.uuid, "test")).toBeNull();
    expect((await job(later.uuid)).status).toBe("queued");
  });

  it("takes an abandoned job up once more, then fails it", async () => {
    const queued = enqueue(env.DB, "noop", {});
    await queued.statement.run();
    const claimed = await claim(env.DB, queued.uuid, "first");
    expect(claimed).toMatchObject({ status: "running", attempts: 1 });
    expect(await claim(env.DB, queued.uuid, "second")).toBeNull(); // still leased
    await exec("UPDATE jobs SET started_at = ? WHERE uuid = ?", new Date(Date.now() - LEASE_MS - 60_000).toISOString(), queued.uuid);
    expect(await claim(env.DB, queued.uuid, "second")).toMatchObject({ worker: "second", attempts: 2 });
    await exec("UPDATE jobs SET started_at = ? WHERE uuid = ?", new Date(Date.now() - LEASE_MS - 60_000).toISOString(), queued.uuid);
    expect(await claim(env.DB, queued.uuid, "third")).toBeNull();
    expect(await job(queued.uuid)).toMatchObject({ status: "failed", error: "Abandoned by its worker 2 times" });
  });

  it("fails a kind no worker knows rather than leaving it", async () => {
    const queued = enqueue(env.DB, "carrier_pigeon", {});
    await queued.statement.run();
    await woken(queued.uuid);
    expect(await job(queued.uuid)).toMatchObject({ status: "failed", error: "No worker knows the job kind 'carrier_pigeon'" });
  });

  it("records why a handler failed, as it said or as it crashed", async () => {
    HANDLERS.said = async () => { throw new JobError("Metadata lookup failed"); };
    HANDLERS.crashed = async () => { throw new RangeError("the disk is on fire"); };
    const said = enqueue(env.DB, "said", {}), crashed = enqueue(env.DB, "crashed", {});
    await env.DB.batch([said.statement, crashed.statement]);
    await woken(said.uuid, crashed.uuid);
    expect((await job(said.uuid)).error).toBe("Metadata lookup failed");
    expect((await job(crashed.uuid)).error).toBe("the disk is on fire");
  });

  it("sweeps up what nobody was woken for, and what a dead consumer left", async () => {
    HANDLERS.noop = noop;
    const forgotten = enqueue(env.DB, "noop", {});
    const abandoned = enqueue(env.DB, "noop", {});
    const notYet = enqueue(env.DB, "noop", {}, { runAt: new Date(Date.now() + 3600_000).toISOString() });
    await env.DB.batch([forgotten.statement, abandoned.statement, notYet.statement]);
    await exec("UPDATE jobs SET status = 'running', attempts = 1, started_at = ? WHERE uuid = ?", new Date(Date.now() - LEASE_MS - 60_000).toISOString(), abandoned.uuid);
    await cron(SWEEP_CRON);
    expect((await job(forgotten.uuid)).status).toBe("done");
    expect((await job(abandoned.uuid))).toMatchObject({ status: "done", attempts: 2 });
    expect((await job(notYet.uuid)).status).toBe("queued");
  });

  it("answers the job's owner, and nobody else", async () => {
    const account = await register(), other = await register();
    const theirs = enqueue(env.DB, "noop", {}, { userUuid: account.uuid });
    const nobodys = enqueue(env.DB, "noop", {});
    await env.DB.batch([theirs.statement, nobodys.statement]);
    expect(await ok("GET", `/api/jobs/${theirs.uuid}`, { headers: account.headers })).toEqual({
      uuid: theirs.uuid, kind: "noop", status: "queued", detail: null, result: null,
    });
    expect((await call("GET", `/api/jobs/${theirs.uuid}`, { headers: other.headers })).status).toBe(404);
    expect((await call("GET", `/api/jobs/${nobodys.uuid}`, { headers: account.headers })).status).toBe(404);
    expect((await call("GET", `/api/jobs/${theirs.uuid}`)).status).toBe(401);
    HANDLERS.noop = noop;
    await woken(theirs.uuid);
    expect((await ok("GET", `/api/jobs/${theirs.uuid}`, { headers: account.headers })).status).toBe("done");
  });

  it("lets go of the jobs that ended long ago, and of no other", async () => {
    const days = (n: number) => new Date(Date.now() - n * 24 * 60 * 60 * 1000).toISOString();
    const made = async (status: string, finished: string | null) => {
      const queued = enqueue(env.DB, "old.job", {});
      await queued.statement.run();
      await exec("UPDATE jobs SET status = ?, finished_at = ?, run_at = ?, created_at = ? WHERE uuid = ?", status, finished, finished ?? days(200), days(200), queued.uuid);
      return queued.uuid;
    };
    const done = await made("done", days(91)), failed = await made("failed", days(120));
    const recent = await made("done", days(89)), waiting = await made("queued", null), running = await made("running", null);
    expect(await forgetFinished(env.DB)).toBeGreaterThanOrEqual(2);
    expect(await job(done)).toBeNull();
    expect(await job(failed)).toBeNull();
    for (const kept of [recent, waiting, running]) expect(await job(kept)).not.toBeNull();
  });
});

describe("mail", () => {
  const configured = { EMAIL_API_URL: "https://mail.example.test/emails", EMAIL_API_KEY: "key", EMAIL_FROM: "papol@example.test" };

  it("sends one job's mail through the email API", async () => {
    const queued = await queueEmail(env.DB, "password_reset", { email: "reader@example.test" }, "Papol: 1 new message today", "Hello: https://papol.io/reset?a=1&b=2.");
    await queued.statement.run();
    emailApi();
    await runOne({ ...env, ...configured } as Env, await claim(env.DB, queued.wake[0], "test") as Job);
    expect(posted).toEqual([{ from: "papol@example.test", to: ["reader@example.test"], subject: "Papol: 1 new message today", text: "Hello: https://papol.io/reset?a=1&b=2.", html: expect.stringContaining('Hello: <a href="https://papol.io/reset?a=1&amp;b=2" style="color:#1a5fb4;">https://papol.io/reset?a=1&amp;b=2</a>.') }]);
    expect((await job(queued.wake[0])).status).toBe("done");
  });

  it("fails the job when the mail cannot be sent", async () => {
    const queued = await queueEmail(env.DB, "password_reset", { email: "reader@example.test" }, "Subject", "Body");
    await queued.statement.run();
    emailApi(502, "bad gateway");
    await runOne({ ...env, ...configured } as Env, await claim(env.DB, queued.wake[0], "test") as Job);
    expect(await job(queued.wake[0])).toMatchObject({ status: "failed", error: "Email to reader@example.test failed: 502 bad gateway" });
  });

  it("sends now, holds or drops by how often its recipient chose the kind, and always sends a kind nobody chooses", async () => {
    const reader = await register("reader@example.test");
    const to = { uuid: reader.uuid, email: "reader@example.test" };
    const chose = async (kind: string, often: string) => { await exec("DELETE FROM user_preferences"); await exec("INSERT INTO user_preferences (user_uuid, name, value, at) VALUES (?, ?, ?, ?)", reader.uuid, `email.${kind}`, JSON.stringify(often), new Date().toISOString()); };
    await chose("friend_request", "never");
    expect(await queueEmail(env.DB, "friend_request", to, "Subject", "Body")).toBeNull();
    // Where the kind starts: now. So is what is not a frequency at all.
    await exec("DELETE FROM user_preferences");
    expect((await queueEmail(env.DB, "friend_request", to, "Subject", "Body"))!.wake).toHaveLength(1);
    await chose("friend_request", "hourly");
    expect((await queueEmail(env.DB, "friend_request", to, "Subject", "Body"))!.wake).toHaveLength(1);
    // A kind nobody chooses is sent whatever is kept under its name.
    await chose("password_reset", "never");
    expect((await queueEmail(env.DB, "password_reset", to, "Subject", "Body")).wake).toHaveLength(1);
    // Daily or weekly, it is held, and no job is made.
    await chose("friend_request", "daily");
    const held = (await queueEmail(env.DB, "friend_request", to, "Subject", "Body"))!;
    expect(held.wake).toEqual([]);
    await held.statement.run();
    expect(await rows("SELECT user_uuid, kind, subject, body FROM email_held")).toEqual([{ user_uuid: reader.uuid, kind: "friend_request", subject: "Subject", body: "Body" }]);
    expect(await count("jobs")).toBe(0);
  });

  it("skips, not fails, when no email API is configured", async () => {
    const queued = await queueEmail(env.DB, "password_reset", { email: "reader@example.test" }, "Subject", "Body");
    await queued.statement.run();
    await woken(queued.wake[0]);
    expect(await job(queued.wake[0])).toMatchObject({ status: "done", result: JSON.stringify({ sent: false, skipped: "Email not configured" }) });
  });

  it("sends an announcement as batches of a hundred, one email per recipient", async () => {
    const calls: { url: string; body: any[] }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      expect(new Headers(init.headers).get("user-agent")).toBe("Papol/1.0");
      calls.push({ url, body: JSON.parse(String(init.body)) });
      return new Response('{"data":[]}');
    });
    const to = Array.from({ length: 150 }, (_, i) => `reader${i}@example.test`);
    const queued = queueAnnouncement(env.DB, to, "Papol is live", "Hello");
    await queued.statement.run();
    await runOne({ ...env, ...configured } as Env, await claim(env.DB, queued.uuid, "test") as Job);
    expect(calls.map((c) => [c.url, c.body.length])).toEqual([["https://mail.example.test/emails/batch", 100], ["https://mail.example.test/emails/batch", 50]]);
    expect(calls[0].body[0]).toMatchObject({ from: "papol@example.test", to: ["reader0@example.test"], subject: "Papol is live", text: "Hello" });
    expect(calls[0].body[0].html).toContain(">Hello</p>");
    expect(await job(queued.uuid)).toMatchObject({ status: "done", result: JSON.stringify({ sent: true, recipients: 150 }) });
  });

  it("reads back what was sent, page by page", async () => {
    const urls: string[] = [];
    const email = (id: string) => ({ id, to: ["a@example.test"], from: "papol@example.test", subject: "S", created_at: "2026-09-22 09:50:31.069000+00", last_event: "delivered" });
    vi.stubGlobal("fetch", async (url: string) => {
      urls.push(url);
      return Response.json(url.includes("after=") ? { data: [email("3")], has_more: false } : { data: [email("1"), email("2")], has_more: true });
    });
    expect((await sentEmails({ ...env, ...configured } as Env)).map((e) => e.id)).toEqual(["1", "2", "3"]);
    expect(urls).toEqual(["https://mail.example.test/emails?limit=100", "https://mail.example.test/emails?limit=100&after=2"]);
  });
});
