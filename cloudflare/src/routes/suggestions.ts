// People to ask, and projects to join: whom and what Papol suggests a
// user in the Lounge.
//
// In the Lounge anyone may be suggested: a handful of users drawn by lot,
// so the room has someone to ask from a user's first visit. The lot is
// weighted: a friend of a friend, or someone in a project with the user,
// is likelier to come up than a stranger, though a stranger still may.
// It is drawn afresh each time it is asked, so somebody else may stand
// there at the next visit. What two users share is said beside a name where there is
// any: a project both are in, and friends they have in common.
// Of the friends in common only how many is said, never who: nobody is
// shown another user's friends (routes/friends.ts), and a count gives
// away the least of them that a suggestion can.
//
// Nobody is suggested who turned being found off, who is a friend
// already, between whom and the user any request stands or once stood
// (asked, declined or taken back), or whom the user said Not interested
// to. So someone asked from the Lounge leaves it at once, as someone sent
// away does, and the next draw fills their place. A suggestion is not kept;
// friend_suggestions keeps only that no (and, in `mailed_at`, whom an
// email named while Papol sent one of suggestions).

import { currentUser } from "../auth";
import { all, now, one, statement, type Row } from "../db";
import { json, refuse, type Router } from "../http";
import { userPublic } from "./boards";
import { friendsOf, PERSON } from "./friends";

// How many people the Lounge is handed at once.
const SHOWN = 6;
// How many of the projects two users share a suggestion names; the count
// says the rest.
const NAMED = 2;
// The lot's weights. A stranger weighs STRANGER; friends in common add
// MUTUAL_FIRST for the first and MUTUAL_MORE for each after, up to
// MUTUAL_COUNTED of them; a shared project adds SHARED_PROJECT.
const STRANGER = 5;
const MUTUAL_FIRST = 4;
const MUTUAL_MORE = 2;
const MUTUAL_COUNTED = 3;
const SHARED_PROJECT = 4;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface Suggestion {
  user: ReturnType<typeof userPublic>;
  // The projects both are in: how many, and the first few by name.
  project_count: number;
  projects: { uuid: string; name: string }[];
  // How many friends both have. Who they are is not said.
  mutual_count: number;
}

// How much likelier than a stranger someone is to be drawn.
export function weightOf(mutualCount: number, projectCount: number): number {
  const mutual = Math.min(mutualCount, MUTUAL_COUNTED);
  return STRANGER + (mutual > 0 ? MUTUAL_FIRST + (mutual - 1) * MUTUAL_MORE : 0) + (projectCount > 0 ? SHARED_PROJECT : 0);
}

// A number in (0, 1) read off a string, the same for the same string and
// spread evenly over different ones (cyrb53).
function unit(text: string): number {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0) + 0.5) / 9007199254740992;
}

// A user's place in one draw, named by its seed: the lower, the sooner
// drawn. Each is given a lot of their own, stretched by their weight
// (weighted sampling without replacement, after Efraimidis and Spirakis).
export function lotOf(seed: string, themUuid: string, weight: number): number {
  return -Math.log(unit(`${seed}:${themUuid}`)) / weight;
}

// The people suggested to a user. `anyone` is the Lounge's: users drawn
// by weighted lot, whatever they share. Every
// call is a draw of its own unless a `seed` is given, which names one.
// Without it they are those who share something, the likeliest first: a
// shared project counts for more than a friend in common.
export async function suggestionsFor(env: Env, userUuid: string, { limit = SHOWN, anyone = false, seed = crypto.randomUUID() } = {}): Promise<Suggestion[]> {
  let people = await all<Row>(env.DB,
    `WITH mine(uuid) AS ${friendsOf("?1")}, friend_hits AS (
       SELECT CASE WHEN f.asker_uuid = mine.uuid THEN f.asked_uuid ELSE f.asker_uuid END AS user_uuid, count(DISTINCT mine.uuid) AS n
       FROM mine JOIN friendships f ON f.state = 'friends' AND (f.asker_uuid = mine.uuid OR f.asked_uuid = mine.uuid)
       JOIN users via ON via.uuid = mine.uuid AND via.deleted_at IS NULL
       GROUP BY 1
     ), project_hits AS (
       SELECT o.user_uuid, count(DISTINCT o.project_uuid) AS n FROM project_members m
       JOIN projects pr ON pr.uuid = m.project_uuid AND pr.deleted_at IS NULL
       JOIN project_members o ON o.project_uuid = m.project_uuid AND o.user_uuid != ?1
       WHERE m.user_uuid = ?1 GROUP BY o.user_uuid
     )
     SELECT ${PERSON}, coalesce(fh.n, 0) AS mutual_count, coalesce(jh.n, 0) AS project_count
     FROM users u LEFT JOIN friend_hits fh ON fh.user_uuid = u.uuid LEFT JOIN project_hits jh ON jh.user_uuid = u.uuid
     WHERE u.deleted_at IS NULL AND u.findable = 1 AND u.uuid != ?1${anyone ? "" : " AND (fh.n > 0 OR jh.n > 0)"}
       AND NOT EXISTS (SELECT 1 FROM friendships f
         WHERE (f.asker_uuid = ?1 AND f.asked_uuid = u.uuid) OR (f.asker_uuid = u.uuid AND f.asked_uuid = ?1))
       AND NOT EXISTS (SELECT 1 FROM friend_suggestions fs
         WHERE fs.user_uuid = ?1 AND fs.suggested_uuid = u.uuid AND fs.hidden_at IS NOT NULL)
     ORDER BY 3 * coalesce(jh.n, 0) + coalesce(fh.n, 0) DESC, lower(u.display_name), u.uuid LIMIT ?2`,
    userUuid, anyone ? -1 : limit);
  if (anyone) {
    // Everyone who may be suggested is read, and the few drawn here:
    // SQLite's random() cannot be weighted without a logarithm.
    const lot = new Map(people.map((them) => [them.uuid, lotOf(seed, String(them.uuid), weightOf(Number(them.mutual_count), Number(them.project_count)))]));
    people = people.sort((x, y) => lot.get(x.uuid)! - lot.get(y.uuid)!).slice(0, limit);
  }
  if (!people.length) return [];

  // The projects each shares with the user, by name, in one round trip.
  const shared = (await env.DB.batch<Row>(people.map((them) => statement(env.DB,
    `SELECT pr.uuid, pr.name FROM projects pr
     JOIN project_members a ON a.project_uuid = pr.uuid AND a.user_uuid = ?1
     JOIN project_members b ON b.project_uuid = pr.uuid AND b.user_uuid = ?2
     WHERE pr.deleted_at IS NULL ORDER BY lower(pr.name), pr.uuid LIMIT ${NAMED}`, userUuid, them.uuid)))).map((r) => r.results);

  return people.map((them, i) => ({
    user: userPublic(them),
    project_count: Number(them.project_count),
    projects: shared[i].map((p) => ({ uuid: String(p.uuid), name: String(p.name) })),
    mutual_count: Number(them.mutual_count),
  }));
}

// A project Papol suggests a user join.
export interface ProjectSuggestion {
  uuid: string;
  name: string;
  description: string | null;
  member_count: number;
}

// The projects suggested to a user: those marked to be (`suggested`,
// migration 0088), by name. Never a private one, nor one they are in, one they asked to
// join (answered or not), one whose keeper's invitation waits for their
// answer, or one they said Not interested to. So a project asked from
// the Lounge is not there at the next visit.
export async function projectSuggestionsFor(env: Env, userUuid: string): Promise<ProjectSuggestion[]> {
  const projects = await all<Row>(env.DB,
    `SELECT pr.uuid, pr.name, pr.description, (SELECT count(*) FROM project_members x WHERE x.project_uuid = pr.uuid) AS member_count
     FROM projects pr
     WHERE pr.deleted_at IS NULL AND pr.suggested = 1 AND pr.is_private = 0
       AND NOT EXISTS (SELECT 1 FROM project_members m WHERE m.project_uuid = pr.uuid AND m.user_uuid = ?1)
       AND NOT EXISTS (SELECT 1 FROM project_asks a WHERE a.project_uuid = pr.uuid AND a.user_uuid = ?1)
       AND NOT EXISTS (SELECT 1 FROM project_invitations i WHERE i.project_uuid = pr.uuid AND i.user_uuid = ?1 AND i.declined_at IS NULL AND i.withdrawn_at IS NULL)
       AND NOT EXISTS (SELECT 1 FROM project_suggestions ps WHERE ps.user_uuid = ?1 AND ps.project_uuid = pr.uuid)
     ORDER BY lower(pr.name), pr.uuid`, userUuid);
  return projects.map((p) => ({ uuid: String(p.uuid), name: String(p.name), description: p.description ? String(p.description) : null, member_count: Number(p.member_count) }));
}

export function suggestionRoutes(router: Router) {
  router.on("GET", "/api/project-suggestions", async ({ request, env }) => {
    const me = await currentUser(request, env);
    return json(await projectSuggestionsFor(env, me.uuid));
  });

  // Not interested: the project is not suggested to this user again.
  // Nobody is told, and its door still opens and can be asked at.
  router.on("DELETE", "/api/project-suggestions/:uuid", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const project = UUID.test(params.uuid) ? params.uuid.toLowerCase() : refuse(404, "Project not found");
    if (!(await one(env.DB, "SELECT 1 FROM projects WHERE uuid = ? AND deleted_at IS NULL", project))) refuse(404, "Project not found");
    await statement(env.DB,
      "INSERT INTO project_suggestions (user_uuid, project_uuid, hidden_at) VALUES (?, ?, ?) ON CONFLICT (user_uuid, project_uuid) DO NOTHING", me.uuid, project, now()).run();
    return json(await projectSuggestionsFor(env, me.uuid));
  });

  router.on("GET", "/api/friends/suggestions", async ({ request, env }) => {
    const me = await currentUser(request, env);
    return json(await suggestionsFor(env, me.uuid, { anyone: true }));
  });

  // Not interested: they are not suggested to this user again. Nobody is told, and they can still be found and asked.
  router.on("DELETE", "/api/friends/suggestions/:uuid", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const them = UUID.test(params.uuid) ? params.uuid.toLowerCase() : refuse(404, "User not found");
    if (them === me.uuid || !(await one(env.DB, "SELECT 1 FROM users WHERE uuid = ? AND deleted_at IS NULL", them))) refuse(404, "User not found");
    await statement(env.DB,
      `INSERT INTO friend_suggestions (user_uuid, suggested_uuid, hidden_at) VALUES (?1, ?2, ?3)
       ON CONFLICT (user_uuid, suggested_uuid) DO UPDATE SET hidden_at = coalesce(hidden_at, ?3)`, me.uuid, them, now()).run();
    return json(await suggestionsFor(env, me.uuid, { anyone: true }));
  });
}
