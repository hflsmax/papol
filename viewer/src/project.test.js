import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  MEMBER_INKS, annotationDown, inMemberInk, marginLinesOf, memberInk, projectParam, readingDigView, sortAnnotations, visitingAnchors, visitingDigAt, visitingInk, whoMarked, withProject,
} from './project.js';
import { annotationViewerPath } from '../../shared/api/projects.js';

const ana = { uuid: '11111111-1111-4111-8111-111111111111', display_name: 'Ana' };
const ben = { uuid: '22222222-2222-4222-8222-222222222222', display_name: 'Ben' };

describe('the project in the URL', () => {
  it('is read when it is a uuid and ignored otherwise', () => {
    assert.equal(projectParam(`?pdf=abc&project=${ana.uuid.toUpperCase()}`), ana.uuid);
    assert.equal(projectParam('?pdf=abc'), null);
    assert.equal(projectParam('?project=nope'), null);
  });

  it('is put on and taken off a URL without touching the rest', () => {
    const on = withProject('http://papol.test/viewer/?pdf=abc&page=3', ana.uuid);
    assert.equal(on, `http://papol.test/viewer/?pdf=abc&page=3&project=${ana.uuid}`);
    assert.equal(withProject(on, null), 'http://papol.test/viewer/?pdf=abc&page=3');
  });
});

describe('what the project reads', () => {
  const read = {
    me: ana.uuid,
    annotations: [
      { uuid: 'a', kind: 'ink', user: ana, body: { color: '#d92b1f' } },
      { uuid: 'b', kind: 'anchor', user: ben, body: {} },
    ],
  };

  it('is sorted into mine and theirs, theirs marked', () => {
    const { mine, theirs } = sortAnnotations(read);
    assert.deepEqual(mine.map((a) => a.uuid), ['a']);
    assert.deepEqual(theirs.map((a) => [a.uuid, a.theirs, a.user.display_name]), [['b', true, 'Ben']]);
  });

  it('draws ink in its author\'s colour, the reader\'s own included', () => {
    assert.equal(inMemberInk({ color: '#d92b1f', user: ben }, ana).color, memberInk(ben));
    assert.equal(inMemberInk({ color: '#d92b1f' }, ana).color, memberInk(ana));
    assert.ok(MEMBER_INKS.includes(memberInk(ana)));
    // A stroke nobody is known for keeps its own colour.
    assert.equal(inMemberInk({ color: '#d92b1f' }, null).color, '#d92b1f');
  });

  it('names who marked the paper, the reader first and each once', () => {
    const who = whoMarked([{ user: ben }, { user: ben }, { user: ana }], ana);
    assert.deepEqual(who.map((u) => u.display_name), ['Ana', 'Ben']);
  });
});

describe('a link to a dig on an annotation', () => {
  it('opens the paper with the project on, at the annotation, with the dig', () => {
    assert.equal(annotationViewerPath('p', 'f1', { annotation: 'a', dig: 'd' }), '/viewer/?pdf=f1&project=p&annotation=a&dig=d');
    assert.equal(annotationViewerPath('p', 'f1'), '/viewer/?pdf=f1&project=p');
    assert.equal(annotationViewerPath('p', 'f1', { dig: 'd' }), '/viewer/?pdf=f1&project=p');
  });

  it('lands where the annotation sits, measured from the top of its page', () => {
    assert.equal(annotationDown({ anchor: { x: 0.2, y: 0.75 } }), 0.25);
    assert.ok(Math.abs(annotationDown({ points: [{ x: 0, y: 0.3 }, { x: 1, y: 0.4 }] }) - 0.6) < 1e-9);
    assert.equal(annotationDown({ frame: { x: 0.5, y: 0.1, w: 0.3, h: 0.2 } }), 0.1);
    assert.equal(annotationDown({}), 0.5);
  });
});

describe('the dig margin', () => {
  it('heads with the paper, then runs the dug annotations page by page, top to bottom', () => {
    const pin = { uuid: 'd', dig_count: 1 };
    const lines = marginLinesOf({
      paper: { sha256: 'f1', title: 'Attention' },
      paperDigs: pin,
      digs: { low: pin, high: pin, ink: pin, later: pin },
      anchors: [
        { uuid: 'low', page: 1, anchor: { x: 0.5, y: 0.2 } },
        { uuid: 'high', page: 1, anchor: { x: 0.5, y: 0.9 } },
        { uuid: 'bare', page: 1, anchor: { x: 0.5, y: 0.5 } },
      ],
      ink: [{ uuid: 'ink', page: 1, points: [{ x: 0, y: 0.5 }] }],
      clips: [{ uuid: 'later', page: 3, frame: { x: 0, y: 0.1, w: 0.2, h: 0.2 } }],
    });
    assert.deepEqual(lines.map((l) => [l.key, l.label]), [
      ['paper', 'Attention'], ['high', 'On page 1'], ['ink', 'On page 1'], ['low', 'On page 1'], ['later', 'On page 3'],
    ]);
  });

  it('holds nothing when nobody has dug', () => {
    assert.deepEqual(marginLinesOf({ paper: { sha256: 'f1' }, paperDigs: null, digs: {}, anchors: [{ uuid: 'n', page: 1, anchor: { x: 0, y: 0 } }] }), []);
  });

  it('gives a thing nobody has dug a line while the reader starts a dig on it', () => {
    const lines = marginLinesOf({ paper: { sha256: 'f1' }, paperDigs: null, digs: {}, anchors: [{ uuid: 'n', page: 2, anchor: { x: 0, y: 0.75 } }], writing: 'n' });
    assert.deepEqual(lines.map((l) => [l.key, l.page, l.down, l.pin]), [['n', 2, 0.25, {}]]);
  });
});

describe('the digs of a reading opened by link', () => {
  const dig = { uuid: 'd1', annotation_uuid: 'n1', owner: ana, text: 'Here', posts: [{ uuid: 'p1' }] };

  it('pins each on its mark and hands its card the dig whole, with no reader of its own', () => {
    const view = readingDigView([dig]);
    assert.equal(view.uuid, null);
    assert.equal(view.me, null);
    assert.equal(view.paperDigs, null);
    assert.deepEqual(view.digs.n1, { uuid: 'd1', dig_count: 1, post_count: 1, is_new: false, digs: [{ uuid: 'd1', owner: ana, is_new: false }] });
    assert.deepEqual(view.given.n1, { digs: [], discussion: dig });
    // The margin knows where it is, as it does a dig of the reader's own.
    assert.deepEqual(marginLinesOf({ paper: { sha256: 'f1' }, paperDigs: view.paperDigs, digs: view.digs, anchors: [{ uuid: 'n1', page: 2, anchor: { x: 0, y: 0.5 } }] }).map((l) => l.key), ['n1']);
  });

  it('is nothing when the sharer dug none of their marks', () => {
    assert.equal(readingDigView([]), null);
  });
});

describe("a friend's ink drawn for a visit", () => {
  const dig = (more = {}) => ({
    is_mine: false,
    subject: { annotation_uuid: 'm1', shows: { page: 4, x: 0.2, y: 0.35, w: 0.1, h: 0.02, ink: [{ points: [[0.2, 0.36], [0.3, 0.36]], color: '#d92b1f', width: 0.019, opacity: 0.25, shape: 'flat' }] } },
    ...more,
  });

  it("is the dig's strokes on their page, counted from the foot, and nobody's to change", () => {
    assert.deepEqual(visitingInk(dig()), [{
      uuid: 'visiting:m1:0', kind: 'ink', page: 4, group_uuid: 'visiting:m1',
      points: [{ x: 0.2, y: 0.64 }, { x: 0.3, y: 0.64 }],
      color: '#d92b1f', width: 0.019, opacity: 0.25, shape: 'flat', theirs: true, visiting: true,
    }]);
  });

  it('is nothing for my own dig, whose ink is on my pages, or a dig on no ink', () => {
    assert.deepEqual(visitingInk(dig({ is_mine: true })), []);
    assert.deepEqual(visitingInk({ is_mine: false, subject: { annotation_uuid: 'm1', shows: null } }), []);
    assert.deepEqual(visitingInk({ is_mine: false, subject: { kind: 'paper' } }), []);
    assert.deepEqual(visitingInk(null), []);
  });
});

describe("a friend's anchor stood for a visit", () => {
  const dig = (more = {}) => ({ is_mine: false, subject: { annotation_uuid: 'm2', page: 3, point: { x: 0.25, y: 0.3 }, shows: null }, ...more });

  it("is a pin at the dig's point, counted from the foot, and nobody's to change", () => {
    assert.deepEqual(visitingAnchors(dig()), [{ uuid: 'visiting:m2', kind: 'anchor', page: 3, anchor: { type: 'point', x: 0.25, y: 0.7 }, theirs: true, visiting: true }]);
  });

  it('is nothing for my own dig, or a dig at no anchor', () => {
    assert.deepEqual(visitingAnchors(dig({ is_mine: true })), []);
    assert.deepEqual(visitingAnchors({ is_mine: false, subject: { annotation_uuid: 'm1', page: 3, point: null } }), []);
    assert.deepEqual(visitingAnchors(null), []);
  });
});

describe("where a friend's dig stands open for a visit", () => {
  it('is at their anchor', () => {
    assert.deepEqual(visitingDigAt({ is_mine: false, subject: { annotation_uuid: 'm2', page: 3, point: { x: 0.25, y: 0.3 }, shows: null } }), { page: 3, x: 0.25, y: 0.3, under: 0, pin: true });
  });

  it('is under the left end of the lowest stroke of their ink', () => {
    const stroke = (y, from) => ({ points: [[from, y], [0.8, y]], width: 0.02 });
    const at = visitingDigAt({ is_mine: false, subject: { annotation_uuid: 'm1', page: 4, shows: { page: 4, ink: [stroke(0.3, 0.1), stroke(0.32, 0.2)] } } });
    assert.deepEqual(at, { page: 4, x: 0.2, y: 0.32, under: 0.01, pin: false });
  });

  it('is nowhere for my own dig, or a dig on neither', () => {
    assert.equal(visitingDigAt({ is_mine: true, subject: { annotation_uuid: 'm2', page: 3, point: { x: 0.25, y: 0.3 } } }), null);
    assert.equal(visitingDigAt({ is_mine: false, subject: { annotation_uuid: 'm3', page: 3, point: null, shows: { page: 3, x: 0, y: 0, w: 1, h: 1 } } }), null);
    assert.equal(visitingDigAt(null), null);
  });
});
