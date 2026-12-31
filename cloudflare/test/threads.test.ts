// Threads: something selected in a paper, sent to the Lounge for the
// sender's friends to reply to. Seen by the starter and their friends,
// by nobody else, and nowhere but the Lounge.
import { env } from "cloudflare:test";
import { afterEach, describe, expect, it } from "vitest";

import { outbound } from "../src/linkPreview";
import { call, count, ok, paperWithCopy, register, sha256, uuid, type Account } from "./helpers";

const DIGEST = "d".repeat(64);
const room = async (account: Account) => (await ok("GET", "/api/room", { headers: account.headers })).rows as Record<string, any>[];
const news = async (account: Account) => (await ok("GET", "/api/room/news", { headers: account.headers })).news;
const seen = (account: Account) => call("POST", "/api/room/seen", { headers: account.headers });
const passage = { paper_sha256: DIGEST, page: 3, y: 0.42, mark: btoa("[[3,0.1,0.9,0.42,0.02]]"), excerpt: "  The gain flattens\nbeyond eight heads. ", words: "Does this hold for our loop?" };
const start = (account: Account, json: unknown = passage) => call("POST", "/api/threads", { headers: account.headers, json });
const reply = (account: Account, thread: string, body: string) => call("POST", `/api/threads/${thread}/replies`, { headers: account.headers, json: { body } });

async function befriend(a: Account, b: Account) {
  await ok("POST", `/api/friends/${b.uuid}`, { headers: a.headers });
  await ok("POST", `/api/friends/${a.uuid}/accept`, { headers: b.headers });
}

describe("threads in the Lounge", () => {
  it("are started from a place in a paper, and shown to the starter and their friends alone", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace"), alan = await register("alan@example.test", "Alan");
    await paperWithCopy(ada, DIGEST, "Attention at depth");
    await befriend(ada, grace);
    const made = await (await start(ada)).json() as Record<string, any>;
    expect(made).toMatchObject({
      user: { uuid: ada.uuid, display_name: "Ada" }, is_mine: true, paper_sha256: DIGEST, page: 3, y: 0.42, mark: passage.mark, box: null,
      excerpt: "The gain flattens\nbeyond eight heads.", picture_url: null, words: "Does this hold for our loop?", replies: [],
    });

    // Ada reads her own thread in her Lounge; Grace reads it as news.
    expect(await room(ada)).toMatchObject([{ kind: "thread", key: `thread:${made.uuid}`, is_new: false, thread: { uuid: made.uuid, is_mine: true }, paper: { sha256: DIGEST, title: "Attention at depth" }, lines: [{ user: { uuid: ada.uuid }, did: "started" }] }]);
    const hers = (await room(grace)).filter((row) => row.kind === "thread");
    expect(hers).toMatchObject([{ thread: { uuid: made.uuid, is_mine: false, excerpt: made.excerpt, words: made.words } }]);
    // One thread, as its jacket reads it, names its paper.
    expect(await ok("GET", `/api/threads/${made.uuid}`, { headers: grace.headers })).toMatchObject({ uuid: made.uuid, paper: { sha256: DIGEST, title: "Attention at depth" } });

    // Alan is nobody's friend: no row, no thread, no reply.
    expect((await room(alan)).filter((row) => row.kind === "thread")).toEqual([]);
    expect((await call("GET", `/api/threads/${made.uuid}`, { headers: alan.headers })).status).toBe(404);
    expect((await reply(alan, made.uuid, "Let me in")).status).toBe(404);
    expect((await call("GET", `/api/threads/${made.uuid}`)).status).toBe(401);
    // A friend of a friend is not a friend.
    await befriend(grace, alan);
    expect((await call("GET", `/api/threads/${made.uuid}`, { headers: alan.headers })).status).toBe(404);
  });

  it("are replied to by whoever sees them, and a reply by someone else is news", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace"), alan = await register("alan@example.test", "Alan");
    await paperWithCopy(ada, DIGEST, "Attention at depth");
    await befriend(ada, grace);
    await befriend(ada, alan);
    await seen(ada); await seen(grace); await seen(alan);
    await new Promise((done) => setTimeout(done, 5));
    const made = await (await start(ada)).json() as Record<string, any>;
    // Her own thread is not news to her; it is to her friends.
    expect(await news(ada)).toBe(false);
    expect(await news(grace)).toBe(true);
    await seen(grace);
    await new Promise((done) => setTimeout(done, 5));

    const after = await (await reply(grace, made.uuid, "  It does not: Table 3 is translation only. ")).json() as Record<string, any>;
    expect(after.replies).toMatchObject([{ user: { uuid: grace.uuid }, body: "It does not: Table 3 is translation only.", is_mine: true }]);
    expect(await news(grace)).toBe(false);
    expect(await news(ada)).toBe(true);
    // Alan is not Grace's friend, and reads her reply all the same: it is in Ada's thread.
    const his = (await room(alan)).find((row) => row.kind === "thread")!;
    expect(his).toMatchObject({ is_new: true, thread: { replies: [{ user: { uuid: grace.uuid }, is_mine: false }] }, lines: [{ user: { uuid: ada.uuid }, did: "started" }, { user: { uuid: grace.uuid }, did: "replied" }] });
    expect(his.at).toBe(after.replies[0].created_at);
    expect((await reply(alan, made.uuid, "")).status).toBe(422);
    expect((await reply(alan, made.uuid, "x".repeat(20001))).status).toBe(422);

    // A reply is taken back by its writer alone; the thread by its starter alone, replies and all.
    await reply(alan, made.uuid, "Then we test it.");
    const alans = (await ok("GET", `/api/threads/${made.uuid}`, { headers: alan.headers })).replies[1].uuid;
    expect((await call("DELETE", `/api/thread-replies/${alans}`, { headers: ada.headers })).status).toBe(404);
    expect((await ok("DELETE", `/api/thread-replies/${alans}`, { headers: alan.headers })).replies).toHaveLength(1);
    expect((await call("DELETE", `/api/threads/${made.uuid}`, { headers: grace.headers })).status).toBe(403);
    await ok("DELETE", `/api/threads/${made.uuid}`, { headers: ada.headers });
    expect(await count("threads")).toBe(0);
    expect(await count("thread_replies")).toBe(0);
    expect((await room(grace)).filter((row) => row.kind === "thread")).toEqual([]);
  });

  it("are reworded by whoever said it, and rewording is not news", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace"), alan = await register("alan@example.test", "Alan");
    await paperWithCopy(ada, DIGEST, "Attention at depth");
    await befriend(ada, grace);
    const made = await (await start(ada)).json() as Record<string, any>;
    expect(made.edited_at).toBeNull();
    const replied = await (await reply(grace, made.uuid, "It does not.")).json() as Record<string, any>;
    const graces = replied.replies[0];
    expect(graces.edited_at).toBeNull();
    await seen(ada); await seen(grace);
    await new Promise((done) => setTimeout(done, 5));
    const words = (json: unknown, account = ada, thread = made.uuid) => call("PUT", `/api/threads/${thread}`, { headers: account.headers, json });
    const body = (json: unknown, account = grace) => call("PUT", `/api/thread-replies/${graces.uuid}`, { headers: account.headers, json });

    // The starter rewords their own words; what was selected stays as sent.
    const reworded = await (await words({ words: "  Does this hold for **our** loop?  ", excerpt: "Something else", page: 9 })).json() as Record<string, any>;
    expect(reworded).toMatchObject({ uuid: made.uuid, words: "Does this hold for **our** loop?", excerpt: made.excerpt, page: 3, created_at: made.created_at, paper: { sha256: DIGEST } });
    expect(reworded.edited_at).toBeTruthy();
    // A thread from a paper can lose its words: the passage is left to read.
    expect((await (await words({ words: "  " })).json() as Record<string, any>).words).toBeNull();
    expect((await (await words({ words: "Back again." })).json() as Record<string, any>).words).toBe("Back again.");
    // Nobody else rewords it: a friend who sees it, or someone who does not.
    expect((await words({ words: "Mine now" }, grace)).status).toBe(403);
    expect((await words({ words: "Mine now" }, alan)).status).toBe(404);
    expect((await words({ words: "x".repeat(20001) })).status).toBe(422);

    // A reply is reworded by its writer alone, and never to nothing.
    const after = await (await body({ body: "  It does not: Table 3 is translation only. " })).json() as Record<string, any>;
    expect(after.replies).toMatchObject([{ uuid: graces.uuid, body: "It does not: Table 3 is translation only.", created_at: graces.created_at, is_mine: true }]);
    expect(after.replies[0].edited_at).toBeTruthy();
    expect((await body({ body: "Not what she said" }, ada)).status).toBe(404);
    expect((await body({ body: "   " })).status).toBe(422);
    expect((await body({})).status).toBe(422);
    // Saved as it was, nothing is marked as changed.
    const same = await (await body({ body: after.replies[0].body })).json() as Record<string, any>;
    expect(same.replies[0].edited_at).toBe(after.replies[0].edited_at);

    // Rewording is not news, and moves the thread nowhere in the room.
    expect(await news(ada)).toBe(false);
    expect(await news(grace)).toBe(false);
    expect((await room(ada))[0]).toMatchObject({ at: graces.created_at, is_new: false, thread: { words: "Back again.", replies: [{ body: after.replies[0].body }] } });

    // Words alone are the whole of a thread started in the Lounge, so they cannot be taken away.
    const plain = await (await start(ada, { words: "Is anyone going?" })).json() as Record<string, any>;
    expect((await words({ words: "" }, ada, plain.uuid)).status).toBe(422);
    expect((await words({}, ada, plain.uuid)).status).toBe(422);
    // A reply cannot be reworded once its writer no longer sees the thread.
    await ok("DELETE", `/api/friends/${ada.uuid}`, { headers: grace.headers });
    expect((await body({ body: "After we parted" })).status).toBe(404);
  });

  it("start in the Lounge itself, from no paper, with words alone", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace");
    await befriend(ada, grace);
    const made = await (await start(ada, { words: "  Is anyone going to the adaptive optics meeting?  " })).json() as Record<string, any>;
    expect(made).toMatchObject({ is_mine: true, paper_sha256: null, page: null, y: null, excerpt: null, picture_url: null, words: "Is anyone going to the adaptive optics meeting?", paper: null, replies: [] });
    expect((await room(grace)).filter((row) => row.kind === "thread")).toMatchObject([{ thread: { uuid: made.uuid }, paper: null }]);
    expect((await ok("POST", `/api/threads/${made.uuid}/replies`, { headers: grace.headers, json: { body: "I am." } })).replies).toHaveLength(1);
    // Words are the whole of it, and nothing from a paper comes without the paper.
    expect((await start(ada, {})).status).toBe(422);
    expect((await start(ada, { words: "   " })).status).toBe(422);
    expect((await start(ada, { words: "Look", excerpt: "selected" })).status).toBe(422);
    expect((await start(ada, { ...passage, paper_sha256: undefined })).status).toBe(422);
  });

  it("leave with the friendship, and with a closed account", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace");
    await paperWithCopy(ada, DIGEST, "Attention at depth");
    await befriend(ada, grace);
    const made = await (await start(ada)).json() as Record<string, any>;
    const graces = await (await start(grace, { ...passage, words: null })).json() as Record<string, any>;
    await reply(grace, made.uuid, "Mine to take along.");
    await reply(ada, graces.uuid, "And mine.");
    await ok("DELETE", `/api/friends/${ada.uuid}`, { headers: grace.headers });
    expect((await call("GET", `/api/threads/${made.uuid}`, { headers: grace.headers })).status).toBe(404);
    expect((await room(grace)).map((row) => row.key)).toEqual([`thread:${graces.uuid}`]);
    await ok("DELETE", "/api/auth/account", { headers: grace.headers, json: { confirm_email: "grace@example.test" } });
    expect(await count("threads")).toBe(1);
    expect(await count("thread_replies")).toBe(0);
  });

  it("carry the pictures and files their starter attached, and let them go with the thread", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace");
    await befriend(ada, grace);
    const photo = await sha256("a jpeg"), notes = await sha256("a zip");
    const files = [{ sha256: photo, name: "whiteboard.jpg", mime: "image/jpeg", size: 6 }, { sha256: notes, name: 'notes "v2".zip', mime: "application/zip", size: 5 }];
    // Not before the bytes are in.
    expect((await start(ada, { words: "From today", files })).status).toBe(409);
    await env.FILES.put(`board_uploads/blobs/${photo}`, "a jpeg");
    await env.FILES.put(`board_uploads/blobs/${notes}`, "a zip");
    const made = await (await start(ada, { files })).json() as Record<string, any>;
    expect(made).toMatchObject({ words: null, files: [{ name: "whiteboard.jpg", is_picture: true, size: 6 }, { name: 'notes "v2".zip', is_picture: false, mime: "application/zip" }] });
    // Her friend reads them in the room, and fetches each: a picture as itself, a file as a download.
    const row = (await room(grace)).find((r) => r.kind === "thread")!;
    expect(row.thread.files).toHaveLength(2);
    const picture = await call("GET", row.thread.files[0].url);
    expect([picture.headers.get("content-type"), await picture.text()]).toEqual(["image/jpeg", "a jpeg"]);
    const file = await call("GET", row.thread.files[1].url);
    expect([file.headers.get("content-type"), file.headers.get("content-disposition")]).toEqual(["application/octet-stream", 'attachment; filename="notes v2.zip"']);
    await file.text();
    // Refused: too many, on a thread from a paper, or shaped wrong.
    expect((await start(ada, { words: "x", files: Array(9).fill(files[0]) })).status).toBe(422);
    expect((await start(ada, { ...passage, files })).status).toBe(422);
    expect((await start(ada, { words: "x", files: [{ sha256: "nope", name: "a", size: 1 }] })).status).toBe(422);
    // A second thread names the photo too, so removing the first keeps it and drops the zip.
    const other = await (await start(ada, { words: "Again", files: [files[0]] })).json() as Record<string, any>;
    await ok("DELETE", `/api/threads/${made.uuid}`, { headers: ada.headers });
    expect(await count("thread_files")).toBe(1);
    expect([await env.FILES.head(`board_uploads/blobs/${photo}`) !== null, await env.FILES.head(`board_uploads/blobs/${notes}`) !== null]).toEqual([true, false]);
    // Closing the account takes the rest.
    await ok("DELETE", "/api/auth/account", { headers: ada.headers, json: { confirm_email: "ada@example.test" } });
    expect([await count("thread_files"), await env.FILES.head(`board_uploads/blobs/${photo}`)]).toEqual([0, null]);
    expect(other.files).toHaveLength(1);
  });

  it("can start from a clipped picture, once its bytes are in", async () => {
    const ada = await register();
    await paperWithCopy(ada, DIGEST, "Attention at depth");
    const picture = await sha256("a png");
    const clip = { paper_sha256: DIGEST, page: 2, y: 0.3, box: btoa("[2,0.1,0.2,0.5,0.3]"), picture_sha256: picture };
    expect((await start(ada, clip)).status).toBe(409);
    await env.FILES.put(`board_uploads/blobs/${picture}`, "a png");
    const made = await (await start(ada, clip)).json() as Record<string, any>;
    expect(made).toMatchObject({ excerpt: null, words: null, box: clip.box, mark: null });
    // With no bucket address to give, the Worker serves it by the thread's name.
    expect(made.picture_url).toBe(`/api/threads/${made.uuid}/picture`);
    const served = await call("GET", made.picture_url);
    expect([served.status, served.headers.get("content-type"), await served.text()]).toEqual([200, "image/png", "a png"]);
    expect((await call("GET", `/api/threads/${uuid()}/picture`)).status).toBe(404);
  });

  it("refuse what is no passage, no place or no paper", async () => {
    const ada = await register();
    await paperWithCopy(ada, DIGEST, "Attention at depth");
    for (const bad of [
      { ...passage, excerpt: "   " },
      { ...passage, excerpt: undefined },
      { ...passage, excerpt: "x".repeat(10001) },
      { ...passage, page: 0 },
      { ...passage, y: 1.5 },
      { ...passage, mark: "not base64 <script>" },
      { ...passage, paper_sha256: "abc" },
      { ...passage, words: 7 },
    ]) expect((await start(ada, bad)).status, JSON.stringify(bad).slice(0, 80)).toBe(422);
    expect((await start(ada, { ...passage, paper_sha256: "e".repeat(64) })).status).toBe(404);
    expect((await call("POST", "/api/threads", { json: passage })).status).toBe(401);
    expect(await count("threads")).toBe(0);
  });

  it("name the writer's friends who see them, and tell each once", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace Hopper"), alan = await register("alan@example.test", "Alan"), kay = await register("kay@example.test", "Kay");
    await befriend(ada, grace);
    await befriend(ada, alan);
    await befriend(grace, kay);
    const noticed = async (who: Account) => (await env.DB.prepare("SELECT content, kind, link, actor_uuid FROM notifications WHERE user_uuid = ? AND kind = 'mention' ORDER BY created_at, uuid").bind(who.uuid).all()).results;

    // Ada starts a thread and names Grace. Alan is asked for too, but the words do not name him.
    const made = await (await start(ada, { words: "What do you make of this, @Grace Hopper?", mentions: [grace.uuid, alan.uuid, kay.uuid] })).json() as Record<string, any>;
    expect(made.mentions).toEqual([{ uuid: grace.uuid, name: "Grace Hopper" }]);
    // The Lounge marks the thread for her, opened yet or not, so her inbox does not say it too.
    expect(await noticed(grace)).toEqual([]);
    expect(((await ok("GET", "/api/room", { headers: grace.headers })).rows as any[]).filter((r) => r.is_new).map((r) => r.key)).toEqual([`thread:${made.uuid}`]);
    expect(await noticed(alan)).toEqual([]);
    // She is told by email, as it happens unless she chose otherwise.
    expect((await env.DB.prepare("SELECT payload FROM jobs WHERE kind = 'send_email'").all()).results.map((j) => JSON.parse(j.payload as string)).filter((m) => m.subject === "Ada mentioned you on Papol").map((m) => m.to)).toEqual(["grace@example.test"]);

    // Whoever reads the thread is told whom they can name in it: their friends who see it.
    expect((await ok("GET", `/api/threads/${made.uuid}`, { headers: ada.headers })).mentionable.map((u: any) => u.display_name)).toEqual(["Alan", "Grace Hopper"]);
    expect((await ok("GET", `/api/threads/${made.uuid}`, { headers: grace.headers })).mentionable.map((u: any) => u.display_name)).toEqual(["Ada"]);

    // Grace replies and names Ada; Kay is her friend but does not see the thread, and Alan sees it but is not her friend.
    const replied = await (await call("POST", `/api/threads/${made.uuid}/replies`, { headers: grace.headers, json: { body: "@Ada @Kay @Alan it holds.", mentions: [ada.uuid, kay.uuid, alan.uuid] } })).json() as Record<string, any>;
    expect(replied.replies[0].mentions).toEqual([{ uuid: ada.uuid, name: "Ada" }]);
    expect(await noticed(kay)).toEqual([]);
    expect(await noticed(alan)).toEqual([]);
    expect(await noticed(ada)).toEqual([]);
    expect(await count("thread_mentions", "user_uuid = ?", ada.uuid)).toBe(1);

    // A reply is news to the others in the thread: its starter and whoever replied, each by the Lounge's mark and
    // an email, and never a line in the inbox. Whoever the reply names was told of that instead, and whoever only
    // reads the thread is not told.
    const replyNews = async (who: Account) => (await env.DB.prepare("SELECT content, link FROM notifications WHERE user_uuid = ? AND kind = 'thread_reply' ORDER BY created_at, uuid").bind(who.uuid).all()).results;
    const mailedTo = async (subject: string) => (await env.DB.prepare("SELECT payload FROM jobs WHERE kind = 'send_email'").all()).results.map((j) => JSON.parse(j.payload as string)).filter((m) => m.subject === subject).map((m) => m.to);
    expect(await replyNews(ada)).toEqual([]);
    await ok("POST", `/api/threads/${made.uuid}/replies`, { headers: alan.headers, json: { body: "Agreed." } });
    expect(await mailedTo("Alan replied in your thread on Papol")).toEqual(["ada@example.test"]);
    // Grace replied in it, but is no friend of Alan's... she still sees the thread, which is Ada's.
    expect(await mailedTo("Alan replied in a thread you replied in on Papol")).toEqual(["grace@example.test"]);
    for (const who of [ada, grace, alan]) expect(await replyNews(who)).toEqual([]);
    // Chosen never, no email comes.
    await ok("PUT", "/api/auth/profile", { headers: grace.headers, json: { emails: { thread_activity: "never" } } });
    await ok("POST", `/api/threads/${made.uuid}/replies`, { headers: ada.headers, json: { body: "Then it is settled." } });
    expect(await mailedTo("Ada replied in a thread you replied in on Papol")).toEqual(["alan@example.test"]);
    await ok("PUT", "/api/auth/profile", { headers: grace.headers, json: { emails: { thread_activity: "now" } } });

    // Reworded with the name still there, nobody is told again; a name added tells the one added, in the
    // inbox, since words reworded are no news in the Lounge.
    const reworded = await ok("PUT", `/api/threads/${made.uuid}`, { headers: ada.headers, json: { words: "@Grace Hopper and @Alan: what do you make of this?", mentions: [grace.uuid, alan.uuid] } });
    expect(reworded.mentions).toEqual([{ uuid: grace.uuid, name: "Grace Hopper" }, { uuid: alan.uuid, name: "Alan" }]);
    expect(await noticed(grace)).toEqual([]);
    expect(await noticed(alan)).toEqual([{ content: "Ada mentioned you in a thread.", kind: "mention", link: `/thread/${made.uuid}`, actor_uuid: ada.uuid }]);
    // A name taken out of the words is a mention taken back.
    expect((await ok("PUT", `/api/threads/${made.uuid}`, { headers: ada.headers, json: { words: "@Alan: what do you make of this?" } })).mentions).toEqual([{ uuid: alan.uuid, name: "Alan" }]);
    const reply = replied.replies[0].uuid;
    expect((await ok("PUT", `/api/thread-replies/${reply}`, { headers: grace.headers, json: { body: "It holds." } })).replies[0].mentions).toEqual([]);
    expect(await count("thread_mentions")).toBe(1);
    expect((await start(ada, { words: "x", mentions: "everyone" })).status).toBe(422);

    // Mentions go with the thread.
    await ok("DELETE", `/api/threads/${made.uuid}`, { headers: ada.headers });
    expect(await count("thread_mentions")).toBe(0);
  });

  it("take pictures and files in a reply, which go with the reply", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace");
    await befriend(ada, grace);
    const made = await (await start(ada, { words: "Plots, anyone?" })).json() as Record<string, any>;
    const plot = "a".repeat(64), notes = "b".repeat(64);
    const files = [{ sha256: plot, name: "plot.png", mime: "image/png", size: 5 }, { sha256: notes, name: "notes.pdf", mime: "application/pdf", size: 5 }];
    const send = (json: unknown) => call("POST", `/api/threads/${made.uuid}/replies`, { headers: grace.headers, json });
    // Not uploaded yet.
    expect((await send({ body: "Here", files })).status).toBe(409);
    await env.FILES.put(`board_uploads/blobs/${plot}`, "a png");
    await env.FILES.put(`board_uploads/blobs/${notes}`, "a pdf");
    // Neither words nor a file is no reply.
    expect((await send({ body: " " })).status).toBe(422);
    // Files alone are one.
    const replied = await (await send({ files })).json() as Record<string, any>;
    expect(replied.files).toEqual([]);
    expect(replied.replies).toMatchObject([{ body: "", is_mine: true, files: [{ name: "plot.png", mime: "image/png", size: 5, is_picture: true }, { name: "notes.pdf", is_picture: false }] }]);
    // Ada reads them in her Lounge, and fetches one.
    const row = (await room(ada)).find((r) => r.kind === "thread")!;
    expect(row.thread.replies[0].files).toHaveLength(2);
    expect((await call("GET", replied.replies[0].files[0].url)).status).toBe(200);
    // Its words are added, and can be taken away again while it carries something.
    const reply = replied.replies[0].uuid;
    expect((await ok("PUT", `/api/thread-replies/${reply}`, { headers: grace.headers, json: { body: "Last night" } })).replies[0].body).toBe("Last night");
    expect((await ok("PUT", `/api/thread-replies/${reply}`, { headers: grace.headers, json: { body: "" } })).replies[0].body).toBe("");

    // Taken back, what it carried goes too, bytes and all.
    await ok("DELETE", `/api/thread-replies/${reply}`, { headers: grace.headers });
    expect(await count("thread_files")).toBe(0);
    expect(await env.FILES.head(`board_uploads/blobs/${plot}`)).toBeNull();
  });

  it("change what a thread and a reply carry as they are reworded", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace");
    await befriend(ada, grace);
    const [plot, notes, fit] = ["a".repeat(64), "b".repeat(64), "c".repeat(64)];
    for (const each of [plot, notes, fit]) await env.FILES.put(`board_uploads/blobs/${each}`, "bytes");
    const file = (sha256: string, name: string) => ({ sha256, name, mime: "application/octet-stream", size: 5 });
    const made = await (await start(ada, { words: "Plots", files: [file(plot, "plot.bin"), file(notes, "notes.bin")] })).json() as Record<string, any>;
    const edit = (json: unknown, as = ada) => call("PUT", `/api/threads/${made.uuid}`, { headers: as.headers, json });
    // Files left unsaid stay as they are.
    expect((await (await edit({ words: "Plots, again" })).json() as Record<string, any>).files).toHaveLength(2);
    // Said anew: one kept by its uuid and moved, one left out and gone, one added.
    expect((await edit({ words: "Plots", files: [file("d".repeat(64), "none.bin")] })).status).toBe(409);
    const next = await (await edit({ words: "", files: [file(fit, "fit.bin"), { uuid: made.files[0].uuid }] })).json() as Record<string, any>;
    expect(next.files).toMatchObject([{ name: "fit.bin" }, { uuid: made.files[0].uuid, name: "plot.bin" }]);
    expect(next.edited_at).toBeTruthy();
    expect(await env.FILES.head(`board_uploads/blobs/${notes}`)).toBeNull();
    expect(await env.FILES.head(`board_uploads/blobs/${plot}`)).not.toBeNull();
    // Nothing left is no thread, and only its starter says.
    expect((await edit({ words: "", files: [] })).status).toBe(422);
    expect((await edit({ words: "Mine", files: [] }, grace)).status).toBe(403);

    // A reply gains a file as it is reworded, and may then lose its words; and loses the file again.
    const replied = await ok("POST", `/api/threads/${made.uuid}/replies`, { headers: grace.headers, json: { body: "Thanks" } });
    const reply = replied.replies[0].uuid;
    const resay = (json: unknown) => call("PUT", `/api/thread-replies/${reply}`, { headers: grace.headers, json });
    const carried = await (await resay({ body: "", files: [file(fit, "fit.bin")] })).json() as Record<string, any>;
    expect(carried.replies[0]).toMatchObject({ body: "", files: [{ name: "fit.bin" }] });
    expect((await resay({ body: "", files: [] })).status).toBe(422);
    expect((await (await resay({ body: "Thanks", files: [] })).json() as Record<string, any>).replies[0].files).toEqual([]);
    // The bytes stay while the thread's own words still carry them.
    expect(await env.FILES.head(`board_uploads/blobs/${fit}`)).not.toBeNull();
    expect(await count("thread_files")).toBe(2);
  });

  it("play a video attached to a thread or a reply, a piece at a time", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace");
    await befriend(ada, grace);
    const clip = "c".repeat(64), answer = "d".repeat(64);
    await env.FILES.put(`board_uploads/blobs/${clip}`, "0123456789");
    await env.FILES.put(`board_uploads/blobs/${answer}`, "abcdef");
    const made = await (await start(ada, { files: [{ sha256: clip, name: "demo.mp4", mime: "video/mp4", size: 10 }] })).json() as Record<string, any>;
    expect(made.files).toMatchObject([{ name: "demo.mp4", mime: "video/mp4", is_picture: false, is_video: true }]);
    const replied = await ok("POST", `/api/threads/${made.uuid}/replies`, { headers: grace.headers, json: { files: [{ sha256: answer, name: "answer.mov", mime: "video/quicktime", size: 6 }] } });
    expect(replied.replies[0].files).toMatchObject([{ name: "answer.mov", is_video: true }]);
    // Any kind of video is one, handed over as the kind it is.
    expect((await call("GET", replied.replies[0].files[0].url)).headers.get("content-type")).toBe("video/quicktime");
    // Whole, as a video to play in the page.
    const whole = await call("GET", made.files[0].url);
    expect(whole.status).toBe(200);
    expect(whole.headers.get("content-type")).toBe("video/mp4");
    expect(whole.headers.get("accept-ranges")).toBe("bytes");
    expect(whole.headers.get("content-disposition")).toBe('inline; filename="demo.mp4"');
    expect(await whole.text()).toBe("0123456789");
    // And the bytes a Range names, which is how Safari asks.
    const piece = await call("GET", made.files[0].url, { headers: { range: "bytes=2-5" } });
    expect(piece.status).toBe(206);
    expect(piece.headers.get("content-range")).toBe("bytes 2-5/10");
    expect(await piece.text()).toBe("2345");
  });
});

// The web as the Worker's link reader finds it: each address answered
// from a table, and every address asked for kept, in order.
function theWeb(pages: Record<string, () => Response>) {
  const asked: string[] = [];
  outbound.fetch = async (input: RequestInfo | URL) => {
    const url = input instanceof Request ? input.url : String(input);
    asked.push(url);
    const page = pages[url];
    if (!page) throw new Error(`Nothing answers ${url}`);
    return page();
  };
  return asked;
}
const page = (head: string) => () => new Response(`<html><head>${head}</head><body></body></html>`, { headers: { "content-type": "text/html; charset=utf-8" } });
const previews = async (account: Account, thread: string) => (await ok("GET", `/api/threads/${thread}/link-previews`, { headers: account.headers })).previews as Record<string, Record<string, any>[]>;

describe("links in a thread", () => {
  const originalOutbound = { ...outbound };
  afterEach(() => { Object.assign(outbound, originalOutbound); });

  const MASTODON = "https://mastodon.example/@skyloop/113000000000000001";
  const X = "https://x.com/aomeeting/status/1803412345678901234";
  const embed = (service: string, link: string, extra = "") => `${service}?url=${encodeURIComponent(link)}${extra}`;
  const X_EMBED = embed("https://publish.twitter.com/oembed", "https://twitter.com/aomeeting/status/1803412345678901234", "&omit_script=1&dnt=1");
  // Where a post on X is read whole: FxTwitter, by the post's number.
  const X_POST = "https://api.fxtwitter.com/status/1803412345678901234";

  it("are shown as the pages they lead to describe themselves, read once and kept", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace"), alan = await register("alan@example.test", "Alan");
    await befriend(ada, grace);
    const asked = theWeb({
      [MASTODON]: page('<meta property="og:site_name" content="Mastodon"><meta property="og:title" content="Sky Loop (@skyloop@mastodon.example)"><meta property="og:description" content="First light &amp; a closed loop.\n\nStrehl 0.6 in K."><meta property="og:image" content="https://files.mastodon.example/img/loop.jpg">'),
      "https://files.mastodon.example/img/loop.jpg": () => new Response("jpg loop", { headers: { "content-type": "image/jpeg" } }),
      [X_EMBED]: () => Response.json({ author_name: "AO Meeting", author_url: "https://twitter.com/AOmeeting", provider_name: "Twitter", html: '<blockquote class="twitter-tweet"><p lang="en" dir="ltr">The programme is out &amp; it&#39;s full.<br>Posters on day two: <a href="https://t.co/x">pic.twitter.com/x</a></p>&mdash; AO Meeting (@AOmeeting) <a href="https://twitter.com/AOmeeting/status/1803412345678901234">June 19, 2026</a></blockquote>' }),
      "https://quiet.example/page": page(""),
    });
    const made = await (await start(ada, { words: `Worth a look: ${MASTODON}. Written as code, \`https://code.example/not-a-link\`, it is no link.` })).json() as Record<string, any>;
    const said = await (await reply(grace, made.uuid, `The programme: [on X](${X}) and https://quiet.example/page`)).json() as Record<string, any>;
    const second = said.replies[0].uuid;

    const read = await previews(grace, made.uuid);
    const digest = await sha256("jpg loop");
    expect(read).toEqual({
      [made.uuid]: [{ url: MASTODON, site: "Mastodon", title: "Sky Loop (@skyloop@mastodon.example)", description: "First light & a closed loop.\n\nStrehl 0.6 in K.", author: null, picture_url: `/api/link-pictures/${digest}` }],
      // A post that cannot be read whole is asked of X's own embedding service, and of nothing else; a page that says nothing of itself has no preview.
      [second]: [{ url: X, site: "X", title: "AO Meeting (@AOmeeting)", description: "The programme is out & it's full.\nPosters on day two: pic.twitter.com/x", author: null, picture_url: null }],
    });
    expect([...asked].sort()).toEqual([MASTODON, "https://files.mastodon.example/img/loop.jpg", X_POST, X_EMBED, "https://quiet.example/page"].sort());
    // The picture is Papol's own to serve.
    const picture = await call("GET", `/api/link-pictures/${digest}`);
    expect(picture.headers.get("content-type")).toBe("image/jpeg");
    expect(await picture.text()).toBe("jpg loop");
    expect((await call("GET", `/api/link-pictures/${"e".repeat(64)}`)).status).toBe(404);

    // Read again, by anyone who sees the thread, nothing is asked of anyone: the page that said nothing included.
    asked.length = 0;
    expect(await previews(ada, made.uuid)).toEqual(read);
    expect(asked).toEqual([]);

    // Whoever does not see the thread has none of it.
    expect((await call("GET", `/api/threads/${made.uuid}/link-previews`, { headers: alan.headers })).status).toBe(404);
    expect((await call("GET", `/api/threads/${made.uuid}/link-previews`)).status).toBe(401);
  });

  // The answer is shaped as FxTwitter gave one for a post with a video and a quoted post (read 2026-12-29); the post is made up.
  it("show a post on X whole: every word, when it was written, what it carries and the post it quotes", async () => {
    const ada = await register("ada@example.test", "Ada");
    const words = `The programme is out & it's full <3\n\n${"Posters on day two. ".repeat(40).trimEnd()}\nplay=lambda e:[\n    e.step()]\nhttps://aomeeting.example/programme`;
    const video = (bitrate: number, name: string, codec = "h264") => ({ bitrate, container: "mp4", codec, url: `https://video.twimg.com/ext_tw_video/1/vid/${name}.mp4` });
    const photo = (name: string, width: number, height: number, more = {}) => ({ type: "photo", url: `https://pbs.twimg.com/media/${name}.jpg`, width, height, ...more });
    const asked = theWeb({
      [X_POST]: () => Response.json({ code: 200, message: "OK", tweet: {
        url: "https://x.com/AOmeeting/status/1803412345678901234", id: "1803412345678901234", text: words, created_at: "Fri Jun 19 14:03:22 +0000 2026", created_timestamp: 1781877802,
        author: { name: "AO Meeting", screen_name: "AOmeeting" },
        media: { all: [
          photo("hall", 1600, 900, { altText: "The poster hall" }),
          // Ten minutes: the sharpest would be 75 MB, the next 19 MB, the last 9 MB, which is kept; one a browser may not play is passed over.
          { type: "video", url: "https://video.twimg.com/ext_tw_video/1/vid/1280x720.mp4", thumbnail_url: "https://pbs.twimg.com/ext_tw_video_thumb/1/pu/img/talk.jpg", width: 1280, height: 720, duration: 600, format: "video/mp4",
            formats: [{ url: "https://video.twimg.com/ext_tw_video/1/pl/talk.m3u8", container: "m3u8" }, video(1_000_000, "1280x720"), video(256_000, "480x270"), video(120_000, "320x180"), video(100_000, "320x180-hevc", "hevc")] },
          { type: "gif", url: "https://video.twimg.com/tweet_video/loop.mp4", thumbnail_url: "https://pbs.twimg.com/tweet_video_thumb/loop.jpg", width: 480, height: 270, format: "video/mp4" },
          photo("gone", 800, 800),
        ] },
        quote: { text: "Who is going this year?", author: { name: "Sky Loop", screen_name: "skyloop" }, created_timestamp: 1781800000 },
      } }),
      "https://pbs.twimg.com/media/hall.jpg": () => new Response("jpg hall", { headers: { "content-type": "image/jpeg" } }),
      "https://pbs.twimg.com/ext_tw_video_thumb/1/pu/img/talk.jpg": () => new Response("jpg talk", { headers: { "content-type": "image/jpeg" } }),
      "https://video.twimg.com/ext_tw_video/1/vid/320x180.mp4": () => new Response("mp4 talk, small", { headers: { "content-type": "video/mp4" } }),
      "https://pbs.twimg.com/tweet_video_thumb/loop.jpg": () => new Response("jpg loop", { headers: { "content-type": "image/jpeg" } }),
      "https://video.twimg.com/tweet_video/loop.mp4": () => new Response("mp4 loop", { headers: { "content-type": "video/mp4" } }),
    });
    const made = await (await start(ada, { words: `The programme: ${X}` })).json() as Record<string, any>;
    const read = await previews(ada, made.uuid);
    const [hall, talk, talkVideo, loop, loopVideo] = await Promise.all(["jpg hall", "jpg talk", "mp4 talk, small", "jpg loop", "mp4 loop"].map(sha256));
    expect(read).toEqual({ [made.uuid]: [{
      url: X, site: "X", title: "AO Meeting (@AOmeeting)", author: null, picture_url: null,
      // All of it, past where an embed stops, its lines and the spaces in them as written.
      description: words,
      post: {
        posted_at: "2026-06-19T14:03:22.000Z",
        // A picture X no longer has is left out.
        media: [
          { kind: "photo", picture_url: `/api/link-pictures/${hall}`, video_url: null, width: 1600, height: 900, alt: "The poster hall" },
          { kind: "video", picture_url: `/api/link-pictures/${talk}`, video_url: `/api/link-videos/${talkVideo}`, width: 1280, height: 720, alt: null },
          { kind: "gif", picture_url: `/api/link-pictures/${loop}`, video_url: `/api/link-videos/${loopVideo}`, width: 480, height: 270, alt: null },
        ],
        quoted: { author: "Sky Loop (@skyloop)", words: "Who is going this year?" },
      },
    }] });
    // The embed was not asked, nor a video too large to keep.
    expect(asked).not.toContain(X_EMBED);
    expect(asked.filter((url) => url.endsWith(".mp4")).sort()).toEqual(["https://video.twimg.com/ext_tw_video/1/vid/320x180.mp4", "https://video.twimg.com/tweet_video/loop.mp4"]);

    // A video is Papol's own to serve, whole or the piece a player asks for; a picture is no video.
    const whole = await call("GET", `/api/link-videos/${talkVideo}`);
    expect([whole.status, whole.headers.get("content-type"), whole.headers.get("accept-ranges"), await whole.text()]).toEqual([200, "video/mp4", "bytes", "mp4 talk, small"]);
    const piece = await call("GET", `/api/link-videos/${talkVideo}`, { headers: { range: "bytes=4-7" } });
    expect([piece.status, piece.headers.get("content-range"), await piece.text()]).toEqual([206, "bytes 4-7/15", "talk"]);
    expect(await (await call("GET", `/api/link-pictures/${talk}`)).text()).toBe("jpg talk");
    expect((await call("GET", `/api/link-videos/${talk}`)).status).toBe(404);

    // Read again, nothing is asked of anyone.
    asked.length = 0;
    expect(await previews(ada, made.uuid)).toEqual(read);
    expect(asked).toEqual([]);
  });

  // Each answer below is the platform's own, as read on 2026-12-02 (YouTube's and Vimeo's shortened).
  it("are asked of the platform's own embedding service where it has one", async () => {
    const ada = await register("ada@example.test", "Ada");
    const BSKY = "https://bsky.app/profile/bsky.app/post/3l6oveex3ii2l", YOUTUBE = "https://youtu.be/dQw4w9WgXcQ", VIMEO = "https://vimeo.com/76979871", TIKTOK = "https://www.tiktok.com/@scout2015/video/6718335390845095173";
    const asked = theWeb({
      [embed("https://embed.bsky.app/oembed", BSKY, "&format=json")]: () => Response.json({ type: "rich", version: "1.0", author_name: "Bluesky (@bsky.app)", author_url: "https://bsky.app/profile/bsky.app", provider_name: "Bluesky Social", html: '<blockquote class="bluesky-embed" data-bluesky-uri="at://did:plc:z72i7hdynmk6r22z27h6tvur/app.bsky.feed.post/3l6oveex3ii2l"><p lang="en">👋  Bluesky is an open social network. We&#39;re so excited to have you here! \n\nWe share Bluesky updates &amp; news from this account.</p>&mdash; <a href="https://bsky.app/profile/did:plc:z72i7hdynmk6r22z27h6tvur?ref_src=embed">Bluesky (@bsky.app)</a></blockquote><script async src="https://embed.bsky.app/static/embed.js" charset="utf-8"></script>' }),
      [embed("https://www.youtube.com/oembed", YOUTUBE, "&format=json")]: () => Response.json({ title: "Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)", author_name: "Rick Astley", author_url: "https://www.youtube.com/@RickAstleyYT", type: "video", provider_name: "YouTube", thumbnail_url: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg", html: '<iframe width="200" height="113" src="https://www.youtube.com/embed/dQw4w9WgXcQ?feature=oembed"></iframe>' }),
      "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg": () => new Response("jpg rick", { headers: { "content-type": "image/jpeg" } }),
      [embed("https://vimeo.com/api/oembed.json", VIMEO)]: () => Response.json({ type: "video", provider_name: "Vimeo", title: "The New Vimeo Player (You Know, For Videos)", author_name: "Vimeo", description: "It may look (mostly) the same on the surface, but under the hood we totally rebuilt our player.", html: '<iframe src="https://player.vimeo.com/video/76979871"></iframe>' }),
      // TikTok named nothing of this video: its page is read as any other is.
      [embed("https://www.tiktok.com/oembed", TIKTOK)]: () => Response.json({ version: "1.0", type: "video", html: '<iframe src="https://www.tiktok.com/player/v1/6718335390845095173"></iframe>', provider_name: "TikTok" }),
      [TIKTOK]: page('<meta property="og:site_name" content="TikTok"><meta property="og:title" content="Scout on TikTok">'),
    });
    const made = await (await start(ada, { words: `${BSKY} ${YOUTUBE} ${VIMEO}` })).json() as Record<string, any>;
    const said = await (await reply(ada, made.uuid, TIKTOK)).json() as Record<string, any>;
    expect(await previews(ada, made.uuid)).toEqual({
      [made.uuid]: [
        { url: BSKY, site: "Bluesky", title: "Bluesky (@bsky.app)", description: "👋 Bluesky is an open social network. We're so excited to have you here!\n\nWe share Bluesky updates & news from this account.", author: null, picture_url: null },
        { url: YOUTUBE, site: "YouTube", title: "Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)", description: null, author: "Rick Astley", picture_url: `/api/link-pictures/${await sha256("jpg rick")}` },
        { url: VIMEO, site: "Vimeo", title: "The New Vimeo Player (You Know, For Videos)", description: "It may look (mostly) the same on the surface, but under the hood we totally rebuilt our player.", author: "Vimeo", picture_url: null },
      ],
      [said.replies[0].uuid]: [{ url: TIKTOK, site: "TikTok", title: "Scout on TikTok", description: null, author: null, picture_url: null }],
    });
    // Neither Bluesky's page nor YouTube's nor Vimeo's was read.
    expect(asked.filter((url) => [BSKY, YOUTUBE, VIMEO].includes(url))).toEqual([]);
  });

  it("leave a thread readable when a site does not answer, and never read a private address", async () => {
    const ada = await register("ada@example.test", "Ada");
    const asked = theWeb({ "https://pictureless.example/a": page('<title>A plain page</title><meta property="og:image" content="http://127.0.0.1/secret.png">') });
    const made = await (await start(ada, { words: "https://down.example/gone http://127.0.0.1/admin http://localhost:8787/x https://pictureless.example/a" })).json() as Record<string, any>;
    expect(await previews(ada, made.uuid)).toEqual({ [made.uuid]: [{ url: "https://pictureless.example/a", site: "pictureless.example", title: "A plain page", description: null, author: null, picture_url: null }] });
    expect([...asked].sort()).toEqual(["https://down.example/gone", "https://pictureless.example/a"]);
  });
});

describe("a link whose page has a long head", () => {
  const originalOutbound = { ...outbound };
  afterEach(() => { Object.assign(outbound, originalOutbound); });

  // Bluesky names a post some 28 KB into its page; other sites later still.
  it("is read past its scripts and styles to where the page names itself", async () => {
    const ada = await register("ada@example.test", "Ada");
    theWeb({ "https://long.example/post": page(`<style>${"a{}".repeat(40_000)}</style><meta property="og:title" content="Named late">`) });
    const made = await (await start(ada, { words: "https://long.example/post" })).json() as Record<string, any>;
    expect(await previews(ada, made.uuid)).toMatchObject({ [made.uuid]: [{ title: "Named late", site: "long.example" }] });
  });
});

describe("links to Papol itself in a thread", () => {
  const originalOutbound = { ...outbound };
  afterEach(() => { Object.assign(outbound, originalOutbound); });

  it("are said from what Papol holds, and never fetched", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace");
    await befriend(ada, grace);
    await paperWithCopy(ada, DIGEST, "Attention at depth");
    await env.DB.prepare("UPDATE papers SET authors = ?, year = 2024, journal = 'J. Depth' WHERE sha256 = ?").bind(JSON.stringify(["A. Vaswani", "N. Shazeer", "N. Parmar"]), DIGEST).run();
    const project = await ok("POST", "/api/projects", { headers: ada.headers, json: { name: "Error dynamics" } }) as Record<string, any>;
    await ok("PUT", `/api/projects/${project.uuid}`, { headers: ada.headers, json: { description: "For members' eyes." } });
    const { invite_code } = await ok("POST", `/api/projects/${project.uuid}/invite`, { headers: ada.headers });
    const asked = theWeb({});
    const JOIN = `https://papol.io/projects/join/${invite_code}`, PAPER = `https://papol.test/paper/${DIGEST.slice(0, 32)}`;
    const made = await (await start(ada, { words: `Join us: ${JOIN} and read ${PAPER} first. Not these: https://papol.io/projects/join/0000000000 https://papol.io/lounge` })).json() as Record<string, any>;
    // Grace is not in the project: she is shown what anyone signed in sees of it, and not what it is about.
    expect(await previews(grace, made.uuid)).toEqual({ [made.uuid]: [
      { url: JOIN, kind: "invitation", site: "Papol", title: "Error dynamics", description: "Kept by Ada", author: null, picture_url: null },
      { url: PAPER, kind: "paper", site: "Papol", title: "Attention at depth", description: "A. Vaswani et al. · 2024 · J. Depth", author: null, picture_url: null },
    ] });
    // An invitation closed has no card. Nothing of Papol's was fetched, the links with no card included.
    await ok("DELETE", `/api/projects/${project.uuid}/invite`, { headers: ada.headers });
    expect((await previews(grace, made.uuid))[made.uuid].map((link) => link.kind)).toEqual(["paper"]);
    expect(asked).toEqual([]);
    expect(await count("link_previews")).toBe(0);
  });
});
