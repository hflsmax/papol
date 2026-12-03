// Reading aids for a reader who lacks a text's cultural and historical
// background (cloudflare/src/papers/aids.ts): word
// glosses and context cards, written once for a paper and laid over its
// pages here.
//
// A gloss is a word or short phrase with a faint dotted underline; resting
// the pointer on it, or tapping it, shows a plain note of what it means.
// A context card explains a custom a sentence leans on: the phrase is
// tinted and underlined, a quiet strip at the end of its paragraph names
// the card, and pressing either opens the card under the paragraph, the
// rest of the page moving down to make room (ReadingAids.jsx).
//
// The reader chooses how much of this they see: nothing, glosses, or
// glosses and cards. Kept on this device, as dark mode is, and followed
// from another tab.
//
// A card once read is not offered whole again: the other places the story
// leans on the same custom say "see earlier note", with a way back to
// where it was read. Which cards were read, and where, is kept on this
// device by the paper.

import { createValueStore } from './valueStore.js';
import { itemBox, lineBoxes } from './references.js';
import { linkPieces, runningText } from './textLinks.js';

export const AID_LEVELS = Object.freeze(['none', 'glosses', 'cards']);
export const AID_LEVEL_NAMES = Object.freeze({ none: 'No aids', glosses: 'Word glosses', cards: 'Glosses and context cards' });
export const LEVEL_KEY = 'papol_reading_aids';
const READ_PREFIX = 'papol_aids_read.';

const storage = () => {
  try { return globalThis.localStorage ?? null; } catch { return null; }
};

// ------------------------------------------------------------ the level

const levelListeners = new Set();
let level = null;
let following = false;

const readLevel = () => {
  let kept = null;
  try { kept = storage()?.getItem(LEVEL_KEY); } catch { /* the default */ }
  return AID_LEVELS.includes(kept) ? kept : 'cards';
};

export function aidLevel() {
  if (level === null) level = readLevel();
  return level;
}

export function chooseAidLevel(next) {
  if (!AID_LEVELS.includes(next)) return;
  level = next;
  try { storage()?.setItem(LEVEL_KEY, next); } catch { /* this tab still wears it */ }
  for (const listener of [...levelListeners]) listener();
}

export function subscribeAidLevel(listener) {
  if (!following) {
    following = true;
    globalThis.addEventListener?.('storage', (event) => {
      if (event.key !== LEVEL_KEY && event.key !== null) return;
      const next = readLevel();
      if (next === level) return;
      level = next;
      for (const each of [...levelListeners]) each();
    });
  }
  levelListeners.add(listener);
  return () => { levelListeners.delete(listener); };
}

// ------------------------------------------------- what is open, and read

// The one note showing: { page, key, pinned } or null. Pinned by a tap or
// the keyboard, it stays until something else is pressed.
export const openNote = createValueStore(null);
// The one card open: { cardId, page, place, cut } or null. `place` is the
// index among the card's places; `cut` is how far down its page the
// paragraph ends, a fraction, filled in by that page once it has read its
// own text.
export const openCard = createValueStore(null);

const readListeners = new Set();
const readByPaper = new Map();

/** The cards read in a paper: { [cardId]: { page, place } }, where each was read. */
export function readCards(sha256) {
  if (!readByPaper.has(sha256)) {
    let kept = {};
    try { kept = JSON.parse(storage()?.getItem(READ_PREFIX + sha256) || '{}') || {}; } catch { kept = {}; }
    readByPaper.set(sha256, kept && typeof kept === 'object' ? kept : {});
  }
  return readByPaper.get(sha256);
}

/** A card read, at one of its places. The first place it was read is where "see earlier note" leads. */
export function markCardRead(sha256, cardId, where) {
  const read = readCards(sha256);
  if (read[cardId]) return;
  const next = { ...read, [cardId]: { page: where.page, place: where.place } };
  readByPaper.set(sha256, next);
  try { storage()?.setItem(READ_PREFIX + sha256, JSON.stringify(next)); } catch { /* read for this visit */ }
  for (const listener of [...readListeners]) listener();
}

export function subscribeReadCards(listener) {
  readListeners.add(listener);
  return () => { readListeners.delete(listener); };
}

// --------------------------------------------------------- finding words

const FOLDS = new Map([
  ...['‘', '’', '‛', '′'].map((c) => [c, "'"]),
  ...['“', '”', '‟', '″'].map((c) => [c, '"']),
  ...['‐', '‑', '‒', '–', '—', '―', '−'].map((c) => [c, '-']),
]);

/**
 * Text as a phrase is looked for in it: spacing, case, hyphens and the
 * shape of quotes aside (the Worker's `plain`). A word broken over a line
 * ("terrify- ing") is the word whole, however the page or the phrase
 * spells the break. With where each folded character begins and ends in
 * the text given.
 */
export function foldAidText(text) {
  const chars = [];
  const source = String(text ?? '');
  for (let i = 0; i < source.length;) {
    const char = String.fromCodePoint(source.codePointAt(i));
    for (const piece of char.normalize('NFKC')) {
      const out = /\s/u.test(piece) ? ' ' : (FOLDS.get(piece) ?? piece).toLowerCase();
      for (const one of out) chars.push({ char: one, start: i, end: i + char.length });
    }
    i += char.length;
  }
  const letter = (at) => Boolean(chars[at]) && /\p{L}/u.test(chars[at].char);
  let folded = '';
  const starts = [];
  const ends = [];
  for (let at = 0; at < chars.length; at += 1) {
    const { char, start, end } = chars[at];
    if (char === '-') {
      // A line's break inside a word takes its space with it.
      if (letter(at - 1) && chars[at + 1]?.char === ' ' && letter(at + 2)) at += 1;
      continue;
    }
    // A run of spaces is one, and none begins the text.
    if (char === ' ' && (!folded || folded.endsWith(' '))) continue;
    folded += char;
    starts.push(start);
    ends.push(end);
  }
  return { folded, starts, ends };
}

export const plainAidText = (text) => foldAidText(text).folded.trim();

/**
 * Where a phrase is first printed in folded text: { index, length } into
 * the text it was folded from, or null. `within`, the words around the
 * use that is meant, says which when the text prints the phrase more than
 * once; where those words are not found, the first use is taken.
 */
export function findPhrase(fold, phrase, taken = [], within = '') {
  const wanted = plainAidText(phrase);
  if (!wanted) return null;
  const free = (at) => {
    const index = fold.starts[at];
    const length = fold.ends[at + wanted.length - 1] - index;
    return taken.some((other) => index < other.index + other.length && other.index < index + length) ? null : { index, length };
  };
  const around = plainAidText(within);
  const inside = around.indexOf(wanted);
  if (inside >= 0) {
    for (let at = fold.folded.indexOf(around); at >= 0; at = fold.folded.indexOf(around, at + 1)) {
      const found = free(at + inside);
      if (found) return found;
    }
  }
  for (let at = fold.folded.indexOf(wanted); at >= 0; at = fold.folded.indexOf(wanted, at + 1)) {
    const found = free(at);
    if (found) return found;
  }
  return null;
}

// ------------------------------------------------------------ paragraphs

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
};

/**
 * A page's lines of text, top to bottom, from its items' boxes (fractions
 * of the page; `aspect` is the page's width over its height, so a length
 * across can be compared with one down).
 */
export function linesOf(boxes) {
  const lines = [];
  for (const box of [...boxes].sort((a, b) => (a.y + a.h / 2) - (b.y + b.h / 2) || a.x - b.x)) {
    const line = lines[lines.length - 1];
    const middle = box.y + box.h / 2;
    if (line && middle > line.y && middle < line.y + line.h) {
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
 * Where the paragraph holding a line ends: the index of its last line.
 * A paragraph ends where the next line is set in (a first-line indent),
 * where more room than a line's is left under it, or, on a page set
 * flush on both sides, where a line stops short of the right edge.
 */
export function paragraphEnd(lines, from, aspect = 1) {
  if (!lines.length) return -1;
  const height = median(lines.map((line) => line.h));
  const left = median(lines.map((line) => line.x));
  const right = median(lines.map((line) => line.x + line.w));
  const pitch = median(lines.slice(1).map((line, i) => line.y - lines[i].y)) || height * 1.3;
  // A length down the page, as the same length across it.
  const across = (down) => down / aspect;
  const flush = lines.filter((line) => Math.abs(line.x + line.w - right) < across(height) * 0.4).length >= lines.length * 0.55;
  for (let i = Math.max(0, from); i < lines.length - 1; i += 1) {
    const line = lines[i], next = lines[i + 1];
    if (next.y - line.y > pitch * 1.35) return i;
    if (next.x - left > across(height) * 0.6) return i;
    if (flush && right - (line.x + line.w) > across(height) * 1.5) return i;
  }
  return lines.length - 1;
}

// ------------------------------------------------------- aids on a page

/** A page's running text, as the aids are written from it and found in it. */
export async function pageText(doc, pageNumber) {
  const page = await doc.getPage(pageNumber);
  const items = (await page.getTextContent()).items || [];
  return runningText(items).text;
}

/** Every page's text, as `POST /api/papers/:name/aids` takes it. */
export async function paperText(doc) {
  const pages = [];
  for (let page = 1; page <= doc.numPages; page += 1) pages.push({ page, text: (await pageText(doc, page)).trim() });
  return pages;
}

// Room for a strip's words at the end of a paragraph's last line, as a
// fraction of the page's width; with less, the strip stands in the margin.
const STRIP_ROOM = 0.24;

/**
 * The aids printed on a page: each gloss and each place of a card, with
 * a box for every line its phrase covers. A context also carries `cut`,
 * how far down the page its paragraph ends (where its card opens), and
 * `strip`, where the line that names the card stands.
 *   { glosses: [{ key, phrase, note, boxes }],
 *     contexts: [{ key, cardId, place, phrase, boxes, cut, strip: { x, y, h, room, margin } }] }
 */
export async function pageAids(doc, pageNumber, aids) {
  const glosses = (aids?.glosses || []).filter((gloss) => gloss.page === pageNumber);
  const places = (aids?.cards || []).flatMap((card) => card.places
    .map((place, index) => ({ card, place, index }))
    .filter(({ place }) => place.page === pageNumber));
  if (!glosses.length && !places.length) return { glosses: [], contexts: [] };
  const page = await doc.getPage(pageNumber);
  const viewport = page.getViewport({ scale: 1 });
  const items = (await page.getTextContent()).items || [];
  const { text, from } = runningText(items);
  const fold = foldAidText(text);
  const boxesAt = ({ index, length }) => lineBoxes(linkPieces(from, index, length)
    .filter((piece) => Array.isArray(items[piece.itemIndex].transform))
    .map((piece) => itemBox(items[piece.itemIndex], viewport, piece.start, piece.end)));
  const lines = linesOf(items
    .filter((item) => typeof item?.str === 'string' && item.str.trim() && Array.isArray(item.transform))
    .map((item) => itemBox(item, viewport, 0, item.str.length)));
  const aspect = viewport.width / viewport.height;
  const right = median(lines.map((line) => line.x + line.w));

  // A card's phrase first: a gloss never lies inside one.
  const taken = [];
  const contexts = [];
  for (const { card, place, index } of places) {
    const found = findPhrase(fold, place.phrase, taken);
    const boxes = found ? boxesAt(found) : [];
    if (!boxes.length) continue;
    taken.push(found);
    const last = boxes[boxes.length - 1];
    const middle = last.y + last.h / 2;
    const at = lines.findIndex((line) => middle >= line.y && middle <= line.y + line.h);
    const end = paragraphEnd(lines, at, aspect);
    const line = lines[end] ?? last;
    const next = lines[end + 1];
    const bottom = line.y + line.h;
    const cut = Math.min(1, next ? (bottom + next.y) / 2 : bottom + line.h * 0.5);
    const gap = line.h / aspect * 0.8;
    const inline = right - (line.x + line.w) - gap;
    const strip = inline >= STRIP_ROOM
      ? { x: line.x + line.w + gap, y: line.y, h: line.h, room: inline, margin: false }
      : { x: right + gap * 0.6, y: line.y, h: line.h, room: Math.max(0, 1 - right - gap), margin: true };
    contexts.push({ key: `c:${card.id}:${index}`, cardId: card.id, place: index, phrase: place.phrase, boxes, cut, strip });
  }
  const found = [];
  glosses.forEach((gloss, index) => {
    const at = findPhrase(fold, gloss.phrase, taken, gloss.within);
    const boxes = at ? boxesAt(at) : [];
    if (!boxes.length) return;
    taken.push(at);
    found.push({ key: `g:${pageNumber}:${index}`, phrase: gloss.phrase, note: gloss.note, boxes });
  });
  return { glosses: found, contexts };
}

/** Where one place of a card is printed: { page, y, kind, box } for the viewer to go to, or null. */
export async function placeSpot(doc, aids, cardId, place) {
  const card = (aids?.cards || []).find((one) => one.id === cardId);
  const page = card?.places[place]?.page;
  if (!page) return null;
  const context = (await pageAids(doc, page, aids)).contexts.find((one) => one.cardId === cardId && one.place === place);
  if (!context) return null;
  const box = context.boxes[0];
  return { page, y: box.y, kind: 'aid', box, key: context.key };
}

/** Whether a mark's boxes hold a point (fractions of the page), with a little room round each. */
export function markHolds(mark, x, y) {
  return mark.boxes.findIndex((box) => x >= box.x - 0.002 && x <= box.x + box.w + 0.002 && y >= box.y - 0.001 && y <= box.y + box.h + 0.002);
}
