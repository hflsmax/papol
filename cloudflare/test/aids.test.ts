// A paper's reading aids, written by Claude (src/papers/aids.ts): who may
// have them prepared, what is sent, and what is kept. Claude is stood
// in for.
import { createExecutionContext, createMessageBatch, env, getQueueResult } from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";

import worker from "../src/index";
import { aidsKey, kept, KIND, MODEL, pagesGiven, sourceKey, VERSION } from "../src/papers/aids";
import type { Wakeup } from "../src/jobs/run";
import { call, defaultShelf, exec, mutation, ok, paperWithCopy, pushed, register, row, rows, sha256, uuid, type Account, type Json } from "./helpers";

async function woken(id: string) {
  const batch = createMessageBatch<Wakeup>("papol-jobs", [{ id: uuid(), timestamp: new Date(), body: { job: id }, attempts: 1 }]);
  const ctx = createExecutionContext();
  await worker.queue(batch, env, ctx);
  return getQueueResult(batch, ctx);
}

const PAGES = [
  { page: 1, text: "The stags lined the walls. No one had cut in on her all evening, and she knew what that meant. Tomorrow Marjorie would tell Bernice so." },
  { page: 2, text: "When the music stopped a dozen men who had meant to cut in fell back, and the chaperons nodded." },
];

const WRITTEN = {
  glosses: [
    { page: 1, phrase: "stags", note: "A young man at a dance without a date, expected to ask many girls to dance." },
    { page: 2, phrase: "chaperons", note: "Older women who came to watch over the young people." },
    // Not printed on the page it names: not kept.
    { page: 2, phrase: "stags", note: "Printed on page 1, not here." },
  ],
  cards: [
    {
      title: "Cutting in",
      body: ["At a dance a man without a partner could tap a dancing man on the shoulder and take over his partner.", "Girls were judged by how often it happened to them."],
      page: 2, phrase: "a dozen men who had meant to cut in fell back",
    },
    {
      title: "Chaperons",
      body: ["Older women sat at the edge of a dance to watch over the young people."],
      page: 1, phrase: "she knew what that meant",
    },
    // A background a card has explained already: not said a second time.
    {
      title: "Cutting  in",
      body: ["A man could take over another's partner in the middle of a dance."],
      page: 2, phrase: "the chaperons nodded",
    },
    // Nothing of it is printed: the card is not kept.
    { title: "Rumble seats", body: ["A folding seat."], page: 1, phrase: "the rumble seat" },
  ],
  characters: [
    { name: "Bernice", names: ["Bernice", "Miss Harvey"], who: "Marjorie's cousin, visiting for the summer." },
    // "Bernice" is the first's to keep; "Marjorie Harvey" is not printed.
    { name: "Marjorie Harvey", names: ["Marjorie", "Bernice"], who: "Bernice's cousin and hostess." },
    // Printed only as the start of another word: not kept.
    { name: "Tom", names: ["Tom"], who: "Nobody in this story." },
  ],
  parts: [
    // Out of order, as written: kept in the order the story is read.
    { title: "After the music", note: "The dance breaks up.", page: 2, phrase: "When the music stopped" },
    { title: "Along the wall", note: "The dance, and who is not dancing.", page: 1, phrase: "The stags lined the walls" },
    // A second part at the first's own words: one to a place.
    { title: "The dance", note: "Said twice.", page: 1, phrase: "The stags lined" },
    // Nothing of it is printed: not kept.
    { title: "The drive home", note: "Not in these pages.", page: 2, phrase: "In the car" },
  ],
  turns: [
    { title: "What she knew", note: "She sees how she stands.", page: 1, phrase: "she knew what that meant" },
  ],
};

interface Sent { model: string; system: string; text: string; betas: string | null; body: Json }

// Claude's streamed answer.
function claude(sent: Sent[], { status = 200, written = WRITTEN as Json, stop = "end_turn" } = {}) {
  vi.stubGlobal("fetch", async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url !== "https://api.anthropic.com/v1/messages") throw new Error(`Nothing stands in for ${url}`);
    const request = input instanceof Request ? input : new Request(url, init);
    const body = await request.json<Json>();
    sent.push({ model: body.model, system: body.system, text: body.messages[0].content, betas: request.headers.get("anthropic-beta"), body });
    if (status !== 200) return Response.json({ type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } }, { status });
    const events: [string, Json][] = [
      ["message_start", { type: "message_start", message: { id: "msg_1", type: "message", role: "assistant", model: MODEL, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 0 } } }],
      ["content_block_start", { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }],
      ["content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: JSON.stringify(written) } }],
      ["content_block_stop", { type: "content_block_stop", index: 0 }],
      ["message_delta", { type: "message_delta", delta: { stop_reason: stop, stop_sequence: null }, usage: { output_tokens: 50 } }],
      ["message_stop", { type: "message_stop" }],
    ];
    return new Response(events.map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });
  });
}

async function story(account: Account): Promise<string> {
  const digest = await sha256(`%PDF-1.4 ${uuid()}`);
  await paperWithCopy(account, digest, "A story");
  return digest;
}

const standing = (account: Account | null, digest: string): Promise<Json> =>
  ok("GET", `/api/papers/${digest.slice(0, 32)}/aids`, { headers: account?.headers ?? {} });
const prepare = (account: Account, digest: string, pages: unknown) =>
  call("POST", `/api/papers/${digest.slice(0, 32)}/aids`, { headers: account.headers, json: { pages } });

// An admin prepares aids anywhere, unchosen.
async function admin(): Promise<Account> {
  const account = await register();
  await exec("UPDATE users SET is_admin = 1 WHERE uuid = ?", account.uuid);
  return account;
}

const chooseUser = (boss: Account, account: Account, chosen = true) =>
  ok("PUT", `/api/admin/aids/users/${account.uuid}`, { headers: boss.headers, json: { can_prepare_aids: chosen } });
const chooseProject = (boss: Account, project: string, chosen = true) =>
  ok("PUT", `/api/admin/aids/projects/${project}`, { headers: boss.headers, json: { can_prepare_aids: chosen } });
const projectAsks = (boss: Account, project: string, aids_auto = true) =>
  call("PUT", `/api/admin/aids/projects/${project}`, { headers: boss.headers, json: { aids_auto } });

describe("a paper's reading aids", () => {
  it("are prepared by nobody the admin has not chosen: anyone else has none prepared, and reads what is kept", async () => {
    const boss = await admin();
    const reader = await register();
    const digest = await story(boss);
    Object.assign(env, { ANTHROPIC_API_KEY: "sk-test" });
    try {
      expect(await standing(reader, digest)).toEqual({ status: "off" });
      expect(await standing(null, digest)).toEqual({ status: "off" });
      expect(await (await prepare(reader, digest, PAGES)).json()).toEqual({ status: "off" });
      expect(await row("SELECT 1 FROM jobs WHERE kind = ?", KIND)).toBeNull();
      expect(await standing(boss, digest)).toEqual({ status: "none", can_prepare: true });
    } finally {
      Object.assign(env, { ANTHROPIC_API_KEY: undefined });
    }
  });

  it("are a chosen person's to prepare for the papers in their own nook, until the choice is taken back", async () => {
    const boss = await admin();
    const reader = await register(), other = await register();
    const own = await story(reader), others = await story(other);
    Object.assign(env, { ANTHROPIC_API_KEY: "sk-test" });
    try {
      expect(await chooseUser(boss, reader)).toEqual({ uuid: reader.uuid, can_prepare_aids: true });
      expect(await standing(reader, own)).toEqual({ status: "none", can_prepare: true });
      // Not a paper of theirs: said so, and nothing is started for it.
      expect(await standing(reader, others)).toMatchObject({ status: "none", can_prepare: false, why: expect.stringContaining("nook") });
      expect(await (await prepare(reader, others, PAGES)).json()).toMatchObject({ status: "none", can_prepare: false });
      // One only read, its copy not kept, is not in the nook either.
      await exec("UPDATE copies SET kept = 0 WHERE user_uuid = ? AND paper_sha256 = ?", reader.uuid, own);
      expect(await standing(reader, own)).toMatchObject({ status: "none", can_prepare: false });
      await exec("UPDATE copies SET kept = 1 WHERE user_uuid = ? AND paper_sha256 = ?", reader.uuid, own);
      // The choice is the person's alone: whoever else holds the paper is as before.
      expect(await standing(other, others)).toEqual({ status: "off" });
      expect(await row("SELECT 1 FROM jobs WHERE kind = ?", KIND)).toBeNull();
      expect(await (await prepare(reader, own, PAGES)).json()).toEqual({ status: "pending" });
      expect(await row("SELECT user_uuid FROM jobs WHERE kind = ?", KIND)).toEqual({ user_uuid: reader.uuid });

      await chooseUser(boss, reader, false);
      const next = await story(reader);
      expect(await standing(reader, next)).toEqual({ status: "off" });
      expect(await (await prepare(reader, next, PAGES)).json()).toEqual({ status: "off" });
    } finally {
      Object.assign(env, { ANTHROPIC_API_KEY: undefined });
    }
  });

  it("are anyone's to prepare for a paper a chosen project holds", async () => {
    const boss = await admin();
    const keeper = await register(), passer = await register();
    const held = await story(keeper), apart = await story(keeper);
    const project = await ok("POST", "/api/projects", { headers: keeper.headers, json: { name: "Stories" } });
    await ok("POST", `/api/projects/${project.uuid}/papers`, { headers: keeper.headers, json: { paper_sha256: held } });
    Object.assign(env, { ANTHROPIC_API_KEY: "sk-test" });
    try {
      expect(await standing(keeper, held)).toEqual({ status: "off" });
      expect(await chooseProject(boss, project.uuid)).toEqual({ uuid: project.uuid, can_prepare_aids: true, aids_auto: false });
      // A member, and somebody signed in who is in no project and has no copy; nobody signed out.
      expect(await standing(keeper, held)).toEqual({ status: "none", can_prepare: true });
      expect(await standing(passer, held)).toEqual({ status: "none", can_prepare: true });
      expect(await standing(null, held)).toEqual({ status: "off" });
      // Only the papers it holds: a member's other paper is as before.
      expect(await standing(keeper, apart)).toEqual({ status: "off" });
      expect(await (await prepare(passer, held, PAGES)).json()).toEqual({ status: "pending" });
      expect(await standing(keeper, held)).toEqual({ status: "pending" });

      // Taken out of the project, deleted with it, or the choice taken back: off again.
      const other = await story(keeper);
      await ok("POST", `/api/projects/${project.uuid}/papers`, { headers: keeper.headers, json: { paper_sha256: other } });
      expect(await standing(passer, other)).toEqual({ status: "none", can_prepare: true });
      await chooseProject(boss, project.uuid, false);
      expect(await standing(passer, other)).toEqual({ status: "off" });
      expect(await (await prepare(passer, other, PAGES)).json()).toEqual({ status: "off" });
      await chooseProject(boss, project.uuid);
      await ok("DELETE", `/api/projects/${project.uuid}`, { headers: keeper.headers });
      expect(await standing(passer, other)).toEqual({ status: "off" });
    } finally {
      Object.assign(env, { ANTHROPIC_API_KEY: undefined });
    }
  });

  it("are off without the secret, and nobody signed out has them prepared", async () => {
    const account = await admin();
    const digest = await story(account);
    expect(await standing(account, digest)).toMatchObject({ status: "none", can_prepare: false });
    expect(await (await prepare(account, digest, PAGES)).json()).toMatchObject({ status: "none", can_prepare: false });
    Object.assign(env, { ANTHROPIC_API_KEY: "sk-test" });
    try {
      expect(await standing(null, digest)).toEqual({ status: "off" });
      expect(await standing(account, digest)).toEqual({ status: "none", can_prepare: true });
      expect((await call("POST", `/api/papers/${digest.slice(0, 32)}/aids`, { json: { pages: PAGES } })).status).toBe(401);
      expect(await row("SELECT 1 FROM jobs WHERE kind = ?", KIND)).toBeNull();
    } finally {
      Object.assign(env, { ANTHROPIC_API_KEY: undefined });
    }
  });

  it("takes pages only as numbered text, in order", () => {
    expect(pagesGiven(PAGES)).toEqual(PAGES);
    expect(pagesGiven([])).toBeNull();
    expect(pagesGiven([{ page: 2, text: "words here" }, { page: 1, text: "words here" }])).toBeNull();
    expect(pagesGiven([{ page: 1, text: 7 }])).toBeNull();
    expect(pagesGiven([{ page: 1, text: "   " }])).toBeNull();
  });

  it("keeps only what its page prints", () => {
    const { glosses, cards, characters, structure } = kept(WRITTEN, PAGES);
    expect(structure.parts.map((part) => [part.page, part.title])).toEqual([[1, "Along the wall"], [2, "After the music"]]);
    expect(structure.turns).toEqual([WRITTEN.turns[0]]);
    // A text with no parts has no shape, whatever moments were written for it.
    expect(kept({ ...WRITTEN, parts: [WRITTEN.parts[0]] }, PAGES).structure).toEqual({ parts: [], turns: [] });
    expect(kept({ glosses: [] }, PAGES).structure).toEqual({ parts: [], turns: [] });
    expect(characters).toEqual([
      { id: "bernice", name: "Bernice", names: ["Bernice"], who: "Marjorie's cousin, visiting for the summer.", page: 1 },
      { id: "marjorie-harvey", name: "Marjorie Harvey", names: ["Marjorie"], who: "Bernice's cousin and hostess.", page: 1 },
    ]);
    expect(glosses.map((g) => [g.page, g.phrase])).toEqual([[1, "stags"], [2, "chaperons"]]);
    // In reading order, whatever order they were written in, each
    // opened from one place, and no title twice.
    expect(cards.map((c) => [c.id, c.page, c.phrase])).toEqual([
      ["chaperons", 1, "she knew what that meant"],
      ["cutting-in", 2, "a dozen men who had meant to cut in fell back"],
    ]);
    expect(cards[1].body[0]).toMatch(/^At a dance/);
    // Quotes and spacing aside.
    expect(kept({ glosses: [{ page: 1, phrase: "don’t  you", note: "A note." }] }, [{ page: 1, text: "Why don't you?" }]).glosses.length).toBe(1);
    // The words around a phrase are kept only when the page prints them, the phrase inside.
    const page = [{ page: 1, text: "The stags stood by. One of the unfortunate stags left." }];
    const around = (within: string) => kept({ glosses: [{ page: 1, phrase: "stags", within, note: "A note." }] }, page).glosses[0].within;
    expect(around("the unfortunate stags left")).toBe("the unfortunate stags left");
    expect(around("the lonely stags")).toBeUndefined();
    expect(around("One of the")).toBeUndefined();
    expect(around("")).toBeUndefined();
  });

  it("are written once from the pages a reader sent, and kept beside the PDF", async () => {
    const account = await admin();
    const digest = await story(account);
    Object.assign(env, { ANTHROPIC_API_KEY: "sk-test" });
    try {
      expect((await prepare(account, digest, "the text")).status).toBe(422);
      expect(await (await prepare(account, digest, PAGES)).json()).toEqual({ status: "pending" });
      // Asked again while it is written: the same one job.
      expect(await (await prepare(account, digest, PAGES)).json()).toEqual({ status: "pending" });
      expect(await standing(account, digest)).toEqual({ status: "pending" });
      const jobs = await env.DB.prepare("SELECT uuid FROM jobs WHERE kind = ?").bind(KIND).all<{ uuid: string }>();
      expect(jobs.results.length).toBe(1);

      const sent: Sent[] = [];
      claude(sent);
      await woken(jobs.results[0].uuid);
      expect(await row<Json>("SELECT status, result, error FROM jobs WHERE uuid = ?", jobs.results[0].uuid)).toMatchObject({ status: "done", result: JSON.stringify({ glosses: 2, cards: 2, characters: 2, parts: 2 }) });

      expect(sent.length).toBe(1);
      expect(sent[0].model).toBe("claude-opus-5-5");
      expect(sent[0].betas).toContain("server-side-fallback-2026-07-01");
      expect(sent[0].body).toMatchObject({ stream: true, thinking: { type: "adaptive" }, fallbacks: "default", output_config: { effort: "high", format: { type: "json_schema" } } });
      expect(sent[0].text).toContain('<page number="2">\nWhen the music stopped');

      const aids = await (await env.FILES.get(aidsKey(digest)))!.json<Json>();
      expect(aids).toMatchObject({ version: VERSION, model: MODEL });
      expect(aids.glosses.length).toBe(2);
      expect(aids.cards[1]).toEqual({ id: "cutting-in", title: "Cutting in", body: WRITTEN.cards[0].body, page: 2, phrase: "a dozen men who had meant to cut in fell back" });
      // Claude is told to explain a background once, and has one place to give a card.
      expect(sent[0].system).toContain("Each background is explained once.");
      expect(sent[0].body.output_config.format.schema.properties.cards.items.required).toEqual(["title", "body", "page", "phrase"]);
      expect(aids.characters.map((character: Json) => character.name)).toEqual(["Bernice", "Marjorie Harvey"]);
      // The text is not kept past the writing.
      expect(await env.FILES.head(sourceKey(digest))).toBeNull();

      // A list is told which of its papers have aids kept, whoever asks; and what is asked must be digests.
      const plainPaper = await story(account);
      expect(await (await call("POST", "/api/papers/aided", { json: { sha256s: [plainPaper, digest, digest] } })).json()).toEqual({ sha256s: [digest] });
      expect((await call("POST", "/api/papers/aided", { json: { sha256s: ["x"] } })).status).toBe(422);
      // Aids kept before they were noted are noted when a reader is told they are ready.
      await exec("DELETE FROM paper_aids");
      expect(await (await call("POST", "/api/papers/aided", { json: { sha256s: [digest] } })).json()).toEqual({ sha256s: [] });
      await standing(null, digest);
      expect(await (await call("POST", "/api/papers/aided", { json: { sha256s: [digest] } })).json()).toEqual({ sha256s: [digest] });

      // Kept aids are anyone's who can open the paper: where they are is told to all, and the file asks who is asking, as the PDF does.
      const ready = await standing(null, digest);
      expect(ready).toEqual({ status: "ready", url: `/${aidsKey(digest)}` });
      expect((await call("GET", ready.url)).status).toBe(401);
      expect((await (await call("GET", ready.url, { headers: (await register()).headers })).json<Json>()).cards.length).toBe(2);
      // And are not written twice.
      expect(await (await prepare(account, digest, PAGES)).json()).toMatchObject({ status: "ready" });
      expect(await env.DB.prepare("SELECT uuid FROM jobs WHERE kind = ?").bind(KIND).all()).toMatchObject({ results: [{}] });
    } finally {
      Object.assign(env, { ANTHROPIC_API_KEY: undefined });
    }
  });

  it("say so when Claude refuses the key, and may be asked for again", async () => {
    const account = await admin();
    const digest = await story(account);
    Object.assign(env, { ANTHROPIC_API_KEY: "sk-wrong" });
    try {
      await prepare(account, digest, PAGES);
      const job = await row<Json>('SELECT uuid FROM jobs WHERE "key" = ?', `${KIND}:${digest}`);
      claude([], { status: 401 });
      await woken(job!.uuid);
      expect(await row<Json>("SELECT status, error FROM jobs WHERE uuid = ?", job!.uuid)).toEqual({ status: "failed", error: "ANTHROPIC_API_KEY was refused" });
      expect(await standing(account, digest)).toEqual({ status: "failed" });
      expect(await (await prepare(account, digest, PAGES)).json()).toEqual({ status: "pending" });
    } finally {
      Object.assign(env, { ANTHROPIC_API_KEY: undefined });
    }
  });

  it("are prepared for as many papers a day as one reader asks", async () => {
    const account = await admin();
    Object.assign(env, { ANTHROPIC_API_KEY: "sk-test" });
    try {
      for (let n = 0; n < 8; n += 1) expect(await (await prepare(account, await story(account), PAGES)).json()).toEqual({ status: "pending" });
    } finally {
      Object.assign(env, { ANTHROPIC_API_KEY: undefined });
    }
  });
});

// A shelf that asks for the aids of whatever is put on it (migration 0082).
describe("a shelf that asks for reading aids", () => {
  const nook = (account: Account): Promise<Json> => ok("GET", `/api/users/${account.uuid}/nook`, { headers: account.headers });
  const asks = (account: Account, shelf: string, aids_auto = true) => call("PUT", `/api/shelves/${shelf}`, { headers: account.headers, json: { aids_auto } });
  const waiting = async (account: Account): Promise<string[]> =>
    (await rows<{ paper_sha256: string }>("SELECT paper_sha256 FROM aids_wanted WHERE user_uuid = ? ORDER BY paper_sha256", account.uuid)).map((w) => w.paper_sha256);
  // A paper Papol holds, kept on display by somebody else.
  async function held(): Promise<string> {
    const keeper = await register();
    const digest = await sha256(`%PDF-1.4 ${uuid()}`);
    await paperWithCopy(keeper, digest, "A story", { shelfUuid: await defaultShelf(keeper) });
    return digest;
  }
  const keep = (account: Account, digest: string) => ok("POST", `/api/papers/${digest.slice(0, 32)}/add-to-nook`, { headers: account.headers });
  const otherShelf = async (account: Account): Promise<string> =>
    (await row<{ uuid: string }>("SELECT uuid FROM shelves WHERE user_uuid = ? AND is_default = 0", account.uuid))!.uuid;

  it("is the say of someone chosen to have aids prepared, and of nobody else", async () => {
    const boss = await admin();
    const reader = await register();
    const shelf = await defaultShelf(reader);
    Object.assign(env, { ANTHROPIC_API_KEY: "sk-test" });
    try {
      expect((await nook(reader)).aids).toEqual({ shelves_may_ask: false, wanted: [] });
      expect((await asks(reader, shelf)).status).toBe(403);
      expect((await asks(reader, shelf, "yes" as never)).status).toBe(422);
      await chooseUser(boss, reader);
      expect((await nook(reader)).aids).toEqual({ shelves_may_ask: true, wanted: [] });
      expect(await (await asks(reader, shelf)).json()).toMatchObject({ uuid: shelf, aids_auto: true });
      expect((await nook(reader)).shelves.map((s: Json) => s.aids_auto)).toEqual([true, false]);
      // Nobody else is told which shelves ask.
      expect((await ok("GET", `/api/users/${reader.uuid}/nook`, { headers: boss.headers })).shelves).toEqual([]);
      // Somebody else's shelf is not theirs to set.
      expect((await asks(boss, shelf)).status).toBe(404);
      expect(await (await asks(reader, shelf, false)).json()).toMatchObject({ aids_auto: false });
      expect((await nook(reader)).shelves.map((s: Json) => s.aids_auto)).toEqual([false, false]);
    } finally {
      Object.assign(env, { ANTHROPIC_API_KEY: undefined });
    }
    // Without a Claude to ask, no shelf asks.
    expect((await nook(reader)).aids).toEqual({ shelves_may_ask: false, wanted: [] });
    expect((await asks(reader, shelf)).status).toBe(403);
  });

  it("marks a paper put on it as waiting, however it got there, and nothing that was there before", async () => {
    const boss = await admin();
    const reader = await register();
    await chooseUser(boss, reader);
    const shelf = await defaultShelf(reader);
    const other = await otherShelf(reader);
    Object.assign(env, { ANTHROPIC_API_KEY: "sk-test" });
    try {
      // There before the shelf asked: not asked for.
      const before = await held();
      await keep(reader, before);
      await asks(reader, shelf);
      expect(await waiting(reader)).toEqual([]);
      // A word about it is not putting it on the shelf.
      await ok("PUT", `/api/papers/${before.slice(0, 32)}`, { headers: reader.headers, json: { summary: "Read twice." } });
      expect(await waiting(reader)).toEqual([]);

      // Added to the nook: it goes on the default shelf, which asks.
      const added = await held();
      await keep(reader, added);
      // Moved there from a shelf that does not ask.
      const moved = await held();
      await paperWithCopy(reader, await sha256(uuid()), "Elsewhere", { shelfUuid: other });
      await keep(reader, moved);
      await exec("DELETE FROM aids_wanted WHERE paper_sha256 = ?", moved);
      await ok("PUT", `/api/papers/${moved.slice(0, 32)}`, { headers: reader.headers, json: { shelf_uuid: other } });
      expect(await waiting(reader)).toEqual([added]);
      await ok("PUT", `/api/papers/${moved.slice(0, 32)}`, { headers: reader.headers, json: { shelf_uuid: shelf } });
      // Put there by Papol for Mac.
      const synced = await held();
      await pushed(reader, mutation([{ table: "copies", uuid: uuid(), operation: "upsert", values: { paper_sha256: synced, shelf_uuid: shelf } }]));
      // Put on a shelf that does not ask.
      const aside = await held();
      await pushed(reader, mutation([{ table: "copies", uuid: uuid(), operation: "upsert", values: { paper_sha256: aside, shelf_uuid: other } }]));
      expect(await waiting(reader)).toEqual([added, moved, synced].sort());
      expect((await nook(reader)).aids.wanted.sort()).toEqual([added, moved, synced].sort());
      expect(await standing(reader, added)).toEqual({ status: "none", can_prepare: true, auto: true });
      expect(await standing(reader, before)).toEqual({ status: "none", can_prepare: true });
      // It waits for its own user only.
      expect(await standing(boss, added)).toEqual({ status: "none", can_prepare: true });

      // No longer chosen, the shelf asks for nothing and nothing waits to be sent.
      await chooseUser(boss, reader, false);
      await keep(reader, await held());
      expect((await waiting(reader)).length).toBe(3);
      expect((await nook(reader)).aids).toEqual({ shelves_may_ask: false, wanted: [] });
      expect(await standing(reader, added)).toEqual({ status: "off" });
    } finally {
      Object.assign(env, { ANTHROPIC_API_KEY: undefined });
    }
  });

  it("stops waiting once the writing is set going, or there is nothing to prepare", async () => {
    const account = await admin();
    const shelf = await defaultShelf(account);
    Object.assign(env, { ANTHROPIC_API_KEY: "sk-test" });
    try {
      await asks(account, shelf);
      const [sent, wordless, dropped] = [await held(), await held(), await held()];
      for (const digest of [sent, wordless, dropped]) await keep(account, digest);
      expect((await waiting(account)).length).toBe(3);
      expect(await (await prepare(account, sent, PAGES)).json()).toEqual({ status: "pending" });
      // A scan with no words in it: nothing to wait for.
      expect((await prepare(account, wordless, [{ page: 1, text: "" }])).status).toBe(422);
      expect((await call("DELETE", `/api/papers/${dropped.slice(0, 32)}/aids/wanted`, { headers: account.headers })).status).toBe(204);
      expect(await waiting(account)).toEqual([]);
      expect(await standing(account, wordless)).toEqual({ status: "none", can_prepare: true });
    } finally {
      Object.assign(env, { ANTHROPIC_API_KEY: undefined });
    }
  });

  it("goes with its shelf, and with its user", async () => {
    const account = await admin();
    const shelf = await otherShelf(account);
    Object.assign(env, { ANTHROPIC_API_KEY: "sk-test" });
    try {
      await asks(account, shelf);
      await asks(account, await defaultShelf(account));
      await keep(account, await held());
      expect((await call("DELETE", `/api/shelves/${shelf}`, { headers: account.headers })).status).toBeLessThan(300);
      expect((await rows("SELECT 1 FROM shelf_aids WHERE user_uuid = ?", account.uuid)).length).toBe(1);
    } finally {
      Object.assign(env, { ANTHROPIC_API_KEY: undefined });
    }
  });
});

// A project that asks for the aids of whatever is put in it (migration 0085).
describe("a project that asks for reading aids", () => {
  const nook = (account: Account): Promise<Json> => ok("GET", `/api/users/${account.uuid}/nook`, { headers: account.headers });
  const waiting = async (account: Account): Promise<string[]> =>
    (await rows<{ paper_sha256: string }>("SELECT paper_sha256 FROM aids_wanted WHERE user_uuid = ? ORDER BY paper_sha256", account.uuid)).map((w) => w.paper_sha256);
  const put = (account: Account, project: string, digest: string): Promise<Json> =>
    ok("POST", `/api/projects/${project}/papers`, { headers: account.headers, json: { paper_sha256: digest } });

  it("is the admin's to say, of a project chosen to have aids prepared", async () => {
    const boss = await admin();
    const keeper = await register();
    const project = await ok("POST", "/api/projects", { headers: keeper.headers, json: { name: "Stories" } });
    expect((await projectAsks(keeper, project.uuid)).status).toBe(403);
    // Not chosen: it cannot ask.
    expect((await projectAsks(boss, project.uuid)).status).toBe(409);
    expect((await projectAsks(boss, project.uuid, "yes" as never)).status).toBe(422);
    expect((await call("PUT", `/api/admin/aids/projects/${project.uuid}`, { headers: boss.headers, json: {} })).status).toBe(422);
    expect((await projectAsks(boss, "no-such-project")).status).toBe(404);
    await chooseProject(boss, project.uuid);
    expect(await (await projectAsks(boss, project.uuid)).json()).toEqual({ uuid: project.uuid, can_prepare_aids: true, aids_auto: true });
    const listed = async () => (await ok("GET", "/api/admin/aids", { headers: boss.headers })).projects.find((p: Json) => p.uuid === project.uuid);
    expect(await listed()).toMatchObject({ can_prepare_aids: true, aids_auto: true });
    // Chosen again, it asks still; taken off the list, it stops, and starts out not asking.
    expect(await chooseProject(boss, project.uuid)).toEqual({ uuid: project.uuid, can_prepare_aids: true, aids_auto: true });
    expect(await chooseProject(boss, project.uuid, false)).toEqual({ uuid: project.uuid, can_prepare_aids: false, aids_auto: false });
    expect(await chooseProject(boss, project.uuid)).toEqual({ uuid: project.uuid, can_prepare_aids: true, aids_auto: false });
    await projectAsks(boss, project.uuid);
    expect(await (await projectAsks(boss, project.uuid, false)).json()).toEqual({ uuid: project.uuid, can_prepare_aids: true, aids_auto: false });
    expect(await listed()).toMatchObject({ can_prepare_aids: true, aids_auto: false });
  });

  it("marks a paper put in it as waiting for whoever put it there, and nothing that was there before", async () => {
    const boss = await admin();
    // Nobody here is chosen for their own nook.
    const keeper = await register(), passer = await register();
    const project = await ok("POST", "/api/projects", { headers: keeper.headers, json: { name: "Stories" } });
    const before = await story(keeper), added = await story(keeper), later = await story(keeper);
    Object.assign(env, { ANTHROPIC_API_KEY: "sk-test" });
    try {
      // Chosen, and not yet asking: a paper put in waits for nobody.
      await chooseProject(boss, project.uuid);
      expect(await put(keeper, project.uuid, before)).not.toHaveProperty("aids_wanted");
      await projectAsks(boss, project.uuid);
      expect(await waiting(keeper)).toEqual([]);

      expect(await put(keeper, project.uuid, added)).toMatchObject({ uuid: project.uuid, aids_wanted: true });
      expect(await waiting(keeper)).toEqual([added]);
      expect(await nook(keeper)).toMatchObject({ aids: { shelves_may_ask: false, wanted: [added] } });
      expect(await standing(keeper, added)).toEqual({ status: "none", can_prepare: true, auto: true });
      expect(await standing(keeper, before)).toEqual({ status: "none", can_prepare: true });
      // It waits for the member who put it there only; put in again, it is not marked again.
      expect(await standing(passer, added)).toEqual({ status: "none", can_prepare: true });
      expect(await put(keeper, project.uuid, added)).not.toHaveProperty("aids_wanted");

      // Its text sent, it waits no longer.
      expect(await (await prepare(keeper, added, PAGES)).json()).toEqual({ status: "pending" });
      expect(await waiting(keeper)).toEqual([]);

      // No longer asking: what waits is not sent, and nothing more is marked.
      await put(keeper, project.uuid, later);
      expect((await nook(keeper)).aids.wanted).toEqual([later]);
      await projectAsks(boss, project.uuid, false);
      expect((await nook(keeper)).aids.wanted).toEqual([]);
      expect(await standing(keeper, later)).toEqual({ status: "none", can_prepare: true });
      const after = await story(keeper);
      expect(await put(keeper, project.uuid, after)).not.toHaveProperty("aids_wanted");
      expect(await waiting(keeper)).toEqual([later]);
    } finally {
      Object.assign(env, { ANTHROPIC_API_KEY: undefined });
    }
    // Without a Claude to ask, no project asks.
    await projectAsks(boss, project.uuid);
    expect(await put(keeper, project.uuid, await story(keeper))).not.toHaveProperty("aids_wanted");
    expect((await nook(keeper)).aids.wanted).toEqual([]);
  });
});
