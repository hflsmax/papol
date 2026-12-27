import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const page = readFileSync(new URL('./components/ProjectPage.jsx', import.meta.url), 'utf8');
const api = readFileSync(new URL('../../shared/api/projects.js', import.meta.url), 'utf8');

test('a project has a Manage tab, last after Papers, Boards and the Lounge', () => {
  assert.match(page, /\['boards', 'Boards'\], \['lounge', 'Lounge'\], \['manage', 'Manage'\]\]/);
  assert.match(page, /view === 'manage' && \(\s*<ProjectManage/);
});

test('only a keeper is offered Delete project, and it asks first', () => {
  const manage = page.slice(page.indexOf('function ProjectManage'), page.indexOf('function ManageField'));
  assert.match(manage, /\{keeper && \(\s*<section className="project-manage-section project-manage-danger"[\s\S]*Delete project/);
  assert.match(manage, /confirmAction\([\s\S]*confirmLabel: 'Delete project', destructive: true/);
  assert.match(manage, /if \(!ok\) return;[\s\S]*deleteProject\(project\.uuid\)/);
  assert.match(manage, /onDeleted\?\.\(\)/);
  assert.match(api, /export function deleteProject\(uuid\) \{\s*return request\(`\/projects\/\$\{uuid\}`, \{ method: 'DELETE' \}\);/);
});

test('leaving is on your own row among the members, not in a section of its own', () => {
  const manage = page.slice(page.indexOf('function ProjectManage'), page.indexOf('function ManageField'));
  assert.doesNotMatch(manage, /Leave or delete|Leave this project/);
  assert.equal(manage.match(/leaveProject\(/g).length, 1);
  assert.match(manage, /<MemberList[^>]*onLeave=\{\(\) => leaveProject\(/);
});

test('deleting leaves the papers where they are, and says so', () => {
  const manage = page.slice(page.indexOf('function ProjectManage'), page.indexOf('function ManageField'));
  assert.match(manage, /papers in it stay in each member/);
  assert.doesNotMatch(manage, /removePaper|deletePaper/);
});

test('Manage holds the name, description, members, invitation and leaving', () => {
  const manage = page.slice(page.indexOf('function ProjectManage'), page.indexOf('function ManageField'));
  for (const piece of ['label="Name"', 'label="Description"', '<MemberList', '<InvitePerson', '<Invited', '<Invitation', 'leaveProject(']) {
    assert.ok(manage.includes(piece), piece);
  }
});

test('a project has one keeper: Make keeper hands it on, asked first, and there is no Not keeper', () => {
  const list = page.slice(page.indexOf('export function MemberList'), page.indexOf('// The keeper of a project others are in'));
  assert.doesNotMatch(page, /Not keeper/);
  assert.match(list, /confirmAction\([\s\S]*A project has one keeper[\s\S]*confirmLabel: 'Make keeper'/);
  assert.match(list, /if \(ok\) await act\(\(\) => setKeeper\(project\.uuid, user\.uuid, true\)\)/);
  assert.match(page, /function keeperStays\(project\) \{\s*return Boolean\(project\.is_keeper\) && project\.members\.length > 1;/);
  assert.match(list, /disabled=\{stuck\}/);
});

test('a keeper answers an ask to join in Manage and in the Inbox', () => {
  const inbox = readFileSync(new URL('./components/InboxPage.jsx', import.meta.url), 'utf8');
  const manage = page.slice(page.indexOf('function ProjectManage'), page.indexOf('function ManageField'));
  const asks = page.slice(page.indexOf('function Asks'), page.indexOf('// The keeper of a project others are in'));
  assert.match(manage, /\{keeper && project\.asks\?\.length > 0 && !asksInRail && <Asks project=\{project\} act=\{act\} \/>\}/);
  assert.match(asks, /answer\(user, acceptAsk\)\}>Accept<\/button>/);
  // Accept is the tab's one filled button; Not now is quiet like a row's other choices.
  assert.match(asks, /className="primary" disabled=\{answering === user\.uuid\} onClick=\{\(\) => answer\(user, acceptAsk\)\}/);
  assert.match(asks, /className="project-quiet" disabled=\{answering === user\.uuid\} onClick=\{\(\) => answer\(user, declineAsk\)\}/);
  assert.equal(manage.match(/className="primary/g), null);
  // Red is for what takes something from others: the soft danger button, never a filled one.
  assert.match(manage, /className="danger project-manage-delete"/);
  assert.doesNotMatch(readFileSync(new URL('../../shared/applicationStyles.js', import.meta.url), 'utf8'), /project-manage-delete[^}]*background: var\(--red\)/);
  assert.match(asks, /answer\(user, declineAsk\)\}>Not now<\/button>/);
  assert.match(page, /manage: project\.asks\?\.length > 0/);
  assert.match(inbox, /n\.kind === 'project_ask' && n\.actor && \(n\.waiting \|\| n\.answered\)/);
  // The answer given stays on the line, in words that say what it did.
  assert.match(inbox, /answerAsk\(n, acceptAsk, `\$\{n\.actor\.display_name\} is in the project now\.`\)/);
  // When they asked, after who they are.
  assert.match(asks, /<time className="project-person-role project-ask-when" dateTime=\{asked_at\}/);
  assert.match(api, /export function acceptAsk\(uuid, userUuid\) \{\s*return request\(`\/projects\/\$\{uuid\}\/asks\/\$\{userUuid\}\/accept`, \{ method: 'POST' \}\);/);
  assert.match(api, /export function declineAsk\(uuid, userUuid\) \{\s*return request\(`\/projects\/\$\{uuid\}\/asks\/\$\{userUuid\}\/decline`, \{ method: 'POST' \}\);/);
});

test('leaving forgets the kept page and asks the nook again, so no card leads back in', () => {
  const app = readFileSync(new URL('./App.jsx', import.meta.url), 'utf8');
  const desk = readFileSync(new URL('./components/NookDesk.jsx', import.meta.url), 'utf8');
  assert.match(page, /removeMember\(project\.uuid, currentUser\.uuid\)\)\) \{\s*forgetLeft\(project\.uuid\);\s*onLeft\?\.\(\);/);
  assert.match(page, /export function forgetLeft\(projectUuid\) \{\s*keep\(`project:\$\{projectUuid\}`, null\);/);
  assert.match(desk, /renderProject\(project, onChanged\)/);
  assert.match(app, /renderProject=\{\(uuid, refreshNook\) =>[\s\S]*?onLeft=\{\(\) => \{ refreshNook\?\.\(\); navigate\('\/', \{ replace: true \}\); \}\}/);
});

test('someone not in a project sees its door, where asking to join is', () => {
  // The desk reads papers, boards and digs a non-member is never sent: the door comes first.
  const body = page.slice(page.indexOf('export default function ProjectPage'));
  assert.ok(body.indexOf('if (!project.is_member) return <ProjectOutside') < body.indexOf('project.papers.some'));
  const outside = page.slice(page.indexOf('function ProjectOutside'), page.indexOf('function Asks'));
  assert.match(outside, /await askToJoinProject\(project\.uuid\);\s*onAsked\(\);/);
  assert.match(outside, /project\.asked \? \(\s*<div className="project-door-asked" role="status">/);
  assert.match(outside, /className="primary full-width project-door-ask" onClick=\{ask\} disabled=\{asking\}/);
  const invitation = readFileSync(new URL('./components/InvitationPage.jsx', import.meta.url), 'utf8');
  // A closed invitation says why and leads on; it is not a dead end.
  assert.match(invitation, /title="This invitation is closed"[\s\S]*?href=\{appPath\('\/projects'\)\}/);
});

test('an invitation link opens on the project for a visitor, with the way to an account and back', async () => {
  const { parseRoute, returnAfterSignIn, SIGN_IN_PAGES } = await import('./routes.js');
  // Signed out, the invitation is shown, not the sign-in page in its place.
  assert.equal(SIGN_IN_PAGES.has(parseRoute('/projects/join/Ab3dE5gH9k').page), false);
  // Signing up or in from it leads back to it, where joining is.
  assert.equal(returnAfterSignIn('/projects/join/Ab3dE5gH9k'), '/projects/join/Ab3dE5gH9k');
  const invitation = readFileSync(new URL('./components/InvitationPage.jsx', import.meta.url), 'utf8');
  const visitor = invitation.slice(invitation.indexOf('if (!currentUser)'), invitation.indexOf('<ProjectDoor kicker="Invitation" project={project} currentUser={currentUser}>'));
  assert.match(visitor, /const back = `\?next=\$\{encodeURIComponent\(invitationPath\(code\)\)\}`;/);
  assert.match(visitor, /href=\{appPath\(`\/join\$\{back\}`\)\}>Sign up to join<\/a>/);
  assert.match(visitor, /href=\{appPath\(`\/signin\$\{back\}`\)\}>Sign in<\/a>/);
  // No Join button for nobody: joining takes an account.
  assert.doesNotMatch(visitor, /acceptInvitation|onClick=\{join\}/);
  // Its door says who keeps it, and counts nothing.
  const door = readFileSync(new URL('./components/ProjectDoor.jsx', import.meta.url), 'utf8');
  assert.match(door, /<p className="meta project-invitation-meta">Kept by \{keepersOf\(project\)\}<\/p>/);
  assert.doesNotMatch(door, /paper_count|board_count|members\.length/);
  // A visitor's faces are not links: a nook would only ask them to sign in.
  assert.match(door, /linked=\{Boolean\(currentUser\)\}/);
});

test('a keeper invites, and never adds: picking someone sends an invitation they answer', () => {
  assert.doesNotMatch(page, /addMember|>Add<\/button>/);
  const invite = page.slice(page.indexOf('function InvitePerson'), page.indexOf('// The one invitation link'));
  assert.match(invite, /inviteMember\(project\.uuid, user\.uuid\)/);
  assert.match(invite, />Invite<\/button>/);
  const invited = page.slice(page.indexOf('function Invited'), page.indexOf('// The keeper of a project others are in'));
  assert.match(invited, /withdrawInvitation\(project\.uuid, user\.uuid\)/);
});

// Every call the page makes on the projects' API is one it imports: a name
// called and not imported is found only when its control is pressed.
test('the project page imports every projects API call it makes', () => {
  const exported = [...api.matchAll(/^export (?:async )?function (\w+)/gm)].map((m) => m[1]);
  const imported = new Set([...page.matchAll(/import \{([^}]*)\} from '..\/..\/..\/shared\/api\/projects\.js';/g)].flatMap((m) => m[1].split(',')).map((n) => n.trim()).filter(Boolean));
  const defined = (name) => new RegExp(`(?:function|const|let) ${name}\\b`).test(page);
  const missing = exported.filter((name) => new RegExp(`(?<![.\\w])${name}\\(`).test(page) && !imported.has(name) && !defined(name));
  assert.deepEqual(missing, []);
});

test('a keeper makes the project private or public', () => {
  const manage = page.slice(page.indexOf('function ProjectManage'), page.indexOf('function ManageField'));
  assert.match(manage, /checked=\{project\.is_private === true\}\s*onChange=\{\(event\) => act\(\(\) => makeProjectPrivate\(project\.uuid, event\.target\.checked\)\)\}\s*\/>\s*<strong>Private<\/strong>/);
  assert.match(api, /export function makeProjectPrivate\(uuid, isPrivate\) \{\s*return jsonRequest\(`\/projects\/\$\{uuid\}`, 'PUT', \{ is_private: isPrivate \}\);/);
});

test('a keeper chooses whether the project shows its Boards and its Lounge, and a hidden one is no view', () => {
  const manage = page.slice(page.indexOf('function ProjectManage'), page.indexOf('function ManageField'));
  assert.match(manage, /\{keeper && \(\s*<>[\s\S]*showBoards\(project\.uuid, event\.target\.checked\)[\s\S]*Show Boards[\s\S]*showLounge\(project\.uuid, event\.target\.checked\)[\s\S]*Show Lounge/);
  assert.doesNotMatch(manage, /Nothing is deleted|hidden from every member/);
  // A member is not asked to list a lounge the project does not have.
  assert.match(manage, /project\.shows_lounge !== false && \(\s*<label className="project-manage-choice">[\s\S]*showInLounge\(/);
  assert.match(api, /export function showBoards\(uuid, shows\) \{\s*return jsonRequest\(`\/projects\/\$\{uuid\}`, 'PUT', \{ shows_boards: shows \}\);/);
  assert.match(api, /export function showLounge\(uuid, shows\) \{\s*return jsonRequest\(`\/projects\/\$\{uuid\}`, 'PUT', \{ shows_lounge: shows \}\);/);
  // The tabs are the views the project has, and an address that names a hidden one opens the papers.
  assert.match(page, /export const viewsOf = \(project\) => VIEWS\.filter\(\(\[v\]\) => !\(v === 'boards' && project\?\.shows_boards === false\) && !\(v === 'lounge' && project\?\.shows_lounge === false\)\);/);
  assert.match(page, /const view = has\(asked\) \? asked : 'papers';/);
  assert.match(page, /\{views\.map\(\(\[v, label\]\) => \(\s*<button\s+key=\{v\} type="button" role="tab"/);
});
