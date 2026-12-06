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
import { all, now, one, statement, type Row } from "./db";
import { refuse } from "./http";
import { blobKey, boardFileKey, fileUrl, sha256Hex, stored } from "./files";
import { paperByName } from "./papers/detail";
import { answered as outcome, meter } from "./usage";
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
    meter("link_preview", "YouTube", outcome(page.statusCode));
  } catch (error) {
    meter("link_preview", "YouTube", { ok: false });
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
// itself in its head as link unfurlers read it (linkpeek, as above). A
// platform with an embedding service of its own (X, Bluesky, YouTube,
// Vimeo, TikTok, Reddit) is asked there instead: see PLATFORMS.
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
  // A link to Papol itself says what it leads to here.
  kind?: "invitation" | "paper";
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

// A line of words with each address in it written short: its site, and
// "/…" where the address goes on past it, as the app writes an address in
// a thread's one-line title (shared/markdownFormat.js: shortLink,
// plainWords). The whole address is in the thread the title opens.
export function shortLinks(words: string): string {
  return words.replace(WRITTEN, (link) => {
    let at: URL;
    try { at = new URL(link); } catch { return link; }
    const more = at.pathname.replace(/\/+$/, "") || at.search || at.hash;
    return `${at.host.replace(/^www\./, "")}${more ? "/…" : ""}`;
  });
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
  // A platform with an embedding service of its own is asked there first.
  const platform = PLATFORMS.find((each) => each.link.test(url));
  if (platform) {
    const read = await readEmbed(env, platform, url).catch(() => null);
    if (read || platform.only) return read;
  }
  // linkpeek stops reading at the end of the page's head, or at 30 KB if
  // that comes first. Bluesky names a post at 27 to 29 KB of its page
  // (measured 2026-12-02), a hair inside that, and other sites write
  // longer heads still, so the head is read as far as a megabyte.
  const page = await preview(url, { fetch: outbound.fetch, timeout: limits.timeouts_ms.link_preview, maxBytes: LINK_PAGE_LIMIT })
    .catch((error) => { meter("link_preview", "Other pages", { ok: false }); throw error; });
  meter("link_preview", "Other pages", outcome(page.statusCode));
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

// The platforms asked through their own embedding service (oEmbed): the
// service is made to be asked by other sites, so it answers where the
// platform's page turns an unfurler away or buries what it says of itself
// under a megabyte of script. Each answers with JSON: who wrote the thing,
// its title and picture if it is a video, and for a post a blockquote made
// for embedding, whose first paragraph is the post's words. Answers as
// read on 2026-12-02: YouTube, Vimeo, Bluesky and TikTok (which gave no
// title for the video asked about; the page is then read as any other).
// X's and Reddit's are as their documentation gives them.
interface Platform {
  site: string;
  // The links it answers for, and where each is asked about.
  link: RegExp;
  ask: (url: string, found: RegExpMatchArray) => string;
  // Its pages say nothing to an unfurler, so nothing else is tried.
  only?: boolean;
}
const asking = (service: string, extra = "") => (url: string) => `${service}?url=${encodeURIComponent(url)}${extra}`;
const PLATFORMS: Platform[] = [
  { site: "X", only: true, link: /^https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})\/status(?:es)?\/(\d{1,25})(?:[/?#]|$)/i,
    ask: (_url, found) => asking("https://publish.twitter.com/oembed", "&omit_script=1&dnt=1")(`https://twitter.com/${found[1]}/status/${found[2]}`) },
  { site: "Bluesky", link: /^https?:\/\/bsky\.app\/profile\/[^/?#]+\/post\/[A-Za-z0-9]+(?:[/?#]|$)/i, ask: asking("https://embed.bsky.app/oembed", "&format=json") },
  { site: "YouTube", link: /^https?:\/\/(?:(?:www\.|m\.|music\.)?youtube\.com\/(?:watch\?|shorts\/|live\/|playlist\?)|youtu\.be\/[\w-]+)/i, ask: asking("https://www.youtube.com/oembed", "&format=json") },
  { site: "Vimeo", link: /^https?:\/\/(?:www\.)?vimeo\.com\/(?:[\w-]+\/)*\d+(?:[/?#]|$)/i, ask: asking("https://vimeo.com/api/oembed.json") },
  { site: "TikTok", link: /^https?:\/\/(?:www\.|m\.)?tiktok\.com\/@[^/?#]+\/video\/\d+(?:[/?#]|$)/i, ask: asking("https://www.tiktok.com/oembed") },
  { site: "Reddit", link: /^https?:\/\/(?:www\.|old\.|new\.)?reddit\.com\/r\/[^/?#]+\/comments\/[a-z0-9]+(?:[/?#]|$)/i, ask: asking("https://www.reddit.com/oembed") },
];

// A link as its platform's embedding service gives it, or null when the
// service gives nothing a reader would be shown. A post is headed by who
// wrote it, with its words under; a video by its title, with whose it is.
async function readEmbed(env: Env, platform: Platform, url: string): Promise<Read | null> {
  const answered = await outbound.fetch(platform.ask(url, url.match(platform.link)!),
    { headers: { accept: "application/json" }, signal: AbortSignal.timeout(limits.timeouts_ms.link_preview) })
    .catch((error) => { meter("link_preview", platform.site, { ok: false }); throw error; });
  meter("link_preview", platform.site, outcome(answered.status));
  if (!answered.ok) return null;
  const given = await answered.json<Record<string, unknown>>();
  const quoted = String(given.html ?? "").match(/<blockquote[^>]*>[\s\S]*?<p[^>]*>([\s\S]*?)<\/p>/i)?.[1];
  const words = clean(quoted == null ? given.description : plain(quoted), DESCRIPTION_MAX);
  const named = clean(given.title, TITLE_MAX);
  let writer = clean(given.author_name, NAME_MAX);
  // X names the writer and gives their handle apart, in their address.
  const handle = platform.site === "X" ? String(given.author_url ?? "").match(/\/([A-Za-z0-9_]{1,15})\/?$/)?.[1] : null;
  if (handle) writer = writer ? `${writer} (@${handle})` : `@${handle}`;
  // A post has no title of its own: its writer heads it.
  const title = named ?? writer;
  if (!title) return null;
  const picture = typeof given.thumbnail_url === "string" ? given.thumbnail_url : null;
  return {
    site: platform.site, title, description: words, author: named ? writer : null,
    picture_sha256: picture ? await keepPicture(env, picture).catch(() => null) : null,
  };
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

// -------------------------------------------------------- Papol's own links
//
// A link to Papol itself is not fetched: what it leads to is here, and is
// said from the database as the page it opens would say it. Two kinds are
// said, each open to anyone who is signed in and holds the link, as
// whoever reads the thread is and does: an invitation to a project (its
// name, who keeps it and how many are in it: what anyone signed in sees
// of a project, and not what it is about, which is its members' alone) and a paper (its title,
// authors, year and journal). Anything else of Papol's is seen by some and
// not by others, and stays the link alone. Nothing is kept: a project
// renamed is renamed on its card, and an invitation closed has none.
const INVITATION = /^\/projects\/join\/([0-9A-Za-z]{10})\/?$/;
const PAPER_PAGE = /^\/(?:(?:shelf|board)\/[0-9a-f-]{36}\/|passing\/)?paper\/([0-9a-f]{32})\/?$/i;

// Whether a link leads to Papol: to one of `origins`, its own addresses.
export function ownLink(url: string, origins: Set<string>): boolean {
  try { return origins.has(new URL(url).origin); } catch { return false; }
}

const names = (all: string[]) => (all.length < 2 ? all[0] ?? "" : `${all.slice(0, -1).join(", ")} and ${all[all.length - 1]}`);

// What a link to Papol leads to, or null where it has no card.
export async function ownLinkPreview(env: Env, url: string): Promise<LinkPreview | null> {
  const path = new URL(url).pathname;
  const invitation = path.match(INVITATION)?.[1];
  if (invitation) {
    const project = await one<Row>(env.DB, "SELECT uuid, name FROM projects WHERE invite_code = ? AND deleted_at IS NULL", invitation);
    if (!project) return null;
    const members = await all<Row>(env.DB,
      "SELECT u.display_name, m.is_keeper FROM project_members m JOIN users u ON u.uuid = m.user_uuid WHERE m.project_uuid = ? ORDER BY m.joined_at, m.uuid", project.uuid);
    const keepers = members.filter((m) => m.is_keeper).map((m) => String(m.display_name));
    const facts = [keepers.length ? `Kept by ${names(keepers)}` : null, `${members.length} ${members.length === 1 ? "member" : "members"}`].filter(Boolean).join(" · ");
    return { url, kind: "invitation", site: "Papol", title: String(project.name), description: facts, author: null, picture_url: null };
  }
  const paper = path.match(PAPER_PAGE)?.[1];
  if (paper) {
    // A paper goes by the first half of its PDF's digest.
    const found = await paperByName(env.DB, paper).catch(() => null);
    if (!found?.title || found.deleted_at) return null;
    let authors: string[] = [];
    try { authors = (JSON.parse(String(found.authors || "[]")) as unknown[]).map(String); } catch { /* authors nobody can read are no authors */ }
    const by = authors.length <= 2 ? authors.join(", ") : `${authors[0]} et al.`;
    return { url, kind: "paper", site: "Papol", title: String(found.title), description: [by, found.year, found.journal].filter(Boolean).join(" · ") || null, author: null, picture_url: null };
  }
  return null;
}
