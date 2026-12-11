// A paper read by rules, from pages already read (page.ts): its references,
// the citations that point at them, and the links to its figures, tables,
// sections, footnotes and named rules, and where its theorems, lemmas,
// definitions and proofs open, in the shapes the Worker stores
// (cloudflare/src/papers/reading.ts). Nothing here reads a file, so the
// viewer runs it in the browser (viewer/src/readingWorker.js) as the host
// does on a PDF (analyze.ts). See registry.ts for how the rules are kept.

import type { Analysis } from "../../../cloudflare/src/papers/reading";
import { findBibliography } from "./bibliography";
import { readHeadings, type Heading } from "./contents";
import { findCitations } from "./citations";
import { findFloats, findMentions } from "./floats";
import { findFootnoteMarkers, findFootnotes } from "./footnotes";
import { findRuleMentions, findRules } from "./inference";
import { unturned } from "./ocr";
import { findScannedRules } from "./scannedRules";
import { findSectionMentions, findSections, keyOf as sectionKey } from "./sections";
import { SECTION_HEADING_COUNTED } from "./registry";
import { findStatementMentions, findStatements } from "./statements";
import { flowOf, layout as layOut, type Layout, type Line } from "./layout";
import type { Page } from "./page";
import { Trace } from "./trace";

export interface RulesResult {
  analysis: Analysis;
  trace: Trace;
  stats: { pages: number; bodySize: number; numbering: string; twoColumnPages: number; floats: number; sections: number; footnotes: number; rules: number; statements: number };
}

/**
 * Pages already read (page.ts, readPages), as the viewer reads them in the
 * browser: the analysis, and the headings its Navigator falls back on when
 * the PDF has no outline (contents.ts), from one layout.
 */
export function analyzePages(pages: Page[]): { analysis: Analysis; headings: Heading[] } {
  const layout = layOut({ pages, info: { title: "", author: "" } });
  const { analysis, headings } = analyzed(layout);
  return { analysis, headings };
}

export function analyzeLayout(layout: Layout): RulesResult {
  const { analysis, trace, stats } = analyzed(layout);
  return { analysis, trace, stats };
}

// Small type at the foot of a column (a footnote, AAAI's copyright notice)
// sits in reading order between the column's last line and the next
// column's first, which is often the middle of a sentence: "(Genesereth,
// [the notice] Love, and Pell 2005; Love et al. 2006)". It is read after
// the page's text instead, so the sentence runs on whole and what the note
// itself cites is still read.
function footLast(lines: Line[], bodySize: number): Line[] {
  const across = (a: Line, b: Line) => Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 0;
  const body = (l: Line) => Math.abs(l.size - bodySize) <= 0.03 * bodySize;
  const foot = new Set(lines.filter((l) => l.size < bodySize - 0.5
    && lines.some((o) => o.page === l.page && o.bottom <= l.top && across(o, l) && body(o))
    && !lines.some((o) => o.page === l.page && o.top >= l.bottom && across(o, l) && body(o))));
  return foot.size ? [...lines.filter((l) => !foot.has(l)), ...lines.filter((l) => foot.has(l))] : lines;
}

// The rules read from print, which the text cites as print does.
const printedRules = <R extends { key: string }>(rules: Map<string, R>) => new Map([...rules].filter(([, rule]) => !rule.key.startsWith("rs")));

function analyzed(layout: Layout) {
  const trace = new Trace();
  const bibliography = findBibliography(layout, trace);
  // The text that can cite and mention: everything but the bibliography
  // itself and the page furniture, one flow per page.
  const readable = (line: Line) => !line.furniture && !bibliography.lines.has(line);
  const flows = layout.pages.map((page) => flowOf(footLast(page.lines.filter(readable), layout.bodySize)));
  const floats = findFloats(layout, trace);
  const sections = findSections(layout, bibliography.lines, floats.values(), trace);
  // The contents' numbered headings stand in where that found none for a
  // number: set apart by capitals or a face of their own, and kept by the
  // paper's count (section.heading-counted).
  const contents = readHeadings(layout, bibliography.lines, floats.values(), trace);
  for (const heading of contents.numbered) {
    if (sections.has(sectionKey(heading.label))) continue;
    sections.set(sectionKey(heading.label), { ...heading, key: `s${sections.size}` });
    trace.add(SECTION_HEADING_COUNTED.id, heading.page, heading.caption.text.slice(0, 80), [{ page: heading.page, x: heading.x, y: heading.y, w: heading.w, h: heading.h }]);
  }
  // A section's heading labels no rule ("D Erasure" over the erasure's
  // equations).
  const unlabelled = new Set([...bibliography.lines, ...[...sections.values()].map((s) => s.caption)]);
  const rules = findRules(layout, unlabelled, flows, trace, floats.values());
  // A scanned page's rules are read from their names instead: it draws
  // no bar, and its formulas are an eye's guess (rule.scan.label).
  const scanned = findScannedRules(layout, unlabelled, flows, trace);
  for (const [name, rule] of [...rules]) if (scanned.pages.has(rule.page)) rules.delete(name);
  for (const rule of scanned.rules) rules.set(`\n${rule.key}`, rule);
  const statements = findStatements(layout, bibliography.lines, floats.values(), trace, new Set([...sections.values()].map((s) => s.caption)));
  const links = flows.flatMap((flow) => [
    ...findMentions(flow, floats, layout, trace), ...findSectionMentions(flow, sections, layout, trace), ...findRuleMentions(flow, printedRules(rules), layout, trace),
    ...findStatementMentions(flow, statements, layout, trace),
  ]);
  links.push(...scanned.links);
  const citations = findCitations(layout, flows, bibliography, trace);
  const notes = findFootnotes(layout, trace);
  links.push(...findFootnoteMarkers(layout, notes, citations.flatMap((c) => c.boxes), trace));
  const analysis: Analysis = {
    references: bibliography.entries.map((e) => ({
      key: e.key, index: e.index, raw: e.raw, title: e.title, authors: e.authors, year: e.year,
      journal: e.journal, doi: e.doi, arxiv_id: e.arxiv_id, page: e.page, y: e.y,
    })),
    citations,
    floats: [
      ...floats.values(), ...sections.values(), ...notes.values(), ...statements.values(),
      ...[...rules.values()].map(({ name: _n, shape: _s, bracketed: _b, category: _c, labels: _l, ...rule }) => rule),
    ].map(({ caption: _, ...float }) => float),
    links,
  };
  // What was found on a page read turned upright goes back onto the paper
  // as it is printed (ocr.ts).
  const turn = new Map(layout.pages.filter((page) => page.turned).map((page) => [page.number, page.turned]));
  if (turn.size) {
    analysis.floats = analysis.floats.map((float) => {
      const back = unturned(float, turn.get(float.page));
      const whole = (back as { whole?: { x: number; y: number; w: number; h: number } }).whole;
      return whole ? { ...back, whole: unturned(whole, turn.get(float.page)) } : back;
    });
    analysis.links = analysis.links.map((link) => unturned(link, turn.get(link.page)));
    analysis.citations = analysis.citations.map((cite) => ({ ...cite, boxes: cite.boxes.map((box) => unturned(box, turn.get(box.page))) }));
  }
  return {
    analysis, trace, headings: contents.headings,
    stats: {
      pages: layout.pages.length, bodySize: layout.bodySize, numbering: bibliography.numbering,
      twoColumnPages: layout.pages.filter((p) => p.twoColumn).length, floats: floats.size, sections: sections.size, footnotes: notes.size, rules: rules.size, statements: statements.size,
    },
  };
}
