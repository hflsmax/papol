// What the marks of Markdown do, as it is typed, for the writing box
// (ui/MarkdownField.jsx): where each mark's look begins and ends in the
// words, the marks themselves kept faint. The words are left as written;
// the box draws these over them.

import { isTag, TAG_SOURCE } from './digTags.js';
import { isPaperMention, mentionPattern } from './mentions.js';

// The same inline marks as Markdown.jsx renders, in the same order.
const INLINE = new RegExp([
  '(`)([^`\\n]+)(`)', // 1-3: code
  '(\\*\\*)([^*\\n]+)(\\*\\*)', // 4-6: bold
  '(__)([^_\\n]+)(__)', // 7-9: bold
  '(\\*)([^*\\n]+)(\\*)', // 10-12: italic
  '(_)([^_\\n]+)(_)', // 13-15: italic
  '(~~)([^~\\n]+)(~~)', // 16-18: struck
  '(\\[)([^\\]\\n]*)(\\]\\()([^)\\s]+)(\\))', // 19-23: link
].join('|'), 'g');

// `named` is the pattern of the people named in the words (mentions.js),
// each drawn as a mention. With `tags`, a "#word" is drawn as a tag
// (digTags.js): in the words of a dig being written by its writer. `at` is
// where `text` starts in the words, and `out` takes what is found.
function inline(out, text, at, depth = 0, named = null, tags = false) {
  const re = new RegExp(`${INLINE.source}|(${named ?? '(?!)'})${tags ? `|(${TAG_SOURCE})` : ''}`, 'gu');
  const put = (from, length, cls, more) => { if (length) out.push({ from: at + from, to: at + from + length, cls, ...more }); };
  let m;
  while ((m = re.exec(text)) !== null) {
    if (m[25] && !isTag(text, m.index, m[25])) {
      re.lastIndex = m.index + 1;
      continue;
    }
    // Underscores inside a word are part of the word, as Markdown.jsx has it.
    if ((m[7] || m[13]) && (/\w/.test(text[m.index - 1] || '') || /\w/.test(text[m.index + m[0].length] || ''))) {
      re.lastIndex = m.index + 1;
      continue;
    }
    const i = m.index;
    // An opening mark, what it holds (read for marks of its own), a closing mark.
    const around = (open, held, close, cls, deep = true) => {
      put(i, open.length, 'mdf-mark');
      put(i + open.length, held.length, cls);
      if (deep && depth < 3) inline(out, held, at + i + open.length, depth + 1, named, cls === 'mdf-link' ? false : tags);
      put(i + open.length + held.length, close.length, 'mdf-mark');
    };
    if (m[25]) put(i, m[25].length, 'mdf-tag');
    else if (m[24]) put(i, m[24].length, 'mdf-mention');
    else if (m[1]) around(m[1], m[2], m[3], 'mdf-code', false);
    else if (m[4] || m[7]) around(m[4] ?? m[7], m[5] ?? m[8], m[6] ?? m[9], 'mdf-b');
    else if (m[10] || m[13]) around(m[10] ?? m[13], m[11] ?? m[14], m[12] ?? m[15], 'mdf-i');
    else if (m[16]) around(m[16], m[17], m[18], 'mdf-s');
    // A paper named with "@": its title stands for the whole of its link,
    // the rest kept in the words and out of sight.
    else if (isPaperMention(m[20], m[22])) put(i, m[0].length, 'mdf-mention is-paper', { show: m[20] });
    else around(m[19], m[20], m[21] + m[22] + m[23], 'mdf-link');
  }
}

const HEADING = /^(\s*#{1,6}\s+)(.*)$/;
const QUOTE = /^(\s*>\s?)(.*)$/;
const ITEM = /^(\s*(?:[-*+]|\d+[.)])\s+)(.*)$/;
const RULE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
const FENCE = /^\s*```/;

// Each look in the words, as { from, to, cls }, in the order they begin,
// one that holds another before it. One with `show` is drawn as that alone,
// in place of what it covers.
export function markdownMarks(text, names = [], { tags = false } = {}) {
  const named = mentionPattern(names);
  const out = [];
  let fenced = false;
  let at = 0;
  for (const line of text.split('\n')) {
    const whole = (cls) => { if (line) out.push({ from: at, to: at + line.length, cls }); };
    // A mark that opens the line, and the rest of it, in the mark's look.
    const led = (m, cls) => {
      out.push({ from: at, to: at + m[1].length, cls: 'mdf-mark' });
      if (cls && m[2]) out.push({ from: at + m[1].length, to: at + line.length, cls });
      inline(out, m[2], at + m[1].length, 0, named, tags);
    };
    let m;
    if (FENCE.test(line)) { fenced = !fenced; whole('mdf-mark'); }
    else if (fenced) whole('mdf-code mdf-block');
    else if (RULE.test(line)) whole('mdf-mark');
    else if ((m = HEADING.exec(line))) led(m, 'mdf-h');
    else if ((m = QUOTE.exec(line))) led(m, 'mdf-q');
    else if ((m = ITEM.exec(line))) led(m, null);
    else inline(out, line, at, 0, named, tags);
    at += line.length + 1;
  }
  return out.sort((a, b) => a.from - b.from || b.to - a.to);
}
