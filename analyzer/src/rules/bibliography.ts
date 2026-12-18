// The bibliography: where it is, where each entry begins, and what each
// entry says about the work it names.

import { extractArxivId } from "../../../cloudflare/src/papers/identifiers";
import { flowOf, scannedPage, type Layout, type Line } from "./layout";
import {
  BIB_BIOS, BIB_CHAPTER_HEAD, BIB_EDITORIAL, BIB_FINDERS, BIB_HEADING, BIB_PRINT_PAGE, BIB_QUALITY, BIB_STOP, BIB_TRAILING_LIST, BIB_WEB_HEAD, ENTRY_BRACKET, ENTRY_GAP, ENTRY_HANGING, ENTRY_LABEL, ENTRY_NUMBER, ENTRY_NUMBER_BARE, ENTRY_SCANNED,
  FIELD_AUTHORS_INVERTED, FIELD_AUTHORS_YEAR_FIRST, FIELD_DOI, FIELD_TITLE_NOT_ONE, FIELD_TITLE_QUOTED, FIELD_YEAR_AFTER_AUTHORS,
  FIELD_NUMBER_NOT_YEAR, FIELD_YEAR_ANY, FIELD_YEAR_MONTH, FIELD_YEAR_PAREN, type Rule,
} from "./registry";
import { Trace } from "./trace";

export interface Entry {
  key: string;
  index: number;
  number: number | null; // as numbered in print
  label: string | null; // as labelled in print: "Knu84"
  raw: string;
  lines: Line[];
  title: string | null;
  authors: string[];
  surnames: string[]; // normalized, for matching author–year citations
  year: number | null;
  yearSuffix: string; // the "a" of 2019a
  journal: string | null;
  doi: string | null;
  arxiv_id: string | null;
  page: number;
  y: number;
}

export type Numbering = "bracket" | "number" | "label" | "none";

export interface Bibliography {
  entries: Entry[];
  numbering: Numbering;
  lines: Set<Line>; // every line inside a bibliography, headings included
}

// ------------------------------------------------------------- the blocks

function isHeadingLike(line: Line, bodySize: number): boolean {
  return line.bold || line.size >= bodySize * 1.05 || (line.text === line.text.toUpperCase() && /[A-Z]{4}/.test(line.text));
}

// Two words or more, all in capitals, with no figure and no stop or comma.
function capitalsTitle(text: string): boolean {
  const letters = text.replace(/[^\p{L}]/gu, "");
  return letters.length >= 8 && letters === letters.toUpperCase() && text.length < 60
    && text.trim().split(/\s+/).length >= 2 && !/[\d.,;:()[\]&]/.test(text);
}
// Set clear under the line before it: more than a line and a half down
// its column, or the first of its column or page.
function clearUnder(line: Line, previous: Line | null): boolean {
  if (!previous || previous.page !== line.page || previous.x1 <= line.x0 || previous.x0 >= line.x1 || previous.baseline > line.baseline) return true;
  return line.baseline - previous.baseline >= 1.5 * Math.max(line.size, previous.size);
}

// Letter-spaced type read back by OCR comes letter by letter: the heading
// "R E F E R E N C E S", the name in "(von N e u m a n n , 1966)". Three or
// more lone letters in a row, a space apart, read as one word.
export function unspaced(text: string): string {
  return text.replace(/(?<!\S)\p{L}(?: \p{L}(?!\S)){2,}/gu, (word) => word.replace(/ /g, ""));
}

// Each stretch of lines under a bibliography heading, down to a heading that
// ends it. Nature papers have two (the article's and the Methods'), which
// number on from each other.
function blocks(layout: Layout, trace: Trace): { lines: Line[]; heading: Line | null }[] {
  const lines = layout.pages.flatMap((p) => p.lines.filter((l) => !l.furniture));
  const out: { lines: Line[]; heading: Line | null }[] = [];
  let current: { lines: Line[]; heading: Line | null } | null = null;
  let previous: Line | null = null;
  for (const line of lines) {
    const text = unspaced(line.text);
    // An icon set after the heading from a font of the page's own
    // ("References " and a link glyph, on a publisher's web page printed
    // to PDF) is no letter of it.
    if (BIB_HEADING.pattern!.test(text.replace(/[\u{E000}-\u{F8FF}]/gu, "")) && text.length < 40) {
      if (current) out.push(current);
      current = { lines: [], heading: line };
      trace.add(BIB_HEADING.id, line.page, line.text, []);
      continue;
    }
    if (!current) continue;
    const ends = (BIB_STOP.pattern!.test(text) && isHeadingLike(line, layout.bodySize) && line.text.length < 80)
      // On a scan nothing is bold and a size is a guess: there, such a
      // heading is a short line that ends at no stop.
      || (BIB_STOP.pattern!.test(text) && text.length < 40 && !/[.,;:]\s*$/.test(text) && scannedPage(layout.pages[line.page - 1]))
      // So is a title in capitals set clear under the list: a piece
      // printed after the paper ('APPLYING "THEORY BUILDING"'). An entry
      // in capitals has its stops, commas and year.
      || (scannedPage(layout.pages[line.page - 1]) && capitalsTitle(text) && clearUnder(line, previous))
      // A section heading ends it too: set well above the list's size, or
      // bold and numbered ("A PROOFS", "B.1 Lemmas") at the text's size.
      || (line.bold && line.size >= layout.bodySize * 1.15 && line.text.length < 80)
      || (line.bold && line.size >= layout.bodySize * 0.95 && line.text.length < 80 && /^(?:[A-Z]|\d+)(?:\.\d+)*\.?\s+\p{Lu}/u.test(line.text))
      // or numbered and in capitals throughout, bold or not.
      || (line.text.length < 80 && /^(?:[A-Z]|\d+)(?:\.\d+)*\.?\s+[A-Z][A-Z-]+(?:\s+[A-Z-]+)+\s*$/.test(line.text));
    // The head a publisher's web page gives the next chapter ends it too,
    // and what that page set over the head was never the list's.
    if (BIB_WEB_HEAD.pattern!.test(text)) {
      trace.add(BIB_WEB_HEAD.id, line.page, line.text, []);
      while (current.lines.at(-1)?.page === line.page) current.lines.pop();
      out.push(current);
      current = null;
      continue;
    }
    const editorial = BIB_EDITORIAL.pattern!.test(text);
    // The authors' biographies, each led by its author's name in bold.
    const lead = line.runs.find((r) => /\p{L}/u.test(r.text));
    const bios = !ends && !editorial && !!lead?.bold && !line.bold && current.lines.length > 0 && BIB_BIOS.pattern!.test(text);
    if (ends || editorial || bios) {
      trace.add(editorial ? BIB_EDITORIAL.id : bios ? BIB_BIOS.id : BIB_STOP.id, line.page, line.text, []);
      out.push(current);
      current = null;
      continue;
    }
    // What a publisher's web page sets among the entries (a row of links
    // under each, the chapter's details under the heading, where a printed
    // page began) is no entry's.
    const pages = [BIB_FINDERS, BIB_CHAPTER_HEAD, BIB_PRINT_PAGE].find((rule) => rule.pattern!.test(text));
    if (pages) {
      trace.add(pages.id, line.page, line.text, []);
      continue;
    }
    current.lines.push(line);
    previous = line;
  }
  if (current) out.push(current);
  return out.filter((b) => b.lines.length > 0);
}

// With no heading: the last run of lines numbered 1., 2., 3. … in order.
function trailingList(layout: Layout, trace: Trace): { lines: Line[]; heading: Line | null }[] {
  const lines = layout.pages.flatMap((p) => p.lines.filter((l) => !l.furniture));
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const m = ENTRY_NUMBER.pattern!.exec(lines[i].text) ?? ENTRY_BRACKET.pattern!.exec(lines[i].text);
    if (!m || Number(m.groups!.number) !== 1) continue;
    let expected = 2, seen = 1;
    for (let j = i + 1; j < lines.length && seen < 5; j += 1) {
      const n = ENTRY_NUMBER.pattern!.exec(lines[j].text) ?? ENTRY_BRACKET.pattern!.exec(lines[j].text);
      if (n && Number(n.groups!.number) === expected) { expected += 1; seen += 1; }
    }
    if (seen >= 5 && i > lines.length * 0.3) {
      trace.add(BIB_TRAILING_LIST.id, lines[i].page, lines[i].text.slice(0, 60), []);
      return [{ lines: lines.slice(i), heading: null }];
    }
  }
  return [];
}

// ------------------------------------------------------------ the entries

interface Start { at: number; number: number | null; label: string | null; prefix: number; rule: Rule }

// Where entries begin, by a numbering that runs in order: a line only
// starts entry n+1 after entry n, so a "12. Springer" inside an entry
// starts nothing.
function numberedStarts(lines: Line[], rule: Rule, from: number): Start[] {
  const starts: Start[] = [];
  let next = from;
  lines.forEach((line, at) => {
    const m = rule.pattern!.exec(line.text);
    if (!m) return;
    const n = Number(m.groups!.number);
    if (starts.length === 0 ? n >= 1 && n <= from + 3 : n === next) {
      starts.push({ at, number: n, label: null, prefix: m[0].length, rule });
      next = n + 1;
    }
  });
  return starts;
}

// A label is the list's to choose (entry.label), so a bracket that opens a
// line is told from one inside an entry by the list itself. Where the list
// sets its labels out — hung in the margin, or its later lines indented —
// a label starts left of where its column's later lines do, and a bracket
// at that edge carries an entry on. And a label labels one entry: "[Online]"
// and "[n. d.]" open many lines. An entry headed by its authors and year
// ("[Chang, 2015]", CITED_AS) is cited by them, and is no labelled one.
const AT_EDGE = 1.5;
export const labelKey = (label: string) => label.replace(/-\s+/g, "").replace(/\s+/g, " ").trim();
function labelStarts(lines: Line[]): Start[] {
  const opens = (line: Line) => (CITED_AS.test(line.text) ? null : ENTRY_LABEL.pattern!.exec(line.text));
  // Where each column's later lines start: the left edge most of its
  // lines that open with no bracket share.
  const edges = new Map<string, Map<number, number>>();
  const columnOf = (line: Line) => `${line.page} ${line.column}`;
  for (const line of lines) {
    if (opens(line)) continue;
    const seen = edges.get(columnOf(line)) ?? new Map<number, number>();
    seen.set(Math.round(line.x0), (seen.get(Math.round(line.x0)) ?? 0) + 1);
    edges.set(columnOf(line), seen);
  }
  const setOut = (line: Line) => {
    const seen = edges.get(columnOf(line));
    if (!seen) return true;
    const edge = [...seen].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
    return line.x0 < edge - AT_EDGE;
  };
  const found = lines.flatMap((line, at) => {
    const m = opens(line);
    return m ? [{ at, number: null, label: labelKey(m.groups!.label), prefix: m[0].length, rule: ENTRY_LABEL, out: setOut(line) }] : [];
  });
  const hung = found.filter((start) => start.out).length >= 0.5 * found.length;
  const times = new Map<string, number>();
  for (const start of found) times.set(start.label, (times.get(start.label) ?? 0) + 1);
  return found.filter((start) => times.get(start.label) === 1 && (start.out || !hung)).map(({ out: _, ...start }) => start);
}

// Unnumbered: by the hanging indent where the list has one, else by the
// gaps between entries. The indent is learned from the list: the step most
// often seen from a line's left edge to the next line's, in the same page
// region. The left edges that step leads away from are where entries start,
// wherever on the page they recur — so a column that is all one entry's
// continuation (a paper with four hundred authors) is still read as that.
function layoutStarts(lines: Line[]): Start[] {
  const size = lines.length ? lines.reduce((sum, l) => sum + l.size, 0) / lines.length : 10;
  const steps = new Map<number, number>();
  for (let i = 1; i < lines.length; i += 1) {
    const a = lines[i - 1], b = lines[i];
    if (a.page !== b.page || a.column !== b.column) continue;
    const step = Math.round((b.x0 - a.x0) * 2) / 2;
    if (step > 0.4 * size && step < 3 * size) steps.set(step, (steps.get(step) ?? 0) + 1);
  }
  let indent = 0, most = 0;
  for (const [step, count] of steps) if (count > most) { indent = step; most = count; }
  const near = (a: number, b: number) => Math.abs(a - b) <= 1.5;
  const edges = new Set<number>();
  if (indent) {
    const lefts = lines.map((l) => l.x0);
    for (const x of lefts) if (lefts.some((y) => near(y, x + indent))) edges.add(Math.round(x));
  }
  const indentedCount = lines.filter((l) => [...edges].some((e) => near(l.x0, e + indent))).length;
  const hanging = indent > 0 && edges.size > 0 && indentedCount >= 0.15 * lines.length;
  const spread = hanging ? null : spreadEntries(lines, size);
  const starts: Start[] = [];
  lines.forEach((line, at) => {
    if (hanging) {
      const atEdge = [...edges].some((e) => near(line.x0, e)) && ![...edges].some((e) => near(line.x0, e + indent));
      if (atEdge || at === 0) starts.push({ at, number: null, label: null, prefix: 0, rule: ENTRY_HANGING });
      return;
    }
    const prev = lines[at - 1];
    // One column, or one set straight under the other from the same edge:
    // rows of links under each entry (bibliography.finders) cut a page
    // into regions that are no columns of the list's.
    const under = prev && prev.page === line.page && Math.abs(prev.x0 - line.x0) <= 1.5 && line.top >= prev.bottom - 1;
    const sameColumn = prev && prev.page === line.page && (prev.column === line.column || under);
    const gap = sameColumn ? line.top - prev.bottom : 0;
    const spacing = line.size * 0.35;
    if (at === 0 || (sameColumn && gap > spacing + line.size * 0.3) || spread?.has(at)
      || (!sameColumn && /[.)]\s*$/.test(prev.text) && /^\p{Lu}/u.test(line.text))) {
      starts.push({ at, number: null, label: null, prefix: 0, rule: ENTRY_GAP });
    }
  });
  return starts;
}

// A scanned list (entry.scanned). OCR reads a bracketed number as it can —
// "[4]" as "[41", "[6]" as "PI", "[17]" as "u71" — or not at all, so no
// numbering runs in order; and the layout's regions break a column where a
// row was read crooked. The list is read by where it is printed instead.
// Lines are in one column when one is under the other and they overlap
// across. A column's text edge is where most of its lines start; a line
// starting left of it carries a label in the margin, and begins an entry.
// So does a line set further below the one before than the list's leading,
// and a column's first line after a line that closed its entry at a stop.
// `prefix` is the label's length, by where its characters are printed. The
// starts are numbered in print order (`number` 1, 2, 3 …) when the list
// was a numbered one: half its entries carry a label, and every label that
// still reads as a bracketed number ("[41": "[4" and a bracket) is its
// entry's place. Null for a list not set so.
function scannedStarts(block: Line[], from: number): { lines: Line[]; starts: Start[]; numbered: boolean } | null {
  if (block.length < 3) return null;
  const size = median(block.map((l) => l.size));
  // A label OCR read a size or a baseline off its row is a line of its
  // own: a short token with its entry's line level with it on its right.
  // It marks that line and is left out.
  const marked = new Set<Line>(), labels = new Set<Line>();
  for (const label of block) {
    if (!/^\S{1,6}$/.test(label.text.trim())) continue;
    const beside = block.find((l) => l !== label && l.page === label.page && Math.abs(l.baseline - label.baseline) <= 0.6 * size
      && l.x0 >= label.x1 - 0.2 * size && l.x0 - label.x1 <= 2 * size && l.text.trim().length > 6);
    if (beside) { marked.add(beside); labels.add(label); }
  }
  const lines = block.filter((l) => !labels.has(l));
  const under = (a: Line, b: Line) => a.page === b.page && b.baseline > a.baseline - 0.3 * size && Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0;
  // The columns, each a run of lines one under the other.
  const columns: Line[][] = [];
  for (const line of lines) {
    const current = columns[columns.length - 1];
    if (current && under(current[current.length - 1], line)) current.push(line);
    else columns.push([line]);
  }
  const steps: number[] = [];
  for (const column of columns) for (let i = 1; i < column.length; i += 1) {
    const step = column[i].baseline - column[i - 1].baseline;
    if (step > 0.5 * size) steps.push(step);
  }
  const leading = median(steps);
  if (!leading) return null;
  const starts: Start[] = [];
  let labelled = 0, agreeing = true;
  let at = 0;
  for (const column of columns) {
    // The edge most lines start at, to the point.
    const counts = new Map<number, number>();
    for (const l of column) counts.set(Math.round(l.x0), (counts.get(Math.round(l.x0)) ?? 0) + 1);
    let edge = 0, most = 0;
    for (const [x, n] of counts) {
      const around = n + (counts.get(x - 1) ?? 0) + (counts.get(x + 1) ?? 0);
      if (around > most) { edge = x; most = around; }
    }
    column.forEach((line, i) => {
      const prev = column[i - 1] ?? lines[at - 1];
      const label = line.x0 < edge - 0.6 * size ? labelLength(line, edge - 0.3 * size) : 0;
      const beside = marked.has(line);
      const gapped = i > 0 && line.baseline - prev.baseline > leading + 0.25 * size;
      const opens = i === 0 && (!prev || (/[.)]\s*$/.test(prev.text) && /^[\p{Lu}\d"“‘'\[]/u.test(line.text.trim())));
      if (label !== 0 || beside || gapped || opens) {
        const number = from + starts.length;
        if (label > 0 || beside) labelled += 1;
        if (label > 0) {
          const read = /^\[(\d{1,3})[1lI|\]]$/.exec(line.text.slice(0, label).trim());
          if (read && Number(read[1]) !== number) agreeing = false;
        }
        starts.push({ at, number, label: null, prefix: Math.max(label, 0), rule: ENTRY_SCANNED });
      }
      at += 1;
    });
  }
  if (starts.length < 3) return null;
  return { lines, starts, numbered: agreeing && labelled >= 0.5 * starts.length };
}

// How much of a line's text is printed left of `edge`, with the space after
// it: a label set in the margin of its entry. Nothing where the label is
// more than a short token (the line is simply set further left).
function labelLength(line: Line, edge: number): number {
  let n = 0;
  while (n < line.chars.length) {
    const c = line.chars[n];
    const run = c.run >= 0 ? line.runs[c.run] : null;
    if (run && run.x + (run.offsets?.[c.at] ?? 0) >= edge) break;
    n += 1;
  }
  const label = line.text.slice(0, n).trim();
  if (!label || label.length > 6 || /\s/.test(label)) return 0;
  // The edge through a word is a hanging indent's, an entry set out by
  // its author's name ("Br|ooks, R. E."): it begins an entry and is no
  // label to take off it.
  if (n < line.text.length && line.text[n] !== " " && line.text[n - 1] !== " ") return -1;
  while (n < line.text.length && line.text[n] === " ") n += 1;
  return n;
}

function median(values: number[]): number {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

// Some styles (AAAI's, for one) part entries by a space only a little more
// than the leading: printed lines 11pt apart within an entry, 12.8pt
// between two. Too little for the fixed gap above, so the leading is learned
// from the list: the step most often seen from one printed line's foot to
// the next one's, in the same column. A line set clearly further below the
// one before begins an entry, where enough of the list is set that way to
// be its pattern and not the odd tall line. A printed line pdf.js gives in
// pieces (justified words, a raised accent) shares its foot with the line
// it is part of, so it is no step at all. Returns the lines that begin an
// entry, by their place in the list.
function spreadEntries(lines: Line[], size: number): Set<number> | null {
  const steps: { at: number; step: number }[] = [];
  let row: Line | null = null;
  lines.forEach((line, at) => {
    if (!row || row.page !== line.page || row.column !== line.column) { row = line; return; }
    const step = line.bottom - row.bottom;
    if (Math.abs(step) < 0.3 * size) return;
    if (step > 0) steps.push({ at, step });
    row = line;
  });
  const counts = new Map<number, number>();
  for (const { step } of steps) {
    const key = Math.round(step * 4) / 4;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let leading = 0, most = 0;
  for (const [step, count] of counts) if (count > most) { leading = step; most = count; }
  if (!leading) return null;
  const wider = steps.filter(({ step }) => step > leading + 0.12 * size && step < leading + size);
  // The wider steps are the list's own pattern: several of them, and one at
  // least every eight printed lines.
  if (wider.length < 3 || wider.length * 8 < steps.length) return null;
  return new Set(wider.map(({ at }) => at));
}

// ------------------------------------------------------------- the fields

export function normalizeName(name: string): string {
  return name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z]/g, "");
}

const surnameOf = (name: string) => {
  const words = name.replace(/\s+/g, " ").trim().split(" ").filter((w) => !/^(?:[\p{Lu}]\.)+$/u.test(w) && !/^(?:jr\.?|sr\.?|ii|iii)$/i.test(w));
  // "Chen J", "Hopkins JB": surname first, initials after without stops.
  if (words.length >= 2 && /^[\p{Lu}]{1,3}$/u.test(words[words.length - 1]) && /\p{Ll}/u.test(words[0])) return words[0];
  return words[words.length - 1] ?? name;
};

function sentenceEnd(text: string): number {
  // The first full stop, question or exclamation mark that ends a
  // sentence: not the one after an initial ("J.") or inside "et al.".
  // A title in quotes ends at its stop inside them ("persistent.”).
  const re = /[.?!](?=[”"’]?(?:\s|$))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const before = text.slice(Math.max(0, m.index - 3), m.index);
    if (/(?:^|\s)\p{Lu}$/u.test(before) || /\bal$/.test(before) || /\b(?:vs|Vol|No|pp|Proc|Int|Conf)$/.test(text.slice(Math.max(0, m.index - 4), m.index))) continue;
    return m.index;
  }
  return text.length;
}

const cleanTitle = (title: string | null) => {
  const t = (title ?? "").replace(/\s+/g, " ").replace(/^[\s"“”,.:]+|[\s"“”,.:]+$/g, "").trim();
  return t.length >= 4 ? t : null;
};

// The title that leads what follows the authors (and the year): in quotes
// where it is quoted and its stop or comma comes at the quotes ("Logical
// Reversibility of Computation", IBM …), else the first sentence. A year
// the names were not read up to (the "(1973)." of "Bennett, C. H.
// (1973).") comes first and is no title.
// The entry's own year with no stop after it is no part of the title
// either (the Journal of Fluid Mechanics' "Mitchell, N.P. 2018 Geometric
// control of fracture …"); another year is ("(1997). 1996 Volcanic
// Activity in Alaska").
function leadingTitle(rest: string, year: number | null = null): string | null {
  let after = rest.replace(/^(?:\((?:1[5-9]\d\d|20\d\d)[a-z]?\)[.,:]?|(?:1[5-9]\d\d|20\d\d)[a-z]?[.,])\s+/, "");
  if (after === rest && year !== null && new RegExp(String.raw`^${year}[a-z]?\s+(?=[“"]?\p{Lu})`, "u").test(rest)) after = rest.replace(/^\d{4}[a-z]?\s+/, "");
  const quoted = /^[“"]([^”"]{4,300}?)(?:[,.][”"]|[”"][,.])/.exec(after);
  return cleanTitle(quoted ? quoted[1] : after.slice(0, sentenceEnd(after)));
}

// Is there more than names in what stands before the year? A sentence
// that ends on a word in small letters and another begun after it, or
// one that opens "In": then the year does not end the authors. The entry
// gives its year later and has a note or a place after it. "Luca
// Cardelli. Typeful programming. In E. J. Neuhold and M. Paul, editors,
// Formal Description of Programming Concepts. Springer-Verlag, 1991. An
// earlier version appeared as … Report #45, February 1989." was read as
// by four authors, the first "Luca Cardelli. Typeful programming. In E.
// J. Neuhold", and titled by its note. A name's own stops ("T.B.
// Overvelde", "Ryan St. Pierre", "Md. Farhan", "et al.") follow capitals
// or two letters and are not it.
function moreThanNames(text: string): boolean {
  return /(?<![\p{L}\p{N}])\p{Ll}[\p{Ll}-]{3,}[.?!][”"’]?\s+[“"‘]?[\p{Lu}\d]|[.?!][”"’]?\s+In:?\s/u.test(text);
}

// Does the year stand as its own sentence after what was read as the
// names? Then the names end there however much of the entry they are:
// eight authors of a short title ("Danel Ahman, … and Nikhil Swamy. 2017.
// Dijkstra monads for free. ACM SIGPLAN Notices 52, 1 (January 2017),
// 515–529.") are more than half of it, and the entry was titled "2017".
// What stands before it must read as names: no quotes, colon, digit or
// bracket ("W. Shen, … and W. Jia, “Image Quality Assessment: …,”
// arXiv:2412.16939 [cs.CV], Dec. 2024. doi: …" is dated late).
function yearEndsNames(raw: string, names: number): boolean {
  return /^\.\s(?:1[5-9]\d\d|20\d\d)[a-z]?\.\s/.test(raw.slice(names)) && !/[\d“”"‘:;\[\]()]/.test(raw.slice(0, names));
}

// Names surname first with given names in full, as some author–year lists
// print them: "Fredkin, Edward, and Toffoli, Tommaso", "Reif, John H".
// Each name is a surname, a comma and given names; names part at "and" or
// a comma. Null where the authors are not wholly of that shape.
const SURNAME = String.raw`(?:(?:de|van|von|van der|de la|du|le|la)\s)?\p{Lu}[\p{L}'’-]+`;
const GIVEN = String.raw`(?:\p{Lu}[\p{Ll}'’-]+|\p{Lu}\.)(?:\s?\p{Lu}\.?)*`;
const INVERTED_GIVEN = new RegExp(String.raw`^(?:${SURNAME},\s${GIVEN}(?:,\s(?:and\s|&\s)?|\s(?:and|&)\s|$))+$`, "u");
function invertedGivenNames(text: string): string[] | null {
  if (!INVERTED_GIVEN.test(text)) return null;
  return [...text.matchAll(new RegExp(String.raw`(${SURNAME}),\s(${GIVEN})`, "gu"))].map((m) => `${m[2]} ${m[1]}`);
}

// APS, AIP and Physics Today print references initials first, with
// article titles left out: "A. Author and B. Author, Phys. Rev. E 102,
// 032105 (2020)." A book keeps its title, between the names and the
// publisher: "C. E. Shannon, W. Weaver, The Mathematical Theory of
// Communication, U. Illinois Press (1963)." The ordinary sentence parser
// cannot see through the initials' full stops and turns pieces of the
// venue into authors and a title ("Phys" of "S. Toyabe et al., Nat. Phys.
// 6, 988 (2010)"). Read the repeated initials-first names (with "et al."
// or "eds." after them), then accept only the venue-volume-page shape or a
// title, a publisher and the year in brackets. That guard leaves
// initials-first references in other styles to the general parser.
const INITIALS_NAME = /^((?:(?:\p{Lu}\.(?:-\p{Lu}\.)?)\s*)+(?:(?:de|del|van|von|da|di|der|den|le|la)\s+)*[\p{Lu}][\p{L}'’.-]*)/u;
const NAME_SEPARATOR = /^(?:,\s+(?:and\s+)?|\s+and\s+)/;
function initialsFirstEntry(raw: string): { authors: string[]; journal: string | null; title: string | null } | null {
  const authors: string[] = [];
  let rest = raw;
  while (true) {
    const found = INITIALS_NAME.exec(rest);
    if (!found) break;
    authors.push(found[1].replace(/\s+/g, " ").replace(/\.$/, "").trim());
    rest = rest.slice(found[0].length);
    const more = /^\s+et\s+al\.?(?=,)/.exec(rest);
    if (more) rest = rest.slice(more[0].length);
    const separator = NAME_SEPARATOR.exec(rest);
    if (!separator) return null;
    rest = rest.slice(separator[0].length);
    if (more) break;
    const next = INITIALS_NAME.exec(rest);
    if (!next || !/^(?:,\s+(?:and\s+)?|\s+and\s+|\s+et\s+al\.?,)/.test(rest.slice(next[0].length))) break;
  }
  if (!authors.length) return null;
  rest = rest.replace(/^eds?\.,\s+/, "");
  const venue = /^(.{2,120}?)\s+\d+(?:\(\d+\))?(?:\s+\d+)?\s*,\s*[\dA-Za-z]/u.exec(rest);
  if (venue && !/^in\s/i.test(venue[1]) && !/,/.test(venue[1])) {
    const journal = venue[1].replace(/^[\s,.;:]+|[\s,.;:]+$/g, "").trim();
    return journal ? { authors, journal, title: null } : null;
  }
  // A book: its title, perhaps a translator or editor ("W. R. Browne,
  // trans."), then the publisher, before the year. Not where the names
  // ran on past what was read ("S. Peyton Jones", "and K.J. Lang. 1989.")
  // or into a sentence with a year in it: another style.
  if (INITIALS_NAME.test(rest)) return null;
  const book = /^(.+?)\s*\((?:1[89]|20)\d{2}\)/u.exec(rest);
  if (!book) return null;
  const parts = book[1].split(/,\s+/);
  if (parts.length < 2) return null;
  parts.pop();
  const credited = parts.findIndex((part, i) => i > 0 && /^(?:trans|eds?)\.?$/.test(part));
  if (credited > 0) parts.splice(credited - 1);
  const title = parts.join(", ");
  if (!/^[\p{Lu}\d]/u.test(title) || /\b(?:1[89]|20)\d{2}\b|\.\s+(?:\d|In\s)/.test(book[1])) return null;
  return { authors, journal: null, title };
}

// Physics Today and other compact styles put several works in one entry,
// each initials first, after a semicolon: the entry is read as its first.
function firstWork(raw: string): string {
  const next = /\(\d{4}\)(?:,\s+pp?\.\s+[\d–-]+)?;\s+(?=(?:\p{Lu}\.\s*)+[\p{Lu}])/u.exec(raw);
  return next ? raw.slice(0, next.index + 6) + "." : raw;
}

// TeX sets an accent as a character of its own beside its letter, and the
// PDF gives it back so: "Bj¨ornsson", "Piette, ´E.", "Kram´ar". Read as
// printed, the name parts there ("Piette, ´E." is no surname and initials).
// Each goes onto the letter it touches, a vowel first; one that touches
// none (pdf.js put the raised accent of "´E" after the line) is dropped.
const SPACING_ACCENTS: Record<string, string> = { "´": "\u0301", "`": "\u0300", "ˆ": "\u0302", "˜": "\u0303", "¨": "\u0308", "˘": "\u0306", "ˇ": "\u030C", "˚": "\u030A", "˝": "\u030B" };
export function foldEntryAccents(text: string): string {
  return text.replace(/(\p{L})?([´`ˆ˜¨˘ˇ˚˝])(\p{L})?/gu, (_, before: string | undefined, accent: string, after: string | undefined) => {
    const mark = SPACING_ACCENTS[accent];
    if (after && (/[aeiouyAEIOUY]/.test(after) || !before)) return `${before ?? ""}${after}${mark}`;
    if (before) return `${before}${mark}${after ?? ""}`;
    return "";
  }).normalize("NFC");
}

// IJCAI (named.bst) heads each entry with how the text cites it, in
// brackets: "[Genesereth et al., 2005] Michael Genesereth, Nathaniel Love,
// and Barney Pell. General game playing: …". Read as the first author, the
// label made "al" the entry's first surname, so no "Genesereth et al." in
// the text found it. The names are read after it.
const CITED_AS = /^\[\s*[\p{L}][^\[\]]{0,120}?,\s*(?:1[5-9]\d\d|20\d\d)[a-z]?\]\s*(?=\p{L})/u;

export function parseEntry(printed: string): Pick<Entry, "title" | "authors" | "surnames" | "year" | "yearSuffix" | "doi" | "arxiv_id" | "journal"> & { rules: string[] } {
  const rules: string[] = [];
  const raw = firstWork(foldEntryAccents(printed).replace(CITED_AS, ""));
  const doiMatch = FIELD_DOI.pattern!.exec(raw);
  const doi = doiMatch ? doiMatch.groups!.doi.replace(/[.,;:)\]}>]+$/, "").toLowerCase() : null;
  if (doi) rules.push(FIELD_DOI.id);
  const arxiv = extractArxivId(raw);
  // The year, as each style places it.
  const withoutUrls = raw.replace(/https?:\/\/\S+|10\.\d{4,9}\/\S+/g, " ");
  let year: number | null = null, suffix = "";
  for (const [rule, pick] of [[FIELD_YEAR_AFTER_AUTHORS, "first"], [FIELD_YEAR_PAREN, "last"]] as const) {
    const all = [...withoutUrls.matchAll(new RegExp(rule.pattern!.source, "g" + rule.pattern!.flags.replace("g", "")))];
    const m = pick === "first" ? all[0] : all[all.length - 1];
    if (m) { year = Number(m.groups!.year); suffix = m.groups!.suffix ?? ""; rules.push(rule.id); break; }
  }
  if (year === null) {
    // A year by its month, else the last number that could be a year. A
    // report's number or a page is passed over for either ("June 1992.
    // TR 92-1852." is of 1992), and so is a year not yet come, unless the
    // entry has no other.
    const numbers = [...withoutUrls.matchAll(FIELD_NUMBER_NOT_YEAR.pattern!)].map((m) => [m.index, m.index + m[0].length]);
    const aNumber = (m: RegExpMatchArray) => numbers.some(([from, to]) => m.index! + m[0].length > from && m.index! + m[0].length <= to);
    const latest = new Date().getUTCFullYear() + 1;
    const last = (found: RegExpMatchArray[]) => {
      const years = found.filter((m) => !aNumber(m));
      const kept = years.length ? years : found;
      const come = kept.filter((m) => Number(m.groups!.year) <= latest);
      return (come.length ? come : kept).at(-1);
    };
    const dated = [...withoutUrls.matchAll(FIELD_YEAR_MONTH.pattern!)].filter((m) => !aNumber(m));
    const m = dated.at(-1) ?? last([...withoutUrls.matchAll(FIELD_YEAR_ANY.pattern!)]);
    if (m) { year = Number(m.groups!.year); suffix = m.groups!.suffix ?? ""; rules.push(dated.length ? FIELD_YEAR_MONTH.id : FIELD_YEAR_ANY.id); }
  }
  let authors: string[] = [], title: string | null = null, journal: string | null = null;
  const compact = initialsFirstEntry(raw);
  const inverted = FIELD_AUTHORS_INVERTED.pattern!.exec(raw);
  const yearFirst = FIELD_AUTHORS_YEAR_FIRST.pattern!.exec(raw);
  const quoted = FIELD_TITLE_QUOTED.pattern!.exec(raw);
  if (compact) {
    authors = compact.authors;
    journal = compact.journal;
    title = compact.title && cleanTitle(compact.title);
  } else if (inverted?.groups && inverted.groups.rest) {
    rules.push(FIELD_AUTHORS_INVERTED.id);
    authors = [...inverted.groups.authors.matchAll(/([\p{Lu}][\p{L}'’-]+(?:\s[\p{Lu}][\p{L}'’-]+)?),\s((?:[\p{Lu}]\.\s?-?)+)/gu)].map((m) => `${m[2].trim()} ${m[1]}`);
    title = leadingTitle(inverted.groups.rest, year);
  } else if (yearFirst?.groups && yearFirst.groups.authors.length < 400 && (yearFirst.groups.authors.length < 0.6 * raw.length || yearEndsNames(raw, yearFirst.groups.authors.length)) && !moreThanNames(yearFirst.groups.authors)) {
    rules.push(FIELD_AUTHORS_YEAR_FIRST.id);
    authors = invertedGivenNames(yearFirst.groups.authors.trim())
      ?? yearFirst.groups.authors.split(/,\s(?:and\s)?|\sand\s|\s&\s/).map((a) => a.trim()).filter((a) => a && !/^et al\.?$/.test(a));
    title = leadingTitle(yearFirst.groups.rest);
  } else if (quoted?.groups) {
    rules.push(FIELD_TITLE_QUOTED.id);
    title = cleanTitle(quoted.groups.title);
    authors = raw.slice(0, quoted.index).split(/,\s(?:and\s)?|\sand\s|\s&\s/).map((a) => a.trim()).filter((a) => /\p{L}/u.test(a) && a.length < 60);
  } else {
    // LNCS ("Author, A., Author, B.: Title. In: …") and whatever else: the
    // authors are the first sentence (or up to a colon), the title the next.
    const colon = raw.indexOf(": ");
    const first = colon > 0 && colon < sentenceEnd(raw) + 1 ? colon : sentenceEnd(raw);
    authors = raw.slice(0, first).split(/,\s(?:and\s)?|\sand\s|\s&\s/).map((a) => a.trim()).filter((a) => /\p{L}/u.test(a) && a.length < 60);
    const rest = raw.slice(first + 1).trim();
    title = cleanTitle(rest.slice(0, sentenceEnd(rest)));
  }
  // A year, pages or an address is no title, whatever style left it there.
  if (title !== null && FIELD_TITLE_NOT_ONE.pattern!.test(title)) { title = null; rules.push(FIELD_TITLE_NOT_ONE.id); }
  // An inverted name ("Smith, J.") that the plain splitter cut in two.
  if (authors.length >= 2 && authors.every((a, i) => i % 2 === 0 || /^(?:[\p{Lu}]\.\s?-?)+$/u.test(a))) {
    const joined: string[] = [];
    for (let i = 0; i < authors.length; i += 2) joined.push(`${authors[i + 1] ?? ""} ${authors[i]}`.trim());
    authors = joined;
  }
  authors = authors.map((a) => a.replace(/\s+/g, " ").replace(/\.$/, "").trim()).filter((a) => a.length > 1 && a.length < 80);
  const surnames = authors.map((a) => normalizeName(a.includes(",") ? a.split(",")[0] : surnameOf(a))).filter(Boolean);
  return { title, authors, surnames, year, yearSuffix: suffix, doi, arxiv_id: arxiv, journal, rules };
}

// ----------------------------------------------------------- the whole

export function findBibliography(layout: Layout, trace: Trace): Bibliography {
  let found = blocks(layout, trace);
  const parse = (candidate: typeof found, into: Trace = trace) => {
    const entries: Entry[] = [];
    const inside = new Set<Line>();
    let numbering: Numbering = "none";
    let nextNumber = 1;
    for (const block of candidate) {
      if (block.heading) inside.add(block.heading);
      block.lines.forEach((l) => inside.add(l));
      const bracket = numberedStarts(block.lines, ENTRY_BRACKET, nextNumber);
      const number = numberedStarts(block.lines, ENTRY_NUMBER, nextNumber);
      const bare = numberedStarts(block.lines, ENTRY_NUMBER_BARE, nextNumber);
      const label = labelStarts(block.lines);
      const best = [bracket, number, bare, label].reduce((a, b) => (b.length > a.length ? b : a));
      let starts: Start[];
      let listed = block.lines;
      if (best.length >= 3) {
        starts = best;
        numbering = best === bracket ? "bracket" : best === label ? "label" : "number";
        if (numbering !== "label") nextNumber = (starts[starts.length - 1].number ?? 0) + 1;
      } else {
        // A scanned list is read by where it is printed (entry.scanned),
        // and numbered in print order where it was a numbered one.
        const scan = block.lines.every((l) => scannedPage(layout.pages[l.page - 1])) ? scannedStarts(block.lines, nextNumber) : null;
        if (scan) {
          listed = scan.lines;
          starts = scan.numbered ? scan.starts : scan.starts.map((start) => ({ ...start, number: null }));
          if (scan.numbered) { numbering = "bracket"; nextNumber += starts.length; }
        } else {
          starts = layoutStarts(block.lines);
        }
      }
      starts.forEach((start, i) => {
        const end = i + 1 < starts.length ? starts[i + 1].at : listed.length;
        let lines = listed.slice(start.at, end);
        // In a two-column last page, a reference can begin at the foot of
        // the left column and continue at the top of the right. Editorial
        // matter above that continuation (for example ACKNOWLEDGMENTS and
        // its prose) lies between the two entry markers in reading order.
        // Bibliography lines keep one type size; omit the intervening page
        // matter instead of splicing it into the printed reference.
        const entrySize = lines[0]?.size ?? 0;
        // (A scan's sizes are OCR's guesses, a point apart line by line.)
        // (So is a numbered list's on a scan: an entry's second line read a
        // point smaller than its first is still the entry's.)
        const apart = lines[0] && scannedPage(layout.pages[lines[0].page - 1]) ? Math.max(0.6, 0.2 * entrySize) : 0.6;
        if (start.rule !== ENTRY_SCANNED) lines = lines.filter((line, at) => at === 0 || (Math.abs(line.size - entrySize) < apart && (!line.bold || lines[0].bold)));
        const flow = flowOf(lines);
        const raw = flow.text.slice(start.prefix).replace(/\s+/g, " ").trim();
        if (raw.length < 12) return;
        const fields = parseEntry(raw);
        const page = layout.pages[lines[0].page - 1];
        const entry: Entry = {
          key: `b${entries.length}`, index: entries.length, number: start.number, label: start.label, raw, lines,
          ...fields, page: lines[0].page, y: lines[0].top / page.height,
        };
        entries.push(entry);
        into.add(start.rule.id, entry.page, raw.slice(0, 90), lines.map((l) => ({
          page: l.page, x: l.x0 / page.width, y: l.top / layout.pages[l.page - 1].height,
          w: (l.x1 - l.x0) / page.width, h: (l.bottom - l.top) / layout.pages[l.page - 1].height,
        })));
        for (const rule of fields.rules) into.add(rule, entry.page, raw.slice(0, 60), []);
      });
    }
    return { entries, numbering, lines: inside };
  };
  // Each stretch alone first: only those that read as a bibliography are
  // kept, and then read together, so numbering carries from one to the next.
  found = found.filter((block) => {
    const alone = parse([block], new Trace());
    const dated = alone.entries.filter((e) => e.year !== null).length;
    const kept = alone.entries.length >= 3 && dated >= 0.5 * alone.entries.length;
    if (!kept && block.heading) trace.add(BIB_QUALITY.id, block.heading.page, `dropped: ${block.heading.text} (${alone.entries.length} entries, ${dated} dated)`, []);
    return kept;
  });
  let result = parse(found);
  if (result.entries.length < 3) {
    found = trailingList(layout, trace);
    const fallback = parse(found);
    if (fallback.entries.length > result.entries.length) result = fallback;
  }
  return result;
}
