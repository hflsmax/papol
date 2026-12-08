// A story's shape, drawn over its pages seen small (StoryMap.jsx).
//
// The reading aids of a text that tells a story say how it is built
// (cloudflare/src/papers/aids.ts): the parts it is told in, each from the
// words it begins on to where the next begins, and the few moments it
// turns on. Each is a page and a phrase that page prints. Here those
// become places, a page and how far down it, and the parts become the
// bands that tint the pages: a glance at the pages says how long each
// part is, where the story turns and where each character comes in.

import { findNames, findPhrase, pageWords } from './readingAids.js';

/** Whether a paper's aids say a shape to draw. */
export const hasStory = (aids) => (aids?.structure?.parts?.length ?? 0) > 1;

// How many colours the parts go round. Neighbours never share one.
export const PART_COLOURS = 6;

/**
 * Where each part, turn and character's coming-in is on its page: `y`, a
 * fraction down the page, with what the aids say of it. A phrase the page
 * turns out not to print is put at the page's head rather than lost.
 *   { parts: [{ title, note, page, y, n }], turns: [{ title, note, page, y }],
 *     entrances: [{ id, name, who, page, y }] }
 */
export async function storyPlaces(doc, aids) {
  const structure = aids?.structure || {};
  const words = new Map();
  const read = (page) => {
    if (!words.has(page)) words.set(page, pageWords(doc, page).catch(() => null));
    return words.get(page);
  };
  const inDoc = (page) => Number.isInteger(page) && page >= 1 && page <= doc.numPages;
  const top = (boxes) => (boxes?.length ? Math.max(0, Math.min(1, boxes[0].y)) : 0);
  const placed = async (place) => {
    const page = await read(place.page);
    const found = page ? findPhrase(page.fold, place.phrase) : null;
    return { title: place.title, note: place.note || '', page: place.page, y: found ? top(page.boxesAt(found)) : 0 };
  };
  const parts = (await Promise.all((structure.parts || []).filter((part) => inDoc(part.page)).map(placed)))
    .sort((a, b) => a.page - b.page || a.y - b.y)
    .map((part, index) => ({ ...part, n: index + 1 }));
  const turns = (await Promise.all((structure.turns || []).filter((turn) => inDoc(turn.page)).map(placed)))
    .sort((a, b) => a.page - b.page || a.y - b.y);
  const entrances = (await Promise.all((aids?.characters || []).filter((character) => inDoc(character.page)).map(async (character) => {
    const page = await read(character.page);
    const found = page ? findNames(page.fold, [character])[0] : null;
    return { id: character.id, name: character.name, who: character.who, page: character.page, y: found ? top(page.boxesAt(found)) : 0 };
  }))).sort((a, b) => a.page - b.page || a.y - b.y);
  return { parts, turns, entrances };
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
 * Marks down one edge of a page kept from printing over each other: each
 * at its own `y` (a fraction of `height` pixels) where there is room, or
 * just under the one above it. In the order given, which is down the page.
 */
export function spacedDown(marks, height, room) {
  let floor = -Infinity;
  return marks.map((mark) => {
    const top = Math.max(mark.y * height, floor);
    floor = top + room;
    return { ...mark, top };
  });
}

/** The letters a character is drawn as: "Mrs. Harvey" is H, "Warren McIntyre" WM. */
export function initials(name) {
  const words = String(name ?? '').split(/\s+/).filter((word) => /^\p{L}/u.test(word) && !/^(mrs?|miss|ms|dr|sir|lady|lord|mme|mlle|m|st)\.?$/i.test(word));
  const letters = (words.length ? words : [String(name ?? '?')]).map((word) => word[0].toUpperCase());
  return letters.length > 2 ? letters[0] + letters[letters.length - 1] : letters.join('');
}
