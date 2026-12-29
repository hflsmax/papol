import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// A project starts from the nook's rail by its name alone, and opens at
// once; the Projects page lists them all and can start one too, and a
// paper's project menu starts one with that paper in it when there is none.
const desk = readFileSync(new URL('./components/NookDesk.jsx', import.meta.url), 'utf8');
const app = readFileSync(new URL('./App.jsx', import.meta.url), 'utf8');
const all = readFileSync(new URL('./components/ProjectsPage.jsx', import.meta.url), 'utf8');
const picker = readFileSync(new URL('./components/ProjectPicker.jsx', import.meta.url), 'utf8');
const projects = desk.slice(desk.indexOf('aria-labelledby="desk-projects"'), desk.indexOf('aria-labelledby="desk-shelves"'));

test('the rail always has a Projects head with New, projects or not', () => {
  assert.match(projects, /<h3 id="desk-projects">[\s\S]*?\) : 'Projects'\}\s*<\/h3>\s*\{!naming && <button type="button" className="desk-quiet" onClick=\{\(\) => setNaming\(true\)\}>New<\/button>\}/);
  assert.doesNotMatch(desk, /\{nook\.projects\?\.length > 0 && \(\s*<section/);
});

test('a new project asks its name and whether it is private, and opens at once', () => {
  const form = desk.slice(desk.indexOf('function DeskNew'), desk.indexOf('const youFirst'));
  assert.match(form, /onCreated\(await create\(name\.trim\(\), \{ isPrivate \}\)\)/);
  // Its name, and Private, which only a project is asked.
  assert.equal((form.match(/<input/g) || []).length, 2);
  assert.match(form, /\{choosesPrivate && \(\s*<label className="project-private-choice">/);
  // Going from the name to Private does not put the form away.
  assert.match(form, /onBlur=\{\(e\) => \{ if \(!name\.trim\(\) && !e\.currentTarget\.form\.contains\(e\.relatedTarget\)\) onCancel\(\); \}\}/);
  assert.doesNotMatch(form, /<button/);
  assert.match(projects, /<DeskNew\s+label="Project name"[^>]*create=\{createProject\}\s+choosesPrivate/);
  assert.match(projects, /onChanged\?\.\(\); onOpenProject\?\.\(p\.uuid\)/);
  assert.match(app, /onOpenProject=\{\(uuid\) => \{\s*setProjectsRevision\(\(r\) => r \+ 1\);\s*navigate\(`\/project\/\$\{uuid\}`\);/);
});

// The rail is a narrow column: a board starts there the way a project does,
// by its name alone, on the default shelf, and opens at once.
test('a new board in the rail asks only its name and opens at once', () => {
  const boards = desk.slice(desk.indexOf('aria-labelledby="desk-boards"'));
  assert.match(boards, /<DeskNew\s+label="Board name"[^>]*create=\{\(name\) => createBoard\(\{ name \}\)\}/);
  assert.doesNotMatch(boards, /choosesPrivate/);
  assert.match(boards, /onChanged\?\.\(\); onSelectBoard\(b\.uuid\)/);
  assert.doesNotMatch(desk, /BoardCreateForm/);
});

test('the Projects page starts one, and asks the keepers of the others', () => {
  assert.match(all, /projects && !naming && \(\s*<button type="button" onClick=\{\(\) => setNaming\(true\)\}>New project<\/button>/);
  // Private or public is said as it is started.
  assert.match(all, /createProject\(name\.trim\(\), \{ isPrivate \}\)/);
  assert.doesNotMatch(all, /Ask for an invitation/);
  // One ask at a time, the button saying it is on its way; asked, the row says so.
  assert.match(all, /disabled=\{asking === project\.uuid\} aria-busy=\{asking === project\.uuid\} onClick=\{\(\) => ask\(project\)\}>\s*\{asking === project\.uuid \? 'Asking…' : 'Ask to join'\}/);
  assert.match(all, /project\.asked\s*\? <span className="projects-row-note"/);
  // Its name opens its door, and the row says who keeps it.
  assert.match(all, /className="projects-row closed">[\s\S]*?<a className="projects-row-name" href=\{appPath\(`\/project\/\$\{project\.uuid\}`\)\}/);
  assert.match(all, /Kept by \{keepersOf\(project\)\}/);
});

test('with no project, the paper menu starts one with this paper in it', () => {
  assert.doesNotMatch(picker, /appPath\('\/projects'\)/);
  assert.match(picker, /const project = await createProject\(name\.trim\(\), \{ isPrivate \}\);\s*await addPaperToProject\(project\.uuid, paper\.sha256\);/);
});

// On a phone Projects stands over the papers: its heading folds the list
// to one line, folded until the member opens it, and stays as they left it.
test('on a phone the Projects heading folds its list, and remembers', async () => {
  assert.match(desk, /const foldable = narrow && nook\.projects\?\.length > 0;\s*const projectsShown = !foldable \|\| !folded;/);
  assert.match(projects, /\{foldable \? \(\s*<button type="button" className="desk-fold" aria-expanded=\{!folded\} aria-controls="desk-projects-list" onClick=\{foldProjects\}>/);
  assert.match(projects, /\{folded && nook\.projects\.some\(\(p\) => p\.new_count > 0\) && <NewsDot \/>\}/);
  assert.match(projects, /nook\.projects\?\.length > 0 && projectsShown && \(\s*<ul className="desk-rail-list" id="desk-projects-list">/);
  const { projectsFolded, rememberProjectsFolded } = await import('./projectsFold.js');
  const kept = new Map();
  const before = globalThis.localStorage;
  globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) };
  try {
    assert.equal(projectsFolded(), true);
    rememberProjectsFolded(false);
    assert.equal(projectsFolded(), false);
    rememberProjectsFolded(true);
    assert.equal(projectsFolded(), true);
  } finally {
    globalThis.localStorage = before;
  }
});

// The Lounge's rail is the nook's: on a phone its Friends stand over the
// news, and their heading folds them the same way, with its own memory.
test('on a phone the Lounge\'s Friends heading folds its list, and remembers', async () => {
  const room = readFileSync(new URL('./components/Room.jsx', import.meta.url), 'utf8');
  assert.match(room, /const friendsShown = !narrow \|\| !folded;/);
  assert.match(room, /\{narrow \? \(\s*<button type="button" className="desk-fold" aria-expanded=\{!folded\} aria-controls="room-friends-list" onClick=\{foldFriends\}>/);
  assert.match(room, /\{friendsShown && \(\s*<ul className="desk-rail-list" id="room-friends-list">/);
  assert.match(room, /\{waiting\.length > 0 && friendsShown && \(/);
  // Find stays beside the heading, folded or not.
  assert.match(room, /<\/h3>\s*<button type="button" className="desk-quiet room-add"/);
  const { friendsFolded, rememberFriendsFolded } = await import('./friendsFold.js');
  const { projectsFolded } = await import('./projectsFold.js');
  const kept = new Map();
  const before = globalThis.localStorage;
  globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) };
  try {
    assert.equal(friendsFolded(), true);
    rememberFriendsFolded(false);
    assert.equal(friendsFolded(), false);
    // Each rail keeps its own choice.
    assert.equal(projectsFolded(), true);
    rememberFriendsFolded(true);
    assert.equal(friendsFolded(), true);
  } finally {
    globalThis.localStorage = before;
  }
});

// A friend request is an answer owed: on a phone its card comes first on
// the page, over the folded Friends, and is not shown a second time in
// the row of people.
test('on a phone friend requests come first on the Lounge', () => {
  const room = readFileSync(new URL('./components/Room.jsx', import.meta.url), 'utf8');
  const styles = readFileSync(new URL('../../shared/applicationStyles.js', import.meta.url), 'utf8');
  assert.match(room, /const requestsApart = narrow && Boolean\(room\) && !chosen;/);
  assert.match(room, /\{requestsApart && <Requests requests=\{friends\?\.requests \?\? \[\]\} invitations=\{invitations\} [^>]*\/>\}\s*\{!narrow && rail\}/);
  // And so does a project's invitation, which is answered here and not in the nook.
  assert.match(room, /const invited = apart \? \[\] : invitations;/);
  assert.doesNotMatch(readFileSync(new URL('./components/NookDesk.jsx', import.meta.url), 'utf8'), /project_invitations/);
  // The Friends themselves come after the news, at the foot of the page.
  assert.match(room, /<\/section>\s*\{narrow && rail\}/);
  assert.match(styles, /\.room \.desk-rail-part:first-child \{ order: 0; \}/);
  assert.match(room, /<Suggestions [^>]*apart=\{narrow\} \/>/);
  assert.match(room, /const asking = apart \? \[\] : requests;/);
  assert.match(styles, /@media \(max-width: 760px\) \{[\s\S]*?\.room-requests \{ order: -3; \}/);
});
