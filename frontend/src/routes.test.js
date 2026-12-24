import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRoute } from './routes.js';
import { paperName } from '../../shared/paperName.js';

// The names a link can carry. A paper is its file, so a paper link carries the
// digest of that file — the first half of it, which is the size of the UUID
// users and boards carry.
const DIGEST = '5cf24221f8fa36824ddd1178cbfb5cf36d0dcfcf335c8de87826c4082b70cbf1';
const NAME = paperName(DIGEST);
const UUID = '2f1c6f60-3f5b-4a19-9c2a-7d0e1b8c4a53';

test('a paper is named in a link the way a user is: 32 characters', () => {
  assert.equal(NAME.length, UUID.replaceAll('-', '').length);
  assert.equal(NAME, '5cf24221f8fa36824ddd1178cbfb5cf3');
});

test('a paper link opens that paper', () => {
  assert.deepEqual(parseRoute(`/paper/${NAME}`), { page: 'paper', uuid: NAME });
  assert.deepEqual(parseRoute(`/paper/${NAME}/`), { page: 'paper', uuid: NAME });
  assert.deepEqual(
    parseRoute(`/paper/${NAME.toUpperCase()}`),
    { page: 'paper', uuid: NAME },
  );
});

// The whole digest is not a name. Papol has no readers holding old links to
// keep working, and one shape costs less to hold in the head than two.
test('a link carrying the whole digest is not a paper link', () => {
  assert.equal(parseRoute(`/paper/${DIGEST}`).page, 'unknown');
});

test('a user link opens their space', () => {
  assert.deepEqual(parseRoute(`/u/${UUID}`), { page: 'nook', uuid: UUID });
  assert.deepEqual(
    parseRoute(`/u/${UUID}/boards`),
    { page: 'nook', uuid: UUID, section: 'boards' },
  );
});

test('every standing page is reachable by its path', () => {
  const pages = {
    '/': 'home',
    '/index.html': 'home',
    '/profile': 'profile',
    '/join': 'join',
    '/about': 'about',
    '/learn': 'learn',
    '/signin': 'signin',
    '/lounge': 'room',
    '/bazaar': 'room',
    '/inbox': 'inbox',
    '/admin': 'admin',
  };
  for (const [path, page] of Object.entries(pages)) {
    assert.equal(parseRoute(path).page, page, `${path} should open ${page}`);
  }
});

test('a password reset link carries its opaque credential', () => {
  const token = 'ab'.repeat(32);
  assert.deepEqual(parseRoute(`/reset-password/${token}`), { page: 'reset-password', token });
  assert.equal(parseRoute('/reset-password/short').page, 'unknown');
});

// A name of the wrong shape is not a page. Landing on the home page for a
// link that was meant for a paper is how a good link goes quietly dead.
// Half a name is not a shorter name, it is a different one. One length is
// written and one is read; anything else is refused rather than resolved to
// whichever paper happens to start that way.
test('a name of the wrong shape is not a paper', () => {
  const wrong = [
    UUID,
    NAME.slice(0, 31), `${NAME}f`, DIGEST.slice(0, 48),
    DIGEST, `${DIGEST}f`,
    'new-paper', '',
  ];
  for (const name of wrong) {
    assert.equal(parseRoute(`/paper/${name}`).page, 'unknown', `/paper/${name}`);
  }
});

test('a paper name is not a user and not a board', () => {
  for (const name of [NAME, DIGEST]) {
    assert.equal(parseRoute(`/u/${name}`).page, 'unknown');
    assert.equal(parseRoute(`/board/${name}`).page, 'unknown');
  }
});

test("a board link opens that board's jacket, not its canvas", () => {
  // Singular, as a paper's is. The plural `/boards/<uuid>` belongs to the
  // board application — the canvas — which this router never sees.
  assert.deepEqual(parseRoute(`/board/${UUID}`), { page: 'board', uuid: UUID });
  assert.deepEqual(parseRoute(`/board/${UUID}/`), { page: 'board', uuid: UUID });
  assert.deepEqual(parseRoute(`/thread/${UUID}`), { page: 'thread', uuid: UUID });
});

test('a row of the Lounge has an address, which is the Lounge', () => {
  assert.deepEqual(parseRoute(`/lounge/board/${UUID}`), { page: 'room', board: UUID });
  assert.equal(parseRoute(`/lounge/paper/${'a'.repeat(32)}`).page, 'room');
  assert.equal(parseRoute(`/lounge/paper/${'a'.repeat(32)}`).paper, 'a'.repeat(32));
});

test('a path no page answers is unknown, not home', () => {
  // The canvas's own path is one: a link that brings it here is a bug.
  assert.deepEqual(parseRoute(`/boards/${UUID}`), { page: 'unknown', path: `/boards/${UUID}` });
  assert.deepEqual(parseRoute('/nowhere'), { page: 'unknown', path: '/nowhere' });
});

test('projects have a list, a page each, and an invitation link read as written', () => {
  assert.deepEqual(parseRoute('/projects'), { page: 'projects' });
  assert.deepEqual(parseRoute(`/project/${UUID}`), { page: 'project', uuid: UUID });
  // A board opened in a project keeps the project's frame around its jacket.
  const BOARD = 'ad000000-0000-4000-8000-000000000001';
  assert.deepEqual(parseRoute(`/project/${UUID}/board/${BOARD}`), { page: 'project', uuid: UUID, board: BOARD });
  assert.deepEqual(parseRoute(`/project/${UUID.toUpperCase()}/board/${BOARD}/`), { page: 'project', uuid: UUID, board: BOARD });
  // A thread of a project's lounge is read in the project's frame too.
  assert.deepEqual(parseRoute(`/project/${UUID}/thread/${BOARD}`), { page: 'project', uuid: UUID, thread: BOARD });
  assert.deepEqual(parseRoute('/projects/join/Ab3dE5gH9k'), { page: 'invitation', code: 'Ab3dE5gH9k' });
  assert.equal(parseRoute('/projects/join/short').page, 'unknown');
  const NAME = 'ab'.repeat(16);
  // Returning from a project reading focuses that paper's brief.
  assert.deepEqual(parseRoute(`/project/${UUID}/paper/${NAME}`), { page: 'project', uuid: UUID, paper: NAME });
});

test('a dig is not a place of its own', () => {
  // It opens in its project's lounge, under its own row.
  assert.equal(parseRoute(`/dig/${UUID}`).page, 'unknown');
});

test('what a member read in passing has a page, and a paper picked from it keeps the place', () => {
  assert.deepEqual(parseRoute('/passing'), { page: 'marked' });
  assert.deepEqual(parseRoute(`/passing/paper/${NAME}`), { page: 'paper', uuid: NAME, marked: true });
});

test('the member\'s digs have a page', () => {
  assert.deepEqual(parseRoute('/digs'), { page: 'digs' });
});

test('a shelf has a page of its own', () => {
  assert.deepEqual(parseRoute(`/shelf/${UUID}`), { page: 'shelf', uuid: UUID });
});

test('a paper picked from a shelf or a board is that paper, the place kept', () => {
  assert.deepEqual(parseRoute(`/shelf/${UUID}/paper/${NAME}`), { page: 'paper', uuid: NAME, shelf: UUID });
  assert.deepEqual(parseRoute(`/board/${UUID}/paper/${NAME}/`), { page: 'paper', uuid: NAME, board: UUID });
  assert.equal(parseRoute(`/shelf/${UUID}/paper/${DIGEST}`).page, 'unknown');
});

// An email's link is followed signed out as often as signed in. Signing in
// on the way is a step toward the page the link named, never a detour Home.
test('signing in returns to the page the link named', async () => {
  const { returnAfterSignIn } = await import('./routes.js');
  for (const path of ['/inbox', '/admin', '/profile', '/lounge', '/projects',
    `/u/${UUID}`, `/paper/${NAME}`, `/project/${UUID}`, `/shelf/${UUID}`,
    `/board/${UUID}`, '/projects/join/AbC123xYz9', `/boards/${UUID}`, '/viewer/x', '/inbox?shell=web']) {
    assert.equal(returnAfterSignIn(path), path, path);
  }
  for (const path of ['/signin', '/join', `/reset-password/${'a'.repeat(64)}`, '/',
    '/nowhere', '//evil.example/inbox', 'https://evil.example/inbox', '', null]) {
    assert.equal(returnAfterSignIn(path), '/', String(path));
  }
});
