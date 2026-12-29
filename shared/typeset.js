// The punctuation a keyboard types, set as a printer would set it, for
// words a person wrote and Papol shows as prose: quotation marks and
// apostrophes curl, and three full stops are one ellipsis. Only what is
// shown changes; the words as written are kept, and are what an edit box
// opens on. Code, addresses and names are never passed through here.
//
// A mark after a digit is left alone: it may be feet, inches or a prime.
const OPENS_AFTER = /[\s([{\u2014\u2013\u2018\u201C/-]/;

// `afterMark` says the text follows something already set (a bold run, a
// link), so a quotation mark at its very start closes rather than opens.
export function typeset(text, { afterMark = false } = {}) {
  const words = String(text ?? '');
  if (!/['".]/.test(words)) return words;
  let out = '';
  for (let i = 0; i < words.length; i++) {
    const c = words[i];
    if (c === '.' && words.startsWith('...', i) && words[i + 3] !== '.' && words[i - 1] !== '.') {
      out += '\u2026';
      i += 2;
      continue;
    }
    if (c !== '"' && c !== "'") { out += c; continue; }
    const before = i === 0 ? (afterMark ? 'x' : ' ') : words[i - 1];
    const after = words[i + 1] ?? ' ';
    if (/\d/.test(before)) { out += c; continue; }
    const opens = OPENS_AFTER.test(before) && !/\s/.test(after);
    if (c === '"') out += opens ? '\u201C' : '\u201D';
    // An apostrophe at a word's head ('90s, 'tis) curls the closing way.
    else out += opens && !/\d/.test(after) ? '\u2018' : '\u2019';
  }
  return out;
}
