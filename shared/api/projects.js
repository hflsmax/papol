import { jsonRequest, request } from '../httpClient.js';
import { onServer } from './serverOperation.js';
import { nativeDataActive } from '../nativeData.js';
import { paperName } from '../paperName.js';

// ---------- Projects ----------

// Projects are shared, online-only state: Papol macOS asks
// the server for them rather than keeping them in its private replica.

// Every project, the viewer's own first. Given a paper, each of the viewer's
// projects also says whether it holds that paper (`has_paper`).
export function listProjects({ paperSha256 } = {}) {
  return request(paperSha256 ? `/projects?paper=${paperSha256}` : '/projects');
}

export function createProject(name) {
  return jsonRequest('/projects', 'POST', { name });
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

// Renewed only while an authenticated Papol window is visible. Other members
// learn the result through their ordinary project refreshes.
export function markPresent() {
  return request('/presence', { method: 'POST' });
}

export function renameProject(uuid, name) {
  return jsonRequest(`/projects/${uuid}`, 'PUT', { name });
}

export function describeProject(uuid, description) {
  return jsonRequest(`/projects/${uuid}`, 'PUT', { description });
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

// People in Papol a keeper can add, found by name or whole address.
export function findPeople(uuid, query) {
  return request(`/projects/${uuid}/people?q=${encodeURIComponent(query)}`);
}

export function addMember(uuid, userUuid) {
  return jsonRequest(`/projects/${uuid}/members`, 'POST', { user_uuid: userUuid });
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

// The shared vocabulary of a project, and its many-to-many assignments to
// the papers the project holds. These stay online with the project rather
// than entering any member's private replica.
export function createProjectTag(uuid, name) {
  return jsonRequest(`/projects/${uuid}/tags`, 'POST', { name });
}

export function renameProjectTag(uuid, tagUuid, name) {
  return jsonRequest(`/projects/${uuid}/tags/${tagUuid}`, 'PUT', { name });
}

export function deleteProjectTag(uuid, tagUuid) {
  return request(`/projects/${uuid}/tags/${tagUuid}`, { method: 'DELETE' });
}

export function addProjectPaperTag(uuid, paperSha256, tagUuid) {
  return request(`/projects/${uuid}/papers/${paperSha256}/tags/${tagUuid}`, { method: 'POST' });
}

export function removeProjectPaperTag(uuid, paperSha256, tagUuid) {
  return request(`/projects/${uuid}/papers/${paperSha256}/tags/${tagUuid}`, { method: 'DELETE' });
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

// On the Mac a paper or a mark is made in the nook first, and the server
// hears of it at the next sync. A dig is asked of the server, which
// answers 404 for a thing it has not heard of: a paper added a moment ago,
// an anchor just dropped. What the nook has waiting is sent, and the
// server is asked once more.
async function onceSent(send) {
  try {
    return await send();
  } catch (failure) {
    if (failure?.status !== 404 || !nativeDataActive()) throw failure;
    return onServer(send, { pull: false });
  }
}

// Every dig on a subject (one per member who started one), the reader's
// own among them, and what it is about. With no project, the reader's own
// personal dig on it, if any: nobody else sees it.
export function findDigs(projectUuid, subject) {
  const query = `digs?subject=${encodeURIComponent(subjectKey(subject))}`;
  return projectUuid ? request(`/projects/${projectUuid}/${query}`) : onceSent(() => request(`/${query}`));
}

// Digging a subject: the member's own dig on it, with its text. With no
// project, a personal dig.
export function startDig(projectUuid, subject, text) {
  const body = { subject: subjectKey(subject), text };
  return (projectUuid
    ? jsonRequest(`/projects/${projectUuid}/digs`, 'POST', body)
    : onceSent(() => jsonRequest('/digs', 'POST', body))).finally(digsChanged);
}

// The reader's personal digs on a paper: pins by annotation, and the one on
// the paper itself.
export function personalDigsOn(paperSha256) {
  return request(`/papers/${paperName(paperSha256)}/digs`);
}

// The reader's own digs on their marks on a paper, in reading order.
export function markDigsOn(paperSha256) {
  return request(`/papers/${paperName(paperSha256)}/mark-digs`);
}

// Its owner rewords a dig.
export function editDig(uuid, text) {
  return jsonRequest(`/digs/${uuid}`, 'PUT', { text }).finally(digsChanged);
}

// Its owner, or a keeper, removes a dig and all posted in it.
export function removeDig(uuid) {
  return request(`/digs/${uuid}`, { method: 'DELETE' }).finally(digsChanged);
}

// Every dig the reader wrote, personal and in their projects, the newest
// first, each with what it is on: the Digs place, and the tags in them.
// Asked for once and kept until one of their digs is written, reworded or
// removed.
let mine = null;
const watching = new Set();
export function listMyDigs() {
  mine ??= request('/my/digs').catch((err) => { mine = null; throw err; });
  return mine;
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

// Anyone in the project moves a dig from one phase to another.
export function moveDig(uuid, phase) {
  return jsonRequest(`/digs/${uuid}/phase`, 'PUT', { phase });
}

export function getDig(uuid) {
  return request(`/digs/${uuid}`);
}

// A post in any dig, whoever's it is: words, pictures and files or both,
// as a reply in a thread is. `files` are uploaded already as board files
// are, each named by its digest ({ sha256, name, mime, size }); `mentions`
// are the uuids of those the words name.
export function postInDig(uuid, body, files = [], mentions = []) {
  return jsonRequest(`/digs/${uuid}/posts`, 'POST', { body, files, mentions });
}

export function editPost(uuid, body, mentions = []) {
  return jsonRequest(`/dig-posts/${uuid}`, 'PUT', { body, mentions });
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
