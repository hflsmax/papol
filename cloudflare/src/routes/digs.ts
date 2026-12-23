// Digs: one person's writing about one thing a project holds: a paper, a
// card on one of its boards, or an annotation a member left on one of its
// papers (an anchor, ink or a clip). Never the project itself, a board as
// a whole, another dig, or a post in one.
//
// A dig carries its owner's own text: digging is writing it, and the
// text carries pictures and files its owner attached. A thing holds one
// dig per person. Anyone who can see a dig can post in it, its owner
// from the start; that is the other act. The dig stays until its owner removes it, whatever
// is taken back from it. Only its writer changes or removes what they
// wrote; being a keeper grants nothing over others' words.
//
// A thought is its member's dig on the paper, and a board as a whole is
// not dug.
//
// A dig on a paper, or on a mark on one, is its writer's own, never a
// project's: the people they share a project with see it there, and post
// in it, while the writer's writing on the paper is shown there (shownIn:
// on a public shelf, or not in their nook at all, or on a private shelf
// they chose to show that project) and the project holds it (inProject). Otherwise it is theirs alone, to read and to post in.
// Nobody needs a paper in their nook to dig it. A dig on a card belongs to its project.
// What someone writes at a place on a page, or about a paper, is always a
// dig.
//
// A post is written as a reply in a thread is (threads.ts): words, and
// pictures and files attached, and someone named in the words, "@Ana
// Reyes". Whoever writes names only someone who sees the dig: a friend of
// theirs, or someone in a project with them that holds it. So nobody is
// told of something they cannot read; each is told once.

import limits from "../../../config/app_limits.json";
import { currentUser, type User } from "../auth";
import { all, allIn, batch, insert, newUuid, now, one, statement, update, type Row } from "../db";
import { json, readJson, refuse, type Router } from "../http";
import * as validate from "../validate";
import { userPublic } from "./boards";
import { copyOf, holdPaper, paperOr404 } from "../papers/detail";
import { queueEmail, siteUrl, type Queued } from "../jobs/notifications";
import { wake } from "../jobs/queue";
import { blobKey, boardFileKey, stored } from "../files";
import { friendSees, friendsOf, notice, userLiteral } from "./friends";
import { asked, attachedFile, attaching, dropUnnamedFiles, fileOut } from "./threads";
import { reactionsIn } from "./reactions";
import { forgetDig, writeDig } from "../sync/write";
import { digsFrom, digsOf, excerpt, inProject, keeperIn, liveProject, memberIn, membership, projectLiteral, SUBJECT_COLUMNS, SUBJECT_JOINS, subjectOut, shownIn, type Member, type Project } from "./projects";

const DIGEST = /^[0-9a-f]{64}$/;

export interface Dig extends Row {
  uuid: string;
  user_uuid: string;
  project_uuid: string | null;
  subject: string;
  paper_sha256: string | null;
  board_item_uuid: string | null;
  annotation_uuid: string | null;
  text: string;
  edited_at: string | null;
  created_at: string;
  updated_at: string;
  // Its version, for its writer's replicas (sync/write.ts).
  revision?: number;
}

function postBody(value: unknown, field = "body"): string {
  const check = validate.checking();
  const body = check.string(field, value, { min: 1, max: limits.text.dig_post });
  check.done();
  return body!.trim() || refuse(422, `${field} is required`);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Whom `me` can name in a post in dig `d`: whoever else sees the dig (its
// writer, a friend of its writer's while it is shown to friends, a member
// of a project that holds it) and is a friend of theirs, or in such a
// project with them.
function mentionableIn(env: Env, me: User, dig: Dig): D1PreparedStatement {
  const mine = userLiteral(me.uuid);
  const holds = `EXISTS (SELECT 1 FROM project_members sm JOIN projects sp ON sp.uuid = sm.project_uuid AND sp.deleted_at IS NULL
    WHERE sm.user_uuid = u.uuid AND ${inProject("sm.project_uuid")})`;
  const together = `EXISTS (SELECT 1 FROM project_members sm JOIN project_members om ON om.project_uuid = sm.project_uuid AND om.user_uuid = ${mine}
    JOIN projects sp ON sp.uuid = sm.project_uuid AND sp.deleted_at IS NULL
    WHERE sm.user_uuid = u.uuid AND ${inProject("sm.project_uuid")})`;
  // Asked of the few who could be named, the writer's friends and those in
  // a project with them, never of everyone.
  return statement(env.DB,
    `SELECT ${PERSON} FROM digs d JOIN users u ON u.uuid IN (SELECT * FROM ${friendsOf(mine)}
         UNION SELECT fm.user_uuid FROM project_members fm JOIN project_members mm ON mm.project_uuid = fm.project_uuid AND mm.user_uuid = ${mine})
     WHERE d.uuid = ? AND u.deleted_at IS NULL AND u.uuid != ${mine}
       AND (u.uuid = d.user_uuid OR ${friendSees("u.uuid")} OR ${holds})
       AND (u.uuid IN ${friendsOf(mine)} OR ${together})
     ORDER BY lower(u.display_name), u.uuid`, dig.uuid);
}

async function mentionable(env: Env, me: User, dig: Dig): Promise<Row[]> {
  return (await mentionableIn(env, me, dig).all<Row>()).results;
}

// What a post carries and whom it names, by post, for every post in a
// dig, and whom the reader can name there: read in one go.
type Named = { uuid: string; name: string };
function carriedStatements(env: Env, dig: Dig, me: User): D1PreparedStatement[] {
  return [
    statement(env.DB, "SELECT uuid, post_uuid, sha256, name, mime, size FROM dig_post_files WHERE dig_uuid = ? ORDER BY position", dig.uuid),
    statement(env.DB, "SELECT post_uuid, user_uuid, name FROM dig_mentions WHERE dig_uuid = ? ORDER BY created_at, uuid", dig.uuid),
    mentionableIn(env, me, dig),
  ];
}
function carriedFrom(attached: Row[], mentions: Row[], people: Row[]) {
  const files = new Map<string, Row[]>();
  const named = new Map<string, Named[]>();
  for (const row of attached) files.set(String(row.post_uuid), [...(files.get(String(row.post_uuid)) ?? []), row]);
  for (const row of mentions) named.set(String(row.post_uuid), [...(named.get(String(row.post_uuid)) ?? []), { uuid: String(row.user_uuid), name: String(row.name) }]);
  return { files, named, people };
}
// What a dig's own words carry is kept where its posts' files are, under
// the dig's own uuid where a post's would be: it is read with them, and
// goes with the dig wherever a dig's files go.
function ownFiles(env: Env, dig: Dig, files: Map<string, Row[]>) {
  return (files.get(dig.uuid) ?? []).map((f) => fileOut(env, f, "dig-files"));
}
async function carriedIn(env: Env, dig: Dig, me: User) {
  const [attached, mentions, people] = (await env.DB.batch<Row>(carriedStatements(env, dig, me))).map((r) => r.results);
  return carriedFrom(attached, mentions, people);
}

// What naming people in a post comes to, as naming a friend in a thread
// does (threads.ts): the rows to keep, and a line in the inbox and an
// email for each one newly named. A name no longer in the words is a
// mention taken back; someone named before stays named while their name
// is there, and is not told again. A post just made (`news`) in a dig
// that is a line of their Lounge is marked there, and has no line in the
// inbox as well (inLounge); a post reworded is not news.
async function naming(env: Env, me: User, dig: Dig, project: Project | null, postUuid: string, words: string, wanted: string[], at: string, news: boolean) {
  const before = await all<Row>(env.DB, "SELECT uuid, user_uuid, name FROM dig_mentions WHERE post_uuid = ?", postUuid);
  const statements: D1PreparedStatement[] = [];
  const mails: Queued[] = [];
  const kept = new Set<string>();
  const named = new Set<string>();
  for (const row of before) {
    if (words.includes(`@${row.name}`)) kept.add(String(row.user_uuid));
    else statements.push(statement(env.DB, "DELETE FROM dig_mentions WHERE uuid = ?", row.uuid));
  }
  const fresh = wanted.filter((uuid) => !kept.has(uuid) && uuid !== me.uuid);
  if (fresh.length && words) {
    const site = (await siteUrl(env)).replace(/\/$/, "");
    const paper = dig.paper_sha256 ? await one<{ title: string }>(env.DB, "SELECT title FROM papers WHERE sha256 = ?", dig.paper_sha256) : null;
    const members = project ? new Set((await all<{ user_uuid: string }>(env.DB, "SELECT user_uuid FROM project_members WHERE project_uuid = ?", project.uuid)).map((m) => m.user_uuid)) : null;
    for (const person of await mentionable(env, me, dig)) {
      const uuid = String(person.uuid);
      if (!fresh.includes(uuid) || !words.includes(`@${person.display_name}`)) continue;
      statements.push(insert(env.DB, "dig_mentions", { uuid: newUuid(), dig_uuid: dig.uuid, post_uuid: postUuid, user_uuid: uuid, name: person.display_name, created_at: at }));
      named.add(uuid);
      // Where they read it: in the project, if they are in it, else on the paper's jacket.
      const link = project && (members!.has(uuid) || !dig.paper_sha256) ? `/project/${project.uuid}` : digLink(dig);
      const line = `${me.display_name} mentioned you in a dig${paper ? ` on ${paper.title}` : project ? ` in ${project.name}` : ""}.`;
      const them = await one<User>(env.DB, "SELECT * FROM users WHERE uuid = ? AND deleted_at IS NULL", uuid);
      const inInbox = news && them && (await inLounge(env, dig, them)) ? undefined : newUuid();
      if (inInbox) statements.push(notice(env, uuid, line, "mention", me, link, at, inInbox));
      const mail = them && await queueEmail(env.DB, "thread_activity", them, `${me.display_name} mentioned you on Papol`,
        [line, "", `“${excerpt(words)}”`, "", `Reply: ${site}${link}`, "", "— Papol"].join("\n"), inInbox);
      if (mail) mails.push(mail);
    }
  }
  return { statements: [...statements, ...mails.map((m) => m.statement)], wake: mails.flatMap((m) => m.wake), named };
}

// Whether a post just made in this dig is a line the Lounge marks for
// this user (room.ts isNews): a dig on a paper, outside a project, that
// they are in (they wrote it, posted in it or set an emoji in it) and
// can read, theirs or a friend's. What the Lounge marks is not said
// in the inbox too.
async function inLounge(env: Env, dig: Dig, them: User): Promise<boolean> {
  if (dig.project_uuid || !dig.paper_sha256) return false;
  if (!(await one(env.DB, "SELECT 1 FROM papers WHERE sha256 = ? AND deleted_at IS NULL", dig.paper_sha256))) return false;
  if (dig.user_uuid === them.uuid) return true;
  if (!(await one(env.DB, `SELECT 1 FROM dig_posts WHERE dig_uuid = ?1 AND user_uuid = ?2 UNION ALL SELECT 1 FROM dig_reactions WHERE dig_uuid = ?1 AND user_uuid = ?2 LIMIT 1`, dig.uuid, them.uuid))) return false;
  return Boolean(await one(env.DB, `SELECT 1 FROM digs d WHERE d.uuid = ? AND ${friendSees(userLiteral(them.uuid))}`, dig.uuid));
}

export interface Subject {
  subject: string;
  paper_sha256: string | null;
  board_item_uuid: string | null;
  annotation_uuid: string | null;
}

const NONE = { paper_sha256: null, board_item_uuid: null, annotation_uuid: null };

async function paperIn(env: Env, project: Project, value: string): Promise<string> {
  const digest = value.toLowerCase();
  if (!DIGEST.test(digest) || !(await one(env.DB, "SELECT 1 FROM project_papers WHERE project_uuid = ? AND paper_sha256 = ?", project.uuid, digest))) {
    refuse(404, "That paper is not in this project");
  }
  return digest;
}

// Which subject a request names by its key, checked to be in the project.
// `reading` asks only for what is already written on it, not to dig it.
async function subjectOf(env: Env, project: Project, key: unknown, me: User, reading = false): Promise<Subject> {
  if (typeof key !== "string" || !key) return refuse(422, "Say what the dig is about");
  const [kind, first, second] = key.split(":");
  if (kind === "paper" && first && second === undefined) {
    const digest = await paperIn(env, project, first);
    return { ...NONE, subject: `paper:${digest}`, paper_sha256: digest };
  }
  if (kind === "card" && first && second === undefined) {
    const card = await one(env.DB,
      `SELECT 1 FROM board_items bi JOIN project_boards pb ON pb.board_uuid = bi.board_uuid JOIN boards b ON b.uuid = bi.board_uuid
       WHERE bi.uuid = ? AND pb.project_uuid = ? AND bi.deleted_at IS NULL AND b.deleted_at IS NULL`, first, project.uuid);
    if (!card || !project.shows_boards) refuse(404, "That card is not on this project's boards");
    return { ...NONE, subject: `card:${first}`, board_item_uuid: first };
  }
  // A mark on one of the project's papers that the member can see there:
  // one of their own, or another member's ink, which is shared while its
  // author's writing on the paper is shown there (shownIn). Anchors and clips are never
  // shared, so only their author digs them. A mark is its author's alone to
  // change; what is written at it is a dig. The dig its author wrote at an
  // anchor or a clip is read in the project as any dig of theirs is
  // (inProject), so a member reading is answered for a mark that carries
  // one, though the mark itself is not theirs to see or to dig.
  if (kind === "annotation" && first && second === undefined) {
    const dug = reading ? `OR EXISTS (SELECT 1 FROM digs d WHERE d.annotation_uuid = a.uuid AND ${inProject("pp.project_uuid")})` : "";
    const annotation = await one<{ paper_sha256: string }>(env.DB,
      `SELECT a.paper_sha256 FROM annotations a
       JOIN project_papers pp ON pp.paper_sha256 = a.paper_sha256 AND pp.project_uuid = ?
       JOIN project_members m ON m.user_uuid = a.user_uuid AND m.project_uuid = pp.project_uuid
       WHERE a.uuid = ? AND a.deleted_at IS NULL AND a.kind != 'note'
         AND (a.user_uuid = ? OR (a.kind = 'ink' AND ${shownIn("m", "a.paper_sha256")}) ${dug})`, project.uuid, first, me.uuid);
    if (!annotation) refuse(404, "That annotation is not on one of this project's papers");
    return { ...NONE, subject: `annotation:${first}`, paper_sha256: annotation!.paper_sha256, annotation_uuid: first };
  }
  return refuse(422, "That is not something a dig can be about");
}

// Which subject a dig of one's own names: a paper Papol holds, in their
// nook or not, or one of their own anchors, ink or clips on a paper.
async function ownSubjectOf(env: Env, me: User, key: unknown): Promise<Subject> {
  if (typeof key !== "string" || !key) return refuse(422, "Say what the dig is about");
  const [kind, first, second] = key.split(":");
  if (kind === "paper" && first && second === undefined) {
    const digest = first.toLowerCase();
    if (!DIGEST.test(digest) || !(await one(env.DB, "SELECT 1 FROM papers WHERE sha256 = ? AND deleted_at IS NULL", digest))) refuse(404, "Paper not found");
    return { ...NONE, subject: `paper:${digest}`, paper_sha256: digest };
  }
  if (kind === "annotation" && first && second === undefined) {
    const annotation = await one<{ paper_sha256: string }>(env.DB,
      "SELECT paper_sha256 FROM annotations WHERE uuid = ? AND user_uuid = ? AND deleted_at IS NULL", first, me.uuid);
    if (!annotation) refuse(404, "That annotation is not yours");
    return { ...NONE, subject: `annotation:${first}`, paper_sha256: annotation!.paper_sha256, annotation_uuid: first };
  }
  return refuse(422, "That is not something a dig can be about");
}

// A dig of one's own, read the way a project's are: nothing in it is new.
const OWN: Member = { seen_at: "9999" } as Member;

// Where a line about a dig leads: the paper's jacket, at that dig
// (PaperJacket.jsx scrolls to it).
export const digLink = (dig: Dig) => `/paper/${String(dig.paper_sha256).slice(0, 32)}#dig-${dig.uuid}`;

async function ownDigsOn(env: Env, me: User, subject: string) {
  const { results } = await statement(env.DB,
    `SELECT d.*, ${SUBJECT_COLUMNS}, 0 AS post_count, 0 AS unread, d.user_uuid AS voices
     FROM digs d ${SUBJECT_JOINS} WHERE d.project_uuid IS NULL AND d.user_uuid = ? AND d.subject = ?`, me.uuid, subject).all<Row>();
  return { rows: results, digs: await digsFrom(env, results, me) };
}

// The member's own dig on a subject: on a card, the one written in the
// project; on a paper or a mark, their own, wherever it is read.
function mine(env: Env, project: Project, subject: Subject, me: User) {
  return subject.board_item_uuid
    ? one<Dig>(env.DB, "SELECT * FROM digs WHERE project_uuid = ? AND subject = ? AND user_uuid = ?", project.uuid, subject.subject, me.uuid)
    : one<Dig>(env.DB, "SELECT * FROM digs WHERE project_uuid IS NULL AND subject = ? AND user_uuid = ?", subject.subject, me.uuid);
}

function subjectStatement(env: Env, projectUuid: string | null, subject: Subject): D1PreparedStatement {
  return statement(env.DB,
    `SELECT d.*, ${SUBJECT_COLUMNS}
     FROM (SELECT ? AS subject, ? AS project_uuid, ? AS paper_sha256, ? AS board_item_uuid, ? AS annotation_uuid) d
     ${SUBJECT_JOINS}`,
    subject.subject, projectUuid, subject.paper_sha256, subject.board_item_uuid, subject.annotation_uuid);
}
async function subjectRow(env: Env, projectUuid: string | null, subject: Subject): Promise<Row> {
  return (await subjectStatement(env, projectUuid, subject).first<Row>())!;
}

// A dig and where it is read. A dig on a card is read in its project. A
// dig on a paper or a mark is its writer's, read in a project of the
// reader's that sees it (inProject), by a friend of its writer while the
// writing on the paper is shown (friendSees), or, by its writer, outside
// any. Whoever is answered here sees the dig, its posts and their
// reactions, and can post in it: its writer too, from the start.
export async function openDig(env: Env, uuid: string, me: User): Promise<{ dig: Dig; project: Project | null; member: Member }> {
  const dig = await one<Dig>(env.DB, "SELECT * FROM digs WHERE uuid = ?", uuid);
  if (!dig) return refuse(404, "Dig not found");
  if (dig.project_uuid === null) {
    const seen = await one<{ project_uuid: string }>(env.DB,
      `SELECT m.project_uuid FROM project_members m JOIN projects pr ON pr.uuid = m.project_uuid AND pr.deleted_at IS NULL, digs d
       WHERE d.uuid = ? AND m.user_uuid = ? AND ${inProject("m.project_uuid")} ORDER BY m.joined_at, m.uuid LIMIT 1`, dig.uuid, me.uuid);
    if (seen) {
      const project = await liveProject(env, seen.project_uuid);
      return { dig, project, member: await membership(env, project, me) };
    }
    if (dig.user_uuid === me.uuid) return { dig, project: null, member: OWN };
    if (!(await one(env.DB, `SELECT 1 FROM digs d WHERE d.uuid = ? AND ${friendSees(userLiteral(me.uuid))}`, dig.uuid))) refuse(404, "Dig not found");
    return { dig, project: null, member: OWN };
  }
  const { project, member } = await memberIn(env, dig!.project_uuid, me);
  // A dig written in a project is on a card of one of its boards, and is
  // kept unread while the project's boards are off.
  if (!project.shows_boards) refuse(404, "Dig not found");
  return { dig: dig!, project, member };
}

// The digs a reading's link carries (papers/sharables.ts): its sharer's
// own, on their marks on the paper, as a card reads a dig. Whoever holds
// the link reads them with no account, so each is its writer's words and
// nothing of anyone else's: what they wrote and attached, and what they
// posted under it themselves. Nobody's emoji, nobody else's posts, nobody
// to name, and no way to post.
export async function readingDigs(env: Env, sharer: Row, paperSha256: string) {
  const digs = await all<Dig>(env.DB,
    `SELECT d.* FROM digs d JOIN annotations an ON an.uuid = d.annotation_uuid
     WHERE d.project_uuid IS NULL AND d.user_uuid = ? AND d.paper_sha256 = ?
       AND an.user_uuid = d.user_uuid AND an.paper_sha256 = d.paper_sha256 AND an.deleted_at IS NULL
     ORDER BY d.created_at, d.uuid`, sharer.uuid, paperSha256);
  const uuids = digs.map((dig) => dig.uuid);
  const [posts, attached] = await Promise.all([
    allIn<Row>(env.DB, uuids, (marks) => `SELECT * FROM dig_posts WHERE dig_uuid IN (${marks}) AND user_uuid = ? ORDER BY created_at, uuid`, (part) => [...part, sharer.uuid]),
    allIn<Row>(env.DB, uuids, (marks) => `SELECT uuid, dig_uuid, post_uuid, sha256, name, mime, size FROM dig_post_files WHERE dig_uuid IN (${marks}) ORDER BY position`),
  ]);
  const owner = userPublic(sharer);
  const filesOf = (dig: Dig, holder: unknown) => attached.filter((f) => f.dig_uuid === dig.uuid && f.post_uuid === holder).map((f) => fileOut(env, f, "dig-files"));
  return digs.map((dig) => ({
    uuid: dig.uuid, annotation_uuid: dig.annotation_uuid, created_at: dig.created_at, updated_at: dig.updated_at,
    owner, is_mine: false, text: dig.text, edited_at: dig.edited_at, reactions: [], files: filesOf(dig, dig.uuid),
    can_post: false, mentionable: [],
    posts: posts.filter((p) => p.dig_uuid === dig.uuid).map((p) => ({
      uuid: p.uuid, user: owner, body: p.body, created_at: p.created_at, edited_at: p.edited_at, is_mine: false,
      files: filesOf(dig, p.uuid), mentions: [], reactions: [],
    })),
  }));
}

const PERSON = "u.uuid, u.display_name, u.affiliation, u.avatar_path, u.email, u.email_public";

// A dig as its card reads it: its owner's text, then every post in order.
async function digOut(env: Env, dig: Dig, project: Project | null, me: User) {
  return (await digsOut(env, [{ dig, project }], me))[0];
}

// Several digs read where one reader reads them all, each as its card
// reads it: everything they hold is asked for in one trip, and the emoji
// set on them in a second, however many they are.
const PER_DIG = 6;
type Read = { dig: Dig; project: { uuid: string; name: string } | null };
async function digsOut(env: Env, reads: Read[], me: User) {
  if (!reads.length) return [];
  const digs = reads.map((r) => r.dig);
  // The emoji set on each dig's own words, and on each post, asked for alongside.
  const reacting = reactionsIn(env, "dig", digs.map((dig) => dig.uuid), me);
  const read = (await env.DB.batch<Row>(digs.flatMap((dig) => [
    statement(env.DB,
      `SELECT dp.*, u.display_name, u.affiliation, u.avatar_path, u.email, u.email_public FROM dig_posts dp JOIN users u ON u.uuid = dp.user_uuid
       WHERE dp.dig_uuid = ? ORDER BY dp.created_at, dp.uuid`, dig.uuid),
    statement(env.DB, `SELECT ${PERSON} FROM users u WHERE u.uuid = ?`, dig.user_uuid),
    ...carriedStatements(env, dig, me),
    subjectStatement(env, dig.project_uuid, dig),
  ]))).map((r) => r.results);
  const reactions = await reacting;
  return reads.map(({ dig, project }, nth) => {
    const [posts, owners, attached, mentions, people, subjects] = read.slice(nth * PER_DIG, (nth + 1) * PER_DIG);
    const reacted = reactions.get(dig.uuid);
    const carried = carriedFrom(attached, mentions, people);
    const postOut = (p: Row) => ({
      uuid: p.uuid, user: userPublic({ ...p, uuid: p.user_uuid }), body: p.body,
      created_at: p.created_at, edited_at: p.edited_at, is_mine: p.user_uuid === me.uuid,
      files: (carried.files.get(String(p.uuid)) ?? []).map((f) => fileOut(env, f, "dig-files")), mentions: carried.named.get(String(p.uuid)) ?? [],
      reactions: reacted?.get(String(p.uuid)) ?? [],
    });
    return {
      uuid: dig.uuid, created_at: dig.created_at, updated_at: dig.updated_at,
      // Its version: a replica that holds a later one of its own shows its
      // own words (shared/api/projects.js).
      revision: dig.revision ?? 1,
      project: project && { uuid: project.uuid, name: project.name },
      subject: subjectOut(subjects[0]),
      owner: owners[0] ? userPublic(owners[0]) : null, is_mine: dig.user_uuid === me.uuid,
      text: dig.text, edited_at: dig.edited_at, reactions: reacted?.get("") ?? [],
      // What its writer attached to the dig's own words.
      files: ownFiles(env, dig, carried.files),
      // Whoever reads a dig may post in it, its writer included. Said for
      // the clients that once waited for a friend to post first.
      can_post: true,
      // Whom the reader can name in a post here.
      mentionable: carried.people.map(userPublic),
      posts: posts.map(postOut),
    };
  });
}

function newPost(dig: Dig, me: User, body: string, at: string, uuid = newUuid()): Row {
  return { uuid, dig_uuid: dig.uuid, user_uuid: me.uuid, body, created_at: at, edited_at: null };
}

// Every dig on each of the given subjects, folded into what one pin on it
// shows: how many digs and posts, whether any of it is new to this
// member, who wrote, and the dig the pin opens (their own, or else the
// latest). New is since the member last read that dig, wherever they read
// it (project_member_reads, one row by its key for each dig), as the
// project's lounge counts it. With no
// project, the reader's own digs outside any.
export async function pinsOf(env: Env, projectUuid: string | null, me: User, member: Member, subjects?: string[]) {
  // Every subject's digs are in one part of the list, so each pin's are
  // in the order asked for.
  const rows = await allIn<Row>(env.DB, subjects ?? [null],
    (marks) => `SELECT d.uuid, d.subject, d.user_uuid, d.text, d.created_at, coalesce(r.seen_at, ?) AS read_at
     FROM digs d LEFT JOIN project_member_reads r ON r.member_uuid = ? AND r.item_kind = 'dig' AND r.item_uuid = d.uuid
     WHERE ${projectUuid ? inProject(projectLiteral(projectUuid)) : "d.project_uuid IS NULL AND d.user_uuid = ?"} ${subjects ? `AND d.subject IN (${marks})` : ""}
     ORDER BY d.updated_at DESC, d.uuid`,
    (part) => [member.seen_at, member.uuid ?? "", ...(projectUuid ? [] : [me.uuid]), ...(subjects ? part : [])]);
  // The posts of all of them are read once, and counted here: how many,
  // how many another wrote since the reader last read the dig, and who
  // spoke. Asked of each dig in its own row, they were read three times.
  const posts = await allIn<Row>(env.DB, rows.map((d) => d.uuid),
    (marks) => `SELECT dig_uuid, user_uuid, created_at FROM dig_posts WHERE dig_uuid IN (${marks})`);
  const postsOf = new Map<string, Row[]>();
  for (const post of posts) postsOf.set(String(post.dig_uuid), [...(postsOf.get(String(post.dig_uuid)) ?? []), post]);
  for (const d of rows) {
    const under = postsOf.get(String(d.uuid)) ?? [];
    const theirs = (row: Row) => String(row.created_at) > String(d.read_at) && row.user_uuid !== me.uuid;
    d.post_count = under.length;
    d.unread = Number(theirs(d)) + under.filter(theirs).length;
    d.voices = [...new Set([String(d.user_uuid), ...under.map((post) => String(post.user_uuid))])].sort().join(",");
  }
  const people = await usersByUuid(env, rows.flatMap((d) => [String(d.user_uuid), ...String(d.voices ?? "").split(",").filter(Boolean)]));
  // The dig a pin opens on, the reader's own else the latest, in a line:
  // whose it is and how it begins.
  const lead = (d: Row) => ({ owner: people.get(String(d.user_uuid)) ?? null, excerpt: excerpt(String(d.text)) });
  // Each dig on the thing, oldest first: whose it is and whether it holds
  // news, for the viewer's margin to show one face per dig.
  type Each = { uuid: string; owner: unknown; created_at: string; is_new: boolean };
  const pins: Record<string, { uuid: string; mine: string | null; dig_count: number; post_count: number; unread: number; is_new: boolean; voices: unknown[]; lead: unknown; digs: Each[] }> = {};
  for (const d of rows) {
    const key = String(d.subject);
    const pin = pins[key] ??= { uuid: String(d.uuid), mine: null, dig_count: 0, post_count: 0, unread: 0, is_new: false, voices: [], lead: lead(d), digs: [] };
    pin.digs.push({ uuid: String(d.uuid), owner: people.get(String(d.user_uuid)) ?? null, created_at: String(d.created_at), is_new: Number(d.unread) > 0 });
    if (d.user_uuid === me.uuid) { pin.uuid = pin.mine = String(d.uuid); pin.lead = lead(d); }
    pin.dig_count += 1;
    pin.post_count += Number(d.post_count);
    pin.unread += Number(d.unread);
    pin.is_new = pin.unread > 0;
    for (const uuid of String(d.voices ?? "").split(",").filter(Boolean)) {
      const person = people.get(uuid) as { uuid?: string } | undefined;
      if (person && !pin.voices.some((v) => (v as { uuid?: string }).uuid === person.uuid)) pin.voices.push(person);
    }
  }
  for (const pin of Object.values(pins)) pin.digs.sort((a, b) => a.created_at.localeCompare(b.created_at) || a.uuid.localeCompare(b.uuid));
  return pins;
}

async function usersByUuid(env: Env, uuids: string[]) {
  const unique = [...new Set(uuids)];
  if (!unique.length) return new Map<string, unknown>();
  const rows = await allIn<Row>(env.DB, unique, (marks) => `SELECT ${PERSON} FROM users u WHERE u.uuid IN (${marks})`);
  return new Map<string, unknown>(rows.map((u) => [u.uuid as string, userPublic(u)]));
}

// Every dig on one subject, by who wrote last.
async function digsOn(env: Env, project: Project, me: User, member: Member, subject: string) {
  return digsOf(env, project.uuid, me, member, undefined, subject);
}

// Digs outside any project (a paper's, or a mark's on it) that the reader
// is listed (their own, their friends'), each whole as it is read by
// itself (openDig): in a project of the reader's that sees it, where there
// is one. By dig, for the list to carry.
async function wholeOf(env: Env, digs: Dig[], me: User): Promise<Map<string, unknown>> {
  if (!digs.length) return new Map();
  const seen = (await env.DB.batch<{ uuid: string; name: string }>(digs.map((dig) => statement(env.DB,
    `SELECT pr.uuid, pr.name FROM project_members m JOIN projects pr ON pr.uuid = m.project_uuid AND pr.deleted_at IS NULL, digs d
     WHERE d.uuid = ? AND m.user_uuid = ? AND ${inProject("m.project_uuid")} ORDER BY m.joined_at, m.uuid LIMIT 1`, dig.uuid, me.uuid)))).map((r) => r.results[0] ?? null);
  const whole = await digsOut(env, digs.map((dig, nth) => ({ dig, project: seen[nth] })), me);
  return new Map(whole.map((d) => [d.uuid, d]));
}
// The list with each of its digs whole.
async function listedWhole(env: Env, rows: Row[], me: User) {
  const [digs, whole] = await Promise.all([digsFrom(env, rows, me), wholeOf(env, rows as Dig[], me)]);
  return digs.map((d) => ({ ...d, whole: whole.get(String(d.uuid)) ?? null }));
}

async function postIn(env: Env, uuid: string, me: User) {
  // A reaction is not a post: it is taken back as it was set (reactions.ts).
  const post = await one<Row>(env.DB, "SELECT * FROM dig_posts WHERE uuid = ?", uuid);
  if (!post) refuse(404, "Post not found");
  return { post: post!, ...(await openDig(env, String(post!.dig_uuid), me)) };
}

export function digRoutes(router: Router) {
  // Where a pin on a subject leads: every dig on it, the member's own
  // among them if they have one, and what it is about.
  router.on("GET", "/api/projects/:uuid/digs", async ({ request, env, params, url }) => {
    const me = await currentUser(request, env);
    const { project, member } = await memberIn(env, params.uuid, me);
    const subject = await subjectOf(env, project, url.searchParams.get("subject"), me, true);
    const digs = await digsOn(env, project, me, member, subject.subject);
    const mine = digs.find((d) => d.is_mine)?.uuid ?? null;
    // Asked for with `whole`, the dig a card opens on (the reader's own,
    // else the latest) comes with the list, and is not asked for next.
    const opens = url.searchParams.has("whole") ? mine ?? digs[0]?.uuid ?? null : null;
    const opened = opens ? await one<Dig>(env.DB, "SELECT * FROM digs WHERE uuid = ?", opens) : null;
    return json({
      mine, digs,
      project: { uuid: project.uuid, name: project.name }, subject: subjectOut(await subjectRow(env, project.uuid, subject)),
      ...(opened ? { whole: (await digsOut(env, [{ dig: opened, project }], me))[0] } : {}),
    });
  });

  // A paper's brief in a project: every dig the project reads on the
  // paper and at the places in it, each whole, with what was posted in it.
  // One answer for the page, where each dig was once asked for by itself.
  router.on("GET", "/api/projects/:uuid/papers/:sha256/digs", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const { project } = await memberIn(env, params.uuid, me);
    const digest = await paperIn(env, project, params.sha256);
    const digs = await all<Dig>(env.DB,
      `SELECT d.* FROM digs d WHERE d.paper_sha256 = ? AND ${inProject(projectLiteral(project.uuid))} ORDER BY d.updated_at DESC, d.uuid`, digest);
    return json({ digs: await digsOut(env, digs.map((dig) => ({ dig, project })), me) });
  });

  // Digging a subject: the member's own dig on it, with its text.
  router.on("POST", "/api/projects/:uuid/digs", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const { project, member } = await memberIn(env, params.uuid, me);
    const data = await readJson<Row>(request);
    const subject = await subjectOf(env, project, data.subject, me);
    if (await mine(env, project, subject, me)) refuse(409, "You have dug this already");
    const text = postBody(data.text, "text");
    const at = now();
    // A dig on a card is the project's. One on a paper or a mark is the
    // writer's own, which the project sees while their writing on the
    // paper is shown. A paper not in their nook is held for them, not
    // kept, which shows it; one they took out stays out, and shows it too.
    if (subject.paper_sha256 && !(await copyOf(env.DB, subject.paper_sha256, me))) await holdPaper(env.DB, me, subject.paper_sha256);
    const made: Dig = { uuid: newUuid(), user_uuid: me.uuid, project_uuid: subject.board_item_uuid ? project.uuid : null, ...subject, text, edited_at: null, created_at: at, updated_at: at };
    await batch(env.DB, await writeDig(env.DB, made, true));
    return json(await digOut(env, made, project, me));
  });

  // Every dig the reader wrote, newest first, for the Digs place of their
  // nook: on a paper, on a mark of theirs, or on a card in a project they
  // are in. A dig whose subject is gone is kept, unlisted, and comes back
  // with it. Its tags are not kept apart: a tag is a "#word" in the dig's
  // own words (shared/digTags.js), read from them wherever they are read.
  // Theirs alone: nobody is answered about anyone else's digs here.
  router.on("GET", "/api/my/digs", async ({ request, env }) => {
    const me = await currentUser(request, env);
    const { results } = await statement(env.DB,
      `SELECT d.*, ${SUBJECT_COLUMNS}, pr.name AS project_name
       FROM digs d ${SUBJECT_JOINS} LEFT JOIN projects pr ON pr.uuid = d.project_uuid
       WHERE d.user_uuid = ?
         AND (d.paper_sha256 IS NULL OR (p.sha256 IS NOT NULL AND p.deleted_at IS NULL))
         AND (d.annotation_uuid IS NULL OR (an.uuid IS NOT NULL AND an.deleted_at IS NULL AND an.kind != 'note'))
         AND (d.board_item_uuid IS NULL OR (bi.uuid IS NOT NULL AND bi.deleted_at IS NULL AND b.deleted_at IS NULL AND pr.deleted_at IS NULL AND pr.shows_boards = 1
           AND EXISTS (SELECT 1 FROM project_members m WHERE m.project_uuid = d.project_uuid AND m.user_uuid = d.user_uuid)))
       ORDER BY d.created_at DESC, d.uuid`, me.uuid).all<Row>();
    return json(results.map((d) => ({
      uuid: d.uuid, text: d.text, created_at: d.created_at, edited_at: d.edited_at,
      subject: subjectOut(d), project: d.project_uuid ? { uuid: d.project_uuid, name: d.project_name } : null,
    })));
  });

  // A dig of one's own: where its pin leads, and writing it.
  router.on("GET", "/api/digs", async ({ request, env, url }) => {
    const me = await currentUser(request, env);
    const subject = await ownSubjectOf(env, me, url.searchParams.get("subject"));
    const { rows, digs } = await ownDigsOn(env, me, subject.subject);
    // The reader's own comes whole with the list, and is not asked for next.
    const whole = url.searchParams.has("whole") ? (await wholeOf(env, rows.slice(0, 1) as Dig[], me)).get(String(rows[0]?.uuid)) : null;
    return json({ mine: digs[0]?.uuid ?? null, digs, project: null, subject: subjectOut(await subjectRow(env, null, subject)), ...(whole ? { whole } : {}) });
  });

  router.on("POST", "/api/digs", async ({ request, env }) => {
    const me = await currentUser(request, env);
    const data = await readJson<Row>(request);
    const subject = await ownSubjectOf(env, me, data.subject);
    if (await one(env.DB, "SELECT 1 FROM digs WHERE project_uuid IS NULL AND subject = ? AND user_uuid = ?", subject.subject, me.uuid)) refuse(409, "You have dug this already");
    const text = postBody(data.text, "text");
    const at = now();
    if (subject.paper_sha256) await holdPaper(env.DB, me, subject.paper_sha256);
    const made: Dig = { uuid: newUuid(), user_uuid: me.uuid, project_uuid: null, ...subject, text, edited_at: null, created_at: at, updated_at: at };
    await batch(env.DB, await writeDig(env.DB, made, true));
    return json(await digOut(env, made, null, me));
  });

  // The reader's own digs on a paper and on their marks on it, as the pins
  // with a project on read them.
  router.on("GET", "/api/papers/:name/digs", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const paper = await paperOr404(env.DB, params.name);
    const pins = await pinsOf(env, null, me, OWN);
    const paperKey = `paper:${paper.sha256}`;
    const marks = new Set((await all<{ uuid: string }>(env.DB,
      "SELECT uuid FROM annotations WHERE paper_sha256 = ? AND user_uuid = ? AND deleted_at IS NULL", paper.sha256, me.uuid)).map((a) => a.uuid));
    const digs: Record<string, unknown> = {};
    for (const [key, pin] of Object.entries(pins)) {
      const uuid = key.slice("annotation:".length);
      if (key.startsWith("annotation:") && marks.has(uuid)) digs[uuid] = pin;
    }
    return json({ digs, paper_digs: pins[paperKey] ?? null });
  });

  // The reader's own digs on their marks on a paper, in reading order: what
  // the paper's jacket lists under their dig on the paper itself. A dig
  // whose mark is removed is kept, unshown, and comes back with it.
  router.on("GET", "/api/papers/:name/mark-digs", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const paper = await paperOr404(env.DB, params.name);
    const { results } = await statement(env.DB,
      `SELECT d.*, ${SUBJECT_COLUMNS},
              (SELECT count(*) FROM dig_posts dp WHERE dp.dig_uuid = d.uuid) AS post_count, 0 AS unread,
              (SELECT group_concat(user_uuid) FROM (SELECT d.user_uuid AS user_uuid UNION SELECT DISTINCT dp.user_uuid FROM dig_posts dp WHERE dp.dig_uuid = d.uuid)) AS voices
       FROM digs d ${SUBJECT_JOINS}
       WHERE d.project_uuid IS NULL AND d.user_uuid = ? AND d.paper_sha256 = ? AND d.annotation_uuid IS NOT NULL
         AND an.user_uuid = d.user_uuid AND an.deleted_at IS NULL
       ORDER BY an.page, d.created_at, d.uuid`, me.uuid, paper.sha256).all<Row>();
    const digs = await listedWhole(env, results, me);
    // Down the page within a page; SQLite's sort is stable, so two at one height keep the order written.
    digs.sort((a: any, b: any) => (a.subject.page ?? 0) - (b.subject.page ?? 0) || (a.subject.down ?? 0) - (b.subject.down ?? 0));
    return json({ digs });
  });

  // What the reader's friends dug on a paper and on their marks on it,
  // each while its writer's writing on the paper is shown: the paper's
  // own first, then by place.
  router.on("GET", "/api/papers/:name/friend-digs", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const paper = await paperOr404(env.DB, params.name);
    const { results } = await statement(env.DB,
      `SELECT d.*, ${SUBJECT_COLUMNS},
              (SELECT count(*) FROM dig_posts dp WHERE dp.dig_uuid = d.uuid) AS post_count, 0 AS unread,
              (SELECT group_concat(user_uuid) FROM (SELECT d.user_uuid AS user_uuid UNION SELECT DISTINCT dp.user_uuid FROM dig_posts dp WHERE dp.dig_uuid = d.uuid)) AS voices
       FROM digs d ${SUBJECT_JOINS} WHERE d.paper_sha256 = ? AND ${friendSees(userLiteral(me.uuid))}
       ORDER BY d.annotation_uuid IS NOT NULL, an.page, d.created_at, d.uuid`, paper.sha256).all<Row>();
    return json({ digs: await listedWhole(env, results, me) });
  });

  router.on("GET", "/api/digs/:uuid", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const { dig, project } = await openDig(env, params.uuid, me);
    return json(await digOut(env, dig, project, me));
  });

  // Its owner rewords a dig.
  router.on("PUT", "/api/digs/:uuid", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const { dig, project } = await openDig(env, params.uuid, me);
    if (dig.user_uuid !== me.uuid) refuse(403, "Only its owner can change a dig");
    const text = postBody((await readJson<Row>(request)).text, "text");
    const at = now();
    const reworded = { ...dig, text, edited_at: at };
    await batch(env.DB, await writeDig(env.DB, reworded, false));
    return json(await digOut(env, reworded, project, me));
  });

  // Its owner says what the dig's own words carry: the pictures and files
  // attached to them, as they now stand. One already there is named by
  // its uuid and stays as it is, a new one was uploaded as a board file is
  // and is named by its digest, and one left out goes. Apart from the
  // words: rewording is the dig's own version, which its writer's
  // replicas hold, and what is attached is the service's alone.
  router.on("PUT", "/api/digs/:uuid/files", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const { dig, project } = await openDig(env, params.uuid, me);
    if (dig.user_uuid !== me.uuid) refuse(403, "Only its owner can change a dig");
    const data = await readJson<Row>(request);
    const held = new Map((await all<Row>(env.DB, "SELECT uuid, sha256, name, mime, size FROM dig_post_files WHERE post_uuid = ?", dig.uuid)).map((f) => [String(f.uuid), f]));
    const given = Array.isArray(data.files) ? data.files as Row[] : [];
    const stays = (file: Row) => typeof file?.uuid === "string" && held.has(file.uuid);
    const check = validate.checking();
    if (!Array.isArray(data.files)) check.fail("files must be a list");
    if (given.length > limits.counts.thread_files) check.fail(`at most ${limits.counts.thread_files} files are attached at once`);
    const added = attaching(check, given.filter((file) => !stays(file)));
    check.done();
    for (const file of added) {
      if (!(await stored(env, boardFileKey(blobKey(file.sha256!))))) refuse(409, `${file.name} has not been uploaded`);
    }
    const kept = new Set<string>();
    const rows = given.map((file, position) => {
      if (!stays(file)) return { uuid: newUuid(), dig_uuid: dig.uuid, post_uuid: dig.uuid, ...added.shift()!, position };
      const was = held.get(String(file.uuid))!;
      kept.add(String(was.uuid));
      return { uuid: was.uuid, dig_uuid: dig.uuid, post_uuid: dig.uuid, sha256: was.sha256, name: was.name, mime: was.mime, size: was.size, position };
    }).filter((file, at, all) => all.findIndex((other) => other.uuid === file.uuid) === at);
    await batch(env.DB, [
      statement(env.DB, "DELETE FROM dig_post_files WHERE post_uuid = ?", dig.uuid),
      ...rows.map((file) => insert(env.DB, "dig_post_files", file)),
    ]);
    // What was taken away goes, bytes and all, unless something else names the same bytes.
    await dropUnnamedFiles(env, [...held.values()].filter((f) => !kept.has(String(f.uuid))).map((f) => String(f.sha256)));
    return json(await digOut(env, dig, project, me));
  });

  // Only its owner removes a dig and everything posted in it.
  router.on("DELETE", "/api/digs/:uuid", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const { dig } = await openDig(env, params.uuid, me);
    if (dig.user_uuid !== me.uuid) refuse(403, "Only its owner can remove a dig");
    const gone = await all<Row>(env.DB, "SELECT sha256 FROM dig_post_files WHERE dig_uuid = ?", dig.uuid);
    await batch(env.DB, await forgetDig(env.DB, dig));
    // What its posts carried goes with it, unless something else names the same bytes.
    await dropUnnamedFiles(env, gone.map((f) => String(f.sha256)));
    return new Response(null, { status: 204 });
  });

  // Anyone who can see a dig posts in it. Outside a project that is its
  // writer and their friends; what is
  // posted there reaches the others in it through their inboxes, since no
  // project is there to show it as news.
  router.on("POST", "/api/digs/:uuid/posts", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const { dig, project } = await openDig(env, params.uuid, me);
    const data = await readJson<Row>(request);
    const check = validate.checking();
    // A post is words, pictures and files, or both.
    const attached = attaching(check, data.files);
    const body = check.string("body", typeof data.body === "string" ? data.body.trim() : data.body ?? "", { min: attached.length ? 0 : 1, max: limits.text.dig_post }) ?? "";
    const wanted = asked(check, data.mentions);
    check.done();
    for (const file of attached) {
      if (!(await stored(env, boardFileKey(blobKey(file.sha256!))))) refuse(409, `${file.name} has not been uploaded`);
    }
    const uuid = newUuid();
    const at = now();
    // Whoever the post names is told that, once, and not that it was posted.
    const names = await naming(env, me, dig, project, uuid, body, wanted, at, true);
    const said = body ? `“${excerpt(body)}”` : attached.length === 1 ? "A file." : `${attached.length} files.`;
    const told: D1PreparedStatement[] = [];
    const mails: Queued[] = [];
    if (!project && dig.paper_sha256) {
      const paper = await one<{ title: string }>(env.DB, "SELECT title FROM papers WHERE sha256 = ?", dig.paper_sha256);
      const owner = await one<{ display_name: string }>(env.DB, "SELECT display_name FROM users WHERE uuid = ?", dig.user_uuid);
      // In it: whoever posted, and whoever set an emoji.
      const others = await all<{ user_uuid: string; posted: number }>(env.DB,
        `SELECT user_uuid, max(posted) AS posted FROM (SELECT user_uuid, 1 AS posted FROM dig_posts WHERE dig_uuid = ?1
           UNION ALL SELECT user_uuid, 0 FROM dig_reactions WHERE dig_uuid = ?1) GROUP BY user_uuid`, dig.uuid);
      const posted = new Set(others.filter((o) => o.posted).map((o) => o.user_uuid));
      const link = digLink(dig);
      const site = (await siteUrl(env)).replace(/\/$/, "");
      for (const uuid of new Set([dig.user_uuid, ...others.map((o) => o.user_uuid)])) {
        if (uuid === me.uuid || names.named.has(uuid)) continue;
        // Someone who can no longer read the dig is not told of it: a friend
        // no longer one, or anyone once the paper went to a private shelf.
        if (uuid !== dig.user_uuid && !(await one(env.DB, `SELECT 1 FROM digs d WHERE d.uuid = ? AND ${friendSees(userLiteral(uuid))}`, dig.uuid))) continue;
        const whose = uuid === dig.user_uuid ? "your dig" : !posted.has(uuid) ? "a dig you reacted to" : dig.user_uuid === me.uuid ? "a dig you posted in" : `${owner?.display_name ?? "a friend"}'s dig`;
        const line = `${me.display_name} replied in ${whose} on ${paper?.title ?? "a paper"}.`;
        // The Lounge marks the post for them, so the inbox does not say it
        // too (inLounge).
        const them = await one<User>(env.DB, "SELECT * FROM users WHERE uuid = ? AND deleted_at IS NULL", uuid);
        const inInbox = them && (await inLounge(env, dig, them)) ? undefined : newUuid();
        if (inInbox) told.push(notice(env, uuid, line, "dig_post", me, link, at, inInbox));
        // And by email, as often as they chose for talk they are in (emails.ts).
        const mail = them && await queueEmail(env.DB, "thread_activity", them, `${me.display_name} replied in ${whose} on Papol`,
          [line, "", said, "", `Reply: ${site}${link}`, "", "— Papol"].join("\n"), inInbox);
        if (mail) mails.push(mail);
      }
    }
    await batch(env.DB, [
      insert(env.DB, "dig_posts", newPost(dig, me, body, at, uuid)),
      ...attached.map((file, position) => insert(env.DB, "dig_post_files", { uuid: newUuid(), dig_uuid: dig.uuid, post_uuid: uuid, ...file, position })),
      update(env.DB, "digs", "uuid", dig.uuid, { updated_at: at }),
      ...told,
      ...mails.map((mail) => mail.statement),
      ...names.statements,
    ]);
    await wake(env, [...mails.flatMap((mail) => mail.wake), ...names.wake]);
    return json(await digOut(env, { ...dig, updated_at: at }, project, me));
  });

  // Only its writer changes a post.
  router.on("PUT", "/api/dig-posts/:uuid", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const { post, dig, project } = await postIn(env, params.uuid, me);
    if (post.user_uuid !== me.uuid) refuse(403, "Only its writer can change a post");
    const data = await readJson<Row>(request);
    const check = validate.checking();
    // Its words can be taken away where what it carries is left to read.
    const carries = Boolean(await one(env.DB, "SELECT 1 FROM dig_post_files WHERE post_uuid = ? LIMIT 1", post.uuid));
    const body = check.string("body", typeof data.body === "string" ? data.body.trim() : data.body ?? "", { min: carries ? 0 : 1, max: limits.text.dig_post }) ?? "";
    const wanted = asked(check, data.mentions);
    check.done();
    const at = now();
    const names = await naming(env, me, dig, project, String(post.uuid), body, wanted, at, false);
    await batch(env.DB, [...(body !== post.body ? [update(env.DB, "dig_posts", "uuid", post.uuid as string, { body, edited_at: at })] : []), ...names.statements]);
    await wake(env, names.wake);
    return json(await digOut(env, dig, project, me));
  });

  // Only its writer takes a post back. The dig stays.
  router.on("DELETE", "/api/dig-posts/:uuid", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const { post, dig, project } = await postIn(env, params.uuid, me);
    if (post.user_uuid !== me.uuid) refuse(403, "Only its writer can take a post back");
    // The emoji set on it go with it, and what it carried and whom it named.
    const gone = await all<Row>(env.DB, "SELECT sha256 FROM dig_post_files WHERE post_uuid = ?", post.uuid);
    await batch(env.DB, [
      statement(env.DB, "DELETE FROM dig_post_files WHERE post_uuid = ?", post.uuid),
      statement(env.DB, "DELETE FROM dig_mentions WHERE post_uuid = ?", post.uuid),
      statement(env.DB, "DELETE FROM dig_posts WHERE uuid = ?", post.uuid),
    ]);
    await dropUnnamedFiles(env, gone.map((f) => String(f.sha256)));
    return json(await digOut(env, dig, project, me));
  });

  // Something a post carries, where the bucket has no address of its own.
  // Named by a minted uuid, as a thread's file is.
  router.on("GET", "/api/dig-files/:uuid", async ({ env, params }) => {
    return attachedFile(env, UUID.test(params.uuid) ? await one<Row>(env.DB, "SELECT sha256, name, mime FROM dig_post_files WHERE uuid = ?", params.uuid.toLowerCase()) : null);
  });
}
