// A paper: what holds for everyone, and what one viewer keeps of it.
//
// A paper is one thing; what each user keeps of it is a copy. Nobody
// owns the paper, so nothing here asks whose it is. A paper's name in a
// URL is the first half of its digest — the same size as the UUID every
// other row goes by — written by shared/paperName.js and read here.

import { type User } from "../auth";
import { all, batch, newUuid, now, one, type Row } from "../db";
import { refuse } from "../http";
import { userPublic } from "../routes/boards";
import { paperFileUrl } from "../files";
import { writeSynced } from "../sync/write";
import { displayedCopies } from "./list";
import { NEW_COPY_VISIBILITY, visibilityOut } from "./visibility";
import { liveReadingLink } from "./sharables";

export const PAPER_NAME_LENGTH = 32;
const NAME = /^[0-9a-f]{32}$/;

export interface Paper extends Row {
  sha256: string;
  doi: string | null;
  title: string;
  authors: string | null;
  journal: string | null;
  year: number | null;
  file_path: string;
  // Whether the file may be downloaded: false once its uploader asked
  // that nobody leave with it.
  can_download: number | boolean;
  uploaded_by: string | null;
  created_at: string;
  revision: number;
  deleted_at: string | null;
}

// Whoever uploaded a PDF may ask that nobody leave with a copy of it
// (`can_download` false). Such a paper is read in the viewer as any other is,
// and the viewer has to be given the bytes to draw them, so this is not a
// lock on the file: it is Papol not offering it. Every place the file
// itself is handed over asks here first — the Download buttons, the copy
// with Papol's OCR in it, the PDF's address as a link, a data export —
// and the answer is the paper's own, the same for everyone: a file
// withheld is withheld from whoever uploaded it too, who asked for that
// and has the file they uploaded.
export function mayDownload(paper: Pick<Paper, "can_download">): boolean {
  return Boolean(paper.can_download);
}

export function uploadedBy(paper: Pick<Paper, "uploaded_by">, viewer: User | null): boolean {
  return Boolean(viewer && paper.uploaded_by && paper.uploaded_by === viewer.uuid);
}

// What a paper says about leaving with its file, to this viewer: whether
// the file may be downloaded (`can_download`, the paper's own, the same
// for everyone), and whether the viewer is its uploader, and so the one
// who may withhold it.
export function downloadSay(paper: Pick<Paper, "can_download" | "uploaded_by">, viewer: User | null) {
  return { can_download: mayDownload(paper), uploaded_by_me: uploadedBy(paper, viewer) };
}

export interface Copy extends Row {
  uuid: string;
  paper_sha256: string;
  user_uuid: string;
  shelf_uuid: string | null;
  deleted_at: string | null;
}

// The paper a name refers to, or null. One shape of name and no other.
// The stored identity is untouched by this — every row, foreign key and
// blob is still the full digest — and two papers cannot quietly share a
// name: 128 bits is enough that a clash would be a bug, so the ambiguous
// case is refused out loud instead of settled by picking one.
export async function paperByName(db: D1Database, name: string): Promise<Paper | null> {
  const wanted = (name ?? "").trim().toLowerCase();
  if (!NAME.test(wanted)) return null;
  // A prefix range straight off the primary key: no character of a digest
  // can be a wildcard.
  const matches = await all<Paper>(db, "SELECT * FROM papers WHERE sha256 >= ? AND sha256 < ? LIMIT 2", wanted, `${wanted}g`);
  if (matches.length > 1) refuse(409, "That name means more than one paper");
  return matches[0] ?? null;
}

// The paper a route was asked about. A deleted one is not a paper.
export async function paperOr404(db: D1Database, name: string): Promise<Paper> {
  const paper = await paperByName(db, name);
  if (!paper || paper.deleted_at) refuse(404, "Paper not found");
  return paper;
}

// The user's copy of a paper kept in their nook. A copy that is not kept
// is one they only read or wrote on (holdPaper): it is theirs, and
// nothing that asks about the nook counts it.
export async function copyOf(db: D1Database, paperSha256: string, user: User): Promise<Copy | null> {
  return one<Copy>(db, "SELECT * FROM copies WHERE paper_sha256 = ? AND user_uuid = ? AND deleted_at IS NULL AND kept", paperSha256, user.uuid);
}

// Whether keeping this copy is the paper's first time in the nook: it
// was held, not kept, until now. Then the copy is added now, whenever it
// began. Its date is what the nook lists it by and what a friend's Lounge
// reads as news, and when its user first read the paper is nobody's to
// see (US-9.14).
export function joinsNook(copy: Row): boolean {
  return !copy.kept && !copy.deleted_at;
}

// Hold a paper for a user who read it or wrote on it without having it
// in their nook: a copy that is not kept, on no shelf. It is what their
// Passing list is read from (routes/nook.ts), and it is the same copy
// their nook would keep: adding the paper later keeps this row and gives
// it a shelf. A paper they already keep, or took out, is left as it is.
export async function holdPaper(db: D1Database, user: User, paperSha256: string): Promise<void> {
  if (await one(db, "SELECT 1 FROM copies WHERE paper_sha256 = ? AND user_uuid = ?", paperSha256, user.uuid)) return;
  const at = now();
  const copy: Copy = { uuid: newUuid(), paper_sha256: paperSha256, user_uuid: user.uuid, shelf_uuid: null, summary: null, thought: null,
    is_author: 0, rating_expertise: null, rating_reading: null, rating_liking: null, ...NEW_COPY_VISIBILITY, pinned: 0, kept: 0,
    created_at: at, updated_at: at, revision: 0, deleted_at: null };
  try {
    await batch(db, await writeSynced(db, "copies", copy, user.uuid, true));
  } catch (error) {
    // Two requests can find no copy at once (a span and an anchor from
    // the same page). One copy per user and paper is the schema's rule,
    // so the second insert is refused; the copy it wanted is there.
    if (!(await one(db, "SELECT 1 FROM copies WHERE paper_sha256 = ? AND user_uuid = ?", paperSha256, user.uuid))) throw error;
  }
}

export async function requireCopy(db: D1Database, paperSha256: string, user: User): Promise<Copy> {
  return (await copyOf(db, paperSha256, user)) ?? refuse(403, "Add this paper to your nook first");
}

// Where a paper lands when nothing says otherwise: the shelf marked
// default, or the first one.
export async function defaultShelf(db: D1Database, user: User): Promise<Row | null> {
  return one<Row>(db, "SELECT * FROM shelves WHERE user_uuid = ? AND deleted_at IS NULL ORDER BY is_default DESC, position LIMIT 1", user.uuid);
}

// Take a paper into the user's nook: a copy of the one canonical paper
// on their default shelf. One copy per user: a paper added back after
// being removed, or only read until now, keeps that copy rather than
// storing a second. One
// road, however the paper was found — the Lounge, a nook, a link — so where it
// lands does not depend on how it was found. The one exception names its
// shelf: the paper a new user starts with (routes/auth.ts).
export async function keepPaper(db: D1Database, user: User, paperSha256: string, onShelf: Row | null = null): Promise<Copy> {
  if (await copyOf(db, paperSha256, user)) refuse(400, "This paper is already in your nook");
  const shelf = onShelf ?? await defaultShelf(db, user);
  const removed = await one<Copy>(db, "SELECT * FROM copies WHERE paper_sha256 = ? AND user_uuid = ?", paperSha256, user.uuid);
  const at = now();
  const copy: Copy = removed
    ? { ...removed, deleted_at: null, kept: 1, shelf_uuid: shelf?.uuid as string ?? null, ...(joinsNook(removed) ? { created_at: at } : {}) }
    : { uuid: newUuid(), paper_sha256: paperSha256, user_uuid: user.uuid, shelf_uuid: shelf?.uuid as string ?? null, summary: null, thought: null,
        is_author: 0, rating_expertise: null, rating_reading: null, rating_liking: null, ...NEW_COPY_VISIBILITY, pinned: 0, kept: 1,
        created_at: at, updated_at: at, revision: 0, deleted_at: null };
  await batch(db, await writeSynced(db, "copies", copy, user.uuid, !removed));
  return copy;
}

// One row shape covers anchors, ink and clips: they are three ways of
// marking one page, and what differs is geometry, which lives in `body`.
export function annotationOut(row: Row) {
  return {
    uuid: row.uuid, kind: row.kind, page: row.page ?? null, group_uuid: row.group_uuid ?? null,
    body: JSON.parse((row.body as string) || "{}"), created_at: row.created_at,
  };
}

// The canonical paper, merged with the viewer's own copy — summary,
// display, anchors — when they have one. `file_url` is
// where the PDF is fetched from, beside the `file_path` that names it:
// the Worker's route to it, which asks for the reader's token or a share
// link (src/files.ts).
export async function paperDetail(env: Env, paper: Paper, viewer: User) {
  const db = env.DB;
  // What does not wait on the viewer's copy is asked for alongside it.
  const [copy, inProjects, alsoReadBy] = await Promise.all([
    copyOf(db, paper.sha256, viewer),
    // Whether a project of the viewer's holds the paper and was chosen to
    // read what is on their private shelves: its members read their digs
    // on it whatever the shelf (shownIn).
    one(db, `SELECT 1 FROM project_papers pp
      JOIN project_members m ON m.project_uuid = pp.project_uuid AND m.user_uuid = ? AND m.shows_private_shelf = 1
      JOIN projects pr ON pr.uuid = pp.project_uuid AND pr.deleted_at IS NULL
      WHERE pp.paper_sha256 = ? LIMIT 1`, viewer.uuid, paper.sha256),
    displayedCopies(db, [paper.sha256]),
  ]);
  const detail: Row = {
    doi: paper.doi, title: paper.title, authors: paper.authors, journal: paper.journal, year: paper.year,
    file_path: paper.file_path, file_url: paperFileUrl(paper.file_path), sha256: paper.sha256, created_at: paper.created_at,
    ...downloadSay(paper, viewer),
    summary: null, thought: null, is_public: null, is_author: null,
    thought_public: null, summary_public: null, tags_public: null,
    // Whether the viewer pinned their copy to the top of their nook.
    pinned: null,
    // How much the viewer likes the paper, 1 to 5; null until they say.
    fondness: null,
    // Whether others are shown it: false for one said before fondness
    // came to be shown, until it is said again.
    // Whether the viewer's digs on this paper are shown to their friends
    // and their projects (writingShown): on a public shelf, or not in
    // their nook at all.
    digs_shown: !copy,
    digs_in_projects: Boolean(inProjects),
    anchors: [], also_read_by: [], tags: [], shelf_uuid: null, copy_uuid: null, sharable_uuid: null,
  };
  if (copy) {
    // The copy's shelf, tags, anchors and link out, asked for together.
    const [shelf, tags, anchors, link] = await Promise.all([
      copy.shelf_uuid ? one<{ is_public: number }>(db, "SELECT is_public FROM shelves WHERE uuid = ?", copy.shelf_uuid) : null,
      all(db, `SELECT t.uuid, t.name FROM copy_tags l JOIN tags t ON t.uuid = l.tag_uuid
        WHERE l.copy_uuid = ? AND l.deleted_at IS NULL AND t.deleted_at IS NULL ORDER BY lower(t.name)`, copy.uuid),
      all<Row>(db, `SELECT * FROM annotations WHERE paper_sha256 = ? AND user_uuid = ? AND kind = 'anchor' AND deleted_at IS NULL
        ORDER BY created_at, uuid`, paper.sha256, viewer.uuid),
      liveReadingLink(db, viewer.uuid, paper.sha256),
    ]);
    Object.assign(detail, {
      shelf_uuid: copy.shelf_uuid, copy_uuid: copy.uuid, summary: copy.summary, thought: copy.thought,
      is_public: Boolean(shelf?.is_public), digs_shown: Boolean(shelf?.is_public), is_author: Boolean(copy.is_author),
      ...visibilityOut(copy), pinned: Boolean(copy.pinned), fondness: copy.rating_liking ?? null,
      tags, anchors: anchors.map(annotationOut),
    });
    // The link this user already has out on this paper, so their share
    // menu opens showing it rather than offering to make a second one.
    // Only ever a link carrying their annotations: the paper's own link is
    // nobody's, and telling them one exists would make it sound like
    // something of theirs is out.
    detail.sharable_uuid = link?.uuid ?? null;
  }
  detail.also_read_by = alsoReadBy.get(paper.sha256) ?? [];
  return detail;
}
