// A scanned paper read again by Google (src/papers/ocr.ts): who may set
// it going, what is sent, and what is kept. Google is stood in for.
import { createExecutionContext, createMessageBatch, env, getQueueResult } from "cloudflare:test";
import { describe, expect, it, vi } from "vitest";

import { signedUrl } from "../src/files";
import worker from "../src/index";
import { KIND, MONTHLY_PAGES, ocrKey, pagesAsked, pagesOf, pagesThisMonth } from "../src/papers/ocr";
import type { Wakeup } from "../src/jobs/run";
import { call, exec, ok, paperWithCopy, register, row, rows, sha256, uuid, type Account, type Json } from "./helpers";

async function woken(id: string) {
  const batch = createMessageBatch<Wakeup>("papol-jobs", [{ id: uuid(), timestamp: new Date(), body: { job: id }, attempts: 1 }]);
  const ctx = createExecutionContext();
  await worker.queue(batch, env, ctx);
  return getQueueResult(batch, ctx);
}

// A service account whose key signs for real, so the JWT can be checked.
async function serviceAccount() {
  const pair = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
  const pkcs8 = new Uint8Array(await crypto.subtle.exportKey("pkcs8", pair.privateKey) as ArrayBuffer);
  const body = btoa(String.fromCharCode(...pkcs8)).replace(/(.{64})/g, "$1\n");
  return {
    publicKey: pair.publicKey,
    json: JSON.stringify({ type: "service_account", client_email: "ocr@papol.iam.gserviceaccount.com", private_key: `-----BEGIN PRIVATE KEY-----\n${body}\n-----END PRIVATE KEY-----\n`, token_uri: "https://oauth2.googleapis.com/token" }),
  };
}

const PROCESSOR = "projects/12345/locations/eu/processors/abcdef";

// Google's answer for some pages: on each, one line of two words.
function documentFor(pages: number[]) {
  let text = "";
  const answer = pages.map((pageNumber) => {
    const start = text.length;
    text += `Page ${pageNumber}\n`;
    const split = start + 5;
    const anchor = (from: number, to: number) => ({ textSegments: [{ ...(from ? { startIndex: String(from) } : {}), endIndex: String(to) }] });
    const poly = (x0: number, y0: number, x1: number, y1: number) => ({ normalizedVertices: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }] });
    return {
      pageNumber,
      lines: [{ layout: { textAnchor: anchor(start, text.length), boundingPoly: poly(0.1, 0.1, 0.3, 0.12) } }],
      tokens: [
        { layout: { textAnchor: anchor(start, split), boundingPoly: poly(0.1, 0.1, 0.2, 0.12) } },
        { layout: { textAnchor: anchor(split, text.length), boundingPoly: poly(0.22, 0.1, 0.3, 0.12) } },
      ],
    };
  });
  return { document: { text, pages: answer } };
}

interface Asked { url: string; pages: number[]; math: unknown; content: string; fieldMask: string; authorization: string | null }

function google(account: { publicKey: CryptoKey }, asked: Asked[], { status = 200 } = {}) {
  vi.stubGlobal("fetch", async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === "https://oauth2.googleapis.com/token") {
      const assertion = new URLSearchParams(String(init.body)).get("assertion")!;
      const [header, claims, signature] = assertion.split(".");
      const bytes = (part: string) => Uint8Array.from(atob(part.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
      expect(await crypto.subtle.verify("RSASSA-PKCS1-v1_5", account.publicKey, bytes(signature), new TextEncoder().encode(`${header}.${claims}`))).toBe(true);
      expect(JSON.parse(new TextDecoder().decode(bytes(claims)))).toMatchObject({ iss: "ocr@papol.iam.gserviceaccount.com", aud: "https://oauth2.googleapis.com/token", scope: "https://www.googleapis.com/auth/cloud-platform" });
      return Response.json({ access_token: "token-1", expires_in: 3600 });
    }
    const body = JSON.parse(await new Response(init.body).text());
    asked.push({ url, pages: body.processOptions.individualPageSelector.pages, math: body.processOptions.ocrConfig, content: body.rawDocument.content, fieldMask: body.fieldMask, authorization: new Headers(init.headers).get("authorization") });
    if (status !== 200) return Response.json({ error: { message: "Quota exceeded" } }, { status });
    return Response.json(documentFor(body.processOptions.individualPageSelector.pages));
  });
}

// A paper in the library, its PDF in the bucket.
async function scannedPaper(account: Account, bytes = `%PDF-1.4 ${uuid()}`): Promise<string> {
  const digest = await sha256(bytes);
  await paperWithCopy(account, digest, "A scanned paper");
  await env.FILES.put(`uploads/${digest}.pdf`, bytes, { httpMetadata: { contentType: "application/pdf" } });
  return digest;
}

const ask = (account: Account | null, digest: string, pages: unknown): Promise<Json> =>
  ok("POST", `/api/papers/${digest.slice(0, 32)}/ocr`, { headers: account?.headers ?? {}, json: { pages } });

describe("a scanned paper read again", () => {
  it("is off without the two secrets, and for someone not signed in", async () => {
    const account = await register();
    const digest = await scannedPaper(account);
    expect(await ask(account, digest, [1, 2])).toEqual({ status: "none" });
    Object.assign(env, { GOOGLE_OCR_KEY: "{}", GOOGLE_OCR_PROCESSOR: PROCESSOR });
    try {
      expect(await ask(null, digest, [1, 2])).toEqual({ status: "none" });
      expect(await row("SELECT 1 FROM jobs WHERE kind = ?", KIND)).toBeNull();
    } finally {
      Object.assign(env, { GOOGLE_OCR_KEY: undefined, GOOGLE_OCR_PROCESSOR: undefined });
    }
  });

  it("sends the scanned pages fifteen at a time, keeps the words, and says where", async () => {
    const account = await register();
    const service = await serviceAccount();
    Object.assign(env, { GOOGLE_OCR_KEY: service.json, GOOGLE_OCR_PROCESSOR: PROCESSOR });
    try {
      const bytes = `%PDF-1.4 ${uuid()}`;
      const digest = await scannedPaper(account, bytes);
      const pages = Array.from({ length: 17 }, (_, i) => i + 1);
      expect(await ask(account, digest, pages)).toEqual({ status: "pending" });
      // Asked again while it runs: the same one job.
      expect(await ask(account, digest, pages)).toEqual({ status: "pending" });
      const jobs = await env.DB.prepare("SELECT uuid FROM jobs WHERE kind = ?").bind(KIND).all<{ uuid: string }>();
      expect(jobs.results.length).toBe(1);

      const asked: Asked[] = [];
      google(service, asked);
      await woken(jobs.results[0].uuid);
      expect(await row<Json>("SELECT status, result, error FROM jobs WHERE uuid = ?", jobs.results[0].uuid)).toMatchObject({ status: "done", result: JSON.stringify({ pages: 17 }) });

      expect(asked.map((a) => a.pages)).toEqual([pages.slice(0, 15), [16, 17]]);
      expect(asked[0].url).toBe(`https://eu-documentai.googleapis.com/v1/${PROCESSOR}:process`);
      expect(asked[0].authorization).toBe("Bearer token-1");
      expect(atob(asked[0].content)).toBe(bytes);
      expect(asked[0].fieldMask).toBe("text,pages.pageNumber,pages.lines,pages.tokens");
      // The plain reading: math OCR is not asked for (MATH in papers/ocr.ts).
      expect(asked[0].math).toBeUndefined();

      const kept = await (await env.FILES.get(ocrKey(digest)))!.json<Json>();
      expect(kept.version).toBe(1);
      expect(kept.pages.map((p: Json) => p.number)).toEqual(pages);
      expect(kept.pages[16].lines).toEqual([{ box: [0.1, 0.1, 0.3, 0.12], words: [["Page", 0.1, 0.2], ["17", 0.22, 0.3]] }]);

      // Kept words are anyone's who can open the paper, and are fetched
      // from where the answer says.
      const ready = await ask(null, digest, []);
      expect(ready).toEqual({ status: "ready", url: expect.stringMatching(new RegExp(`^/uploads/${digest}\\.ocr\\.json\\?until=\\d+&sig=[\\w-]{43}$`)) });
      const fetched = await call("GET", ready.url);
      expect(fetched.status).toBe(200);
      expect((await fetched.json<Json>()).pages.length).toBe(17);
    } finally {
      Object.assign(env, { GOOGLE_OCR_KEY: undefined, GOOGLE_OCR_PROCESSOR: undefined });
    }
  });

  it("says whether the words are kept, to anyone, and sets nothing going by being asked", async () => {
    const account = await register();
    const digest = await scannedPaper(account);
    const kept = (name = digest.slice(0, 32)) => call("GET", `/api/papers/${name}/ocr`);
    expect(await (await kept()).json()).toEqual({ status: "none" });
    expect(await rows("SELECT uuid FROM jobs WHERE kind = ?", KIND)).toHaveLength(0);
    await env.FILES.put(ocrKey(digest), JSON.stringify({ version: 1, engine: "google-document-ocr", pages: [] }));
    expect(await (await kept()).json()).toEqual({ status: "ready", url: await signedUrl(env, ocrKey(digest)) });
    expect((await kept("0".repeat(32))).status).toBe(404);
  });

  it("is sent for by the upload itself, when the browser saw a scan", async () => {
    const account = await register();
    const service = await serviceAccount();
    Object.assign(env, { GOOGLE_OCR_KEY: service.json, GOOGLE_OCR_PROCESSOR: PROCESSOR });
    try {
      // The bytes are in, and no paper is saved yet.
      const bytes = `%PDF-1.4 ${uuid()}`;
      const digest = await sha256(bytes);
      await env.FILES.put(`uploads/${digest}.pdf`, bytes, { httpMetadata: { contentType: "application/pdf" } });
      vi.stubGlobal("fetch", async () => new Response("{}", { status: 503 }));
      const told = (pages: unknown) => ok("POST", "/api/papers/uploaded", { headers: account.headers, json: { file_path: `${digest}.pdf`, uploaded_name: "scan.pdf", scanned_pages: pages } });
      // Pages that are no page numbers start nothing, and refuse nothing.
      await told(["one"]);
      expect(await row("SELECT 1 FROM jobs WHERE kind = ?", KIND)).toBeNull();
      await told([1, 2, 3]);
      await told([1, 2, 3]);
      const jobs = await rows<Json>("SELECT uuid, payload, user_uuid FROM jobs WHERE \"key\" = ?", `${KIND}:${digest}`);
      expect(jobs.length).toBe(1);
      expect(JSON.parse(jobs[0].payload)).toEqual({ sha256: digest, pages: [1, 2, 3] });
      expect(jobs[0].user_uuid).toBe(account.uuid);

      google(service, []);
      await woken(jobs[0].uuid);
      expect(await env.FILES.head(ocrKey(digest))).not.toBeNull();
      // Saved, the paper's words are there on its first opening.
      await paperWithCopy(account, digest, "A scanned paper");
      expect(await ask(null, digest, [])).toEqual({ status: "ready", url: expect.stringMatching(new RegExp(`^/uploads/${digest}\\.ocr\\.json\\?until=\\d+&sig=[\\w-]{43}$`)) });
    } finally {
      Object.assign(env, { GOOGLE_OCR_KEY: undefined, GOOGLE_OCR_PROCESSOR: undefined });
    }
  });

  it("says a reading failed, and does not try again that day", async () => {
    const account = await register();
    const service = await serviceAccount();
    Object.assign(env, { GOOGLE_OCR_KEY: service.json, GOOGLE_OCR_PROCESSOR: PROCESSOR });
    try {
      const digest = await scannedPaper(account);
      await ask(account, digest, [1]);
      const job = (await row<{ uuid: string }>("SELECT uuid FROM jobs WHERE \"key\" = ?", `${KIND}:${digest}`))!;
      google(service, [], { status: 429 });
      await woken(job.uuid);
      expect(await row<Json>("SELECT status, error FROM jobs WHERE uuid = ?", job.uuid)).toEqual({ status: "failed", error: "Google could not read pages 1 to 1 (429: Quota exceeded)" });
      expect(await env.FILES.head(ocrKey(digest))).toBeNull();
      expect(await ask(account, digest, [1])).toEqual({ status: "failed" });
      // A day on, it is tried again.
      await exec("UPDATE jobs SET created_at = ? WHERE uuid = ?", new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(), job.uuid);
      expect(await ask(account, digest, [1])).toEqual({ status: "pending" });
    } finally {
      Object.assign(env, { GOOGLE_OCR_KEY: undefined, GOOGLE_OCR_PROCESSOR: undefined });
    }
  });

  it("sends no more pages in a month than the allowance, and refuses pages that are not page numbers", async () => {
    const account = await register();
    Object.assign(env, { GOOGLE_OCR_KEY: "{}", GOOGLE_OCR_PROCESSOR: PROCESSOR });
    try {
      const digest = await scannedPaper(account);
      for (const bad of [[], [0], [1, 1], [1.5], "1", null]) {
        expect((await call("POST", `/api/papers/${digest.slice(0, 32)}/ocr`, { headers: account.headers, json: { pages: bad } })).status).toBe(422);
      }
      const before = await pagesThisMonth(env.DB);
      const spent = Array.from({ length: 300 }, (_, i) => i + 1);
      const at = new Date().toISOString();
      for (let used = before; used + 300 <= MONTHLY_PAGES; used += 300) {
        await exec("INSERT INTO jobs (uuid, kind, payload, status, attempts, run_at, created_at) VALUES (?, ?, ?, 'done', 1, ?, ?)", uuid(), KIND, JSON.stringify({ sha256: "x", pages: spent }), at, at);
      }
      const left = MONTHLY_PAGES - (await pagesThisMonth(env.DB));
      expect(left).toBeLessThan(300);
      expect(await ask(account, digest, Array.from({ length: left + 1 }, (_, i) => i + 1))).toEqual({ status: "none" });
      expect(await ask(account, digest, Array.from({ length: Math.max(left, 1) }, (_, i) => i + 1))).toEqual({ status: left ? "pending" : "none" });
    } finally {
      Object.assign(env, { GOOGLE_OCR_KEY: undefined, GOOGLE_OCR_PROCESSOR: undefined });
    }
  });
});

describe("Google's document, as it is kept", () => {
  it("names page numbers whole, from 1, each once", () => {
    expect(pagesAsked([3, 1, 2])).toEqual([1, 2, 3]);
    expect(pagesAsked([1, 1])).toBeNull();
    expect(pagesAsked([0])).toBeNull();
  });

  it("puts each word in the line its text begins in, counts characters, not UTF-16 units, and says which words abut", () => {
    // A script capital is one character and two units. A comma is a token
    // of its own, with no space between it and its word.
    const text = "\u{1D49C} is\nnext, line\n";
    const layout = (from: number, to: number, x0: number, y0: number, x1: number, y1: number) => ({
      layout: { textAnchor: { textSegments: [{ ...(from ? { startIndex: String(from) } : {}), endIndex: String(to) }] }, boundingPoly: { normalizedVertices: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { ...(x0 ? { x: x0 } : {}), y: y1 }] } },
    });
    const pages = pagesOf({
      text,
      pages: [{
        pageNumber: 4,
        lines: [layout(0, 5, 0, 0.1, 0.2, 0.12), layout(5, 16, 0, 0.13, 0.3, 0.15)],
        tokens: [layout(0, 2, 0, 0.1, 0.05, 0.12), layout(2, 5, 0.06, 0.1, 0.2, 0.12), layout(5, 9, 0, 0.13, 0.1, 0.15), layout(9, 11, 0.1, 0.13, 0.12, 0.15), layout(11, 16, 0.14, 0.13, 0.3, 0.15)],
      }],
    });
    expect(pages).toEqual([{
      number: 4,
      lines: [
        { box: [0, 0.1, 0.2, 0.12], words: [["\u{1D49C}", 0, 0.05], ["is", 0.06, 0.2]] },
        { box: [0, 0.13, 0.3, 0.15], words: [["next", 0, 0.1, 1], [",", 0.1, 0.12], ["line", 0.14, 0.3]] },
      ],
    }]);
  });

  it("keeps a formula as one word that says where it reaches down the page", () => {
    // "(HinA) \\frac{a}{b}" then "of type \\tau^{\\prime}." as Google's math OCR gives them.
    const text = "(HinA) \\frac{a}{b}\nof \\tau^{\\prime}.\n";
    const layout = (from: number, to: number, x0: number, y0: number, x1: number, y1: number) => ({
      layout: { textAnchor: { textSegments: [{ ...(from ? { startIndex: String(from) } : {}), endIndex: String(to) }] }, boundingPoly: { normalizedVertices: [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { ...(x0 ? { x: x0 } : {}), y: y1 }] } },
    });
    const pages = pagesOf({
      text,
      pages: [{
        pageNumber: 1,
        lines: [layout(0, 19, 0.1, 0.1, 0.5, 0.14), layout(19, 37, 0.1, 0.2, 0.4, 0.22)],
        tokens: [
          layout(0, 1, 0.1, 0.11, 0.11, 0.13), layout(1, 5, 0.11, 0.11, 0.18, 0.13), layout(5, 7, 0.18, 0.11, 0.19, 0.13), layout(7, 19, 0.25, 0.1, 0.5, 0.14),
          layout(19, 22, 0.1, 0.2, 0.13, 0.22), layout(22, 35, 0.14, 0.2, 0.2, 0.22), layout(35, 37, 0.2, 0.2, 0.21, 0.22),
        ],
      }],
    });
    expect(pages[0].lines).toEqual([
      { box: [0.1, 0.1, 0.5, 0.14], words: [["(", 0.1, 0.11, 1], ["HinA", 0.11, 0.18, 1], [")", 0.18, 0.19], ["\\frac{a}{b}", 0.25, 0.5, 0, 0.1, 0.14]] },
      { box: [0.1, 0.2, 0.4, 0.22], words: [["of", 0.1, 0.13], ["\\tau^{\\prime}", 0.14, 0.2, 1, 0.2, 0.22], [".", 0.2, 0.21]] },
    ]);
  });
  it("says a page printed sideways is turned, by what most of its lines say", () => {
    const line = (from: number, to: number, orientation: string) => ({
      layout: { orientation, textAnchor: { textSegments: [{ ...(from ? { startIndex: String(from) } : {}), endIndex: String(to) }] }, boundingPoly: { normalizedVertices: [{ x: 0.1, y: 0.1 + from / 100 }, { x: 0.3, y: 0.1 + from / 100 }, { x: 0.3, y: 0.12 + from / 100 }, { x: 0.1, y: 0.12 + from / 100 }] } },
    });
    const page = (orientations: string[]) => ({ pageNumber: 1, lines: orientations.map((o, n) => line(n * 2, n * 2 + 2, o)), tokens: orientations.map((o, n) => line(n * 2, n * 2 + 2, o)) });
    const text = "a\nb\nc\nd\ne\n";
    const [turned, upright, mixed] = pagesOf({ text, pages: [
      page(["PAGE_LEFT", "PAGE_LEFT", "PAGE_LEFT", "PAGE_LEFT", "PAGE_UP"]),
      page(["PAGE_UP", "PAGE_UP", "PAGE_UP", "PAGE_UP", "PAGE_UP"]),
      page(["PAGE_LEFT", "PAGE_LEFT", "PAGE_UP", "PAGE_UP", "PAGE_UP"]),
    ] });
    expect(turned.turned).toBe("left");
    expect(turned.lines).toHaveLength(5);
    expect("turned" in upright).toBe(false);
    expect("turned" in mixed).toBe(false);
  });
});
