// Threads: the Lounge's free-form talk. A user sends something they
// selected in a paper to the Lounge, words or a clipped rectangle as a
// picture, with words of their own if they have any, or starts one in
// the Lounge itself with words alone, and their friends reply under it.
//
// One audience and one rule: a thread is seen by its starter and by the
// starter's friends, and whoever sees it can reply. A thread started in a
// project's lounge (it names the project) is seen instead by that
// project's members, and by nobody else: its starter's friends who are
// not in the project never see it, and a member who leaves stops seeing it. Nothing is voted on
// or counted for approval; an emoji set on a thread or a reply (reactions.ts)
// is not a reply: it is kept apart (thread_reactions) and drawn under what
// it is on. A thread never marks the paper it came from:
// it lives in the Lounge alone and keeps its place only to lead back
// there. It has a jacket of its own, as a paper and a board have, which
// is why one thread is answered with its paper. Its starter removes it, replies and all; a reply is taken back
// by whoever wrote it. What was said is reworded by whoever said it: the
// starter their own words, a reply's writer the reply. What was selected
// in the paper, and what was attached, stay as sent.
//
// A reply carries pictures and files as the starter's words do. And
// whoever writes names a friend in their words, "@Ana Reyes": a mention.
// Only a friend of the writer who sees the thread is named, so nobody is
// told of something they cannot read; each is told once, in their inbox
// and by email as often as they chose.

import limits from "../../../config/app_limits.json";
import { currentUser, type User } from "../auth";
import { all, allIn, batch, insert, newUuid, now, one, statement, update, type Row } from "../db";
import { blobKey, boardFileKey, DIGEST, served, stored, VIDEO } from "../files";
import { json, readJson, refuse, type Router } from "../http";
import { queueEmail, siteUrl, type Queued } from "../jobs/notifications";
import { wake } from "../jobs/queue";
import { linkPicture, linkPreviews, linkVideo, linksIn, ownLink, ownLinkPreview, type LinkPreview } from "../linkPreview";
import * as validate from "../validate";
import { userPublic } from "./boards";
import { friendsOf, notice, PERSON, userLiteral } from "./friends";
import { reactionsIn, type Reaction } from "./reactions";

const FILES_MAX = limits.counts.thread_files;
const { thread_excerpt: EXCERPT_MAX, thread_words: WORDS_MAX, thread_place: PLACE_MAX } = limits.text;
// The viewer's own way of writing a highlight in its address: base64.
const PLACE = /^[A-Za-z0-9+/=_-]+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Whether thread `t` is the reader's to see: their own, or a friend's;
// or, for one started in a project's lounge, a thread of a project the
// reader is in, while that project shows its lounge: turned off by its
// keeper, its threads are kept and nobody reads them, replies in them or
// reacts to them. `reader` is an SQL expression for the reader's uuid.
export function seesThread(reader: string): string {
  return `(CASE WHEN t.project_uuid IS NULL THEN (t.user_uuid = ${reader} OR t.user_uuid IN ${friendsOf(reader)})
    ELSE EXISTS (SELECT 1 FROM project_members seat JOIN projects held ON held.uuid = seat.project_uuid AND held.deleted_at IS NULL AND held.shows_lounge = 1
      WHERE seat.project_uuid = t.project_uuid AND seat.user_uuid = ${reader}) END)`;
}

// Where a thread's picture is fetched from: the Worker's route for that
// thread.
function pictureUrl(_env: Env, thread: Row): string | null {
  return thread.picture_sha256 ? `/api/threads/${thread.thread_uuid}/picture` : null;
}

// The pictures a browser draws in a page. Anything else is a file to open.
export const PICTURE = /^image\/(png|jpeg|gif|webp)$/;

// Something attached to a thread, or to a post in a dig (digs.ts): its
// name, what it is, and where it is fetched from (the Worker's route for
// it).
export const fileOut = (env: Env, file: Row, route = "thread-files") => ({
  uuid: file.uuid, name: file.name, mime: file.mime ?? null, size: file.size, is_picture: PICTURE.test(String(file.mime ?? "")),
  is_video: VIDEO.test(String(file.mime ?? "")),
  url: `/api/${route}/${file.uuid}`,
});

// Something attached, handed over: a picture shown as what it says it is,
// a video whole or the bytes a Range names (a browser plays one a piece at
// a time, and Safari plays none it cannot ask for so), anything else as a
// download.
export async function attachedFile(env: Env, request: Request, file: Row | null): Promise<Response> {
  if (!file) return refuse(404, "File not found");
  const key = boardFileKey(blobKey(String(file.sha256)));
  if (VIDEO.test(String(file.mime ?? ""))) {
    return await served(env, request, key, {
      "content-type": String(file.mime).toLowerCase(), "content-disposition": `inline; filename="${String(file.name).replace(/["\\\r\n]/g, "")}"`,
      "x-content-type-options": "nosniff", "cache-control": "public, max-age=31536000, immutable",
    }) ?? refuse(404, "File not found");
  }
  const object = await env.FILES.get(key);
  if (!object) return refuse(404, "File not found");
  const picture = PICTURE.test(String(file.mime ?? ""));
  return new Response(object.body, { headers: {
    // Only a picture is shown as what it says it is; anything else is handed over as a download.
    "content-type": picture ? String(file.mime) : "application/octet-stream", "content-length": String(object.size),
    "content-disposition": `${picture ? "inline" : "attachment"}; filename="${String(file.name).replace(/["\\\r\n]/g, "")}"`,
    "x-content-type-options": "nosniff", "cache-control": "public, max-age=31536000, immutable",
  } });
}

// What was attached in these threads, by what it was attached to: the
// thread's uuid for its starter's own, else the reply's.
async function filesOf(env: Env, threadUuids: string[]): Promise<Map<string, Row[]>> {
  const found = new Map<string, Row[]>();
  if (!threadUuids.length) return found;
  const rows = await allIn<Row>(env.DB, threadUuids,
    (marks) => `SELECT uuid, thread_uuid, reply_uuid, sha256, name, mime, size FROM thread_files WHERE thread_uuid IN (${marks}) ORDER BY position`);
  for (const row of rows) {
    const on = String(row.reply_uuid ?? row.thread_uuid);
    found.set(on, [...(found.get(on) ?? []), row]);
  }
  return found;
}

// Who is named in what was said in these threads, keyed as filesOf keys.
// The name is as it was written, which is how the words are read.
type Named = { uuid: string; name: string };
async function mentionsOf(env: Env, threadUuids: string[]): Promise<Map<string, Named[]>> {
  const found = new Map<string, Named[]>();
  if (!threadUuids.length) return found;
  const rows = await allIn<Row>(env.DB, threadUuids,
    (marks) => `SELECT thread_uuid, reply_uuid, user_uuid, name FROM thread_mentions WHERE thread_uuid IN (${marks}) ORDER BY created_at, uuid`);
  for (const row of rows) {
    const on = String(row.reply_uuid ?? row.thread_uuid);
    found.set(on, [...(found.get(on) ?? []), { uuid: String(row.user_uuid), name: String(row.name) }]);
  }
  return found;
}

// The writer's friends who see thread `t`: whom they can name in it.
// Before a thread is started its starter's friends are all who will see it.
// In a project's lounge it is the project's other members, friends or not.
async function mentionable(env: Env, me: User, thread: Row | null): Promise<Row[]> {
  const mine = userLiteral(me.uuid);
  if (thread?.project_uuid) {
    return all<Row>(env.DB,
      `SELECT ${PERSON} FROM users u JOIN project_members seat ON seat.user_uuid = u.uuid AND seat.project_uuid = ?
       WHERE u.deleted_at IS NULL AND u.uuid != ${mine} ORDER BY lower(u.display_name), u.uuid`, String(thread.project_uuid));
  }
  const starter = thread ? userLiteral(String(thread.user_uuid)) : mine;
  return all<Row>(env.DB,
    `SELECT ${PERSON} FROM users u WHERE u.deleted_at IS NULL AND u.uuid IN ${friendsOf(mine)}
       AND (u.uuid = ${starter} OR u.uuid IN ${friendsOf(starter)}) ORDER BY lower(u.display_name), u.uuid`);
}

// The uuids a request says its words name.
export function asked(check: ReturnType<typeof validate.checking>, given: unknown): string[] {
  if (given == null) return [];
  if (!Array.isArray(given) || given.length > limits.counts.thread_mentions || given.some((x) => typeof x !== "string" || !UUID.test(x))) { check.fail("mentions must be a list of users"); return []; }
  return [...new Set((given as string[]).map((x) => x.toLowerCase()))];
}

// The files a request says it attaches, each uploaded already as a board
// file is and named by its digest.
export function attaching(check: ReturnType<typeof validate.checking>, given: unknown) {
  const list = Array.isArray(given) ? given as Row[] : (given == null ? [] : (check.fail("files must be a list"), []));
  if (list.length > FILES_MAX) check.fail(`at most ${FILES_MAX} files are attached at once`);
  return list.slice(0, FILES_MAX).map((file, at) => ({
    sha256: check.string(`files[${at}].sha256`, file?.sha256, { pattern: DIGEST }),
    name: check.string(`files[${at}].name`, file?.name, { min: 1, max: validate.text.uploaded_filename })?.trim(),
    mime: check.string(`files[${at}].mime`, file?.mime, { max: validate.text.mime_type, optional: true })?.split(";")[0].trim() || null,
    size: check.integer(`files[${at}].size`, file?.size, { min: 1 }),
  }));
}

// What something said carries once its writer says so anew: the pictures
// and files attached to it, as they now stand. One already there (`held`,
// in their order) is named by its uuid and stays as it is, a new one was
// uploaded as a board file is and is named by its digest, and one left
// out goes. Answers the rows as they now stand, the new among them, the
// digests of those gone, and whether anything changed.
export function reattaching(check: ReturnType<typeof validate.checking>, held: Row[], given: unknown) {
  const list = (Array.isArray(given) ? given as Row[] : (check.fail("files must be a list"), [])).slice(0, FILES_MAX);
  if (Array.isArray(given) && given.length > FILES_MAX) check.fail(`at most ${FILES_MAX} files are attached at once`);
  const was = new Map(held.map((file) => [String(file.uuid), file]));
  const stays = (file: Row) => typeof file?.uuid === "string" && was.has(file.uuid);
  const added = attaching(check, list.filter((file) => !stays(file)));
  const fresh = [...added];
  const kept = new Set<string>();
  const files = list.map((file, position) => {
    if (!stays(file)) return { uuid: newUuid(), ...fresh.shift()!, position };
    const one = was.get(String(file.uuid))!;
    kept.add(String(one.uuid));
    return { uuid: String(one.uuid), sha256: one.sha256 as string, name: one.name as string, mime: (one.mime ?? null) as string | null, size: one.size as number, position };
  }).filter((file, at, all) => all.findIndex((other) => other.uuid === file.uuid) === at);
  return {
    files, added, gone: held.filter((file) => !kept.has(String(file.uuid))).map((file) => String(file.sha256)),
    changed: files.length !== held.length || files.some((file, at) => file.uuid !== String(held[at].uuid)),
  };
}

// What naming people in something said comes to: the rows to keep, and a
// line in the inbox, and an email, for each one newly named. `words` are
// the words as they now stand; a name no longer in them is a mention
// taken back. Someone named before stays named while their name is there,
// and is not told again. Words just said (`news`) are a row the Lounge
// marks for whoever is named, so they get no line in the inbox as well;
// words reworded are not news, and the inbox says it.
async function naming(env: Env, me: User, thread: Row, replyUuid: string | null, words: string | null, wanted: string[], at: string, news: boolean) {
  const threadUuid = String(thread.thread_uuid ?? thread.uuid);
  const before = await all<Row>(env.DB,
    `SELECT uuid, user_uuid, name FROM thread_mentions WHERE thread_uuid = ? AND coalesce(reply_uuid, '') = ?`, threadUuid, replyUuid ?? "");
  const text = words ?? "";
  const statements: D1PreparedStatement[] = [];
  const mails: Queued[] = [];
  const kept = new Set<string>();
  // Whoever these words tell that they are named.
  const named = new Set<string>();
  for (const row of before) {
    if (text.includes(`@${row.name}`)) kept.add(String(row.user_uuid));
    else statements.push(statement(env.DB, "DELETE FROM thread_mentions WHERE uuid = ?", row.uuid));
  }
  const fresh = wanted.filter((uuid) => !kept.has(uuid) && uuid !== me.uuid);
  if (fresh.length && text) {
    const site = (await siteUrl(env)).replace(/\/$/, "");
    // A reply is named in its thread's address, and marked there.
    const link = `/thread/${threadUuid}${replyUuid ? `#reply-${replyUuid}` : ""}`;
    for (const person of await mentionable(env, me, thread)) {
      const uuid = String(person.uuid);
      if (!fresh.includes(uuid) || !text.includes(`@${person.display_name}`)) continue;
      statements.push(insert(env.DB, "thread_mentions", { uuid: newUuid(), thread_uuid: threadUuid, reply_uuid: replyUuid, user_uuid: uuid, name: person.display_name, created_at: at }));
      named.add(uuid);
      const line = `${me.display_name} mentioned you in a thread.`;
      const them = await one<User>(env.DB, "SELECT * FROM users WHERE uuid = ? AND deleted_at IS NULL", uuid);
      const inInbox = news ? undefined : newUuid();
      if (inInbox) statements.push(notice(env, uuid, line, "mention", me, link, at, inInbox));
      const mail = them && await queueEmail(env.DB, "thread_activity", them, `${me.display_name} mentioned you on Papol`,
        [line, "", `“${text.length > 400 ? `${text.slice(0, 400).trimEnd()}…` : text}”`, "", `See and reply: ${site}${link}`, "", "— Papol"].join("\n"), inInbox);
      if (mail) mails.push(mail);
    }
  }
  return { statements: [...statements, ...mails.map((m) => m.statement)], wake: mails.flatMap((m) => m.wake), named };
}

// A reply is news to the others in its thread, its starter and whoever
// replied in it or set an emoji in it, while they still see it: the
// Lounge marks the thread's row for them, and Papol emails it as often
// as they chose for talk they are in (emails.ts). What the Lounge marks
// has no line in the inbox. Whoever the reply names is told that instead
// (naming), once.
async function tellThread(env: Env, me: User, thread: Row, replyUuid: string, body: string, files: number, named: Set<string>, at: string) {
  const threadUuid = String(thread.thread_uuid);
  const others = await all<User & { replied: number }>(env.DB,
    `SELECT u.*, EXISTS (SELECT 1 FROM thread_replies r WHERE r.thread_uuid = t.uuid AND r.user_uuid = u.uuid) AS replied
     FROM users u JOIN threads t ON t.uuid = ?1
     WHERE u.deleted_at IS NULL AND u.uuid != ?2 AND ${seesThread("u.uuid")}
       AND (u.uuid = t.user_uuid OR EXISTS (SELECT 1 FROM thread_replies r WHERE r.thread_uuid = t.uuid AND r.user_uuid = u.uuid)
         OR EXISTS (SELECT 1 FROM thread_reactions x WHERE x.thread_uuid = t.uuid AND x.user_uuid = u.uuid))
     ORDER BY u.uuid`, threadUuid, me.uuid);
  const mails: Queued[] = [];
  if (!others.length) return { statements: [] as D1PreparedStatement[], wake: [] as string[] };
  const site = (await siteUrl(env)).replace(/\/$/, "");
  const link = `/thread/${threadUuid}#reply-${replyUuid}`;
  const said = body ? `“${body.length > 400 ? `${body.slice(0, 400).trimEnd()}…` : body}”` : files === 1 ? "A file." : `${files} files.`;
  for (const them of others) {
    if (named.has(them.uuid)) continue;
    const whose = them.uuid === thread.user_uuid ? "your thread" : them.replied ? "a thread you replied in" : "a thread you reacted to";
    const line = `${me.display_name} replied in ${whose}.`;
    const mail = await queueEmail(env.DB, "thread_activity", them, `${me.display_name} replied in ${whose} on Papol`,
      [line, "", said, "", `See and reply: ${site}${link}`, "", "— Papol"].join("\n"));
    if (mail) mails.push(mail);
  }
  return { statements: mails.map((m) => m.statement), wake: mails.flatMap((m) => m.wake) };
}

// A file's bytes go when nothing names its digest any more: no card on a
// board, no thread's picture, no thread's attachment, no attachment of a
// post in a dig, no link's picture, nothing a post behind a link carries.
export async function dropUnnamedFiles(env: Env, digests: string[]) {
  for (const sha256 of new Set(digests)) {
    if (!DIGEST.test(sha256)) continue;
    if (await one(env.DB, "SELECT 1 FROM board_items WHERE sha256 = ?1 UNION ALL SELECT 1 FROM threads WHERE picture_sha256 = ?1 UNION ALL SELECT 1 FROM thread_files WHERE sha256 = ?1 UNION ALL SELECT 1 FROM dig_post_files WHERE sha256 = ?1 UNION ALL SELECT 1 FROM link_previews WHERE picture_sha256 = ?1 LIMIT 1", sha256)) continue;
    // D1 takes five SELECTs in one statement.
    if (await one(env.DB, "SELECT 1 FROM link_preview_media WHERE picture_sha256 = ?1 OR video_sha256 = ?1 LIMIT 1", sha256)) continue;
    await env.FILES.delete(boardFileKey(blobKey(sha256)));
  }
}

// The emoji set in one thread, by what each is on: "" for the thread
// itself, else the reply's uuid.
type Reacted = Map<string, Reaction[]> | undefined;

type Held = Map<string, Row[]>;
type Names = Map<string, Named[]>;

const replyOut = (env: Env, row: Row, me: User, reacted: Reacted, attached?: Held, named?: Names) => ({
  uuid: row.reply_uuid, user: userPublic({ ...row, uuid: row.user_uuid }), body: row.body, created_at: row.created_at, edited_at: row.edited_at ?? null, is_mine: row.user_uuid === me.uuid,
  files: (attached?.get(String(row.reply_uuid)) ?? []).map((f) => fileOut(env, f)), mentions: named?.get(String(row.reply_uuid)) ?? [],
  reactions: reacted?.get(String(row.reply_uuid)) ?? [],
});

// A thread as the API answers it. `thread` carries its starter's PERSON
// columns beside its own, the starter's uuid as `user_uuid`.
function threadOut(env: Env, thread: Row, replies: Row[], me: User, reacted: Reacted, attached?: Held, named?: Names) {
  return {
    uuid: thread.thread_uuid, user: userPublic({ ...thread, uuid: thread.user_uuid }), is_mine: thread.user_uuid === me.uuid,
    paper_sha256: thread.paper_sha256, page: thread.page, y: thread.y, mark: thread.mark ?? null, box: thread.box ?? null,
    excerpt: thread.excerpt ?? null, picture_url: pictureUrl(env, thread), words: thread.words ?? null,
    // The project whose lounge it was started in; none for the Lounge's own.
    project_uuid: thread.project_uuid ?? null,
    created_at: thread.created_at, edited_at: thread.edited_at ?? null, files: (attached?.get(String(thread.thread_uuid)) ?? []).map((f) => fileOut(env, f)),
    mentions: named?.get(String(thread.thread_uuid)) ?? [],
    reactions: reacted?.get("") ?? [], replies: replies.map((r) => replyOut(env, r, me, reacted, attached, named)),
  };
}

// Said when asked, not as the module is read: friends.ts, which PERSON is
// from, reads projects.ts, which reads this file for a project's lounge.
const THREAD = () => `t.uuid AS thread_uuid, t.user_uuid, t.project_uuid, t.paper_sha256, t.page, t.y, t.mark, t.box, t.excerpt, t.picture_sha256, t.words, t.created_at, t.edited_at, ${PERSON}`;
const REPLY = () => `r.uuid AS reply_uuid, r.thread_uuid, r.user_uuid, r.body, r.created_at, r.edited_at, ${PERSON}`;

// The paper a thread came from, for the thread's jacket and its Lounge
// row to name. A thread outlives a paper taken out of Papol, and then
// names none.
const PAPER = "p.sha256 AS paper_found, p.title, p.authors, p.journal, p.year";
const paperOut = (row: Row) => (row.paper_found == null ? null : { sha256: row.paper_sha256, title: row.title, authors: row.authors, journal: row.journal, year: row.year });

async function repliesOf(env: Env, threadUuids: string[]): Promise<Map<string, Row[]>> {
  const found = new Map<string, Row[]>();
  if (!threadUuids.length) return found;
  const rows = await allIn<Row>(env.DB, threadUuids,
    (marks) => `SELECT ${REPLY()} FROM thread_replies r JOIN users u ON u.uuid = r.user_uuid
     WHERE r.thread_uuid IN (${marks}) ORDER BY r.created_at, r.uuid`);
  for (const row of rows) found.set(String(row.thread_uuid), [...(found.get(String(row.thread_uuid)) ?? []), row]);
  return found;
}

// The thread a route was asked about, if the reader sees it.
async function seenThread(env: Env, uuid: string, me: User): Promise<Row> {
  const thread = UUID.test(uuid) ? await one<Row>(env.DB,
    `SELECT ${THREAD()}, ${PAPER} FROM threads t JOIN users u ON u.uuid = t.user_uuid LEFT JOIN papers p ON p.sha256 = t.paper_sha256 AND p.deleted_at IS NULL
     WHERE t.uuid = ? AND ${seesThread(userLiteral(me.uuid))}`, uuid.toLowerCase()) : null;
  return thread ?? refuse(404, "Thread not found");
}

async function answer(env: Env, uuid: string, me: User) {
  const thread = await seenThread(env, uuid, me);
  const uuids = [String(thread.thread_uuid)];
  const said = await repliesOf(env, uuids);
  // Read on its own, a thread says whom the reader can name in it, and
  // the project whose lounge it is in, which is where it is read.
  const project = thread.project_uuid ? await one<Row>(env.DB, "SELECT uuid, name FROM projects WHERE uuid = ?", String(thread.project_uuid)) : null;
  return json({
    ...threadOut(env, thread, said.get(uuids[0]) ?? [], me, (await reactionsIn(env, "thread", uuids, me)).get(uuids[0]), await filesOf(env, uuids), await mentionsOf(env, uuids)),
    paper: paperOut(thread), mentionable: (await mentionable(env, me, thread)).map(userPublic),
    project: project ? { uuid: project.uuid, name: project.name } : null,
  });
}

// The Lounge's thread rows: every thread the reader sees that was started
// or replied in since `since`, with its paper. A thread is new to the
// reader when someone else started it or replied in it after `seen`.
//
// With `projectUuid`, a project's lounge instead: the threads started in
// it, all of them, each new by what its reader last saw of that thread
// (project_member_reads, kind 'thread') and, before they saw any of it,
// of the project (`seen`). The Lounge itself holds no project's thread.
// `arrived` is a thread of the Lounge come to by its address (the mail and
// the Inbox lead to one): it has its row however long ago it was last
// written in.
export async function threadRows(env: Env, me: User, since: string, seen: string, projectUuid?: string, memberUuid?: string, arrived?: string) {
  const mine = userLiteral(me.uuid);
  const threads = await all<Row>(env.DB,
    `SELECT ${THREAD()}, ${PAPER}${projectUuid ? ", coalesce(seen.seen_at, ?3) AS read_at" : ""}
     FROM threads t JOIN users u ON u.uuid = t.user_uuid LEFT JOIN papers p ON p.sha256 = t.paper_sha256 AND p.deleted_at IS NULL
     ${projectUuid ? "LEFT JOIN project_member_reads seen ON seen.member_uuid = ?4 AND seen.item_kind = 'thread' AND seen.item_uuid = t.uuid" : ""}
     WHERE ${seesThread(mine)} AND (t.paper_sha256 IS NULL OR p.sha256 IS NOT NULL)
       AND ${projectUuid ? "t.project_uuid = ?2" : "t.project_uuid IS NULL"}
       AND (t.created_at > ?1 OR EXISTS (SELECT 1 FROM thread_replies x WHERE x.thread_uuid = t.uuid AND x.created_at > ?1)${!projectUuid && arrived ? " OR t.uuid = ?2" : ""})`,
    since, ...(projectUuid ? [projectUuid, seen, memberUuid ?? ""] : arrived ? [arrived] : []));
  const replies = await repliesOf(env, threads.map((t) => String(t.thread_uuid)));
  const attached = await filesOf(env, threads.map((t) => String(t.thread_uuid)));
  const reacted = await reactionsIn(env, "thread", threads.map((t) => String(t.thread_uuid)), me);
  const named = await mentionsOf(env, threads.map((t) => String(t.thread_uuid)));
  return threads.map((t) => {
    const said = replies.get(String(t.thread_uuid)) ?? [];
    const out = threadOut(env, t, said, me, reacted.get(String(t.thread_uuid)), attached, named);
    // Who spoke in it, each once, the starter first: what the Lounge
    // narrows a friend's rows by.
    const lines = [{ user: out.user, did: "started", at: String(t.created_at) }];
    for (const reply of out.replies) {
      const line = lines.find((l) => (l.user as { uuid: unknown }).uuid === reply.user.uuid);
      if (line) { if (line.did === "replied") line.at = String(reply.created_at); } else lines.push({ user: reply.user, did: "replied", at: String(reply.created_at) });
    }
    const times = [{ at: String(t.created_at), by: t.user_uuid }, ...said.map((r) => ({ at: String(r.created_at), by: r.user_uuid }))];
    const at = times.reduce((latest, x) => (x.at > latest ? x.at : latest), "");
    const readAt = projectUuid ? String(t.read_at) : seen;
    return {
      kind: "thread", key: `thread:${t.thread_uuid}`, at, is_new: times.some((x) => x.by !== me.uuid && x.at > readAt),
      // How far a project's member has read once they open it (routes/projects.ts, reads).
      ...(projectUuid ? { news_through: at } : {}),
      thread: out, paper: paperOut(t), lines,
    };
  });
}

export function threadRoutes(router: Router) {
  // Send something selected in a paper to the Lounge: its words, or the
  // picture of a clipped rectangle already uploaded as a board file is,
  // the place it came from, and the sender's own words.
  router.on("POST", "/api/threads", async ({ request, env }) => {
    const me = await currentUser(request, env);
    const data = await readJson<Row>(request);
    const check = validate.checking();
    // A thread comes from a paper, or is started in the Lounge itself
    // with words alone and names no paper and no place.
    const fromPaper = data.paper_sha256 != null;
    const digest = fromPaper ? check.string("paper_sha256", data.paper_sha256, { pattern: DIGEST }) : null;
    const page = fromPaper ? check.integer("page", data.page, { min: 1 }) : null;
    const y = fromPaper ? check.number("y", data.y, { min: 0, max: 1 }) : null;
    const mark = fromPaper ? check.string("mark", data.mark, { min: 1, max: PLACE_MAX, pattern: PLACE, optional: true }) : null;
    const box = fromPaper ? check.string("box", data.box, { min: 1, max: PLACE_MAX, pattern: PLACE, optional: true }) : null;
    const excerpt = check.string("excerpt", data.excerpt, { max: EXCERPT_MAX, optional: true })?.trim() || null;
    const picture = check.string("picture_sha256", data.picture_sha256, { pattern: DIGEST, optional: true });
    const words = check.string("words", data.words, { max: WORDS_MAX, optional: true })?.trim() || null;
    if (fromPaper && !excerpt && !picture) check.fail("a thread from a paper starts from selected words or a picture");
    if (!fromPaper && (excerpt || picture)) check.fail("selected words and a picture come from a paper");
    // What the starter attached: pictures and files, uploaded already as
    // board files are, each named by its digest.
    const attached = attaching(check, data.files);
    if (fromPaper && attached.length) check.fail("files are attached to a thread started in the Lounge");
    const wanted = asked(check, data.mentions);
    if (!fromPaper && !words && !attached.length) check.fail("a thread started in the Lounge needs words or a file");
    // Started in a project's lounge, it names the project, which only a
    // member does.
    const inProject = data.project_uuid == null ? null : check.string("project_uuid", data.project_uuid, { pattern: UUID })?.toLowerCase() ?? null;
    check.done();
    const seat = inProject ? await one<{ shows_lounge: number }>(env.DB,
      "SELECT p.shows_lounge FROM project_members m JOIN projects p ON p.uuid = m.project_uuid AND p.deleted_at IS NULL WHERE m.project_uuid = ? AND m.user_uuid = ?", inProject, me.uuid) : null;
    if (inProject && !seat) refuse(403, "Only members start a thread in a project's lounge");
    if (inProject && !seat!.shows_lounge) refuse(403, "This project's lounge is turned off");
    for (const file of attached) {
      if (!(await stored(env, boardFileKey(blobKey(file.sha256!))))) refuse(409, `${file.name} has not been uploaded`);
    }
    if (digest) {
      const paper = await one<Row>(env.DB, "SELECT sha256 FROM papers WHERE sha256 = ? AND deleted_at IS NULL", digest);
      if (!paper) refuse(404, "Paper not found");
    }
    if (picture && !(await stored(env, boardFileKey(blobKey(picture))))) refuse(409, "The picture has not been uploaded");
    const uuid = newUuid();
    const at = now();
    const told = await naming(env, me, { uuid, user_uuid: me.uuid, project_uuid: inProject }, null, words, wanted, at, true);
    await batch(env.DB, [insert(env.DB, "threads", {
      uuid, user_uuid: me.uuid, project_uuid: inProject, paper_sha256: digest, page, y, mark: mark ?? null, box: box ?? null,
      excerpt, picture_sha256: picture ?? null, words, created_at: at,
    }), ...attached.map((file, position) => insert(env.DB, "thread_files", { uuid: newUuid(), thread_uuid: uuid, ...file, position })), ...told.statements]);
    await wake(env, told.wake);
    return answer(env, uuid, me);
  });

  router.on("GET", "/api/threads/:uuid", async ({ request, env, params }) => {
    return answer(env, params.uuid, await currentUser(request, env));
  });

  // The links in what was said in a thread the reader sees, each as the
  // page it leads to describes itself (linkPreview.ts): by what carries
  // it, the thread's uuid for its starter's words, else the reply's. Asked
  // for apart from the thread, which is not kept waiting on other sites;
  // the links are the thread's own, so nobody has a page read by naming it.
  // A link to Papol itself (an invitation to a project, a paper) is said
  // from what Papol holds.
  router.on("GET", "/api/threads/:uuid/link-previews", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const thread = await seenThread(env, params.uuid, me);
    const uuid = String(thread.thread_uuid);
    const said: [string, string[]][] = [[uuid, linksIn(thread.words as string | null)]];
    for (const reply of (await repliesOf(env, [uuid])).get(uuid) ?? []) said.push([String(reply.reply_uuid), linksIn(reply.body as string)]);
    // A link to Papol itself is said from here, and is never fetched.
    const here = new Set([new URL(request.url).origin, new URL(await siteUrl(env)).origin]);
    const written = [...new Set(said.flatMap(([, links]) => links))];
    const read: Map<string, LinkPreview> = await linkPreviews(env, written.filter((link) => !ownLink(link, here)));
    for (const link of written.filter((each) => ownLink(each, here))) {
      const own = await ownLinkPreview(env, link);
      if (own) read.set(link, own);
    }
    const previews: Record<string, unknown[]> = {};
    for (const [on, links] of said) {
      const found = links.flatMap((link) => read.get(link) ?? []);
      if (found.length) previews[on] = found;
    }
    return json({ previews });
  });

  // A link's picture.
  router.on("GET", "/api/link-pictures/:sha256", async ({ env, params }) => linkPicture(env, params.sha256));

  // A video a post behind a link carries.
  router.on("GET", "/api/link-videos/:sha256", async ({ request, env, params }) => linkVideo(env, request, params.sha256));

  // Reply in a thread the reader sees.
  router.on("POST", "/api/threads/:uuid/replies", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const thread = await seenThread(env, params.uuid, me);
    const data = await readJson<Row>(request);
    const check = validate.checking();
    // A reply is words, pictures and files, or both.
    const attached = attaching(check, data.files);
    const body = check.string("body", typeof data.body === "string" ? data.body.trim() : data.body ?? "", { min: attached.length ? 0 : 1, max: WORDS_MAX }) ?? "";
    const wanted = asked(check, data.mentions);
    check.done();
    for (const file of attached) {
      if (!(await stored(env, boardFileKey(blobKey(file.sha256!))))) refuse(409, `${file.name} has not been uploaded`);
    }
    const uuid = newUuid();
    const at = now();
    const told = await naming(env, me, thread, uuid, body, wanted, at, true);
    const others = await tellThread(env, me, thread, uuid, body, attached.length, told.named, at);
    await batch(env.DB, [
      insert(env.DB, "thread_replies", { uuid, thread_uuid: thread.thread_uuid, user_uuid: me.uuid, body, created_at: at }),
      ...attached.map((file, position) => insert(env.DB, "thread_files", { uuid: newUuid(), thread_uuid: thread.thread_uuid, reply_uuid: uuid, ...file, position })),
      ...told.statements, ...others.statements,
    ]);
    await wake(env, [...told.wake, ...others.wake]);
    return answer(env, String(thread.thread_uuid), me);
  });

  // Its starter rewords a thread: their own words, and nothing else of
  // it. Words can be taken away where something else is left to read:
  // what was selected in the paper, or what was attached.
  router.on("PUT", "/api/threads/:uuid", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const thread = await seenThread(env, params.uuid, me);
    if (thread.user_uuid !== me.uuid) refuse(403, "Only whoever started a thread rewords it");
    const data = await readJson<Row>(request);
    const check = validate.checking();
    const words = check.string("words", data.words, { max: WORDS_MAX, optional: true })?.trim() || null;
    // What it carries is said anew with its words, as it was said when the
    // thread was started; left unsaid, it stays as it is.
    const held = await all<Row>(env.DB, "SELECT uuid, sha256, name, mime, size FROM thread_files WHERE thread_uuid = ? AND reply_uuid IS NULL ORDER BY position", thread.thread_uuid);
    const from = Boolean(thread.excerpt || thread.picture_sha256);
    const carried = data.files === undefined ? null : reattaching(check, held, data.files);
    if (from && carried?.files.length) check.fail("files are attached to a thread started in the Lounge");
    if (!words && !from && !(carried ? carried.files.length : held.length)) check.fail("a thread started in the Lounge needs words or a file");
    const wanted = asked(check, data.mentions);
    check.done();
    for (const file of carried?.added ?? []) {
      if (!(await stored(env, boardFileKey(blobKey(file.sha256!))))) refuse(409, `${file.name} has not been uploaded`);
    }
    const at = now();
    const told = await naming(env, me, thread, null, words, wanted, at, false);
    await batch(env.DB, [
      ...(words !== (thread.words ?? null) || carried?.changed ? [update(env.DB, "threads", "uuid", thread.thread_uuid, { words, edited_at: at })] : []),
      ...(carried?.changed ? [
        statement(env.DB, "DELETE FROM thread_files WHERE thread_uuid = ? AND reply_uuid IS NULL", thread.thread_uuid),
        ...carried.files.map((file) => insert(env.DB, "thread_files", { ...file, thread_uuid: thread.thread_uuid })),
      ] : []),
      ...told.statements,
    ]);
    // What was taken away goes, bytes and all, unless something else names the same bytes.
    if (carried?.changed) await dropUnnamedFiles(env, carried.gone);
    await wake(env, told.wake);
    return answer(env, String(thread.thread_uuid), me);
  });

  // Its starter removes a thread, replies and all.
  router.on("DELETE", "/api/threads/:uuid", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const thread = await seenThread(env, params.uuid, me);
    if (thread.user_uuid !== me.uuid) refuse(403, "Only whoever started a thread removes it");
    const gone = await all<Row>(env.DB, "SELECT sha256 FROM thread_files WHERE thread_uuid = ?", thread.thread_uuid);
    await batch(env.DB, [
      statement(env.DB, "DELETE FROM thread_mentions WHERE thread_uuid = ?", thread.thread_uuid),
      statement(env.DB, "DELETE FROM thread_replies WHERE thread_uuid = ?", thread.thread_uuid),
      statement(env.DB, "DELETE FROM thread_files WHERE thread_uuid = ?", thread.thread_uuid),
      statement(env.DB, "DELETE FROM threads WHERE uuid = ?", thread.thread_uuid),
    ]);
    // Its attachments go with it, unless something else names the same bytes.
    await dropUnnamedFiles(env, gone.map((f) => String(f.sha256)));
    return json({ message: "Thread removed" });
  });

  // A reply is taken back by whoever wrote it; the thread stays.
  router.on("DELETE", "/api/thread-replies/:uuid", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const reply = UUID.test(params.uuid) ? await one<Row>(env.DB, "SELECT uuid, thread_uuid FROM thread_replies WHERE uuid = ? AND user_uuid = ?", params.uuid.toLowerCase(), me.uuid) : null;
    if (!reply) refuse(404, "Reply not found");
    // The emoji set on it go with it, and what it carried and whom it named.
    const gone = await all<Row>(env.DB, "SELECT sha256 FROM thread_files WHERE reply_uuid = ?", reply.uuid);
    await batch(env.DB, [
      statement(env.DB, "DELETE FROM thread_files WHERE reply_uuid = ?", reply.uuid),
      statement(env.DB, "DELETE FROM thread_mentions WHERE reply_uuid = ?", reply.uuid),
      statement(env.DB, "DELETE FROM thread_replies WHERE uuid = ?", reply.uuid),
    ]);
    await dropUnnamedFiles(env, gone.map((f) => String(f.sha256)));
    return answer(env, String(reply.thread_uuid), me);
  });

  // A reply is reworded by whoever wrote it, while they still see the thread.
  router.on("PUT", "/api/thread-replies/:uuid", async ({ request, env, params }) => {
    const me = await currentUser(request, env);
    const reply = UUID.test(params.uuid) ? await one<Row>(env.DB, "SELECT uuid, thread_uuid, body FROM thread_replies WHERE uuid = ? AND user_uuid = ?", params.uuid.toLowerCase(), me.uuid) : null;
    if (!reply) refuse(404, "Reply not found");
    const thread = await seenThread(env, String(reply.thread_uuid), me);
    const data = await readJson<Row>(request);
    const check = validate.checking();
    // Its words can be taken away where what it carries is left to read.
    // What it carries is said anew with its words; left unsaid, it stays as it is.
    const held = await all<Row>(env.DB, "SELECT uuid, sha256, name, mime, size FROM thread_files WHERE reply_uuid = ? ORDER BY position", reply.uuid);
    const carried = data.files === undefined ? null : reattaching(check, held, data.files);
    const carries = (carried ? carried.files.length : held.length) > 0;
    const body = check.string("body", typeof data.body === "string" ? data.body.trim() : data.body ?? "", { min: carries ? 0 : 1, max: WORDS_MAX }) ?? "";
    const wanted = asked(check, data.mentions);
    check.done();
    for (const file of carried?.added ?? []) {
      if (!(await stored(env, boardFileKey(blobKey(file.sha256!))))) refuse(409, `${file.name} has not been uploaded`);
    }
    const at = now();
    const told = await naming(env, me, thread, String(reply.uuid), body, wanted, at, false);
    await batch(env.DB, [
      ...(body !== reply.body || carried?.changed ? [update(env.DB, "thread_replies", "uuid", reply.uuid, { body, edited_at: at })] : []),
      ...(carried?.changed ? [
        statement(env.DB, "DELETE FROM thread_files WHERE reply_uuid = ?", reply.uuid),
        ...carried.files.map((file) => insert(env.DB, "thread_files", { ...file, thread_uuid: thread.thread_uuid, reply_uuid: reply.uuid })),
      ] : []),
      ...told.statements,
    ]);
    if (carried?.changed) await dropUnnamedFiles(env, carried.gone);
    await wake(env, told.wake);
    return answer(env, String(thread.thread_uuid), me);
  });

  // Something attached to a thread, where the bucket has no address of
  // its own. Named by a minted uuid, as a card's file is.
  router.on("GET", "/api/thread-files/:uuid", async ({ request, env, params }) => {
    return attachedFile(env, request, UUID.test(params.uuid) ? await one<Row>(env.DB, "SELECT sha256, name, mime FROM thread_files WHERE uuid = ?", params.uuid.toLowerCase()) : null);
  });

  // A thread's picture, by the thread. Served to whoever names the
  // thread, as a card's file is: a picture drawn in a page is asked for
  // without a credential.
  router.on("GET", "/api/threads/:uuid/picture", async ({ env, params }) => {
    const thread = UUID.test(params.uuid) ? await one<Row>(env.DB, "SELECT picture_sha256 FROM threads WHERE uuid = ?", params.uuid.toLowerCase()) : null;
    if (!thread?.picture_sha256) refuse(404, "Picture not found");
    const key = boardFileKey(blobKey(String(thread.picture_sha256)));
    const object = await env.FILES.get(key);
    if (!object) refuse(404, "Picture not found");
    return new Response(object.body, { headers: { "content-type": "image/png", "content-length": String(object.size), "cache-control": "public, max-age=31536000, immutable" } });
  });
}
