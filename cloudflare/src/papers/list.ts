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
  // Why the paper matters to them: said to the members of a project that
  // holds it, and to nobody else.
  thought: string | null;
  summary: string | null;
  // How fond they are of the paper, 1 to 5, when they said so in the open.
  fondness: number | null;
  tags: { uuid: string; name: string }[];
}

// Every displayed copy of these papers, with its user: the readers shown
// against a paper, which is each user's own business to be among. Of each
// copy, only what its user lets be seen.
export function displayedCopies(db: D1Database, digests: string[], known?: Known): Promise<Map<string, UserEntry[]>> {
  return shownCopies(db, digests, { join: "JOIN shelves s ON s.uuid = c.shelf_uuid AND s.is_public = 1", known });
}

// Every copy these users keep of these papers, on whatever shelf: the
// members of a project, who joined it trusting each other. Of each copy,
// why it matters to its user, which a project's members alone are told,
// and otherwise still only what its user lets be seen. Their fondness is said here as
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
    thought: true,
    fond: (row) => Boolean(row.shelf_public) || open.has(row.user_uuid as string),
  });
}

// One who is known already, and whose copies are too: a nook's user, when
// it is their nook being listed. Their copies are left out of what is read
// and their entries made from the rows the caller holds, so that listing a
// nook does not read every copy in it a second time, each with its shelf.
interface Known {
  user: Row;
  copies: Row[];
}

async function shownCopies(db: D1Database, digests: string[], { join = "LEFT JOIN shelves s ON s.uuid = c.shelf_uuid", where = "", binds = [] as string[], only = (_row: Row) => true, fond = (_row: Row) => true, thought = false, known = undefined as Known | undefined }): Promise<Map<string, UserEntry[]>> {
  const shown = new Map<string, UserEntry[]>();
  if (!digests.length) return shown;
  // A copy's shelf is read once, beside it, and says both whether the
  // copy is on display and (`shelf_public`, null of a shelf that is gone)
  // whether its fondness may be said. Who each copy is of is asked
  // afterwards, a user once however many of the papers they keep; and the
  // order is made here, where it costs no reading.
  const rows = (await allIn<Row>(
    db, digests,
    (marks) => `SELECT c.uuid, c.paper_sha256, c.user_uuid, c.created_at, c.is_author, c.thought, c.summary,
            c.summary_public, c.tags_public, c.rating_liking, c.ratings_public,
            CASE WHEN s.deleted_at IS NULL THEN s.is_public END AS shelf_public
     FROM copies c ${join}
     WHERE c.deleted_at IS NULL AND c.kept ${where} ${known ? "AND c.user_uuid != ?" : ""} AND c.paper_sha256 IN (${marks})`,
    (part) => [...binds, ...(known ? [known.user.uuid] : []), ...part],
  )).filter(only);
  const users = new Map((await allIn<Row>(db, rows.map((r) => r.user_uuid),
    (marks) => `SELECT uuid, display_name, affiliation, avatar_path, email, email_public FROM users WHERE uuid IN (${marks})`)).map((u) => [u.uuid as string, u]));
  if (known) users.set(known.user.uuid as string, known.user);
  const all: Row[] = [...rows, ...(known?.copies ?? []).map((c): Row => ({ ...c, user_uuid: known!.user.uuid }))]
    .filter((row) => users.has(row.user_uuid as string))
    .sort((a, b) => (String(a.created_at) < String(b.created_at) ? -1 : String(a.created_at) > String(b.created_at) ? 1 : String(a.uuid) < String(b.uuid) ? -1 : 1));
  for (const row of all) {
    const entries = shown.get(row.paper_sha256 as string) ?? [];
    entries.push({
      user: userPublic(users.get(row.user_uuid as string)!),
      is_author: Boolean(row.is_author), thought: thought ? (row.thought as string | null) ?? null : null, ...shownFields(row), ...(fond(row) ? {} : { fondness: null }), tags: [],
    });
    shown.set(row.paper_sha256 as string, entries);
  }
  return shown;
}

// The tags on each of a user's copies, by name: their links are read by
// whose they are, not copy by copy.
async function tagsOf(db: D1Database, userUuid: string | undefined, copyUuids: string[]): Promise<Map<string, { uuid: string; name: string }[]>> {
  const tags = new Map<string, { uuid: string; name: string }[]>();
  if (!userUuid || !copyUuids.length) return tags;
  const wanted = new Set(copyUuids);
  const { results } = await db.prepare(`SELECT l.copy_uuid, t.uuid, t.name FROM copy_tags l JOIN tags t ON t.uuid = l.tag_uuid
     WHERE l.user_uuid = ? AND l.deleted_at IS NULL AND t.deleted_at IS NULL`).bind(userUuid).all<{ copy_uuid: string; uuid: string; name: string }>();
  for (const row of results) if (wanted.has(row.copy_uuid)) tags.set(row.copy_uuid, [...(tags.get(row.copy_uuid) ?? []), { uuid: row.uuid, name: row.name }]);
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
// `owner` is whose nook it is, when a nook is listed: every copy listed is
// theirs, and the ones on display are shown against their papers from the
// rows given, not read again.
export async function paperListEntries(db: D1Database, listed: Listed[], hidePrivate: boolean, owner?: Row): Promise<Row[]> {
  const digests = [...new Set(listed.map((l) => l.paper.sha256 as string))];
  const theirs = listed.map((l) => l.copy).filter((c): c is NonNullable<Listed["copy"]> => Boolean(c));
  const [shown, tags] = await Promise.all([
    displayedCopies(db, digests, owner && { user: owner, copies: theirs.filter((c) => c.is_public) }),
    tagsOf(db, owner?.uuid as string | undefined, hidePrivate ? [] : theirs.map((c) => c.uuid as string)),
  ]);
  return listed.map(({ paper, copy }) => {
    const personal = copy && hidePrivate ? shownFields(copy) : copy;
    return {
      doi: paper.doi, title: paper.title, authors: paper.authors, journal: paper.journal, year: paper.year,
      file_path: paper.file_path, sha256: paper.sha256,
      created_at: copy ? copy.created_at : paper.created_at,
      summary: personal?.summary ?? null,
      // Why it matters to them is for their projects, not for a visitor.
      thought: hidePrivate ? null : (copy?.thought as string | null | undefined) ?? null,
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
