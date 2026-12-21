// Papers: uploading one, saving it with reviewed metadata, opening it,
// editing it, taking a copy and letting one go, and the PDF itself.

import limits from "../../../config/app_limits.json";
import { currentUser, optionalUser, type User } from "../auth";
import { all, batch, insert, newUuid, now, one, type Row } from "../db";
import { json, readJson, refuse, type Router } from "../http";
import { enqueue, wake } from "../jobs/queue";
import { copyOf, defaultShelf, downloadSay, keepPaper, mayDownload, paperDetail, paperOr404, requireCopy, uploadedBy, type Copy, type Paper, joinsNook } from "../papers/detail";
import { KIND as EXTRACT, indexedMetadata, knownVersion, reextractedMetadata, type Identifier } from "../papers/extract";
import * as ocr from "../papers/ocr";
import * as aids from "../papers/aids";
import type { HeaderMetadata } from "../papers/reading";
import { Unavailable } from "../papers/bibliography";
import { ARXIV_ID_FORM, DOI_FORM } from "../papers/identifiers";
import { keptPaper, openSharable, paperReading, viewerPaper } from "../papers/sharables";
import { FIELD_VISIBILITY, NEW_COPY_VISIBILITY } from "../papers/visibility";
import { paperKey, served, UPLOADS } from "../files";
import { writeDig, writePaper, writeSynced } from "../sync/write";
import * as validate from "../validate";

const DIGEST = /^[0-9a-f]{64}$/;
const PDF_FILE = /^[0-9a-f]{64}\.pdf$/;

// An upload the form chose the known version over: let its object go,
// when nothing names it — no paper's row, no job still to read it. Only
// ever this object, at this moment; a paper nobody holds is not touched
// (cloudflare/scripts/gc-papers.py is the hand that does that).
async function dropUnreferenced(env: Env, filePath: string): Promise<boolean> {
  if (await one(env.DB, "SELECT 1 FROM papers WHERE file_path = ?", filePath)) return false;
  if (await one(env.DB, "SELECT 1 FROM jobs WHERE status IN ('queued', 'running') AND json_extract(payload, '$.file_path') = ?", filePath)) return false;
  await env.FILES.delete(`${UPLOADS}${filePath}`);
  // And a scan's better words with it, where they were fetched.
  await env.FILES.delete(ocr.ocrKeys(filePath.slice(0, 64)));
  // And its reading aids, where they were written.
  await aids.dropAids(env, filePath.slice(0, 64));
  return true;
}

// The identifier the browser read off the PDF's first pages, `{ doi }` or
// `{ arxiv_id }`, held to the forms the Worker's own reading produces. It
// is a hint, not part of the upload: one that is malformed or too long is
// dropped, and the reading starts without it, rather than the PDF being
// refused for it.
function givenIdentifier(given: unknown): Identifier | null {
  if (!given || typeof given !== "object") return null;
  const { doi, arxiv_id: arxivId } = given as Record<string, unknown>;
  const valid = (field: string, value: unknown, max: number, pattern: RegExp): string | null => {
    if (value === null || value === undefined) return null;
    try {
      const check = validate.checking();
      const found = check.string(field, value, { max, pattern, optional: true });
      check.done();
      return found ?? null;
    } catch {
      return null;
    }
  };
  const identifier: Identifier = {};
  const foundDoi = valid("identifier.doi", doi, limits.text.paper_doi, DOI_FORM);
  const foundArxiv = valid("identifier.arxiv_id", arxivId, 40, ARXIV_ID_FORM);
  if (foundDoi) identifier.doi = foundDoi;
  if (foundArxiv) identifier.arxiv_id = foundArxiv;
  return foundDoi || foundArxiv ? identifier : null;
}

// The title block the browser read off the PDF's first pages
// (analyzer/src/rules/header.ts), held to the paper's own limits. A
// hint too: a field out of bounds is dropped, and a block with nothing in
// it is none.
function givenTitleBlock(given: unknown): HeaderMetadata | null {
  if (!given || typeof given !== "object") return null;
  const block = given as Record<string, unknown>;
  const text = (value: unknown, max: number): string | null =>
    typeof value === "string" && value.trim() && value.length <= max ? value.trim() : null;
  const authors = Array.isArray(block.authors)
    ? block.authors.filter((a): a is string => typeof a === "string" && a.trim().length > 0 && a.length <= 200).map((a) => a.trim()).slice(0, 100)
    : [];
  const year = typeof block.year === "number" && Number.isInteger(block.year) && block.year >= 1000 && block.year <= 3000 ? block.year : null;
  const identifier = givenIdentifier({ doi: block.doi, arxiv_id: block.arxiv_id });
  const found: HeaderMetadata = {
    title: text(block.title, limits.text.paper_title),
    authors: JSON.stringify(authors).length <= limits.text.paper_authors ? authors : [],
    journal: text(block.journal, limits.text.paper_journal),
    year,
    doi: identifier?.doi ?? null,
    arxiv_id: identifier?.arxiv_id ?? null,
  };
  return found.title || found.authors.length || found.journal || found.year || found.doi || found.arxiv_id ? found : null;
}

async function ownTags(env: Env, user: User, tagUuids: unknown): Promise<string[]> {
  const wanted = [...new Set(Array.isArray(tagUuids) ? tagUuids.map(String) : [])];
  if (!wanted.length) return [];
  const owned = await all<{ uuid: string }>(env.DB,
    `SELECT uuid FROM tags WHERE user_uuid = ? AND deleted_at IS NULL AND uuid IN (${wanted.map(() => "?").join(",")})`, user.uuid, ...wanted);
  if (owned.length !== wanted.length) refuse(400, "One or more tags do not belong to you");
  return wanted;
}

// Replace a copy's tag links with versioned association rows: the links
// it has go on or come off, and new ones are made.
async function setCopyTags(env: Env, copy: Copy, tagUuids: string[]): Promise<D1PreparedStatement[]> {
  const statements: D1PreparedStatement[] = [];
  const links = await all<Row>(env.DB, "SELECT * FROM copy_tags WHERE copy_uuid = ?", copy.uuid);
  const wanted = new Set(tagUuids);
  const at = now();
  for (const link of links) {
    const keep = wanted.has(link.tag_uuid as string);
    const was = link.deleted_at === null;
    if (keep === was) continue;
    link.deleted_at = keep ? null : at;
    statements.push(...await writeSynced(env.DB, "copy_tags", link, copy.user_uuid, false));
  }
  const held = new Set(links.map((l) => l.tag_uuid as string));
  for (const tagUuid of wanted) {
    if (held.has(tagUuid)) continue;
    const link = { uuid: newUuid(), copy_uuid: copy.uuid, tag_uuid: tagUuid, user_uuid: copy.user_uuid, created_at: at, updated_at: at, revision: 0, deleted_at: null };
    statements.push(...await writeSynced(env.DB, "copy_tags", link, copy.user_uuid, true));
  }
  return statements;
}

async function ownShelf(env: Env, user: User, shelfUuid: unknown): Promise<Row | null> {
  if (shelfUuid === null || shelfUuid === undefined) return defaultShelf(env.DB, user);
  return one<Row>(env.DB, "SELECT * FROM shelves WHERE uuid = ? AND user_uuid = ?", String(shelfUuid), user.uuid);
}

const METADATA_FIELDS = ["title", "authors", "journal", "year", "doi"] as const;
const PERSONAL_FIELDS = ["summary", "thought", "is_public", "is_author", "pinned", "fondness", ...FIELD_VISIBILITY] as const;

// The files a paper has in the bucket that a reader is handed: its PDF,
// its better words (papers/ocr.ts) and its reading aids (papers/aids.ts).
// What the aids were written from is kept beside them and never served.
// The token or the share link in the request's headers is what the file
// asks for, not where the page asking is from: any origin may read with
// one (the Mac app's pages read it so), and none is sent a cookie's leave.
const FILE_CORS = {
  "access-control-allow-origin": "*",
  "access-control-expose-headers": "Content-Length, Content-Range, Accept-Ranges, ETag, Content-Type",
};
const PAPER_FILE = /^[0-9a-f]{64}\.(pdf|ocr\d*\.json|aids\.v\d+\.json)$/;

export function paperRoutes(router: Router) {
  // The indexes asked about the identifier the browser read off a PDF's
  // first pages, while that PDF is still going up: the form's fields, or
  // 404 when no index knows it. The upload then says it has its reading
  // (`doi` below), and no job is queued for it.
  router.on("POST", "/api/papers/lookup", async ({ request, env }) => {
    await currentUser(request, env);
    const data = await readJson<Row>(request);
    const identifier = givenIdentifier(data.identifier);
    const check = validate.checking();
    const uploadedName = check.string("uploaded_name", data.uploaded_name, { max: limits.text.uploaded_filename, optional: true }) ?? "";
    check.done();
    if (!identifier) refuse(422, "No DOI or arXiv id to look up");
    try {
      return json((await indexedMetadata(env, identifier, uploadedName, givenTitleBlock(data.title_block))) ?? refuse(404, "No index knows this identifier"));
    } catch (error) {
      if (error instanceof Unavailable) refuse(503, "Metadata lookup failed");
      throw error;
    }
  });

  // Of the papers a list shows, the ones with reading aids kept
  // (papers/aids.ts, aided): asked by the list, which marks their rows.
  router.on("POST", "/api/papers/aided", async ({ request, env }) => {
    const sha256s = await aids.aided(env, (await readJson<Row>(request).catch(() => ({} as Row))).sha256s);
    if (!sha256s) refuse(422, `sha256s must be at most ${aids.AIDED_MAX} papers' digests`);
    return json({ sha256s });
  });

  // The PDF is in the bucket, by the uploader's own hand (routes/files.ts):
  // queue the reading of it. What it says about itself is a job, and the
  // form polls /api/jobs/{job} for the fields to review; nothing is saved
  // to the database until the user saves the paper. The browser may have
  // read the paper's identifier off its first pages already; passed
  // along, the job asks the indexes about it directly. When the browser
  // had them asked already (/api/papers/lookup) and they knew it, `doi`
  // is the DOI they gave: there is nothing left to read, and the answer
  // says only whether Papol holds another version of the work.
  router.on("POST", "/api/papers/uploaded", async ({ request, env }) => {
    const user = await currentUser(request, env);
    const data = await readJson<Row>(request);
    const check = validate.checking();
    const filePath = check.string("file_path", data.file_path, { pattern: /^[0-9a-f]{64}\.pdf$/ })!;
    const uploadedName = check.string("uploaded_name", data.uploaded_name, { max: limits.text.uploaded_filename, optional: true }) ?? filePath;
    const identifier = givenIdentifier(data.identifier);
    const titleBlock = givenTitleBlock(data.title_block);
    const knownDoi = check.string("doi", data.doi, { max: limits.text.paper_doi, pattern: DOI_FORM, optional: true });
    check.done();
    if (!uploadedName.toLowerCase().endsWith(".pdf")) refuse(400, "Only PDF files are allowed");
    const digest = filePath.slice(0, 64);
    if (!(await env.FILES.head(paperKey(digest)))) refuse(404, "PDF file not found");
    // A scan, by what the browser saw of its pages: its better words are
    // sent for now (papers/ocr.ts), to be there when it is first opened.
    // A hint, as the identifier is: one that names no pages starts nothing.
    if (data.scanned_pages !== undefined) await ocr.wordsFor(env, digest, async () => user, async () => data.scanned_pages).catch(() => null);
    if (knownDoi) {
      const existing = await knownVersion(env.DB, knownDoi, digest);
      return json({ job: null, file_path: filePath, sha256: digest, ...(existing ? { existing } : {}) });
    }
    const payload: Row = { file_path: filePath, uploaded_name: uploadedName };
    if (identifier) payload.identifier = identifier;
    if (titleBlock) payload.title_block = titleBlock;
    const job = enqueue(env.DB, EXTRACT, payload, { userUuid: user.uuid });
    await job.statement.run();
    await wake(env, [job.uuid]);
    return json({ job: job.uuid, file_path: filePath, sha256: digest }, { status: 202 });
  });

  // Save a paper with user-edited metadata and an optional first note. A
  // paper is its PDF: an upload of bytes Papol already holds becomes a
  // new copy of that paper, and anything else is a paper of its own.
  // When the reading found a version of the work Papol holds already and
  // the form took that one, `file_path` names it and `discard_file_path`
  // the upload, which is let go of once the copy is saved.
  router.on("POST", "/api/papers", async ({ request, env }) => {
    const user = await currentUser(request, env);
    const data = await readJson<Row>(request);
    const filePath = String(data.file_path ?? "");
    if (!PDF_FILE.test(filePath) || !(await env.FILES.head(`${UPLOADS}${filePath}`))) refuse(400, "PDF file not found");
    const metadata = validate.paperMetadata(data);
    const check = validate.checking();
    const thought = check.string("thought", data.thought, { max: limits.text.paper_thought, optional: true });
    const summary = check.string("summary", data.summary, { optional: true });
    const initialComment = check.string("initial_comment", data.initial_comment, { max: limits.text.dig_post, optional: true });
    const discard = check.string("discard_file_path", data.discard_file_path, { pattern: PDF_FILE, optional: true });
    if (data.can_download !== undefined && data.can_download !== null) check.boolean("can_download", data.can_download);
    check.done();
    const digest = filePath.slice(0, 64);
    let paper = await one<Paper>(env.DB, "SELECT * FROM papers WHERE sha256 = ? AND deleted_at IS NULL", digest);
    const isNew = !paper;
    const at = now();
    if (paper) {
      if (await copyOf(env.DB, paper.sha256, user)) refuse(400, "This paper is already in your nook");
      // The uploader reviewed the metadata; shared metadata takes the edit.
      // Whether the file may be downloaded is not theirs to say: Papol
      // held these bytes already, and that is its first uploader's.
      Object.assign(paper, metadata);
    } else {
      paper = { sha256: digest, ...metadata, file_path: filePath, can_download: data.can_download === false ? 0 : 1, uploaded_by: user.uuid, created_at: at, updated_at: at, revision: 1, deleted_at: null } as Paper;
    }
    const tagUuids = await ownTags(env, user, data.tag_uuids);
    const shelf = await ownShelf(env, user, data.shelf_uuid);
    if (!shelf) refuse(400, "Shelf does not belong to you");
    const removed = await one<Copy>(env.DB, "SELECT * FROM copies WHERE paper_sha256 = ? AND user_uuid = ?", paper.sha256, user.uuid);
    const copy: Copy = {
      ...(removed ?? {}),
      uuid: removed?.uuid ?? newUuid(), paper_sha256: paper.sha256, user_uuid: user.uuid, shelf_uuid: shelf.uuid as string,
      summary: summary ?? null, thought: thought ?? null, is_author: data.is_author ? 1 : 0,
      rating_expertise: null, rating_reading: null, rating_liking: null,
      ...NEW_COPY_VISIBILITY, pinned: 0, kept: 1,
      created_at: removed && !joinsNook(removed) ? removed.created_at : at, updated_at: at, revision: removed?.revision ?? 0, deleted_at: null,
    };
    const statements = [await writePaper(env.DB, paper, isNew), ...await writeSynced(env.DB, "copies", copy, user.uuid, !removed)];
    statements.push(...await setCopyTags(env, copy, tagUuids));
    // A first thought is its writer's own dig on the paper, unless one is
    // still there from an earlier time in their nook.
    if (initialComment?.trim() && !(await one(env.DB, "SELECT 1 FROM digs WHERE user_uuid = ? AND project_uuid IS NULL AND subject = ?", user.uuid, `paper:${paper.sha256}`))) {
      statements.push(...await writeDig(env.DB, { uuid: newUuid(), user_uuid: user.uuid, project_uuid: null, subject: `paper:${paper.sha256}`,
        paper_sha256: paper.sha256, board_item_uuid: null, annotation_uuid: null, text: initialComment.trim(),
        edited_at: null, created_at: at, updated_at: at, revision: 0, deleted_at: null }, true));
    }
    await batch(env.DB, statements);
    if (discard && discard !== filePath) await dropUnreferenced(env, discard);
    return json(await paperDetail(env,paper, user));
  });

  // Any signed-in user may open any paper: Papol holds every one,
  // and whose nook it sits in is nobody's business but theirs.
  router.on("GET", "/api/papers/:name", async ({ request, env, params }) => {
    const user = await currentUser(request, env);
    return json(await paperDetail(env,await paperOr404(env.DB, params.name), user));
  });

  // Re-read a paper's PDF metadata for the edit form.
  router.on("POST", "/api/papers/:name/extract-metadata", async ({ request, env, params }) => {
    await currentUser(request, env);
    const paper = await paperOr404(env.DB, params.name);
    const object = DIGEST.test(paper.file_path.slice(0, 64)) || paper.file_path ? await env.FILES.head(`${UPLOADS}${paper.file_path}`) : null;
    if (!object) refuse(404, "PDF for this paper is missing");
    let found;
    try {
      found = await reextractedMetadata(env, givenTitleBlock((await readJson<Row>(request).catch(() => ({} as Row))).title_block), paper.doi);
    } catch (error) {
      if (error instanceof Unavailable) refuse(503, "Metadata lookup failed");
      throw error;
    }
    if (!found) refuse(404, "Metadata was not found");
    return json(found);
  });

  // A scanned paper's pages, read again by a better eye (papers/ocr.ts).
  // The viewer names the pages that are scans; it is told where the words
  // are kept ("ready"), that they are being fetched ("pending"), or that
  // there are none to be had: the feature is off, the paper too large or
  // the month's pages spent ("none"), or the last try failed ("failed",
  // not tried again for a day). Kept words are anyone's who can open the
  // paper, as the PDF is; only somebody signed in sets a reading going.
  router.on("POST", "/api/papers/:name/ocr", async ({ request, env, params }) => {
    const paper = await paperOr404(env.DB, params.name);
    const asked = await ocr.wordsFor(env, paper.sha256, () => optionalUser(request, env), async () => (await readJson<Row>(request).catch(() => ({} as Row))).pages);
    if (!asked) refuse(422, "pages must be the scanned pages' numbers");
    return json(asked);
  });

  // Whether those words are kept, and where, with nothing set going: what
  // the download asks, to offer the PDF with them in it (shared/ocrPdf.js).
  // Asked only to leave with the file, so a paper whose file is withheld
  // (mayDownload) answers nobody.
  router.on("GET", "/api/papers/:name/ocr", async ({ env, params }) => {
    const paper = await paperOr404(env.DB, params.name);
    if (!mayDownload(paper)) refuse(403, "Whoever uploaded this paper does not allow its PDF to be downloaded");
    return json(await ocr.wordsKept(env, paper.sha256));
  });

  // What the paper says about leaving with its file, to whoever asks:
  // `{ can_download, uploaded_by_me }`. The paper itself says
  // the same (paperDetail); this is for a paper read from a replica, which
  // holds the first and cannot know the second, since who uploaded a
  // paper never leaves the service.
  router.on("GET", "/api/papers/:name/download", async ({ request, env, params }) => {
    const paper = await paperOr404(env.DB, params.name);
    return json(downloadSay(paper, await optionalUser(request, env)));
  });

  // A paper's reading aids: word glosses and context cards, written once
  // by Claude (papers/aids.ts). Asked how they stand, the answer is where
  // they are kept ("ready"), that they are being written ("pending"), that
  // the last try failed ("failed"), or that there are none ("none", with
  // whether this reader may have them prepared). Who may is the admin's
  // to choose, a person or a project (aids.ts, mayPrepare): where none
  // are kept anyone else is told "off". Kept aids are anyone's who
  // can open the paper, as the PDF is.
  router.on("GET", "/api/papers/:name/aids", async ({ request, env, params }) => {
    const paper = await paperOr404(env.DB, params.name);
    return json(await aids.aidsFor(env, paper.sha256, await optionalUser(request, env)));
  });

  // Have them prepared: only somebody signed in, who sends the pages'
  // text as their viewer read it.
  router.on("POST", "/api/papers/:name/aids", async ({ request, env, params }) => {
    const user = await currentUser(request, env);
    const paper = await paperOr404(env.DB, params.name);
    const asked = await aids.prepareAids(env, paper.sha256, user, (await readJson<Row>(request).catch(() => ({} as Row))).pages);
    if (!asked) refuse(422, "pages must be the paper's pages, each with its number and its text");
    return json(asked);
  });

  // A paper a shelf asked aids for (migration 0082) waits for its user's
  // browser to send the text. The browser says so here when it finds
  // nothing to send it for: the aids are kept already, or are being
  // written, or are no longer this reader's to have prepared.
  router.on("DELETE", "/api/papers/:name/aids/wanted", async ({ request, env, params }) => {
    const user = await currentUser(request, env);
    const paper = await paperOr404(env.DB, params.name);
    await aids.forgetWanted(env, paper.sha256, user);
    return new Response(null, { status: 204 });
  });

  // Update a paper. Personal fields apply to the viewer's own copy;
  // metadata lives on the one canonical paper, and any signed-in user may
  // edit it, for everyone.
  router.on("PUT", "/api/papers/:name", async ({ request, env, params }) => {
    const user = await currentUser(request, env);
    const paper = await paperOr404(env.DB, params.name);
    const data = await readJson<Row>(request);
    const personal = Object.fromEntries(PERSONAL_FIELDS.filter((f) => f in data).map((f) => [f, data[f]]));
    const metadata = Object.fromEntries(METADATA_FIELDS.filter((f) => f in data).map((f) => [f, data[f]]));
    const statements: D1PreparedStatement[] = [];
    let copy: Copy | null = null;
    const touchCopy = async () => { copy = copy ?? await requireCopy(env.DB, paper.sha256, user); return copy; };

    if (Object.keys(personal).length) {
      const mine = await touchCopy();
      validate.copyFields(personal);
      const { is_public: wantedVisibility, ...rest } = personal;
      if (wantedVisibility !== undefined && wantedVisibility !== null) {
        // Visibility lives on the shelf: the copy moves to one that says so.
        const target = await one<Row>(env.DB, "SELECT uuid FROM shelves WHERE user_uuid = ? AND deleted_at IS NULL AND is_public = ? ORDER BY is_default DESC, position LIMIT 1",
          user.uuid, wantedVisibility ? 1 : 0);
        if (!target) refuse(400, `Create a ${wantedVisibility ? "public" : "private"} shelf first`);
        mine.shelf_uuid = target.uuid as string;
      }
      for (const [key, value] of Object.entries(rest)) {
        // Fondness is kept in the column the copy has had from the start.
        // Said here, it is said in the open: others are shown it from now.
        if (key === "fondness") { mine.rating_liking = (value ?? null) as number | null; continue; }
        mine[key] = key === "is_author" || key === "pinned" || (FIELD_VISIBILITY as readonly string[]).includes(key) ? (value ? 1 : 0) : value;
      }
    }
    if (data.tag_uuids !== undefined && data.tag_uuids !== null) {
      statements.push(...await setCopyTags(env, await touchCopy(), await ownTags(env, user, data.tag_uuids)));
    }
    if (data.shelf_uuid !== undefined && data.shelf_uuid !== null) {
      const mine = await touchCopy();
      const shelf = await one<Row>(env.DB, "SELECT * FROM shelves WHERE uuid = ? AND user_uuid = ?", String(data.shelf_uuid), user.uuid);
      if (!shelf) refuse(400, "Shelf does not belong to you");
      mine.shelf_uuid = shelf.uuid as string;
    }
    if (copy) statements.push(...await writeSynced(env.DB, "copies", copy, user.uuid, false));
    // Whether the file may be downloaded is its uploader's to say, and
    // nobody else's: anyone may correct a paper's details, for everyone,
    // and that must not be a way to take the file. And it is said one
    // way only: a file once withheld stays withheld, from its uploader's
    // own second thoughts too, so that nothing anyone gets hold of later
    // (the uploader's session, their account) is a way to let it out.
    const withheld = "can_download" in data && data.can_download !== null && data.can_download !== undefined;
    if (withheld) {
      const check = validate.checking();
      check.boolean("can_download", data.can_download);
      check.done();
      if (!uploadedBy(paper, user)) refuse(403, "Only whoever uploaded this paper can say whether its PDF may be downloaded");
      if (!paper.can_download && data.can_download) refuse(409, "Downloads of this PDF were turned off, and that cannot be undone");
      paper.can_download = data.can_download ? 1 : 0;
    }
    if (Object.keys(metadata).length || withheld) {
      Object.assign(paper, metadata);
      if (typeof paper.title === "string") paper.title = paper.title.trim();
      // The same shape a replica's push is held to, asked of the paper
      // after the edit rather than of the edit.
      Object.assign(paper, validate.paperMetadata(paper));
      statements.push(await writePaper(env.DB, paper, false));
    }
    await batch(env.DB, statements);
    return json(await paperDetail(env,paper, user));
  });

  // Remove the paper from the viewer's nook: their copy. The paper and its
  // file stay, and the paper stays in Papol. Anchors, ink, clips and
  // digs are left where they are: leaving a nook is not a deletion, and a
  // user who adds the paper again finds them still on the page.
  router.on("DELETE", "/api/papers/:name", async ({ request, env, params }) => {
    const user = await currentUser(request, env);
    const paper = await paperOr404(env.DB, params.name);
    const copy = await requireCopy(env.DB, paper.sha256, user);
    const at = now();
    copy.deleted_at = at;
    await batch(env.DB, await writeSynced(env.DB, "copies", copy, user.uuid, false));
    return json({ message: "Paper removed from your nook" });
  });

  // Add the paper to the viewer's nook. Any signed-in user may: nobody
  // owns a paper, so no display stands between them and a copy of their own.
  router.on("POST", "/api/papers/:name/add-to-nook", async ({ request, env, params }) => {
    const user = await currentUser(request, env);
    const paper = await paperOr404(env.DB, params.name);
    await keepPaper(env.DB, user, paper.sha256);
    return json(await paperDetail(env,paper, user));
  });

  // Resolve the paper named by a viewer URL, which names its PDF, for a
  // user who keeps it. A shared reading is opened by /api/shared instead.
  router.on("GET", "/api/viewer/:digest", async ({ request, env, params }) => {
    const user = await currentUser(request, env);
    const paper = await keptPaper(env.DB, params.digest, user);
    return json(await paperDetail(env,paper, user));
  });

  // The same URL for anyone who does not keep the paper: the digest is a
  // lean link, so it opens the paper alone, as a shared one would.
  // Deliberately unauthenticated, as /api/shared is.
  router.on("GET", "/api/viewer/:digest/lean", async ({ env, params }) => {
    return json(await paperReading(env, await viewerPaper(env.DB, params.digest, null)));
  });

  // A picture a user chose for themselves, under a UUID minted once and
  // never reused: drawn in any page that names the user, so served to
  // anyone and cached for good.
  for (const method of ["GET", "HEAD"]) {
    router.on(method, "/uploads/avatars/:key", async ({ request, env, params }) => {
      const found = /^[A-Za-z0-9._-]+$/.test(params.key)
        ? await served(env, request, `${UPLOADS}avatars/${params.key}`, { "cache-control": "public, max-age=31536000, immutable" }) : null;
      return found ?? refuse(404, "File not found");
    });
  }

  // A paper's file by its key: the PDF under its digest, and the words
  // and the reading aids kept beside it. The bucket has no address of
  // its own, so this is the only place the bytes are read from, and it
  // asks who is asking: a reader signed in, by their session's token, or
  // a reader holding a live share link to this very paper, which is the
  // one way in without an account (X-Papol-Share, the link's own code).
  // The digest alone, which a link to the paper shows, opens nothing.
  // Kept by the reader's own browser for good, since the bytes under a
  // digest never change, and offered again only to a request that
  // carries what this one did.
  for (const method of ["GET", "HEAD"]) {
    router.on(method, "/uploads/:key", async ({ request, env, params }) => {
      if (!PAPER_FILE.test(params.key)) refuse(404, "File not found");
      if (!(await optionalUser(request, env))) {
        const shared = await openSharable(env.DB, request.headers.get("x-papol-share"));
        if (shared?.paper_sha256 !== params.key.slice(0, 64)) refuse(401, "Sign in to read this paper");
      }
      const found = await served(env, request, `${UPLOADS}${params.key}`, {
        "cache-control": "private, max-age=31536000, immutable", vary: "Authorization, X-Papol-Share",
        // Shown where it is asked for, never offered as a file to keep.
        "content-disposition": "inline", "x-robots-tag": "noindex",
        ...FILE_CORS,
      });
      return found ?? refuse(404, "File not found");
    });
  }
  // What a page on another origin asks before it reads a piece of the
  // file: the Mac app's pages are not papol.io's.
  router.on("OPTIONS", "/uploads/:key", async () => new Response(null, { status: 204, headers: {
    ...FILE_CORS, "access-control-allow-methods": "GET, HEAD", "access-control-allow-headers": "Authorization, X-Papol-Share, Range, If-None-Match, If-Modified-Since", "access-control-max-age": "3600",
  } }));

  // A picture in a letter the admin sends (scripts/feature-letter/
  // publish.sh puts it under admin/, named by its digest): shown by a
  // mail app, so served to anyone.
  for (const method of ["GET", "HEAD"]) {
    router.on(method, "/letter-pictures/:key", async ({ request, env, params }) => {
      const found = /^[0-9a-f]{64}\.(gif|png|jpe?g|webp)$/.test(params.key)
        ? await served(env, request, `admin/${params.key}`, { "cache-control": "public, max-age=31536000, immutable" }) : null;
      return found ?? refuse(404, "File not found");
    });
  }
}
