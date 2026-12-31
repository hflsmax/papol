import { jsonRequest, request } from '../httpClient.js';
import { onServer } from './serverOperation.js';
import { nativeDataActive } from '../nativeData.js';
import { inOfflineMode } from '../connectivity.js';
import {
  editLocalDig, findLocalDigs, listLocalDigs, localDig, localMarkDigsOn, localPinsOn, removeLocalDig, startLocalDig,
} from './localDigs.js';
import { paperName } from '../paperName.js';

// ---------- Projects ----------

// Projects are shared, online-only state: Papol macOS asks
// the server for them rather than keeping them in its private replica.

// Every project, the viewer's own first. Given a paper, each of the viewer's
// projects also says whether it holds that paper (`has_paper`).
export function listProjects({ paperSha256 } = {}) {
  return request(paperSha256 ? `/projects?paper=${paperSha256}` : '/projects');
}

// Private or public is said as a project is started: a private one is
// told to nobody outside it.
export function createProject(name, { isPrivate = false } = {}) {
  return jsonRequest('/projects', 'POST', { name, is_private: isPrivate });
}

export function getProject(uuid) {
  return request(`/projects/${uuid}`);
}

// Reading is explicit: ordinary project fetches are safe to use for polling.
// `through` is the newest activity actually displayed, so a concurrent newer
// arrival is not accidentally consumed.
export function markProjectItemRead(uuid, kind, item, through) {
  return jsonRequest(`/projects/${uuid}/reads`, 'POST', { kind, item, through });
}

export function markProjectRead(uuid, items) {
  return Promise.all(items.map(({ kind, item, through }) => markProjectItemRead(uuid, kind, item, through)));
}

export function renameProject(uuid, name) {
  return jsonRequest(`/projects/${uuid}`, 'PUT', { name });
}

export function describeProject(uuid, description) {
  return jsonRequest(`/projects/${uuid}`, 'PUT', { description });
}

// The keeper's two choices of what the project has: its Boards, and its
// Lounge. Off, the thing is shown to no member; what it held is kept.
export function showBoards(uuid, shows) {
  return jsonRequest(`/projects/${uuid}`, 'PUT', { shows_boards: shows });
}

export function showLounge(uuid, shows) {
  return jsonRequest(`/projects/${uuid}`, 'PUT', { shows_lounge: shows });
}

// And whether it is private: told to nobody outside it.
export function makeProjectPrivate(uuid, isPrivate) {
  return jsonRequest(`/projects/${uuid}`, 'PUT', { is_private: isPrivate });
}

export function deleteProject(uuid) {
  return request(`/projects/${uuid}`, { method: 'DELETE' });
}

export function openInvitation(uuid) {
  return request(`/projects/${uuid}/invite`, { method: 'POST' });
}

export function revokeInvitation(uuid) {
  return request(`/projects/${uuid}/invite`, { method: 'DELETE' });
}

export function previewInvitation(code) {
  return request(`/project-invites/${encodeURIComponent(code)}`);
}

export function acceptInvitation(code) {
  return request(`/project-invites/${encodeURIComponent(code)}`, { method: 'POST' });
}

// People in Papol a keeper can invite, found by name or whole address.
export function findPeople(uuid, query) {
  return request(`/projects/${uuid}/people?q=${encodeURIComponent(query)}`);
}

// A keeper invites someone by name: they are told in their inbox and by
// email, and are a member once they accept. Taking the invitation back
// takes its line out of their inbox.
export function inviteMember(uuid, userUuid) {
  return jsonRequest(`/projects/${uuid}/invitations`, 'POST', { user_uuid: userUuid });
}

export function withdrawInvitation(uuid, userUuid) {
  return request(`/projects/${uuid}/invitations/${userUuid}`, { method: 'DELETE' });
}

// The invited one's answer to a keeper's invitation. Accept answers with
// the project, as a member sees it; Not now is quiet.
export function acceptProjectInvitation(uuid) {
  return request(`/projects/${uuid}/invitation/accept`, { method: 'POST' });
}

export function declineProjectInvitation(uuid) {
  return request(`/projects/${uuid}/invitation/decline`, { method: 'POST' });
}

// The keeper answers someone who asked to join. Accept lets them in and
// tells them; Not now is quiet, and the ask is not shown again.
export function acceptAsk(uuid, userUuid) {
  return request(`/projects/${uuid}/asks/${userUuid}/accept`, { method: 'POST' });
}

export function declineAsk(uuid, userUuid) {
  return request(`/projects/${uuid}/asks/${userUuid}/decline`, { method: 'POST' });
}

export function setKeeper(uuid, userUuid, isKeeper) {
  return jsonRequest(`/projects/${uuid}/members/${userUuid}`, 'PUT', { is_keeper: isKeeper });
}

// A member's own choice: whether this project reads their digs and ink on
// papers they keep on a private shelf.
export function showPrivateShelf(uuid, shows) {
  return jsonRequest(`/projects/${uuid}/membership`, 'PUT', { shows_private_shelf: shows });
}

// A member's own choice: whether this project's papers and boards are
// listed in their nook beside what they keep.
export function showInNook(uuid, shows) {
  return jsonRequest(`/projects/${uuid}/membership`, 'PUT', { shows_in_nook: shows });
}

// A member's own choice: whether what is done in this project is also
// listed in their own Lounge.
export function showInLounge(uuid, shows) {
  return jsonRequest(`/projects/${uuid}/membership`, 'PUT', { shows_in_lounge: shows });
}

// What someone who has just joined answers, the three together:
// `shows_in_nook`, `shows_in_lounge` and `shows_private_shelf`.
export function choosePreferences(uuid, choices) {
  return jsonRequest(`/projects/${uuid}/membership`, 'PUT', choices);
}

// A member's own colour for a project: what marks the papers of theirs
// that it holds, in their nook.
export function colorProject(uuid, color) {
  return jsonRequest(`/projects/${uuid}/membership`, 'PUT', { color });
}

export function removeMember(uuid, userUuid) {
  return request(`/projects/${uuid}/members/${userUuid}`, { method: 'DELETE' });
}

// The paper has to be on the server before a project can hold it, so on the
// Mac a copy made offline is published first.
export function addPaperToProject(uuid, paperSha256) {
  return onServer(() => jsonRequest(`/projects/${uuid}/papers`, 'POST', { paper_sha256: paperSha256 }), { pull: false });
}

export function removePaperFromProject(uuid, paperSha256) {
  return request(`/projects/${uuid}/papers/${paperSha256}`, { method: 'DELETE' });
}

// A board the project holds, made by the member who asks.
export function createProjectBoard(uuid, name) {
  return jsonRequest(`/projects/${uuid}/boards`, 'POST', { name });
}

// ---------- Digs ----------

// A dig is about a paper, a card or an annotation, named by a key:
// "paper:<sha256>", "card:<uuid>" or "annotation:<uuid>".
export function subjectKey(subject) {
  if (typeof subject === 'string') return subject;
  if (subject.paper) return `paper:${subject.paper}`;
  if (subject.card) return `card:${subject.card}`;
  return `annotation:${subject.annotation}`;
}

// A paper with the project on: every member's annotations on it, whose
// each is, and the digs open on them. What the viewer reads once a
// project is chosen.
export function listProjectAnnotations(uuid, paperSha256) {
  return request(`/projects/${uuid}/papers/${paperSha256}/annotations`);
}

// On the Mac a dig of one's own is kept in the nook's replica
// (localDigs.js): written there first and sent at the next sync, as a
// summary is. Each call below reads and writes it there when it is one
// the replica holds, and asks the service otherwise: for a dig in a
// project, somebody else's, or anything on the website.

// A dig is written here before the service has it, so the service
// answers 404 for one it has not been sent. Whoever needs the service to
// know the dig (to post in it) has what the nook has waiting sent first,
// and asks once more.
async function onceSent(send) {
  try {
    return await send();
  } catch (failure) {
    if (failure?.status !== 404 || !nativeDataActive()) throw failure;
    return onServer(send, { pull: false });
  }
}

// What the service has to add to a dig read from the replica: what
// others posted in it, the emoji set on it, and whether the reader may
// post, and what its own words carry. The words are whichever side wrote
// last: the replica's while it holds a change the service has not been
// sent, which its higher revision says. Unreachable, the service adds
// nothing and the replica's dig stands alone. Not sent the dig yet, it
// adds nothing either, but is there to post to: whatever is posted or
// attached has the dig sent first (onceSent).
async function withPosts(local) {
  if (inOfflineMode()) return local;
  try {
    return latestWords(local, await request(`/digs/${local.uuid}`));
  } catch (failure) {
    return failure?.status === 404 ? { ...local, can_post: true } : local;
  }
}
function latestWords(local, served) {
  return (local.revision ?? 0) > (served.revision ?? 0)
    ? { ...served, text: local.text, edited_at: local.edited_at ?? served.edited_at, subject: local.subject }
    : served;
}

// Every dig a project reads on one of its papers and at the places in it,
// each whole, with what was posted in it: what the paper's brief shows, in
// one answer (PaperBrief.jsx). On the Mac the reader's own are worded as
// the replica words them, as one read by itself is.
export async function digsOnPaper(projectUuid, paperSha256) {
  const { digs } = await request(`/projects/${projectUuid}/papers/${paperSha256}/digs`);
  if (!nativeDataActive()) return digs;
  return Promise.all(digs.map(async (served) => {
    const local = served.is_mine ? await localDig(served.uuid).catch(() => null) : null;
    return local ? latestWords(local, served) : served;
  }));
}

// Every dig on a subject (one per member who started one), the reader's
// own among them, and what it is about. With no project, the reader's own
// personal dig on it, if any: nobody else sees it.
// Asked for `whole`, the service sends the dig a card opens on (the
// reader's own, else the latest) with the list, as `whole`.
export async function findDigs(projectUuid, subject, { whole = false } = {}) {
  const key = subjectKey(subject);
  if (!projectUuid && nativeDataActive()) {
    const found = await findLocalDigs(key);
    if (found) return found;
  }
  const query = `digs?subject=${encodeURIComponent(key)}${whole ? '&whole=1' : ''}`;
  return request(projectUuid ? `/projects/${projectUuid}/${query}` : `/${query}`);
}

// Digging a subject: the member's own dig on it, with its text. With no
// project, a personal dig.
export async function startDig(projectUuid, subject, text) {
  const key = subjectKey(subject);
  try {
    if (!projectUuid && nativeDataActive()) {
      const made = await startLocalDig(key, text);
      // Written here, and the service's to post in once it is sent there.
      if (made) return { ...made, can_post: !inOfflineMode() };
    }
    return await jsonRequest(projectUuid ? `/projects/${projectUuid}/digs` : '/digs', 'POST', { subject: key, text });
  } finally {
    digsChanged();
  }
}

// The reader's personal digs on a paper: pins by annotation, and the one on
// the paper itself.
export function personalDigsOn(paperSha256) {
  if (nativeDataActive()) return localPinsOn(paperSha256);
  return request(`/papers/${paperName(paperSha256)}/digs`);
}

// The reader's own digs on their marks on a paper, in reading order.
export function markDigsOn(paperSha256) {
  if (nativeDataActive()) return localMarkDigsOn(paperSha256);
  return request(`/papers/${paperName(paperSha256)}/mark-digs`);
}

// Its owner rewords a dig.
export async function editDig(uuid, text) {
  try {
    if (nativeDataActive()) {
      const reworded = await editLocalDig(uuid, text);
      if (reworded) return withPosts(reworded);
    }
    return await jsonRequest(`/digs/${uuid}`, 'PUT', { text });
  } finally {
    digsChanged();
  }
}

// Its owner says what the dig's own words carry: the pictures and files
// attached to them, as they now stand. One carried already is named by
// its uuid ({ uuid }); a new one is uploaded already as a board file is,
// and named by its digest ({ sha256, name, mime, size }). The service
// keeps them, on the Mac too, as it keeps what is posted in a dig: the
// answer is the dig as the service has it, worded as it is here.
export async function setDigFiles(uuid, files) {
  const served = await onceSent(() => jsonRequest(`/digs/${uuid}/files`, 'PUT', { files }));
  const local = nativeDataActive() ? await localDig(uuid).catch(() => null) : null;
  return local ? latestWords(local, served) : served;
}

// Its owner, or a keeper, removes a dig and all posted in it.
export async function removeDig(uuid) {
  try {
    if (nativeDataActive() && await removeLocalDig(uuid)) return null;
    return await request(`/digs/${uuid}`, { method: 'DELETE' });
  } finally {
    digsChanged();
  }
}

// Every dig the reader wrote, personal and in their projects, the newest
// first, each with what it is on: the Digs place, and the tags in them.
// Asked for once and kept until one of their digs is written, reworded or
// removed.
let mine = null;
const watching = new Set();
export function listMyDigs() {
  mine ??= (nativeDataActive() ? myDigsHere() : request('/my/digs')).catch((err) => { mine = null; throw err; });
  return mine;
}
// On the Mac: the reader's own from the replica, and their digs on the
// cards of their projects from the service when it can be reached.
async function myDigsHere() {
  const [own, served] = await Promise.all([
    listLocalDigs(),
    inOfflineMode() ? [] : request('/my/digs').catch(() => []),
  ]);
  const onCards = served.filter((dig) => dig.project);
  return [...own, ...onCards].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)) || String(a.uuid).localeCompare(String(b.uuid)));
}
// Another member signed in here: what was kept is not theirs.
export function forgetMyDigs() { digsChanged(); }
function digsChanged() {
  mine = null;
  watching.forEach((heard) => heard());
}
// Calls back whenever the reader's digs change here; answers with how to stop.
export function onMyDigsChanged(heard) {
  watching.add(heard);
  return () => watching.delete(heard);
}


export async function getDig(uuid) {
  if (nativeDataActive()) {
    const local = await localDig(uuid);
    if (local) return withPosts(local);
  }
  return request(`/digs/${uuid}`);
}

// A post in any dig, whoever's it is: words, pictures and files or both,
// as a reply in a thread is. `files` are uploaded already as board files
// are, each named by its digest ({ sha256, name, mime, size }); `mentions`
// are the uuids of those the words name.
export function postInDig(uuid, body, files = [], mentions = []) {
  return onceSent(() => jsonRequest(`/digs/${uuid}/posts`, 'POST', { body, files, mentions }));
}

export function editPost(uuid, body, mentions = [], files = undefined) {
  return jsonRequest(`/dig-posts/${uuid}`, 'PUT', { body, mentions, files });
}

export function deletePost(uuid) {
  return request(`/dig-posts/${uuid}`, { method: 'DELETE' });
}

// The viewer with the project on: the paper, or one annotation on it with
// a dig on that annotation open beside it.
export function annotationViewerPath(projectUuid, paperSha256, { annotation = null, dig = null } = {}) {
  return `/viewer/?pdf=${paperSha256}&project=${projectUuid}${annotation ? `&annotation=${annotation}` : ''}${annotation && dig ? `&dig=${dig}` : ''}`;
}


// Where an invitation link leads, on this deployment.
export function invitationPath(code) {
  return `/projects/join/${code}`;
}
