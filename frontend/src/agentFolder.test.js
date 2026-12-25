import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  MANIFEST_NAME, agentInstructions, droppedFolder, filesFromPicker, filesInFolder, folderPath,
  folderRows, identifierFor, importSummary, looseFiles, parseManifest, rowAddable, rowFields, rowFieldsEditable, rowMetadata, rowStatus,
  rowTitle, rowWhy, severalPdfs,
} from './agentFolder.js';

const pdf = (path, size = 1000) => ({ path, file: { name: path.split('/').pop(), type: 'application/pdf', size } });

test('the manifest describes papers, and says nothing about where they go', () => {
  const { papers, error } = parseManifest(JSON.stringify({
    papol: 1,
    shelf: 'Thesis review',
    papers: [{
      file: './sub\\diffusion.pdf', doi: 'https://doi.org/10.15607/RSS.2023.XIX.026',
      arxiv: 'arXiv:2303.04137v2', title: '  Diffusion Policy ', authors: [' Cheng Chi ', '', 'Shuran Song'], year: '2023', publication: ' RSS ',
      why: ' Diffusion for actions. ', dig: 'Not read.', tags: ['x'],
    }],
  }));
  assert.equal(error, undefined);
  assert.deepEqual(papers, [{
    file: 'sub/diffusion.pdf', doi: '10.15607/RSS.2023.XIX.026', arxiv_id: '2303.04137v2',
    title: 'Diffusion Policy', authors: ['Cheng Chi', 'Shuran Song'], year: 2023, publication: 'RSS', why: 'Diffusion for actions.',
  }]);
});

test('a manifest that cannot be read says why', () => {
  assert.match(parseManifest('{ nope').error, /not valid JSON/);
  assert.match(parseManifest('[]').error, /should hold an object/);
  assert.match(parseManifest('{"papol": 2, "papers": []}').error, /newer Papol/);
  assert.match(parseManifest('{"papol": 1}').error, /no "papers" list/);
  // No version is taken as the first.
  assert.deepEqual(parseManifest('{"papers": []}'), { papers: [] });
});

test('an identifier that is not one is dropped, and an empty entry with it', () => {
  const { papers } = parseManifest(JSON.stringify({ papers: [
    { file: 'a.pdf', doi: 'not a doi', arxiv: 'hello' },
    { why: 'nothing to find this by', authors: 'A. Author; B. Author', year: 'last year' },
    'a string',
  ] }));
  assert.deepEqual(papers, [{ file: 'a.pdf', doi: null, arxiv_id: null, title: null, authors: null, year: null, publication: null, why: null }]);
});

test('the review lists the manifest in its order, then the other PDFs', () => {
  const files = [
    pdf('z-extra.pdf'), pdf('b.pdf'), pdf('Sub/A.PDF'),
    { path: MANIFEST_NAME, file: { name: MANIFEST_NAME, type: 'application/json', size: 10 } },
    { path: 'notes.txt', file: { name: 'notes.txt', type: 'text/plain', size: 10 } },
  ];
  const manifest = parseManifest(JSON.stringify({ papers: [
    { file: 'b.pdf', why: 'b' },
    { file: 'sub/a.pdf', why: 'a, matched ignoring case' },
    { file: 'gone.pdf', title: 'Missing' },
    { doi: '10.1000/paywalled', title: 'Paywalled' },
    { file: 'b.pdf', why: 'a second entry for b is not a second paper' },
  ] }));
  const rows = folderRows(files, manifest);
  assert.deepEqual(rows.map((row) => [row.path, row.problem, row.entry?.why ?? null]), [
    ['b.pdf', null, 'b'],
    ['Sub/A.PDF', null, 'a, matched ignoring case'],
    ['gone.pdf', 'missing', null],
    [null, 'no-pdf', null],
    ['z-extra.pdf', null, null],
  ]);
  assert.equal(new Set(rows.map((row) => row.key)).size, rows.length);
});

test('a manifest file is found by its name alone when that name is unique', () => {
  const rows = folderRows([pdf('papers/one.pdf'), pdf('two/x.pdf'), pdf('three/x.pdf')], parseManifest(JSON.stringify({ papers: [
    { file: 'one.pdf' }, { file: 'x.pdf' },
  ] })));
  assert.deepEqual(rows.map((row) => [row.path, row.problem]), [
    ['papers/one.pdf', null],
    ['x.pdf', 'missing'],
    ['three/x.pdf', null],
    ['two/x.pdf', null],
  ]);
});

test('a folder with no manifest lists every PDF, and a PDF too large says so', () => {
  const rows = folderRows([pdf('b.pdf'), pdf('a.pdf', 500 * 1024 * 1024)], null);
  assert.deepEqual(rows.map((row) => [row.path, row.problem]), [['a.pdf', 'too-large'], ['b.pdf', null]]);
  assert.match(rowStatus(rows[0]), /Larger than/);
});

test('a row is titled by what the user typed, the manifest, the reading, the filename', () => {
  const row = { path: 'attention_is-all.pdf', entry: { title: 'From the manifest' } };
  assert.equal(rowTitle({ path: row.path }), 'Attention Is All');
  assert.equal(rowTitle(row), 'From the manifest');
  assert.equal(rowTitle({ ...row, reading: { title: 'Read' } }), 'From the manifest');
  assert.equal(rowTitle({ path: row.path, reading: { title: 'Read' } }), 'Read');
  assert.equal(rowTitle({ ...row, reading: { title: 'Read' }, editedTitle: ' Typed ' }), 'Typed');
  assert.equal(rowTitle({ ...row, editedTitle: '   ' }), 'From the manifest');
});

test('why a paper matters is the manifest\'s, whole however long, until the user types over it', () => {
  const { papers } = parseManifest(JSON.stringify({ papers: [{ file: 'a.pdf', why: 'x'.repeat(500) }, { file: 'b.pdf', why: 'Short.' }] }));
  assert.equal(papers[0].why.length, 500);
  assert.equal(rowWhy({ entry: papers[1] }), 'Short.');
  assert.equal(rowWhy({ entry: papers[1], editedWhy: '' }), '');
  assert.equal(rowWhy({ entry: null }), '');
});

test('the manifest\'s details are taken over the reading\'s, and never over a paper Papol holds', () => {
  const entry = { doi: '10.1000/manifest', title: 'Manifest title' };
  assert.deepEqual(rowMetadata({ path: 'x.pdf', entry, reading: null }), {
    title: 'Manifest title', authors: '[]', journal: null, year: null, doi: '10.1000/manifest',
  });
  assert.deepEqual(rowMetadata({
    path: 'x.pdf', entry,
    reading: { title: 'Read', authors: '["A. Author"]', journal: 'J', year: '2020', doi: '10.1000/printed' },
  }), { title: 'Manifest title', authors: '["A. Author"]', journal: 'J', year: 2020, doi: '10.1000/printed' });
  // What the agent wrote down stands, whatever the reading made of the PDF; the reading fills the rest.
  const story = { title: 'Yesterday', authors: ['Haruki Murakami'], year: 2014, publication: 'The New Yorker' };
  assert.deepEqual(rowFields({ path: 'x.pdf', entry: story, reading: null }), {
    authors: 'Haruki Murakami', journal: 'The New Yorker', year: '2014', doi: '',
  });
  assert.deepEqual(rowMetadata({ path: 'x.pdf', entry: story, reading: { title: 'THE NEW YORKER FICTION', authors: '["Condé Nast"]', journal: 'J', year: 2015, doi: '10.1000/printed' } }), {
    title: 'Yesterday', authors: '["Haruki Murakami"]', journal: 'The New Yorker', year: 2014, doi: '10.1000/printed',
  });
  const library = { title: 'Corrected by a reader', authors: '["B"]', journal: null, year: 2019, doi: '10.1000/held' };
  assert.deepEqual(rowMetadata({ path: 'x.pdf', entry, library, reading: { title: 'Read' } }), {
    title: 'Corrected by a reader', authors: '["B"]', journal: null, year: 2019, doi: '10.1000/held',
  });
});

test('a row shows what its PDF was read for, and saves what the user typed over it', () => {
  const reading = { title: 'Read', authors: '["A. Author","B. Author"]', journal: 'J', year: 2020, doi: '10.1000/printed' };
  const row = { path: 'x.pdf', state: 'ready', entry: { doi: '10.1000/manifest' }, reading };
  assert.deepEqual(rowFields(row), { authors: 'A. Author, B. Author', journal: 'J', year: '2020', doi: '10.1000/printed' });
  assert.deepEqual(rowFields({ ...row, reading: null }), { authors: '', journal: '', year: '', doi: '10.1000/manifest' });
  const edited = { ...row, edited: { authors: 'C. Author, ', journal: '', year: '2021' } };
  assert.deepEqual(rowFields(edited), { authors: 'C. Author, ', journal: '', year: '2021', doi: '10.1000/printed' });
  assert.deepEqual(rowMetadata(edited), {
    title: 'Read', authors: '["C. Author"]', journal: null, year: 2021, doi: '10.1000/printed',
  });
  // A paper Papol holds shows the details Papol has, and they are not the row's to change.
  const library = { title: 'Held', authors: '["H"]', journal: 'K', year: 2019, doi: null };
  assert.deepEqual(rowFields({ ...edited, library }), { authors: 'H', journal: 'K', year: '2019', doi: '' });
  // What Papol has none of is filled from the manifest, and nothing it has is taken over.
  const bare = { title: 'Held', authors: null, journal: null, year: null, doi: null };
  const said = { title: 'Said', authors: ['M. Anifest'], year: 2014, publication: 'The New Yorker', doi: '10.1000/manifest' };
  assert.deepEqual(rowFields({ path: 'x.pdf', entry: said, library: bare }), { authors: 'M. Anifest', journal: 'The New Yorker', year: '2014', doi: '' });
  assert.deepEqual(rowMetadata({ path: 'x.pdf', entry: said, library: bare }), {
    title: 'Held', authors: '["M. Anifest"]', journal: 'The New Yorker', year: 2014, doi: null,
  });
  assert.deepEqual(rowMetadata({ path: 'x.pdf', entry: said, library }), {
    title: 'Held', authors: '["H"]', journal: 'K', year: 2019, doi: null,
  });
  assert.equal(rowFieldsEditable(row), true);
  assert.equal(rowFieldsEditable({ ...row, state: 'reading' }), true);
  assert.equal(rowFieldsEditable({ ...row, library }), false);
  assert.equal(rowFieldsEditable({ ...row, state: 'uploading' }), false);
});

test('the identifier sent is the printed one, else the manifest\'s', async () => {
  assert.deepEqual(await identifierFor(Promise.resolve({ doi: '10.1/printed' }), { doi: '10.1/manifest' }), { doi: '10.1/printed' });
  assert.deepEqual(await identifierFor(Promise.resolve(null), { doi: '10.1/manifest' }), { doi: '10.1/manifest' });
  assert.deepEqual(await identifierFor(Promise.reject(new Error('unreadable')), { arxiv_id: '2303.04137' }), { arxiv_id: '2303.04137' });
  assert.equal(await identifierFor(Promise.resolve(null), null), null);
});

test('only a PDF that went up, and is not the nook\'s already, can be added', () => {
  assert.equal(rowAddable({ state: 'ready' }), true);
  assert.equal(rowAddable({ state: 'reading' }), true);
  assert.equal(rowAddable({ state: 'uploading' }), false);
  assert.equal(rowAddable({ state: 'yours' }), false);
  assert.equal(rowAddable({ state: 'ready', problem: 'missing' }), false);
  assert.equal(importSummary([
    { state: 'added' }, { state: 'added' }, { state: 'yours' }, { problem: 'no-pdf' }, { state: 'failed' },
  ]), '2 added, 1 already yours, 2 problems');
  assert.equal(importSummary([{ state: 'added' }]), '1 added');
});

test('a dropped folder is taken only when it is the one thing dropped', () => {
  const directory = { isDirectory: true, name: 'Review' };
  const item = (entry) => ({ kind: 'file', webkitGetAsEntry: () => entry });
  assert.equal(droppedFolder({ items: [item(directory)] }), directory);
  assert.equal(droppedFolder({ items: [item({ isDirectory: false })] }), null);
  assert.equal(droppedFolder({ items: [item(directory), item(directory)] }), null);
  assert.equal(droppedFolder({ items: [{ kind: 'string' }] }), null);
  assert.equal(droppedFolder(null), null);
});

test('a dropped folder is walked for its files, hidden ones left out', async () => {
  const file = (name) => ({ name, isDirectory: false, file: (resolve) => resolve({ name }) });
  const directory = (name, children) => ({
    name, isDirectory: true,
    createReader: () => {
      // Entries arrive in batches until an empty one, as WebKit gives them.
      const batches = [children.slice(0, 1), children.slice(1), []];
      return { readEntries: (resolve) => resolve(batches.shift()) };
    },
  });
  const read = await filesInFolder(directory('Review', [
    file('a.pdf'), file('.DS_Store'), directory('sub', [file('b.pdf')]), directory('.git', [file('c.pdf')]),
  ]));
  assert.equal(read.name, 'Review');
  assert.deepEqual(read.files.map(({ path }) => path), ['a.pdf', 'sub/b.pdf']);
});

test('a chosen folder\'s paths lose the folder\'s own name', () => {
  const chosen = filesFromPicker([
    { name: 'a.pdf', webkitRelativePath: 'Review/a.pdf' },
    { name: 'b.pdf', webkitRelativePath: 'Review/sub/b.pdf' },
    { name: '.DS_Store', webkitRelativePath: 'Review/.DS_Store' },
  ]);
  assert.equal(chosen.name, 'Review');
  assert.deepEqual(chosen.files.map(({ path }) => path), ['a.pdf', 'sub/b.pdf']);
  assert.equal(folderPath('./x\\y.pdf'), 'x/y.pdf');
});

test('the instructions point the agent at the format, and the format says what the parser reads', () => {
  const prompt = agentInstructions('https://papol.io/agent-folder.txt');
  assert.match(prompt, /papol\.json/);
  assert.match(prompt, /https:\/\/papol\.io\/agent-folder\.txt/);
  // The prompt says the file's own shape, and the format page that a bare list is not one.
  assert.ok(prompt.includes('{"papol": 1, "papers": ['));
  const format = readFileSync(new URL('../public/agent-folder.txt', import.meta.url), 'utf8');
  assert.match(format, /A bare\s+list of works is not read/);
  const example = JSON.parse(format.slice(format.indexOf('{\n  "papol"'), format.indexOf('\n}\n') + 2));
  const { papers, error } = parseManifest(JSON.stringify(example));
  assert.equal(error, undefined);
  assert.deepEqual(Object.keys(example.papers[0]).sort(), ['arxiv', 'authors', 'doi', 'file', 'publication', 'title', 'why', 'year']);
  assert.ok(papers[0].file && papers[0].doi && papers[0].arxiv_id && papers[0].title && papers[0].authors && papers[0].year && papers[0].publication && papers[0].why);
  assert.doesNotMatch(format, /"dig"/);
});

test('several PDFs dropped together are a batch; one is the one-paper upload\'s', () => {
  const pdfFile = (name) => ({ name, type: 'application/pdf' });
  assert.deepEqual(severalPdfs([pdfFile('a.pdf')]), []);
  assert.deepEqual(severalPdfs([pdfFile('a.pdf'), pdfFile('b.pdf'), { name: 'n.txt', type: 'text/plain' }]).map((f) => f.name), ['a.pdf', 'b.pdf']);
  assert.deepEqual(severalPdfs([{ name: 'n.txt' }, { name: 'm.txt' }]), []);
  const loose = looseFiles([pdfFile('a.pdf'), pdfFile('b.pdf')]);
  assert.equal(loose.name, '');
  assert.deepEqual(folderRows(loose.files.map(({ path }) => ({ path, file: { size: 1, type: 'application/pdf' } })), null)
    .map((row) => [row.path, row.problem]), [['a.pdf', null], ['b.pdf', null]]);
});
