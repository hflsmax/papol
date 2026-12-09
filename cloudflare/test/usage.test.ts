// What Papol asks of the services outside it, counted by user
// (src/usage.ts), and the admin's report of it. The services are stood in
// for.
import { env } from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";

import { claim, enqueue, type Job } from "../src/jobs/queue";
import { runOne } from "../src/jobs/run";
import { SEND_EMAIL } from "../src/jobs/notifications";
import { KIND as AIDS, MODEL } from "../src/papers/aids";
import { browserCost, dayOf, during, meter, ocrCost, SERVICES, tokenCost } from "../src/usage";
import { call, exec, ok, paperWithCopy, register, rows, sha256, uuid, type Account, type Json } from "./helpers";

const used = (where = "1 = 1", ...binds: unknown[]) =>
  rows<Json>(`SELECT user_uuid, service, operation, calls, failures, throttled, units, input_tokens, output_tokens, cost_micros, day FROM api_usage WHERE ${where} ORDER BY service, operation, user_uuid`, ...binds);

async function admin(): Promise<Account> {
  const account = await register();
  await exec("UPDATE users SET is_admin = 1 WHERE uuid = ?", account.uuid);
  return account;
}

// The services, stood in for by host.
function hosts(answers: Record<string, (request: Request) => Response | Promise<Response>>) {
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(String(input), init);
    const answer = answers[new URL(request.url).hostname];
    return answer ? answer(request) : new Response("no such host", { status: 502 });
  });
}

async function ran(kind: string, payload: Json, userUuid: string | null, withEnv: Partial<Env> = {}) {
  const job = enqueue(env.DB, kind, payload, { userUuid });
  await job.statement.run();
  return runOne({ ...env, ...withEnv } as Env, await claim(env.DB, job.uuid, "test") as Job);
}

describe("what a call costs", () => {
  it("is the list price of the model that answered, of the pages read, and of the browser's time", () => {
    expect(tokenCost("claude-opus-5-5", { input: 1_000_000, output: 1_000_000 })).toBe(24_000_000);
    expect(tokenCost("claude-opus-5-5", { input: 0, output: 0, cacheWrite: 1_000_000, cacheRead: 1_000_000 })).toBe(5_200_000);
    expect(tokenCost("a-model-nobody-priced", { input: 1_000_000, output: 1_000_000 })).toBe(0);
    expect(ocrCost(1000, false)).toBe(1_500_000);
    expect(browserCost(3_600_000)).toBe(90_000);
  });
});

describe("usage", () => {
  it("is kept by the day, the user and what was asked, added to as it is asked again", async () => {
    const reader = await register();
    await during(env, async () => {
      meter("crossref", "search");
      meter("crossref", "search", { ok: false });
      meter("openalex", "lookup", { throttled: true });
      meter("resend", "email", { calls: 0, units: 1, user: null });
    }, { user: reader.uuid });
    await during(env, async () => { meter("crossref", "search"); }, { user: reader.uuid });
    expect(await used()).toEqual([
      { user_uuid: reader.uuid, service: "crossref", operation: "search", calls: 3, failures: 1, throttled: 0, units: 0, input_tokens: 0, output_tokens: 0, cost_micros: 0, day: dayOf() },
      { user_uuid: reader.uuid, service: "openalex", operation: "lookup", calls: 1, failures: 1, throttled: 1, units: 0, input_tokens: 0, output_tokens: 0, cost_micros: 0, day: dayOf() },
      { user_uuid: null, service: "resend", operation: "email", calls: 0, failures: 0, throttled: 0, units: 1, input_tokens: 0, output_tokens: 0, cost_micros: 0, day: dayOf() },
    ]);
  });

  it("of a request is its signed-in user's, whether or not its route asked who they are, and nobody's signed out", async () => {
    const reader = await register();
    const digest = await sha256(`%PDF-1.4 ${uuid()}`);
    await paperWithCopy(reader, digest, "Attention Is All You Need");
    hosts({ "api.crossref.org": () => Response.json({ message: { items: [] } }), "api.openalex.org": () => Response.json({ results: [] }) });
    // The route answers anyone holding the digest and asks nobody who they are.
    await ok("GET", `/api/viewer/${digest}/info`, { headers: reader.headers });
    await ok("GET", `/api/viewer/${digest}/info`);
    const searches = await used("service = 'crossref'");
    expect(searches.map((u) => [u.user_uuid, u.operation, u.calls, u.failures])).toEqual([[null, "paper_search", 1, 0], [reader.uuid, "paper_search", 1, 0]]);
  });

  it("of an index says what it was for: a citation a reader opened is counted apart from a paper's own details", async () => {
    const reader = await register();
    const digest = await sha256(`%PDF-1.4 ${uuid()}`);
    await paperWithCopy(reader, digest, "Attention Is All You Need");
    hosts({ "api.crossref.org": () => Response.json({ message: { items: [] } }), "api.openalex.org": () => Response.json({ results: [] }) });
    const cited = { key: "b1", index: 1, raw: "Knuth D. The art of computer programming. Addison-Wesley, 1968." };
    await ok("POST", `/api/viewer-references/${digest}/resolve`, { headers: reader.headers, json: cited });
    // Looked up once for everyone: opening it again asks no index.
    await ok("POST", `/api/viewer-references/${digest}/resolve`, { headers: reader.headers, json: cited });
    await ok("GET", `/api/viewer/${digest}/info`, { headers: reader.headers });
    const asked = await used("service IN ('crossref', 'openalex') AND user_uuid = ?", reader.uuid);
    expect(asked.map((u) => [u.service, u.operation, u.calls])).toEqual([
      ["crossref", "citation_search", 1], ["crossref", "paper_search", 1],
      ["openalex", "citation_search", 1], ["openalex", "paper_search", 1],
    ]);
  });

  it("of a job is the user's it was queued for: Claude's tokens and what they cost", async () => {
    const reader = await register();
    const digest = await sha256(`%PDF-1.4 ${uuid()}`);
    const pages = [{ page: 1, text: "The stags lined the walls." }];
    await env.FILES.put(`uploads/${digest}.aids-source.json`, JSON.stringify({ pages }));
    hosts({ "api.anthropic.com": () => {
      const events: [string, Json][] = [
        ["message_start", { type: "message_start", message: { id: "msg_1", type: "message", role: "assistant", model: MODEL, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1200, output_tokens: 0 } } }],
        ["content_block_start", { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } }],
        ["content_block_delta", { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: JSON.stringify({ glosses: [], cards: [], characters: [] }) } }],
        ["content_block_stop", { type: "content_block_stop", index: 0 }],
        ["message_delta", { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 300 } }],
        ["message_stop", { type: "message_stop" }],
      ];
      return new Response(events.map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`).join(""), { headers: { "content-type": "text/event-stream" } });
    } });
    expect(await ran(AIDS, { sha256: digest }, reader.uuid, { ANTHROPIC_API_KEY: "sk-test" })).toBe(true);
    expect(await used("service = 'anthropic'")).toEqual([
      // 1200 tokens in at $4 a million and 300 out at $20: $0.0108.
      { user_uuid: reader.uuid, service: "anthropic", operation: "reading_aids", calls: 1, failures: 0, throttled: 0, units: 0, input_tokens: 1200, output_tokens: 300, cost_micros: 10_800, day: dayOf() },
    ]);
  });

  it("of an email is its recipient's, and the request that sent it Papol's own; a refused send is a failure", async () => {
    const reader = await register("reader@example.test");
    const mail = { EMAIL_API_URL: "https://mail.example.test/emails", EMAIL_API_KEY: "key", EMAIL_FROM: "papol@example.test" };
    let status = 200;
    hosts({ "mail.example.test": () => Response.json({ id: "sent" }, { status }) });
    await ran(SEND_EMAIL, { to: "reader@example.test", subject: "Hello", body: "Hello" }, null, mail);
    await ran(SEND_EMAIL, { to: "stranger@example.test", subject: "Hello", body: "Hello" }, null, mail);
    status = 429;
    await ran(SEND_EMAIL, { to: "reader@example.test", subject: "Hello", body: "Hello" }, null, mail);
    expect((await used("service = 'resend'")).map((u) => [u.user_uuid, u.operation, u.calls, u.failures, u.throttled, u.units])).toEqual([
      [null, "email", 0, 0, 0, 1],
      [reader.uuid, "email", 0, 0, 0, 1],
      [null, "send", 3, 1, 1, 0],
    ]);
  });
});

describe("the admin's usage report", () => {
  it("is for admins only", async () => {
    const reader = await register();
    expect((await call("GET", "/api/admin/usage", { headers: reader.headers })).status).toBe(403);
    expect((await call("GET", "/api/admin/usage")).status).toBe(401);
  });

  it("names every service and whether it is set up, sums the window, and gives each user's share, the dearest first", async () => {
    const boss = await admin();
    const ana = await register("ana@example.test", "Ana"), ben = await register("ben@example.test", "Ben");
    await during(env, async () => { meter("anthropic", "reading_aids", { input_tokens: 1000, output_tokens: 200, cost_micros: 8000 }); meter("crossref", "search"); }, { user: ana.uuid });
    await during(env, async () => { meter("crossref", "search"); meter("crossref", "search"); }, { user: ben.uuid });
    await during(env, async () => { meter("crossref", "lookup"); });
    // Outside the window.
    await exec("INSERT INTO api_usage (day, user_uuid, service, operation, calls) VALUES ('2020-01-01', ?, 'crossref', 'search', 40)", ben.uuid);

    const report = await ok("GET", "/api/admin/usage?days=7", { headers: boss.headers });
    expect(report).toMatchObject({ days: 7, counted_since: "2020-01-01" });
    expect(report.services.map((s: Json) => s.key)).toEqual(SERVICES.map((s) => s.key));
    expect(Object.fromEntries(report.services.map((s: Json) => [s.key, s.configured]))).toMatchObject({ anthropic: false, google_ocr: false, resend: false, crossref: true });
    expect(report.totals.map((t: Json) => [t.service, t.operation, t.calls, t.cost_micros])).toEqual([
      ["anthropic", "reading_aids", 1, 8000], ["crossref", "lookup", 1, 0], ["crossref", "search", 3, 0],
    ]);
    expect(report.users.map((u: Json) => [u.user?.display_name ?? null, u.cost_micros, u.calls])).toEqual([["Ana", 8000, 2], ["Ben", 0, 2], [null, 0, 1]]);
    expect(report.users[0].user).toMatchObject({ uuid: ana.uuid, email: "ana@example.test", is_admin: false, closed: false });
    expect(report.users[0].usage).toEqual([
      { service: "anthropic", operation: "reading_aids", calls: 1, failures: 0, throttled: 0, units: 0, input_tokens: 1000, output_tokens: 200, cost_micros: 8000 },
      { service: "crossref", operation: "search", calls: 1, failures: 0, throttled: 0, units: 0, input_tokens: 0, output_tokens: 0, cost_micros: 0 },
    ]);
    expect((await ok("GET", "/api/admin/usage?days=365", { headers: boss.headers })).users.length).toBe(3);
    expect((await call("GET", "/api/admin/usage?days=0", { headers: boss.headers })).status).toBe(400);
  });
});
