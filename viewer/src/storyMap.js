// A story's shape, drawn where the reader already looks: along the bar
// at the top of the window and down the pages themselves.
//
// The reading aids of a text that tells a story say how it is built
// (cloudflare/src/papers/aids.ts): the parts it is told in, each from the
// words it begins on to where the next begins, and the few moments it
// turns on. Each is a page and a phrase that page prints. Here those
// become places, a page and how far down it. With the story map on, the
// bar is the story drawn to length, a segment a part in a colour of its
// own, with a mark over it at each turning point and where each character
// comes in (Navigator.jsx); and each page wears its part's colour down
// its left edge, a part's number in the margin where it begins and a
// pointer in the other margin at each turning point (ReadingAids.jsx).
//
// On or off is the reader's choice, kept on this device as the kinds of
// aid are, and on until they choose.

import { findNames, findPhrase, pageWords } from './readingAids.js';

/** Whether a paper's aids say a shape to draw. */
export const hasStory = (aids) => (aids?.structure?.parts?.length ?? 0) > 1;

// How many colours the parts go round. Neighbours never share one.
export const PART_COLOURS = 6;

/**
 * Where each part, turn and character's coming-in is on its page: `y`, a
 * fraction down the page, and `h`, the height of the line it is on, with
 * what the aids say of it. A phrase the page
 * turns out not to print is put at the page's head rather than lost.
 *   { parts: [{ title, note, page, y, n }], turns: [{ title, note, page, y }],
 *     entrances: [{ id, name, who, page, y }], bands }
 * `bands` is the parts on each page (partBands).
 */
export async function storyPlaces(doc, aids) {
  const structure = aids?.structure || {};
  const words = new Map();
  const read = (page) => {
    if (!words.has(page)) words.set(page, pageWords(doc, page).catch(() => null));
    return words.get(page);
  };
  const inDoc = (page) => Number.isInteger(page) && page >= 1 && page <= doc.numPages;
  // The head of the first line it is printed on, and that line's height.
  const line = (boxes) => (boxes?.length ? { y: Math.max(0, Math.min(1, boxes[0].y)), h: Math.max(0, boxes[0].h) } : { y: 0, h: 0 });
  const placed = async (place) => {
    const page = await read(place.page);
    const found = page ? findPhrase(page.fold, place.phrase) : null;
    return { title: place.title, note: place.note || '', page: place.page, ...line(found ? page.boxesAt(found) : null) };
  };
  const parts = (await Promise.all((structure.parts || []).filter((part) => inDoc(part.page)).map(placed)))
    .sort((a, b) => a.page - b.page || a.y - b.y)
    .map((part, index) => ({ ...part, n: index + 1 }));
  const turns = (await Promise.all((structure.turns || []).filter((turn) => inDoc(turn.page)).map(placed)))
    .sort((a, b) => a.page - b.page || a.y - b.y);
  const entrances = (await Promise.all((aids?.characters || []).filter((character) => inDoc(character.page)).map(async (character) => {
    const page = await read(character.page);
    const found = page ? findNames(page.fold, [character])[0] : null;
    return { id: character.id, name: character.name, who: character.who, page: character.page, ...line(found ? page.boxesAt(found) : null) };
  }))).sort((a, b) => a.page - b.page || a.y - b.y);
  return { parts, turns, entrances, bands: partBands(parts, doc.numPages) };
}

/**
 * The parts as bands on the pages: for each page, the stretches of it
 * each part covers, top to bottom: [{ part, from, to }], fractions down
 * the page, `part` an index into `parts`. What stands before the first
 * part (a title page, a preface) is in no band.
 */
export function partBands(parts, pages) {
  const bands = Array.from({ length: pages }, () => []);
  parts.forEach((part, index) => {
    const start = part.page - 1 + part.y;
    const next = parts[index + 1];
    const end = next ? next.page - 1 + next.y : pages;
    for (let page = Math.floor(start); page < pages && page < end; page += 1) {
      const from = Math.max(0, start - page);
      const to = Math.min(1, end - page);
      if (to > from) bands[page].push({ part: index, from, to });
    }
  });
  return bands;
}

/** The part a place is in: an index into `parts`, or -1 before the first. */
export function partAt(parts, at) {
  let found = -1;
  parts.forEach((part, index) => { if (part.page - 1 + part.y <= at) found = index; });
  return found;
}

/**
 * The parts as the bar's stops (sectionStops.js): each from where it
 * begins, in document units, to where the next does, numbered and in its
 * colour. What stands before the first part is the front of the text.
 */
export function storyStops(parts, pages) {
  if (!pages || !parts?.length) return [];
  const stops = parts.map((part, index) => {
    const at = part.page - 1 + part.y;
    const next = parts[index + 1];
    return {
      id: `part-${part.n}`, story: true, colour: (index % PART_COLOURS) + 1, number: String(part.n),
      title: part.title, note: part.note, page: part.page, at, span: Math.max(0, (next ? next.page - 1 + next.y : pages) - at),
    };
  });
  if (stops[0].at > 0.02) stops.unshift({ id: 'front', front: true, at: 0, span: stops[0].at, title: 'Start' });
  return stops;
}

/**
 * The turning points and the characters' comings-in as marks over the
 * bar's strip, in the story's order.
 */
export function storyMarks(story) {
  return [
    ...(story?.turns || []).map((turn, index) => ({ id: `turn-${index}`, kind: 'turn', name: `Turning point: ${turn.title}`, page: turn.page, at: turn.page - 1 + turn.y })),
    ...(story?.entrances || []).map((one) => ({ id: `in-${one.id}`, kind: 'entrance', name: `${one.name} comes in`, page: one.page, at: one.page - 1 + one.y })),
  ].sort((a, b) => a.at - b.at);
}

// ------------------------------------------------------------ on or off

export const STORY_KEY = 'papol_story_map';
const listeners = new Set();
let shown = null;
let following = false;

const storage = () => {
  try { return globalThis.localStorage ?? null; } catch { return null; }
};
const read = () => {
  try { return storage()?.getItem(STORY_KEY) !== 'off'; } catch { return true; }
};

/** Whether the reader has the story map on. On, until they choose. */
export function storyShown() {
  if (shown === null) shown = read();
  return shown;
}

/** Turn the story map on or off; with no `on`, the other way from how it stands. */
export function showStory(on = !storyShown()) {
  if (storyShown() === Boolean(on)) return;
  shown = Boolean(on);
  try { storage()?.setItem(STORY_KEY, shown ? 'on' : 'off'); } catch { /* this tab still wears it */ }
  for (const listener of [...listeners]) listener();
}

export function subscribeStory(listener) {
  if (!following) {
    following = true;
    globalThis.addEventListener?.('storage', (event) => {
      if (event.key !== STORY_KEY && event.key !== null) return;
      const next = read();
      if (next === storyShown()) return;
      shown = next;
      for (const each of [...listeners]) each();
    });
  }
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
