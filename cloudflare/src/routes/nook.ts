// People and their nooks: one user's corner, their shelves and their tags,
// and the list of every paper Papol holds (unshown; a folder's review asks
// it what is already here).

import limits from "../../../config/app_limits.json";
import { currentUser, type User } from "../auth";
import { all, batch, newUuid, now, one, statement, type Row } from "../db";
import { json, readJson, refuse, type Router } from "../http";
import { configured as aidsConfigured, shelvesMayAsk } from "../papers/aids";
import { paperListEntries } from "../papers/list";
import { writeSynced } from "../sync/write";
import * as validate from "../validate";
import { userPublic } from "./boards";
import { invitationsFor, projectHoldingsStatements, projectsOfUser } from "./projects";
import { choiceOf, NOOK_COLUMN } from "./userPreferences";

// When a tag was last used: the latest time it went onto one of its owner's
// copies (a live link's last write, or a removed link's making), and never
// earlier than the tag's own making.
const TAG_LAST_USED = `max(tags.created_at, coalesce((SELECT max(CASE WHEN copy_tags.deleted_at IS NULL
  THEN copy_tags.updated_at ELSE copy_tags.created_at END) FROM copy_tags WHERE copy_tags.tag_uuid = tags.uuid), ''))`;

interface Shelf extends Row {
  uuid: string;
  user_uuid: string;
  name: string;
  color: string;
  is_public: number;
  is_default: number;
  position: number;
  deleted_at: string | null;
}

async function liveShelves(env: Env, userUuid: string): Promise<Shelf[]> {
  return all<Shelf>(env.DB, "SELECT * FROM shelves WHERE user_uuid = ? AND deleted_at IS NULL ORDER BY position, created_at", userUuid);
}

// `aids_auto`: whether a paper put on the shelf has its reading aids
// prepared unasked (shelf_aids, migration 0082). Its user's alone to know.
async function shelfOut(env: Env, shelf: Shelf) {
  const asks = await one(env.DB, "SELECT 1 FROM shelf_aids WHERE shelf_uuid = ?", shelf.uuid);
  const papers = await one<{ n: number }>(env.DB, "SELECT count(*) AS n FROM copies WHERE shelf_uuid = ? AND deleted_at IS NULL", shelf.uuid);
  const boards = await one<{ n: number }>(env.DB, "SELECT count(*) AS n FROM boards WHERE shelf_uuid = ? AND deleted_at IS NULL", shelf.uuid);
  return {
    uuid: shelf.uuid, name: shelf.name, color: shelf.color, is_public: Boolean(shelf.is_public),
    is_default: Boolean(shelf.is_default), position: shelf.position, paper_count: papers!.n, board_count: boards!.n,
    aids_auto: Boolean(asks),
  };
}

async function ownShelf(env: Env, shelfUuid: string, user: User): Promise<Shelf> {
  const shelf = await one<Shelf>(env.DB, "SELECT * FROM shelves WHERE uuid = ? AND user_uuid = ?", shelfUuid, user.uuid);
  return shelf ?? refuse(404, "Shelf not found");
}

// One space between words, none around: how a name is kept.
function tidy(name: string): string {
  return name.split(/\s+/).filter(Boolean).join(" ");
}

export function nookRoutes(router: Router) {
  // A user's nook. Signed-in users only; of another's copies, only what
  // each lets be seen.
  router.on("GET", "/api/users/:uuid/nook", async ({ request, env, params }) => {
    // Every trip to the database costs the same however little it asks,
    // so the nook is read in as few as can be: who asks and whose nook it
    // is, together; then everything of the nook in one batch; then what
    // the papers' rows need.
    const [me, user] = await Promise.all([
      currentUser(request, env),
      one<User>(env.DB, "SELECT * FROM users WHERE uuid = ?", params.uuid),
    ]);
    if (!user) refuse(404, "User not found");
    // A tombstone has no nook — the copies went with the account.
    if (user.deleted_at) refuse(404, "This user has left Papol");
    const hidePrivate = me.uuid !== user.uuid;
    const own = (sql: string) => statement(env.DB, sql, user.uuid);
    // On display means sitting on a public shelf, so the shelf is what the
    // question is put to; the shelfless are shown to nobody but their user.
    // A nook's boards are its user's own and in no project, so their owner
    // is the user and their project none.
    const reads = [
      // Every copy they hold, each with its paper, read once: the ones
      // kept in the nook and, for the user themselves, the ones under
      // Passing are told apart below, from rows already here. A copy's
      // shelf is among the shelves read beside it.
      own(`SELECT c.*, p.doi AS p_doi, p.title AS p_title, p.authors AS p_authors, p.journal AS p_journal, p.year AS p_year,
             p.file_path AS p_file_path, p.created_at AS p_created_at, p.deleted_at AS p_deleted_at
           FROM copies c JOIN papers p ON p.sha256 = c.paper_sha256
           WHERE c.user_uuid = ? ${hidePrivate ? "AND c.deleted_at IS NULL AND c.kept" : ""}`),
      own(`SELECT b.*, (SELECT count(*) FROM board_items i WHERE i.board_uuid = b.uuid AND i.deleted_at IS NULL AND NOT i.staged) AS item_count
           FROM boards b LEFT JOIN shelves s ON s.uuid = b.shelf_uuid
           WHERE b.user_uuid = ? AND b.deleted_at IS NULL ${hidePrivate ? "AND s.is_public = 1" : ""}
           AND b.uuid NOT IN (SELECT board_uuid FROM project_boards) ORDER BY b.updated_at DESC, b.uuid DESC`),
      own(`SELECT s.*,
             (SELECT count(*) FROM copies c WHERE c.shelf_uuid = s.uuid AND c.deleted_at IS NULL) AS paper_count,
             (SELECT count(*) FROM boards b WHERE b.shelf_uuid = s.uuid AND b.deleted_at IS NULL) AS board_count,
             EXISTS (SELECT 1 FROM shelf_aids a WHERE a.shelf_uuid = s.uuid) AS aids_auto
           FROM shelves s WHERE s.user_uuid = ? AND s.deleted_at IS NULL ${hidePrivate ? "AND s.is_public = 1" : ""} ORDER BY s.position, s.created_at`),
      ...(hidePrivate ? [] : [
        own("SELECT uuid, name FROM tags WHERE user_uuid = ? AND deleted_at IS NULL ORDER BY lower(name)"),
        // The time spent on each paper is its user's alone: how long someone
        // spends on a paper says nothing a shelf was asked to show.
        // Kept as one row a paper (activity_totals), not summed from
        // their spans each time the nook is opened.
        own("SELECT subject, seconds, last_at, last_read_at FROM activity_totals WHERE user_uuid = ?"),
        // What their projects hold: a paper they keep says which of
        // their projects it is in, and a project they chose to have
        // listed here (shows_in_nook) brings its other papers and its
        // boards. Unless they chose so, a nook lists only what its user
        // keeps.
        ...projectHoldingsStatements(env, user.uuid),
        // The papers a shelf of theirs asked reading aids for, or a
        // project they put them in (`by_project`), which wait for this
        // browser to send their text (migrations 0082 and 0085).
        own(`SELECT w.paper_sha256, EXISTS (SELECT 1 FROM project_papers pp JOIN projects p ON p.uuid = pp.project_uuid
               WHERE pp.paper_sha256 = w.paper_sha256 AND p.deleted_at IS NULL AND p.can_prepare_aids = 1 AND p.aids_auto = 1) AS by_project
             FROM aids_wanted w WHERE w.user_uuid = ? ORDER BY w.created_at`),
        // What they chose the last column of their papers to say
        // (routes/userPreferences.ts).
        own(`SELECT value FROM user_preferences WHERE user_uuid = ? AND name = '${NOOK_COLUMN}'`),
      ]),
    ];
    // The projects a keeper invited them to, which wait for their answer:
    // theirs alone.
    // Someone else's nook says which of its papers its reader keeps too,
    // so a row there can offer to add the ones they do not.
    const [results, projects, invitations, readerKeeps] = await Promise.all([
      env.DB.batch<Row>(reads), projectsOfUser(env, user.uuid, me), hidePrivate ? [] : invitationsFor(env, me),
      hidePrivate ? all<Row>(env.DB, "SELECT paper_sha256 FROM copies WHERE user_uuid = ? AND deleted_at IS NULL AND kept", me.uuid) : [],
    ]);
    const inMine = new Set(readerKeeps.map((c) => c.paper_sha256 as string));
    const [theirs, boards, shelves, tags, effortRows, heldRows, heldBoards, wantedRows, columnRows] = results.map((r) => r.results);
    // On display means on a public shelf that is still there.
    const shown = new Set(shelves.filter((s) => s.is_public).map((s) => s.uuid as string));
    const newest = (a: Row, b: Row) => (String(a.created_at) < String(b.created_at) ? 1 : String(a.created_at) > String(b.created_at) ? -1 : String(a.uuid) < String(b.uuid) ? -1 : 1);
    const copies: Row[] = theirs.filter((c) => !c.deleted_at && c.kept).map((c) => ({ ...c, shelf_public: shown.has(c.shelf_uuid as string) ? 1 : 0 }))
      .filter((c) => !hidePrivate || c.shelf_public).sort(newest);
    const paperRows: Row[] = theirs.map((c) => ({
      sha256: c.paper_sha256, doi: c.p_doi, title: c.p_title, authors: c.p_authors, journal: c.p_journal, year: c.p_year,
      file_path: c.p_file_path, created_at: c.p_created_at,
    }));
    // Passing: read but not kept, of the papers Papol still has.
    const unkeptRows: Row[] = hidePrivate ? [] : theirs.filter((c) => (c.deleted_at || !c.kept) && !c.p_deleted_at).map((c) => ({
      sha256: c.paper_sha256, title: c.p_title, authors: c.p_authors, journal: c.p_journal, year: c.p_year, since: c.deleted_at ?? c.created_at,
    }));
    // A paper in several of their projects is one paper, in all of them.
    // Listed for a project that is shown here, it came to them when the
    // first such project took it.
    const held = new Map<string, { row: Row; projects: string[]; shown: string[]; since: string | null }>();
    for (const row of heldRows ?? []) {
      const entry = held.get(row.paper_sha256 as string) ?? { row, projects: [], shown: [], since: null };
      entry.projects.push(row.project_uuid as string);
      if (row.shown) {
        entry.shown.push(row.project_uuid as string);
        if (entry.since == null || (row.added_at as string) < entry.since) entry.since = row.added_at as string;
      }
      held.set(row.paper_sha256 as string, entry);
    }
    const kept = new Set(copies.map((c) => c.paper_sha256 as string));
    const papers = new Map(paperRows.map((p) => [p.sha256, p]));
    const effort = effortRows && new Map(effortRows.map((r) => [r.subject as string, { seconds: r.seconds, last_at: r.last_at }]));
    // Passing, latest read first; one never read by when it came to be there.
    const read = new Map((effortRows ?? []).filter((r) => r.last_read_at).map((r) => [r.subject as string, r]));
    const unkept: Row[] = unkeptRows.map((m) => ({ ...m, seconds: read.get(m.sha256 as string)?.seconds ?? null, last_read_at: read.get(m.sha256 as string)?.last_read_at ?? null }));
    const passingAt = (m: Row) => String(m.last_read_at ?? m.since);
    unkept.sort((a, b) => (passingAt(a) < passingAt(b) ? 1 : passingAt(a) > passingAt(b) ? -1 : String(a.sha256) < String(b.sha256) ? -1 : 1));
    const entries = await paperListEntries(env.DB, copies.map((c) => ({ paper: papers.get(c.paper_sha256)!, copy: { ...c, is_public: Boolean(c.shelf_public) } })), hidePrivate, user);
    const owner = userPublic(user);
    return json({
      user: owner,
      papers: entries.map((p) => ({
        ...p, effort: effort?.get(p.sha256 as string) ?? null,
        // Which shelf they put it on is theirs alone: a visitor learns that
        // it is on display, not where.
        ...(hidePrivate ? { shelf_uuid: null } : {}),
        // Which of their projects hold a paper they keep; nobody else is told.
        ...(hidePrivate ? { in_my_nook: inMine.has(p.sha256 as string) } : { project_uuids: held.get(p.sha256 as string)?.projects ?? [] }),
      })),
      boards: boards.map((b) => ({
        uuid: b.uuid, revision: b.revision, user_uuid: b.user_uuid, owner, project: null, digs: {},
        shelf_uuid: hidePrivate ? null : b.shelf_uuid, can_edit: !hidePrivate, name: b.name, description: b.description,
        created_at: b.created_at, updated_at: b.updated_at, item_count: b.item_count,
        items: [], staged_items: [], papers: [], groups: [],
      })),
      stats: hidePrivate ? null : {
        papers: copies.length,
        displayed: copies.filter((c) => c.shelf_public).length,
      },
      tags: tags ?? [],
      unkept: unkept.map((m) => ({
        sha256: m.sha256, title: m.title, authors: m.authors, journal: m.journal, year: m.year,
        since: m.since,
        effort: m.seconds ? { seconds: m.seconds, last_at: m.last_read_at } : null,
      })),
      projects,
      ...(hidePrivate ? {} : {
        // Whether their shelves may ask for the reading aids of what is
        // put on them, and the papers that wait for this browser to send
        // their text (migration 0082; frontend/src/shelfAids.js).
        // A paper also waits where a project it was put in asks
        // (migration 0085), whether or not its user's shelves may.
        aids: {
          shelves_may_ask: shelvesMayAsk(env, me),
          wanted: aidsConfigured(env) ? (wantedRows ?? []).filter((w) => shelvesMayAsk(env, me) || w.by_project).map((w) => w.paper_sha256) : [],
        },
        // What the last column of their papers says, and lists them by.
        column: choiceOf(NOOK_COLUMN, columnRows?.[0]?.value),
        project_invitations: invitations,
        // The papers they do not keep of the projects they chose to have
        // listed here, and those projects' boards: on no shelf, each
        // saying its projects.
        project_papers: [...held.entries()].filter(([sha256, entry]) => entry.shown.length > 0 && !kept.has(sha256)).map(([sha256, { row, shown, since }]) => ({
          sha256, title: row.title, authors: row.authors, journal: row.journal, year: row.year,
          added_at: since, project_uuids: shown, effort: effort?.get(sha256) ?? null,
        })),
        project_boards: (heldBoards ?? []).map((b) => ({
          uuid: b.uuid, name: b.name, item_count: b.item_count, updated_at: b.updated_at, project_uuid: b.project_uuid,
        })),
      }),
      // Their shelves, and what is on which, are theirs alone.
      shelves: (hidePrivate ? [] : shelves).map((s) => ({
        uuid: s.uuid, name: s.name, color: s.color, is_public: Boolean(s.is_public),
        is_default: Boolean(s.is_default), position: s.position, paper_count: s.paper_count, board_count: s.board_count,
        aids_auto: Boolean(s.aids_auto),
      })),
    });
  });

  // Every paper, newest first, one row per paper. Nothing is filtered
  // out: no user's shelf decides what Papol holds. What display governs is
  // the row of users shown against a paper. Nothing shows this list; a
  // folder's review asks it which PDFs Papol already has.
  router.on("GET", "/api/papers", async ({ request, env }) => {
    await currentUser(request, env);
    const papers = await all<Row>(env.DB, "SELECT * FROM papers ORDER BY created_at DESC, sha256");
    return json(await paperListEntries(env.DB, papers.map((paper) => ({ paper })), true));
  });

  // ---------------------------------------------------------------- tags

  router.on("POST", "/api/tags", async ({ request, env }) => {
    const user = await currentUser(request, env);
    const data = await readJson<Row>(request);
    const check = validate.checking();
    const given = check.string("name", data.name, { min: 1, max: limits.text.tag_name });
    check.done();
    const name = tidy(given!);
    if (!name) refuse(400, "Tag name cannot be empty");
    const existing = await one<{ uuid: string; name: string }>(env.DB, "SELECT uuid, name FROM tags WHERE user_uuid = ? AND lower(name) = lower(?)", user.uuid, name);
    if (existing) return json(existing);
    const at = now();
    const tag = { uuid: newUuid(), user_uuid: user.uuid, name, created_at: at, updated_at: at, revision: 0, deleted_at: null };
    await batch(env.DB, await writeSynced(env.DB, "tags", tag, user.uuid, true));
    return json({ uuid: tag.uuid, name: tag.name });
  });

  // Most recently used first: when the tag last went onto a paper (a link
  // put back counts from then), or when it was made if never since; ties
  // and the never-used by name.
  router.on("GET", "/api/tags", async ({ request, env }) => {
    const user = await currentUser(request, env);
    return json(await all(env.DB, `SELECT uuid, name FROM tags WHERE user_uuid = ? AND deleted_at IS NULL
      ORDER BY ${TAG_LAST_USED} DESC, lower(name), uuid`, user.uuid));
  });

  router.on("DELETE", "/api/tags/:uuid", async ({ request, env, params }) => {
    const user = await currentUser(request, env);
    const tag = await one<Row>(env.DB, "SELECT * FROM tags WHERE uuid = ? AND user_uuid = ?", params.uuid, user.uuid);
    if (!tag) refuse(404, "Tag not found");
    const at = now();
    const statements: D1PreparedStatement[] = [];
    for (const link of await all<Row>(env.DB, "SELECT * FROM copy_tags WHERE tag_uuid = ? AND deleted_at IS NULL", tag.uuid)) {
      link.deleted_at = at;
      statements.push(...await writeSynced(env.DB, "copy_tags", link, user.uuid, false));
    }
    tag.deleted_at = at;
    statements.push(...await writeSynced(env.DB, "tags", tag, user.uuid, false));
    await batch(env.DB, statements);
    return new Response(null, { status: 204 });
  });

  // ------------------------------------------------------------- shelves

  router.on("GET", "/api/shelves", async ({ request, env }) => {
    const user = await currentUser(request, env);
    return json(await Promise.all((await liveShelves(env, user.uuid)).map((s) => shelfOut(env, s))));
  });

  router.on("POST", "/api/shelves", async ({ request, env }) => {
    const user = await currentUser(request, env);
    const data = await readJson<Row>(request);
    const check = validate.checking();
    const given = check.string("name", data.name, { min: 1, max: limits.text.shelf_name });
    const color = check.string("color", data.color, { pattern: validate.COLOR });
    const isPublic = check.boolean("is_public", data.is_public ?? false)!;
    check.done();
    const shelves = await liveShelves(env, user.uuid);
    if (shelves.length >= limits.counts.shelves_per_nook) refuse(400, `A nook can have at most ${limits.counts.shelves_per_nook} shelves`);
    const name = tidy(given!);
    if (shelves.some((s) => s.name.toLowerCase() === name.toLowerCase())) refuse(400, "You already have a shelf with that name");
    const at = now();
    const shelf: Shelf = {
      uuid: newUuid(), user_uuid: user.uuid, name, color: color!.toLowerCase(), is_public: isPublic ? 1 : 0,
      is_default: 0, position: shelves.length, created_at: at, updated_at: at, revision: 0, deleted_at: null,
    };
    await batch(env.DB, await writeSynced(env.DB, "shelves", shelf, user.uuid, true));
    return json(await shelfOut(env, shelf));
  });

  router.on("PUT", "/api/shelves/:uuid", async ({ request, env, params }) => {
    const user = await currentUser(request, env);
    const shelf = await ownShelf(env, params.uuid, user);
    const data = await readJson<Row>(request);
    const check = validate.checking();
    const others = (await liveShelves(env, user.uuid)).filter((s) => s.uuid !== shelf.uuid);
    if (data.name !== undefined) {
      const name = tidy(check.string("name", data.name, { min: 1, max: limits.text.shelf_name }) ?? "");
      check.done();
      if (!name) refuse(400, "Shelf name cannot be empty");
      if (others.some((s) => s.name.toLowerCase() === name.toLowerCase())) refuse(400, "You already have a shelf with that name");
      shelf.name = name;
    }
    if (data.color !== undefined) shelf.color = check.string("color", data.color, { pattern: validate.COLOR })!.toLowerCase();
    check.done();
    const statements: D1PreparedStatement[] = [];
    if (data.is_public !== undefined && Boolean(data.is_public) !== Boolean(shelf.is_public)) {
      // Every copy on the shelf moves with it: none was holding a
      // visibility of its own to update.
      shelf.is_public = data.is_public ? 1 : 0;
    }
    // Whether the shelf asks for the aids of what is put on it: its
    // user's to say while they are someone who has aids prepared, and
    // anyone's to take back.
    if (data.aids_auto !== undefined) {
      const asks = check.boolean("aids_auto", data.aids_auto);
      check.done();
      if (asks && !shelvesMayAsk(env, user)) refuse(403, "Reading aids are prepared for the readers Papol's admin has chosen");
      statements.push(asks
        ? statement(env.DB, "INSERT OR IGNORE INTO shelf_aids (shelf_uuid, user_uuid, created_at) VALUES (?, ?, ?)", shelf.uuid, user.uuid, now())
        : statement(env.DB, "DELETE FROM shelf_aids WHERE shelf_uuid = ?", shelf.uuid));
    }
    if (data.is_default) {
      for (const other of others.filter((s) => s.is_default)) {
        other.is_default = 0;
        statements.push(...await writeSynced(env.DB, "shelves", other, user.uuid, false));
      }
      shelf.is_default = 1;
    }
    statements.push(...await writeSynced(env.DB, "shelves", shelf, user.uuid, false));
    await batch(env.DB, statements);
    return json(await shelfOut(env, shelf));
  });

  router.on("DELETE", "/api/shelves/:uuid", async ({ request, env, params }) => {
    const user = await currentUser(request, env);
    const shelf = await ownShelf(env, params.uuid, user);
    const remaining = (await liveShelves(env, user.uuid)).filter((s) => s.uuid !== shelf.uuid);
    if (!remaining.length) refuse(400, "A nook must have at least one shelf");
    const destination = remaining.find((s) => s.is_default) ?? remaining[0];
    const copies = await all<Row>(env.DB, "SELECT * FROM copies WHERE shelf_uuid = ? AND deleted_at IS NULL", shelf.uuid);
    const statements: D1PreparedStatement[] = [];
    for (const copy of copies) {
      copy.shelf_uuid = destination.uuid;
      statements.push(...await writeSynced(env.DB, "copies", copy, user.uuid, false));
    }
    for (const board of await all<Row>(env.DB, "SELECT * FROM boards WHERE shelf_uuid = ? AND deleted_at IS NULL", shelf.uuid)) {
      board.shelf_uuid = destination.uuid;
      statements.push(...await writeSynced(env.DB, "boards", board, user.uuid, false));
    }
    if (shelf.is_default) {
      destination.is_default = 1;
      statements.push(...await writeSynced(env.DB, "shelves", destination, user.uuid, false));
    }
    shelf.deleted_at = now();
    statements.push(statement(env.DB, "DELETE FROM shelf_aids WHERE shelf_uuid = ?", shelf.uuid));
    statements.push(...await writeSynced(env.DB, "shelves", shelf, user.uuid, false));
    await batch(env.DB, statements);
    return new Response(null, { status: 204 });
  });
}
