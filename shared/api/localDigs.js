import { nativeRepository, newUuid } from '../nativeData.js';

// ---------- A dig of one's own, on the Mac ----------
//
// What its writer wrote about a paper, or at a mark of theirs on one, is
// kept in the nook's replica as a summary is: written there first, read
// from there, and sent at the next sync. So a paper added a moment ago is
// dug before the service has heard of it, and a dig is read and reworded
// with no network at all. What is posted in a dig, the emoji set on it,
// what its own words carry, and a dig on a project's card stay with the service (projects.js asks
// it for those, and adds them to what is read here).
//
// The rows are the replica's (`digs` in schema/domain/domain.sql), each
// read with the title of its paper and the mark it is at. What is made of
// them here is what the service answers for the same dig (routes/digs.ts,
// routes/projects.ts), so the jacket, the viewer and the Digs place read
// one shape wherever a dig came from.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DIGEST = /^[0-9a-f]{64}$/i;

// How a dig begins, in a line: as the service cuts it (projects.ts).
export function excerpt(body) {
  const lines = String(body ?? '').split('\n');
  const own = lines.filter((line) => !/^\s*>/.test(line));
  const words = (own.join(' ').trim() ? own : lines).join(' ')
    .replace(/\[([^\]]*)\]\((?:[^()\s]|\([^()\s]*\))*\)/g, '$1')
    .replace(/^\s*>\s?/, '')
    .replace(/(\*\*|__|`)/g, '');
  const flat = words.replace(/\s+/g, ' ').trim();
  return flat.length > 180 ? `${flat.slice(0, 177).trimEnd()}…` : flat;
}

// How far down its page a mark sits, as a fraction from the top.
function markDown(mark) {
  const body = mark?.body ?? {};
  const ys = (body.points ?? []).map((point) => Number(point.y)).filter(Number.isFinite);
  const down = typeof body.anchor?.y === 'number' ? 1 - body.anchor.y
    : ys.length ? 1 - Math.max(...ys)
    : typeof body.frame?.y === 'number' ? body.frame.y
    : null;
  return down == null ? null : Math.min(1, Math.max(0, down));
}

// Where an anchor stands on its page, as the service says it
// (annotationPoint): across and down as fractions, y down.
function markPoint(mark) {
  const { x, y } = mark?.body?.anchor ?? {};
  if (mark?.kind !== 'anchor' || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, 1 - y)) };
}

// The piece of its page a clip or ink covers, as the service says it
// (annotationShows): a box in screen-space fractions, ink with its stroke.
function markShows(mark) {
  const body = mark?.body ?? {};
  const page = Number(body.source?.page ?? mark?.page);
  if (!Number.isInteger(page) || page < 1) return null;
  if (mark.kind === 'clip') {
    const { x, y, w, h } = body.source ?? {};
    return [x, y, w, h].every(Number.isFinite) && w > 0 && h > 0 ? { page, x, y, w, h } : null;
  }
  if (mark.kind !== 'ink') return null;
  const points = (body.points ?? []).map((p) => [Number(p.x), 1 - Number(p.y)]).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  if (!points.length) return null;
  const width = typeof body.width === 'number' ? body.width : 0.004;
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const left = Math.max(0, Math.min(...xs) - width / 2), top = Math.max(0, Math.min(...ys) - width / 2);
  const right = Math.min(1, Math.max(...xs) + width / 2), bottom = Math.min(1, Math.max(...ys) + width / 2);
  return { page, x: left, y: top, w: right - left, h: bottom - top, ink: [{ points, color: body.color ?? '#b3923d', width, opacity: body.opacity ?? 1, shape: body.shape === 'round' ? 'round' : 'flat' }] };
}

function markLabel(mark) {
  // By where it is, whatever its kind, as the server names it.
  return mark?.page ? `On page ${mark.page}` : 'An annotation';
}

// What a dig is about, named as the service names it.
function subjectOf({ paper_sha256: paper, paper_title: title = null, annotation_uuid: markUuid = null, annotation: mark = null }, owner) {
  if (!markUuid) return { key: `paper:${paper}`, kind: 'paper', paper_sha256: paper, label: title ?? 'A paper' };
  return {
    key: `annotation:${markUuid}`, kind: 'annotation', annotation_uuid: markUuid, paper_sha256: paper, paper_title: title,
    annotation_kind: mark?.kind ?? null, page: mark?.page ?? null, down: markDown(mark), point: markPoint(mark), shows: markShows(mark),
    user_uuid: mark?.user_uuid ?? null, by: mark ? owner?.display_name ?? null : null, label: markLabel(mark),
  };
}

// The reader as others are shown: whose every dig here is.
async function reader() {
  const account = await nativeRepository.account().catch(() => null);
  if (!account) return null;
  return {
    uuid: account.uuid, display_name: account.display_name, affiliation: account.affiliation ?? null,
    avatar_path: account.avatar_path ?? null, email: account.email_public ? account.email : null,
  };
}

// A dig as its card reads it (the service's digOut): its writer's words,
// with nothing posted in it and nothing attached, which are the
// service's to add.
function card(row, owner) {
  return {
    uuid: row.uuid, created_at: row.created_at, updated_at: row.updated_at, revision: row.revision,
    project: null, subject: subjectOf(row, owner), owner, is_mine: true,
    text: row.text, edited_at: row.edited_at ?? null, reactions: [], files: [],
    can_post: false, mentionable: [], posts: [],
  };
}

// A dig as a list holds it (the service's digsFrom).
function line(row, owner) {
  return {
    uuid: row.uuid, project_uuid: null, created_at: row.created_at, updated_at: row.updated_at,
    owner, is_mine: true, text: row.text, excerpt: excerpt(row.text),
    subject: subjectOf(row, owner),
    post_count: 0, unread: 0, is_new: false, news_through: row.created_at,
    voices: owner ? [owner] : [],
    last_post: { user: owner, excerpt: excerpt(row.text), created_at: row.created_at },
  };
}

// A dig as the viewer pins it (the service's pinsOf): one dig, the
// reader's own, with nothing new in it.
function pin(row, owner) {
  return {
    uuid: row.uuid, mine: row.uuid, dig_count: 1, post_count: 0, unread: 0, is_new: false,
    voices: owner ? [owner] : [],
    lead: { owner, excerpt: excerpt(row.text) },
    digs: [{ uuid: row.uuid, owner, created_at: row.created_at, is_new: false }],
  };
}

// A mark a dig is still shown at: one the reader has not removed.
const shown = (row) => !row.annotation_uuid || (row.annotation && !row.annotation.deleted_at && row.annotation.kind !== 'note');

// What a subject key names here: a paper by its digest, or a mark of the
// reader's own that this replica holds, with the paper it is on. Null for
// anything else (a card, or a mark on a paper the replica does not hold),
// which is the service's to answer.
async function named(key) {
  const [kind, name, more] = String(key).split(':');
  if (more !== undefined || !name) return null;
  if (kind === 'paper' && DIGEST.test(name)) return { paper_sha256: name.toLowerCase(), annotation_uuid: null, annotation: null };
  if (kind !== 'annotation' || !UUID.test(name)) return null;
  const mark = await nativeRepository.annotation(name.toLowerCase());
  return mark ? { paper_sha256: mark.paper_sha256, annotation_uuid: mark.uuid, annotation: mark } : null;
}

const onSubject = (rows, subject) => rows.find((row) => (row.annotation_uuid ?? null) === subject.annotation_uuid);

// Where a pin on a subject leads: the reader's own dig on it, if any.
// Null where the subject is not one this replica can answer for.
export async function findLocalDigs(key) {
  const subject = await named(key);
  if (!subject) return null;
  const [rows, owner] = await Promise.all([nativeRepository.digs(subject.paper_sha256), reader()]);
  const row = onSubject(rows, subject);
  return {
    mine: row?.uuid ?? null, digs: row ? [line(row, owner)] : [], project: null,
    subject: subjectOf(row ?? { ...subject, paper_title: rows[0]?.paper_title ?? null }, owner),
  };
}

// One of the reader's own digs by its name, or null when it is not here:
// somebody else's, or one on a project's card.
export async function localDig(uuid) {
  if (!UUID.test(String(uuid))) return null;
  const [rows, owner] = await Promise.all([nativeRepository.digs(), reader()]);
  const row = rows.find((dig) => dig.uuid === String(uuid).toLowerCase());
  return row ? card(row, owner) : null;
}

// Digging a subject: written into the replica, and sent when it can be.
// Null where the subject is not one this replica can answer for.
export async function startLocalDig(key, text) {
  const subject = await named(key);
  if (!subject) return null;
  if (onSubject(await nativeRepository.digs(subject.paper_sha256), subject)) throw new Error('You have dug this already');
  const uuid = newUuid();
  const values = { paper_sha256: subject.paper_sha256, annotation_uuid: subject.annotation_uuid, text: String(text).trim() };
  await nativeRepository.transact([{ table: 'digs', uuid, operation: 'upsert', values }]);
  // It is written: whatever reading it back comes to, the answer is the
  // dig, never a second writing of it somewhere else.
  const at = new Date().toISOString();
  return (await localDig(uuid).catch(() => null))
    ?? card({ uuid, ...values, annotation: subject.annotation, created_at: at, updated_at: at, revision: 1 }, await reader());
}

// Its writer rewords a dig. Null when the dig is not one held here.
export async function editLocalDig(uuid, text) {
  const held = (await nativeRepository.digs()).find((dig) => dig.uuid === uuid);
  if (!held) return null;
  await nativeRepository.transact([{
    table: 'digs', uuid, operation: 'upsert',
    values: { paper_sha256: held.paper_sha256, annotation_uuid: held.annotation_uuid ?? null, text: String(text).trim() },
  }]);
  const reworded = await localDig(uuid);
  // The service says when a dig was reworded, at the next sync. Until
  // then the card says so by this Mac's clock.
  return reworded && { ...reworded, edited_at: reworded.edited_at ?? new Date().toISOString() };
}

// Its writer removes a dig. False when the dig is not one held here.
export async function removeLocalDig(uuid) {
  if (!(await nativeRepository.digs()).some((dig) => dig.uuid === uuid)) return false;
  await nativeRepository.transact([{ table: 'digs', uuid, operation: 'delete', values: {} }]);
  return true;
}

// The reader's own digs on a paper as the viewer pins them: by mark, and
// the one on the paper itself.
export async function localPinsOn(paperSha256) {
  const [rows, owner] = await Promise.all([nativeRepository.digs(paperSha256), reader()]);
  const digs = {};
  let onPaper = null;
  for (const row of rows) {
    if (!row.annotation_uuid) onPaper = pin(row, owner);
    else if (shown(row)) digs[row.annotation_uuid] = pin(row, owner);
  }
  return { digs, paper_digs: onPaper };
}

// The reader's own digs at their marks on a paper, in reading order.
export async function localMarkDigsOn(paperSha256) {
  const [rows, owner] = await Promise.all([nativeRepository.digs(paperSha256), reader()]);
  const digs = rows.filter((row) => row.annotation_uuid && shown(row)).map((row) => line(row, owner));
  digs.sort((a, b) => (a.subject.page ?? 0) - (b.subject.page ?? 0) || (a.subject.down ?? 0) - (b.subject.down ?? 0));
  return { digs };
}

// Every dig of the reader's own, as the Digs place lists them: on a paper
// still held, or at a mark still there.
export async function listLocalDigs() {
  const [rows, owner] = await Promise.all([nativeRepository.digs(), reader()]);
  return rows.filter((row) => row.paper_title != null && shown(row)).map((row) => ({
    uuid: row.uuid, text: row.text, created_at: row.created_at, edited_at: row.edited_at ?? null,
    subject: subjectOf(row, owner), project: null,
  }));
}
