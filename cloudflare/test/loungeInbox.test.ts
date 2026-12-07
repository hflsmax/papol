// What the Lounge marks as new is not said in the inbox too: a reply in
// a thread, a name in one, a post in a dig, a friend's dig on a paper in
// one's nook. Each is checked both ways: the row wears the mark, and no
// line is written. It is so before the first visit to the Lounge too:
// to one who has never opened it, all of it is new.
import { createExecutionContext, createScheduledController, env, waitOnExecutionContext } from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";

import worker from "../src/index";
import { DAILY_CRON } from "../src/jobs/digests";
import { claim, type Job } from "../src/jobs/queue";
import { runOne } from "../src/jobs/run";
import { count, defaultShelf, exec, ok, paperWithCopy, register, rows, type Account } from "./helpers";

const digest = (letter: string) => letter.repeat(64);
const name = (letter: string) => digest(letter).slice(0, 32);
const opens = (account: Account) => ok("POST", "/api/room/seen", { headers: account.headers });
const inbox = async (account: Account) => ((await ok("GET", "/api/notifications", { headers: account.headers })).notifications as any[]).map((n) => n.kind).filter(Boolean);
const marked = async (account: Account) => ((await ok("GET", "/api/room", { headers: account.headers })).rows as any[]).filter((r) => r.is_new).map((r) => r.kind);
const dot = async (account: Account) => (await ok("GET", "/api/room/news", { headers: account.headers })).news;
const mailed = async () => (await rows<{ payload: string }>("SELECT payload FROM jobs WHERE kind = 'send_email' ORDER BY created_at, uuid")).map((j) => JSON.parse(j.payload)).map((m) => [m.to, m.subject]);
// The Lounge counts news from the visit: let the clock move on from it.
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

async function befriend(a: Account, b: Account) {
  await ok("POST", `/api/friends/${b.uuid}`, { headers: a.headers });
  await ok("POST", `/api/friends/${a.uuid}/accept`, { headers: b.headers });
  await exec("DELETE FROM notifications WHERE kind IN ('friend_request', 'friend_accepted')");
  await exec("DELETE FROM jobs WHERE kind = 'send_email'");
}

describe("what the Lounge marks is not in the inbox too", () => {
  it("a reply in a thread, and a name in one, are marked in the Lounge alone, opened yet or not", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace"), alan = await register("alan@example.test", "Alan");
    await befriend(ada, grace);
    await befriend(ada, alan);
    await exec("DELETE FROM notifications");
    const thread = await ok("POST", "/api/threads", { headers: ada.headers, json: { words: "Does this hold?" } });

    // Ada has never opened the Lounge: the reply is marked there all the same, and her inbox does not say it.
    await ok("POST", `/api/threads/${thread.uuid}/replies`, { headers: grace.headers, json: { body: "It does." } });
    expect(await marked(ada)).toEqual(["thread"]);
    expect(await dot(ada)).toBe(true);
    expect(await inbox(ada)).toEqual([]);

    // Once she has, it is the same. Grace, who never opened it, has no line either.
    await opens(ada);
    await tick();
    await ok("POST", `/api/threads/${thread.uuid}/replies`, { headers: alan.headers, json: { body: "Agreed." } });
    expect(await marked(ada)).toEqual(["thread"]);
    expect(await dot(ada)).toBe(true);
    expect(await inbox(ada)).toEqual([]);
    expect(await marked(grace)).toEqual(["thread"]);
    expect(await inbox(grace)).toEqual([]);
    // The email still goes, as often as she chose: at once.
    expect(await mailed()).toContainEqual(["ada@example.test", "Alan replied in your thread on Papol"]);

    // A name in a reply, or in a thread just started, is marked the same way.
    await opens(grace);
    await tick();
    await ok("POST", `/api/threads/${thread.uuid}/replies`, { headers: ada.headers, json: { body: "@Grace what of the loop?", mentions: [grace.uuid] } });
    const second = await ok("POST", "/api/threads", { headers: ada.headers, json: { words: "And this, @Grace?", mentions: [grace.uuid] } });
    expect(await marked(grace)).toEqual(["thread", "thread"]);
    expect(await inbox(grace)).toEqual([]);
    expect((await mailed()).filter(([to, subject]) => to === "grace@example.test" && subject === "Ada mentioned you on Papol")).toHaveLength(2);

    // Rewording is not news: the Lounge marks nothing, so a name added then is said in the inbox.
    expect(await inbox(alan)).toEqual([]);
    await opens(alan);
    await tick();
    await ok("PUT", `/api/threads/${second.uuid}`, { headers: ada.headers, json: { words: "And this, @Grace and @Alan?", mentions: [grace.uuid, alan.uuid] } });
    expect(await marked(alan)).toEqual([]);
    expect(await inbox(alan)).toEqual(["mention"]);
  });

  it("a friend's dig is marked nowhere, and a post in a dig I am in is marked in the Lounge alone", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace"), alan = await register("alan@example.test", "Alan");
    await paperWithCopy(ada, digest("a"), "Out in the open", { shelfUuid: await defaultShelf(ada) });
    await befriend(ada, grace);
    await befriend(ada, alan);
    for (const keeper of [grace, alan]) await ok("POST", `/api/papers/${name("a")}/add-to-nook`, { headers: keeper.headers, json: {} });
    await exec("DELETE FROM notifications");

    // Grace has opened the Lounge: the dig is no news to her, there or in the inbox. Alan never has: the
    // paper Ada added is still news to him, and the dig adds no line to his inbox.
    await opens(grace);
    await opens(ada);
    await tick();
    const dig = await ok("POST", "/api/digs", { headers: ada.headers, json: { subject: `paper:${digest("a")}`, text: "The bound in section 3 is loose" } });
    expect(await marked(grace)).toEqual([]);
    expect(await dot(grace)).toBe(false);
    expect(await inbox(grace)).toEqual([]);
    expect(await marked(alan)).toContain("paper");
    expect(await inbox(alan)).toEqual([]);

    // A post in Ada's dig is a line of her Lounge, marked, and not of her inbox.
    await ok("POST", `/api/digs/${dig.uuid}/posts`, { headers: grace.headers, json: { body: "Tight for d = 2 though" } });
    expect(await marked(ada)).toEqual(["paper"]);
    expect(await inbox(ada)).toEqual([]);
    expect(await mailed()).toContainEqual(["ada@example.test", "Grace replied in your dig on Papol"]);
    // Grace posted in it, so Ada's answer is news to her: marked, no line. Naming her is the same.
    await opens(grace);
    await tick();
    await ok("POST", `/api/digs/${dig.uuid}/posts`, { headers: ada.headers, json: { body: "Fair" } });
    await ok("POST", `/api/digs/${dig.uuid}/posts`, { headers: ada.headers, json: { body: "@Grace see lemma 2", mentions: [grace.uuid] } });
    expect(await marked(grace)).toEqual(["paper"]);
    expect(await inbox(grace)).toEqual([]);
    expect((await mailed()).filter(([to]) => to === "grace@example.test").map(([, subject]) => subject)).toEqual(["Ada replied in a dig you posted in on Papol", "Ada mentioned you on Papol"]);
    expect(await count("notifications")).toBe(0);
  });

  it("a reply is news to whoever set an emoji in the thread or the dig, as to whoever replied", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace"), alan = await register("alan@example.test", "Alan");
    await paperWithCopy(ada, digest("a"), "Out in the open", { shelfUuid: await defaultShelf(ada) });
    await befriend(ada, grace);
    await befriend(ada, alan);
    const react = (who: Account, kind: string, on: string) => ok("PUT", `/api/reactions/${kind}/${on}`, { headers: who.headers, json: { emoji: "👍" } });
    const to = async (address: string) => (await mailed()).filter(([sent]) => sent === address).map(([, subject]) => subject);

    // Grace set an emoji on Ada's thread and wrote nothing; Alan only reads it.
    const thread = await ok("POST", "/api/threads", { headers: ada.headers, json: { words: "Does this hold?" } });
    await react(grace, "thread", thread.uuid);
    await exec("DELETE FROM notifications");
    await ok("POST", `/api/threads/${thread.uuid}/replies`, { headers: ada.headers, json: { body: "I think it does." } });
    expect(await to("grace@example.test")).toEqual(["Ada replied in a thread you reacted to on Papol"]);
    expect(await to("alan@example.test")).toEqual([]);
    expect(await marked(grace)).toContain("thread");
    expect(await inbox(grace)).toEqual([]);
    // An emoji on a reply counts the same, and one taken back counts no more.
    const said = (await ok("GET", `/api/threads/${thread.uuid}`, { headers: alan.headers })).replies[0];
    await react(alan, "reply", said.uuid);
    await ok("DELETE", `/api/reactions/thread/${thread.uuid}?emoji=${encodeURIComponent("👍")}`, { headers: grace.headers });
    await ok("POST", `/api/threads/${thread.uuid}/replies`, { headers: ada.headers, json: { body: "Yes, it does." } });
    expect(await to("alan@example.test")).toEqual(["Ada replied in a thread you reacted to on Papol"]);
    expect(await to("grace@example.test")).toHaveLength(1);

    // In a dig: Alan set an emoji on Ada's dig, and Grace's post is news to him as to Ada.
    const dig = await ok("POST", "/api/digs", { headers: ada.headers, json: { subject: `paper:${digest("a")}`, text: "The bound in section 3 is loose" } });
    await react(alan, "dig", dig.uuid);
    await exec("DELETE FROM notifications");
    await ok("POST", `/api/digs/${dig.uuid}/posts`, { headers: grace.headers, json: { body: "Tight for d = 2 though" } });
    expect((await to("alan@example.test")).slice(1)).toEqual(["Grace replied in a dig you reacted to on Papol"]);
    expect(await to("ada@example.test")).toEqual(["Grace replied in your dig on Papol"]);
    expect(await count("notifications")).toBe(0);
  });

  it("an email held for the day is not sent once the Lounge was opened", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace"), alan = await register("alan@example.test", "Alan");
    await befriend(ada, grace);
    await befriend(ada, alan);
    const thread = await ok("POST", "/api/threads", { headers: ada.headers, json: { words: "Does this hold?" } });
    await ok("POST", `/api/threads/${thread.uuid}/replies`, { headers: alan.headers, json: { body: "Perhaps." } });
    for (const who of [ada, alan]) {
      await ok("PUT", "/api/auth/profile", { headers: who.headers, json: { emails: { thread_activity: "daily" } } });
      await opens(who);
    }
    await tick();
    await ok("POST", `/api/threads/${thread.uuid}/replies`, { headers: grace.headers, json: { body: "It does." } });
    expect(await rows("SELECT user_uuid, notification_uuid FROM email_held ORDER BY user_uuid")).toEqual(
      [ada.uuid, alan.uuid].sort().map((user_uuid) => ({ user_uuid, notification_uuid: null })));
    // Ada opens the Lounge and sees it there; Alan does not.
    await tick();
    await opens(ada);

    const calls: any[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      calls.push(...JSON.parse(String(init.body)));
      return new Response('{"data":[]}', { status: 200 });
    });
    const ctx = createExecutionContext();
    await worker.scheduled(createScheduledController({ cron: DAILY_CRON, scheduledTime: Date.UTC(2026, 10, 24, 14) }), env, ctx);
    await waitOnExecutionContext(ctx);
    const queued = await rows<{ uuid: string }>("SELECT uuid FROM jobs WHERE kind = 'send_digests' AND status = 'queued'");
    await runOne({ ...env, EMAIL_API_URL: "https://mail.example.test/emails", EMAIL_API_KEY: "key", EMAIL_FROM: "papol@example.test" } as Env, await claim(env.DB, queued[0].uuid, "test") as Job);
    vi.unstubAllGlobals();
    expect(calls.map((m) => [m.to[0], m.subject])).toEqual([["alan@example.test", "Grace replied in a thread you replied in on Papol"]]);
    expect(await count("email_held")).toBe(0);
  });
});
