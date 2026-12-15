// One row of the list of every paper, or of a nook: the paper everyone shares, the
// personal fields of one user's copy when it is their nook, and every
// copy on display. Built for a whole list at once, in a handful of
// queries, rather than a query per paper.

import { allIn, BOUND_VALUES_MAX, type Row } from "../db";
import { userPublic } from "../routes/boards";
import { shownFields } from "./visibility";

export interface UserEntry {
  user: ReturnType<typeof userPublic>;
  is_author: boolean;
  thought: string | null;
  summary: string | null;
  // How fond they are of the paper, 1 to 5, when they said so in the open.
  fondness: number | null;
  tags: { uuid: string; name: string }[];
}

// Every displayed copy of these papers, with its user: the readers shown
// against a paper, which is each user's own business to be among. Of each
// copy, only what its user lets be seen.
export function displayedCopies(db: D1Database, digests: string[]): Promise<Map<string, UserEntry[]>> {
  return shownCopies(db, digests, { join: "JOIN shelves s ON s.uuid = c.shelf_uuid AND s.is_public = 1" });
}

// Every copy these users keep of these papers, on whatever shelf: the
// members of a project, who joined it trusting each other. Of each copy,
// still only what its user lets be seen. Their fondness is said here as
// their writing on the paper is (shownIn): from a public shelf, or from
// any shelf by a member who chose to show the project their private ones
// (`open`), so that it never tells of a paper kept in private. A project
// always says it: it was once its keeper's choice, and is no longer.
export function membersCopies(db: D1Database, digests: string[], userUuids: string[], open: Set<string> = new Set()): Promise<Map<string, UserEntry[]>> {
  if (!userUuids.length) return Promise.resolve(new Map());
  // The members are named to the database while naming them leaves room
  // for the papers beside them (D1 binds a hundred values to a statement);
  // of a larger project, every copy of its papers is read and the
  // members' picked out here.
  const named = userUuids.length <= BOUND_VALUES_MAX / 2;
  const members = new Set(userUuids);
  return shownCopies(db, digests, {
    ...(named ? { where: `AND c.user_uuid IN (${userUuids.map(() => "?").join(",")})`, binds: userUuids } : {}),
    only: (row) => members.has(row.user_uuid as string),
    fond: (row) => Boolean(row.shelf_public) || open.has(row.user_uuid as string),
  });
}

async function shownCopies(db: D1Database, digests: string[], { join = "", where = "", binds = [] as string[], only = (_row: Row) => true, fond = (_row: Row) => true }): Promise<Map<string, UserEntry[]>> {
  const shown = new Map<string, UserEntry[]>();
  if (!digests.length) return shown;
  const rows = await allIn<Row>(
    db, digests,
    (marks) => `SELECT c.uuid, c.paper_sha256, c.is_author, c.thought, c.summary,
            c.thought_public, c.summary_public, c.tags_public, c.rating_liking, c.ratings_public,
            (SELECT x.is_public FROM shelves x WHERE x.uuid = c.shelf_uuid AND x.deleted_at IS NULL) AS shelf_public,
            u.uuid AS user_uuid, u.display_name, u.affiliation, u.avatar_path, u.email, u.email_public
     FROM copies c ${join} JOIN users u ON u.uuid = c.user_uuid
     WHERE c.deleted_at IS NULL AND c.kept ${where} AND c.paper_sha256 IN (${marks})
     ORDER BY c.created_at, c.uuid`,
    (part) => [...binds, ...part],
  );
  for (const row of rows) {
    if (!only(row)) continue;
    const entries = shown.get(row.paper_sha256 as string) ?? [];
    entries.push({
      user: userPublic({ uuid: row.user_uuid, display_name: row.display_name, affiliation: row.affiliation, avatar_path: row.avatar_path, email: row.email, email_public: row.email_public }),
      is_author: Boolean(row.is_author), ...shownFields(row), ...(fond(row) ? {} : { fondness: null }), tags: [],
    });
    shown.set(row.paper_sha256 as string, entries);
  }
  return shown;
}

// The tags on each of these copies, by name.
async function tagsOf(db: D1Database, copyUuids: string[]): Promise<Map<string, { uuid: string; name: string }[]>> {
  const tags = new Map<string, { uuid: string; name: string }[]>();
  if (!copyUuids.length) return tags;
  const rows = await allIn<{ copy_uuid: string; uuid: string; name: string }>(
    db, copyUuids,
    (marks) => `SELECT l.copy_uuid, t.uuid, t.name FROM copy_tags l JOIN tags t ON t.uuid = l.tag_uuid
     WHERE l.deleted_at IS NULL AND t.deleted_at IS NULL AND l.copy_uuid IN (${marks})`,
  );
  for (const row of rows) tags.set(row.copy_uuid, [...(tags.get(row.copy_uuid) ?? []), { uuid: row.uuid, name: row.name }]);
  for (const list of tags.values()) list.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
  return tags;
}

export interface Listed {
  paper: Row;
  // The nook's own copy of it, when a nook is being listed.
  copy?: Row & { is_public: boolean };
}

// The rows, in the order given. `hidePrivate` is every list but the
// user's own nook: there a copy shows only what its user lets be seen.
export async function paperListEntries(db: D1Database, listed: Listed[], hidePrivate: boolean): Promise<Row[]> {
  const digests = [...new Set(listed.map((l) => l.paper.sha256 as string))];
  const [shown, tags] = await Promise.all([
    displayedCopies(db, digests),
    tagsOf(db, listed.map((l) => l.copy).filter((c) => c && !hidePrivate).map((c) => c!.uuid as string)),
  ]);
  return listed.map(({ paper, copy }) => {
    const personal = copy && hidePrivate ? shownFields(copy) : copy;
    return {
      doi: paper.doi, title: paper.title, authors: paper.authors, journal: paper.journal, year: paper.year,
      file_path: paper.file_path, sha256: paper.sha256,
      created_at: copy ? copy.created_at : paper.created_at,
      summary: personal?.summary ?? null,
      thought: personal?.thought ?? null,
      is_public: copy ? copy.is_public : null,
      is_author: copy ? Boolean(copy.is_author) : null,
      users: shown.get(paper.sha256 as string) ?? [],
      tags: copy ? tags.get(copy.uuid as string) ?? [] : [],
      shelf_uuid: copy?.shelf_uuid ?? null,
      copy_uuid: copy?.uuid ?? null,
      // Pinned to the top of the nook being listed: its user's own to see.
      pinned: copy && !hidePrivate ? Boolean(copy.pinned) : false,
      // How fond the nook's user is of the paper: to a visitor, what they
      // said in the open; to themselves, whatever they said, and whether
      // others are shown it.
      fondness: copy ? (hidePrivate ? shownFields(copy).fondness : copy.rating_liking ?? null) : null,
    };
  });
}
