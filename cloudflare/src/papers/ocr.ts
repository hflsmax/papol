// A scanned paper read again: its pages sent to Google's Document AI
// (Enterprise Document OCR), and the words that come back kept beside the
// PDF, for the viewer's rules to read in place of the text the scanner's
// own OCR laid over the pictures (analyzer/src/rules/ocr.ts).
//
// The PDF is never changed: its digest is its name. What is kept is a
// second object, `uploads/<sha256>.ocr.json`, written once.
//
// The browser is what knows a paper is a scan (layout.scanned), and which
// of its pages are. An upload says so as it is sent (`scanned_pages` on
// `POST /api/papers/uploaded`, from shared/printed.js), so the words are
// sent for before the paper is first opened; and the viewer asks `POST /api/papers/:name/ocr` with those page
// numbers (`GET` only asks whether the words are kept, for a copy of the
// PDF to be made with them in it: shared/ocrPdf.js). The answer is the words' address when they are kept, or that
// they are on their way, and then a job (`ocr_paper`) is what fetches
// them: the scanned pages, fifteen to a request, which is what Google's
// online door takes. One live job a paper, by the job's key.
//
// What it costs is held down three ways: a paper is read once, ever; a
// paper too large for one request's memory is not read; and no more pages
// are sent in a calendar month than `counts.ocr_pages_per_month`.
//
// Two secrets turn it on (secrets.d.ts): GOOGLE_OCR_KEY, a service
// account's JSON key, and GOOGLE_OCR_PROCESSOR, the processor's name,
// `projects/…/locations/…/processors/…`. Without both, nothing is asked
// of Google and the viewer reads the PDF's own text, as before.

import { Buffer } from "node:buffer";

import limits from "../../../config/app_limits.json";
import type { User } from "../auth";
import { batch, one, type Row } from "../db";
import { fileUrl, paperKey, UPLOADS } from "../files";
import { enqueue, JobError, wake } from "../jobs/queue";
import { answered, meter, ocrCost } from "../usage";

export const KIND = "ocr_paper";
// Whether Google reads formulas as formulas (its math OCR, a premium
// feature of the same processor: each formula one word in LaTeX with its
// own box). Off: tried on the library's five scans, it changed no heading,
// citation, figure or rule the rules find from the plain reading, only how
// a formula in a sentence is spelt, and costs four times the page. The
// reading with it on is the second form, kept under its own name, so a
// paper is read again when this changes.
export const MATH = false;
export const VERSION = MATH ? 2 : 1;
export const ENGINE = MATH ? "google-document-ocr-math" : "google-document-ocr";

// Google's online door takes fifteen pages a request.
export const PAGES_PER_REQUEST = 15;
export const MAX_BYTES = limits.files.ocr_mb * 1024 * 1024;
export const MAX_PAGES = limits.counts.ocr_pages_per_paper;
export const MONTHLY_PAGES = limits.counts.ocr_pages_per_month;

const PROCESSOR = /^projects\/[^/]+\/locations\/([a-z0-9-]+)\/processors\/[^/]+(?:\/processorVersions\/[^/]+)?$/;
const SCOPE = "https://www.googleapis.com/auth/cloud-platform";
// Only what is kept is asked for: the text, and each page's lines and words.
// The mask names a page's fields and goes no deeper: Google refuses
// "pages.lines.layout".
const FIELDS = "text,pages.pageNumber,pages.lines,pages.tokens";

// Kept under the form's number where it is not the first, so a paper read
// in one form is read again in the other.
export function ocrKey(sha256: string): string {
  return `${UPLOADS}${sha256}.ocr${VERSION === 1 ? "" : VERSION}.json`;
}
// Every name a paper's words may be kept under, for when it is dropped.
export const ocrKeys = (sha256: string): string[] => [`${UPLOADS}${sha256}.ocr.json`, `${UPLOADS}${sha256}.ocr2.json`];

// Where the kept words are fetched from: the bucket, or the Worker's own
// route to the same key.
export function ocrUrl(env: Env, sha256: string): string {
  return fileUrl(env, ocrKey(sha256)) ?? `/${ocrKey(sha256)}`;
}

export function configured(env: Env): boolean {
  return Boolean(env.GOOGLE_OCR_KEY && env.GOOGLE_OCR_PROCESSOR);
}

// The page numbers a request names: whole, from 1, each once, in order.
// Null when they are not that.
export function pagesAsked(given: unknown): number[] | null {
  if (!Array.isArray(given) || !given.length || given.length > MAX_PAGES) return null;
  if (!given.every((n) => Number.isInteger(n) && n >= 1 && n <= 100000)) return null;
  const pages = [...new Set(given as number[])].sort((a, b) => a - b);
  return pages.length === given.length ? pages : null;
}

// The pages sent to be read since this calendar month began, by jobs that
// have not failed.
export async function pagesThisMonth(db: D1Database, at = new Date()): Promise<number> {
  const since = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), 1)).toISOString();
  const row = await one<{ pages: number }>(
    db,
    "SELECT COALESCE(SUM(json_array_length(payload, '$.pages')), 0) AS pages FROM jobs WHERE kind = ? AND status != 'failed' AND created_at >= ?",
    KIND, since,
  );
  return row?.pages ?? 0;
}

export type Asked = { status: "ready"; url: string } | { status: "pending" | "failed" | "none" };

// Whether a paper's better words are kept, and where. Only asked: nothing
// is set going. It is what a reader about to take a copy of the PDF asks,
// to be offered one with these words in it (shared/ocrPdf.js).
export async function wordsKept(env: Env, sha256: string): Promise<Asked> {
  return (await env.FILES.head(ocrKey(sha256))) ? { status: "ready", url: ocrUrl(env, sha256) } : { status: "none" };
}

// A paper's better words, asked for: where they are kept ("ready"), that
// they are being fetched ("pending"), that the last try failed and is not
// made again for a day ("failed"), or that there are none to be had
// ("none": nobody signed in, the feature off, the PDF too large or the
// month's pages spent). Asking is what sets the reading going, for the
// pages named. The user and the pages are fetched only when they are
// needed. Null when a reading would start but the pages are not page
// numbers.
export async function wordsFor(env: Env, sha256: string, who: () => Promise<User | null>, named: () => Promise<unknown>): Promise<Asked | null> {
  const kept = await wordsKept(env, sha256);
  if (kept.status === "ready") return kept;
  const user = await who();
  if (!user || !configured(env)) return { status: "none" };
  const key = `${KIND}:${sha256}`;
  const last = await one<{ status: string; created_at: string }>(env.DB, 'SELECT status, created_at FROM jobs WHERE "key" = ? ORDER BY created_at DESC LIMIT 1', key);
  if (last && (last.status === "queued" || last.status === "running")) return { status: "pending" };
  if (last?.status === "failed" && Date.parse(last.created_at) > Date.now() - 24 * 60 * 60 * 1000) return { status: "failed" };
  const pages = pagesAsked(await named());
  if (!pages) return null;
  const object = await env.FILES.head(paperKey(sha256));
  if (!object || object.size > MAX_BYTES) return { status: "none" };
  if ((await pagesThisMonth(env.DB)) + pages.length > MONTHLY_PAGES) return { status: "none" };
  const job = enqueue(env.DB, KIND, { sha256, pages }, { key, userUuid: user.uuid });
  await batch(env.DB, [job.statement]);
  await wake(env, [job.uuid]);
  return { status: "pending" };
}

// ---------------------------------------------------------------- Google

interface ServiceAccount { client_email: string; private_key: string; token_uri?: string }

const base64Url = (bytes: ArrayBuffer | Uint8Array | string): string =>
  Buffer.from(typeof bytes === "string" ? new TextEncoder().encode(bytes) : new Uint8Array(bytes as ArrayBuffer)).toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

// An access token for the service account: a JWT it signs, exchanged at
// Google's token door. Good for an hour; a job asks for one of its own.
export async function accessToken(env: Env): Promise<string> {
  let account: ServiceAccount;
  try {
    account = JSON.parse(env.GOOGLE_OCR_KEY ?? "");
  } catch {
    throw new JobError("GOOGLE_OCR_KEY is not a service account's JSON key");
  }
  if (!account?.client_email || !account?.private_key) throw new JobError("GOOGLE_OCR_KEY is not a service account's JSON key");
  const audience = account.token_uri || "https://oauth2.googleapis.com/token";
  const at = Math.floor(Date.now() / 1000);
  const unsigned = `${base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }))}.${base64Url(JSON.stringify({ iss: account.client_email, scope: SCOPE, aud: audience, iat: at, exp: at + 3600 }))}`;
  const pem = account.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const key = await crypto.subtle.importKey("pkcs8", Buffer.from(pem, "base64"), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(unsigned));
  const response = await fetch(audience, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${base64Url(signature)}` }),
  });
  const answer = await response.json().catch(() => null) as { access_token?: string; error_description?: string } | null;
  if (!response.ok || !answer?.access_token) throw new JobError(`Google refused the service account (${response.status}${answer?.error_description ? `: ${answer.error_description}` : ""})`);
  return answer.access_token;
}

// The PDF in base64, as bytes: a string of it, and then a request's body
// built around the string, would be the paper in memory three times over.
function base64Bytes(pdf: ArrayBuffer): Uint8Array {
  const source = Buffer.from(pdf);
  const out = Buffer.allocUnsafe(Math.ceil(source.length / 3) * 4);
  const STEP = 3 * 256 * 1024;
  let at = 0;
  for (let from = 0; from < source.length; from += STEP) {
    at += out.write(source.subarray(from, from + STEP).toString("base64"), at, "latin1");
  }
  return out.subarray(0, at);
}

interface Vertex { x?: number; y?: number }
interface Layout { textAnchor?: { textSegments?: { startIndex?: string | number; endIndex?: string | number }[] }; orientation?: string; boundingPoly?: { normalizedVertices?: Vertex[] } }
interface GooglePage { pageNumber?: number; lines?: { layout?: Layout }[]; tokens?: { layout?: Layout }[] }
export interface GoogleDocument { text?: string; pages?: GooglePage[] }

// What is kept of a page: its lines, each the box Google drew round it and
// its words with where each begins and ends, all as fractions of the page.
// A word is a token of Google's: a mark of punctuation is one of its own.
// A word the next one follows with no space between them (a comma after
// its word, the "1" between a label's brackets) says so with a fourth
// entry, 1 (0 where a later entry needs the place kept). A formula is one
// word, its text the LaTeX Google read it as, and says where it reaches
// down the page with a fifth and sixth entry: a fraction stands taller
// than the line of names beside it.
export type Word = [text: string, x0: number, x1: number, glued?: 0 | 1, y0?: number, y1?: number];
// A formula as Google writes one: a command, a script in braces.
export const FORMULA = /\\[A-Za-z]{2,}|[_^]\{/;
export interface OcrLine { box: [x0: number, y0: number, x1: number, y1: number]; words: Word[] }
// A page printed sideways (a plate of figures set along the paper) Google
// reads turned upright, every box a fraction of the page so turned. Such
// a page says which edge of the paper its words' tops point to, so what
// is found on it can be put back where it is printed.
export type Turn = "left" | "right" | "down";
export interface OcrPage { number: number; lines: OcrLine[]; turned?: Turn }
const TURNS: Record<string, Turn> = { PAGE_LEFT: "left", PAGE_RIGHT: "right", PAGE_DOWN: "down" };
// Turned, when four lines in five say so.
function turnOf(page: GooglePage): Turn | undefined {
  const lines = page.lines ?? [];
  for (const [said, turn] of Object.entries(TURNS)) {
    if (lines.length && lines.filter((line) => line.layout?.orientation === said).length >= 0.8 * lines.length) return turn;
  }
  return undefined;
}
export interface Ocr { version: number; engine: string; pages: OcrPage[] }

const round = (n: number) => Math.round(n * 100000) / 100000;

function boxOf(layout: Layout | undefined): [number, number, number, number] | null {
  const vertices = layout?.boundingPoly?.normalizedVertices;
  if (!vertices?.length) return null;
  // A vertex at the page's edge is sent without its zero.
  const xs = vertices.map((v) => v.x ?? 0), ys = vertices.map((v) => v.y ?? 0);
  return [round(Math.min(...xs)), round(Math.min(...ys)), round(Math.max(...xs)), round(Math.max(...ys))];
}

function spanOf(layout: Layout | undefined): [number, number] | null {
  const segments = layout?.textAnchor?.textSegments;
  if (!segments?.length) return null;
  // An index of zero is left out, and the rest arrive as strings.
  return [Number(segments[0].startIndex ?? 0), Number(segments[segments.length - 1].endIndex ?? 0)];
}

// Google's document as Papol keeps it. A word belongs to the line its text
// begins in; one in no line is a line of its own.
export function pagesOf(document: GoogleDocument): OcrPage[] {
  // The indices count characters, not UTF-16 units: a letter from beyond
  // the basic plane (a script capital in mathematics) is one.
  const text = Array.from(document.text ?? "");
  return (document.pages ?? []).map((page, index) => {
    const lines = (page.lines ?? [])
      .map((line) => ({ span: spanOf(line.layout), box: boxOf(line.layout), words: [] as Word[] }))
      .filter((line): line is { span: [number, number]; box: [number, number, number, number]; words: Word[] } => Boolean(line.span && line.box))
      .sort((a, b) => a.span[0] - b.span[0]);
    const alone: OcrLine[] = [];
    let at = 0;
    const tokens = (page.tokens ?? [])
      .map((token) => ({ span: spanOf(token.layout), box: boxOf(token.layout) }))
      .filter((token): token is { span: [number, number]; box: [number, number, number, number] } => Boolean(token.span && token.box))
      .sort((a, b) => a.span[0] - b.span[0]);
    for (const token of tokens) {
      // A token's text runs on through the space after it, when there is one.
      const raw = text.slice(token.span[0], token.span[1]).join("");
      const word = raw.trim();
      if (!word) continue;
      while (at < lines.length - 1 && token.span[0] >= lines[at].span[1]) at += 1;
      const line = lines[at];
      const glued = !/\s$/.test(raw);
      const kept: Word = FORMULA.test(word) ? [word, token.box[0], token.box[2], glued ? 1 : 0, token.box[1], token.box[3]]
        : glued ? [word, token.box[0], token.box[2], 1] : [word, token.box[0], token.box[2]];
      if (line && token.span[0] >= line.span[0] && token.span[0] < line.span[1]) line.words.push(kept);
      else alone.push({ box: token.box, words: [[word, token.box[0], token.box[2]]] });
    }
    // Nothing follows a line's last word.
    for (const line of lines) {
      const last = line.words[line.words.length - 1];
      if (last && last.length > 4) last[3] = 0;
      else if (last) last.length = 3;
    }
    const turned = turnOf(page);
    return {
      number: page.pageNumber ?? index + 1,
      lines: [...lines.filter((line) => line.words.length).map(({ box, words }) => ({ box, words })), ...alone],
      ...(turned ? { turned } : {}),
    };
  });
}

// One request: these pages of the PDF, read.
async function readPages(env: Env, token: string, content: Uint8Array, pages: number[]): Promise<OcrPage[]> {
  const name = env.GOOGLE_OCR_PROCESSOR!;
  const location = PROCESSOR.exec(name)?.[1];
  if (!location) throw new JobError("GOOGLE_OCR_PROCESSOR is not a processor's name (projects/…/locations/…/processors/…)");
  const tail = `","mimeType":"application/pdf"},"fieldMask":${JSON.stringify(FIELDS)},"processOptions":${JSON.stringify({ individualPageSelector: { pages }, ...(MATH ? { ocrConfig: { premiumFeatures: { enableMathOcr: true } } } : {}) })}}`;
  const response = await fetch(`https://${location}-documentai.googleapis.com/v1/${name}:process`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json; charset=utf-8" },
    body: new Blob(['{"rawDocument":{"content":"', content, tail]),
  });
  // Google bills the pages it read; a request it refused read none.
  meter("google_ocr", "read_pages", response.ok ? { units: pages.length, cost_micros: ocrCost(pages.length, MATH) } : answered(response.status));
  if (!response.ok) {
    const said = await response.json().catch(() => null) as { error?: { message?: string } } | null;
    throw new JobError(`Google could not read pages ${pages[0]} to ${pages[pages.length - 1]} (${response.status}${said?.error?.message ? `: ${said.error.message}` : ""})`);
  }
  const answer = await response.json() as { document?: GoogleDocument };
  const read = pagesOf(answer.document ?? {});
  // A page's number is its place in the PDF; one that came back unnumbered
  // is taken in the order asked.
  return read.map((page, index) => (pages.includes(page.number) ? page : { ...page, number: pages[index] ?? page.number }));
}

// The job: every page asked for, read and kept. Kept already, it is done.
export async function ocrPaperJob(env: Env, payload: Row): Promise<{ pages: number }> {
  const sha256 = String(payload.sha256 ?? "");
  const pages = pagesAsked(payload.pages);
  if (!pages) throw new JobError("No pages were named");
  if (await env.FILES.head(ocrKey(sha256))) return { pages: 0 };
  if (!configured(env)) throw new JobError("Reading scanned papers is not set up");
  const object = await env.FILES.get(paperKey(sha256));
  if (!object) throw new JobError("PDF for this paper is missing");
  if (object.size > MAX_BYTES) throw new JobError(`A scanned PDF over ${limits.files.ocr_mb} MB is not read again`);
  const content = base64Bytes(await object.arrayBuffer());
  const token = await accessToken(env);
  const read: OcrPage[] = [];
  for (let from = 0; from < pages.length; from += PAGES_PER_REQUEST) {
    read.push(...(await readPages(env, token, content, pages.slice(from, from + PAGES_PER_REQUEST))));
  }
  const ocr: Ocr = { version: VERSION, engine: ENGINE, pages: read.sort((a, b) => a.number - b.number) };
  await env.FILES.put(ocrKey(sha256), JSON.stringify(ocr), { httpMetadata: { contentType: "application/json" } });
  return { pages: pages.length };
}
