// Projects: where work on a question happens, by one person or several.
//
// A project holds papers, not copies, and its members, one of whom keeps
// it. Every signed-in user can see that a project exists, what it is
// called and who is in it, keepers marked, so they know whom to ask; only
// members can open it, and joining is by invitation alone: a keeper
// invites someone by name, who answers in their inbox, or hands out the
// project's link. Nobody is put into a project. Joining is trust: a member sees every member's copy of the project's papers, on
// whatever shelf, with what each copy lets be seen.

import limits from "../../../config/app_limits.json";
import { currentUser, optionalUser, type User } from "../auth";
import { all, allIn, batch, insert, newUuid, now, one, statement, update, type Row } from "../db";
import { wantedByProject } from "../papers/aids";
import { paperFileUrl } from "../files";
import { json, readJson, refuse, type Router } from "../http";
import { queueEmail, siteUrl } from "../jobs/notifications";
import { wake } from "../jobs/queue";
import { annotationOut } from "../papers/detail";
import { membersCopies } from "../papers/list";
import { isShareCode, newShareCode } from "../papers/sharables";
import { notice } from "./friends";
import * as validate from "../validate";
import { boardOut, userPublic } from "./boards";
import { pinsOf } from "./digs";
import { threadRows } from "./threads";
import { writeSynced } from "../sync/write";

export interface Project extends Row {
  uuid: string;
  name: string;
  description: string | null;
  invite_code: string | null;
  // Left from when showing members' fondness was the keeper's choice: a
  // project always shows it now, and nothing reads this.
  shows_fondness: number;
  // The keeper's two choices of what the project has: its boards, and its
  // lounge. On to begin with; off, the thing is no member's to see.
  shows_boards: number;
  shows_lounge: number;
  // Whether it is told to nobody outside it (toldTo): chosen as it is
  // started, public unless said, and its keeper's to change.
  is_private: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface Member extends Row {
  uuid: string;
  project_uuid: string;
  user_uuid: string;
  is_keeper: number;
  // Whether this project reads what the member wrote on a paper they keep
  // on a private shelf (shownIn).
  shows_private_shelf: number;
  // The colour this member sees the project in, in their own nook.
  color: string;
  // Whether the project's papers and boards are listed in their nook.
  shows_in_nook: number;
  // Whether what is done in the project is listed in their own Lounge.
  shows_in_lounge: number;
  // When they said which of those three they want: empty until someone
  // who joined has answered what the project asks them on arriving.
  chose_at: string | null;
  joined_at: string;
  seen_at: string;
}

const DIGEST = /^[0-9a-f]{64}$/;

// The colours a member's projects are given as they join them, in turn:
// apart from one another and from the shelves a nook begins with.
// Migration 0068 gave the members of its day theirs from the same list.
export const PROJECT_COLORS = ["#c0623f", "#8463b8", "#2f8f86", "#c24f7a", "#4f7cc0", "#7a8a2e", "#b04a4a", "#5a5fb8"];

// The colour a project joined now is given: the first none of the user's
// projects wears, and once every one is worn, the next in turn.
export function freeColor(worn: string[]): string {
  return PROJECT_COLORS.find((color) => !worn.includes(color)) ?? PROJECT_COLORS[worn.length % PROJECT_COLORS.length];
}

// The same, said in SQL where the member is written in the statement
// that joins them: `user` is the placeholder or column naming the user.
function freeColorSql(user: string): string {
  const worn = `(SELECT mine.color FROM project_members mine JOIN projects live ON live.uuid = mine.project_uuid AND live.deleted_at IS NULL WHERE mine.user_uuid = ${user})`;
  const turn = `(SELECT count(*) FROM project_members mine JOIN projects live ON live.uuid = mine.project_uuid AND live.deleted_at IS NULL WHERE mine.user_uuid = ${user}) % ${PROJECT_COLORS.length}`;
  // D1 allows a compound SELECT only a few terms, so the palette is a
  // VALUES list, whose columns SQLite names column1 and column2.
  return `coalesce((SELECT palette.column2 FROM (VALUES ${PROJECT_COLORS.map((color, i) => `(${i}, '${color}')`).join(", ")}) palette
    WHERE palette.column2 NOT IN ${worn} ORDER BY palette.column1 LIMIT 1),
    CASE ${turn} ${PROJECT_COLORS.map((color, i) => `WHEN ${i} THEN '${color}'`).join(" ")} END)`;
}

// One space between words, none around.
function tidy(name: string): string {
  return name.split(/\s+/).filter(Boolean).join(" ");
}

function projectName(value: unknown): string {
  const check = validate.checking();
  const name = tidy(check.string("name", value, { min: 1, max: limits.text.project_name }) ?? "");
  check.done();
  return name || refuse(422, "name is required");
}

// One line, as the name is; empty is none.
function projectDescription(value: unknown): string | null {
  const check = validate.checking();
  const description = check.string("description", value, { max: limits.text.project_description, optional: true });
  check.done();
  return tidy(description ?? "") || null;
}

export async function liveProject(env: Env, uuid: string): Promise<Project> {
  const project = await one<Project>(env.DB, "SELECT * FROM projects WHERE uuid = ? AND deleted_at IS NULL", uuid);
  return project ?? refuse(404, "Project not found");
}

async function membersOf(env: Env, projectUuids: string[]): Promise<(Member & Row)[]> {
  if (!projectUuids.length) return [];
  const { results } = await membersStatement(env, projectUuids).all<Member & Row>();
  return results;
}

function membersStatement(env: Env, projectUuids: string[]) {
  return statement(env.DB,
    `SELECT m.*, u.display_name, u.affiliation, u.avatar_path, u.email, u.email_public
     FROM project_members m JOIN users u ON u.uuid = m.user_uuid
     WHERE m.project_uuid IN (${projectUuids.map(() => "?").join(",")}) ORDER BY m.joined_at, m.uuid`, ...projectUuids);
}

function memberOut(member: Member & Row) {
  const user: Row = userPublic({ ...member, uuid: member.user_uuid });
  return { user, is_keeper: Boolean(member.is_keeper), joined_at: member.joined_at };
}

// What anyone signed in sees of a project: that it exists, and who is in it.
// A visitor holding its invitation link, who is nobody yet, sees the same.
function summaryOut(project: Project, members: (Member & Row)[], me: User | null) {
  const mine = me ? members.find((m) => m.user_uuid === me.uuid) : undefined;
  return {
    uuid: project.uuid, name: project.name, created_at: project.created_at,
    members: members.map((member) => memberOut(member)), is_member: Boolean(mine), is_keeper: Boolean(mine?.is_keeper),
    // The reader's own colour for it; none for a project they are not in.
    color: mine?.color ?? null,
    // And whether they have its papers and boards listed in their nook.
    shows_in_nook: Boolean(mine?.shows_in_nook),
    // And what is done in it listed in their Lounge.
    shows_in_lounge: Boolean(mine?.shows_in_lounge),
    // What the project has, by its keeper's choice: its door says it too,
    // so a newcomer is not asked about a lounge it does not have.
    shows_boards: Boolean(project.shows_boards),
    shows_lounge: Boolean(project.shows_lounge),
    is_private: Boolean(project.is_private),
  };
}

// Whether the project `pr` is told to the user `user`, in SQL: a public
// one is to anyone; a private one only to its members, and to someone its
// keeper invited whose answer it waits for. Everything that names a
// project to someone who may not be in it asks this: Every project, a
// friend's news in the Lounge, a member's nook, what Papol suggests.
export function toldTo(pr: string, user: string): string {
  return `(${pr}.is_private = 0
    OR EXISTS (SELECT 1 FROM project_members tm WHERE tm.project_uuid = ${pr}.uuid AND tm.user_uuid = ${user})
    OR EXISTS (SELECT 1 FROM project_invitations ti WHERE ti.project_uuid = ${pr}.uuid AND ti.user_uuid = ${user} AND ti.declined_at IS NULL AND ti.withdrawn_at IS NULL))`;
}

// A project by its uuid, for someone who may not be in it: one that is
// not told to them is not found.
export async function toldProject(env: Env, uuid: string, user: User): Promise<Project> {
  const project = await one<Project>(env.DB, `SELECT pr.* FROM projects pr WHERE pr.uuid = ?1 AND pr.deleted_at IS NULL AND ${toldTo("pr", "?2")}`, uuid, user.uuid);
  return project ?? refuse(404, "Project not found");
}

export async function membership(env: Env, project: Project, user: User): Promise<Member> {
  const member = await one<Member>(env.DB, "SELECT * FROM project_members WHERE project_uuid = ? AND user_uuid = ?", project.uuid, user.uuid);
  // A project's contents are for its members; to anyone else it may as
  // well have none.
  return member ?? refuse(403, "Only members can open this project");
}

// A project and the reader's place in it, read in one trip: what nearly
// every route here begins with. Not there, it is not found; there and not
// theirs, it is for its members.
export async function memberIn(env: Env, uuid: string, user: User): Promise<{ project: Project; member: Member }> {
  const [found, placed] = await env.DB.batch<Row>([
    statement(env.DB, "SELECT * FROM projects WHERE uuid = ? AND deleted_at IS NULL", uuid),
    statement(env.DB, "SELECT * FROM project_members WHERE project_uuid = ? AND user_uuid = ?", uuid, user.uuid),
  ]);
  const project = (found.results[0] as Project | undefined) ?? refuse(404, "Project not found");
  const member = (placed.results[0] as Member | undefined) ?? refuse(403, "Only members can open this project");
  return { project, member };
}
export async function keeperIn(env: Env, uuid: string, user: User): Promise<{ project: Project; member: Member }> {
  const found = await memberIn(env, uuid, user);
  return found.member.is_keeper ? found : refuse(403, "Only a keeper can do that");
}

export async function keeping(env: Env, project: Project, user: User): Promise<Member> {
  const member = await membership(env, project, user);
  return member.is_keeper ? member : refuse(403, "Only a keeper can do that");
}

// A card someone else put on one of the project's boards since this
// member last looked, and that is on the board rather than in its tray.
const NEW_CARD = "bi.created_at > ? AND bi.added_by != <me> AND bi.deleted_at IS NULL AND NOT bi.staged";

// Whether a dig holds news for the member `m`: another's dig, or another's
// post in one, since they last looked at it. Asked before whether the dig is
// the project's to show (inProject), which costs several reads a dig, so
// that only a dig with news is put that question: a CASE asks its second
// question only where the first was answered yes, which two terms joined
// by AND do not promise.
const DIG_NEWS = `((d.created_at > coalesce(r.seen_at, m.seen_at) AND d.user_uuid != m.user_uuid)
  OR EXISTS (SELECT 1 FROM dig_posts dp WHERE dp.dig_uuid = d.uuid AND dp.created_at > coalesce(r.seen_at, m.seen_at) AND dp.user_uuid != m.user_uuid))`;

const NEW_DIG = `(CASE WHEN ${DIG_NEWS} THEN ${inProject("m.project_uuid")} ELSE 0 END)`;

// The papers, cards and digs other members added since this member last
// looked, and the threads in the project's lounge another member started
// or replied in since. Nothing on a board counts while the project's
// boards are off, nor a thread while its lounge is.
// A project's digs are found from what it holds, never by going through
// every dig there is: those written in it by its uuid, and its members'
// own digs on its papers by each paper, two lists that share no dig.
async function newCounts(env: Env, user: User): Promise<Map<string, number>> {
  const rows = await all<{ project_uuid: string; n: number }>(env.DB,
    `SELECT m.project_uuid, count(pp.uuid) AS n FROM project_members m
     JOIN project_papers pp ON pp.project_uuid = m.project_uuid AND pp.added_by != m.user_uuid
     LEFT JOIN project_member_reads r ON r.member_uuid = m.uuid AND r.item_kind = 'paper' AND r.item_uuid = pp.paper_sha256
     WHERE m.user_uuid = ? AND pp.added_at > coalesce(r.seen_at, m.seen_at) GROUP BY m.project_uuid
     UNION ALL
     SELECT m.project_uuid, count(DISTINCT d.uuid) AS n FROM project_members m
     CROSS JOIN digs d ON d.project_uuid = m.project_uuid
     LEFT JOIN project_member_reads r ON r.member_uuid = m.uuid AND r.item_kind = 'dig' AND r.item_uuid = d.uuid
     WHERE m.user_uuid = ? AND ${NEW_DIG}
     GROUP BY m.project_uuid
     UNION ALL
     SELECT m.project_uuid, count(DISTINCT d.uuid) AS n FROM project_members m
     CROSS JOIN project_papers xp ON xp.project_uuid = m.project_uuid
     CROSS JOIN digs d ON d.paper_sha256 = xp.paper_sha256 AND d.project_uuid IS NULL
     LEFT JOIN project_member_reads r ON r.member_uuid = m.uuid AND r.item_kind = 'dig' AND r.item_uuid = d.uuid
     WHERE m.user_uuid = ? AND ${NEW_DIG}
     GROUP BY m.project_uuid
     UNION ALL
     SELECT m.project_uuid, count(DISTINCT b.uuid) AS n FROM project_members m
     JOIN projects shown ON shown.uuid = m.project_uuid AND shown.shows_boards = 1
     JOIN project_boards pb ON pb.project_uuid = m.project_uuid
     JOIN boards b ON b.uuid = pb.board_uuid AND b.deleted_at IS NULL
     LEFT JOIN project_member_reads r ON r.member_uuid = m.uuid AND r.item_kind = 'board' AND r.item_uuid = b.uuid
     JOIN board_items bi ON bi.board_uuid = b.uuid AND bi.created_at > coalesce(r.seen_at, m.seen_at)
       AND bi.added_by != m.user_uuid AND bi.deleted_at IS NULL AND NOT bi.staged
     WHERE m.user_uuid = ? GROUP BY m.project_uuid
     UNION ALL
     SELECT m.project_uuid, count(DISTINCT t.uuid) AS n FROM project_members m
     JOIN projects shown ON shown.uuid = m.project_uuid AND shown.shows_lounge = 1
     JOIN threads t ON t.project_uuid = m.project_uuid
     LEFT JOIN project_member_reads r ON r.member_uuid = m.uuid AND r.item_kind = 'thread' AND r.item_uuid = t.uuid
     WHERE m.user_uuid = ? AND ((t.created_at > coalesce(r.seen_at, m.seen_at) AND t.user_uuid != m.user_uuid)
       OR EXISTS (SELECT 1 FROM thread_replies tr WHERE tr.thread_uuid = t.uuid AND tr.created_at > coalesce(r.seen_at, m.seen_at) AND tr.user_uuid != m.user_uuid))
     GROUP BY m.project_uuid
     `, user.uuid, user.uuid, user.uuid, user.uuid, user.uuid);
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.project_uuid, (counts.get(r.project_uuid) ?? 0) + r.n);
  return counts;
}

// Those who asked to be let in and still wait for the keeper's answer,
// longest waiting first.
async function asksOf(env: Env, project: Project) {
  const rows = await all<Row>(env.DB,
    `SELECT a.created_at AS asked_at, u.uuid, u.display_name, u.affiliation, u.avatar_path, u.email, u.email_public
     FROM project_asks a JOIN users u ON u.uuid = a.user_uuid AND u.deleted_at IS NULL
     WHERE a.project_uuid = ? AND a.declined_at IS NULL ORDER BY a.created_at, a.uuid`, project.uuid);
  return rows.map((r) => ({ user: userPublic(r), asked_at: r.asked_at }));
}

// An ask's own line in a keeper's inbox, taken out once it is answered.
function askGone(env: Env, project: Project, askerUuid: string): D1PreparedStatement {
  return statement(env.DB, "DELETE FROM notifications WHERE kind = 'project_ask' AND actor_uuid = ? AND project_uuid = ?", askerUuid, project.uuid);
}

// Those a keeper invited who have not joined, longest invited first. One
// who answered Not now is still listed: the keeper is never told.
async function invitationsOf(env: Env, project: Project) {
  const rows = await all<Row>(env.DB,
    `SELECT i.created_at AS invited_at, u.uuid, u.display_name, u.affiliation, u.avatar_path, u.email, u.email_public
     FROM project_invitations i JOIN users u ON u.uuid = i.user_uuid AND u.deleted_at IS NULL
     WHERE i.project_uuid = ? AND i.withdrawn_at IS NULL ORDER BY i.created_at, i.uuid`, project.uuid);
  return rows.map((r) => ({ user: userPublic(r), invited_at: r.invited_at }));
}

// The invitation that waits for this user's answer, if one does, and who
// sent it.
async function invitedTo(env: Env, project: Project, user: User) {
  const row = await one<Row>(env.DB,
    `SELECT i.created_at AS invited_at, u.uuid, u.display_name, u.affiliation, u.avatar_path, u.email, u.email_public
     FROM project_invitations i JOIN users u ON u.uuid = i.invited_by
     WHERE i.project_uuid = ? AND i.user_uuid = ? AND i.declined_at IS NULL AND i.withdrawn_at IS NULL`, project.uuid, user.uuid);
  return row ? { by: userPublic(row), at: row.invited_at } : null;
}

// The invitations that wait for a user's answer, newest first: what
// their nook shows them, each with the project as anyone signed in sees it.
export async function invitationsFor(env: Env, me: User) {
  const rows = await all<Project & Row>(env.DB,
    `SELECT p.*, i.created_at AS invited_at, u.uuid AS by_uuid, u.display_name, u.affiliation, u.avatar_path, u.email, u.email_public
     FROM project_invitations i JOIN projects p ON p.uuid = i.project_uuid AND p.deleted_at IS NULL JOIN users u ON u.uuid = i.invited_by
     WHERE i.user_uuid = ? AND i.declined_at IS NULL AND i.withdrawn_at IS NULL ORDER BY i.created_at DESC, i.uuid`, me.uuid);
  const members = await membersOf(env, rows.map((p) => p.uuid));
  return rows.map((p) => ({
    project: summaryOut(p, members.filter((m) => m.project_uuid === p.uuid), me),
    invited_by: userPublic({ ...p, uuid: p.by_uuid }), invited_at: p.invited_at,
  }));
}

// An invitation's own line in the invited one's inbox, taken out once it
// no longer waits for them there.
function invitationGone(env: Env, project: Project, userUuid: string): D1PreparedStatement {
  return statement(env.DB, "DELETE FROM notifications WHERE kind = 'project_invitation' AND user_uuid = ? AND project_uuid = ?", userUuid, project.uuid);
}

// Someone becoming a member, however they came: what they asked and what
// they were asked are both spent, so having left they may ask, or be
// invited, again. Joining late is seeing the whole history, none of it as
// news.
function joining(env: Env, project: Project, userUuid: string, at: string): D1PreparedStatement[] {
  return [
    statement(env.DB, `INSERT INTO project_members (uuid, project_uuid, user_uuid, is_keeper, joined_at, seen_at, color)
      SELECT ?1, ?2, ?3, 0, ?4, ?4, ${freeColorSql("?3")} WHERE NOT EXISTS (SELECT 1 FROM project_members WHERE project_uuid = ?2 AND user_uuid = ?3)`,
    newUuid(), project.uuid, userUuid, at),
    statement(env.DB, "DELETE FROM project_asks WHERE project_uuid = ? AND user_uuid = ?", project.uuid, userUuid),
    askGone(env, project, userUuid),
    statement(env.DB, "DELETE FROM project_invitations WHERE project_uuid = ? AND user_uuid = ?", project.uuid, userUuid),
    invitationGone(env, project, userUuid),
    touched(env, project),
  ];
}

// The whole project, as a member sees it.
// What a board's newest card says, in a line: an excerpt its words, a
// comment its text, anything else the name it came with.
function cardLine(card: Row) {
  const text = card.kind === "excerpt" ? card.excerpt_text : card.kind === "comment" ? card.content
    : card.source_label || card.original_filename || card.content;
  return String(text ?? "").replace(/\s+/g, " ").trim().slice(0, 240) || null;
}

// The projects a member has listed in their own Lounge (shows_in_lounge),
// each as its page reads it: the Lounge composes their rows as the
// project's own lounge does (frontend/src/projectLounge.js). A project
// whose keeper turned its lounge off has none to list, whatever its
// member chose.
export async function projectsInLounge(env: Env, me: User) {
  const mine = await all<Member & Row>(env.DB,
    `SELECT m.* FROM project_members m JOIN projects pr ON pr.uuid = m.project_uuid AND pr.deleted_at IS NULL
     WHERE m.user_uuid = ? AND m.shows_in_lounge = 1 AND pr.shows_lounge = 1 ORDER BY m.joined_at`, me.uuid);
  const out = [];
  for (const member of mine) out.push(await projectOut(env, await liveProject(env, member.project_uuid), me, member));
  return out;
}

async function projectOut(env: Env, project: Project, me: User, member: Member) {
  // Everything the page shows in one trip, then the two things that
  // depend on what came back.
  const [members, entries, held, boards, placed, latestCards, digRows] = (await env.DB.batch<Row>([
    membersStatement(env, [project.uuid]),
    statement(env.DB,
      `SELECT pp.paper_sha256, pp.added_by, pp.added_at, p.title, p.authors, p.journal, p.year, p.doi, p.file_path,
              coalesce(r.seen_at, ?) AS read_at,
              u.display_name, u.affiliation, u.avatar_path, u.email, u.email_public
       FROM project_papers pp JOIN papers p ON p.sha256 = pp.paper_sha256 JOIN users u ON u.uuid = pp.added_by
       LEFT JOIN project_member_reads r ON r.member_uuid = ? AND r.item_kind = 'paper' AND r.item_uuid = pp.paper_sha256
       WHERE pp.project_uuid = ? ORDER BY pp.added_at DESC, pp.uuid`, member.seen_at, member.uuid, project.uuid),
    statement(env.DB,
      `SELECT c.paper_sha256, max(c.rating_liking) AS rating_liking FROM copies c JOIN project_papers pp ON pp.paper_sha256 = c.paper_sha256 AND pp.project_uuid = ?
       WHERE c.user_uuid = ? AND c.deleted_at IS NULL AND c.kept GROUP BY c.paper_sha256`, project.uuid, me.uuid),
    statement(env.DB,
      `SELECT b.uuid, b.name, b.description, b.created_at, b.updated_at, u.uuid AS owner_uuid, u.display_name, u.affiliation, u.avatar_path, u.email, u.email_public,
              (SELECT count(*) FROM board_items i WHERE i.board_uuid = b.uuid AND i.deleted_at IS NULL AND NOT i.staged) AS item_count,
              EXISTS (SELECT 1 FROM board_items bi WHERE bi.board_uuid = b.uuid AND bi.created_at > coalesce(r.seen_at, ?)
                AND bi.added_by != ? AND bi.deleted_at IS NULL AND NOT bi.staged) AS is_new,
              (SELECT max(bi.created_at) FROM board_items bi WHERE bi.board_uuid = b.uuid AND bi.deleted_at IS NULL AND NOT bi.staged) AS news_through
       FROM project_boards pb JOIN boards b ON b.uuid = pb.board_uuid LEFT JOIN users u ON u.uuid = b.user_uuid
       LEFT JOIN project_member_reads r ON r.member_uuid = ? AND r.item_kind = 'board' AND r.item_uuid = b.uuid
       WHERE pb.project_uuid = ? AND b.deleted_at IS NULL AND ? ORDER BY b.updated_at DESC, b.uuid`, member.seen_at, me.uuid, member.uuid, project.uuid, project.shows_boards ? 1 : 0),
    // Which of the project's boards carry a card from each paper: an
    // excerpt's backlink names the paper by the first half of its digest.
    statement(env.DB,
      `SELECT DISTINCT pp.paper_sha256, bi.board_uuid FROM project_papers pp
       JOIN project_boards pb ON pb.project_uuid = pp.project_uuid
       JOIN boards b ON b.uuid = pb.board_uuid AND b.deleted_at IS NULL
       JOIN board_items bi ON bi.board_uuid = pb.board_uuid AND bi.deleted_at IS NULL AND NOT bi.staged AND bi.source_url IS NOT NULL
       WHERE pp.project_uuid = ? AND ? AND instr(lower(bi.source_url), substr(pp.paper_sha256, 1, 32)) > 0`, project.uuid, project.shows_boards ? 1 : 0),
    // Each board's newest card, and who put it there: what the board holds
    // and what last changed on it, in one line.
    statement(env.DB,
      `SELECT * FROM (
         SELECT bi.board_uuid, bi.kind, bi.content, bi.excerpt_text, bi.source_label, bi.original_filename, bi.created_at,
                u.uuid AS adder_uuid, u.display_name, u.affiliation, u.avatar_path, u.email, u.email_public,
                row_number() OVER (PARTITION BY bi.board_uuid ORDER BY bi.created_at DESC, bi.uuid) AS nth
         FROM board_items bi
         JOIN project_boards pb ON pb.board_uuid = bi.board_uuid AND pb.project_uuid = ?
         JOIN boards b ON b.uuid = bi.board_uuid AND b.deleted_at IS NULL
         LEFT JOIN users u ON u.uuid = bi.added_by
         WHERE bi.deleted_at IS NULL AND NOT bi.staged)
       WHERE nth = 1`, project.uuid),
    digsStatement(env, project.uuid, me, member),
  ])).map((r) => r.results) as [(Member & Row)[], Row[], Row[], Row[], Row[], Row[], Row[]];
  const digests = entries.map((e) => e.paper_sha256 as string);
  const [copies, digs, threads] = await Promise.all([
    membersCopies(env.DB, digests, members.map((m) => m.user_uuid), new Set(members.filter((m) => m.shows_private_shelf).map((m) => m.user_uuid))),
    digsFrom(env, latestChanged(digRows), me),
    // The project's lounge: every thread started in it, newest talk first;
    // none of them while its keeper has the lounge off.
    project.shows_lounge ? threadRows(env, me, "", member.seen_at, project.uuid, member.uuid) : [],
  ]);
  threads.sort((a, b) => b.at.localeCompare(a.at) || a.key.localeCompare(b.key));
  // The reader's own copies of the project's papers, and how fond they
  // said they are of each: theirs to see and to change from the paper's
  // row, on whatever shelf they keep it.
  const mine = new Map(held.map((c) => [c.paper_sha256 as string, (c.rating_liking as number | null) ?? null]));
  const latest = new Map(latestCards.map((c) => [c.board_uuid as string, {
    text: cardLine(c), kind: c.kind, added_at: c.created_at,
    added_by: c.adder_uuid ? userPublic({ ...c, uuid: c.adder_uuid }) : null,
  }]));
  const onBoards = new Map<string, string[]>();
  for (const r of placed) onBoards.set(r.paper_sha256 as string, [...(onBoards.get(r.paper_sha256 as string) ?? []), r.board_uuid as string]);
  return {
    ...summaryOut(project, members, me),
    description: project.description,
    invite_code: member.is_keeper ? project.invite_code : null,
    // The reader's own choice for this project (shownIn).
    shows_private_shelf: Boolean(member.shows_private_shelf),
    // And whether they have its papers and boards listed in their nook.
    shows_in_nook: Boolean(member.shows_in_nook),
    shows_in_lounge: Boolean(member.shows_in_lounge),
    // Whether they are still to be asked those three, having joined.
    asks_preferences: !member.chose_at,
    ...(member.is_keeper ? { asks: await asksOf(env, project), invitations: await invitationsOf(env, project) } : {}),
    boards: boards.map((b) => ({
      uuid: b.uuid, name: b.name, description: b.description,
      owner: b.owner_uuid ? userPublic({ ...b, uuid: b.owner_uuid }) : null,
      item_count: b.item_count, updated_at: b.updated_at, is_new: Boolean(b.is_new), news_through: b.news_through,
      created_at: b.created_at,
      latest_card: latest.get(b.uuid as string) ?? null,
    })),
    digs,
    threads,
    papers: await Promise.all(entries.map(async (e) => ({
      sha256: e.paper_sha256, title: e.title, authors: e.authors, journal: e.journal, year: e.year, doi: e.doi,
      file_path: e.file_path, file_url: paperFileUrl(e.file_path as string),
      added_by: userPublic({ ...e, uuid: e.added_by }), added_at: e.added_at,
      is_new: e.added_by !== me.uuid && (e.added_at as string) > (e.read_at as string), news_through: e.added_at,
      in_my_nook: mine.has(e.paper_sha256 as string),
      fondness: mine.get(e.paper_sha256 as string) ?? null,
      users: copies.get(e.paper_sha256 as string) ?? [],
      board_uuids: onBoards.get(e.paper_sha256 as string) ?? [],
    }))),
  };
}

// A dig as a line in a list: whose it is, its subject, how long it has
// run, and whether others have written since this member looked, the dig
// itself counting as the first thing written.
// `only` keeps it to one dig, `subject` to the digs on one thing.
export async function digsOf(env: Env, projectUuid: string, me: User, member: Member, only?: string, subject?: string) {
  const { results } = await digsStatement(env, projectUuid, me, member, only, subject).all<Row>();
  return digsFrom(env, latestChanged(results), me);
}

// Each dig with what names its subject and when this member last read it
// (`read_at`). What its posts add (how many, how many unread, who spoke,
// the last of them) is worked out in digsFrom from one reading of the
// posts, not asked of the database dig by dig; and the rows come in no
// order, to be put latest changed first (latestChanged) by whoever reads them.
function digsStatement(env: Env, projectUuid: string, me: User, member: Member, only?: string, subject?: string) {
  return statement(env.DB,
    `SELECT d.*, ${SUBJECT_COLUMNS}, coalesce(r.seen_at, ?) AS read_at
     FROM digs d ${SUBJECT_JOINS}
     LEFT JOIN project_member_reads r ON r.member_uuid = ? AND r.item_kind = 'dig' AND r.item_uuid = d.uuid
     WHERE ${inProject(projectLiteral(projectUuid))} ${only ? "AND d.uuid = ?" : ""} ${subject ? "AND d.subject = ?" : ""}`,
    member.seen_at, member.uuid, ...(only ? [only] : []), ...(subject ? [subject] : []));
}

// The digs as lines of a list, in the order given: the posts of all of
// them read together, and everyone who spoke in them. A row that says when
// it was last read (`read_at`) has its posts counted here; one that does
// not says its own count and voices, as a dig of one's own does.
export const latestChanged = (rows: Row[]): Row[] => [...rows].sort((a, b) => (String(a.updated_at) < String(b.updated_at) ? 1 : String(a.updated_at) > String(b.updated_at) ? -1 : String(a.uuid) < String(b.uuid) ? -1 : 1));

export async function digsFrom(env: Env, rows: Row[], me: User) {
  if (!rows.length) return [];
  const posts = await allIn<Row>(env.DB, rows.map((r) => r.uuid),
    (marks) => `SELECT dig_uuid, user_uuid, body, created_at FROM dig_posts WHERE dig_uuid IN (${marks})`);
  const postsOf = new Map<string, Row[]>();
  for (const post of posts) postsOf.set(post.dig_uuid as string, [...(postsOf.get(post.dig_uuid as string) ?? []), post]);
  const listed = rows.map((d) => {
    const mine = postsOf.get(d.uuid as string) ?? [];
    const last = mine.reduce<Row | null>((latest, post) => (!latest || String(post.created_at) > String(latest.created_at) ? post : latest), null);
    if (d.read_at === undefined) return { d, last, post_count: d.post_count, unread: Number(d.unread), news_through: d.news_through, voices: String(d.voices ?? "").split(",").filter(Boolean) };
    const since = String(d.read_at);
    const theirs = (row: Row) => String(row.created_at) > since && row.user_uuid !== me.uuid;
    return {
      d, last, post_count: mine.length, unread: Number(theirs(d)) + mine.filter(theirs).length,
      news_through: last && String(last.created_at) > String(d.created_at) ? last.created_at : d.created_at,
      voices: [...new Set([String(d.user_uuid), ...mine.map((post) => String(post.user_uuid))])],
    };
  });
  const peopleUuids = [...new Set(listed.flatMap(({ d, voices, last }) => [String(d.user_uuid), ...voices, ...(last ? [String(last.user_uuid)] : [])]))];
  const users = await allIn<Row>(env.DB, peopleUuids,
    (marks) => `SELECT uuid, display_name, affiliation, avatar_path, email, email_public FROM users WHERE uuid IN (${marks})`);
  const people = new Map(users.map((u) => [u.uuid as string, userPublic(u)]));
  return listed.map(({ d, last, post_count, unread, news_through, voices }) => ({
    uuid: d.uuid, project_uuid: d.project_uuid, created_at: d.created_at, updated_at: d.updated_at,
    owner: people.get(String(d.user_uuid)) ?? null, is_mine: d.user_uuid === me.uuid,
    text: d.text, excerpt: excerpt(String(d.text)),
    subject: subjectOut(d),
    post_count, unread, is_new: unread > 0, news_through,
    voices: voices.map((uuid) => people.get(uuid)).filter(Boolean),
    last_post: last
      ? { user: people.get(String(last.user_uuid)) ?? null, excerpt: excerpt(String(last.body)), created_at: last.created_at }
      : { user: people.get(String(d.user_uuid)) ?? null, excerpt: excerpt(String(d.text)), created_at: d.created_at },
  }));
}

// A post as a line of plain words: its own words before any it quotes,
// links as their labels, and no Markdown marks.
export function excerpt(body: string): string {
  const lines = body.split("\n");
  const own = lines.filter((line) => !/^\s*>/.test(line));
  const words = (own.join(" ").trim() ? own : lines).join(" ")
    .replace(/\[([^\]]*)\]\((?:[^()\s]|\([^()\s]*\))*\)/g, "$1")
    .replace(/^\s*>\s?/, "")
    .replace(/(\*\*|__|`)/g, "");
  const flat = words.replace(/\s+/g, " ").trim();
  return flat.length > 180 ? `${flat.slice(0, 177).trimEnd()}…` : flat;
}

// Everything subjectOut needs to name a subject. A mark of ink comes with
// every stroke of it, found by the group they share (migration 0082), and
// not by going through all the ink its writer has on the paper.
export const SUBJECT_COLUMNS = `p.title AS paper_title,
  bi.kind AS card_kind, bi.content AS card_content, bi.excerpt_text AS card_excerpt, bi.original_filename AS card_file,
  bi.board_uuid AS card_board, b.name AS board_name,
  an.kind AS annotation_kind, an.page AS annotation_page, an.body AS annotation_body,
  (SELECT json_group_array(json(ag.body)) FROM annotations ag INDEXED BY ix_annotations_group_uuid WHERE an.kind = 'ink' AND an.group_uuid IS NOT NULL AND ag.group_uuid = an.group_uuid
    AND ag.user_uuid = an.user_uuid AND ag.paper_sha256 = an.paper_sha256 AND ag.page = an.page AND ag.kind = 'ink' AND ag.deleted_at IS NULL) AS annotation_group,
  an.user_uuid AS annotation_user, au.display_name AS annotation_by`;
export const SUBJECT_JOINS = `LEFT JOIN papers p ON p.sha256 = d.paper_sha256
  LEFT JOIN board_items bi ON bi.uuid = d.board_item_uuid
  LEFT JOIN boards b ON b.uuid = bi.board_uuid
  LEFT JOIN annotations an ON an.uuid = d.annotation_uuid
  LEFT JOIN users au ON au.uuid = an.user_uuid`;

// What a project sees of digs (the rule agreed 2026-11-17): a dig on a
// card on one of its boards, written in the project; and every member's
// own dig on a paper the project holds, or on a mark on that paper, while
// that member's writing on the paper is shown there (shownIn). Otherwise a
// dig is its writer's alone. A dig on a card is shown only while the
// project shows its boards. A dig whose subject is gone (a deleted mark, a paper
// taken out of the project, a card removed) is kept, unshown, and comes back with it.
// `project` is an SQL expression for the project's uuid: a column, or a
// uuid made a literal by projectLiteral.
export function inProject(project: string): string {
  return `(CASE
  WHEN d.board_item_uuid IS NOT NULL THEN d.project_uuid = ${project} AND EXISTS (SELECT 1 FROM board_items lbi
    JOIN project_boards lpb ON lpb.board_uuid = lbi.board_uuid AND lpb.project_uuid = ${project}
    JOIN boards lb ON lb.uuid = lbi.board_uuid AND lb.deleted_at IS NULL
    WHERE lbi.uuid = d.board_item_uuid AND lbi.deleted_at IS NULL)
    AND EXISTS (SELECT 1 FROM projects lpr WHERE lpr.uuid = ${project} AND lpr.shows_boards = 1)
  ELSE d.project_uuid IS NULL
    AND d.paper_sha256 IN (SELECT lpp.paper_sha256 FROM project_papers lpp WHERE lpp.project_uuid = ${project})
    AND EXISTS (SELECT 1 FROM project_members lm WHERE lm.project_uuid = ${project} AND lm.user_uuid = d.user_uuid
      AND ${shownIn("lm", "d.paper_sha256")})
    AND (d.annotation_uuid IS NULL OR EXISTS (SELECT 1 FROM annotations la
      WHERE la.uuid = d.annotation_uuid AND la.paper_sha256 = d.paper_sha256 AND la.deleted_at IS NULL AND la.kind != 'note'))
END)`;
}

// Whether what a member wrote on a paper (their digs and their ink) is
// shown to a project they are in: while their writing on it is shown
// (writingShown), or always, once they chose that this project reads what
// is on their private shelves (decided 2026-12-03). The choice is theirs,
// made project by project, and says nothing to their friends: a private
// shelf keeps a dig out of the Lounge whatever a project reads. `member`
// is the alias of their row in project_members.
export function shownIn(member: string, paper: string): string {
  return `(${member}.shows_private_shelf = 1 OR ${writingShown(`${member}.user_uuid`, paper)})`;
}

// Whether what a user wrote on a paper (their digs, and their ink in a
// project) is shown to the people allowed to read it: their friends, and
// the members of a project that holds the paper. It follows the shelf the
// paper sits on, and a paper not in their nook counts as on a public one
// (decided 2026-11-27): nobody needs a paper in their nook to dig it, and
// a dig on a friend's paper is written to be read. That is every paper
// under Passing: one never added, whose copy is not kept (holdPaper),
// and one taken out of the nook. Only a private shelf keeps what was
// written to its writer, and to a project they chose to show it to
// (shownIn). `user` and `paper` are SQL expressions for the columns that
// name them.
export function writingShown(user: string, paper: string): string {
  return `(${onPublicShelf(user, paper)}
    OR NOT EXISTS (SELECT 1 FROM copies nc WHERE nc.user_uuid = ${user} AND nc.paper_sha256 = ${paper}
      AND nc.kept AND nc.deleted_at IS NULL))`;
}

// Whether a user keeps a paper on one of their public shelves.
export function onPublicShelf(user: string, paper: string): string {
  return `EXISTS (SELECT 1 FROM copies lc JOIN shelves ls ON ls.uuid = lc.shelf_uuid AND ls.is_public = 1 AND ls.deleted_at IS NULL
    WHERE lc.user_uuid = ${user} AND lc.paper_sha256 = ${paper} AND lc.deleted_at IS NULL)`;
}

// A project's uuid as an SQL literal for inProject. Only a uuid passes.
export function projectLiteral(uuid: string): string {
  if (!/^[0-9a-f-]{36}$/i.test(uuid)) throw new Error("Not a project uuid");
  return `'${uuid}'`;
}

// What a dig is about, said the way the project page says it.
export function subjectOut(d: Row) {
  const key = String(d.subject);
  const base = { key, kind: key.split(":")[0] };
  if (base.kind === "paper") return { ...base, paper_sha256: d.paper_sha256, label: d.paper_title ?? "A paper" };
  if (base.kind === "annotation") {
    return {
      ...base, annotation_uuid: d.annotation_uuid, paper_sha256: d.paper_sha256, paper_title: d.paper_title,
      annotation_kind: d.annotation_kind ?? null, page: d.annotation_page ?? null, down: annotationDown(d), point: annotationPoint(d), shows: annotationShows(d), user_uuid: d.annotation_user ?? null, by: d.annotation_by ?? null,
      label: annotationLabel(d),
    };
  }
  const text = (d.card_excerpt || d.card_content || d.card_file || "") as string;
  return {
    ...base, board_item_uuid: d.board_item_uuid, board_uuid: d.card_board, board_name: d.board_name,
    card_kind: d.card_kind, label: text ? excerpt(text).slice(0, 120) : `A card on ${d.board_name ?? "a board"}`,
  };
}

// How far down its page an annotation sits, as a fraction from the top, so
// the digs inside a paper can run in reading order. An anchor's point and
// ink's points are PDF-space (y up); a clip's frame is measured from the top.
export function annotationDown(d: Row): number | null {
  let body: { anchor?: { y?: number }; points?: { y?: number }[]; frame?: { y?: number; h?: number } };
  try { body = JSON.parse(String(d.annotation_body ?? "{}")); } catch { return null; }
  const ys = (body.points ?? []).map((p) => Number(p.y)).filter(Number.isFinite);
  const down = typeof body.anchor?.y === "number" ? 1 - body.anchor.y
    : ys.length ? 1 - Math.max(...ys)
    : typeof body.frame?.y === "number" ? body.frame.y
    : null;
  return down == null ? null : Math.min(1, Math.max(0, down));
}

// Where an anchor stands on its page, across and down as fractions (y
// down, as `shows` is measured), for the viewer to stand a pin there when
// the paper is opened from a dig on it. Nothing for ink or a clip.
export function annotationPoint(d: Row): { x: number; y: number } | null {
  if (d.annotation_kind !== "anchor") return null;
  let body: { anchor?: { x?: number; y?: number } };
  try { body = JSON.parse(String(d.annotation_body ?? "{}")); } catch { return null; }
  const { x, y } = body.anchor ?? {};
  if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  const within = (n: number) => Math.round(Math.min(1, Math.max(0, n)) * 10000) / 10000;
  return { x: within(x), y: within(1 - y) };
}

// The piece of its page a clip or ink covers, for the page to be shown
// beside what was written on it: a box in screen-space fractions (y down),
// on the page it is cut from. Ink brings its strokes too, every one painted
// with it in one sweep (its group), each with its nib, so the viewer can
// lay it on the page as it was painted, unless they are too many points to send
// with a list of digs. An anchor is a point, and covers nothing.
const SHOWN_INK_POINTS = 600;
export function annotationShows(d: Row): { page: number; x: number; y: number; w: number; h: number; ink?: { points: number[][]; color: string; width: number; opacity: number; shape: string }[] } | null {
  type Body = { points?: { x?: number; y?: number }[]; color?: string; width?: number; opacity?: number; shape?: string; source?: { x?: number; y?: number; w?: number; h?: number; page?: number } };
  const read = (text: unknown): unknown => { try { return JSON.parse(String(text ?? "null")); } catch { return null; } };
  const body = (read(d.annotation_body) ?? {}) as Body;
  const page = Number(body.source?.page ?? d.annotation_page);
  if (!Number.isInteger(page) || page < 1) return null;
  const round = (n: number) => Math.round(n * 10000) / 10000;
  if (d.annotation_kind === "clip") {
    const { x, y, w, h } = body.source ?? {};
    if (![x, y, w, h].every((n) => typeof n === "number" && Number.isFinite(n)) || !(w! > 0) || !(h! > 0)) return null;
    return { page, x: round(x!), y: round(y!), w: round(w!), h: round(h!) };
  }
  if (d.annotation_kind !== "ink") return null;
  const group = read(d.annotation_group);
  const strokes = ((Array.isArray(group) && group.length ? group : [body]) as Body[]).map((stroke) => ({
    points: (stroke?.points ?? []).map((p) => [Number(p.x), 1 - Number(p.y)]).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y)).map(([x, y]) => [round(x), round(y)]),
    color: typeof stroke?.color === "string" ? stroke.color : "#b3923d",
    width: typeof stroke?.width === "number" ? stroke.width : 0.004,
    opacity: typeof stroke?.opacity === "number" ? stroke.opacity : 1,
    shape: stroke?.shape === "round" ? "round" : "flat",
  })).filter((stroke) => stroke.points.length);
  if (!strokes.length) return null;
  const half = Math.max(...strokes.map((stroke) => stroke.width)) / 2;
  const xs = strokes.flatMap((stroke) => stroke.points.map((p) => p[0])), ys = strokes.flatMap((stroke) => stroke.points.map((p) => p[1]));
  const left = Math.max(0, Math.min(...xs) - half), top = Math.max(0, Math.min(...ys) - half);
  const right = Math.min(1, Math.max(...xs) + half), bottom = Math.min(1, Math.max(...ys) + half);
  const box = { page, x: round(left), y: round(top), w: round(right - left), h: round(bottom - top) };
  return xs.length > SHOWN_INK_POINTS ? box : { ...box, ink: strokes };
}

// An annotation named in a line by where it is, whatever its kind: what
// was written there is the dig itself.
function annotationLabel(d: Row): string {
  return d.annotation_page ? `On page ${d.annotation_page}` : "An annotation";
}

function touched(env: Env, project: Project): D1PreparedStatement {
  project.updated_at = now();
  return statement(env.DB, "UPDATE projects SET updated_at = ? WHERE uuid = ?", project.updated_at, project.uuid);
}

// A member going, by their own choice or a keeper's. A project is never
// left without a keeper while anyone is in it, and one nobody is in is over.
async function leaving(env: Env, project: Project, member: Member): Promise<D1PreparedStatement[]> {
  const others = (await all<Member>(env.DB, "SELECT * FROM project_members WHERE project_uuid = ? AND user_uuid != ? ORDER BY joined_at, uuid",
    project.uuid, member.user_uuid));
  const out = statement(env.DB, "DELETE FROM project_members WHERE uuid = ?", member.uuid);
  if (!others.length) return [out, statement(env.DB, "UPDATE projects SET deleted_at = ?, invite_code = NULL, updated_at = ? WHERE uuid = ?", now(), now(), project.uuid)];
  if (member.is_keeper) refuse(400, "Make another member keeper first");
  return [out, touched(env, project)];
}

export function projectRoutes(router: Router) {
  // Every project told to the viewer (toldTo), their own first. With `?paper=<sha256>`, each
  // of the viewer's projects says whether it holds that paper.
  router.on("GET", "/api/projects", async ({ request, env, url }) => {
    const me = await currentUser(request, env);
    const projects = await all<Project>(env.DB, `SELECT pr.* FROM projects pr WHERE pr.deleted_at IS NULL AND ${toldTo("pr", "?1")} ORDER BY lower(pr.name), pr.uuid`, me.uuid);
    const members = await membersOf(env, projects.map((p) => p.uuid));
    const counts = await newCounts(env, me);
    const paper = url.searchParams.get("paper")?.toLowerCase();
    const holding = paper && DIGEST.test(paper)
      ? new Set((await all<{ project_uuid: string }>(env.DB, "SELECT project_uuid FROM project_papers WHERE paper_sha256 = ?", paper)).map((r) => r.project_uuid))
      : null;
    // The projects I have asked to join: asking is once, so the button says so.
    const asked = new Set((await all<{ project_uuid: string }>(env.DB, "SELECT project_uuid FROM project_asks WHERE user_uuid = ?", me.uuid)).map((r) => r.project_uuid));
    // And the ones a keeper invited me to, which wait for my answer.
    const invited = new Set((await all<{ project_uuid: string }>(env.DB, "SELECT project_uuid FROM project_invitations WHERE user_uuid = ? AND declined_at IS NULL AND withdrawn_at IS NULL", me.uuid)).map((r) => r.project_uuid));
    const out = projects.map((project) => {
      const summary = summaryOut(project, members.filter((m) => m.project_uuid === project.uuid), me);
      return {
        ...summary,
        new_count: summary.is_member ? counts.get(project.uuid) ?? 0 : 0,
        ...(summary.is_member ? {} : { asked: asked.has(project.uuid), invited: invited.has(project.uuid) }),
        ...(holding && summary.is_member ? { has_paper: holding.has(project.uuid) } : {}),
      };
    });
    return json([...out.filter((p) => p.is_member), ...out.filter((p) => !p.is_member)]);
  });

  router.on("POST", "/api/projects", async ({ request, env }) => {
    const me = await currentUser(request, env);
    const data = await readJson<Row>(request);
    const at = now();
    // Private or public is said as it is started; unsaid, it is public.
    const check = validate.checking();
    const isPrivate = data.is_private === undefined ? false : check.boolean("is_private", data.is_private);
    check.done();
    const project: Project = { uuid: newUuid(), name: projectName(data.name), description: null, invite_code: null, shows_fondness: 0, shows_boards: 1, shows_lounge: 1, is_private: isPrivate ? 1 : 0, created_at: at, updated_at: at, deleted_at: null };
    const worn = await all<{ color: string }>(env.DB, `SELECT m.color FROM project_members m JOIN projects p ON p.uuid = m.project_uuid AND p.deleted_at IS NULL WHERE m.user_uuid = ?`, me.uuid);
    const member: Member = { uuid: newUuid(), project_uuid: project.uuid, user_uuid: me.uuid, is_keeper: 1, shows_private_shelf: 0, shows_in_nook: 0, shows_in_lounge: 0, chose_at: at, color: freeColor(worn.map((m) => m.color)), joined_at: at, seen_at: at };
    await batch(env.DB, [insert(env.DB, "projects", project), insert(env.DB, "project_members", member)]);
    return json(await projectOut(env, project, me, member));
  });

  // Looking is read-only. Background refreshes and another open window must
  // never consume news; the client explicitly acknowledges displayed items.
  router.on("GET", "/api/projects/:uuid", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const [project, member] = await Promise.all([
      toldProject(env, params.uuid, me),
      one<Member>(env.DB, "SELECT * FROM project_members WHERE project_uuid = ? AND user_uuid = ?", params.uuid, me.uuid),
    ]);
    if (!member) {
      // Its door: the summary, whether I have asked to be let in, and
      // whether its keeper invited me.
      const asked = await one(env.DB, "SELECT 1 FROM project_asks WHERE project_uuid = ? AND user_uuid = ?", project.uuid, me.uuid);
      return json({ ...summaryOut(project, await membersOf(env, [project.uuid]), me), asked: Boolean(asked), invitation: await invitedTo(env, project, me) });
    }
    return json(await projectOut(env, project, me, member));
  });

  router.on("POST", "/api/projects/:uuid/reads", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const { project, member } = await memberIn(env, params.uuid, me);
    const data = await readJson<Row>(request);
    const kind = String(data.kind ?? "");
    const item = String(data.item ?? "");
    const given = String(data.through ?? "");
    if (!['paper', 'board', 'dig', 'thread'].includes(kind) || !item || !given || Number.isNaN(Date.parse(given))) {
      refuse(422, "kind, item and through are required");
    }
    // Kept in the one form every time is written in, whatever form it came
    // in: it is compared, as text, with the times of what it has seen.
    const through = new Date(Date.parse(given)).toISOString();
    // What the keeper turned off holds nothing to have read.
    if ((kind === 'board' && !project.shows_boards) || (kind === 'thread' && !project.shows_lounge)) refuse(404, "Project item not found");
    const belongs = kind === 'paper'
      ? await one(env.DB, "SELECT added_at AS latest FROM project_papers WHERE project_uuid = ? AND paper_sha256 = ?", project.uuid, item)
      : kind === 'board'
        ? await one(env.DB, `SELECT b.uuid, max(bi.created_at) AS latest FROM project_boards pb JOIN boards b ON b.uuid = pb.board_uuid AND b.deleted_at IS NULL
            LEFT JOIN board_items bi ON bi.board_uuid = b.uuid AND bi.deleted_at IS NULL AND NOT bi.staged WHERE pb.project_uuid = ? AND b.uuid = ?`, project.uuid, item)
        : kind === 'thread'
          ? await one(env.DB, `SELECT t.uuid, max(t.created_at, coalesce((SELECT max(tr.created_at) FROM thread_replies tr WHERE tr.thread_uuid = t.uuid), t.created_at)) AS latest
            FROM threads t WHERE t.project_uuid = ? AND t.uuid = ?`, project.uuid, item)
        : await one(env.DB, `SELECT d.uuid, max(d.created_at, coalesce((SELECT max(dp.created_at) FROM dig_posts dp WHERE dp.dig_uuid = d.uuid), d.created_at)) AS latest
            FROM digs d WHERE ${inProject(projectLiteral(project.uuid))} AND d.uuid = ?`, item);
    if (!belongs || (kind !== 'paper' && !belongs.uuid)) refuse(404, "Project item not found");
    const latest = String(belongs.latest ?? through);
    const seenAt = through > latest ? latest : through;
    // A mark is only ever moved on: read again through no later a time, as
    // the same dig is from the lounge and the viewer, its row is not written.
    await statement(env.DB, `INSERT INTO project_member_reads (member_uuid, item_kind, item_uuid, seen_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(member_uuid, item_kind, item_uuid) DO UPDATE SET seen_at = excluded.seen_at WHERE excluded.seen_at > seen_at`,
    member.uuid, kind, item, seenAt).run();
    return json({ kind, item, seen_at: seenAt });
  });

  router.on("PUT", "/api/projects/:uuid", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const { project, member } = await keeperIn(env, params.uuid, me);
    const data = await readJson<Row>(request);
    // A keeper renames it, says what it is about, turns its boards or its
    // lounge on or off, or makes it private or public, one at a time.
    if (data.name !== undefined) project.name = projectName(data.name);
    if (data.description !== undefined) project.description = projectDescription(data.description);
    for (const choice of ["shows_boards", "shows_lounge", "is_private"] as const) {
      if (data[choice] === undefined) continue;
      const check = validate.checking();
      project[choice] = check.boolean(choice, data[choice]) ? 1 : 0;
      check.done();
    }
    project.updated_at = now();
    await batch(env.DB, [update(env.DB, "projects", "uuid", project.uuid, { name: project.name, description: project.description, shows_boards: project.shows_boards, shows_lounge: project.shows_lounge, is_private: project.is_private, updated_at: project.updated_at })]);
    return json(await projectOut(env, project, me, member));
  });

  router.on("DELETE", "/api/projects/:uuid", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const { project } = await keeperIn(env, params.uuid, me);
    await batch(env.DB, [statement(env.DB, "UPDATE projects SET deleted_at = ?, invite_code = NULL, updated_at = ? WHERE uuid = ?", now(), now(), project.uuid)]);
    return json({ message: "Project deleted" });
  });

  // ------------------------------------------------------------ invitations

  // The invitation link: one per project, asked for again it is the same
  // one. Revoking it leaves everyone who joined in place.
  router.on("POST", "/api/projects/:uuid/invite", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const { project } = await keeperIn(env, params.uuid, me);
    if (!project.invite_code) {
      project.invite_code = newShareCode();
      await batch(env.DB, [statement(env.DB, "UPDATE projects SET invite_code = ?, updated_at = ? WHERE uuid = ?", project.invite_code, now(), project.uuid)]);
    }
    return json({ invite_code: project.invite_code });
  });

  router.on("DELETE", "/api/projects/:uuid/invite", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const { project } = await keeperIn(env, params.uuid, me);
    await batch(env.DB, [statement(env.DB, "UPDATE projects SET invite_code = NULL, updated_at = ? WHERE uuid = ?", now(), project.uuid)]);
    return json({ invite_code: null });
  });

  // What an invitation is to, before accepting it. The link is the key:
  // whoever holds it may join, so it says what the project is about and
  // how much is in it as well as who, and says it to a visitor who has
  // not signed in or joined Papol yet, who reads it before deciding to.
  router.on("GET", "/api/project-invites/:code", async ({ request, env, params }) => {
    const me = await optionalUser(request, env);
    const project = isShareCode(params.code)
      ? await one<Project>(env.DB, "SELECT * FROM projects WHERE invite_code = ? AND deleted_at IS NULL", params.code) : null;
    if (!project) refuse(404, "This invitation is no longer open");
    const [members, held] = await Promise.all([
      membersOf(env, [project.uuid]),
      one<{ papers: number; boards: number }>(env.DB,
        `SELECT (SELECT COUNT(*) FROM project_papers WHERE project_uuid = ?1) AS papers,
                (SELECT COUNT(*) FROM project_boards pb JOIN boards b ON b.uuid = pb.board_uuid AND b.deleted_at IS NULL WHERE pb.project_uuid = ?1) AS boards`, project.uuid),
    ]);
    return json({ ...summaryOut(project, members, me), description: project.description, paper_count: held?.papers ?? 0, board_count: project.shows_boards ? held?.boards ?? 0 : 0 });
  });

  router.on("POST", "/api/project-invites/:code", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const project = isShareCode(params.code)
      ? await one<Project>(env.DB, "SELECT * FROM projects WHERE invite_code = ? AND deleted_at IS NULL", params.code) : null;
    if (!project) refuse(404, "This invitation is no longer open");
    let member = await one<Member>(env.DB, "SELECT * FROM project_members WHERE project_uuid = ? AND user_uuid = ?", project.uuid, me.uuid);
    if (!member) {
      await batch(env.DB, joining(env, project, me.uuid, now()));
      member = await membership(env, project, me);
    }
    return json(await projectOut(env, project, me, member));
  });

  // -------------------------------------------------------------- members

  // People a keeper can invite: anyone in Papol not yet in the project or invited to it whose
  // name has the words asked for in it, or whose address is the one asked
  // for. An address nobody chose to show is matched whole, never in part.
  router.on("GET", "/api/projects/:uuid/people", async ({ request, env, params, url }) => {
    const me = await currentUser(request, env);
    const { project } = await keeperIn(env, params.uuid, me);
    const asked = tidy(url.searchParams.get("q") ?? "").toLowerCase();
    if (!asked) return json([]);
    const like = `%${asked.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const people = await all<Row>(env.DB,
      `SELECT u.uuid, u.display_name, u.affiliation, u.avatar_path, u.email, u.email_public FROM users u
       WHERE u.deleted_at IS NULL
         AND NOT EXISTS (SELECT 1 FROM project_members m WHERE m.project_uuid = ? AND m.user_uuid = u.uuid)
         AND NOT EXISTS (SELECT 1 FROM project_invitations i WHERE i.project_uuid = ? AND i.user_uuid = u.uuid AND i.withdrawn_at IS NULL)
         AND (lower(u.display_name) LIKE ? ESCAPE '\\' OR lower(u.email) = ? OR (u.email_public = 1 AND lower(u.email) LIKE ? ESCAPE '\\'))
       ORDER BY lower(u.email) = ? DESC, lower(u.display_name), u.uuid LIMIT 8`,
      project.uuid, project.uuid, like, asked, like, asked);
    return json(people.map(userPublic));
  });

  // A keeper inviting someone already in Papol. Nobody is put into a
  // project: the invitation is a line in their inbox and an email, as
  // often as they chose (src/emails.ts), and it is theirs to answer.
  // Inviting someone who asked to join is letting them in, as Accept is.
  // Inviting twice says nothing new, nor does inviting again someone who
  // answered Not now.
  router.on("POST", "/api/projects/:uuid/invitations", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const { project, member: mine } = await keeperIn(env, params.uuid, me);
    const data = await readJson<Row>(request);
    const check = validate.checking();
    const userUuid = check.string("user_uuid", data.user_uuid, { min: 1, max: 64 });
    check.done();
    const user = await one<User>(env.DB, "SELECT * FROM users WHERE uuid = ? AND deleted_at IS NULL", userUuid);
    if (!user) refuse(404, "User not found");
    const [already, ask, invitation] = await Promise.all([
      one<Member>(env.DB, "SELECT * FROM project_members WHERE project_uuid = ? AND user_uuid = ?", project.uuid, user.uuid),
      one<Row>(env.DB, "SELECT uuid FROM project_asks WHERE project_uuid = ? AND user_uuid = ?", project.uuid, user.uuid),
      one<Row>(env.DB, "SELECT uuid, withdrawn_at FROM project_invitations WHERE project_uuid = ? AND user_uuid = ?", project.uuid, user.uuid),
    ]);
    const at = now();
    if (already) {
      // In already: nothing to ask.
    } else if (ask) {
      await batch(env.DB, [
        ...joining(env, project, user.uuid, at),
        notice(env, user.uuid, `${me.display_name} let you into ${project.name}.`, "project_accepted", me, `/project/${project.uuid}`, at, newUuid(), project.uuid),
      ]);
    } else if (invitation) {
      if (invitation.withdrawn_at) await statement(env.DB, "UPDATE project_invitations SET withdrawn_at = NULL WHERE uuid = ?", invitation.uuid).run();
    } else {
      const site = (await siteUrl(env)).replace(/\/$/, "");
      const line = newUuid();
      const mail = await queueEmail(env.DB, "project_invitation", user, `${me.display_name} invites you to ${project.name} on Papol`,
        [`${me.display_name}${me.affiliation ? ` (${me.affiliation})` : ""} invites you to ${project.name} on Papol.`,
          ...(project.description ? ["", project.description] : []), "",
          `Answer in your inbox: ${site}/inbox`, "", "— Papol"].join("\n"), line);
      await batch(env.DB, [
        insert(env.DB, "project_invitations", { uuid: newUuid(), project_uuid: project.uuid, user_uuid: user.uuid, invited_by: me.uuid, created_at: at, declined_at: null, withdrawn_at: null }),
        notice(env, user.uuid, `${me.display_name} invites you to join ${project.name}.`, "project_invitation", me, `/project/${project.uuid}`, at, line, project.uuid),
        ...(mail ? [mail.statement] : []),
      ]);
      if (mail) await wake(env, mail.wake);
    }
    return json(await projectOut(env, project, me, mine));
  });

  // A keeper taking an invitation back. One still waiting is gone, and
  // its line leaves the invited one's inbox; one answered Not now is kept,
  // unshown, so that inviting again is not a second invitation.
  router.on("DELETE", "/api/projects/:uuid/invitations/:user", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const { project, member: mine } = await keeperIn(env, params.uuid, me);
    const invitation = await one<Row>(env.DB, "SELECT uuid, declined_at FROM project_invitations WHERE project_uuid = ? AND user_uuid = ? AND withdrawn_at IS NULL", project.uuid, params.user);
    if (!invitation) refuse(404, "They are not invited");
    await batch(env.DB, [
      invitation!.declined_at
        ? statement(env.DB, "UPDATE project_invitations SET withdrawn_at = ? WHERE uuid = ?", now(), invitation!.uuid)
        : statement(env.DB, "DELETE FROM project_invitations WHERE uuid = ?", invitation!.uuid),
      invitationGone(env, project, params.user),
    ]);
    return json(await projectOut(env, project, me, mine));
  });

  // The invited one's answer. Accept makes them a member at once and the
  // keeper's inbox says so; having said Not now, they can still accept
  // while the invitation stands.
  router.on("POST", "/api/projects/:uuid/invitation/accept", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const project = await liveProject(env, params.uuid);
    const invitation = await one<Row>(env.DB, "SELECT uuid FROM project_invitations WHERE project_uuid = ? AND user_uuid = ? AND withdrawn_at IS NULL", project.uuid, me.uuid);
    if (!invitation) refuse(404, "You are not invited to this project");
    const at = now();
    const keepers = await all<{ user_uuid: string }>(env.DB, "SELECT user_uuid FROM project_members WHERE project_uuid = ? AND is_keeper = 1", project.uuid);
    await batch(env.DB, [
      ...joining(env, project, me.uuid, at),
      ...keepers.map((k) => notice(env, k.user_uuid, `${me.display_name} joined ${project.name}.`, "project_joined", me, `/project/${project.uuid}`, at, newUuid(), project.uuid)),
    ]);
    return json(await projectOut(env, project, me, await membership(env, project, me)));
  });

  // Not now. Nothing is said to the keeper, then or ever.
  router.on("POST", "/api/projects/:uuid/invitation/decline", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const project = await liveProject(env, params.uuid);
    const invitation = await one<Row>(env.DB, "SELECT uuid FROM project_invitations WHERE project_uuid = ? AND user_uuid = ? AND declined_at IS NULL AND withdrawn_at IS NULL", project.uuid, me.uuid);
    if (!invitation) refuse(404, "You are not invited to this project");
    await batch(env.DB, [
      statement(env.DB, "UPDATE project_invitations SET declined_at = ? WHERE uuid = ?", now(), invitation!.uuid),
      invitationGone(env, project, me.uuid),
    ]);
    return json({ declined: true });
  });

  // A keeper answering someone who asked to join. Accept lets them in at
  // once and their inbox says so. Not now is quiet: the asker is never
  // told, and the keeper can still invite them by name.
  router.on("POST", "/api/projects/:uuid/asks/:user/accept", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const { project, member: mine } = await keeperIn(env, params.uuid, me);
    const ask = await one<Row>(env.DB,
      `SELECT a.uuid FROM project_asks a JOIN users u ON u.uuid = a.user_uuid AND u.deleted_at IS NULL
       WHERE a.project_uuid = ? AND a.user_uuid = ?`, project.uuid, params.user);
    if (!ask) refuse(404, "They have not asked to join");
    const at = now();
    await batch(env.DB, [
      ...joining(env, project, params.user, at),
      notice(env, params.user, `${me.display_name} let you into ${project.name}.`, "project_accepted", me, `/project/${project.uuid}`, at, newUuid(), project.uuid),
    ]);
    return json(await projectOut(env, project, me, mine));
  });

  router.on("POST", "/api/projects/:uuid/asks/:user/decline", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const { project, member: mine } = await keeperIn(env, params.uuid, me);
    const ask = await one<Row>(env.DB, "SELECT uuid FROM project_asks WHERE project_uuid = ? AND user_uuid = ? AND declined_at IS NULL", project.uuid, params.user);
    if (!ask) refuse(404, "They have not asked to join");
    await batch(env.DB, [
      statement(env.DB, "UPDATE project_asks SET declined_at = ? WHERE uuid = ?", now(), ask!.uuid),
      askGone(env, project, params.user),
    ]);
    return json(await projectOut(env, project, me, mine));
  });

  // A member's own choices in the project: whether it reads their digs
  // and ink on papers they keep on a private shelf, the colour they see
  // it in in their nook, and whether its papers and boards are listed
  // there. Any of them; nobody chooses one for another, the keeper
  // included.
  router.on("PUT", "/api/projects/:uuid/membership", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const { project, member: mine } = await memberIn(env, params.uuid, me);
    const data = await readJson<Row>(request);
    const check = validate.checking();
    if (data.shows_private_shelf === undefined && data.color === undefined && data.shows_in_nook === undefined && data.shows_in_lounge === undefined) refuse(422, "shows_private_shelf, shows_in_nook, shows_in_lounge or color is required");
    if (data.shows_in_lounge !== undefined) mine.shows_in_lounge = check.boolean("shows_in_lounge", data.shows_in_lounge) ? 1 : 0;
    if (data.shows_in_nook !== undefined) mine.shows_in_nook = check.boolean("shows_in_nook", data.shows_in_nook) ? 1 : 0;
    if (data.shows_private_shelf !== undefined) mine.shows_private_shelf = check.boolean("shows_private_shelf", data.shows_private_shelf) ? 1 : 0;
    if (data.color !== undefined) mine.color = (check.string("color", data.color, { pattern: validate.COLOR }) ?? mine.color).toLowerCase();
    check.done();
    // Saying any of the three is the answer to what joining asks.
    if (data.shows_private_shelf !== undefined || data.shows_in_nook !== undefined || data.shows_in_lounge !== undefined) mine.chose_at ??= now();
    await batch(env.DB, [statement(env.DB, "UPDATE project_members SET shows_private_shelf = ?, shows_in_nook = ?, shows_in_lounge = ?, chose_at = ?, color = ? WHERE uuid = ?", mine.shows_private_shelf, mine.shows_in_nook, mine.shows_in_lounge, mine.chose_at, mine.color, mine.uuid)]);
    return json(await projectOut(env, project, me, mine));
  });

  router.on("PUT", "/api/projects/:uuid/members/:user", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const { project, member: mine } = await keeperIn(env, params.uuid, me);
    const data = await readJson<Row>(request);
    const check = validate.checking();
    const isKeeper = check.boolean("is_keeper", data.is_keeper);
    check.done();
    const member = await one<Member>(env.DB, "SELECT * FROM project_members WHERE project_uuid = ? AND user_uuid = ?", project.uuid, params.user);
    if (!member) refuse(404, "Not a member of this project");
    // A project has one keeper. Making someone keeper hands it to them;
    // the keeper stops being one only by handing it on.
    if (!isKeeper) refuse(400, member.is_keeper ? "A project has one keeper: make another member keeper to hand it on" : "Not the keeper");
    if (member.is_keeper) return json(await projectOut(env, project, me, mine));
    await batch(env.DB, [
      statement(env.DB, "UPDATE project_members SET is_keeper = 0 WHERE project_uuid = ? AND is_keeper = 1", project.uuid),
      statement(env.DB, "UPDATE project_members SET is_keeper = 1 WHERE uuid = ?", member.uuid),
      touched(env, project),
    ]);
    return json(await projectOut(env, project, me, { ...mine, is_keeper: 0 }));
  });

  // Leaving, or a keeper removing someone. What they added stays.
  router.on("DELETE", "/api/projects/:uuid/members/:user", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const { project, member: mine } = await memberIn(env, params.uuid, me);
    if (params.user !== me.uuid && !mine.is_keeper) refuse(403, "Only a keeper can do that");
    const member = params.user === me.uuid ? mine
      : await one<Member>(env.DB, "SELECT * FROM project_members WHERE project_uuid = ? AND user_uuid = ?", project.uuid, params.user);
    if (!member) refuse(404, "Not a member of this project");
    await batch(env.DB, await leaving(env, project, member));
    return json({ message: params.user === me.uuid ? "Left the project" : "Member removed" });
  });

  // --------------------------------------------------------------- papers

  // A member adds a paper they hold. Their copy stays where it is.
  // A board for the project: made by a member and edited by all the
  // members. It is the project's, not its maker's: on no shelf and in no
  // replica (boardReplica), so nobody's nook holds it.
  router.on("POST", "/api/projects/:uuid/boards", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const { project } = await memberIn(env, params.uuid, me);
    if (!project.shows_boards) refuse(403, "This project's boards are turned off");
    const data = await readJson<Row>(request);
    const check = validate.checking();
    const name = check.string("name", data.name, { min: 1, max: limits.text.board_name });
    check.done();
    const at = now();
    const board: Row = {
      uuid: newUuid(), user_uuid: me.uuid, shelf_uuid: null, name: tidy(name!),
      description: null, created_at: at, updated_at: at, revision: 0, deleted_at: null,
    };
    await batch(env.DB, [
      ...await writeSynced(env.DB, "boards", board, null, true),
      insert(env.DB, "project_boards", { uuid: newUuid(), project_uuid: project.uuid, board_uuid: board.uuid, created_at: at }),
      touched(env, project),
    ]);
    return json(await boardOut(env, board as never, { canEdit: true }));
  });

  router.on("POST", "/api/projects/:uuid/papers", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const { project, member } = await memberIn(env, params.uuid, me);
    const data = await readJson<Row>(request);
    const check = validate.checking();
    const digest = check.string("paper_sha256", data.paper_sha256, { pattern: DIGEST });
    check.done();
    if (!(await one(env.DB, "SELECT 1 FROM copies WHERE user_uuid = ? AND paper_sha256 = ? AND deleted_at IS NULL AND kept", me.uuid, digest))) {
      refuse(400, "Add the paper to your nook first");
    }
    // A project the admin said has aids prepared unasked: the paper waits
    // for this member's browser to send its text (`aids_wanted`, which
    // tells the page to send it now).
    let wanted: D1PreparedStatement[] = [];
    if (!(await one(env.DB, "SELECT 1 FROM project_papers WHERE project_uuid = ? AND paper_sha256 = ?", project.uuid, digest))) {
      const at = now();
      wanted = await wantedByProject(env, project, digest!, me, at);
      await batch(env.DB, [
        insert(env.DB, "project_papers", { uuid: newUuid(), project_uuid: project.uuid, paper_sha256: digest, added_by: me.uuid, added_at: at }),
        touched(env, project),
        ...wanted,
      ]);
    }
    return json({ ...await projectOut(env, project, me, member), ...(wanted.length ? { aids_wanted: true } : {}) });
  });

  // A paper with the project on: every member's anchors, ink and clips on
  // it, each saying whose, and the digs already open on them. Read only;
  // an annotation is written through its author's own routes. Joining is
  // trust, as the copies are: what a member left on a project's paper is
  // what the project reads.
  router.on("GET", "/api/projects/:uuid/papers/:sha256/annotations", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const { project, member } = await memberIn(env, params.uuid, me);
    const digest = params.sha256.toLowerCase();
    // Whether the project holds the paper, who is in it, the marks on the
    // paper and the reader's shelf for it, in one trip.
    const [held, members, rows, shelves] = (await env.DB.batch<Row>([
      statement(env.DB, "SELECT 1 FROM project_papers WHERE project_uuid = ? AND paper_sha256 = ?", project.uuid, digest),
      membersStatement(env, [project.uuid]),
      statement(env.DB,
        `SELECT a.*, ${shownIn("m", "a.paper_sha256")} AS shared FROM annotations a JOIN project_members m ON m.user_uuid = a.user_uuid AND m.project_uuid = ?
         WHERE a.paper_sha256 = ? AND a.deleted_at IS NULL AND a.kind != 'note' ORDER BY a.created_at, a.uuid`, project.uuid, digest),
      // Which shelf the reader keeps the paper on decides whether the project
      // sees their digs and ink, unless they chose that it reads what is on
      // their private shelves too; none while they don't keep it.
      statement(env.DB,
        `SELECT s.is_public FROM copies c JOIN shelves s ON s.uuid = c.shelf_uuid AND s.deleted_at IS NULL
         WHERE c.user_uuid = ? AND c.paper_sha256 = ? AND c.deleted_at IS NULL LIMIT 1`, me.uuid, digest),
    ])).map((r) => r.results) as [Row[], (Member & Row)[], Row[], Row[]];
    if (!held.length) refuse(404, "That paper is not in this project");
    const shelf = shelves[0] ?? null;
    const people = new Map(members.map((m) => [m.user_uuid, userPublic({ ...m, uuid: m.user_uuid })]));
    const paperKey = `paper:${digest}`;
    const pins = await pinsOf(env, project.uuid, me, member, [paperKey, ...rows.map((a) => `annotation:${a.uuid}`)]);
    const { [paperKey]: paperPin, ...annotationPins } = pins;
    // Of the others' marks, only ink is shared, and only while its author's
    // writing on the paper is shown here (shownIn). Their anchors and clips are never
    // drawn. A mark not drawn that carries a dig the reader can see is sent
    // as a place alone, so the dig stands level with it in the margin.
    const drawn = (a: Row) => a.user_uuid === me.uuid || (a.kind === "ink" && Boolean(Number(a.shared)));
    const shown = rows.filter(drawn);
    const places = rows.filter((a) => !drawn(a) && `annotation:${a.uuid}` in annotationPins);
    const out = (a: Row) => { const { shared: _shared, ...rest } = a; return { ...annotationOut(rest), user: people.get(String(a.user_uuid)) ?? null }; };
    return json({
      project: { uuid: project.uuid, name: project.name, members: members.map((projectMember) => memberOut(projectMember)) },
      me: me.uuid,
      annotations: shown.map(out),
      places: places.map(out),
      digs: Object.fromEntries(Object.entries(annotationPins).map(([key, pin]) => [key.slice("annotation:".length), pin])),
      // The digs on the paper itself, which head the viewer's margin.
      paper_digs: paperPin ?? null,
      my_shelf: shelf ? (Number(shelf.is_public) ? "public" : "private") : null,
      shows_private_shelf: Boolean(member.shows_private_shelf),
    });
  });

  // Whoever added a paper, or a keeper, can take it out again.
  router.on("DELETE", "/api/projects/:uuid/papers/:sha256", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const { project, member } = await memberIn(env, params.uuid, me);
    const entry = await one<{ uuid: string; added_by: string }>(env.DB,
      "SELECT uuid, added_by FROM project_papers WHERE project_uuid = ? AND paper_sha256 = ?", project.uuid, params.sha256.toLowerCase());
    if (!entry) refuse(404, "That paper is not in this project");
    if (entry.added_by !== me.uuid && !member.is_keeper) refuse(403, "Only whoever added it, or a keeper, can take it out");
    await batch(env.DB, [
      statement(env.DB, "DELETE FROM project_papers WHERE uuid = ?", entry.uuid),
      touched(env, project),
    ]);
    return json(await projectOut(env, project, me, member));
  });
}

// What a member's projects hold, for their own nook. Every paper says
// which of their projects it is in, so one they keep wears those colours;
// `shown` marks a project whose member chose to have it listed in their
// nook (shows_in_nook), whose papers they do not keep and whose boards
// are then listed there too. Theirs alone: a project's contents are for
// its members.
export function projectHoldingsStatements(env: Env, userUuid: string): D1PreparedStatement[] {
  const mine = `JOIN project_members m ON m.project_uuid = pr.uuid AND m.user_uuid = ?`;
  return [
    statement(env.DB,
      `SELECT pp.project_uuid, pp.paper_sha256, pp.added_at, m.shows_in_nook AS shown, p.title, p.authors, p.journal, p.year
       FROM project_papers pp JOIN projects pr ON pr.uuid = pp.project_uuid AND pr.deleted_at IS NULL ${mine}
       JOIN papers p ON p.sha256 = pp.paper_sha256 AND p.deleted_at IS NULL
       ORDER BY pp.added_at DESC, pp.uuid`, userUuid),
    statement(env.DB,
      `SELECT b.uuid, b.name, b.updated_at, pb.project_uuid,
              (SELECT count(*) FROM board_items i WHERE i.board_uuid = b.uuid AND i.deleted_at IS NULL AND NOT i.staged) AS item_count
       FROM project_boards pb JOIN projects pr ON pr.uuid = pb.project_uuid AND pr.deleted_at IS NULL ${mine} AND m.shows_in_nook AND pr.shows_boards = 1
       JOIN boards b ON b.uuid = pb.board_uuid AND b.deleted_at IS NULL
       ORDER BY b.updated_at DESC, b.uuid DESC`, userUuid),
  ];
}

// The projects a user is in, as their nook lists them to whoever reads
// it: the private ones only to someone they are told to (toldTo). Each
// with how much in it is new to the reader.
export async function projectsOfUser(env: Env, userUuid: string, me: User) {
  const projects = await all<Project>(env.DB,
    `SELECT p.* FROM projects p JOIN project_members m ON m.project_uuid = p.uuid
     WHERE m.user_uuid = ?1 AND p.deleted_at IS NULL AND ${toldTo("p", "?2")} ORDER BY lower(p.name), p.uuid`, userUuid, me.uuid);
  // What is new to the reader in each of the projects they are in too:
  // the gold dot on the project in their nook's rail. A project's papers
  // and boards are not listed in a nook, so the dot is how the nook says
  // something happened there.
  const [members, counts] = await Promise.all([membersOf(env, projects.map((p) => p.uuid)), newCounts(env, me)]);
  return projects.map((p) => {
    const summary = summaryOut(p, members.filter((m) => m.project_uuid === p.uuid), me);
    // On someone's nook each of their projects says what it is about, to
    // whoever reads the nook: the one place a project's description is
    // told to someone who is not in it.
    return { ...summary, description: p.description, new_count: summary.is_member ? counts.get(p.uuid) ?? 0 : 0 };
  });
}

// A closing account's boards in projects that go on are handed to the
// member who keeps the project longest (or, with no keeper, was there
// first). The board stays the project's, in no replica.
export async function handOnProjectBoards(env: Env, userUuid: string): Promise<number> {
  const boards = await all<Row>(env.DB,
    `SELECT b.*, pb.project_uuid FROM boards b JOIN project_boards pb ON pb.board_uuid = b.uuid
     JOIN projects p ON p.uuid = pb.project_uuid AND p.deleted_at IS NULL WHERE b.user_uuid = ?`, userUuid);
  let handed = 0;
  for (const board of boards) {
    const heir = await one<{ user_uuid: string }>(env.DB,
      "SELECT user_uuid FROM project_members WHERE project_uuid = ? AND user_uuid != ? ORDER BY is_keeper DESC, joined_at, uuid LIMIT 1",
      board.project_uuid, userUuid);
    if (!heir) continue;
    const { project_uuid: _, ...row } = board;
    row.user_uuid = heir.user_uuid;
    await batch(env.DB, await writeSynced(env.DB, "boards", row, null, false));
    handed++;
  }
  return handed;
}

// A closing account leaves each project as a member leaving would, except
// that a project must not be stuck without a keeper: the earliest to have
// joined of those left is given it.
export async function leaveAllProjects(env: Env, userUuid: string): Promise<D1PreparedStatement[]> {
  // Their memberships go first, so the one keeper a project may have is
  // never two for a moment.
  const statements: D1PreparedStatement[] = [statement(env.DB, "DELETE FROM project_members WHERE user_uuid = ?", userUuid)];
  for (const member of await all<Member>(env.DB, "SELECT * FROM project_members WHERE user_uuid = ?", userUuid)) {
    const others = await all<Member>(env.DB, "SELECT * FROM project_members WHERE project_uuid = ? AND user_uuid != ? ORDER BY joined_at, uuid",
      member.project_uuid, userUuid);
    if (!others.length) {
      statements.push(statement(env.DB, "UPDATE projects SET deleted_at = ?, invite_code = NULL, updated_at = ? WHERE uuid = ?", now(), now(), member.project_uuid));
    } else if (member.is_keeper && !others.some((m) => m.is_keeper)) {
      statements.push(statement(env.DB, "UPDATE project_members SET is_keeper = 1 WHERE uuid = ?", others[0].uuid));
    }
  }
  return statements;
}
