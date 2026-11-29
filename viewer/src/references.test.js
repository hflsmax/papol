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
