import { plainTitle } from './texTitle.js';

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

// ---------------------------------------------------------------- papers
//
// Naming a paper in the same words, with the same sign: "@" and then its
// title. A person's name is short and theirs alone among the few who can be
// named; a title is long, and two papers can share one. So the words keep
// a paper as a link to it, its title for the link's words:
//
//   [@Attention Is All You Need](/paper/3f2a…)
//
// which is all anyone needs to read it: no list is kept beside the words,
// and the service is told nothing. Whoever reads the words is shown the
// title, tinted as a name is, leading to the paper (ui/Markdown.jsx); the
// box they are written in shows the title alone, the address kept out of
// sight, and treats the whole as one thing (ui/MarkdownField.jsx).

const PAPER_ADDRESS = '/paper/[0-9a-f]{32}';
// 1: the title with its "@", 2: the paper's address.
export const PAPER_MENTION = `\\[(@[^\\]\\n]*)\\]\\((${PAPER_ADDRESS})\\)`;
const ADDRESS_ALONE = new RegExp(`^${PAPER_ADDRESS}$`);
const TITLE_MAX = 60;
const PAPERS_MOST = 6;

// Whether a link written as [words](address) names a paper.
export function isPaperMention(words, address) {
  return String(words).startsWith('@') && ADDRESS_ALONE.test(address);
}

// A paper's authors, however it carries them: a list, or a list written out.
function authorsOf(paper) {
  if (Array.isArray(paper.authors)) return paper.authors.map(String);
  try { const read = JSON.parse(paper.authors || '[]'); return Array.isArray(read) ? read.map(String) : []; } catch { return []; }
}

// Under a paper's title in the list: "Vaswani et al. · 2017".
export function paperByline(paper) {
  const authors = authorsOf(paper);
  const by = authors.length <= 2 ? authors.join(', ') : `${authors[0]} et al.`;
  return [by, paper.year].filter(Boolean).join(' · ');
}

// A title as the words carry it: on one line, without the marks that
// would end the link or start another, and cut at a word when it is long.
export function mentionTitle(title) {
  const plain = String(plainTitle(title) ?? '').replace(/[[\]*`]/g, '').replace(/\s+/g, ' ').trim();
  if (plain.length <= TITLE_MAX) return plain;
  const cut = plain.slice(0, TITLE_MAX);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), TITLE_MAX - 20)).replace(/[\s,;:.-]+$/, '')}…`;
}

const wordsOf = (s) => String(s ?? '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);

// The papers asked for at the caret: an "@" that starts a word, and what
// was typed after it, when a paper answers to every word of that, by its
// title, its authors or its year. With nothing typed yet, the first few as
// they came (the newest first). `papers` are { sha256, title, authors,
// year }; `people` are those who can be named here, so a name already
// written is not asked about again. Null when no paper is asked for.
export function paperQuery(text, caret, papers, people = [], most = PAPERS_MOST) {
  const before = text.slice(0, caret);
  const at = before.lastIndexOf('@');
  if (at === -1 || caret - at - 1 > QUERY_MAX) return null;
  if (at > 0 && !/[\s([{>*_~]/.test(before[at - 1])) return null;
  const query = before.slice(at + 1);
  // A paper already named, a person already named, or an "@" on its own.
  if (/[\n\]]/.test(query) || /^\s/.test(query)) return null;
  if (people.some((p) => query.startsWith(p.display_name))) return null;
  const asked = wordsOf(query);
  const found = [];
  for (const paper of papers) {
    if (!paper?.sha256 || !paper.title) continue;
    const title = wordsOf(paper.title);
    const rest = [...authorsOf(paper).flatMap(wordsOf), String(paper.year ?? '')];
    if (!asked.every((word) => title.some((w) => w.startsWith(word)) || rest.some((w) => w.startsWith(word)))) continue;
    // A title that begins as typed comes first, then one that holds every word.
    const rank = asked.length && title.join(' ').startsWith(asked.join(' ')) ? 0 : asked.every((word) => title.some((w) => w.startsWith(word))) ? 1 : 2;
    found.push({ paper, rank });
  }
  if (!found.length) return null;
  found.sort((a, b) => a.rank - b.rank);
  return { at, query, papers: found.slice(0, most).map((f) => f.paper) };
}

// The words with the paper named where it was asked for, a space after,
// and the caret past it. Shaped as a MarkdownField edit answers.
export function insertPaperMention({ text, end }, at, paper) {
  const named = `[@${mentionTitle(paper.title)}](/paper/${String(paper.sha256).slice(0, 32).toLowerCase()}) `;
  const next = text.slice(0, at) + named + text.slice(end).replace(/^ /, '');
  return { text: next, start: at + named.length, end: at + named.length };
}

// Where papers are named in the words: for each, where it starts, where
// its title starts ("@") and ends, and where it ends. Between `start` and
// `title`, and between `titleEnd` and `end`, is what the writing box keeps
// out of sight.
export function paperMentionsIn(text) {
  const found = [];
  if (!text.includes('[@')) return found;
  for (const m of text.matchAll(new RegExp(PAPER_MENTION, 'g'))) {
    found.push({ start: m.index, title: m.index + 1, titleEnd: m.index + 1 + m[1].length, end: m.index + m[0].length });
  }
  return found;
}

// The writing box treats a paper named as one thing, since half of it
// cannot be seen. Each of these is asked with the caret, and answers null
// where the caret is at no paper's edge and the browser does as it would.

// Where something typed or pasted goes: never into what is out of sight,
// and after the title, not onto its end.
export function mentionInsertAt(text, caret) {
  for (const m of paperMentionsIn(text)) {
    if (caret === m.title) return m.start;
    if (caret >= m.titleEnd && caret < m.end) return m.end;
  }
  return caret;
}

// What Backspace (or, forward, Delete) takes away, as [from, to]: the
// whole paper from either end of its title; from just outside it, the
// character beyond, as it would were the hidden part not there.
export function mentionDeletion(text, caret, backward) {
  const whole = (from, to) => [from, to];
  // One character, a pair where it is written as two.
  const before = (at) => (at <= 0 ? [0, 0] : [at - (/[\uDC00-\uDFFF]/.test(text[at - 1]) && at > 1 ? 2 : 1), at]);
  const after = (at) => (at >= text.length ? [at, at] : [at, at + (/[\uD800-\uDBFF]/.test(text[at]) && at + 1 < text.length ? 2 : 1)]);
  for (const m of paperMentionsIn(text)) {
    if (backward) {
      if (caret === m.title) return before(m.start);
      if (caret === m.title + 1 || (caret >= m.titleEnd && caret <= m.end)) return whole(m.start, m.end);
    } else {
      if (caret === m.start || caret === m.title) return whole(m.start, m.end);
      if (caret >= m.titleEnd && caret < m.end) return after(m.end);
    }
  }
  return null;
}

// Where the caret is put before an arrow key moves it one step, so the
// step crosses what is out of sight in one.
export function mentionStep(text, caret, forward) {
  for (const m of paperMentionsIn(text)) {
    if (forward) {
      if (caret === m.start) return m.title;
      if (caret >= m.titleEnd && caret < m.end - 1) return m.end - 1;
    } else {
      if (caret === m.title) return m.start;
      if (caret > m.titleEnd + 1 && caret <= m.end) return m.titleEnd + 1;
    }
  }
  return null;
}
