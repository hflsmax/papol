import assert from 'node:assert/strict';
import test from 'node:test';

const SHARE = 'k3M9x2P7q4';
const HASH = 'b'.repeat(64);
const PAPER = '44444444-4444-4444-8444-444444444444';
const PROJECT = '22222222-2222-4222-8222-222222222222';

const reading = {
  uuid: SHARE,
  kind: 'rich',
  created_at: '2026-09-01T10:00:00',
  user: { uuid: '33333333-3333-4333-8333-333333333333', display_name: 'Ada Lovelace' },
  paper: {
    uuid: PAPER,
    doi: '10.1234/shared',
    title: 'On the shared reading',
    authors: '[{"name":"Ada Lovelace"}]',
    journal: 'Reading Letters',
    year: 2026,
    file_path: `${HASH}.pdf`,
    sha256: HASH,
  },
  digs: [
    { uuid: 'dig-1', annotation_uuid: 'anchor-1', text: 'The step that matters', owner: { uuid: '33333333-3333-4333-8333-333333333333', display_name: 'Ada Lovelace' }, posts: [] },
  ],
  annotations: [
    {
      uuid: 'anchor-1', kind: 'anchor', page: 2,
      body: { anchor: { type: 'point', x: 0.1, y: 0.2 } },
    },
    { uuid: 'stroke-1', kind: 'ink', page: 2, body: { points: [{ x: 0.1, y: 0.2 }] } },
    { uuid: 'clip-1', kind: 'clip', page: 3, body: { source: {}, frame: {}, floating: false } },
  ],
};

const values = new Map();
const asked = [];
// What the service says about this user's own nook. `null` is "you have
// not got it"; 'explode' stands in for the lookup failing outright.
let inNook = { paper_sha256: PAPER, sha256: HASH };

global.localStorage = {
  getItem: (key) => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, String(value)),
  removeItem: (key) => values.delete(key),
};
global.location = new URL(`http://127.0.0.1/viewer/?share=${SHARE}`);
global.window = {
  location: global.location,
  addEventListener() {},
  dispatchEvent() {},
};
Object.defineProperty(globalThis, 'navigator', {
  value: { onLine: true }, configurable: true, writable: true,
});
global.fetch = async (url, options = {}) => {
  asked.push({ url: String(url), headers: options.headers || {}, method: options.method || 'GET' });
  const path = new URL(String(url), 'http://127.0.0.1').pathname;
  if (path === `/api/shared/${SHARE}`) {
    return new Response(JSON.stringify(reading), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    });
  }
  if (path === `/api/shared/${SHARE}/nook`) {
    if (inNook === 'explode') return new Response('{"detail":"Nope"}', { status: 500 });
    return new Response(JSON.stringify(inNook), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    });
  }
  if (path === `/api/shared/${SHARE}/add-to-nook`) {
    return new Response(JSON.stringify({ paper_sha256: PAPER, sha256: HASH }), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    });
  }
  if (path === `/api/viewer/${HASH}/lean`) {
    return new Response(JSON.stringify({ ...reading, uuid: null, kind: 'lean', user: null, annotations: [] }), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    });
  }
  if (path === `/api/viewer/${HASH}`) {
    return new Response(JSON.stringify(reading.paper), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    });
  }
  if (path === `/api/papers/${HASH.slice(0, 32)}/add-to-nook`) {
    return new Response(JSON.stringify({ sha256: HASH }), {
      status: 200, headers: { 'Content-Type': 'application/json' },
    });
  }
  return new Response('{"detail":"Not found"}', { status: 404 });
};

const { resolveSource } = await import('./source.js');
const { hydrateCredential } = await import('../../shared/credentials.js');

// Signed in the way the web is: a token in storage, read into memory the
// same way the viewer's entry module reads it before mounting.
async function signedInAs(token) {
  values.set('papol_token', token);
  await hydrateCredential();
}

async function signedOut() {
  values.delete('papol_token');
  await hydrateCredential();
}

test('a share link opens without a hash in the URL, and without a sign-in', () => {
  const source = resolveSource();

  assert.equal(source.requiresSignIn, false);
  // Their annotations are theirs. The writing half of the annotation interface is
  // simply absent, so there is nothing for the viewer to call even by
  // mistake.
  assert.equal(source.readOnly, true);
  assert.equal(source.annotations.create, undefined);
  assert.equal(source.annotations.update, undefined);
  assert.equal(source.annotations.remove, undefined);
  // A visitor's own annotations are a different matter: the tools are offered,
  // and reaching for one asks for the paper to be theirs first.
  assert.equal(source.annotationsRequireNook, true);
});

test('the way out of a shared paper is Papol itself', () => {
  // A link is followed from a mail, a chat, someone else's page, and the
  // sharer's paper page is not this visitor's to open. Papol's front door
  // is the whole of where they can go, and the way home says so rather
  // than stepping back into wherever the link was.
  assert.equal(resolveSource().homeHref, '/');
});

test('a visitor with no account is never asked about a nook they have not', async () => {
  asked.length = 0;
  const source = resolveSource();

  assert.equal(await source.loadNookPaper(), null);
  // Not a request that was made and came back empty — one that was never
  // worth making. There is no nook to ask about.
  assert.deepEqual(asked, []);
});

test('a signed-in user is told where their own copy is', async () => {
  await signedInAs('a-session-token');
  try {
    const source = resolveSource();
    const found = await source.loadNookPaper();

    assert.deepEqual(found, { paper_sha256: PAPER, sha256: HASH });
    // And where pressing "Show in nook" would take them: their own copy of
    // this PDF, not the link that showed them someone else's reading.
    assert.equal(source.nookHref(found), `/viewer/?pdf=${HASH}`);
  } finally {
    await signedOut();
  }
});

test('a signed-in user who has not got the paper is offered it', async () => {
  await signedInAs('a-session-token');
  inNook = null;
  try {
    const source = resolveSource();
    assert.equal(await source.loadNookPaper(), null);
    // Nothing to show, so there is nothing to build a link to either.
    assert.equal(source.nookHref(null), null);
  } finally {
    inNook = { paper_sha256: PAPER, sha256: HASH };
    await signedOut();
  }
});

test('adding a shared paper asks on the authority of the link', async () => {
  await signedInAs('a-session-token');
  asked.length = 0;
  try {
    const source = resolveSource();
    const added = await source.addToNook();

    assert.deepEqual(added, { paper_sha256: PAPER, sha256: HASH });
    const call = asked.at(-1);
    assert.equal(
      new URL(call.url, 'http://127.0.0.1').pathname,
      `/api/shared/${SHARE}/add-to-nook`,
    );
  } finally {
    await signedOut();
  }
});

test('a nook lookup that fails leaves the paper on offer', async () => {
  await signedInAs('a-session-token');
  const previous = inNook;
  inNook = 'explode';
  try {
    // Not knowing is the same as not having it. The user is offered the
    // paper, and adding says so plainly if it turns out to be there already.
    assert.equal(await resolveSource().loadNookPaper(), null);
  } finally {
    inNook = previous;
    await signedOut();
  }
});

test('a shared reading carries the paper, the user, and their annotations', async () => {
  const source = resolveSource();
  const { doc, anchors } = await source.load();

  assert.equal(doc.title, 'On the shared reading');
  assert.equal(doc.sha256, HASH);
  assert.equal(doc.file_path, `${HASH}.pdf`);
  assert.equal(doc.shared_by.display_name, 'Ada Lovelace');
  assert.equal(doc.shared_kind, 'rich');
  assert.deepEqual(anchors.map((row) => row.uuid), ['anchor-1']);
  assert.deepEqual(
    (await source.annotations.list('ink')).map((row) => row.uuid), ['stroke-1'],
  );
  assert.deepEqual(
    (await source.annotations.list('clip')).map((row) => row.uuid), ['clip-1'],
  );
  assert.equal((await source.annotations.list()).length, 3);
});

test('its marks are their sharer\u2019s, and what she wrote at them comes with it', async () => {
  const source = resolveSource();
  const { anchors } = await source.load();
  // Each says whose it is, as another member's does with a project on:
  // the viewer picks it out to read its dig and changes nothing.
  for (const mark of [...anchors, ...(await source.annotations.list())]) {
    assert.equal(mark.theirs, true);
    assert.equal(mark.user.display_name, 'Ada Lovelace');
  }
  assert.deepEqual((await source.loadReadingDigs()).map((dig) => [dig.annotation_uuid, dig.text]), [['anchor-1', 'The step that matters']]);
});

test('one request answers the whole reading', async () => {
  asked.length = 0;
  const source = resolveSource();

  await Promise.all([
    source.load(),
    source.annotations.list('ink'),
    source.annotations.list('clip'),
  ]);

  assert.deepEqual(asked.map((call) => new URL(call.url, 'http://127.0.0.1').pathname), [`/api/shared/${SHARE}`]);
});

test('a shared reading looks a reference up on the authority of the link', async () => {
  asked.length = 0;
  const source = resolveSource();

  await source.references.lookUp(PAPER, { key: 'b0', index: 0, raw: 'A. Author. A title. 2001.' }).catch(() => {});

  const url = new URL(asked.at(-1).url, 'http://127.0.0.1');
  assert.equal(url.pathname, `/api/viewer-references/${PAPER}/resolve`);
  assert.equal(url.searchParams.get('share'), SHARE);
  assert.equal(asked.at(-1).method, 'POST');
});

test('a lean link carries the paper and none of the user\u2019s annotations', async () => {
  const rich = { ...reading };
  Object.assign(reading, { kind: 'lean', user: null, annotations: [], digs: [] });
  try {
    const source = resolveSource();
    const { doc, anchors } = await source.load();

    // A lean link is nobody's: it names no user, so the viewer has none
    // to show and says the paper was shared rather than whose reading it is.
    assert.equal(doc.shared_kind, 'lean');
    assert.equal(doc.shared_by, null);
    assert.deepEqual(anchors, []);
    assert.deepEqual(await source.annotations.list(), []);
    assert.deepEqual(await source.loadReadingDigs(), []);
  } finally {
    Object.assign(reading, rich);
  }
});

// The viewer at another address for the length of one test.
async function at(href, run) {
  const previous = global.window.location;
  global.window.location = new URL(href);
  try {
    return await run();
  } finally {
    global.window.location = previous;
  }
}

const pathsAsked = () => asked.map((call) => new URL(call.url, 'http://127.0.0.1').pathname);

test('only a short code names a link', async () => {
  // Links made before codes were given one; their UUIDs name nothing.
  await at('http://127.0.0.1/viewer/?share=11111111-1111-4111-8111-111111111111', () => assert.equal(resolveSource(), null));
  await at('http://127.0.0.1/viewer/?share=nope', () => assert.equal(resolveSource(), null));
  // Read as written: a code's case is part of it.
  await at(`http://127.0.0.1/viewer/?share=${SHARE}`, async () => {
    asked.length = 0;
    await resolveSource().load();
    assert.deepEqual(pathsAsked(), [`/api/shared/${SHARE}`]);
  });
});

test('a paper’s own address asks a visitor to sign in: only a share link reads without an account', async () => {
  await at(`http://127.0.0.1/viewer/?pdf=${HASH}`, async () => {
    asked.length = 0;
    const source = resolveSource();
    assert.equal(source.requiresSignIn, true);
    // No paper-alone reading to fall back to, so the viewer says "Sign in to see this paper."
    assert.equal(source.leanFallback, undefined);
    assert.deepEqual(pathsAsked(), []);
  });
});

test('a link to the paper alone reads by its code for a visitor, and at the paper’s own address for a user', async () => {
  const { fileHeaders, readingByShare } = await import('../../shared/api/papers.js');
  await at(`http://127.0.0.1/viewer/?pdf=${HASH}&share=${SHARE}`, async () => {
    try {
      asked.length = 0;
      const visitor = resolveSource();
      assert.equal(visitor.requiresSignIn, false);
      await visitor.load();
      assert.deepEqual(pathsAsked(), [`/api/shared/${SHARE}`]);
      // The code is what the paper's file is asked for by.
      assert.deepEqual(fileHeaders(), { 'X-Papol-Share': SHARE });

      readingByShare(null);
      await signedInAs('a-session-token');
      const user = resolveSource();
      assert.equal(user.requiresSignIn, true);
      assert.equal(typeof user.annotations.create, 'function');
    } finally {
      readingByShare(null);
      await signedOut();
    }
  });
});

test('a paper’s own address asks a signed-in user’s nook first, and falls back to the paper alone', async () => {
  await signedInAs('a-session-token');
  try {
    await at(`http://127.0.0.1/viewer/?pdf=${HASH}`, async () => {
      const source = resolveSource();
      assert.equal(source.requiresSignIn, true);
      assert.equal(source.readOnly, undefined);
      const lean = source.leanFallback();
      assert.equal(lean.readOnly, true);
      asked.length = 0;
      // Adding asks for the paper by its own name: no link stands behind it.
      const added = await lean.addToNook();
      assert.deepEqual(pathsAsked(), [`/api/papers/${HASH.slice(0, 32)}/add-to-nook`]);
      assert.equal(lean.nookHref(added), `/viewer/?pdf=${HASH}`);
    });
  } finally {
    await signedOut();
  }
});

test('a signed-in user who does not keep a paper still writes on it, with the nook on offer', async () => {
  await signedInAs('a-session-token');
  try {
    await at(`http://127.0.0.1/viewer/?pdf=${HASH}`, async () => {
      // The service knew the reader and said the paper is not in their nook.
      const unkept = resolveSource().leanFallback(true);
      assert.equal(unkept.readOnly, undefined);
      assert.equal(unkept.annotationsRequireNook, undefined);
      assert.equal(typeof unkept.annotations.create, 'function');
      assert.equal(typeof unkept.loadPersonalDigs, 'function');
      // Defined terms belong to a copy, and there is nothing further to fall back to.
      assert.equal(unkept.terms, undefined);
      assert.equal(unkept.leanFallback, undefined);
      asked.length = 0;
      const { doc } = await unkept.load();
      assert.equal(doc.sha256, HASH);
      assert.equal(doc.shared_kind, undefined);
      assert.deepEqual(pathsAsked(), [`/api/viewer/${HASH}/lean`]);
      // Its home is the paper's jacket, and the nook is still offered.
      assert.equal(unkept.homeHref, `/paper/${HASH.slice(0, 32)}`);
      assert.equal(await unkept.loadNookPaper(), null);
      asked.length = 0;
      await unkept.addToNook();
      assert.deepEqual(pathsAsked(), [`/api/papers/${HASH.slice(0, 32)}/add-to-nook`]);
    });
  } finally {
    await signedOut();
  }
});

test('a project paper returns home to its focused brief in the project', async () => {
  await signedInAs('a-session-token');
  try {
    await at(`http://127.0.0.1/viewer/?pdf=${HASH}&project=${PROJECT}`, async () => {
      const source = resolveSource();
      assert.equal(source.homeHref, '/');
      await source.load();
      assert.equal(source.homeHref, `/project/${PROJECT}/paper/${HASH.slice(0, 32)}`);
    });
  } finally {
    await signedOut();
  }
});

test('a project paper the reader does not keep still opens with the project on', async () => {
  await signedInAs('a-session-token');
  try {
    await at(`http://127.0.0.1/viewer/?pdf=${HASH}&project=${PROJECT}`, async () => {
      const lean = resolveSource().leanFallback();
      assert.equal(lean.readOnly, true);
      assert.equal(lean.project, PROJECT);
      assert.equal(lean.homeHref, `/project/${PROJECT}/paper/${HASH.slice(0, 32)}`);
      asked.length = 0;
      await lean.loadProject().catch(() => {});
      assert.deepEqual(pathsAsked(), [`/api/projects/${PROJECT}/papers/${HASH}/annotations`]);
      // Kept afterwards, it is read in the same project.
      assert.equal(lean.nookHref({ sha256: HASH }), `/viewer/?pdf=${HASH}&project=${PROJECT}`);
    });
  } finally {
    await signedOut();
  }
});
