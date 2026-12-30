// The email of the Lounge: what a user's friends did there since the
// last, once a day to begin with, and only when there is something new.
import { createExecutionContext, createScheduledController, env, waitOnExecutionContext } from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";

import worker from "../src/index";
import { claim, type Job } from "../src/jobs/queue";
import { runOne } from "../src/jobs/run";
import { DAILY_CRON, WEEKLY_CRON } from "../src/jobs/digests";
import { itemsOf, newsSince } from "../src/jobs/lounge";
import { call, count, defaultShelf, exec, ok, paperWithCopy, register, row, rows, type Account } from "./helpers";

const DIGEST = "d".repeat(64);
const DAY = 24 * 60 * 60 * 1000;

async function befriend(a: Account, b: Account) {
  await ok("POST", `/api/friends/${b.uuid}`, { headers: a.headers });
  await ok("POST", `/api/friends/${a.uuid}/accept`, { headers: b.headers });
}
const start = async (account: Account, json: unknown) => (await ok("POST", "/api/threads", { headers: account.headers, json })).uuid as string;
const reply = (account: Account, thread: string, body: string) => ok("POST", `/api/threads/${thread}/replies`, { headers: account.headers, json: { body } });
const tick = () => new Promise((done) => setTimeout(done, 5));

describe("the email of the Lounge", () => {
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
  const to = (account: Account) => sent().find((m) => m.to[0] === account.email);

  // A day's cron (a Tuesday's, unless told the week's, on Sunday evening), then the Lounge job
  // it queued run with mail configured.
  const SUNDAY = Date.UTC(2026, 10, 22, 23), TUESDAY = Date.UTC(2026, 10, 24, 14);
  async function day(mailEnv: Env = { ...env, ...configured } as Env, scheduledTime = TUESDAY) {
    const ctx = createExecutionContext();
    await worker.scheduled(createScheduledController({ cron: scheduledTime === SUNDAY ? WEEKLY_CRON : DAILY_CRON, scheduledTime }), env, ctx);
    await waitOnExecutionContext(ctx);
    const queued = await rows<{ uuid: string }>("SELECT uuid FROM jobs WHERE kind = 'lounge_news' AND status = 'queued' ORDER BY created_at");
    expect(queued.length).toBe(1);
    await runOne(mailEnv, await claim(env.DB, queued[0].uuid, "test") as Job);
    await tick();
    return row<Job>("SELECT * FROM jobs WHERE uuid = ?", queued[0].uuid);
  }
  const sunday = () => day(undefined, SUNDAY);

  it("tells each user what their friends did, once, and nobody of what they did themselves", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace <b>Hopper</b>");
    const alan = await register("alan@example.test", "Alan"), lone = await register("lone@example.test", "Lone");
    await befriend(ada, grace);
    await befriend(ada, alan);
    // Grace keeps a paper where friends see it, and says what she thinks.
    const copy = await paperWithCopy(grace, DIGEST, "Attention at depth", { shelfUuid: await defaultShelf(grace) });
    await exec("UPDATE copies SET thought = 'Worth a *second* read' WHERE uuid = ?", copy);
    // Ada starts a thread in the Lounge; Alan and Grace reply, and so does she. Nobody here is
    // emailed about a thread they are in on its own, so this email says it.
    for (const who of [ada, alan, grace]) await ok("PUT", "/api/auth/profile", { headers: who.headers, json: { emails: { thread_activity: "never" } } });
    const thread = await start(ada, { words: "Split a **poster session**?" });
    await reply(alan, thread, "Yes, [the call](https://x.test/call) is out");
    await reply(grace, thread, "<i>Count me in</i>");
    await reply(ada, thread, "Good");

    emailApi();
    expect(await day()).toMatchObject({ status: "done", result: JSON.stringify({ sent: true, users: 3, recipients: 3 }) });
    // One batch, an email each, and none to whoever has no friends.
    expect(calls.map((c) => c.url)).toEqual(["https://mail.example.test/emails/batch"]);
    expect(sent().map((m) => m.to[0]).sort()).toEqual(["ada@example.test", "alan@example.test", "grace@example.test"]);
    expect(lone.uuid).toBeTruthy();

    const hers = to(ada);
    expect(hers).toMatchObject({ from: "papol@example.test", subject: "New in the Lounge" });
    expect(hers.text).toContain("Hi Ada,");
    // Her own thread, by the latest her friends said in it: not that she started it, nor her own
    // reply, nor a reply before the latest.
    expect(hers.text).toContain([
      "Thread: Split a poster session?",
      "  Grace <b>Hopper</b> replied: “<i>Count me in</i>”",
      `  https://papol.io/thread/${thread}`,
    ].join("\n"));
    expect(hers.text).not.toContain("Ada replied");
    expect(hers.text).not.toContain("Alan replied");
    expect(hers.text).not.toContain("started it");
    // The paper, in one sentence, with its short name under it, and
    // nothing of why it matters to her.
    expect(hers.text).toContain(`Grace <b>Hopper</b> added Attention at depth.\n  https://papol.io/lounge/paper/${"d".repeat(32)}\n`);
    expect(hers.text).not.toContain("second");
    expect(hers.text).not.toContain("added it");
    // In the HTML the title is the link, and so are "Lounge" and "profile".
    expect(hers.html).toContain(`Grace &lt;b&gt;Hopper&lt;/b&gt; added <a href="https://papol.io/lounge/paper/${"d".repeat(32)}"`);
    expect(hers.html).toMatch(/See more in the <a href="https:\/\/papol\.io\/lounge"[^>]*>Lounge<\/a>\./);
    expect(hers.html).toMatch(/in your <a href="https:\/\/papol\.io\/profile"[^>]*>profile<\/a>\./);
    expect(hers.text).toContain("See more in the Lounge: https://papol.io/lounge");
    expect(hers.text).not.toContain("You get this email");
    expect(hers.text).toContain("\nChange your email preference in your profile: https://papol.io/profile");
    // Other people's words are words in the HTML, never markup.
    expect(hers.html).toContain(`<a href="https://papol.io/thread/${thread}"`);
    expect(hers.html).toContain("Grace &lt;b&gt;Hopper&lt;/b&gt; replied");
    expect(hers.html).toContain("&lt;i&gt;Count me in&lt;/i&gt;");
    expect(hers.html).not.toContain("<b>Hopper");
    expect(hers.html).not.toContain("<i>Count");
    expect(hers.html).toContain('href="https://papol.io/profile"');

    // Grace hears of Ada's thread and the replies there, not of her own paper.
    expect(to(grace).subject).toBe("New in the Lounge");
    expect(to(grace).text).toContain("  Ada started it\n  Ada replied: “Good”\n");
    expect(to(grace).text).not.toContain("Alan replied");
    expect(to(grace).text).not.toContain("Attention at depth");
    // Alan is not Grace's friend: her paper is not his news, the thread is.
    expect(to(alan).text).not.toContain("Attention at depth");
    expect(to(alan).text).toContain("Thread: Split a poster session?");

    // The next day has nothing new: nothing is sent.
    emailApi();
    expect(await day()).toMatchObject({ result: JSON.stringify({ sent: true, users: 3, recipients: 0 }) });
    expect(calls).toEqual([]);

    // One more reply is told alone, to those who did not write it.
    await reply(alan, thread, "Booked");
    emailApi();
    await day();
    expect(sent().map((m) => [m.to[0], m.subject]).sort()).toEqual([
      ["ada@example.test", "New in the Lounge"],
      ["grace@example.test", "New in the Lounge"],
    ]);
    expect(to(ada).text).toContain("  Alan replied: “Booked”");
    expect(to(ada).text).not.toContain("Count me in");
  });

  it("names a thread's paper, a board and a project, and leaves out what is private", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace");
    await befriend(ada, grace);
    const shelf = await defaultShelf(grace);
    await paperWithCopy(grace, DIGEST, "Attention at depth", { shelfUuid: shelf });
    const hidden = (await row<{ uuid: string }>("SELECT uuid FROM shelves WHERE user_uuid = ? AND is_public = 0", grace.uuid))!.uuid;
    await paperWithCopy(grace, "e".repeat(64), "Kept to myself", { shelfUuid: hidden });
    const thread = await start(grace, { paper_sha256: DIGEST, page: 3, y: 0.42, excerpt: "The gain flattens beyond eight heads." });
    const lab = await ok("POST", "/api/projects", { headers: grace.headers, json: { name: "Control Lab" } });
    const bare = await ok("POST", "/api/projects", { headers: grace.headers, json: { name: "Unsaid" } });
    await ok("PUT", `/api/projects/${lab.uuid}`, { headers: grace.headers, json: { description: "Feedback loops,\nand where they <break>." } });
    const linked = await start(grace, { words: "The talk is up: https://www.youtube.com/watch?v=dQw4w9WgXcQ, slides at [the site](https://example.test/slides)." });

    emailApi();
    await day();
    const hers = to(ada);
    expect(hers.subject).toBe("New in the Lounge");
    // An address in a thread's title is written short, as the Lounge writes it.
    expect(hers.text).toContain(`Thread: The talk is up: youtube.com/…, slides at the site.\n  Grace started it\n  https://papol.io/thread/${linked}`);
    expect(hers.text).toContain(`Thread: “The gain flattens beyond eight heads.”\n  Attention at depth, page 3\n  Grace started it\n  https://papol.io/thread/${thread}`);
    // A project she is not in opens at that project, where she asks to join it.
    // A project says what it is for, under its name; one with nothing written says only who started it.
    expect(hers.text).toContain(`Project: Control Lab\n  Feedback loops, and where they <break>.\n  Grace started it\n  https://papol.io/project/${lab.uuid}\n`);
    expect(hers.html).toContain("Feedback loops, and where they &lt;break&gt;.");
    expect(hers.text).toContain(`Project: Unsaid\n  Grace started it\n  https://papol.io/project/${bare.uuid}\n`);
    expect(hers.html).toContain(`href="https://papol.io/project/${lab.uuid}"`);
    expect(hers.text).not.toContain("Kept to myself");
    expect(lab.uuid).toBeTruthy();
    // Grace did all of it herself: she is not written to.
    expect(to(grace)).toBeUndefined();
  });

  it("tells a member what was done in a project they list in their Lounge, friends or not", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace"), alan = await register("alan@example.test", "Alan");
    const project = await ok("POST", "/api/projects", { headers: grace.headers, json: { name: "Error dynamics" } });
    const { invite_code } = await ok("POST", `/api/projects/${project.uuid}/invite`, { headers: grace.headers });
    for (const joiner of [ada, alan]) await ok("POST", `/api/project-invites/${invite_code}`, { headers: joiner.headers });
    const at = `/api/projects/${project.uuid}`;
    // Ada lists the project in her Lounge; Alan does not. Neither has a friend.
    await ok("PUT", `${at}/membership`, { headers: ada.headers, json: { shows_in_lounge: true } });
    await ok("PUT", `${at}/membership`, { headers: alan.headers, json: { shows_in_lounge: false } });
    await tick();

    await paperWithCopy(grace, DIGEST, "Attention at depth", { shelfUuid: await defaultShelf(grace) });
    await paperWithCopy(ada, "e".repeat(64), "Her own paper", { shelfUuid: await defaultShelf(ada) });
    await ok("POST", `${at}/papers`, { headers: grace.headers, json: { paper_sha256: DIGEST } });
    await ok("POST", `${at}/papers`, { headers: ada.headers, json: { paper_sha256: "e".repeat(64) } });
    const board = await ok("POST", `${at}/boards`, { headers: grace.headers, json: { name: "Open questions" } });
    for (const who of [grace, alan, alan]) await ok("POST", `/api/boards/${board.uuid}/comments`, { headers: who.headers, json: { content: "Bench" } });
    const thread = await start(alan, { words: "Which loop delay first?", project_uuid: project.uuid });

    emailApi();
    await day();
    const hers = to(ada);
    expect(hers.text).toContain("New in your Lounge:");
    // Each thing says its project and opens inside it; what she added herself is not said.
    expect(hers.text).toContain(`Grace added Attention at depth to Error dynamics.\n  https://papol.io/project/${project.uuid}/paper/${DIGEST.slice(0, 32)}\n`);
    expect(hers.html).toContain(`Grace added <a href="https://papol.io/project/${project.uuid}/paper/${DIGEST.slice(0, 32)}"`);
    expect(hers.text).toContain(`Board in Error dynamics: Open questions\n  Grace made it\n  Grace added a card\n  Alan added 2 cards\n  https://papol.io/project/${project.uuid}/board/${board.uuid}\n`);
    expect(hers.text).toContain(`Thread in Error dynamics: Which loop delay first?\n  Alan started it\n  https://papol.io/project/${project.uuid}/thread/${thread}\n`);
    expect(hers.text).not.toContain("Her own paper");
    // Whoever does not list it is not written to about it.
    expect(to(alan)).toBeUndefined();
    expect(to(grace)).toBeUndefined();

    // Said once; and what she read in the project itself is not sent after her.
    await exec("UPDATE users SET lounge_mailed_at = ? WHERE uuid = ?", new Date(Date.now() - DAY).toISOString(), ada.uuid);
    await ok("POST", `${at}/reads`, { headers: ada.headers, json: { kind: "paper", item: DIGEST, through: new Date().toISOString() } });
    emailApi();
    await day();
    expect(to(ada).text).not.toContain("Attention at depth");
    expect(to(ada).text).toContain("Board in Error dynamics: Open questions");

    // Unlisted again, or the project's lounge turned off by its keeper, nothing of it is sent.
    await exec("UPDATE users SET lounge_mailed_at = ? WHERE uuid = ?", new Date(Date.now() - DAY).toISOString(), ada.uuid);
    await ok("PUT", at, { headers: grace.headers, json: { shows_lounge: false } });
    emailApi();
    await day();
    expect(to(ada)).toBeUndefined();
  });

  it("leaves out talk the reader is emailed about on its own, unless they chose weekly or never", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace");
    await befriend(ada, grace);
    // Grace keeps the paper: Ada's dig on it is no news, in an email of its own or the Lounge's.
    // Grace's post in it, and her reply in Ada's thread, are Ada's "your threads activity" email.
    await paperWithCopy(grace, DIGEST, "Attention at depth", { shelfUuid: await defaultShelf(grace) });
    await exec("UPDATE copies SET created_at = '2026-01-01T00:00:00.000Z' WHERE user_uuid = ?", grace.uuid);
    // Ada has long kept it on a public shelf too, so her dig on it is in the Lounge.
    await exec("INSERT INTO copies (uuid, paper_sha256, user_uuid, shelf_uuid, is_author, created_at, updated_at, revision) VALUES (?, ?, ?, ?, 0, ?, ?, 0)", crypto.randomUUID(), DIGEST, ada.uuid, await defaultShelf(ada), "2026-01-01T00:00:00.000Z", "2026-01-01T00:00:00.000Z");
    const dig = await ok("POST", "/api/digs", { headers: ada.headers, json: { subject: `paper:${DIGEST}`, text: "The bound is loose" } });
    await ok("POST", `/api/digs/${dig.uuid}/posts`, { headers: grace.headers, json: { body: "Tight for d = 2" } });
    const thread = await start(ada, { words: "Reading group on Friday" });
    await reply(grace, thread, "I am in");
    emailApi();
    await day();
    expect(to(grace).text).toContain("Ada started it");
    expect(to(grace).text).not.toContain("dug");
    expect(to(grace).text).not.toContain("Attention at depth");
    expect(to(ada)).toBeUndefined();

    // Chosen never or weekly, the Lounge email says it instead: nobody waits a week for what the Lounge would say today.
    for (const often of ["never", "weekly"]) {
      await exec("UPDATE users SET lounge_mailed_at = NULL");
      await ok("PUT", "/api/auth/profile", { headers: ada.headers, json: { emails: { thread_activity: often } } });
      await exec("UPDATE jobs SET status = 'done' WHERE kind = 'lounge_news'");
      emailApi();
      await day();
      expect(to(ada).text, often).toContain("Grace posted in your dig");
      expect(to(ada).text, often).toContain("Grace replied");
    }
  });

  it("says one post of a dig, the latest, and every dig of a paper", () => {
    const user = (name: string) => ({ uuid: name, display_name: name });
    const post = (who: string, dig: string, at: string, words: string) => ({ user: user(who), did: "posted", at, words, dig: { uuid: dig, page: 3, on: null, owner: user("Ada"), involved: true } });
    // The room's lines, newest first.
    const rows = [{
      kind: "paper", is_new: true, at: "2026-03-04", paper: { sha256: DIGEST, title: "Attention at depth" },
      lines: [post("Alan", "one", "2026-03-04", "Agreed"), post("Grace", "two", "2026-03-03", "Elsewhere"), post("Grace", "one", "2026-03-02", "Tight for d = 2")],
    }] as unknown as Parameters<typeof itemsOf>[0];
    expect(itemsOf(rows, "Ada", "2026-03-01")[0].lines).toEqual([
      { who: "Grace", did: "posted in your dig on page 3", words: "Elsewhere" },
      { who: "Alan", did: "posted in your dig on page 3", words: "Agreed" },
    ]);
  });

  it("is sent as often as each user chose in Preferences", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace"), alan = await register("alan@example.test", "Alan");
    await befriend(ada, grace);
    await befriend(alan, grace);
    // It is daily to begin with; there is no "immediately", and never is kept.
    expect((await ok("GET", "/api/auth/me", { headers: ada.headers })).emails.lounge_activity).toBe("daily");
    expect((await call("PUT", "/api/auth/profile", { headers: ada.headers, json: { emails: { lounge_activity: "now" } } })).status).toBe(422);
    expect((await ok("PUT", "/api/auth/profile", { headers: ada.headers, json: { emails: { lounge_activity: "never" } } })).emails.lounge_activity).toBe("never");
    await ok("PUT", "/api/auth/profile", { headers: alan.headers, json: { emails: { lounge_activity: "weekly" } } });
    await start(grace, { words: "Reading group on Friday" });

    // The day's run writes to neither.
    emailApi();
    expect(await day()).toMatchObject({ result: JSON.stringify({ sent: true, users: 1, recipients: 0 }) });
    expect(sent()).toEqual([]);
    // Sunday evening's writes to whoever chose every week.
    emailApi();
    await sunday();
    expect(sent().map((m) => m.to[0])).toEqual(["alan@example.test"]);
    // Back to every day, Ada is told of the last day.
    await ok("PUT", "/api/auth/profile", { headers: ada.headers, json: { emails: { lounge_activity: "daily" } } });
    emailApi();
    await day();
    expect(sent().map((m) => m.to[0])).toEqual(["ada@example.test"]);
  });

  it("does not send after a user what they already read in the Lounge", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace");
    await befriend(ada, grace);
    const thread = await start(grace, { words: "Reading group on Friday" });
    await tick();
    await call("POST", "/api/room/seen", { headers: ada.headers });
    emailApi();
    await day();
    expect(sent()).toEqual([]);
    // What came after the visit is told.
    await tick();
    await reply(grace, thread, "Room 204");
    emailApi();
    await day();
    expect(to(ada).text).toContain("  Grace replied: “Room 204”");
    expect(to(ada).text).not.toContain("started it");
  });

  it("counts news from the last email or the last visit, a day or a week back at first, and never more than a week", () => {
    const at = Date.UTC(2026, 10, 24, 14), ago = (ms: number) => new Date(at - ms).toISOString();
    expect(newsSince({}, "daily", at)).toBe(ago(DAY));
    expect(newsSince({}, "weekly", at)).toBe(ago(7 * DAY));
    expect(newsSince({ lounge_mailed_at: ago(2 * DAY) }, "daily", at)).toBe(ago(2 * DAY));
    expect(newsSince({ lounge_mailed_at: ago(2 * DAY), room_seen_at: ago(DAY / 2) }, "daily", at)).toBe(ago(DAY / 2));
    expect(newsSince({ room_seen_at: ago(3 * DAY) }, "daily", at)).toBe(ago(DAY));
    expect(newsSince({ lounge_mailed_at: ago(40 * DAY) }, "daily", at)).toBe(ago(7 * DAY));
  });

  it("keeps the news for the next run when the mail cannot be sent, or is not configured", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace");
    await befriend(ada, grace);
    await start(grace, { words: "Reading group on Friday" });
    expect(await day(env)).toMatchObject({ status: "done", result: JSON.stringify({ sent: false, skipped: "Email not configured" }) });
    emailApi(502);
    expect(await day()).toMatchObject({ status: "failed" });
    expect(await count("users", "lounge_mailed_at IS NOT NULL")).toBe(0);
    emailApi();
    await day();
    expect(sent().map((m) => m.to[0])).toEqual(["ada@example.test"]);
  });

  it("writes to everyone, a chunk of users to a job", async () => {
    const grace = await register("grace@example.test", "Grace");
    const accounts = await Promise.all(Array.from({ length: 22 }, (_, i) => register(`reader${i}@example.test`, `Reader ${i}`)));
    for (const account of accounts) await befriend(account, grace);
    await start(grace, { words: "Reading group on Friday" });
    emailApi();
    const first = await day();
    const next = await row<{ uuid: string }>("SELECT uuid FROM jobs WHERE kind = 'lounge_news' AND status = 'queued'");
    await runOne({ ...env, ...configured } as Env, await claim(env.DB, next!.uuid, "test") as Job);
    const second = await row<{ result: string }>("SELECT result FROM jobs WHERE uuid = ?", next!.uuid);
    const results = [JSON.parse(String(first!.result)), JSON.parse(second!.result)];
    expect(results.map((r) => r.users)).toEqual([20, 3]);
    // Everyone but Grace, whose own thread is no news to her.
    expect(results[0].recipients + results[1].recipients).toBe(22);
    expect(new Set(sent().map((m) => m.to[0])).size).toBe(22);
    expect(await count("jobs", "kind = 'lounge_news' AND status = 'queued'")).toBe(0);
  });
});

describe("a thread come to by its address", () => {
  it("has its row in the Lounge whatever its age, and one of a project's says its project", async () => {
    const ada = await register("ada-arrives@example.com", "Ada Arrives");
    const grace = await register("grace-arrives@example.com", "Grace Arrives");
    await befriend(ada, grace);
    const old = await start(grace, { words: "From long ago" });
    await exec("UPDATE threads SET created_at = ? WHERE uuid = ?", new Date(Date.now() - 90 * DAY).toISOString(), old);
    const keys = async (query = "") => ((await ok("GET", `/api/room${query}`, { headers: ada.headers })).rows as { key: string }[]).map((r) => r.key);
    expect(await keys()).not.toContain(`thread:${old}`);
    expect(await keys(`?thread=${old}`)).toContain(`thread:${old}`);
    expect((await ok("GET", `/api/room?thread=${old}`, { headers: ada.headers })).thread_project).toBeNull();

    const project = await ok("POST", "/api/projects", { headers: grace.headers, json: { name: "Arrivals" } });
    const inProject = await start(grace, { words: "In the project", project_uuid: project.uuid });
    const hers = await ok("GET", `/api/room?thread=${inProject}`, { headers: grace.headers });
    expect(hers.thread_project).toBe(project.uuid);
    expect((hers.rows as { key: string }[]).map((r) => r.key)).not.toContain(`thread:${inProject}`);
    // To someone who does not see it, it is nowhere.
    expect((await ok("GET", `/api/room?thread=${inProject}`, { headers: ada.headers })).thread_project).toBeNull();
  });
});
