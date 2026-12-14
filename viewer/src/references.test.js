import test from 'node:test';
import assert from 'node:assert/strict';
import { destinationHeight } from './sections.js';

import { overTheFold,
  citationHolds, citationOccurrences, columnsOnPage, consolidateCitations, destinationNumber,
  pageOverlays, placeAmong, readNamedReference, referenceAt, stillToLookUp,
} from './references.js';

test("consolidates a publisher's link to each number of a range into one citation", () => {
  const citations = Array.from({ length: 19 }, (_, index) => ({
    referenceUuid: 700 + index,
    label: `[${7 + index}]`,
    x: index === 0 ? 0.4605 : index === 18 ? 0.4688 : 0.4647,
    y: 0.7126,
    w: index === 0 ? 0.0042 : index === 18 ? 0.0083 : 0.0041,
    h: 0.0069,
    exact: true,
  }));

  const consolidated = consolidateCitations(citations);
  assert.equal(consolidated.length, 1);
  assert.deepEqual(
    consolidated[0].referenceUuids,
    Array.from({ length: 19 }, (_, index) => 700 + index),
  );
  assert.equal(consolidated[0].referenceUuid, 700);
});

test('consolidates adjacent PDF annotation fragments into one citation link', async () => {
  const page = {
    getViewport: () => ({
      width: 100, height: 100, scale: 1, transform: [1, 0, 0, 1, 0, 0],
      convertToViewportPoint: (x, y) => [x, 100 - y],
    }),
    getAnnotations: async () => [
      { subtype: 'Link', dest: 'cite.paper', rect: [10, 80, 14, 82] },
      { subtype: 'Link', dest: 'cite.paper', rect: [14, 80, 18, 82] },
      { subtype: 'Link', dest: 'cite.paper', rect: [18, 80, 22, 82] },
    ],
  };
  const doc = { getPage: async () => page };

  const overlays = await pageOverlays(doc, 1, null);

  assert.equal(overlays.citations.length, 1);
  assert.equal(overlays.citations[0].referenceUuid, 'pdf:cite.paper');
  assert.deepEqual(overlays.citations[0].referenceUuids, ['pdf:cite.paper']);
  assert.equal(overlays.citations[0].x, 0.1);
  assert.equal(overlays.citations[0].w, 0.12);
});

test('reads the vertical position from each PDF destination shape', () => {
  const page = { num: 275, gen: 0 };

  assert.equal(destinationHeight([page, { name: 'XYZ' }, 0, 730.917, null]), 730.917);
  assert.equal(destinationHeight([page, { name: 'FitH' }, 730.917]), 730.917);
  assert.equal(destinationHeight([page, { name: 'FitBH' }, 730.917]), 730.917);
  assert.equal(destinationHeight([page, { name: 'Fit' }]), null);
});

test('distinguishes tightly spaced references using the raised-link offset', () => {
  const references = [
    { uuid: 407, page: 15, y: 0.5584217171717172, title: 'CodeT5' },
    { uuid: 398, page: 15, y: 0.5622474747474747, title: 'Synchromesh' },
  ];

  assert.equal(
    referenceAt(references, { page: 15, y: 0.5515151515151515 }).uuid,
    407,
  );
  assert.equal(
    referenceAt(references, { page: 15, y: 0.5553472222222222 }).uuid,
    398,
  );
});

test('turns an analyzed figure reference into a link to the float it names', async () => {
  const doc = {
    getPage: async () => ({ getAnnotations: async () => [] }),
  };
  const analysis = {
    references: [],
    citations: [],
    floats: [{ uuid: 'f-2', kind: 'figure', label: '2', page: 3, x: 0.1, y: 0.55, w: 0.8, h: 0.3 }],
    links: [{
      float_uuid: 'f-2', label: '2a', page: 2,
      x: 0.28, y: 0.41, w: 0.01, h: 0.02,
    }],
  };

  const overlays = await pageOverlays(doc, 2, analysis);
  assert.deepEqual(overlays.links, [{
    kind: 'figure', label: '2a',
    x: 0.28, y: 0.41, w: 0.01, h: 0.02,
    spot: { page: 3, y: 0.55, kind: 'figure', box: { x: 0.1, y: 0.55, w: 0.8, h: 0.3 } },
  }]);
});

test('recognizes Springer Nature superscript reference destinations without analysis', async () => {
  const dest = 'springernature_natcomputsci_673.indd:\uFEFF12.\uFEFF\tBertoldi, K. et al. Flexible mechanical metamaterials.:65';
  const page = {
    getViewport: () => ({
      width: 100, height: 100, scale: 1, transform: [1, 0, 0, 1, 0, 0],
      convertToViewportPoint: (x, y) => [x, 100 - y],
    }),
    getAnnotations: async () => [
      { subtype: 'Link', dest, rect: [80, 20, 83, 25] },
    ],
  };
  const doc = { getPage: async () => page };

  const overlays = await pageOverlays(doc, 1, null);

  assert.equal(overlays.links.length, 0);
  assert.equal(overlays.citations.length, 1);
  assert.equal(overlays.citations[0].reference.key, '12');
  assert.equal(overlays.citations[0].reference.dest, dest);
});


test('a section link lands on its heading at the top of the window, not centred like a figure', async () => {
  const doc = { getPage: async () => ({ getAnnotations: async () => [] }) };
  const analysis = {
    references: [],
    citations: [],
    floats: [{ uuid: 's-2.1', kind: 'section', label: '2.1', page: 2, x: 0.09, y: 0.3, w: 0.3, h: 0.015 }],
    links: [{ float_uuid: 's-2.1', label: '2.1', page: 1, x: 0.5, y: 0.6, w: 0.08, h: 0.015 }],
  };

  const overlays = await pageOverlays(doc, 1, analysis);
  assert.deepEqual(overlays.links.map((l) => [l.kind, l.label, l.spot]), [['section', '2.1', { page: 2, y: 0.3, kind: 'section', box: { x: 0.09, y: 0.3, w: 0.3, h: 0.015 } }]]);
});

test('a name two rules go by shows both, and the one its colour names alone', async () => {
  // Relax! (ICFP 25): (commute) for choreographies on p. 8, in blue, and
  // for networks on p. 18, in orange. Lemma 4.8, on p. 18, cites the
  // choreographies' in blue; the abstract's "commute" is black.
  const doc = { getPage: async () => ({ getAnnotations: async () => [] }) };
  const rule = (uuid, page, y) => ({ uuid, kind: 'rule', label: 'commute', page, x: 0.3, y, w: 0.5, h: 0.03 });
  const analysis = {
    references: [],
    citations: [],
    floats: [rule('r27', 8, 0.57), rule('r50', 18, 0.22)],
    links: [
      { float_uuid: 'r27', label: '(commute)', page: 18, x: 0.7, y: 0.3, w: 0.1, h: 0.015, by_colour: true },
      { float_uuid: 'r50', label: 'commute', page: 18, x: 0.2, y: 0.5, w: 0.1, h: 0.015 },
    ],
  };

  const { links: [coloured, black] } = await pageOverlays(doc, 18, analysis);
  assert.equal(coloured.spot.page, 8);
  assert.equal(coloured.named, undefined);
  assert.deepEqual(black.named.map((spot) => spot.page), [8, 18]);
});

// A Nature page: the publisher links only the first number of a
// superscript marker, and only the number of a figure mention.
function natureLinks() {
  const dest = (n) => `springernature_nature_3623.indd:\uFEFF${n}.\uFEFF\tAuthor, A. Title ${n}.:1${n}`;
  return {
    getViewport: () => ({
      width: 100, height: 100, scale: 1, transform: [1, 0, 0, 1, 0, 0],
      convertToViewportPoint: (x, y) => [x, 100 - y],
    }),
    getAnnotations: async () => [
      { subtype: 'Link', dest: dest(66), rect: [10, 80, 12, 82] }, // "66" of "66–73"
      { subtype: 'Link', dest: dest(76), rect: [40, 80, 42, 82] }, // "76" of "76,77"
      { subtype: 'Link', dest: dest(90), rect: [70, 80, 72, 82] }, // a marker the analyzer missed
    ],
  };
}

test("an analyzed marker wins over the publisher's link to its first number", async () => {
  const page = natureLinks();
  const doc = { getPage: async () => page };
  const cite = (uuids, x, w, label) => ({ reference_uuids: uuids, label, inferred: false, boxes: [{ page: 1, x, y: 0.18, w, h: 0.02 }] });
  const range = cite(['r66', 'r67', 'r68', 'r69', 'r70', 'r71', 'r72', 'r73'], 0.1, 0.05, '66–73');
  const list = cite(['r76', 'r77'], 0.4, 0.04, '76,77');

  const overlays = await pageOverlays(doc, 1, { references: [], citations: [range, list], links: [] });

  const labels = overlays.citations.map((c) => [c.label, c.referenceUuids?.length ?? 1]);
  assert.deepEqual(labels.slice(0, 2), [['66–73', 8], ['76,77', 2]]);
  // The one the analyzer did not read is still the publisher's.
  assert.equal(overlays.citations.length, 3);
  assert.equal(overlays.citations[2].reference.key, '90');
});

test("an analyzed figure mention wins over the publisher's link to its number", async () => {
  const page = {
    getViewport: () => ({
      width: 100, height: 100, scale: 1, transform: [1, 0, 0, 1, 0, 0],
      convertToViewportPoint: (x, y) => [x, 100 - y],
    }),
    getAnnotations: async () => [{ subtype: 'Link', dest: 'Fig3', rect: [34, 80, 38, 82] }], // "3b"
  };
  const doc = {
    getPage: async () => page,
    getDestination: async () => [{}, { name: 'XYZ' }, 0, 700],
    getPageIndex: async () => 4,
  };
  const analysis = {
    references: [],
    citations: [],
    floats: [{ uuid: 'f-3', kind: 'figure', label: '3', page: 5, x: 0.1, y: 0.1, w: 0.8, h: 0.4 }],
    links: [{ float_uuid: 'f-3', label: '3b', page: 1, x: 0.28, y: 0.18, w: 0.1, h: 0.02 }], // "Fig. 3b"
  };

  const overlays = await pageOverlays(doc, 1, analysis);

  assert.deepEqual(overlays.links.map((l) => [l.label, l.x, l.w]), [['3b', 0.28, 0.1]]);
});

// A two-column bibliography, as Elsevier and ACM set them. Entries run down
// the left column and then down the right, so y climbs and then falls back to
// the top of the page at r25 — which is the only sign, from where entries
// sit, that r25 and r26 are printed beside r18 and r19 rather than below.
function columnedBibliography() {
  return [
    // left column
    { uuid: 'r18', index: 18, page: 10, y: 0.16483 },
    { uuid: 'r19', index: 19, page: 10, y: 0.19493 },
    { uuid: 'r20', index: 20, page: 10, y: 0.20498 },
    // right column, back at the top of the page
    { uuid: 'r25', index: 25, page: 10, y: 0.15434 },
    { uuid: 'r26', index: 26, page: 10, y: 0.17442 },
  ];
}

test('refuses a cross-column guess rather than naming the wrong entry', () => {
  // KinetiX's "[20]" destination lands here. The right column's [27] is
  // nearer this height than the left column's [20] is, and a destination
  // carries no x to tell them apart.
  const picked = referenceAt(columnedBibliography(), { page: 10, y: 0.17624 });
  assert.equal(picked, null);
});

test('still matches by height when the bibliography is one column', () => {
  // The same entries with no column break: y only ever climbs.
  const singleColumn = columnedBibliography().filter((r) => r.index <= 20);
  const picked = referenceAt(singleColumn, { page: 10, y: 0.18800 });
  assert.equal(picked.uuid, 'r19');
});

test('reads the column break out of where the entries sit', () => {
  const column = columnsOnPage(columnedBibliography(), 10);
  const of = (uuid) => [...column].find(([r]) => r.uuid === uuid)[1];
  assert.equal(of('r18'), 0);
  assert.equal(of('r20'), 0);
  assert.equal(of('r25'), 1, 'y falls back to the top: a new column');
  assert.equal(of('r26'), 1);
});

test('reads the entry number out of a publisher destination name', () => {
  assert.equal(destinationNumber('bib0020'), 20);
  assert.equal(destinationNumber('c20'), 20);
  assert.equal(destinationNumber('cite.20'), 20);
  assert.equal(destinationNumber('cite.Parreaux2022'), null);
  assert.equal(destinationNumber('fig0003'), null);
});

test('a numbered destination names its entry despite a columned bibliography', async () => {
  const references = columnedBibliography();
  const page = {
    getViewport: () => ({
      width: 100, height: 100, scale: 1, transform: [1, 0, 0, 1, 0, 0],
      convertToViewportPoint: (x, y) => [x, 100 - y],
    }),
    getAnnotations: async () => [
      { subtype: 'Link', dest: 'bib0020', rect: [30, 44, 34, 46] },
    ],
  };
  const doc = {
    getPage: async () => page,
    // Where the geometric match would have landed on the right column.
    getDestination: async () => [{}, { name: 'XYZ' }, 0, 82.376],
    getPageIndex: async () => 9,
  };

  const overlays = await pageOverlays(doc, 1, { references, citations: [], links: [] });

  assert.equal(overlays.citations.length, 1);
  assert.equal(overlays.citations[0].referenceUuid, 'r19');
});

test("prefers the analyzer's labelled marker over where a link points", async () => {
  const references = columnedBibliography();
  const page = {
    getViewport: () => ({
      width: 100, height: 100, scale: 1, transform: [1, 0, 0, 1, 0, 0],
      convertToViewportPoint: (x, y) => [x, 100 - y],
    }),
    getAnnotations: async () => [
      { subtype: 'Link', dest: 'cite.opaque', rect: [30, 44, 34, 46] },
    ],
  };
  const doc = {
    getPage: async () => page,
    getDestination: async () => [{}, { name: 'XYZ' }, 0, 82.376],
    getPageIndex: async () => 9,
  };
  // The analyzer read this very marker and knows it says "[20]".
  const citations = [
    { reference_uuids: ['r19'], label: '[20]', inferred: false, boxes: [{ page: 1, x: 0.30, y: 0.54, w: 0.04, h: 0.02 }] },
  ];

  const overlays = await pageOverlays(doc, 1, { references, citations, links: [] });

  const cite = overlays.citations.find((c) => c.referenceUuid === 'r19');
  assert.ok(cite, 'the analyzer\'s reading should win');
  assert.equal(cite.label, '[20]');
});

test('reads a bibliography entry without splicing in the next column', async () => {
  // Two columns, each with entries at the same heights, as Elsevier sets them.
  const span = (text, x, y) => ({ str: text, transform: [1, 0, 0, 1, x, y] });
  const page = {
    getViewport: () => ({ width: 600, height: 800, scale: 1 }),
    getTextContent: async () => ({
      items: [
        span('[20] Hoberman C. Hoberman sphere. 1990.', 58, 654),
        span('ISBN 978-1-4503-3634-5. Proc. UIST.', 327, 654),
        span('http://www.hoberman.com/ .', 58, 644),
        span('http://doi.acm.org/10.1145/2776880 .', 327, 644),
        span('[21] Fischer U. Tabula Rasa table. 1987.', 58, 634),
      ],
    }),
  };
  const doc = {
    getDestination: async () => [{}, { name: 'XYZ' }, 0, 654],
    getPageIndex: async () => 9,
    getPage: async () => page,
  };

  const raw = await readNamedReference(doc, 'bib0020');

  assert.match(raw, /Hoberman sphere/);
  assert.match(raw, /hoberman\.com/);
  assert.doesNotMatch(raw, /doi\.acm\.org/, 'the next column must not bleed in');
  assert.doesNotMatch(raw, /Tabula Rasa/, 'the next entry must not bleed in');
});

test('reads the entry a destination names, not the column it lands beside', async () => {
  // Elsevier sets "bib0027" some twenty points above entry [27], which puts
  // it nearer [26] in its own column and nearer still to [19] in the column
  // alongside. Where it landed cannot tell those apart; what it is called can.
  const span = (text, x, y) => ({ str: text, transform: [1, 0, 0, 1, x, y] });
  const page = {
    getViewport: () => ({ width: 600, height: 800, scale: 1 }),
    getTextContent: async () => ({
      items: [
        span('[26] Grima JN. Auxetic behaviour from connected squares.', 312, 666),
        span('[19] Wang P, Casadei F. Harnessing buckling to design tunable', 43, 658),
        span('locally resonant acoustic metamaterials. Phys Rev Lett.', 58, 650),
        span('[27] Coumans E. Bullet physics simulation. SIGGRAPH 2015.', 312, 650),
        span('[20] Hoberman C. Hoberman sphere. 1990.', 43, 634),
        span('[28] Mamou K. Github repository of v-hacd.', 312, 626),
      ],
    }),
  };
  const doc = {
    numPages: 10,
    getDestination: async () => [{}, { name: 'XYZ' }, 0, 670],
    getPageIndex: async () => 9,
    getPage: async () => page,
  };

  const raw = await readNamedReference(doc, 'bib0027');

  assert.match(raw, /Bullet physics simulation/);
  assert.doesNotMatch(raw, /Harnessing buckling/, 'the column alongside must not win');
  assert.doesNotMatch(raw, /Auxetic behaviour/, 'the entry above must not win');
  assert.doesNotMatch(raw, /v-hacd/, 'the next entry must not bleed in');
});

// A page as hyperref and acmart set one, for the three tests below: text
// items with their widths, and one `cite.*` destination.
const hyperrefPage = (items, target, width = 612) => {
  const page = {
    getViewport: () => ({ width, height: 792, scale: 1 }),
    getTextContent: async () => ({
      items: items.map(([str, x, y, w]) => ({ str, width: w, transform: [1, 0, 0, 1, x, y] })),
    }),
  };
  return {
    numPages: 3,
    getDestination: async () => [{}, { name: 'XYZ' }, ...target, null],
    getPageIndex: async () => 1,
    getPage: async () => page,
  };
};

test('reads the entry under a hyperref destination, not the tail of the one above', async () => {
  // Two numbered columns as acmart sets them. hyperref raises "cite.*" a
  // line, onto the baseline of the line before: here the DOI the entry
  // above carried over, which opens with a number and a full stop.
  const doc = hyperrefPage([
    ['[15]', 54, 321.5, 13.2], ['Erin Lamport. 2011. On the Verification of Runtimes.', 72.2, 321.5, 222],
    ['[24]', 318, 321.5, 13.2], ['Jonathan Ragan-Kelley and Saman Amarasinghe.', 336.1, 321.5, 223],
    ['In', 72.2, 311.5, 8], ['Proceedings of the 21th ACM SIGPLAN', 83, 311.5, 150],
    ['2013. Halide: A Language and Compiler. doi:10.1145/', 336.1, 311.5, 223],
    ['Conference. doi:10.1145/1000011.2000011', 72.2, 301.6, 200],
    ['2491956.2462176', 335.9, 301.6, 62],
    ['[16]', 54, 291.6, 13.2], ['Ivan Liskov. 2002. On the Design of Lazy Compilers.', 72.2, 291.6, 223],
    ['[25]', 318, 291.6, 13.2], ['Carol Ramsay and Bob Tarjan. 2017. Functional', 336.1, 291.6, 223],
    ['In', 72.2, 281.6, 8], ['Proceedings of the 37th ACM SIGPLAN', 83, 281.6, 150],
    ['Clustering of Programs by Behaviour. USA, 171–', 336.1, 281.6, 223],
    ['Conference. doi:10.1145/1000016.2000016', 72.2, 271.7, 200],
    ['182. doi:10.1145/1000017.2000017', 336.1, 271.7, 150],
    ['[17]', 54, 261.7, 13.2], ['Barbara Liskov. 1974. Programming with abstract data types.', 72.2, 261.7, 223],
    ['[26]', 318, 261.7, 13.2], ['Judy Reynolds. 2018. On the Implementation of Compilers.', 336.1, 261.7, 223],
  ], [317.955, 301.569]);

  const raw = await readNamedReference(doc, 'cite.functionalclustering');

  assert.match(raw, /^Carol Ramsay and Bob Tarjan\. 2017\. Functional Clustering/);
  assert.match(raw, /171– 182\. doi:10\.1145\/1000017\.2000017$/, 'a page number carried over a line is not the next entry');
  assert.doesNotMatch(raw, /Halide|2462176/, 'the entry above must not be read');
  assert.doesNotMatch(raw, /Liskov|Reynolds/, 'neither the column alongside nor the next entry');

  // The entry above ends at the entry, and keeps the DOI it carried over.
  const above = hyperrefPage((await (await doc.getPage(2)).getTextContent()).items
    .map((item) => [item.str, item.transform[4], item.transform[5], item.width]), [317.955, 331.4]);
  assert.equal(
    await readNamedReference(above, 'cite.halide'),
    'Jonathan Ragan-Kelley and Saman Amarasinghe. 2013. Halide: A Language and Compiler. doi:10.1145/2491956.2462176',
  );
});

test('reads an author-year entry in the column its destination is set beside', async () => {
  // No numbers to read the columns off. The destination is where the label
  // would be: in the gutter, over the end of the column before.
  const doc = hyperrefPage([
    ['Alice Kay. 2005.', 54, 281.6, 62.8], ['On the Design of Incremental Languages', 122.6, 281.6, 171.6],
    ['doi:10.1145/1000015.2000015', 327.9, 281.6, 150.9],
    ['Distributed Software. In', 64, 271.7, 92.7], ['Proceedings of the 40th ACM SIG-', 160.1, 271.7, 134.9],
    ['Judy Quinlan. 2016. On the Semantics of Parallel Compilers for', 318, 271.7, 240.2],
    ['PLAN Conference on Programming Language Design.', 63.5, 261.7, 231.5],
    ['Distributed Software. In', 327.9, 261.7, 92.7], ['Proceedings of the 26th ACM SIG-', 424, 261.7, 134.9],
    ['doi:10.1145/1000030.2000030', 64, 251.8, 150.9],
    ['PLAN Conference', 327.4, 251.8, 70], ['(Seattle)', 400, 251.8, 40], ['. Associa-', 440.5, 251.8, 35.1],
    ['Alice Knuth, Frank Reynolds, and Frank Jones.', 54, 241.8, 241.7],
    ['tion for Computing Machinery, 161–172.', 327.9, 241.8, 231.7],
    ['2010. On the Semantics of Program Synthesis.', 63.8, 231.8, 200],
    ['Carol Ramsay, Grace Pierce, and Bob Tarjan. 2017.', 318, 231.8, 240],
  ], [290.281, 281.63]);

  assert.equal(
    await readNamedReference(doc, 'cite.quinlan'),
    'Judy Quinlan. 2016. On the Semantics of Parallel Compilers for Distributed Software. In Proceedings of the 26th ACM SIG-PLAN Conference (Seattle) . Association for Computing Machinery, 161–172.',
  );
});

test('ends a numbered entry where the next number is, wider or not', async () => {
  // Numbers are set flush right: "[9]" begins right of where "[10]" does.
  const doc = hyperrefPage([
    ['2000006', 63.8, 436.1, 29.6],
    ['[9]', 50.06, 426.1, 9], ['Frank Hejlsberg and Heidi Chen. 2009. On the Verification of Typed Systems.', 64, 426.1, 377],
    ['In', 64, 416.2, 7.7], ['Proceedings of the 44th ACM SIGPLAN Conference.', 74.5, 416.2, 366],
    ['[10]', 45.83, 406.2, 13.2], ['Bob Hoare. 2007. On the Implementation of Incremental Systems.', 64, 406.2, 377],
    ['In', 64, 396.2, 7.7], ['Proceedings of the 17th ACM SIGPLAN Conference.', 74.5, 396.2, 366],
  ], [50.062, 436.065], 486);

  assert.equal(
    await readNamedReference(doc, 'cite.k34'),
    'Frank Hejlsberg and Heidi Chen. 2009. On the Verification of Typed Systems. In Proceedings of the 44th ACM SIGPLAN Conference.',
  );
});

test('reads an entry labelled with a name, from under its destination to the next label', async () => {
  // A paper that names its references: the entry above carries its title
  // over to a line that opens with a year, which is no entry number.
  const doc = hyperrefPage([
    ['[Halide]', 45.8, 420.1, 30], ['Jonathan Ragan-Kelley and Saman Amarasinghe.', 80, 420.1, 360],
    ['2013. Halide: A Language and Compiler. In', 55.8, 410.1, 200], ['Proceedings of PLDI.', 258, 410.1, 100],
    ['519–530. doi:10.1145/', 55.8, 400.2, 100],
    ['2491956.2462176', 55.8, 390.2, 62],
    ['[Functional Clustering]', 45.8, 380.2, 85], ['Chaitanya Ravuri and Saman Amarasinghe. 2025. Eliminating Errors in', 134, 380.2, 300],
    ['LLM Code Generation with Functional Clustering. arXiv:2506.11021 [cs.SE]', 55.8, 370.3, 330],
    ['[Grading the BLAS]', 45.8, 360.3, 70], ['James Demmel. 2026. How to Grade the Accuracy of the BLAS.', 119, 360.3, 300],
  ], [45.828, 390.2], 486);

  assert.equal(
    await readNamedReference(doc, 'cite.functionalclustering'),
    'Chaitanya Ravuri and Saman Amarasinghe. 2025. Eliminating Errors in LLM Code Generation with Functional Clustering. arXiv:2506.11021 [cs.SE]',
  );
});

test('a hyperref citation is the reference printed under its destination, not the nearest one read', async () => {
  // The reading has the entries either side of "[Intentional Programming]"
  // and not that one: the nearest it has under the destination is the next.
  const items = [
    ['[Halide]', 45.8, 229, 30], ['Jonathan Ragan-Kelley and Saman Amarasinghe. 2013. Halide: A Language.', 80, 229, 360],
    ['doi:10.1145/2491956.2462176', 57.8, 219, 120],
    ['[Intentional Programming]', 45.8, 209, 95], ['Charles Simonyi. 1995. The Death of Computer Languages.', 144, 209, 290],
    ['Technical Report MSR-TR-95-52. Microsoft Research.', 57.8, 199, 220],
    ['[Ithemal]', 45.8, 189, 32], ['Charith Mendis and Michael Carbin. 2019. Ithemal: Accurate Estimation.', 82, 189, 350],
    ['In', 57.8, 179, 8], ['Proceedings of the 36th International Conference on Machine Learning.', 68, 179, 300],
  ];
  const bibliography = (await hyperrefPage(items, [0, 0], 486).getPage());
  const page = {
    ...bibliography,
    getViewport: () => ({ width: 486, height: 720, scale: 1, transform: [1, 0, 0, 1, 0, 0], convertToViewportPoint: (x, y) => [x, 720 - y] }),
    getAnnotations: async () => [
      { subtype: 'Link', dest: 'cite.intentionalprogramming', rect: [200, 400, 300, 410] },
      { subtype: 'Link', dest: 'cite.halide', rect: [200, 380, 240, 390] },
    ],
  };
  const tops = { 'cite.halide': 239, 'cite.intentionalprogramming': 219 };
  const doc = {
    numPages: 12,
    getPage: async () => page,
    getDestination: async (dest) => [{}, { name: 'XYZ' }, 45.828, tops[dest], null],
    getPageIndex: async () => 11,
  };
  const references = [
    { uuid: 'b17', index: 17, page: 12, y: (720 - 235) / 720, raw: 'Jonathan Ragan-Kelley and Saman Amarasinghe. 2013. Halide: A Language. doi:10.1145/ 2491956.2462176' },
    { uuid: 'b19', index: 19, page: 12, y: (720 - 195) / 720, raw: 'Charith Mendis and Michael Carbin. 2019. Ithemal: Accurate Estimation. In Proceedings of the 36th International Conference on Machine Learning.' },
  ];

  const { citations } = await pageOverlays(doc, 7, { references, citations: [], links: [] });

  const missed = citations.find((c) => c.y > 0.42);
  assert.equal(missed.referenceUuid, 'pdf:cite.intentionalprogramming', 'not the next entry down, which is another work');
  assert.equal(citations.find((c) => c.y > 0.45).referenceUuid, 'b17', 'an entry the reading has is that reference');
  assert.match(await readNamedReference(doc, 'cite.intentionalprogramming'), /^Charles Simonyi\. 1995\..*Microsoft Research\.$/);
});

test('follows a destination set at a page break to the entry overleaf', async () => {
  // The first entry of a bibliography page has its annotation set at the foot of
  // the page before, where nothing is numbered at all.
  const span = (text, x, y) => ({ str: text, transform: [1, 0, 0, 1, x, y] });
  const printed = {
    9: [span('mechanism, we can create self-actuated structures.', 43, 60)],
    10: [
      span('[16] Lakes R, Elms K. Indentability of conventional foams.', 43, 730),
      span('[17] Choi JB. Fracture toughness of re-entrant foam.', 43, 706),
    ],
  };
  const doc = {
    numPages: 10,
    getDestination: async () => [{}, { name: 'XYZ' }, 0, 59],
    getPageIndex: async () => 8,
    getPage: async (number) => ({
      getViewport: () => ({ width: 600, height: 800, scale: 1 }),
      getTextContent: async () => ({ items: printed[number] }),
    }),
  };

  const raw = await readNamedReference(doc, 'bib0016');

  assert.match(raw, /Indentability of conventional/);
  assert.doesNotMatch(raw, /self-actuated/, 'the page it landed on prints no entry 16');
  assert.doesNotMatch(raw, /Fracture toughness/, 'the next entry must not bleed in');
});

test('a marker citing several works has the rest looked up with the one shown', () => {
  const known = new Map([
    ['r119', { uuid: 'r119' }],
    ['r120', { uuid: 'r120', resolved_status: 'ok' }],
    ['r121', { uuid: 'r121', resolved_status: null }],
    ['r122', { uuid: 'r122' }],
  ]);
  const underWay = new Set(['r122']);
  // Shown: 119. Already resolved: 120. Being asked for: 122. A PDF-only link has no row.
  assert.deepEqual(stillToLookUp(['r119', 'r120', 'r121', 'r122', 'pdf:cite.x'], 'r119', known, underWay), ['r121']);
  assert.deepEqual(stillToLookUp(['r76', 'r77'], 'r76', new Map(), new Set()), ['r77']);
});

// The analyzer's citations are markers, whole. These are from a real
// two-column paper: "Matsuda et al. | 2007" and "Rendel and Ostermann |
// 2010" each break over a line, and each is one citation with two boxes.
const line = (page, x, y, w) => ({ page, x, y, w, h: 0.0141 });
const marker = (uuids, label, ...boxes) => ({ reference_uuids: uuids, label, inferred: false, boxes });
const noLinks = { getPage: async () => ({ getAnnotations: async () => [], getViewport: () => ({ width: 100, height: 100 }) }) };

test("a marker broken over a line is one citation: one target, a box for each line", async () => {
  const analysis = {
    references: [],
    citations: [marker(['matsuda2007'], 'Matsuda et al. 2007', line(2, 0.7914, 0.137, 0.1175), line(2, 0.0943, 0.1536, 0.0381))],
    links: [],
  };

  const { citations } = await pageOverlays(noLinks, 2, analysis);

  assert.equal(citations.length, 1);
  const [citation] = citations;
  assert.deepEqual(citation.referenceUuids, ['matsuda2007']);
  assert.deepEqual(citation.boxes, [
    { x: 0.7914, y: 0.137, w: 0.1175, h: 0.0141 },
    { x: 0.0943, y: 0.1536, w: 0.0381, h: 0.0141 },
  ]);
  // Its button is on the first piece, not a rectangle around both lines.
  assert.deepEqual([citation.x, citation.y, citation.w, citation.h], [0.7914, 0.137, 0.1175, 0.0141]);
  assert.ok(citationHolds(citation, 0.85, 0.144), 'the end of the first line');
  assert.ok(citationHolds(citation, 0.11, 0.16), 'the start of the next');
  assert.ok(!citationHolds(citation, 0.5, 0.144), 'the words before it on the first line');
  assert.ok(!citationHolds(citation, 0.5, 0.16), 'the words after it on the next');
});

test('citations are drawn as the analyzer found them, never joined or split by where they sit', async () => {
  const analysis = {
    references: [],
    citations: [
      // "… Rendel and Ostermann | 2010; Wang et al. 2013": the second marker
      // starts on the line where the first one ends.
      marker(['rendel2010'], 'Rendel and Ostermann 2010', line(24, 0.8092, 0.2864, 0.0965), line(24, 0.0943, 0.303, 0.1418)),
      marker(['wang2013'], 'Wang et al. 2013', line(24, 0.2464, 0.303, 0.1438)),
      // "[1][2]": two markers whose boxes touch, each its own.
      marker(['r1'], '[1]', line(24, 0.5, 0.5, 0.02)),
      marker(['r2'], '[2]', line(24, 0.52, 0.5, 0.02)),
    ],
    links: [],
  };

  const { citations } = await pageOverlays(noLinks, 24, analysis);

  assert.deepEqual(citations.map((c) => [c.label, c.referenceUuids, c.boxes.length]), [
    ['Rendel and Ostermann 2010', ['rendel2010'], 2],
    ['Wang et al. 2013', ['wang2013'], 1],
    ['[1]', ['r1'], 1],
    ['[2]', ['r2'], 1],
  ]);
});

test('a marker broken over a page shows its piece on each page, both opening the same works', async () => {
  const analysis = {
    references: [],
    citations: [marker(['a', 'b'], '[3, 4]', line(4, 0.85, 0.95, 0.05), line(5, 0.1, 0.08, 0.03))],
    links: [],
  };

  const [left, right] = await Promise.all([4, 5].map((page) => pageOverlays(noLinks, page, analysis)));

  assert.deepEqual(left.citations.map((c) => [c.referenceUuids, c.boxes]), [[['a', 'b'], [{ x: 0.85, y: 0.95, w: 0.05, h: 0.0141 }]]]);
  assert.deepEqual(right.citations.map((c) => [c.referenceUuids, c.boxes]), [[['a', 'b'], [{ x: 0.1, y: 0.08, w: 0.03, h: 0.0141 }]]]);
  assert.deepEqual((await pageOverlays(noLinks, 6, analysis)).citations, []);
});

test("a PDF's link on the second line of a marker is that marker, not a second button", async () => {
  // hyperref links only the "2007" that starts the second line.
  const page = {
    getViewport: () => ({
      width: 100, height: 100, scale: 1, transform: [1, 0, 0, 1, 0, 0],
      convertToViewportPoint: (x, y) => [x, 100 - y],
    }),
    getAnnotations: async () => [{ subtype: 'Link', dest: 'cite.matsuda2007', rect: [10, 83.5, 13, 84.5] }],
    getTextContent: async () => ({ items: [] }),
  };
  const analysis = {
    references: [{ uuid: 'matsuda2007', index: 38, page: 30, y: 0.4 }],
    citations: [marker(['matsuda2007'], 'Matsuda et al. 2007', line(2, 0.7914, 0.137, 0.1175), line(2, 0.0943, 0.1536, 0.0381))],
    links: [],
  };

  const { citations } = await pageOverlays({ getPage: async () => page }, 2, analysis);

  assert.equal(citations.length, 1);
  assert.equal(citations[0].boxes.length, 2);
});

test('the places a work is cited are its markers, in the order the analysis read them', () => {
  const box = (page, x, y) => ({ page, x, y, w: 0.02, h: 0.01 });
  const analysis = {
    citations: [
      // Read in columns: the foot of the left one before the top of the right.
      { reference_uuids: ['a'], label: '[1]', inferred: false, boxes: [box(2, 0.1, 0.9)] },
      { reference_uuids: ['b'], label: '[2]', inferred: false, boxes: [box(2, 0.1, 0.5)] },
      { reference_uuids: ['b', 'a', 'c'], label: '[2, 1, 3]', inferred: true, boxes: [box(2, 0.6, 0.1)] },
      // Broken over a line, and over a page: the place is where it begins.
      { reference_uuids: ['a'], label: 'Vaswani et al. 2017', inferred: false, boxes: [box(3, 0.8, 0.95), box(4, 0.1, 0.05)] },
    ],
  };
  assert.deepEqual(citationOccurrences(analysis, 'a'), [
    { page: 2, boxes: [{ x: 0.1, y: 0.9, w: 0.02, h: 0.01 }], label: '[1]', exact: true },
    { page: 2, boxes: [{ x: 0.6, y: 0.1, w: 0.02, h: 0.01 }], label: '[2, 1, 3]', exact: false },
    { page: 3, boxes: [{ x: 0.8, y: 0.95, w: 0.02, h: 0.01 }], label: 'Vaswani et al. 2017', exact: true },
  ]);
  assert.deepEqual(citationOccurrences(analysis, 'c').map((place) => place.label), ['[2, 1, 3]']);
  assert.deepEqual(citationOccurrences(analysis, 'z'), []);
  assert.deepEqual(citationOccurrences(null, 'a'), []);
});

test('the marker clicked is found among the places, and put in at its page when the analysis missed it', () => {
  const place = (page, y) => ({ page, boxes: [{ x: 0.1, y, w: 0.02, h: 0.01 }], label: '[1]', exact: true });
  const places = [place(1, 0.2), place(3, 0.4), place(5, 0.1)];
  // The PDF's link box is a little wider than the analyzer's.
  const clicked = { page: 3, boxes: [{ x: 0.095, y: 0.398, w: 0.03, h: 0.012 }], label: null, exact: true };
  assert.deepEqual(placeAmong(places, clicked), { places, at: 1 });

  const missed = { ...clicked, page: 4 };
  const found = placeAmong(places, missed);
  assert.equal(found.at, 2);
  assert.deepEqual(found.places, [places[0], places[1], missed, places[2]]);
  assert.equal(placeAmong(places, { ...clicked, page: 9 }).at, 3);
  assert.deepEqual(placeAmong([], clicked), { places: [clicked], at: 0 });
});

// A page of text for overTheFold: one item a line, at these baselines.
const foldLines = (ys, { x = 46, width = 394 } = {}) => ys.map((y) => ({ str: 'text', transform: [10, 0, 0, 10, x, y], width, height: 10 }));
const foldDoc = (pages, target = [{}, { name: 'XYZ' }, 46, 71]) => ({
  numPages: Object.keys(pages).length + 11,
  getDestination: async () => target,
  getPage: async (number) => ({
    getViewport: () => ({ width: 486, height: 720, scale: 1 }),
    getTextContent: async () => ({ items: pages[number] || [] }),
  }),
});

test('a destination under the last line of a page means the first line of the next', async () => {
  // hyperref's "theorem.4.9": set at the foot of page 12, the definition
  // heading page 13 under its running head.
  const doc = foldDoc({
    12: foldLines([652, 625, 613, 97, 85, 73]),
    13: foldLines([652, 625, 613, 599, 587]),
  });
  const spot = await overTheFold(doc, 'theorem.4.9', { page: 12, y: (720 - 71) / 720 });
  assert.equal(spot.page, 13);
  assert.ok(Math.abs(spot.y - (720 - 635) / 720) < 1e-9, 'the top of the first line under the running head');
});

test('a destination with its own line under it stays where it is', async () => {
  const doc = foldDoc({ 12: foldLines([652, 625, 613, 97, 85, 73]), 13: foldLines([652, 625, 613]) });
  const last = { page: 12, y: (720 - 84) / 720 };
  assert.equal(await overTheFold(doc, 'theorem.4.8', last), last, 'the last line of the page is its own');
  const middle = { page: 12, y: (720 - 630) / 720 };
  assert.equal(await overTheFold(doc, 'theorem.4.7', middle), middle);
});

test('a page number at the foot does not hold a destination on its page', async () => {
  const doc = foldDoc({
    12: [...foldLines([652, 625, 613, 97, 85]), ...foldLines([40], { x: 240, width: 8 })],
    13: foldLines([640, 628, 616]),
  });
  const spot = await overTheFold(doc, 'theorem.4.9', { page: 12, y: (720 - 83) / 720 });
  assert.equal(spot.page, 13);
  assert.ok(Math.abs(spot.y - (720 - 650) / 720) < 1e-9, 'no running head: the first line');
});

test('a destination under a column that is not the last stays on its page', async () => {
  const left = foldLines([652, 640, 628, 97, 85, 73], { x: 46, width: 190 });
  const right = foldLines([652, 640, 628, 97, 85, 73], { x: 250, width: 190 });
  const doc = foldDoc({ 12: [...left, ...right], 13: foldLines([652, 625, 613]) });
  const spot = { page: 12, y: (720 - 71) / 720 };
  assert.equal(await overTheFold(doc, 'theorem.4.9', spot), spot);
  const lastColumn = foldDoc({ 12: [...left, ...right], 13: foldLines([640, 628, 616]) }, [{}, { name: 'XYZ' }, 250, 71]);
  assert.equal((await overTheFold(lastColumn, 'theorem.4.9', spot)).page, 13);
});

test("a term's pieces on one line are one box, and a term over two lines is a box a line", async () => {
  const { lineBoxes } = await import('./references.js');
  // "𝜏" and its subscript "𝑃", set a little lower and smaller.
  const [one, ...more] = lineBoxes([{ x: 0.3, y: 0.5, w: 0.01, h: 0.012 }, { x: 0.31, y: 0.506, w: 0.008, h: 0.008 }]);
  assert.equal(more.length, 0);
  assert.deepEqual(Object.values(one).map((n) => Math.round(n * 1000)), [300, 500, 18, 14]);
  // "typing" at a line's end and "context" at the next one's start.
  assert.equal(lineBoxes([{ x: 0.8, y: 0.5, w: 0.1, h: 0.012 }, { x: 0.1, y: 0.515, w: 0.1, h: 0.012 }]).length, 2);
});
