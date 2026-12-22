import { destinationHeight } from './sections.js';
import { findTextLinks, linkPieces, runningText } from './textLinks.js';
import { ruleName, sharedNames } from './sameNamedRules.js';
import { findTerms, termSpot } from './definedTerms.js';
import { glyphEdges } from './glyphEdges.js';
/**
 * What is clickable on a page: the citations, and the PDF's own links.
 *
 * Two sources, and they are not equals. Some PDFs — anything built by
 * LaTeX with hyperref, which is most of the last twenty years of arXiv —
 * already contain a link on every "[12]", pointing at the exact line of
 * the bibliography it means. That is the author's own answer, and it is
 * better than any analysis of the page could be. Where those links exist
 * they are used; where they do not, the boxes the analyzer found are.
 *
 * The link only says *where* it lands, never *what* it means, so the
 * matching runs the other way round from what one might expect: the
 * destination is resolved to a point on a page, and the reference printed
 * at that point is the one the link cites. That test needs no guesswork
 * about how the PDF names its anchors — a link that lands on a reference
 * is a citation of it, whatever it is called.
 *
 * The same pass yields everything else the author linked: "see Section 3.2",
 * "Figure 4", a URL in a footnote. Those are not citations and get no card
 * — they simply go where they say they go. They fall out of the same walk
 * over the annotations, so a page costs one look either way. An address
 * printed in the text that nobody linked is found in the text, as the
 * pdf.js viewer finds it.
 */

// What a paper states and numbers: "Def. 3.1" in the text is a link to one.
const STATEMENTS = new Set(['definition', 'theorem', 'lemma']);

// How near a link's destination has to land to a reference's first line to
// be that reference, as a fraction of page height. A destination is
// usually set a little above the line it points at, so this is generous
// downward and tight upward.
const ABOVE = 0.012;
const BELOW = 0.06;
// Two bibliography entries set side by side in different columns sit at the
// same height, so a destination's y cannot tell them apart. Entries this far
// apart across the page are in different columns.
const COLUMN_GAP = 0.15;
// A bibliography is set in reading order: down one column, then down the
// next. Walking a page's entries in printed order, y climbs steadily and then
// drops back towards the top where a column breaks. That fall is how the
// layout gives itself away without anyone measuring across the page.
const COLUMN_RESET = 0.02;
// Two printed entries whose numbers start this far apart across the page
// begin different columns. Entries within one column share a left edge to
// within a rounding error, so this only has to be wider than that.
const COLUMN_SPLIT = 0.05;
// How far left of its entry numbers a column still reaches. Only enough to
// forgive the rounding: a hanging indent sets continuation lines to the
// right, never the left, and reaching any further picks up the tail of the
// column alongside.
const COLUMN_EDGE = 0.005;
// Blank space this wide within one printed line is a gutter, not a word
// space. It catches the column alongside even where that column numbers no
// entry of its own — the tail of a long reference carried over, which the
// entry annotations cannot see.
const COLUMN_GUTTER = 0.02;
// hyperref raises a destination slightly above the bibliography line so a
// jump does not pin the text flush to the window edge. Matching the nearest
// line mistakes a tightly spaced next entry for the preceding one. This is
// the typical raised-link distance on a letter-sized page (about 5.5pt).
const EXPECTED_DROP = 0.007;
// hyperref sets a `cite.*` destination a whole line above the entry it names,
// which is the baseline of the line before: the tail of the entry above. An
// entry's own first line is at least this far under its destination, in points.
const RAISED = 2;
// How much further right than an entry's first line its other lines are set,
// in points, where a bibliography hangs its entries: more than a rounding
// error, and never as far as the column alongside.
const HANG = 2;
// How many lines around an entry say whether the bibliography hangs them.
const HANG_WINDOW = 12;

/**
 * Citations on one page: [{ referenceUuid, referenceUuids, label, x, y, w,
 * h, boxes, exact }]. `boxes` are where it is printed on this page, one a
 * line, in fractions of the page from its top-left corner; `x`, `y`, `w`,
 * `h` are the first of them, where its button sits.
 *
 * `analysis` is what the backend returned; `doc` and `pageNumber` are the
 * open PDF. Returns the analyzer's boxes when the PDF offers nothing
 * better. `terms` are the terms the reader defined (definedTerms.js): each
 * is a link to its definition wherever it is printed and nothing else is.
 */
export async function pageOverlays(doc, pageNumber, analysis, terms = []) {
  const references = (analysis?.references || []).filter(
    (r) => r.page != null && r.y != null
  );

  // Read before the annotations, which are matched against these: an
  // analyzed citation names the entries its marker means. It is one marker
  // whole, as the analyzer found it — every work it names, every line it
  // is printed on — so it is taken as it comes: the pieces on this page.
  const analyzed = (analysis?.citations || []).flatMap((c) => {
    const boxes = c.boxes
      .filter((box) => box.page === pageNumber)
      .map(({ x, y, w, h }) => ({ x, y, w, h }));
    if (!boxes.length) return [];
    return [{
      referenceUuid: c.reference_uuids[0],
      referenceUuids: c.reference_uuids,
      label: c.label,
      ...boxes[0],
      boxes,
      exact: !c.inferred,
    }];
  });

  let annotated = { citations: [], links: [] };
  try {
    annotated = await fromAnnotations(doc, pageNumber, references, analyzed);
  } catch {
    // A PDF with unreadable annotations still has the analyzer's boxes.
    annotated = { citations: [], links: [] };
  }

  const fromAnalyzer = analyzed;

  // A link names the float it goes to; the float is where it lands, as a
  // box the viewer brings into view. A section is where it begins: its
  // heading, across its column, goes to the top of the window
  // (floatView.js, sectionView).
  const floats = new Map((analysis?.floats || []).map((float) => [float.uuid, float]));
  // A section's box is its heading across the column it begins in.
  // A statement's is the line it opens on, or the whole of it where the
  // analyzer read a definition whole.
  const spotOf = (float) => ({ page: float.page, y: float.y, kind: float.kind, box: (STATEMENTS.has(float.kind) && float.whole) || { x: float.x, y: float.y, w: float.w, h: float.h } });
  // A name more than one rule goes by shows each of them (sameNamedRules.js),
  // unless the mention is printed in the colour of one alone: then it is
  // that one's, and only that one shows.
  const shared = sharedNames(analysis?.floats || []);
  const analyzedLinks = (analysis?.links || [])
    .filter((link) => link.page === pageNumber && floats.has(link.float_uuid))
    .map((link) => {
      const float = floats.get(link.float_uuid);
      const named = float.kind === 'rule' && !link.by_colour ? shared.get(ruleName(float.label)) : null;
      const spot = spotOf(float);
      return {
        kind: float.kind,
        label: link.label,
        // A statement is named by its head ("Proposition 3.2"), which a
        // mention may shorten ("Prop. 3.2") and its kind does not say.
        ...(STATEMENTS.has(float.kind) ? { name: float.label } : {}),
        x: link.x,
        y: link.y,
        w: link.w,
        h: link.h,
        spot,
        ...(named ? { named: named.map((f) => (f === float ? spot : spotOf(f))) } : {}),
      };
    });

  // A single PDF link is sometimes emitted as several adjacent annotation
  // rectangles (one per text run). Those fragments are put back together so
  // the printed citation is one clickable target rather than a row of tiny,
  // independent buttons.
  // The analyzer's reading comes first: it knows a whole marker ("66–73",
  // "76,77", "Fig. 3b") where a publisher links only its first number. The
  // PDF's own links fill in where the analyzer found nothing.
  const fromPdf = consolidateCitations(annotated.citations);
  const citations = [...fromAnalyzer, ...fromPdf.filter((pdf) => !fromAnalyzer.some((known) => overlaps(known, pdf)))];
  const pdfLinks = annotated.links.filter((pdf) => ![...analyzedLinks, ...fromAnalyzer].some((known) => overlaps(known, pdf)));
  const links = [...analyzedLinks, ...pdfLinks];
  // Only where nothing else is: a linked address stays the author's link,
  // and a citation keeps its card.
  try {
    const printed = await textLinks(doc, pageNumber);
    links.push(...printed.filter((link) => ![...links, ...citations].some((known) => overlaps(known, link))));
  } catch {
    // The page's text is a bonus, never a reason to lose its other links.
  }
  if (terms.length) {
    try {
      const defined = await termLinks(doc, pageNumber, terms);
      links.push(...defined.filter((link) => ![...links, ...citations].some((known) => overlaps(known, link))));
    } catch {
      // As above.
    }
  }
  return { citations, links };
}

// Where characters [start, end) of a text item sit, in fractions of the
// page from its top-left corner. Each character is where the item's font
// family puts it (glyphEdges.js); where text cannot be measured, the
// item's width is shared out evenly between its characters.
export function itemBox(item, viewport, start, end, family = null) {
  const transform = multiply(viewport.transform, item.transform);
  const height = Math.max(1, Math.hypot(transform[2], transform[3]));
  const fullWidth = Math.max(1, item.width * viewport.scale);
  const edges = glyphEdges(item, family);
  const left = edges ? edges[start] : start / item.str.length;
  const right = edges ? edges[end] : end / item.str.length;
  return {
    x: (transform[4] + fullWidth * left) / viewport.width,
    y: (transform[5] - height) / viewport.height,
    w: Math.max(3, fullWidth * (right - left)) / viewport.width,
    h: height / viewport.height,
  };
}

/** The font a page's text layer sets an item in, by pdf.js's reading of its styles. */
export const itemFamily = (styles, item) => styles?.[item?.fontName]?.fontFamily || null;

/** Addresses printed on a page, as links: a box for each line one covers. */
async function textLinks(doc, pageNumber) {
  const page = await doc.getPage(pageNumber);
  const viewport = page.getViewport({ scale: 1 });
  const { items = [], styles } = await page.getTextContent();
  const { text, from } = runningText(items);
  return findTextLinks(text).flatMap(({ href, index, length }) => (
    linkPieces(from, index, length)
      .filter((piece) => Array.isArray(items[piece.itemIndex].transform))
      .map((piece) => ({ href, ...itemBox(items[piece.itemIndex], viewport, piece.start, piece.end, itemFamily(styles, items[piece.itemIndex])) }))
  ));
}

/**
 * The terms the reader defined, where this page prints them: a box for each
 * piece of text one covers, every piece of one term sharing its spot. The
 * definition's own words are not a link to themselves.
 */
async function termLinks(doc, pageNumber, terms) {
  const page = await doc.getPage(pageNumber);
  const viewport = page.getViewport({ scale: 1 });
  const { items = [], styles } = await page.getTextContent();
  const { text, from } = runningText(items);
  const spots = new Map();
  const spotOf = (term) => {
    if (!spots.has(term)) spots.set(term, termSpot(term));
    return spots.get(term);
  };
  const inside = (box, outer) => {
    const x = box.x + box.w / 2, y = box.y + box.h / 2;
    return x >= outer.x && x <= outer.x + outer.w && y >= outer.y && y <= outer.y + outer.h;
  };
  return findTerms(text, terms).flatMap(({ term, index, length }) => (
    lineBoxes(linkPieces(from, index, length)
      .filter((piece) => Array.isArray(items[piece.itemIndex].transform))
      .map((piece) => itemBox(items[piece.itemIndex], viewport, piece.start, piece.end, itemFamily(styles, items[piece.itemIndex]))))
      .map((box) => ({ kind: 'term', label: term.term, defined: term.label, spot: spotOf(term), ...box }))
      .filter((link) => !(term.page === pageNumber && inside(link, term.box)))
  ));
}

/**
 * One printing of a term as a box a line: a paper sets a symbol's letters
 * as pieces of their own ("𝜏" and its subscript "𝑃"), and the pieces on one
 * line are one thing to point at. Pieces are of a line when they share
 * some of its height.
 */
export function lineBoxes(boxes) {
  const lines = [];
  for (const box of boxes) {
    const line = lines[lines.length - 1];
    if (line && Math.min(line.y + line.h, box.y + box.h) - Math.max(line.y, box.y) > 0) {
      const x = Math.min(line.x, box.x), y = Math.min(line.y, box.y);
      line.w = Math.max(line.x + line.w, box.x + box.w) - x;
      line.h = Math.max(line.y + line.h, box.y + box.h) - y;
      line.x = x;
      line.y = y;
    } else lines.push({ ...box });
  }
  return lines;
}

/**
 * A PDF's own links say nothing of which marker they belong to: one link
 * can arrive as several annotation rectangles, and a publisher can link each
 * number of a range on its own. Those that touch on one line are taken for
 * one printed marker, and every work they lead to is kept for the card's
 * range controls. (The analyzer's citations need none of this: each already
 * is one marker, whole.)
 */
export function consolidateCitations(citations) {
  const ordered = [...citations].sort((a, b) => a.y - b.y || a.x - b.x);
  const groups = [];

  for (const citation of ordered) {
    const right = citation.x + citation.w;
    const group = groups.find((candidate) => {
      const sameLine = Math.abs(candidate.y - citation.y) <= Math.min(candidate.h, citation.h) * 0.35;
      const horizontalGap = Math.max(candidate.x, citation.x) - Math.min(candidate.x + candidate.w, right);
      return sameLine && horizontalGap <= 0.0005;
    });

    if (!group) {
      groups.push({
        ...citation,
        referenceUuids: [citation.referenceUuid],
      });
      continue;
    }

    const bottom = Math.max(group.y + group.h, citation.y + citation.h);
    const groupRight = Math.max(group.x + group.w, right);
    group.x = Math.min(group.x, citation.x);
    group.y = Math.min(group.y, citation.y);
    group.w = groupRight - group.x;
    group.h = bottom - group.y;
    group.exact = group.exact && citation.exact;
    if (!group.referenceUuids.includes(citation.referenceUuid)) {
      group.referenceUuids.push(citation.referenceUuid);
    }
  }

  return groups.map((group) => ({ ...group, boxes: [{ x: group.x, y: group.y, w: group.w, h: group.h }] }));
}

/** Whether a point, as fractions of the page, falls on any printed piece of a citation,
 *  or within `reach` (`{ x, y }`, fractions too) of one. */
export function citationHolds(citation, x, y, reach = null) {
  const rx = reach?.x || 0;
  const ry = reach?.y || 0;
  return piecesOf(citation).some((box) => (
    x >= box.x - rx && x <= box.x + box.w + rx && y >= box.y - ry && y <= box.y + box.h + ry
  ));
}

const piecesOf = (box) => box.boxes || [box];

function multiply(a, b) {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}

// Whether two boxes share any area. A citation printed over two lines
// counts by its pieces, never by a rectangle around both.
function overlaps(a, b) {
  return piecesOf(a).some((p) => piecesOf(b).some((q) => {
    const left = Math.max(p.x, q.x);
    const top = Math.max(p.y, q.y);
    const right = Math.min(p.x + p.w, q.x + q.w);
    const bottom = Math.min(p.y + p.h, q.y + q.h);
    return right > left && bottom > top;
  }));
}

/**
 * One walk over a page's link annotations, sorting each into what it is:
 * a citation of a reference, a place in the document, or somewhere on the
 * web.
 */
async function fromAnnotations(doc, pageNumber, references, analyzed = []) {
  const page = await doc.getPage(pageNumber);
  const annotations = await page.getAnnotations({ intent: 'display' });
  const links = annotations.filter(
    (a) => a.subtype === 'Link' && (a.url || a.dest)
  );
  if (!links.length) return { citations: [], links: [] };

  const viewport = page.getViewport({ scale: 1 });
  const citations = [];
  const elsewhere = [];

  for (const link of links) {
    const box = rectToFractions(link.rect, viewport);
    if (!box) continue;

    // With no analyzed references there is nothing to match the destination
    // against. A hyperref `cite.*` name already tells us this is a citation,
    // so make its card clickable immediately instead of resolving a trip to
    // the bibliography first. Large papers can have hundreds of these.
    if (!references.length && isNamedCitation(link.dest)) {
      citations.push(namedCitation(link.dest, box));
      continue;
    }

    // The analyzer read both the marker and the bibliography, so where it
    // has already labelled this very spot it knows which entry "[20]" means.
    // That is a reading of the document; a link destination is only a place
    // on a page, and a columned bibliography puts several entries at the
    // same height. Prefer the reading, and keep the PDF's own box, which is
    // the part these annotations are reliably good at.
    const labelled = analyzed.find(
      (candidate) => candidate.referenceUuid && overlaps(candidate, box)
    );
    if (labelled) {
      citations.push({
        referenceUuid: labelled.referenceUuid,
        label: labelled.label,
        ...box,
        exact: true,
      });
      continue;
    }

    const spot = link.dest ? await destinationSpot(doc, link.dest) : null;
    // A destination named after the entry's printed number says which entry
    // it is outright. Trust it only when it lands on the page that entry is
    // printed on, so a document whose "c12" means something else entirely
    // cannot quietly claim a reference.
    const numbered = numberedReference(references, link.dest, spot);
    if (numbered) {
      citations.push({ referenceUuid: numbered.uuid, label: null, ...box, exact: true });
      continue;
    }
    // hyperref's own name for an entry says exactly which is meant, and the
    // entry is printed under it. Where it lands says less: the reading can
    // miss an entry (one labelled "[Intentional Programming]", say), and the
    // nearest entry it did read is then the next one down, a different work.
    // So the entry is read where the destination is, and it is the analyzed
    // reference that prints the same words, or one the reading does not have.
    const under = references.length && HYPERREF.test(link.dest) ? await entryUnder(doc, link.dest) : null;
    if (under) {
      const same = referencePrinting(references, under);
      citations.push(same
        ? { referenceUuid: same.uuid, label: null, ...box, exact: true }
        : namedCitation(link.dest, box));
      continue;
    }
    const reference = spot && references.length ? referenceAt(references, spot) : null;
    if (reference) {
      citations.push({ referenceUuid: reference.uuid, label: null, ...box, exact: true });
      continue;
    }
    // LaTeX/hyperref gives bibliography jumps stable names even before
    // Papol's reference analysis has finished (and even when no analyzer is
    // configured). Do not let those temporarily behave like ordinary
    // cross-references: clicking a citation should always open the reference
    // card, never whisk the user to the bibliography. The card can replace
    // this placeholder with analyzed details as soon as they arrive.
    if (isNamedCitation(link.dest)) {
      citations.push(namedCitation(link.dest, box));
      continue;
    }
    if (link.url) {
      const href = safeHref(link.url);
      if (href) elsewhere.push({ href, ...box });
      continue;
    }
    if (spot) elsewhere.push({ spot: await overTheFold(doc, link.dest, spot), ...box });
  }

  return { citations, links: elsewhere };
}

// hyperref names a bibliography destination after the entry's key.
const HYPERREF = /^cite\./i;

const entriesRead = new WeakMap();
/** The entry printed under a named destination, read once a document. */
function entryUnder(doc, dest) {
  let read = entriesRead.get(doc);
  if (!read) entriesRead.set(doc, read = new Map());
  if (!read.has(dest)) read.set(dest, readNamedReference(doc, dest).catch(() => null));
  return read.get(dest);
}

// What two readings of one entry agree on, however each broke its lines:
// its letters and digits.
const lettersOf = (text) => String(text ?? '').normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
// How much of an entry's opening has to be the same: its first authors and
// year, which no two entries of a bibliography share.
const SAME_OPENING = 40;

/** The analyzed reference that prints these words, if the reading has it. */
export function referencePrinting(references, printed) {
  const words = lettersOf(printed);
  if (words.length < 12) return null;
  return references.find((reference) => {
    const raw = lettersOf(reference.raw);
    const length = Math.min(SAME_OPENING, words.length, raw.length);
    return length >= 12 && raw.slice(0, length) === words.slice(0, length);
  }) ?? null;
}

// Publishers name a bibliography destination after the entry's printed
// number: Elsevier writes "bib0020", REVTeX "c20", hyperref "cite.20". That
// number is the document's own answer about which entry is meant, and unlike
// a landing position it cannot be confused by a columned bibliography.
const NUMBERED_DEST = /^(?:bib|c|cite\.)0*(\d{1,3})$/i;

// What a numbered entry opens with: "[24]", or "24." — and not the "2013."
// of a year or the "10." of a DOI that a line of an entry can begin with.
const ENTRY_NUMBER = /^\s*(?:\[\d+\]|\d{1,3}\.(?!\d))/;
// A label in place of a number: bracketed, short, and first on the line.
const ENTRY_LABEL = /^\s*\[[^\]]{1,40}\]\s+/;
// The longest entry read, in lines: a paper with six authors and a long
// venue runs to nine or ten in a narrow column.
const ENTRY_LINES = 14;

/** The printed entry number a destination names, when it names one. */
export function destinationNumber(dest) {
  const match = typeof dest === 'string' ? dest.match(NUMBERED_DEST) : null;
  return match ? Number(match[1]) : null;
}

/** The reference a numbered destination names, when it lands where it should. */
function numberedReference(references, dest, spot) {
  const number = destinationNumber(dest);
  if (!number) return null;
  const reference = references.find((candidate) => candidate.index === number - 1);
  if (!reference || !spot) return null;
  return reference.page === spot.page ? reference : null;
}

function citationDestinationKey(dest) {
  if (typeof dest !== 'string') return null;
  if (/^cite\./i.test(dest)) return dest.replace(/^cite\./i, '');
  // Elsevier's "bib0020" is a citation destination as much as "cite.20" is;
  // without this it would read as an ordinary jump to the bibliography.
  if (/^bib\d+$/i.test(dest)) return String(destinationNumber(dest));

  // Springer Nature PDFs exported from InDesign use the bibliography entry
  // itself as the destination name. Their in-text markers are bare
  // superscript numbers, so treating these as ordinary document links also
  // means selection cleanup cannot tell the citation number from prose.
  // Strip the invisible layout characters before recognizing the leading
  // bibliography number (for example, "...indd:\uFEFF1.\uFEFF\tRus, D. ...").
  const printable = dest.replace(/[\uFEFF\u200B-\u200D]/g, '');
  const springer = printable.match(/^springernature_.*\.indd:\s*(\d{1,3})\./i);
  return springer?.[1] || null;
}

function isNamedCitation(dest) {
  return citationDestinationKey(dest) != null;
}

function namedCitation(dest, box) {
  const key = citationDestinationKey(dest);
  return {
    referenceUuid: `pdf:${dest}`,
    label: null,
    reference: {
      uuid: `pdf:${dest}`,
      key,
      dest,
      raw: null,
      resolved_status: 'reading',
    },
    ...box,
    exact: true,
  };
}

/**
 * One page's text as printed lines, alongside every numbered entry it sets.
 *
 * The entry annotations are collected here because they are the only thing on the
 * page that says where its columns are: "[24]" at the head of an item, and
 * the x it was set at.
 */
async function printedLines(page) {
  const content = await page.getTextContent();
  const width = page.getViewport({ scale: 1 })?.width || 0;
  const lines = [];
  const printed = [];
  for (const item of content.items || []) {
    const y = item?.transform?.[5];
    const x = item?.transform?.[4];
    if (typeof y !== 'number' || typeof x !== 'number' || !item.str) continue;
    const entry = /^\s*\[(\d{1,3})\]/.exec(item.str);
    if (entry) printed.push({ number: Number(entry[1]), x, y });
    let line = lines.find((candidate) => Math.abs(candidate.y - y) < 1.5);
    if (!line) {
      line = { y, items: [] };
      lines.push(line);
    }
    line.items.push({ x, w: item.width || 0, text: item.str });
  }
  lines.sort((a, b) => b.y - a.y);
  return { lines, printed, width };
}

/**
 * Read the printed bibliography entry behind a named PDF citation.
 *
 * This is the no-server fallback used while reference analysis is absent.
 * Text is grouped into its printed lines, then collected from the entry the
 * destination names until the next entry begins.
 *
 * Which entry that is comes from the destination's *name* wherever it has
 * one, not from where it lands. A columned bibliography gives every y to two
 * entries at once, and a publisher is free to raise a destination well clear
 * of the line it points at — Elsevier's "bib0027" is set some twenty points
 * above entry [27], which is nearer entry [26] and nearer still to [19] in
 * the column alongside. Landing position cannot tell those apart. The number
 * printed on the page can, and the destination is carrying it.
 */
export async function readNamedReference(doc, dest) {
  if (!isNamedCitation(dest)) return null;
  const target = await doc.getDestination(dest);
  if (!Array.isArray(target) || !target.length) return null;
  const pageIndex = await doc.getPageIndex(target[0]);
  const page = await doc.getPage(pageIndex + 1);
  const targetY = destinationHeight(target);
  if (targetY == null) return null;

  const number = destinationNumber(dest);
  let { lines, printed, width } = await printedLines(page);
  let named = number == null
    ? null
    : printed.find((entry) => entry.number === number);
  // A destination set right at a page break points at the seam: Elsevier's
  // "bib0016" lands at the foot of page 9, and entry [16] is the first thing
  // printed on page 10. The number says which entry is meant, so follow it
  // over the fold rather than reading whatever the annotation happened to land on.
  if (number != null && !named && pageIndex + 2 <= (doc.numPages || 0)) {
    const overleaf = await printedLines(await doc.getPage(pageIndex + 2));
    const found = overleaf.printed.find((entry) => entry.number === number);
    if (found) {
      ({ lines, printed, width } = overleaf);
      named = found;
    }
  }

  // A bibliography is usually set in columns, and two entries side by side
  // share every y a line of either one has. Grouping by height alone splices
  // the neighbouring column's words into the entry being read. Keep only the
  // column the entry starts in — measured from where the page set its own
  // entry numbers, so a column runs to wherever the next one begins and no
  // further, and a single-column page keeps its full measure.
  const edges = [...new Set(printed.map((entry) => entry.x))].sort((a, b) => a - b);
  const columnFrom = (left) => {
    const next = edges.find((edge) => edge > left + width * COLUMN_SPLIT);
    if (edges.length) return { from: left - width * COLUMN_EDGE, to: next ?? Infinity };
    // Nothing numbered to read the columns off — an author-year
    // bibliography. Guess at how wide a column is, as this did before the
    // entries themselves could say.
    const gutter = width * COLUMN_GAP;
    return { from: left - gutter, to: left + gutter * 2 };
  };
  const leftOf = (line) => Math.min(...line.items.map((item) => item.x));
  // What a line prints within a column, left to right, up to the gutter.
  const partOf = (line, column) => {
    const across = line.items
      .filter((item) => !column || (item.x >= column.from && item.x < column.to))
      .sort((a, b) => a.x - b.x);
    const kept = [];
    for (const item of across) {
      const previous = kept[kept.length - 1];
      if (previous && item.x - (previous.x + previous.w) > width * COLUMN_GUTTER) break;
      // A blank begins nothing: a line starts at its first printed word.
      if (kept.length || item.text.trim()) kept.push(item);
    }
    return kept;
  };
  const textOf = (line, column) => partOf(line, column)
    .map((item) => item.text).join(' ').replace(/\s+/g, ' ').trim();
  const marker = ENTRY_NUMBER;

  let start = named
    ? lines.findIndex((line) => Math.abs(line.y - named.y) < 1.5)
    : -1;
  let column = named ? columnFrom(named.x) : null;
  if (start < 0) {
    // An opaque destination such as hyperref's "cite.knuth74" names no
    // number, so its landing position is all there is.
    //
    // hyperref raises it a line above the entry, onto the baseline of the
    // line before, and that line is the end of the entry above. Counting it
    // as under the destination reads the wrong entry whenever it happens to
    // open with a number — the "10." of a DOI carried over, the "2013." of a
    // year — so the entry begins strictly under where its destination is.
    const hyperref = HYPERREF.test(dest);
    const under = hyperref ? targetY - RAISED : targetY + 2;
    // /XYZ often carries the destination's x, and that says which column.
    const x = target[1]?.name === 'XYZ' && typeof target[2] === 'number' ? target[2] : 0;
    column = hyperref && x > 0 ? columnAt(lines.filter((line) => line.y <= under), x, width) : null;
    if (column) {
      start = lines.findIndex((line) => line.y <= under && partOf(line, column).length);
      if (start < 0) return null;
    } else {
      // Any other publisher's destination is taken as it was: its column
      // from the entry numbers its x is nearest, and where it writes left=0
      // each line is read from where it begins.
      const anchored = x > 0
        ? [...edges].reverse().find((edge) => edge <= x + width * COLUMN_SPLIT)
        : null;
      const bandFor = (line) => columnFrom(anchored ?? leftOf(line));
      start = lines.findIndex(
        (line) => line.y <= under && marker.test(textOf(line, bandFor(line)))
      );
      // Author-year bibliographies have no [n] boundary: begin at the first
      // printed line below the destination.
      if (start < 0) start = lines.findIndex((line) => line.y <= under);
      if (start < 0) return null;
      column = bandFor(lines[start]);
    }
  }

  // Where the entry ends. A bibliography that hangs its entries says so
  // itself: every line of one but its first is set in from the left, so the
  // next line back out at the left edge begins the next entry. That holds
  // with numbers and without, and for names set in any order ("Jonathan
  // Ragan-Kelley, …" as much as "Ragan-Kelley, J., …"). Only where nothing
  // hangs is the next entry known by its number, or by a surname leading it.
  const first = partOf(lines[start], column)[0]?.x;
  // A line of this entry begins near where the entry does; one that begins
  // far to the right is the column alongside, with nothing set beside it here.
  const reach = { ...column, to: Math.min(column.to, first + width * COLUMN_GAP) };
  const lefts = lines.map((line) => partOf(line, reach)[0]?.x ?? null);
  const set = (i) => lefts[i] != null;
  const hung = (i) => set(i) && lefts[i] > first + HANG;
  const after = lines.map((_, i) => i).filter((i) => i > start && set(i)).slice(0, HANG_WINDOW);
  const hanging = after.filter(hung).length * 3 >= Math.max(1, after.length);

  const numbered = marker.test(textOf(lines[start], column));
  const surname = /^[A-ZÀ-ÖØ-Þ][\p{L}'’.-]+,\s+(?:[A-Z]\.|[A-Z][\p{L}'’.-]+)/u;
  const gathered = [];
  for (let i = start; i < lines.length && gathered.length < ENTRY_LINES; i += 1) {
    if (!set(i)) continue;
    const text = textOf(lines[i], column);
    if (i > start && (hanging ? !hung(i) : (numbered ? marker : surname).test(text))) break;
    if (text) gathered.push(text);
  }
  // What labels the entry is not part of it: its number, or the name a
  // paper gives its references in place of one ("[Halide]", "[Knu84]").
  return gathered.reduce(joinLines, '').replace(numbered ? marker : ENTRY_LABEL, '').trim() || null;
}

// An address or identifier a line was too short for: it began before the
// break ("doi:10.1145/", "https://www.cs.") and what follows is the rest of
// it, which never opens with a capital and a word ("Retrieved …").
const BROKEN_ADDRESS = /(?:^|\s)(?:https?:\/\/|doi:|arxiv:)\S*[\/.\-_:=]$/i;
const REST_OF_ADDRESS = /^[^\sA-Z]\S*[\d\/._=-]|^\d/;

/**
 * One more printed line onto what has been read. A line's end is a space,
 * except in the middle of something: an address carries straight on, and a
 * word hyphenated to fit is whole again ("Program-" "ming"). A hyphen
 * before a capital is the word's own ("Locality-" "Aware").
 */
function joinLines(read, line) {
  if (!read) return line;
  if (BROKEN_ADDRESS.test(read) && REST_OF_ADDRESS.test(line)) return read + line;
  if (/\p{L}-$/u.test(read) && /^\p{L}/u.test(line)) {
    return (/^\p{Ll}/u.test(line) ? read.slice(0, -1) : read) + line;
  }
  return `${read} ${line}`;
}

/**
 * The column an entry is set in, from where its destination is: { from, to }
 * across the page, or null where the lines under it do not say.
 *
 * hyperref sets the destination where the entry's label goes, which is at
 * the left edge of the entry or in the margin left of it — in an author-year
 * list, as far left as the gutter, or over the end of the column before. So
 * the entry's column is the first to begin at or right of the destination,
 * and never the one the destination happens to be over.
 */
function columnAt(lines, x, width) {
  // Where each stretch of a line begins: a line across two columns is two.
  const begins = (line) => {
    const items = line.items.filter((item) => item.text.trim()).sort((a, b) => a.x - b.x);
    return items
      .filter((item, i) => i === 0 || item.x - (items[i - 1].x + items[i - 1].w) > width * COLUMN_GUTTER)
      .map((item) => item.x);
  };
  const edge = width * COLUMN_EDGE;
  // The entry's own first line is among the first few under the destination.
  const near = lines.slice(0, 3).flatMap(begins).filter((at) => at >= x - edge && at <= x + width * COLUMN_GAP);
  if (!near.length) return null;
  // Numbers are set flush right, so "[9]" begins a little right of where
  // "[10]" will: the column begins at the leftmost of its lines.
  const within = lines.slice(0, HANG_WINDOW).flatMap(begins);
  const from = Math.min(...within.filter((at) => at <= Math.min(...near) && at > Math.min(...near) - width * COLUMN_SPLIT));
  // The column alongside begins where lines keep beginning, further right:
  // once is a wide space in a badly set line, not a column.
  const beyond = within
    .filter((at) => at > from + width * COLUMN_SPLIT)
    .sort((a, b) => a - b);
  const to = beyond.find((at, i) => beyond[i + 1] - at < 1.5);
  return { from: from - edge, to: to ?? Infinity };
}

/**
 * A URL from a PDF is untrusted input, and a link layer is a fine place to
 * hide something nasty. Only the schemes that mean "open this elsewhere"
 * are followed; anything that could run in this page is dropped.
 */
function safeHref(url) {
  try {
    // Absolute only. A relative URL in a PDF has no meaningful base — it
    // would resolve against Papol's own origin, which is never what the
    // author meant.
    const parsed = new URL(url);
    return ['http:', 'https:', 'mailto:'].includes(parsed.protocol) ? parsed.href : null;
  } catch {
    return null;
  }
}

/** Where a link's destination lands: { page, y } in top-left fractions. */
async function destinationSpot(doc, dest) {
  const target = typeof dest === 'string' ? await doc.getDestination(dest) : dest;
  if (!Array.isArray(target) || !target.length) return null;

  const index = await doc.getPageIndex(target[0]);
  const page = await doc.getPage(index + 1);
  const viewport = page.getViewport({ scale: 1 });

  // Destination arrays are shaped by their fit mode. /XYZ stores top at
  // index 3, while /FitH and /FitBH store it at index 2. A destination with
  // no y at all (/Fit) points at a page, not a line, and is no use for
  // telling references apart.
  const y = destinationHeight(target);
  if (y == null) return null;
  return { page: index + 1, y: (viewport.height - y) / viewport.height };
}

// A destination at a page break points at the seam. hyperref sets a
// theorem's anchor where the theorem was asked for; when the page was full
// by then, that is under the last line of one page, and "Definition 4.9"
// is the first thing printed on the next. A reader taken to the anchor
// sees the foot of a page and a margin, the definition low in the window
// or out of it. What is meant is over the fold: the next page's first line.
//
// How far under a destination its own line can begin, in points: a line
// set there is what the destination names, and nothing is over the fold.
const OWN_LINE = 18;
// What is printed lower than that is a footer only this near the page's foot.
const FOOT = 0.1;
// A running head: alone at the top of the page, set off from the text by
// more than this many of the text's own line spacings.
const HEAD = { within: 0.12, apart: 1.6 };
// Columns show as a strip no line prints in, this wide (of the page).
const GUTTER = 0.015;

const pageLines = new WeakMap();
/** A page's lines, top down: { y: baseline, top, from, to }, in PDF points. */
function linesOf(doc, number) {
  let pages = pageLines.get(doc);
  if (!pages) pageLines.set(doc, pages = new Map());
  if (!pages.has(number)) {
    pages.set(number, (async () => {
      const page = await doc.getPage(number);
      const content = await page.getTextContent();
      const lines = [];
      for (const item of content.items || []) {
        const x = item?.transform?.[4];
        const y = item?.transform?.[5];
        if (typeof x !== 'number' || typeof y !== 'number' || !item.str?.trim()) continue;
        const top = y + (item.height || Math.abs(item.transform[3]) || 10);
        const to = x + (item.width || 0);
        const line = lines.find((candidate) => Math.abs(candidate.y - y) < 1.5);
        if (line) {
          line.top = Math.max(line.top, top);
          line.from = Math.min(line.from, x);
          line.to = Math.max(line.to, to);
          line.spans.push([x, to]);
        } else {
          lines.push({ y, top, from: x, to, spans: [[x, to]] });
        }
      }
      lines.sort((a, b) => b.y - a.y);
      const viewport = page.getViewport({ scale: 1 });
      return { lines, width: viewport.width, height: viewport.height };
    })().catch(() => null));
  }
  return pages.get(number);
}

/** Whether a column stands to the right of x among these lines: the destination is not in the page's last. */
function columnToTheRight(lines, x, width) {
  const spans = lines.flatMap((line) => line.spans).sort((a, b) => a[0] - b[0]);
  let reach = -Infinity;
  for (const [from, to] of spans) {
    // A strip nothing prints in, with text on both sides of it.
    if (reach > -Infinity && from - reach >= width * GUTTER && (x == null || x < from - width * GUTTER)) return true;
    reach = Math.max(reach, to);
  }
  return false;
}

/**
 * The spot a destination means when it is set at the foot of a page with
 * nothing of its own under it: the first line of the next page, under its
 * running head. Any other spot is returned as it is.
 */
export async function overTheFold(doc, dest, spot) {
  try {
    if (!spot || spot.page >= (doc.numPages || 0)) return spot;
    const here = await linesOf(doc, spot.page);
    if (!here?.lines.length) return spot;
    const y = (1 - spot.y) * here.height;
    const under = here.lines.filter((line) => line.y < y - 1);
    if (under.some((line) => line.y > y - OWN_LINE || line.y > here.height * FOOT)) return spot;
    // Under the last line of a column that is not the page's last, what is
    // meant heads the next column, on this page: left as it is.
    const target = typeof dest === 'string' ? await doc.getDestination(dest) : dest;
    const x = target?.[1]?.name === 'XYZ' && typeof target[2] === 'number' && target[2] > 0 ? target[2] : null;
    const above = here.lines.filter((line) => line.y >= y - 1).slice(-12);
    if (columnToTheRight(above, x, here.width)) return spot;

    const next = await linesOf(doc, spot.page + 1);
    if (!next?.lines.length) return spot;
    let first = next.lines[0];
    if (next.lines.length > 2 && first.y > next.height * (1 - HEAD.within)) {
      const gaps = next.lines.slice(1).map((line, i) => next.lines[i].y - line.y).filter((gap) => gap > 1);
      const usual = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)];
      // Lines on one baseline in other columns are one line here, so the
      // head is the top line whole, however many columns the page has.
      if (usual && first.y - next.lines[1].y > usual * HEAD.apart) first = next.lines[1];
    }
    return { ...spot, page: spot.page + 1, y: Math.max(0, (next.height - first.top) / next.height) };
  } catch {
    return spot;
  }
}

/** Which column each entry printed on this page sits in. */
export function columnsOnPage(references, page) {
  const printed = references
    .filter((reference) => reference.page === page && reference.y != null)
    .sort((a, b) => a.index - b.index);
  const column = new Map();
  let current = 0;
  let previous = null;
  for (const reference of printed) {
    if (previous != null && reference.y < previous - COLUMN_RESET) current += 1;
    column.set(reference, current);
    previous = reference.y;
  }
  return column;
}

export function referenceAt(references, spot) {
  const near = references.filter((reference) => {
    if (reference.page !== spot.page) return false;
    const drop = reference.y - spot.y; // positive: the entry is below the annotation
    return drop >= -ABOVE && drop <= BELOW;
  });

  // A destination says where to scroll to, not which column to read, and it
  // arrives without an x to say: Elsevier and REVTeX both write /XYZ with
  // left=0. So when entries from more than one column are in range, its y is
  // equally true of all of them and picking the closest is picking at random.
  // A confidently wrong reference is worse than none, because the user is
  // never told it was a guess. Leave it unmatched: the caller still opens a
  // card, and reads the entry the destination actually lands on.
  const column = columnsOnPage(references, spot.page);
  if (new Set(near.map((reference) => column.get(reference))).size > 1) return null;

  let best = null;
  for (const reference of near) {
    const drop = reference.y - spot.y;
    if (
      !best ||
      Math.abs(drop - EXPECTED_DROP) <
        Math.abs((best.y - spot.y) - EXPECTED_DROP)
    ) {
      best = reference;
    }
  }
  return best;
}

/** A PDF rect as fractions of the page from its top-left corner. */
function rectToFractions(rect, viewport) {
  if (!Array.isArray(rect) || rect.length !== 4) return null;
  // convertToViewportPoint puts the rect into the same top-left space the
  // page is drawn in, rotation included.
  const [x1, y1] = viewport.convertToViewportPoint(rect[0], rect[1]);
  const [x2, y2] = viewport.convertToViewportPoint(rect[2], rect[3]);
  const left = Math.min(x1, x2);
  const top = Math.min(y1, y2);
  const width = Math.abs(x2 - x1);
  const height = Math.abs(y2 - y1);
  if (!width || !height) return null;
  return {
    x: left / viewport.width,
    y: top / viewport.height,
    w: width / viewport.width,
    h: height / viewport.height,
  };
}

/**
 * The other works a marker cites that still want looking up when its card
 * opens on `shown`: not the one shown (its own card asks), not one read
 * off the PDF alone (it has no row to look up yet), not one already
 * resolved or already being asked for.
 */
export function stillToLookUp(ids, shown, known, underWay) {
  return ids.filter((id) => id !== shown
    && !String(id).startsWith('pdf:')
    && !known.get(id)?.resolved_status
    && !underWay.has(id));
}

/**
 * The places the paper cites one work, in reading order: [{ page, boxes,
 * label, exact }], one a marker, its boxes those printed on the page it
 * begins on. The analysis covers the whole paper, where the page overlays
 * cover only the pages near the view, so it can answer for page 19 while
 * the reader is on page 3. Its citations come in the order the analyzer
 * read them, which is the order to step through them in.
 */
export function citationOccurrences(analysis, referenceUuid) {
  return (analysis?.citations || [])
    .filter((c) => c.reference_uuids?.includes(referenceUuid) && c.boxes?.length)
    .map((c) => {
      const { page } = c.boxes[0];
      return {
        page,
        boxes: c.boxes.filter((box) => box.page === page).map(({ x, y, w, h }) => ({ x, y, w, h })),
        label: c.label ?? null,
        exact: !c.inferred,
      };
    });
}

/**
 * Where the marker the reader clicked is among `places`: { places, at }.
 * A marker the page found that the analysis did not (a PDF's own link, a
 * number read off the text) is put in at its page, so the count is never
 * short by the one being read.
 */
export function placeAmong(places, clicked) {
  const at = places.findIndex((place) => place.page === clicked.page && overlaps(place, clicked));
  if (at >= 0) return { places, at };
  const after = places.findIndex((place) => place.page > clicked.page
    || (place.page === clicked.page && place.boxes[0].y > clicked.boxes[0].y));
  const index = after < 0 ? places.length : after;
  return { places: [...places.slice(0, index), clicked, ...places.slice(index)], at: index };
}
