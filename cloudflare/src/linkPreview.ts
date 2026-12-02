// A YouTube video's title and picture, read from the video's page; and
// what any page a link in a thread leads to says of itself (below).
//
// linkpeek reads the page the way a link unfurler does: the head's Open
// Graph, Twitter card and JSON-LD tags, a few kilobytes of it, with
// private and credentialed targets refused and every redirect checked
// before it is followed. YouTube names the video there (og:title,
// og:image), and a youtu.be link lands on the video it names.
//
// The picture the page names is fetched here and put in the bucket under
// its digest, as every board file is; the answer is the digest, which the
// client names on the card: in the card's route on the web, in the nook on
// the Mac, which takes the bytes from the bucket's own address. No bytes
// pass through the Worker to a client (files.ts).
//
// Bilibili is not read here: it answers Cloudflare's network 412 whatever
// the User-Agent (checked 2026-09-24 from a Cloudflare Worker, as an unfurler, a
// phone and a desktop browser), so the Mac reads its page and linkpeek
// parses it there (shared/videos.js). A page card's picture is the page
// itself, rendered (jobs/capture.ts).

import { LinkpeekError, preview, validateUrl } from "linkpeek";

import limits from "../../config/app_limits.json";
import { all, now, statement, type Row } from "./db";
import { refuse } from "./http";
import { blobKey, boardFileKey, fileUrl, sha256Hex, stored } from "./files";
import { videoLink } from "./videos";

const PICTURE_LIMIT = limits.files.board_file_mb * 1024 * 1024;

// What reaches YouTube. Tests answer in its place.
export const outbound = { fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, init) };

export interface VideoPreview {
  id: string;
  title: string | null;
  // The picture, in the bucket as a board file.
  sha256: string;
}

// The preview of a YouTube link, or a refusal saying why there is none.
export async function videoPreview(env: Env, url: string): Promise<VideoPreview> {
  const link = videoLink(url) ?? refuse(422, "Paste a YouTube or Bilibili video link");
  if (link.kind !== "youtube" || !link.id) refuse(422, "Only the Papol Mac app can fetch a Bilibili video's details");
  let page: Awaited<ReturnType<typeof preview>>;
  try {
    page = await preview(url.trim(), { fetch: outbound.fetch, timeout: limits.timeouts_ms.link_preview });
  } catch (error) {
    if (error instanceof LinkpeekError && error.code === "TIMEOUT") refuse(502, "YouTube did not answer in time");
    refuse(502, `YouTube could not be reached: ${(error as Error).message}`);
  }
  if (page.statusCode >= 400) refuse(502, `YouTube answered ${page.statusCode} for this video`);
  if (!page.image) refuse(502, "YouTube gave no picture for this video");
  const picture = await fetchPicture(page.image);
  const sha256 = await sha256Hex(picture);
  const key = boardFileKey(blobKey(sha256));
  if (!(await stored(env, key))) await env.FILES.put(key, picture, { httpMetadata: { contentType: "image/jpeg" } });
  const title = String(page.title ?? "").trim().slice(0, limits.text.board_content) || null;
  return { id: link.id, title, sha256 };
}

// The picture the page names, as the card will keep it: a JPEG, as
// YouTube gives, and no larger than any board file.
async function fetchPicture(location: string): Promise<Uint8Array> {
  try { validateUrl(location); } catch { refuse(502, "YouTube named a picture Papol cannot fetch"); }
  let answered: Response;
  try {
    answered = await outbound.fetch(location, { signal: AbortSignal.timeout(limits.timeouts_ms.link_preview_image) });
  } catch (error) {
    refuse(502, `The video's picture could not be fetched: ${(error as Error).message}`);
  }
  if (!answered.ok) refuse(502, `The video's picture answered ${answered.status}`);
  const type = (answered.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (type !== "image/jpeg") refuse(502, "The video's picture is not a JPEG");
  const bytes = new Uint8Array(await answered.arrayBuffer());
  if (!bytes.length) refuse(502, "The video's picture was empty");
  if (bytes.length > PICTURE_LIMIT) refuse(502, "The video's picture is larger than a board file may be");
  return bytes;
}

// ------------------------------------------------------- a link's preview
//
// A link in what was said in a thread, shown as the page it leads to
// describes itself: the site, a title, a line or two, a picture. A post on
// X, Bluesky, Mastodon or LinkedIn, a video, an article: whatever names
// itself in its head as link unfurlers read it (linkpeek, as above). X
// answers an unfurler with nothing, so a post there is asked of X's own
// oEmbed service, which gives its words and who wrote them.
//
// A link is read once and kept by its address (link_previews), found
// wanting included, so a thread read again asks nobody. Its picture is
// fetched here and kept in the bucket as a board file is: no reader's
// browser is sent to another site by opening a thread, and the Mac, which
// loads pictures from Papol alone, shows it too.

// Links previewed under one thing said, and links newly read in one
// request (the rest are read at the thread's next reading).
export const LINKS_PER_SAID = 3;
const FRESH_PER_REQUEST = 6;
const DAY_MS = 24 * 60 * 60 * 1000;
// A link that said nothing is asked again after a day; one that did, after a month.
const RETRY_MS = DAY_MS;
const REFRESH_MS = 30 * DAY_MS;
const LINK_PICTURE_LIMIT = 5 * 1024 * 1024;
const LINK_PAGE_LIMIT = 1_000_000;
const LINK_PICTURE = /^image\/(png|jpeg|gif|webp)$/;
const TITLE_MAX = 300, DESCRIPTION_MAX = 600, NAME_MAX = 120;

export interface LinkPreview {
  url: string;
  site: string;
  title: string;
  description: string | null;
  author: string | null;
  picture_url: string | null;
}

// The links in words, in the order written, each once: what the words'
// reader is shown as a link (shared/ui/Markdown.jsx), a bare address or a
// named one. An address written as code is not a link.
const WRITTEN = /https?:\/\/[^\s<]*[^\s<.,:;"')\]]/g;
export function linksIn(words: string | null | undefined, most = LINKS_PER_SAID): string[] {
  const prose = String(words ?? "").replace(/```[\s\S]*?(?:```|$)/g, " ").replace(/`[^`\n]+`/g, " ");
  const found: string[] = [];
  for (const [link] of prose.matchAll(WRITTEN)) {
    if (found.length >= most) break;
    if (link.length > limits.text.external_url || found.includes(link)) continue;
    try { validateUrl(link); } catch { continue; }
    found.push(link);
  }
  return found;
}

// Where a link's picture is fetched from: the bucket, or the Worker's route.
const linkPictureUrl = (env: Env, sha256: string) => fileUrl(env, boardFileKey(blobKey(sha256))) ?? `/api/link-pictures/${sha256}`;

const shown = (env: Env, row: Row): LinkPreview | null => (row.title ? {
  url: String(row.url), site: String(row.site ?? ""), title: String(row.title), description: row.description ? String(row.description) : null,
  author: row.author ? String(row.author) : null, picture_url: row.picture_sha256 ? linkPictureUrl(env, String(row.picture_sha256)) : null,
} : null);

// The previews of these links, by link: those kept, and up to a few read
// now. A link with nothing to show has no entry.
export async function linkPreviews(env: Env, urls: string[]): Promise<Map<string, LinkPreview>> {
  const wanted = [...new Set(urls)];
  const found = new Map<string, LinkPreview>();
  if (!wanted.length) return found;
  const kept = new Map<string, Row>();
  // D1 binds at most a hundred values in one statement.
  for (let at = 0; at < wanted.length; at += 80) {
    const some = wanted.slice(at, at + 80);
    for (const row of await all<Row>(env.DB, `SELECT * FROM link_previews WHERE url IN (${some.map(() => "?").join(",")})`, ...some)) kept.set(String(row.url), row);
  }
  const at = Date.now();
  const due = wanted.filter((url) => {
    const row = kept.get(url);
    return !row || at - Date.parse(String(row.fetched_at)) > (row.title ? REFRESH_MS : RETRY_MS);
  }).slice(0, FRESH_PER_REQUEST);
  await Promise.all(due.map(async (url) => {
    const before = kept.get(url);
    const read = await readLink(env, url).catch(() => null);
    // A page that said something once and cannot be reached now keeps what it said.
    if (!read && before?.title) return;
    const row: Row = { url, site: read?.site ?? null, title: read?.title ?? null, description: read?.description ?? null, author: read?.author ?? null, picture_sha256: read?.picture_sha256 ?? null, fetched_at: now() };
    await statement(env.DB,
      `INSERT INTO link_previews (url, site, title, description, author, picture_sha256, fetched_at) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (url) DO UPDATE SET site = excluded.site, title = excluded.title, description = excluded.description, author = excluded.author, picture_sha256 = excluded.picture_sha256, fetched_at = excluded.fetched_at`,
      row.url, row.site, row.title, row.description, row.author, row.picture_sha256, row.fetched_at).run();
    kept.set(url, row);
  }));
  for (const url of wanted) {
    const preview = kept.has(url) ? shown(env, kept.get(url)!) : null;
    if (preview) found.set(url, preview);
  }
  return found;
}

// A link's picture, where the bucket has no address of its own.
export async function linkPicture(env: Env, sha256: string): Promise<Response> {
  const named = DIGEST_OF_PICTURE.test(sha256) ? await env.DB.prepare("SELECT 1 FROM link_previews WHERE picture_sha256 = ? LIMIT 1").bind(sha256).first() : null;
  const object = named ? await env.FILES.get(boardFileKey(blobKey(sha256))) : null;
  if (!object) refuse(404, "Picture not found");
  const type = object.httpMetadata?.contentType ?? "";
  return new Response(object.body, { headers: {
    "content-type": LINK_PICTURE.test(type) ? type : "application/octet-stream", "content-length": String(object.size),
    "x-content-type-options": "nosniff", "cache-control": "public, max-age=31536000, immutable",
  } });
}
const DIGEST_OF_PICTURE = /^[0-9a-f]{64}$/;

type Read = { site: string; title: string; description: string | null; author: string | null; picture_sha256: string | null };

const clean = (text: unknown, most: number): string | null => {
  const said = String(text ?? "").replace(/[ \t\r\f\v]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!said) return null;
  return said.length > most ? `${said.slice(0, most - 1).trimEnd()}…` : said;
};

// What the page a link leads to says of itself, or null when it says
// nothing a reader would be shown.
async function readLink(env: Env, url: string): Promise<Read | null> {
  const post = url.match(X_POST);
  if (post) return readXPost(post[1], post[2]);
  // linkpeek stops reading at the end of the page's head, or at 30 KB if
  // that comes first. Bluesky names a post at 27 to 29 KB of its page
  // (measured 2026-12-02), a hair inside that, and other sites write
  // longer heads still, so the head is read as far as a megabyte.
  const page = await preview(url, { fetch: outbound.fetch, timeout: limits.timeouts_ms.link_preview, maxBytes: LINK_PAGE_LIMIT });
  if (page.statusCode >= 400) return null;
  const title = clean(page.title, TITLE_MAX);
  if (!title) return null;
  let site = clean(page.siteName, NAME_MAX);
  try { site ??= new URL(page.url || url).hostname.replace(/^www\./, ""); } catch { site ??= ""; }
  return {
    site: site ?? "", title, description: clean(page.description, DESCRIPTION_MAX), author: clean(page.author, NAME_MAX),
    picture_sha256: page.image ? await keepPicture(env, page.image).catch(() => null) : null,
  };
}

// A post on X, by its address: whose it is, and its number.
const X_POST = /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/status(?:es)?\/(\d{1,25})(?:[/?#]|$)/i;

// A post on X as X's oEmbed service gives it: the words, in a blockquote
// made for embedding, and who wrote them. It gives no picture.
async function readXPost(user: string, id: string): Promise<Read | null> {
  const post = `https://twitter.com/${user}/status/${id}`;
  const answered = await outbound.fetch(`https://publish.twitter.com/oembed?url=${encodeURIComponent(post)}&omit_script=1&dnt=1`,
    { headers: { accept: "application/json" }, signal: AbortSignal.timeout(limits.timeouts_ms.link_preview) });
  if (!answered.ok) return null;
  const given = await answered.json<{ author_name?: unknown; author_url?: unknown; html?: unknown }>();
  const words = clean(plain(String(given.html ?? "").match(/<p[^>]*>([\s\S]*?)<\/p>/i)?.[1] ?? ""), DESCRIPTION_MAX);
  const handle = String(given.author_url ?? "").match(/\/([A-Za-z0-9_]{1,15})\/?$/)?.[1] ?? user;
  const name = clean(given.author_name, NAME_MAX);
  if (!words && !name) return null;
  return { site: "X", title: name ? `${name} (@${handle})` : `@${handle}`, description: words, author: null, picture_sha256: null };
}

// Markup as the words it shows: a break is a new line, a tag is nothing,
// and a character written by name or number is the character.
const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", mdash: "—", ndash: "–", hellip: "…" };
function plain(markup: string): string {
  return markup.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, "")
    .replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]+);/gi, (whole, name: string) => {
      if (name[0] !== "#") return NAMED[name.toLowerCase()] ?? whole;
      const point = name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
      return point > 0 && point <= 0x10ffff && !(point >= 0xd800 && point <= 0xdfff) ? String.fromCodePoint(point) : "";
    });
}

// The picture a page names, kept in the bucket: its digest. A picture a
// browser draws, and no larger than a preview needs.
async function keepPicture(env: Env, location: string): Promise<string | null> {
  validateUrl(location);
  // Followed a step at a time, so a picture that leads elsewhere is checked where it leads.
  let answered: Response | null = null;
  for (let hop = 0, next = location; hop < 4; hop++) {
    answered = await outbound.fetch(next, { redirect: "manual", signal: AbortSignal.timeout(limits.timeouts_ms.link_preview_image) });
    const onward = answered.status >= 300 && answered.status < 400 ? answered.headers.get("location") : null;
    if (!onward) break;
    next = new URL(onward, next).toString();
    validateUrl(next);
    answered = null;
  }
  if (!answered?.ok) return null;
  const type = (answered.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  if (!LINK_PICTURE.test(type) || Number(answered.headers.get("content-length") ?? 0) > LINK_PICTURE_LIMIT) return null;
  const bytes = new Uint8Array(await answered.arrayBuffer());
  if (!bytes.length || bytes.length > LINK_PICTURE_LIMIT) return null;
  const sha256 = await sha256Hex(bytes);
  const key = boardFileKey(blobKey(sha256));
  if (!(await stored(env, key))) await env.FILES.put(key, bytes, { httpMetadata: { contentType: type } });
  return sha256;
}
