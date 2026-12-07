// Reading aids for a reader who lacks a text's cultural and historical
// background (cloudflare/src/papers/aids.ts): word
// glosses and context cards, written once for a paper and laid over its
// pages here.
//
// A gloss is a word or short phrase with a faint dotted underline; resting
// the pointer on it, or tapping it, shows a plain note of what it means.
// A context card explains a custom a sentence leans on: the phrase is
// tinted and underlined, and pressing it opens the card under its
// paragraph, the rest of the page moving down to make room
// (ReadingAids.jsx).
//
// A character is someone the text follows. Nothing marks a character's
// name on the page: wherever the text prints one, a press on it shows who
// that is, in a note like a gloss's.
//
// The reader chooses which of the three kinds they have: each is shown or
// not on its own. Kept on this device, as dark mode is, and followed from
// another tab.

import { createValueStore } from './valueStore.js';
import { itemBox, lineBoxes } from './references.js';
import { linkPieces, runningText } from './textLinks.js';

export const AID_KINDS = Object.freeze(['glosses', 'cards', 'characters']);
export const AID_KIND_NAMES = Object.freeze({ glosses: 'Glosses', cards: 'Contexts', characters: 'Characters' });
export const KINDS_KEY = 'papol_reading_aid_kinds';
// What the choice was kept as while it was one of three levels: no aids,
// glosses, or glosses and cards. Still read, where nothing newer is kept.
export const LEVEL_KEY = 'papol_reading_aids';
const LEVELS = Object.freeze({ none: [], glosses: ['glosses', 'characters'], cards: AID_KINDS });

const storage = () => {
  try { return globalThis.localStorage ?? null; } catch { return null; }
};

// ------------------------------------------------------------ the kinds

const kindListeners = new Set();
let kinds = null;
let following = false;

const kindsOf = (shown) => Object.freeze(Object.fromEntries(AID_KINDS.map((kind) => [kind, shown.includes(kind)])));
const same = (a, b) => AID_KINDS.every((kind) => a[kind] === b[kind]);

/**
 * The kinds shown, from what the device keeps: the kinds by name with
 * commas between ("none" for none), or, where that was never kept, the
 * level chosen when the choice was one of three. All of them otherwise.
 */
export const keptAidKinds = (kept, level = null) => (typeof kept === 'string' ? kindsOf(kept.split(',')) : kindsOf(LEVELS[level] ?? AID_KINDS));

const readKinds = () => {
  let kept = null;
  let level = null;
  try {
    kept = storage()?.getItem(KINDS_KEY);
    level = storage()?.getItem(LEVEL_KEY);
  } catch { /* the default */ }
  return keptAidKinds(kept, level);
};

/** Which kinds of aid the reader has shown: { glosses, cards, characters }, each true or false. All, until they choose. */
export function aidKinds() {
  if (kinds === null) kinds = readKinds();
  return kinds;
}

/** Whether any kind is shown. */
export const anyAidKind = (shown = aidKinds()) => AID_KINDS.some((kind) => shown[kind]);

/** Show a kind of aid or not; with no `on`, the other way from how it stands. */
export function showAidKind(kind, on = !aidKinds()[kind]) {
  if (!AID_KINDS.includes(kind) || aidKinds()[kind] === Boolean(on)) return;
  kinds = Object.freeze({ ...aidKinds(), [kind]: Boolean(on) });
  try { storage()?.setItem(KINDS_KEY, AID_KINDS.filter((each) => kinds[each]).join(',') || 'none'); } catch { /* this tab still wears it */ }
  for (const listener of [...kindListeners]) listener();
}

export function subscribeAidKinds(listener) {
  if (!following) {
    following = true;
    globalThis.addEventListener?.('storage', (event) => {
      if (event.key !== KINDS_KEY && event.key !== null) return;
      const next = readKinds();
      if (same(next, aidKinds())) return;
      kinds = next;
      for (const each of [...kindListeners]) each();
    });
  }
  kindListeners.add(listener);
  return () => { kindListeners.delete(listener); };
}

// ------------------------------------------------- what is open, and read

// The one note showing: { page, key, pinned } or null. Pinned by a tap or
// the keyboard, it stays until something else is pressed.
export const openNote = createValueStore(null);
// The one card open: { cardId, page, place, cut } or null. `place` is the
// index among the card's places; `cut` is how far down its page the
// card opens, a fraction, filled in by that page once it has read its
// own text.
export const openCard = createValueStore(null);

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
  return { folded, starts, ends, text: source };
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

const WORD = /[\p{L}\p{N}]/u;
const CAPITAL = /\p{Lu}/u;

/**
 * Every place folded text prints one of the characters' names as a word
 * or words of its own ("Tom", not the start of "Tomorrow"), in reading
 * order: [{ index, length, character, name }]. Where one name lies in
 * another ("Harvey" in "Mrs. Harvey") the longer is the one printed. A
 * name written with a capital is found only where the text prints it
 * with one, so "Rose" is not every rose. Nothing is found inside what is
 * `taken` already.
 */
export function findNames(fold, characters, taken = []) {
  const forms = [];
  for (const character of characters || []) {
    for (const name of character.names || []) {
      const wanted = plainAidText(name);
      if (WORD.test(wanted)) forms.push({ wanted, character, name, capital: CAPITAL.test(String(name).trim()[0] ?? '') });
    }
  }
  forms.sort((a, b) => b.wanted.length - a.wanted.length);
  const found = [];
  const clear = (index, length, others) => !others.some((other) => index < other.index + other.length && other.index < index + length);
  for (const { wanted, character, name, capital } of forms) {
    for (let at = fold.folded.indexOf(wanted); at >= 0; at = fold.folded.indexOf(wanted, at + 1)) {
      if (WORD.test(fold.folded[at - 1] ?? ' ') || WORD.test(fold.folded[at + wanted.length] ?? ' ')) continue;
      const index = fold.starts[at];
      const length = fold.ends[at + wanted.length - 1] - index;
      if (capital && !CAPITAL.test(String.fromCodePoint(fold.text.codePointAt(index)))) continue;
      if (!clear(index, length, taken) || !clear(index, length, found)) continue;
      found.push({ index, length, character, name });
    }
  }
  return found.sort((a, b) => a.index - b.index);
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

/**
 * How many lines over its phrase a context's card opens: the reader has
 * the background first, and a line to come back into the passage by.
 */
export const CARD_LINES_OVER = 1;

/**
 * The line a card opens over, for a phrase that begins on line `at`:
 * CARD_LINES_OVER lines before it, and never a line of the paragraph
 * before.
 */
export function cardLine(lines, at, aspect = 1) {
  let line = Math.max(0, at);
  for (let back = 0; back < CARD_LINES_OVER && line > 0 && paragraphEnd(lines, line - 1, aspect) !== line - 1; back += 1) line -= 1;
  return line;
}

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

/**
 * The aids printed on a page: each gloss and each place of a card, with
 * a box for every line its phrase covers. A context also carries `cut`,
 * how far down the page its card opens: CARD_LINES_OVER lines over the
 * phrase, or over the phrase itself where it begins its paragraph. And
 * every printing of a character's name, outside those.
 *   { glosses: [{ key, phrase, note, boxes }],
 *     contexts: [{ key, cardId, place, phrase, boxes, cut }],
 *     people: [{ key, characterId, name, who, first, boxes }] }
 * `first` marks a character's first printing on the page.
 */
export async function pageAids(doc, pageNumber, aids) {
  const glosses = (aids?.glosses || []).filter((gloss) => gloss.page === pageNumber);
  const places = (aids?.cards || []).flatMap((card) => card.places
    .map((place, index) => ({ card, place, index }))
    .filter(({ place }) => place.page === pageNumber));
  const characters = aids?.characters || [];
  if (!glosses.length && !places.length && !characters.length) return { glosses: [], contexts: [], people: [] };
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

  // A card's phrase first: a gloss never lies inside one.
  const taken = [];
  const contexts = [];
  for (const { card, place, index } of places) {
    const found = findPhrase(fold, place.phrase, taken);
    const boxes = found ? boxesAt(found) : [];
    if (!boxes.length) continue;
    taken.push(found);
    const first = boxes[0];
    const middle = first.y + first.h / 2;
    const at = lines.findIndex((line) => middle >= line.y && middle <= line.y + line.h);
    const over = cardLine(lines, at, aspect);
    const line = at < 0 ? first : lines[over];
    const before = at < 0 ? null : lines[over - 1];
    const cut = Math.max(0, before ? (before.y + before.h + line.y) / 2 : line.y - line.h * 0.5);
    contexts.push({ key: `c:${card.id}:${index}`, cardId: card.id, place: index, phrase: place.phrase, boxes, cut });
  }
  const found = [];
  glosses.forEach((gloss, index) => {
    const at = findPhrase(fold, gloss.phrase, taken, gloss.within);
    const boxes = at ? boxesAt(at) : [];
    if (!boxes.length) return;
    taken.push(at);
    found.push({ key: `g:${pageNumber}:${index}`, phrase: gloss.phrase, note: gloss.note, boxes });
  });
  const people = [];
  const met = new Set();
  findNames(fold, characters, taken).forEach((at, index) => {
    const boxes = boxesAt(at);
    if (!boxes.length) return;
    const { character } = at;
    people.push({ key: `p:${pageNumber}:${index}`, characterId: character.id, name: character.name, who: character.who, first: !met.has(character.id), boxes });
    met.add(character.id);
  });
  return { glosses: found, contexts, people };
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
