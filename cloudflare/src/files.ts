// One file model: every file is named by its content, written to the
// bucket by the client that has the bytes, and read through the Worker,
// which is the only door the bucket has for reading.
//
// Two kinds, two keys. A paper's PDF is `uploads/<sha256>.pdf`; a board
// file — a picture or a document on a card, made in a browser or in the
// desktop app — is `board_uploads/blobs/<sha256>`. A row records the key
// within its area (`<sha256>.pdf` on the paper, `blobs/<sha256>` on the
// card), which is what every file_path in the database has always held.
//
// Writing: the client hashes, asks `POST /api/files/upload-address` for
// where the bytes go, PUTs them there with the headers the answer lists,
// and then tells the route that records the row. The address is a
// presigned S3 PUT to R2 (aws4fetch; an R2 API token in the secrets),
// valid fifteen minutes, whose signature covers `x-amz-checksum-sha256`
// (so the bucket refuses bytes that do not hash to their name),
// `content-type` and `content-length`. Without the token — a local
// `wrangler dev`, whose R2 is a simulation — the address is the Worker's
// own door, `PUT /api/files/:kind/:sha256`, which holds the bytes to the
// same contract; the client cannot tell the two apart.
//
// Reading: the bucket has no address of its own. The Worker serves every
// object itself, so each route decides who is handed what. A paper's
// PDF, and the words and aids kept beside it, are handed over only at an
// address the Worker signed for a reader it had already let open the
// paper (`signedUrl`): the address names the key and an hour it stops
// working, so knowing a paper's digest is not holding its file, and an
// address passed on goes stale. A picture (an avatar, a card's file, a
// thread's) is served by the route for the thing it belongs to.

import { AwsClient } from "aws4fetch";

import limits from "../../config/app_limits.json";

export const UPLOADS = "uploads/";
export const BOARD_FILES = "board_uploads/";
export const DIGEST = /^[0-9a-f]{64}$/;

// The account the bucket lives in: part of R2's S3 hostname.
const ACCOUNT_ID = "9315a859bb8887b2a0ca2cc576f57ae2";

export const ADDRESS_LIFETIME_S = 15 * 60;

export type Kind = "paper" | "board_file";
export const KINDS: readonly Kind[] = ["paper", "board_file"];

// A paper's PDF, by its key in the bucket.
export function paperKey(sha256: string): string {
  return `${UPLOADS}${sha256}.pdf`;
}

// A board file, as its card's file_path names it.
export function blobKey(sha256: string): string {
  return `blobs/${sha256}`;
}

// A board file, by its key in the bucket, from what its card records.
export function boardFileKey(filePath: string): string {
  return `${BOARD_FILES}${filePath}`;
}

// Where a file of a kind goes, and what its row records.
export function placed(kind: Kind, sha256: string): { key: string; file_path: string } {
  return kind === "paper"
    ? { key: paperKey(sha256), file_path: `${sha256}.pdf` }
    : { key: boardFileKey(blobKey(sha256)), file_path: blobKey(sha256) };
}

export function limitMb(kind: Kind): number {
  return kind === "paper" ? limits.files.paper_mb : limits.files.board_file_mb;
}

export async function stored(env: Env, key: string): Promise<boolean> {
  return (await env.FILES.head(key)) !== null;
}

// Where a card's file is fetched from: the Worker's route for that card.
export function boardFileUrl(item: { uuid: string; file_path: string | null }): string | null {
  return item.file_path ? `/api/board-items/${item.uuid}/file` : null;
}

// --------------------------------------------------------------- reading

// How long a signed address is good for. An address is cut to the end of
// the window after this one, so it works for between one window and two,
// and is the same address for a whole window: a page asked again inside
// it names the file as it did before, and the browser's cache answers.
export const SIGNED_WINDOW_S = 12 * 60 * 60;

// What signs: the bucket's own secret where there is one, so nothing new
// is kept. A local `wrangler dev` and the suite have none, and sign with
// a fixed word, which guards nothing and has nothing to guard.
const signers = new Map<string, Promise<CryptoKey>>();
function signer(env: Env): Promise<CryptoKey> {
  const secret = env.R2_SECRET_ACCESS_KEY || "papol-local-files";
  let key = signers.get(secret);
  if (!key) {
    key = crypto.subtle.importKey("raw", new TextEncoder().encode(`papol-files:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    signers.set(secret, key);
  }
  return key;
}

async function signature(env: Env, key: string, until: number): Promise<string> {
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", await signer(env), new TextEncoder().encode(`${key}\n${until}`)));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// The address a reader the Worker has let open a paper fetches one of
// its files from: the Worker's own route to the key, with when it stops
// working and the signature that says the Worker wrote it.
export async function signedUrl(env: Env, key: string, now = Date.now()): Promise<string> {
  const until = (Math.floor(now / 1000 / SIGNED_WINDOW_S) + 2) * SIGNED_WINDOW_S;
  return `/${key}?until=${until}&sig=${await signature(env, key, until)}`;
}

// Where a paper's PDF is fetched from, from what its row records.
export function paperFileUrl(env: Env, filePath: string): Promise<string> {
  return signedUrl(env, `${UPLOADS}${filePath}`);
}

// Whether an address asked for was signed here for this key and still
// stands: the second it stops working, or null.
export async function signedUntil(env: Env, key: string, asked: URL, now = Date.now()): Promise<number | null> {
  const until = Number(asked.searchParams.get("until"));
  const given = asked.searchParams.get("sig") ?? "";
  if (!Number.isSafeInteger(until) || until * 1000 <= now) return null;
  const wanted = await signature(env, key, until);
  if (given.length !== wanted.length) return null;
  let differs = 0;
  for (let i = 0; i < wanted.length; i++) differs |= given.charCodeAt(i) ^ wanted.charCodeAt(i);
  return differs === 0 ? until : null;
}

// An object handed over as it is asked for: whole, or the bytes a Range
// names (a PDF is read a piece at a time), or a 304 to a reader who has
// it. Null when the bucket has no such object.
export async function served(env: Env, request: Request, key: string, headers: Record<string, string>): Promise<Response | null> {
  const object = await env.FILES.get(key, { range: request.headers, onlyIf: request.headers });
  if (!object) return null;
  const out = new Headers({ "accept-ranges": "bytes", etag: object.httpEtag, ...headers });
  if (!out.has("content-type")) out.set("content-type", object.httpMetadata?.contentType ?? "application/octet-stream");
  if (!("body" in object)) return new Response(null, { status: 304, headers: out });
  const range = object.range as { offset?: number; length?: number; suffix?: number } | undefined;
  const partial = Boolean(request.headers.get("range")) && range !== undefined;
  const offset = partial ? (range.suffix !== undefined ? object.size - Math.min(range.suffix, object.size) : range.offset ?? 0) : 0;
  const length = partial ? (range.suffix !== undefined ? Math.min(range.suffix, object.size) : range.length ?? object.size - offset) : object.size;
  out.set("content-length", String(length));
  if (partial) out.set("content-range", `bytes ${offset}-${offset + length - 1}/${object.size}`);
  return new Response(request.method === "HEAD" ? null : object.body, { status: partial ? 206 : 200, headers: out });
}

// ------------------------------------------------------------- addresses

export interface UploadAddress {
  url: string;
  headers: Record<string, string>;
}

export function configured(env: Env): boolean {
  return Boolean(env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY && env.FILES_BUCKET);
}

export function checksumHeader(sha256: string): string {
  return btoa(String.fromCharCode(...sha256.match(/../g)!.map((pair) => parseInt(pair, 16))));
}

// A PUT for the bytes whose SHA-256 is `sha256` (hex) and whose length is
// `size`, to the key of their kind. The bucket's door when the Worker
// holds the token to sign for it; the Worker's own otherwise, which the
// caller's credential opens — it travels in the headers, as the
// checksum does, so the client sends one set of headers either way.
export async function uploadAddress(env: Env, request: Request, kind: Kind, sha256: string, size: number, mime: string): Promise<UploadAddress> {
  const headers: Record<string, string> = { "content-type": mime, "x-amz-checksum-sha256": checksumHeader(sha256) };
  if (!configured(env)) {
    return { url: `/api/files/${kind}/${sha256}`, headers: { ...headers, authorization: request.headers.get("authorization") ?? "" } };
  }
  const client = new AwsClient({ accessKeyId: env.R2_ACCESS_KEY_ID!, secretAccessKey: env.R2_SECRET_ACCESS_KEY!, service: "s3", region: "auto" });
  const url = new URL(`https://${ACCOUNT_ID}.r2.cloudflarestorage.com/${env.FILES_BUCKET}/${placed(kind, sha256).key}`);
  url.searchParams.set("X-Amz-Expires", String(ADDRESS_LIFETIME_S));
  // `allHeaders`: content-type and content-length are not signed by
  // default, and here they are the point. The client sets content-length
  // itself, from the body; it is among the signed headers and must match,
  // but is not for the page to set, so it is not listed.
  const signed = await client.sign(new Request(url, { method: "PUT", headers: { ...headers, "content-length": String(size) } }), { aws: { signQuery: true, allHeaders: true } });
  return { url: signed.url, headers };
}

export async function sha256Hex(bytes: ArrayBuffer | Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
