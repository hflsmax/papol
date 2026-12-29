// The Lounge: what a user's friends keep and what they make of it, a
// paper to a row.
//
// Nothing is kept for it. The room is read off what is already there: a
// copy put on a public shelf, a dig on such a paper and the posts in it, a board, a project
// joined, a friendship made. So nothing private can make news, and taking
// something private again takes its line out: every line is asked of the
// same shelf and the same field that shows it anywhere else.
//
// The room is made from the reader's friends and, on the page, the reader
// themselves: their own lines are what their friends see of them, by the
// same rules, and are never news. Nobody else is in it. What a
// friend reads, and for how long, is never in it. It holds one month; the page shows it a part at a time.
//
// One thing is kept for it: a thread (routes/threads.ts), something a
// friend, or the reader, sent here from a paper for the others to reply
// to. The reader's own threads are in their room, so they read the replies.

import { currentUser, type User } from "../auth";
import { all, allIn, one, statement, type Row } from "../db";
import { json, type Router } from "../http";
import { userPublic } from "./boards";
import { friendsOf, friendSees, friendsSeeOf, PERSON, userLiteral } from "./friends";
import { excerpt, invitationsFor, onPublicShelf, projectsInLounge, toldTo } from "./projects";
import { paperFileUrl } from "../files";
import { seesThread, threadRows } from "./threads";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const DAY = 24 * 60 * 60 * 1000;
// How far back the room goes: a month.
const DAYS = 30;

interface Line {
  user: unknown;
  did: "added" | "dug" | "posted";
  at: string;
  words?: string | null;
  dig?: { uuid: string; page: number | null; on: string | null; owner: unknown; post_count?: number; involved?: boolean };
}

const PUBLIC_SHELF = "JOIN shelves s ON s.uuid = c.shelf_uuid AND s.is_public = 1 AND s.deleted_at IS NULL";

// Whether anything in the room waits for this user: someone who asked
// to be friends and has no answer yet, for as long as they have none,
// or something a friend did since the room was last opened. The Inbox
// says a request too; the room is where its card is, and the dot is
// what brings the asked one to it.
async function hasNews(env: Env, me: User): Promise<{ news: boolean }> {
  if (await one(env.DB, `SELECT 1 FROM friendships f JOIN users u ON u.uuid = f.asker_uuid AND u.deleted_at IS NULL
    WHERE f.asked_uuid = ? AND f.state = 'asked' LIMIT 1`, me.uuid)) return { news: true };
  // A project's invitation that waits for my answer is answered there too.
  if (await one(env.DB, `SELECT 1 FROM project_invitations i JOIN projects p ON p.uuid = i.project_uuid AND p.deleted_at IS NULL
    WHERE i.user_uuid = ? AND i.declined_at IS NULL AND i.withdrawn_at IS NULL LIMIT 1`, me.uuid)) return { news: true };
  // Asked of the rows themselves, so the dot is lit exactly when a row
  // in the room wears one.
  return { news: (await latest(env, me)).rows.some((row) => row.is_new) };
}

// Whether a line of a paper's row is news to its reader, said by the dot
// and by the Lounge's email (jobs/lounge.ts): a paper a friend added. A
// dig is not: it is in the room for whoever comes to read it, and brings
// nobody there. A post in a dig is news only
// to someone in that dig (its writer, or whoever posted or set an emoji
// in it), to whom it is a reply.
export function isNews(line: { did: string; dig?: { involved?: boolean } }): boolean {
  if (line.did === "dug") return false;
  if (line.did === "posted") return Boolean(line.dig?.involved);
  return true;
}

// The room's rows, newest first. A row is new when a friend did something
// in it after `seen`: the reader's last visit (all of it, to one who has
// never opened the room), or whatever time the caller counts news from
// (the email of the Lounge, jobs/lounge.ts).
// With `own`, what the reader did themselves is in the rows too, as their
// friends see it; it never makes a row new.
export async function latest(env: Env, me: User, seen: string = me.room_seen_at as string | null ?? "", own = false, thread?: string) {
  const mine = userLiteral(me.uuid);
  const friends = friendsOf(mine);
  const people = own ? `(SELECT ${mine} UNION SELECT * FROM ${friends})` : friends;
  const theirs = (user: unknown) => (user as { uuid: string }).uuid !== me.uuid;
  const since = new Date(Date.now() - DAYS * DAY).toISOString();
  // A dig is in the room only while its paper is on a public shelf of its
  // writer's. One on a paper they do not keep is read on the paper by a
  // friend who opens it (friendSees), and is not put before anyone here,
  // but for a post in it, before whoever is in that dig: a reply to them
  // is theirs to read wherever the paper is kept. What the reader posted
  // themselves is no reply to them, and is in the room only as their
  // friends see it.
  const shelved = onPublicShelf("d.user_uuid", "d.paper_sha256");
  const involved = `(d.user_uuid = ${mine} OR EXISTS (SELECT 1 FROM dig_posts x WHERE x.dig_uuid = d.uuid AND x.user_uuid = ${mine})
    OR EXISTS (SELECT 1 FROM dig_reactions x WHERE x.dig_uuid = d.uuid AND x.user_uuid = ${mine}))`;
  const digOn = "d.uuid AS dig_uuid, d.user_uuid AS owner_uuid, d.paper_sha256, d.created_at AS dug_at, d.text, an.page AS on_page, an.kind AS on_kind";

  const [added, dug, posted, boards, joined] = (await env.DB.batch<Row>([
    // A paper put on a public shelf.
    statement(env.DB,
      `SELECT c.*, ${PERSON} FROM copies c ${PUBLIC_SHELF} JOIN users u ON u.uuid = c.user_uuid
       WHERE c.deleted_at IS NULL AND c.created_at > ? AND c.user_uuid IN ${people}`, since),
    // A friend's dig.
    statement(env.DB,
      `SELECT ${digOn}, (SELECT count(*) FROM dig_posts dp WHERE dp.dig_uuid = d.uuid) AS post_count, ${PERSON}
       FROM digs d LEFT JOIN annotations an ON an.uuid = d.annotation_uuid JOIN users u ON u.uuid = d.user_uuid
       WHERE d.created_at > ? AND ${shelved} AND (${friendSees(mine)}${own ? ` OR ${friendsSeeOf(mine)}` : ""})`, since),
    // A post in a dig the reader can see, a friend's or their own.
    statement(env.DB,
      `SELECT ${digOn}, dp.body, dp.created_at AS posted_at,
              ${involved} AS involved, ${PERSON}
       FROM dig_posts dp JOIN digs d ON d.uuid = dp.dig_uuid LEFT JOIN annotations an ON an.uuid = d.annotation_uuid JOIN users u ON u.uuid = dp.user_uuid
       WHERE dp.created_at > ?${own ? "" : ` AND dp.user_uuid != ${mine}`} AND d.project_uuid IS NULL AND d.paper_sha256 IS NOT NULL AND (${shelved} OR (${involved} AND dp.user_uuid != ${mine})) AND (d.user_uuid = ${mine} OR ${friendSees(mine)})
       ORDER BY dp.created_at`, since),
    // A board put on a public shelf.
    statement(env.DB,
      `SELECT b.uuid AS board_uuid, b.name, b.description, b.created_at AS made_at, b.updated_at AS edited_at,
              (SELECT count(*) FROM board_items i WHERE i.board_uuid = b.uuid AND i.deleted_at IS NULL AND NOT i.staged) AS item_count, ${PERSON}
       FROM boards b JOIN shelves s ON s.uuid = b.shelf_uuid AND s.is_public = 1 AND s.deleted_at IS NULL JOIN users u ON u.uuid = b.user_uuid
       WHERE b.deleted_at IS NULL AND b.created_at > ? AND b.user_uuid IN ${people} AND b.uuid NOT IN (SELECT board_uuid FROM project_boards)`, since),
    // A project started or joined: a private one is news only to someone
    // it is told to.
    statement(env.DB,
      `SELECT pr.uuid AS project_uuid, pr.name, pr.description, pr.created_at AS started_at, m.joined_at, m.is_keeper,
              EXISTS (SELECT 1 FROM project_members x WHERE x.project_uuid = pr.uuid AND x.user_uuid = ${mine}) AS is_member,
              EXISTS (SELECT 1 FROM project_asks x WHERE x.project_uuid = pr.uuid AND x.user_uuid = ${mine}) AS asked, ${PERSON}
       FROM project_members m JOIN projects pr ON pr.uuid = m.project_uuid AND pr.deleted_at IS NULL JOIN users u ON u.uuid = m.user_uuid
       WHERE m.joined_at > ? AND m.user_uuid IN ${people} AND ${toldTo("pr", mine)} ORDER BY m.joined_at`, since),
  ])).map((r) => r.results);

  const lines = new Map<string, Line[]>();
  const say = (digest: unknown, line: Line) => lines.set(String(digest), [...(lines.get(String(digest)) ?? []), line]);
  const who = (row: Row) => userPublic(row);
  // Adding says only that: why the paper matters to them is for their projects.
  for (const c of added) {
    say(c.paper_sha256, { user: userPublic({ ...c, uuid: c.user_uuid }), did: "added", at: c.created_at as string, words: null });
  }
  const owners = new Map<string, unknown>();
  for (const d of dug) {
    owners.set(String(d.owner_uuid), who(d));
    say(d.paper_sha256, {
      user: who(d), did: "dug", at: d.dug_at as string, words: excerpt(String(d.text)),
      dig: { uuid: String(d.dig_uuid), page: d.on_page as number | null, on: d.on_kind as string | null, owner: who(d), post_count: Number(d.post_count) },
    });
  }
  // The latest post of each writer in each dig.
  const lastPost = new Map<string, Row>();
  for (const p of posted) lastPost.set(`${p.dig_uuid}:${p.uuid}`, p);
  const ownerRows = await ownersOf(env, [...new Set([...lastPost.values()].map((p) => String(p.owner_uuid)))].filter((uuid) => !owners.has(uuid)));
  for (const [uuid, owner] of ownerRows) owners.set(uuid, owner);
  for (const p of lastPost.values()) {
    say(p.paper_sha256, {
      user: who(p), did: "posted", at: p.posted_at as string, words: excerpt(String(p.body)),
      dig: { uuid: String(p.dig_uuid), page: p.on_page as number | null, on: p.on_kind as string | null, owner: owners.get(String(p.owner_uuid)) ?? null, involved: Boolean(p.involved) },
    });
  }

  const digests = [...lines.keys()];
  const [papers, kept, fond] = await Promise.all([
    allIn<Row>(env.DB, digests, (marks) => `SELECT sha256, title, authors, journal, year, file_path FROM papers WHERE deleted_at IS NULL AND sha256 IN (${marks})`),
    allIn<Row>(env.DB, digests, (marks) => `SELECT paper_sha256 FROM copies WHERE user_uuid = ? AND deleted_at IS NULL AND kept AND paper_sha256 IN (${marks})`, (part) => [me.uuid, ...part]),
    // How fond the reader and their friends are of each paper, where they
    // said so in the open and keep it on a public shelf.
    allIn<Row>(env.DB, digests,
      (marks) => `SELECT c.paper_sha256, c.rating_liking, ${PERSON} FROM copies c ${PUBLIC_SHELF} JOIN users u ON u.uuid = c.user_uuid
       WHERE c.deleted_at IS NULL AND c.kept AND c.rating_liking IS NOT NULL
         AND c.user_uuid IN (SELECT ${mine} UNION SELECT * FROM ${friends}) AND c.paper_sha256 IN (${marks})
       ORDER BY c.created_at, c.uuid`),
  ]);
  const fondOf = new Map<string, { user: unknown; fondness: number }[]>();
  for (const f of fond) fondOf.set(f.paper_sha256 as string, [...(fondOf.get(f.paper_sha256 as string) ?? []), { user: who(f), fondness: f.rating_liking as number }]);
  // With where its file is: a dig on a clip or on ink shows that piece of
  // the page under the paper's row once it is unfolded.
  const paperOf = new Map(papers.map((p) => [p.sha256 as string, { ...p, file_url: paperFileUrl(p.file_path as string) }]));
  const inNook = new Set(kept.map((k) => k.paper_sha256 as string));

  type Out = { kind: string; key: string; at: string; is_new: boolean } & Row;
  const rows: Out[] = [];

  for (const [digest, said] of lines) {
    if (!paperOf.has(digest)) continue;
    said.sort((a, b) => b.at.localeCompare(a.at));
    rows.push({ kind: "paper", key: digest, at: said[0].at, is_new: said.some((line) => theirs(line.user) && line.at > seen && isNews(line)), paper: paperOf.get(digest), in_my_nook: inNook.has(digest), fondness: fondOf.get(digest) ?? [], lines: said });
  }
  for (const b of boards) {
    rows.push({
      kind: "board", key: `board:${b.board_uuid}`, at: b.made_at as string, is_new: b.uuid !== me.uuid && (b.made_at as string) > seen,
      board: { uuid: b.board_uuid, name: b.name, description: b.description, item_count: b.item_count, updated_at: b.edited_at }, user: who(b),
    });
  }
  // A project is one row however many of the people in view joined it.
  const projects = new Map<string, Out>();
  for (const j of joined) {
    const row = projects.get(String(j.project_uuid)) ?? {
      kind: "project", key: `project:${j.project_uuid}`, at: j.joined_at as string, is_new: false,
      project: { uuid: j.project_uuid, name: j.name, description: j.description, is_member: Boolean(j.is_member), asked: Boolean(j.asked) },
      lines: [] as { user: unknown; did: string; at: string }[],
    };
    // Whoever was there when it began started it; the rest joined.
    (row.lines as { user: unknown; did: string; at: string }[]).push({ user: who(j), did: j.joined_at === j.started_at ? "started" : "joined", at: j.joined_at as string });
    if ((j.joined_at as string) > row.at) row.at = j.joined_at as string;
    if (j.uuid !== me.uuid && (j.joined_at as string) > seen) row.is_new = true;
    projects.set(String(j.project_uuid), row);
  }
  rows.push(...projects.values());
  // What was sent to the Lounge from a paper, and the replies under it.
  rows.push(...await threadRows(env, me, since, seen, undefined, undefined, thread));

  rows.sort((a, b) => b.at.localeCompare(a.at) || a.key.localeCompare(b.key));
  return { rows, since };
}

async function ownersOf(env: Env, uuids: string[]): Promise<Map<string, unknown>> {
  if (!uuids.length) return new Map();
  const rows = await allIn<Row>(env.DB, uuids, (marks) => `SELECT ${PERSON} FROM users u WHERE u.uuid IN (${marks})`);
  return new Map(rows.map((u) => [u.uuid as string, userPublic(u)]));
}

export function roomRoutes(router: Router) {
  // The room: its rows, newest first.
  // It is made from the user's friends and the user themselves.
  router.on("GET", "/api/room", async ({ request, env }) => {
    const me = await currentUser(request, env);
    const mine = userLiteral(me.uuid);
    // A thread come to by its address (`thread`) has its row whatever its
    // age; one of a project's is not the Lounge's, and the answer says
    // whose it is so the page can lead there.
    const given = new URL(request.url).searchParams.get("thread")?.toLowerCase();
    const thread = given && UUID.test(given) ? given : undefined;
    // The three are asked for together: none waits on another.
    const [counted, feed, projects, elsewhere, invitations] = await Promise.all([
      statement(env.DB, `SELECT count(*) AS n FROM ${friendsOf(mine)}`).first<{ n: number }>(),
      latest(env, me, undefined, true, thread),
      // And the projects the member asked to read here too, whole: their
      // rows are composed by the page, as in the project's own lounge.
      projectsInLounge(env, me),
      thread ? one<{ project_uuid: string | null }>(env.DB, `SELECT t.project_uuid FROM threads t WHERE t.uuid = ? AND ${seesThread(mine)}`, thread) : null,
      // The projects a keeper invited them to, which wait for their answer
      // beside whoever asked to be friends.
      invitationsFor(env, me),
    ]);
    return json({ friend_count: counted?.n ?? 0, seen_at: me.room_seen_at ?? null, ...feed, projects, project_invitations: invitations, ...(thread ? { thread_project: elsewhere?.project_uuid ?? null } : {}) });
  });

  // The room was opened: what is in it now is no longer new.
  router.on("POST", "/api/room/seen", async ({ request, env }) => {
    const me = await currentUser(request, env);
    await statement(env.DB, "UPDATE users SET room_seen_at = ? WHERE uuid = ?", new Date().toISOString(), me.uuid).run();
    return new Response(null, { status: 204 });
  });

  // Whether the bar's link to the room wears the dot.
  router.on("GET", "/api/room/news", async ({ request, env }) => {
    return json(await hasNews(env, await currentUser(request, env)));
  });
}
