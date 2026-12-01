// The rules of a scanned paper. A printed page draws the bar between a
// rule's premises and its conclusion, and its formulas come as the paper
// set them; the rules of inference.ts read both. A scan draws neither:
// the bar is ink in the picture and the formulas are whatever an eye made
// of them ("ΓΕΗ: {Th/tr" for a typing judgement). What a scan does keep
// is the rule's name, set in brackets beside it and cited in brackets
// from the text: "(A3)", "(HinA)", "(embed)". So here a rule is read
// from its name (scan.rule.label), its box is the row set beside the
// name (scan.rule.box), and the text cites it by the name in brackets
// (scan.rule.mention).

import type { DocumentLink } from "../../../cloudflare/src/papers/reading";
import type { Rule } from "./inference";
import { boxesOf, offsetIn, scannedPage, type Flow, type Layout, type Line } from "./layout";
import { SCAN_RULE_BOX, SCAN_RULE_LABEL, SCAN_RULE_MENTION } from "./registry";
import type { Trace } from "./trace";

// A capital an eye reads in the wrong alphabet is the one it looks like:
// "(Α3)" with a Greek alpha is (A3).
const ALIKE: Record<string, string> = {
  "Α": "A", "Β": "B", "Ε": "E", "Ζ": "Z", "Η": "H", "Ι": "I", "Κ": "K", "Μ": "M", "Ν": "N", "Ο": "O", "Ρ": "P", "Τ": "T", "Υ": "Y", "Χ": "X",
  "А": "A", "В": "B", "Е": "E", "К": "K", "М": "M", "Н": "H", "О": "O", "Р": "P", "С": "C", "Т": "T", "Х": "X",
  "а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "х": "x",
};
export const alike = (text: string) => text.replace(/[Α-ΧА-х]/g, (c) => ALIKE[c] ?? c);

// A name in brackets: letters and digits from a letter, hyphens between.
const NAMED = SCAN_RULE_LABEL.pattern!;
const NAME = new RegExp(NAMED.source, "gu");
// No name: a letter alone ("(n)" steps, a type "(T)"), a numeral ("(ii)").
const NO_NAME = /^(?:\p{L}|[ivx]{1,4})$/u;
// A statement's own name follows its number: "Lemma 2.3 (Progress)".
const STATED = /(?:Lemma|Theorem|Definition|Corollary|Proposition|Claim|Example|Remark)\s+[\dA-Z][\d.]*\s*$/;
// A digit read as the letter it looks like, after the name's first
// letter: "(Al)" is (A1) where the paper has an (A1) and no (Al).
const reread = (name: string) => name[0] + name.slice(1).replace(/[lI]/g, "1").replace(/O/g, "0");

// How far from a name's middle, in its size, a line of its rule may have
// its own (a premise over a conclusion, the name level with the bar
// between them); how wide a blank the rule's row may have, in sizes, and
// how far its first piece may stand from the name, in the page's width;
// and how wide once a formula read whole is in it; how far apart, in
// sizes, two names of one figure stand at most; how far over or under
// the row a line stacked on it may stand off it, and how far from the
// name's middle at most.
const REACH = 1.15, BLANK = 9, AFTER = 3, FIRST = 0.35, FIGURE = 8, PAD = 2, STACK = 0.8, TALLEST = 4;

// Where a line reaches down the page: by the box a better eye drew round
// it where it gave one, a fraction standing taller than the line's size
// says.
const reachOf = (line: Line): { top: number; bottom: number } => {
  const boxed = line.runs.filter((r) => r.top !== undefined && r.bottom !== undefined);
  return boxed.length ? { top: Math.min(...boxed.map((r) => r.top!)), bottom: Math.max(...boxed.map((r) => r.bottom!)) } : { top: line.top, bottom: line.bottom };
};
// The same for the part of a line between two places across it: by the
// formulas there, where the line has any.
const reachBetween = (line: Line, x0: number, x1: number): { top: number; bottom: number } => {
  const formulas = line.runs.flatMap((r) => r.formulas ?? []).filter((f) => f.x1 > x0 && f.x0 < x1);
  return formulas.length ? { top: Math.min(line.top, ...formulas.map((f) => f.top)), bottom: Math.max(line.bottom, ...formulas.map((f) => f.bottom)) } : { top: line.top, bottom: line.bottom };
};
const formal = (line: Line, x0 = -Infinity, x1 = Infinity) => line.runs.some((r) => (r.formulas ?? []).some((f) => f.x1 > x0 && f.x0 < x1));

interface Label { line: Line; name: string; start: number; end: number; x0: number; x1: number; middle: number }

const xAt = (line: Line, char: number, end = false): number => {
  const ref = line.chars[Math.min(char, line.chars.length - 1)];
  if (!ref || ref.run < 0) return end ? line.x1 : line.x0;
  const run = line.runs[ref.run];
  return run.x + offsetIn(run, ref.at + (end ? 1 : 0));
};

// Running text: three words or more in small letters, names in brackets
// aside ("(var) Γ ⊢ x (const) Γ ⊢ c (app)" is a row of three rules).
const prose = (text: string) => (alike(text).replace(NAME, " ").match(/(?<![\p{L}\d])[a-z]{3,}(?![\p{L}\d])/gu) ?? []).length >= 3;

// A name the sentence round it cites, on a line that is no running text
// by its words: a small word before it ("Thus by (trans)" ending a line
// of symbols), a clause closed after it ("(H4)." ending a sentence on a
// line of its own).
const inSentence = (text: string, start: number, end: number) => /^\s*[.,;:]/.test(text.slice(end)) || /(?<![\p{L}\d])[a-z]{2,}\s*$/u.test(alike(text.slice(0, start)));

function namesIn(text: string): { name: string; start: number; end: number }[] {
  const folded = alike(text);
  return [...folded.matchAll(NAME)].map((m) => ({ name: m.groups!.name, start: m.index!, end: m.index! + m[0].length })).filter((n) => !NO_NAME.test(n.name));
}

// A rule known by a number: "(4)" at the head of its row in a figure of
// reduction rules, cited as "rule (4)", "rules (6) through (9)". A number
// in brackets is much else too (an equation's, a step's in a worked
// example), so a figure's numbers are rules' only where they count up
// from one, three or more, and the text says "rule" of one of them
// (rule.scan.number).
// (Hard after another: a row's three labels read as one word, "(1)(2)(3)".)
const NUMBER = /(?<![\p{L}\d\]}])\((?<name>\d{1,2})\)/gu;
const RULES_NUMBERED = /(?<![\p{L}])[Rr]ules?(?:\s+is)?\s+\(\d{1,2}\)(?:[\s,)]*(?:and|through|to|or|[-–])?\s*\(\d{1,2}\))*/gu;
// How many words in small letters a row headed by its number may have and
// be a rule still, not a sentence ("(7) Since e typechecks, we must …").
const HEADED = 4;
const smallWords = (text: string) => (alike(text).match(/(?<![\p{L}\d])[a-z]{3,}(?![\p{L}\d])/gu) ?? []).length;
const numbersIn = (text: string, from = 0) => [...text.matchAll(NUMBER)].map((m) => ({ name: m.groups!.name, start: from + m.index!, end: from + m.index! + m[0].length }));

export function findScannedRules(layout: Layout, skip: Set<Line>, flows: Flow[], trace: Trace): { rules: Rule[]; links: DocumentLink[]; pages: Set<number> } {
  const pages = new Set(layout.pages.filter((page) => scannedPage(page)).map((page) => page.number));
  const none = { rules: [], links: [], pages };
  if (!pages.size) return none;
  // The names set as labels: in brackets, on a line that is no running
  // text, and that no sentence round them cites.
  const labels: Label[] = [];
  for (const page of layout.pages) {
    if (!pages.has(page.number)) continue;
    for (const line of page.lines) {
      if (line.furniture || skip.has(line) || prose(line.text)) continue;
      for (const n of namesIn(line.text)) {
        if (inSentence(line.text, n.start, n.end) || STATED.test(line.text.slice(0, n.start))) continue;
        const reach = reachOf(line);
        labels.push({ line, ...n, x0: xAt(line, n.start), x1: xAt(line, n.end - 1, true), middle: (reach.top + reach.bottom) / 2 });
      }
    }
  }
  // The numbers set as labels: on such lines too, or heading a row with
  // a word or two in it ("(4) fix f(x:τ).e ↦ …"), counting up from one
  // down the page and along each row, each no further from the last than
  // two names of one figure stand.
  const counts: Label[][] = [];
  for (const page of layout.pages) {
    if (!pages.has(page.number)) continue;
    const found: Label[] = [];
    for (const line of page.lines) {
      if (line.furniture || skip.has(line)) continue;
      if (prose(line.text) && !(/^\s*\(\d{1,2}\)/.test(line.text) && smallWords(line.text) <= HEADED)) continue;
      const reach = reachOf(line);
      for (const n of numbersIn(line.text)) {
        if (inSentence(line.text, n.start, n.end)) continue;
        found.push({ line, ...n, x0: xAt(line, n.start), x1: xAt(line, n.end - 1, true), middle: (reach.top + reach.bottom) / 2 });
      }
    }
    const level = (a: Label, b: Label) => Math.abs(a.middle - b.middle) <= 0.6 * Math.max(a.line.size, b.line.size);
    found.sort((a, b) => (level(a, b) ? a.x0 - b.x0 : a.middle - b.middle));
    // Every "(1)" may open a count; a number goes on the latest count
    // that waits for it (a figure's "(4)", not the example's above it).
    const open: Label[][] = [];
    for (const l of found) {
      if (l.name === "1") { open.push([l]); continue; }
      const count = [...open].reverse().find((c) => Number(l.name) === c.length + 1 && l.middle - c[c.length - 1].middle <= FIGURE * Math.max(l.line.size, c[c.length - 1].line.size));
      count?.push(l);
    }
    counts.push(...open.filter((c) => c.length >= 3));
  }
  // The numbers the text cites as rules, and the figures that count as
  // far as it cites: "rule (9)" is none of a worked example's three steps.
  const said: { flow: Flow; start: number; end: number; name: string }[] = [];
  if (counts.length) {
    for (const flow of flows) {
      for (const rules of flow.text.matchAll(RULES_NUMBERED)) {
        for (const n of numbersIn(rules[0], rules.index!)) {
          const at = flow.at[n.start];
          if (!at || !pages.has(at.line.page) || counts.some((c) => c.some((l) => l.line === at.line && l.start === at.char))) continue;
          said.push({ flow, ...n });
        }
      }
    }
  }
  const furthest = Math.max(0, ...said.map((m) => Number(m.name)));
  const numbered = furthest ? counts.filter((c) => c.length >= furthest).flat() : [];
  labels.push(...numbered);
  if (!labels.length) return none;
  // The names the text cites: in brackets, in running text.
  const cited = new Map<string, { flow: Flow; start: number; end: number; name: string }[]>();
  if (numbered.length) for (const m of said) cited.set(m.name, [...cited.get(m.name) ?? [], m]);
  for (const flow of flows) {
    for (const n of namesIn(flow.text)) {
      const at = flow.at[n.start];
      if (!at || !pages.has(at.line.page) || labels.some((l) => l.line === at.line && l.start === at.char)) continue;
      if (!prose(at.line.text) && !inSentence(at.line.text, at.char, at.char + (n.end - n.start))) continue;
      if (STATED.test(at.line.text.slice(0, at.char))) continue;
      cited.set(n.name, [...cited.get(n.name) ?? [], { flow, ...n }]);
    }
  }
  const labelled = new Set(labels.map((l) => l.name));
  // A citation misread names the label it was read from.
  for (const [name, mentions] of [...cited]) {
    if (labelled.has(name) || !labelled.has(reread(name))) continue;
    cited.set(reread(name), [...cited.get(reread(name)) ?? [], ...mentions]);
    cited.delete(name);
  }
  // A label is a rule's where the text cites it, or where it stands in
  // one figure with one the text cites: "(types)" and "(labels)" heading
  // a grammar's rows are cited by no one.
  const kept = new Set<Label>();
  const figureOf = new Map<Label, Label[]>();
  for (const number of pages) {
    const here = labels.filter((l) => l.line.page === number).sort((a, b) => a.middle - b.middle);
    let figure: Label[] = [];
    const close = () => { if (figure.some((l) => cited.has(l.name))) for (const l of figure) { kept.add(l); figureOf.set(l, figure); } figure = []; };
    for (const l of here) {
      const last = figure[figure.length - 1];
      if (last && l.middle - last.middle > FIGURE * Math.max(l.line.size, last.line.size)) close();
      figure.push(l);
    }
    close();
  }
  if (kept.size < 2) return none;
  const size = (page: number): [number, number] => [layout.pages[page - 1].width, layout.pages[page - 1].height];
  const rules: Rule[] = [];
  const byName = new Map<string, Rule[]>();
  const all = [...kept].sort((a, b) => a.line.page - b.line.page || a.middle - b.middle || a.x0 - b.x0);
  const measure = (label: Label, strict: boolean) => {
    const page = layout.pages[label.line.page - 1];
    const gutter = guttered.get(page.number);
    const reach = REACH * Math.min(label.line.size, layout.bodySize);
    // What is set level with the name and after it: the rest of its own
    // line, and the lines beside it, each up to the next name.
    interface Piece { x0: number; x1: number; top: number; bottom: number; named: boolean; formal: boolean }
    const pieces: Piece[] = [];
    const others = all.filter((o) => o !== label && o.line.page === label.line.page);
    const part = (line: Line, x0: number, x1: number): Piece => ({ x0, x1, ...reachBetween(line, x0, x1), named: false, formal: formal(line, x0, x1) });
    const name = (o: Label): Piece => ({ x0: o.x0, x1: o.x1, top: o.line.top, bottom: o.line.bottom, named: true, formal: false });
    for (const line of page.lines) {
      const whole = reachOf(line);
      if (line.furniture || skip.has(line) || Math.abs((whole.top + whole.bottom) / 2 - label.middle) > reach) continue;
      const names = others.filter((o) => o.line === line).sort((a, b) => a.x0 - b.x0);
      if (line === label.line) {
        const next = names.find((o) => o.x0 >= label.x1);
        if (label.end < line.text.trimEnd().length && (!next || next.start > label.end)) pieces.push(part(line, label.x1, next ? next.x0 : line.x1));
        if (next) pieces.push(name(next));
      } else if (line.x0 >= label.x1 - label.line.size) {
        const first = names[0];
        if (first && first.x0 > line.x0 + 1) pieces.push(part(line, line.x0, first.x0));
        pieces.push(first ? name(first) : { x0: line.x0, x1: line.x1, ...whole, named: false, formal: formal(line) });
      }
    }
    pieces.sort((a, b) => a.x0 - b.x0);
    const box = { x0: label.x0, x1: label.x1, top: label.line.top, bottom: label.line.bottom };
    let taken = 0, formulated = false, until = Infinity;
    for (const piece of pieces) {
      // A formula read whole is the rule: only what stands hard by it
      // follows (a side condition), not the next column's equations.
      const blank = formulated ? AFTER * label.line.size : taken ? BLANK * label.line.size : FIRST * page.width;
      // The next rule's name ends this one, clear of its box.
      if (piece.named) { until = piece.x0 - 2 * PAD; break; }
      if (piece.x0 - box.x1 > blank) break;
      // Over the gutter between the page's columns only hard by: what
      // stands level in the next column is another figure's.
      if (strict && gutter && box.x1 <= gutter[0] && piece.x0 >= gutter[1] && piece.x0 - box.x1 > AFTER * label.line.size) break;
      box.x1 = Math.max(box.x1, piece.x1); box.top = Math.min(box.top, piece.top); box.bottom = Math.max(box.bottom, piece.bottom);
      taken += 1; formulated ||= piece.formal;
    }
    // What is stacked on the row: a line hard over or under what is
    // taken, across it, and nearer this name than any other, is the
    // rule's too (a conclusion set a little low under its bar), a line
    // of running text aside.
    const from = label.x1;
    for (let grown = taken > 0; grown;) {
      grown = false;
      for (const line of page.lines) {
        if (line.furniture || skip.has(line) || line === label.line || prose(line.text) || others.some((o) => o.line === line)) continue;
        const r = reachOf(line);
        const middle = (r.top + r.bottom) / 2;
        if (r.top >= box.top - 0.5 && r.bottom <= box.bottom + 0.5) continue;
        const gap = Math.max(r.top - box.bottom, box.top - r.bottom);
        const across = Math.min(line.x1, box.x1) - Math.max(line.x0, from);
        if (gap > STACK * label.line.size || across < 0.5 * Math.min(line.x1 - line.x0, box.x1 - from)) continue;
        if (line.x0 < from - label.line.size || line.x1 > Math.min(box.x1, until) + BLANK * label.line.size) continue;
        const away = Math.abs(middle - label.middle);
        if (away > TALLEST * label.line.size || others.some((o) => Math.abs(middle - o.middle) < away)) continue;
        box.x1 = Math.max(box.x1, line.x1); box.top = Math.min(box.top, r.top); box.bottom = Math.max(box.bottom, r.bottom);
        grown = true;
      }
    }
    return { box, until };
  };
  // The blank between a two-column page's columns, by its running text.
  const guttered = new Map<number, [number, number]>();
  for (const page of layout.pages) {
    if (!pages.has(page.number)) continue;
    const text = page.lines.filter((l) => !l.furniture && prose(l.text));
    const left = text.filter((l) => l.x1 < page.width * 0.52), right = text.filter((l) => l.x0 > page.width * 0.48);
    if (left.length < 3 || right.length < 3) continue;
    const from = Math.max(...left.map((l) => l.x1)), to = Math.min(...right.map((l) => l.x0));
    if (to - from > 0.5 * layout.bodySize) guttered.set(page.number, [from, to]);
  }
  // A figure set across both columns is known by a rule of its own that
  // reaches over the gutter with no such blank; in one, a row broken by
  // a misreading may still reach over it ("(H4) [ … Ĥ").
  const strictly = new Map(all.map((label) => [label, measure(label, true)]));
  const across = (label: Label) => { const g = guttered.get(label.line.page); return Boolean(g) && strictly.get(label)!.box.x1 > g![1]; };
  for (const label of all) {
    const page = layout.pages[label.line.page - 1];
    const { box, until } = (figureOf.get(label) ?? []).some(across) ? measure(label, false) : strictly.get(label)!;
    const rule: Rule = {
      key: `rs${rules.length}`, kind: "rule", label: `(${label.name})`, caption: label.line, page: page.number,
      x: Math.max(0, box.x0 - PAD) / page.width, y: Math.max(0, box.top - PAD) / page.height,
      w: (Math.min(page.width, Math.max(label.x1, Math.min(box.x1, until)) + PAD) - Math.max(0, box.x0 - PAD)) / page.width, h: (Math.min(page.height, box.bottom + PAD) - Math.max(0, box.top - PAD)) / page.height,
      name: label.name, shape: "short", bracketed: true, category: "beside", labels: [label.line],
    } as Rule;
    rules.push(rule);
    byName.set(label.name, [...byName.get(label.name) ?? [], rule]);
    trace.add(SCAN_RULE_LABEL.id, page.number, rule.label, [{ page: page.number, x: label.x0 / page.width, y: label.line.top / page.height, w: (label.x1 - label.x0) / page.width, h: (label.line.bottom - label.line.top) / page.height }]);
    trace.add(SCAN_RULE_BOX.id, page.number, rule.label, [{ page: rule.page, x: rule.x, y: rule.y, w: rule.w, h: rule.h }]);
  }
  // A name more than one rule goes by cites the last so named before it,
  // or the first where it comes before them all (rule.mention).
  const place = (page: number, top: number) => page * 1e5 + top;
  const links: DocumentLink[] = [];
  for (const [name, mentions] of cited) {
    const named = byName.get(name);
    if (!named) continue;
    for (const m of mentions) {
      const at = m.flow.at[m.start]!;
      const rule = named.filter((r) => place(r.page, r.caption.top) <= place(at.line.page, at.line.top)).pop() ?? named[0];
      const boxes = boxesOf(m.flow, m.start, m.end, size);
      for (const box of boxes) links.push({ float: rule.key, label: `(${name})`, ...box });
      trace.add(SCAN_RULE_MENTION.id, boxes[0]?.page ?? 0, `(${name})`, boxes);
    }
  }
  links.sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x);
  return { rules, links, pages };
}
