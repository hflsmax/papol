// Naming a friend in words being written: "@Ana Reyes". Pure, so the
// picker (ui/MentionPicker.jsx) can be tested without a browser.
//
// The words keep the name as plain text, as everything typed is kept;
// who it names is carried beside them, as a list of people, and the
// service keeps only those whose name is still in the words
// (cloudflare/src/routes/threads.ts).

const QUERY_MAX = 40;

// What is being asked for at the caret: an "@" that starts a word, and
// what was typed after it, when anyone answers to that. `people` are
// users ({ uuid, display_name }). Null when the caret is in no mention.
export function mentionQuery(text, caret, people) {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf('@');
  if (at === -1 || caret - at - 1 > QUERY_MAX) return null;
  if (at > 0 && !/[\s([{>*_~]/.test(before[at - 1])) return null;
  const query = before.slice(at + 1);
  if (query.includes('\n')) return null;
  const asked = query.toLowerCase();
  // A name already written out in full is finished, not asked for.
  if (people.some((p) => p.display_name === query)) return null;
  const found = people.filter((p) => {
    const name = p.display_name.toLowerCase();
    return name.startsWith(asked) || name.split(/\s+/).some((word) => word.startsWith(asked));
  });
  // Names that begin with what was typed come before ones it is inside.
  found.sort((a, b) => Number(b.display_name.toLowerCase().startsWith(asked)) - Number(a.display_name.toLowerCase().startsWith(asked)));
  return found.length ? { at, query, people: found } : null;
}

// The words with the person named where they were asked for, a space
// after, and the caret past it. Shaped as a MarkdownField edit answers.
export function insertMention({ text, end }, at, person) {
  const named = `@${person.display_name} `;
  const next = text.slice(0, at) + named + text.slice(end).replace(/^ /, '');
  return { text: next, start: at + named.length, end: at + named.length };
}

// Of the people picked ({ uuid, name }), those the words still name.
export function mentionedIn(text, picked) {
  const seen = new Set();
  return picked.filter((p) => String(text ?? '').includes(`@${p.name}`) && !seen.has(p.uuid) && seen.add(p.uuid));
}

// A pattern that finds any of these names after an "@", the longest
// first so "Ana Reyes" is not read as "Ana". Null for no names.
export function mentionPattern(names) {
  const list = [...new Set(names.filter(Boolean))].sort((a, b) => b.length - a.length);
  if (!list.length) return null;
  return `@(?:${list.map((name) => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`;
}
