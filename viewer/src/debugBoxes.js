/**
 * What debug mode draws (DebugLayer.jsx): everything the analyzer read on
 * a paper, as marks on its pages. A thing found (a figure, a rule, a
 * heading, a reference) is a box in its kind's colour; a link to it (a
 * mention in the text, a citation) is a patch of the same colour, and
 * names what it leads to. Pure, so it is tested apart from the page.
 */

// The kinds, in the order the legend lists them. `links` is what a link to
// one is called there.
export const DEBUG_KINDS = [
  { id: 'figure', name: 'Figures', color: '#1a9850', links: 'links' },
  { id: 'table', name: 'Tables', color: '#0097a7', links: 'links' },
  { id: 'algorithm', name: 'Algorithms and code', color: '#8d6e63', links: 'links' },
  { id: 'rule', name: 'Rules', color: '#d81b60', links: 'mentions' },
  { id: 'statement', name: 'Statements', color: '#7b3ff2', links: 'mentions' },
  { id: 'section', name: 'Section headings', color: '#1e6fd9', links: 'links' },
  { id: 'heading', name: 'Outline headings', color: '#00838f', links: null },
  { id: 'footnote', name: 'Footnotes', color: '#6d6d6d', links: 'markers' },
  { id: 'reference', name: 'References', color: '#ef6c00', links: 'citations' },
];

// The analysis's kinds, by the kind drawn. Anything else it finds that
// opens a statement (a proposition, a corollary) is drawn as one.
const KIND_OF = { figure: 'figure', box: 'figure', table: 'table', algorithm: 'algorithm', listing: 'algorithm', rule: 'rule', section: 'section', footnote: 'footnote' };
const kindOf = (float) => KIND_OF[float.kind] || 'statement';

// What a float is called on its tab: short, since a page of rules has many.
const SHORT = { figure: 'Fig.', box: 'Box', table: 'Table', algorithm: 'Alg.', listing: 'Listing', section: '§', footnote: 'fn' };
function nameOf(float) {
  if (float.kind === 'section') return `§${float.label}`;
  return SHORT[float.kind] ? `${SHORT[float.kind]} ${float.label}` : String(float.label ?? float.kind);
}

const whole = ({ x, y, w, h }) => [x, y, w, h].every(Number.isFinite) && w > 0 && h > 0;
const boxOf = ({ x, y, w, h }) => ({ x, y, w, h });

const read = new WeakMap();

/**
 * The marks of a whole paper: { byPage: Map(page → marks), counts: { kind:
 * { found, links } } }. `analysis` is the viewer's (paperReading.js,
 * viewerAnalysis), with the printed `headings` beside it where the paper
 * was read for them.
 *
 * A mark: { key, kind, role, x, y, w, h, tag, title, id, targets, to }.
 * `role` is 'found' (a box round the thing), 'whole' (a definition read
 * whole, round its opening line's box), 'link' (a place that leads to
 * one) or 'heading' (a line across the page where an outline heading
 * stands). `id` names a thing found and `targets` the things a link leads
 * to, so the two light up together; `to` are the targets' boxes on the
 * link's own page, which a line is drawn to. `guessed`: a citation whose
 * reference was read from its number alone.
 */
export function debugMarks(analysis) {
  if (!analysis) return EMPTY;
  const kept = read.get(analysis);
  if (kept) return kept;
  const byPage = new Map();
  const counts = Object.fromEntries(DEBUG_KINDS.map((kind) => [kind.id, { found: 0, links: 0 }]));
  const put = (page, mark) => {
    if (!byPage.has(page)) byPage.set(page, []);
    byPage.get(page).push({ ...mark, page, key: `${page}:${byPage.get(page).length}` });
  };

  const floats = new Map();
  for (const float of analysis.floats || []) {
    const kind = kindOf(float);
    counts[kind].found += 1;
    floats.set(float.uuid, float);
    if (!whole(float)) continue;
    const name = nameOf(float);
    const title = [float.kind, name, float.title].filter(Boolean).join(' · ');
    put(float.page, { kind, role: 'found', ...boxOf(float), tag: name, title, id: `f:${float.uuid}`, targets: [] });
    if (float.whole && whole(float.whole)) {
      put(float.page, { kind, role: 'whole', ...boxOf(float.whole), tag: null, title: `${title} · read whole`, id: `f:${float.uuid}`, targets: [] });
    }
  }

  const references = new Map();
  for (const reference of analysis.references || []) {
    counts.reference.found += 1;
    references.set(reference.uuid, reference);
    const name = `#${reference.index + 1}`;
    const title = ['reference', name, reference.raw].filter(Boolean).join(' · ');
    const boxes = (reference.boxes || []).filter(whole);
    boxes.forEach((box, at) => {
      put(box.page, { kind: 'reference', role: 'found', ...boxOf(box), tag: at === 0 ? name : null, title, id: `b:${reference.uuid}`, targets: [] });
    });
    // A reading kept from before an entry had a box says only where it
    // begins: a short stroke there.
    if (!boxes.length && reference.page != null && Number.isFinite(reference.y)) {
      put(reference.page, { kind: 'reference', role: 'heading', x: 0, y: reference.y, w: 1, h: 0, tag: name, title, id: `b:${reference.uuid}`, targets: [] });
    }
  }

  for (const link of analysis.links || []) {
    const float = floats.get(link.float_uuid);
    if (!float || !whole(link)) continue;
    const kind = kindOf(float);
    counts[kind].links += 1;
    const here = float.page === link.page;
    const name = nameOf(float);
    put(link.page, {
      kind, role: 'link', ...boxOf(link),
      tag: `→ ${name}${here ? '' : ` p.${float.page}`}`,
      title: `“${link.label ?? ''}” → ${float.kind} ${name}, page ${float.page}`,
      id: null, targets: [`f:${float.uuid}`],
      to: here && whole(float) ? [boxOf(float)] : [],
    });
  }

  for (const citation of analysis.citations || []) {
    const cited = (citation.reference_uuids || []).map((uuid) => references.get(uuid)).filter(Boolean);
    if (!cited.length) continue;
    counts.reference.links += 1;
    const names = cited.map((reference) => `#${reference.index + 1}`);
    const tag = `→ ${names.length > 3 ? `${names.slice(0, 3).join(' ')} +${names.length - 3}` : names.join(' ')}`;
    const pages = [...new Set(cited.map((reference) => reference.page).filter((page) => page != null))];
    const boxes = (citation.boxes || []).filter(whole);
    boxes.forEach((box, at) => {
      put(box.page, {
        kind: 'reference', role: 'link', ...boxOf(box),
        tag: at === 0 ? tag : null,
        title: `“${citation.label ?? ''}” → reference ${names.join(', ')}${pages.length ? `, page ${pages.join(', ')}` : ''}${citation.inferred ? ' (read from its number)' : ''}`,
        id: null, targets: cited.map((reference) => `b:${reference.uuid}`),
        to: at === 0 ? cited.flatMap((reference) => (reference.boxes || []).filter((b) => b.page === box.page && whole(b)).slice(0, 1).map(boxOf)) : [],
        guessed: Boolean(citation.inferred),
      });
    });
  }

  for (const heading of analysis.headings || []) {
    if (!Number.isFinite(heading.top) || heading.page == null) continue;
    counts.heading.found += 1;
    const name = [heading.number, heading.title].filter(Boolean).join(' ');
    put(heading.page, {
      kind: 'heading', role: 'heading', x: 0, y: heading.top, w: 1, h: 0,
      tag: `H${heading.level + 1} ${name}`, title: `outline heading, level ${heading.level + 1} · ${name}`, id: null, targets: [],
    });
  }

  const marks = { byPage, counts };
  read.set(analysis, marks);
  return marks;
}

const EMPTY = Object.freeze({ byPage: new Map(), counts: Object.fromEntries(DEBUG_KINDS.map((kind) => [kind.id, { found: 0, links: 0 }])) });

/** Whether a mark is one of those `hovered` is, leads to, or is led to by. */
export function litBy(mark, hovered) {
  if (!hovered) return false;
  if (mark.key === hovered.key) return true;
  const lit = hovered.id ? [hovered.id, ...hovered.targets] : hovered.targets;
  return (mark.id != null && lit.includes(mark.id)) || mark.targets.some((target) => lit.includes(target));
}

/**
 * The mark at a point of a page (fractions from its top-left corner): the
 * smallest that holds it, so a link inside a figure is reached before the
 * figure. A heading's line is held a little either side of it.
 */
export function markAt(marks, x, y, slack = 0.004) {
  let found = null;
  let least = Infinity;
  for (const mark of marks) {
    if (x < mark.x - slack || x > mark.x + mark.w + slack || y < mark.y - slack || y > mark.y + mark.h + slack) continue;
    // A line across the page is the last thing meant where a box is too.
    const area = mark.role === 'heading' ? 2 : mark.w * mark.h;
    if (area < least) { least = area; found = mark; }
  }
  return found;
}

/** Where a line from a link's box meets the nearest edge of its target's. */
export function lineTo(from, to) {
  const start = { x: from.x + from.w / 2, y: from.y + from.h / 2 };
  return {
    x1: start.x, y1: start.y,
    x2: Math.max(to.x, Math.min(to.x + to.w, start.x)),
    y2: Math.max(to.y, Math.min(to.y + to.h, start.y)),
  };
}
