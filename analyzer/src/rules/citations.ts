// Citation markers in the text, each tied to the bibliography entry it
// names.
//
// A paper cites one way, and which way is decided by the paper rather than
// assumed: each way the analyzer knows is tried, only what names entries
// that exist counts, and the way that found the most is the paper's. That
// is what keeps "a = [4, 5, 6] mm" from becoming three citations in a paper
// that cites with (1, 2), and equation numbers "(3)" from becoming
// citations in one that cites with [3].

import { least, most } from "./numbers";
import type { Entry, Bibliography } from "./bibliography";
import { normalizeName, unspaced } from "./bibliography";
import { boxesOf, offsetIn, scannedPage, type Box, type Flow, type Layout, type Line } from "./layout";
import {
  CITE_AUTHOR_YEAR_GROUP, CITE_AUTHOR_YEAR_NARRATIVE, CITE_BRACKET, CITE_BRACKET_NOTATION, CITE_BRACKET_RANGE, CITE_BRACKET_SCANNED, CITE_LABEL, CITE_PAREN, CITE_SUPERSCRIPT, CITE_UNLISTED, NOT_A_NAME,
} from "./registry";
import type { Trace } from "./trace";
import type { Citation } from "../../../cloudflare/src/papers/reading";

interface Hit { rule: string; entries: Entry[]; label: string; boxes: Box[]; page: number }

// A way of citing is kept where it found at least this many citations.
const LEAST_HITS = 3;

// "1, 4–6" → [1, 4, 5, 6]. Ranges longer than this are a misreading.
const LONGEST_RANGE = 40;
function numbersOf(list: string): number[] | null {
  const out: number[] = [];
  for (const part of list.split(/[,;]/)) {
    const range = part.trim().split(/\s*[-–—]\s*/);
    if (range.some((r) => !/^\d{1,4}$/.test(r))) return null;
    if (range.length === 1) out.push(Number(range[0]));
    else {
      const [a, b] = range.map(Number);
      if (!(b > a) || b - a > LONGEST_RANGE) return null;
      for (let n = a; n <= b; n += 1) out.push(n);
    }
  }
  return out;
}

function numbered(bibliography: Bibliography): Map<number, Entry> {
  const map = new Map<number, Entry>();
  bibliography.entries.forEach((entry, i) => map.set(entry.number ?? i + 1, entry));
  return map;
}

// ------------------------------------------------------------ numeric ways

const EQUATION_BEFORE = /\b(?:Eqs?|Equations?|equations?|eqs?|Eqn|eqn|Fig|Figs|Figure|Figures|Table|Section|Sec|Step|step|Chapter|Theorem|Lemma|Rule|rule)\.?\s*$/;

function bracketHits(flows: Flow[], byNumber: Map<number, Entry>, size: (p: number) => [number, number], scanned: (page: number) => boolean, trace: Trace): Hit[] {
  const hits: Hit[] = [];
  // One number in brackets on a line read whole (ocr.ts), and whether it
  // is set as the paper's notation is (citation.bracket-notation).
  const lone: { hit: Hit; number: number; notation: boolean }[] = [];
  const set = new RegExp(`^(?:${CITE_BRACKET_NOTATION.pattern!.source})`, "u");
  for (const flow of flows) {
    const re = new RegExp(CITE_BRACKET.pattern!.source, "g");
    const joined = new RegExp(CITE_BRACKET_RANGE.pattern!.source, "y");
    const claimed: [number, number][] = [];
    let m: RegExpExecArray | null;
    while ((m = re.exec(flow.text))) {
      let numbers = numbersOf(m.groups!.list), rule = CITE_BRACKET.id;
      // Each end of a range in brackets of its own, "[12]–[17]"
      // (citation.bracket-range): one marker, and every entry between.
      // Where the two do not make a range, each is read alone as before.
      joined.lastIndex = m.index;
      const pair = joined.exec(flow.text);
      const between = pair && numbersOf(`${pair.groups!.from}–${pair.groups!.to}`);
      if (pair && between && between.every((n) => byNumber.has(n))) {
        m = pair; numbers = between; rule = CITE_BRACKET_RANGE.id;
        re.lastIndex = m.index + m[0].length;
      }
      if (!numbers?.length || numbers.some((n) => !byNumber.has(n))) continue;
      const boxes = boxesOf(flow, m.index, m.index + m[0].length, size);
      if (!boxes.length) continue;
      claimed.push([m.index, m.index + m[0].length]);
      const hit: Hit = { rule, entries: numbers.map((n) => byNumber.get(n)!), label: m[0], boxes, page: boxes[0].page };
      hits.push(hit);
      if (/^\[\s*\d+\s*\]$/.test(m[0]) && flow.at[m.index]?.line?.runs.every((run) => run.whole)) {
        const from = flow.text[m.index - 1] === "[" ? m.index - 1 : m.index;
        lone.push({ hit, number: numbers[0], notation: set.test(flow.text.slice(from, m.index + m[0].length + 1).replace(/\s/g, "")) });
      }
    }
    // On a scanned page, what OCR made of one (citation.bracket-scanned):
    // "[ll]" for [11], "[22, 231." for [22, 23], "[IO, 1.51" for [10, 15].
    const misread = new RegExp(CITE_BRACKET_SCANNED.pattern!.source, "gu");
    while ((m = misread.exec(flow.text))) {
      const from = m.index, to = m.index + m[0].length;
      const line = flow.at[from]?.line;
      if (!line || !scanned(line.page) || claimed.some(([a, b]) => from < b && to > a)) continue;
      const numbers = numbersOf(m.groups!.list.replace(/[lI|]/g, "1").replace(/O/g, "0").replace(/\./g, ""));
      if (!numbers?.length || numbers.some((n) => !byNumber.has(n))) continue;
      const boxes = boxesOf(flow, from, to, size);
      if (!boxes.length) continue;
      hits.push({ rule: CITE_BRACKET_SCANNED.id, entries: numbers.map((n) => byNumber.get(n)!), label: m[0], boxes, page: boxes[0].page });
    }
  }
  // The paper's own brackets, and every lone bracket of a number that is
  // mostly so set.
  const dropped = new Set<Hit>();
  for (const number of new Set(lone.map((l) => l.number))) {
    const all = lone.filter((l) => l.number === number), notation = all.filter((l) => l.notation);
    for (const l of notation.length >= 2 && 2 * notation.length > all.length ? all : notation) dropped.add(l.hit);
  }
  for (const hit of dropped) trace.add(CITE_BRACKET_NOTATION.id, hit.page, hit.label, hit.boxes);
  return dropped.size ? hits.filter((hit) => !dropped.has(hit)) : hits;
}

function parenHits(flows: Flow[], byNumber: Map<number, Entry>, size: (p: number) => [number, number]): Hit[] {
  const hits: Hit[] = [];
  for (const flow of flows) {
    const re = new RegExp(CITE_PAREN.pattern!.source, "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(flow.text))) {
      const numbers = numbersOf(m.groups!.list);
      if (!numbers?.length || numbers.some((n) => !byNumber.has(n))) continue;
      if (EQUATION_BEFORE.test(flow.text.slice(Math.max(0, m.index - 14), m.index))) continue;
      // A number that is all its line holds is a display equation's.
      const alone = flow.at[m.index];
      if (alone && alone.line.text.trim() === m[0].trim()) continue;
      // A number set alone at the right of its line is an equation's.
      const end = flow.at[m.index + m[0].length - 1], start = flow.at[m.index];
      if (end && start && end.line === start.line && start.char > 0) {
        const line = start.line, run = line.runs[line.chars[start.char]?.run ?? 0];
        const before = line.chars.slice(0, start.char).map((c) => line.runs[c.run]).filter(Boolean).pop();
        const trailing = end.char >= line.text.trimEnd().length - 1;
        if (trailing && before && run && run.x - (before.x + before.width) > 2 * line.size) continue;
      }
      const boxes = boxesOf(flow, m.index, m.index + m[0].length, size);
      if (!boxes.length) continue;
      hits.push({ rule: CITE_PAREN.id, entries: numbers.map((n) => byNumber.get(n)!), label: m[0], boxes, page: boxes[0].page });
    }
  }
  return hits;
}

const UNIT = /(?:^|\s)(?:m|cm|mm|µm|μm|nm|km|s|ms|kg|g|N|J|Pa|kPa|MPa|GPa|W|K|Hz|mol|L|m\/s|N\/m)$/;
const MATH_FONT = /math|cmmi|cmsy|symbol|cmex|msbm|stix.*math/i;

function superscriptHits(layout: Layout, skip: Set<Line>, byNumber: Map<number, Entry>): Hit[] {
  const hits: Hit[] = [];
  for (const page of layout.pages) {
    for (const line of page.lines) {
      if (line.furniture || skip.has(line)) continue;
      const tokens: { start: number; end: number }[] = [];
      line.runs.forEach((run, i) => {
        if (!run.sup) return;
        const last = tokens[tokens.length - 1];
        if (last && last.end === i) last.end = i + 1; else tokens.push({ start: i, end: i + 1 });
      });
      // A line of names with a note mark after them is an author list.
      if (page.number === 1 && tokens.length >= 1) {
        const words = line.text.split(/\s+/).filter((w) => /\p{L}/u.test(w));
        if (words.length && words.filter((w) => /^\p{Lu}/u.test(w)).length >= 0.6 * words.length) continue;
      }
      for (const token of tokens) {
        const runs = line.runs.slice(token.start, token.end);
        const text = runs.map((r) => r.text).join("").replace(/\s+/g, "");
        const m = CITE_SUPERSCRIPT.pattern!.exec(text);
        if (!m) continue;
        const before = line.runs.slice(0, token.start).filter((r) => !r.sup && !r.sub);
        const prev = before[before.length - 1];
        // At the start of a line it is a footnote's mark; after a digit,
        // a unit or a mathematical symbol, a power.
        if (!prev) continue;
        const prevText = before.map((r) => r.text).join("");
        if (/\d\s*$/.test(prevText) || UNIT.test(prevText.trimEnd()) || MATH_FONT.test(prev.font)) continue;
        // In mathematics: after a variable (one italic letter), or after a
        // bracket on a line that has an operator on it.
        if (prev.italic && /(?:^|\s)\p{L}\s*$/u.test(prevText)) continue;
        if (/\b(?:sin|cos|tan|cot|sec|csc|sinh|cosh|tanh|log|ln|exp)\s*$/.test(prevText)) continue;
        if (/[)\]}|]\s*$/.test(prevText) && /[=+−×÷±√∑∫≤≥≈]/.test(line.text)) continue;
        const numbers = numbersOf(m.groups!.list);
        if (!numbers?.length || numbers.some((n) => !byNumber.has(n))) continue;
        // To the last figure: a run's width runs on over the blank after it.
        const x0 = least(runs.map((r) => r.x)), x1 = most(runs.map((r) => r.x + offsetIn(r, r.text.trimEnd().length)));
        const top = least(runs.map((r) => r.baseline - r.size * 0.8)), bottom = most(runs.map((r) => r.baseline + r.size * 0.22));
        const box = { page: page.number, x: x0 / page.width, y: top / page.height, w: (x1 - x0) / page.width, h: (bottom - top) / page.height };
        hits.push({ rule: CITE_SUPERSCRIPT.id, entries: numbers.map((n) => byNumber.get(n)!), label: text, boxes: [box], page: page.number });
      }
    }
  }
  return hits;
}

// --------------------------------------------------------- author–year way

// What may stand before the names in a group: "(see, e.g., Lee 2020)".
const LEAD = /^\s*(?:(?:see|See|e\.g\.|cf\.|i\.e\.|and|also)[,]?\s+)+/;

const YEARS = String.raw`(?:1[5-9]\d\d|20\d\d)[a-z]?(?:\s*[,;]\s*(?:(?:1[5-9]\d\d|20\d\d)[a-z]?|[a-z]\b))*`;
const YEAR_ITEM = /(?:1[5-9]\d\d|20\d\d)[a-z]?|\b[a-z]\b/g;

// The entries a first author and a list of years name. A year without its
// letter where the bibliography gives two works that year names the first;
// a letter names the work lettered so, or else the n-th of that year.
function lookup(entries: Entry[], names: string, years: string[]): Entry[] {
  // TeX's ring of "Å" can come back before its letter, as its own
  // character: "[ ˚Agotnes et al., 2013]".
  const people = unspaced(names.replace(/[´`ˆ˜¨˘ˇ˚˝](?=\p{Lu})/gu, "")).replace(/['’]s\b/gu, "").replace(/\s+,/g, ",").replace(/,\s*$/, "").replace(/\bet al\.?/g, "").split(/\s(?:and|&)\s|,\s/).map((n) => n.trim()).filter(Boolean);
  const firstWords = (people[0] ?? "").split(/\s+/).filter((w) => /^\p{Lu}/u.test(w) || /^(?:van|von|de|der|den|du|la|le|da|di)$/.test(w));
  const first = normalizeName(firstWords.join(" "));
  const second = people[1] ? normalizeName(people[1].split(/\s+/).pop() ?? "") : null;
  if (!first || NOT_A_NAME.has(firstWords[0] ?? "")) return [];
  // "van den Bos" is cited whole and listed under "Bos": one name ending
  // the other counts.
  const same = (a: string, b: string) => a === b || (Math.min(a.length, b.length) >= 3 && (a.endsWith(b) || b.endsWith(a)));
  const byAuthor = entries.filter((e) => e.surnames[0] && same(e.surnames[0], first));
  // Where none of those is of the year, a scan's misread letter ("Toffofi",
  // "Landuer") or two authors cited in the other order ("Landauer and
  // Keyes" for "Keyes, R. W., and Landuer, R."): every name cited is one of
  // the entry's, a letter apart at most, and the entry has no others.
  const cited = [first, ...people.slice(1).map((p) => normalizeName(p.split(/\s+/).pop() ?? ""))].filter(Boolean);
  const near = (a: string, b: string) => same(a, b) || (Math.min(a.length, b.length) >= 5 && oneEditApart(a, b));
  const byNames = entries.filter((e) => e.surnames.length === cited.length
    && cited.every((c) => e.surnames.some((s) => near(s, c))) && e.surnames.every((s) => cited.some((c) => near(s, c))));
  const out: Entry[] = [];
  let lastYear: number | null = null;
  for (const item of years) {
    const letterOnly = /^[a-z]$/.test(item);
    const year: number | null = letterOnly ? lastYear : Number(item.slice(0, 4));
    const letter = letterOnly ? item : item.slice(4);
    if (!year) continue;
    lastYear = year;
    let candidates = byAuthor.filter((e) => e.year === year);
    if (!candidates.length) candidates = byNames.filter((e) => e.year === year);
    if (second && candidates.length > 1) {
      const withSecond = candidates.filter((e) => e.surnames[1] && same(e.surnames[1], second));
      if (withSecond.length) candidates = withSecond;
    }
    if (!candidates.length) continue;
    const lettered = letter ? candidates.find((e) => e.yearSuffix === letter) ?? candidates[letter.charCodeAt(0) - 97] : candidates[0];
    if (lettered) out.push(lettered);
  }
  return out;
}

function oneEditApart(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

// Which entries a marker's names and years mean: the bibliography's, or,
// where the file has none, the works the text itself names (unlisted).
type Find = (names: string, years: string[]) => Entry[];

// A year of first publication set before the edition cited, Chicago's
// "(Dewey [1934] 2005, 3)": the edition's year is the entry's, so the
// first is blanked, and every offset stays where it was.
const FIRST_PUBLISHED = /\[(?:1[5-9]\d\d|20\d\d)\](?=\s*(?:1[5-9]\d\d|20\d\d))/g;

function authorYearHits(flows: Flow[], find: Find, size: (p: number) => [number, number], lead = LEAD): Hit[] {
  const hits: Hit[] = [];
  for (const flow of flows) {
    const claimed: [number, number][] = [];
    const group = new RegExp(CITE_AUTHOR_YEAR_GROUP.pattern!.source, "gu");
    let m: RegExpExecArray | null;
    while ((m = group.exec(flow.text))) {
      const inner = m.groups!.group;
      const innerStart = m.index + 1;
      let offset = 0, names = "";
      for (const part of inner.split(";")) {
        const partStart = innerStart + offset;
        offset += part.length + 1;
        const text = part.replace(FIRST_PUBLISHED, (s) => " ".repeat(s.length)).replace(lead, (s) => " ".repeat(s.length));
        const parsed = /^(?<lead>\s*)(?<names>(?:(?:van|von|de|der|den|du|la|le|da|di|del|dos|ten|ter)\s+)*[´`ˆ˜¨˘ˇ˚˝]?[\p{Lu}][^0-9]*?)?[,]?\s*(?<years>(?:(?:1[5-9]\d\d|20\d\d)[a-z]?)(?:\s*,\s*(?:(?:1[5-9]\d\d|20\d\d)[a-z]?|[a-z]\b))*)/u.exec(text);
        if (!parsed?.groups?.years) continue;
        if (parsed.groups.names) names = parsed.groups.names.trim();
        if (!names) continue;
        const found = find(names, parsed.groups.years.match(YEAR_ITEM) ?? []);
        if (!found.length) continue;
        const from = partStart + parsed.groups.lead.length, to = partStart + parsed[0].length;
        const boxes = boxesOf(flow, from, to, size);
        if (!boxes.length) continue;
        claimed.push([from, to]);
        hits.push({ rule: CITE_AUTHOR_YEAR_GROUP.id, entries: found, label: flow.text.slice(from, to).trim(), boxes, page: boxes[0].page });
      }
    }
    const narrative = new RegExp(CITE_AUTHOR_YEAR_NARRATIVE.pattern!.source, "gu");
    while ((m = narrative.exec(flow.text))) {
      const from = m.index, to = m.index + m[0].length;
      if (claimed.some(([a, b]) => from < b && to > a)) continue;
      const found = find(m.groups!.names, m.groups!.years.match(YEAR_ITEM) ?? []);
      if (!found.length) continue;
      // A word between the name and its years ("Toffoli suggests (1981)")
      // is not the citation's: the name and the years are boxed apart.
      const between = m.groups!.between;
      const boxes = between
        ? [...boxesOf(flow, from, from + m.groups!.names.length, size), ...boxesOf(flow, from + m.groups!.names.length + between.length + 1, to, size)]
        : boxesOf(flow, from, to, size);
      if (!boxes.length) continue;
      hits.push({ rule: CITE_AUTHOR_YEAR_NARRATIVE.id, entries: found, label: m[0], boxes, page: boxes[0].page });
    }
    // Letter-spaced, as OCR reads it back: "F r e d k i n a n d T o f f o l i
    // (1982) a n d T o f f o l i (1981)". The spaces between words are lost
    // with the rest, so a name is where a capital starts, and an "and"
    // before a capital joins two.
    const spelled = new RegExp(String.raw`(?<!\S)((?:\p{L} ){2,}\p{L}) [[(](?<years>${YEARS})[\])]`, "gu");
    while ((m = spelled.exec(flow.text))) {
      const letters = m[1].replace(/ /g, "");
      const start = letters.search(/\p{Lu}/u);
      if (start < 0) continue;
      const names = letters.slice(start).replace(/and(?=\p{Lu})/gu, " and ");
      const found = find(names, m.groups!.years.match(YEAR_ITEM) ?? []);
      if (!found.length) continue;
      const from = m.index + start * 2, to = m.index + m[0].length;
      const boxes = boxesOf(flow, from, to, size);
      if (!boxes.length) continue;
      hits.push({ rule: CITE_AUTHOR_YEAR_NARRATIVE.id, entries: found, label: flow.text.slice(from, to), boxes, page: boxes[0].page });
    }
  }
  return hits;
}

function labelHits(flows: Flow[], entries: Entry[], size: (p: number) => [number, number]): Hit[] {
  const byLabel = new Map(entries.filter((e) => e.label).map((e) => [e.label!, e]));
  const hits: Hit[] = [];
  for (const flow of flows) {
    const re = new RegExp(CITE_LABEL.pattern!.source, "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(flow.text))) {
      const labels = m.groups!.list.split(/\s*,\s*/);
      if (!labels.every((l) => byLabel.has(l))) continue;
      const boxes = boxesOf(flow, m.index, m.index + m[0].length, size);
      if (!boxes.length) continue;
      hits.push({ rule: CITE_LABEL.id, entries: labels.map((l) => byLabel.get(l)!), label: m[0], boxes, page: boxes[0].page });
    }
  }
  return hits;
}

// ------------------------------------------------ with no list in the file

// A file may cite and hold no reference list: a book taken from its
// publisher chapter by chapter without the References, an excerpt, a
// chapter of a collection. "(Sharp 2015, 77–97)" still says who and when,
// and the Worker can find the work in the list the paper's registry keeps
// (cloudflare/src/papers/unlisted.ts). With no entry to check a marker
// against, the names themselves must read as names: one to three
// capitalized words a person, people joined as a citation joins them, and
// nothing else in the part but a lead-in.
const PARTICLE = String.raw`(?:van|von|de|der|den|du|la|le|da|di|del|dos|ten|ter)`;
const PERSON = String.raw`(?:${PARTICLE}\s+)*\p{Lu}[\p{L}'’-]+(?:\s\p{Lu}[\p{L}'’-]+){0,2}`;
const PEOPLE = new RegExp(String.raw`^(?<people>${PERSON}(?:,\s${PERSON}){0,4}(?:,?\s(?:and|&)\s${PERSON})?)(?<others>\set\sal\.?)?(?:['’]s)?,?$`, "u");
// "(see also Lopes 2010)", "(Darley 2000; as quoted in Lopes 2010, 117)",
// "(Knizia, quoted in Chalkey 2008)": the work cited is the last named.
const UNLISTED_LEAD = new RegExp(String.raw`^\s*(?:\p{Lu}[\p{L}'’-]+,\s(?=(?:as\s)?(?:quoted|cited)\s))?(?:(?!${PARTICLE}\s)(?:[Ss]ee|[Cc]f\.|e\.g\.|i\.e\.|and|also|but|though|as|quoted|cited|in|by|from|following|after|contra|pace|compare|esp\.|especially|for\sexample|for\sinstance)[,:]?\s+)+`, "u");
// A capitalized word before a year in parentheses that is a publisher's
// imprint, not a writer: "Oxford University Press (2020)" at a chapter's foot.
const IMPRINT = new Set(["Press", "University", "Publishers", "Publishing", "Books", "Verlag", "Inc", "Ltd", "Company", "Corporation", "Association", "Society", "Edition"]);
// Fewer different works than this, and the paper does not cite by author
// and year: a date in parentheses after a capital is not a way of citing.
const LEAST_UNLISTED = 5;

// The works the text names, each made an entry the first time it is named:
// "Sharp 2015", "Robson and Meskin 2016", "Nguyen 2017c". Two markers mean
// one work when they name the same people, the same year and letter.
function unlistedWorks(): { find: Find; entries: Entry[] } {
  const entries: Entry[] = [];
  const known = new Map<string, Entry>();
  const find: Find = (names, years) => {
    const cleaned = unspaced(names.replace(/[´`ˆ˜¨˘ˇ˚˝](?=\p{Lu})/gu, "")).replace(/\s+/g, " ").trim();
    const parsed = PEOPLE.exec(cleaned);
    if (!parsed) return [];
    const people = parsed.groups!.people.split(/,?\s(?:and|&)\s|,\s/).map((n) => n.trim()).filter(Boolean);
    const words = people[0].split(" ");
    if (people.some((person) => person.split(" ").some((w) => NOT_A_NAME.has(w) || IMPRINT.has(w)))) return [];
    const surnames = people.map(normalizeName).filter(Boolean);
    if (surnames.length !== people.length || normalizeName(words[words.length - 1]).length < 2) return [];
    const others = Boolean(parsed.groups!.others);
    const said = `${people.length > 2 ? `${people.slice(0, -1).join(", ")}, and ${people[people.length - 1]}` : people.join(" and ")}${others ? " et al." : ""}`;
    const out: Entry[] = [];
    let lastYear: number | null = null;
    for (const item of years) {
      const letterOnly = /^[a-z]$/.test(item);
      const year: number | null = letterOnly ? lastYear : Number(item.slice(0, 4));
      const letter = letterOnly ? item : item.slice(4);
      if (!year) continue;
      lastYear = year;
      const id = `${surnames.join("+")}${others ? "+" : ""} ${year}${letter}`;
      let entry = known.get(id);
      if (!entry) {
        entry = {
          key: `c${entries.length}`, index: entries.length, number: null, label: null, raw: `${said} ${year}${letter}`, lines: [],
          title: null, authors: people, surnames, year, yearSuffix: letter, journal: null, doi: null, arxiv_id: null, page: 0, y: 0, unlisted: true,
        };
        known.set(id, entry);
        entries.push(entry);
      }
      out.push(entry);
    }
    return out;
  };
  return { find, entries };
}

/**
 * The citations of a paper whose file holds no reference list, and the
 * works they name, which stand in for the list (citation.unlisted).
 */
function findUnlisted(layout: Layout, flows: Flow[], trace: Trace): { citations: Citation[]; works: Entry[] } {
  const size = (page: number): [number, number] => [layout.pages[page - 1].width, layout.pages[page - 1].height];
  const { find, entries } = unlistedWorks();
  const hits = authorYearHits(flows, find, size, UNLISTED_LEAD);
  if (entries.length < LEAST_UNLISTED) return { citations: [], works: [] };
  return {
    works: entries,
    citations: hits.map((hit) => {
      trace.add(CITE_UNLISTED.id, hit.page, `${hit.label} → ${hit.entries.map((e) => e.raw).join("; ")}`, hit.boxes);
      return { keys: hit.entries.map((e) => e.key), label: hit.label, inferred: false, boxes: hit.boxes };
    }),
  };
}

// ------------------------------------------------------------- the whole

/**
 * Every citation marker, and, where the file has no reference list, the
 * works the markers name in its place.
 */
export function findCitations(layout: Layout, flows: Flow[], bibliography: Bibliography, trace: Trace): { citations: Citation[]; works: Entry[] } {
  if (!bibliography.entries.length) return findUnlisted(layout, flows, trace);
  return { citations: listedCitations(layout, flows, bibliography, trace), works: [] };
}

function listedCitations(layout: Layout, flows: Flow[], bibliography: Bibliography, trace: Trace): Citation[] {
  const size = (page: number): [number, number] => [layout.pages[page - 1].width, layout.pages[page - 1].height];
  const ways: Hit[][] = [];
  if (bibliography.numbering === "bracket" || bibliography.numbering === "number") {
    const byNumber = numbered(bibliography);
    ways.push(bracketHits(flows, byNumber, size, (page) => scannedPage(layout.pages[page - 1]), trace), parenHits(flows, byNumber, size), superscriptHits(layout, bibliography.lines, byNumber));
  } else if (bibliography.numbering === "label") {
    ways.push(labelHits(flows, bibliography.entries, size));
  } else {
    ways.push(authorYearHits(flows, (names, years) => lookup(bibliography.entries, names, years), size));
  }
  // A paper cites one way: the way that names the most different entries
  // (then the most citations) is kept. Counting entries rather than hits is
  // what tells citations from the powers in a paper's equations, which are
  // many but name entries 2 and 3 over and over.
  const breadth = (hits: Hit[]) => new Set(hits.flatMap((h) => h.entries.map((e) => e.key))).size;
  const best = ways.reduce((a, b) => (breadth(b) > breadth(a) || (breadth(b) === breadth(a) && b.length > a.length) ? b : a), [] as Hit[]);
  const kept = best.length >= LEAST_HITS ? best : [];
  // A hit is one marker, and so one citation: all it names, all it covers.
  return kept.map((hit) => {
    trace.add(hit.rule, hit.page, `${hit.label} → ${hit.entries.map((e) => e.key).join(",")}`, hit.boxes);
    return { keys: hit.entries.map((e) => e.key), label: hit.label, inferred: false, boxes: hit.boxes };
  });
}
