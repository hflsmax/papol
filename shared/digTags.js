// Tags in a dig: a "#word" its writer typed anywhere in the dig's own
// words. Pure, so the box that writes a dig, the words as they are read,
// the Digs place and the tests all read a tag the same way.
//
// The words are the only record: nothing keeps a dig's tags apart from
// them. A tag works for its writer alone (it is tinted, pressed and
// gathered for them); whoever else reads the dig reads "#word" as the
// plain words it is.
//
// Dig tags are apart from the tags on papers: a tag typed in a dig is not
// offered for a paper, and a paper's tag is not offered in a dig.

// "#" and a word of letters and digits, with "-" and "_" inside it.
export const TAG_SOURCE = '#[\\p{L}\\p{N}](?:[\\p{L}\\p{N}_-]*[\\p{L}\\p{N}])?';
const TAG = new RegExp(TAG_SOURCE, 'gu');
const LETTER = /\p{L}/u;
const NAME_MAX = 60;
const QUERY = /^[\p{L}\p{N}_-]*$/u;

// What may stand before a tag: the start of the words, a space, or a mark
// that opens or parts them. A "#" inside a word or an address is not one.
const OPENS = /[\s([{"'“‘,;:>*_~]/;

// Whether what the pattern found at `at` is a tag: it starts a word, has a
// letter in it ("#3" is a number) and is no longer than a tag may be.
export function isTag(text, at, found) {
  if (at > 0 && !OPENS.test(text[at - 1])) return false;
  return LETTER.test(found) && found.length - 1 <= NAME_MAX;
}

// One tag whatever its case, and whether its words are joined by "-" or
// "_": "#To_Cite" is "#to-cite". Dig tags are a list of their own: a tag
// on a paper of the same name is another tag.
export function tagKey(name) {
  return String(name ?? '').replace(/^#/, '').trim().toLowerCase().replace(/[\s_-]+/g, '-');
}

// A tag as it is written in a dig, from a name that may hold spaces.
export function tagWord(name) {
  return String(name ?? '').replace(/^#/, '').trim().replace(/\s+/g, '-');
}

const FENCE = /^\s*```/;
// What is not read for tags: code, a link and an address.
const SKIPPED = /`[^`\n]+`|\[[^\]\n]*\]\((?:[^()\s]|\([^()\s]*\))+\)|https?:\/\/\S+/g;

// The tags in a dig's words, in order, each once: { key, name }, the name
// as first typed there, without its "#".
export function tagsIn(text) {
  const found = new Map();
  let fenced = false;
  for (const line of String(text ?? '').split('\n')) {
    if (FENCE.test(line)) { fenced = !fenced; continue; }
    if (fenced) continue;
    const read = line.replace(SKIPPED, (skipped) => ' '.repeat(skipped.length));
    for (const m of read.matchAll(TAG)) {
      if (!isTag(read, m.index, m[0])) continue;
      const name = m[0].slice(1);
      const key = tagKey(name);
      if (!found.has(key)) found.set(key, { key, name });
    }
  }
  return [...found.values()];
}

// Every tag in these digs with how many of them carry it, the most used
// first and then by name: the chips over the Digs place.
export function tagCounts(digs) {
  const counts = new Map();
  for (const dig of digs) {
    for (const tag of dig.tags ?? tagsIn(dig.text)) {
      const now = counts.get(tag.key);
      if (now) now.count += 1;
      else counts.set(tag.key, { ...tag, name: tag.name.toLowerCase(), count: 1 });
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

// What is being asked for at the caret: a "#" that starts a word and what
// was typed after it. `tags` are the writer's own ({ key, name, count }),
// the most used first. Answers with those that begin with what was typed,
// then those it is inside, and whether what was typed is a tag of its own
// not yet among them (`fresh`). Null when the caret is in no tag.
export function tagQuery(text, caret, tags) {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf('#');
  if (at === -1 || caret - at - 1 > NAME_MAX) return null;
  if (at > 0 && !OPENS.test(before[at - 1])) return null;
  const query = before.slice(at + 1);
  if (!QUERY.test(query)) return null;
  // The tag goes on past the caret: it is being read, not written.
  if (/[\p{L}\p{N}_-]/u.test(text[caret] ?? '')) return null;
  const asked = tagKey(query);
  const starts = tags.filter((t) => t.key.startsWith(asked));
  const holds = asked ? tags.filter((t) => !t.key.startsWith(asked) && t.key.includes(asked)) : [];
  const found = [...starts, ...holds].slice(0, 6);
  const fresh = LETTER.test(query) && !tags.some((t) => t.key === asked);
  if (!found.length && !fresh) return null;
  // A tag already written out in full, with no other it could become.
  if (found.length === 1 && found[0].key === asked && tagWord(found[0].name) === query) return null;
  return { at, query, tags: fresh ? [...found, { key: asked, name: query, fresh: true }] : found };
}

// The words with the tag written where it was asked for, a space after,
// and the caret past it. Shaped as a MarkdownField edit answers.
export function insertTag({ text, end }, at, tag) {
  const written = `#${tagWord(tag.name)} `;
  const next = text.slice(0, at) + written + text.slice(end).replace(/^ /, '');
  return { text: next, start: at + written.length, end: at + written.length };
}

// Whether a dig's words hold what was typed in the Digs place's filter,
// or the name of what the dig is about does.
export function digMatches(dig, query) {
  const asked = String(query ?? '').trim().toLowerCase();
  if (!asked) return true;
  const about = [dig.text, dig.subject?.label, dig.subject?.paper_title, dig.subject?.board_name, dig.project?.name];
  return about.some((words) => String(words ?? '').toLowerCase().includes(asked));
}

// A dig's words as one line to list it by: no Markdown marks, links as
// their labels, and each tag apart from the words around it. Answers with
// the pieces in order: { text } and, for a tag, { text, key }.
export function tagPieces(text) {
  const flat = String(text ?? '')
    .replace(/^\s*```.*$/gm, ' ')
    .replace(/\[([^\]\n]*)\]\((?:[^()\s]|\([^()\s]*\))+\)/g, '$1')
    .replace(/^\s*(?:>|[-*+]\s|\d+\.\s)\s*/gm, '')
    .replace(/^(\s*)#{1,6}\s+/gm, '$1')
    .replace(/(\*\*|__|`|~~)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  const pieces = [];
  let from = 0;
  for (const m of flat.matchAll(TAG)) {
    if (!isTag(flat, m.index, m[0])) continue;
    if (m.index > from) pieces.push({ text: flat.slice(from, m.index) });
    pieces.push({ text: m[0], key: tagKey(m[0]) });
    from = m.index + m[0].length;
  }
  if (from < flat.length) pieces.push({ text: flat.slice(from) });
  return pieces;
}
