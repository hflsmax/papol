// The rules on PDFs written here: a title block, and a page's references,
// markers, figures and footnotes, as the viewer reads them (paper.ts) and
// the scripts measure them (analyze.ts).
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import * as esbuild from "esbuild";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(os.tmpdir(), `papol-rules-paper-${process.pid}.mjs`);
await esbuild.build({
  stdin: { contents: 'export { analyzeWithRules, headerWithRules } from "./analyze";', resolveDir: path.join(here, "../src/rules"), loader: "ts" },
  outfile: out, bundle: true, platform: "node", format: "esm", logLevel: "error",
});
const { analyzeWithRules, headerWithRules } = await import(pathToFileURL(out).href);

// A one-page PDF written here, line by line in Helvetica at 10pt: enough
// for the rules to find a caption, a mention of it, citations and a
// bibliography of three entries (fewer is not taken for a bibliography).
// A string instead of a line is drawing operators, put in as they are; a
// fifth item "italic" sets the line in Helvetica-Oblique.
function writtenPdf(lines) { return writtenPdfPages([lines]); }

function writtenPdfPages(pages) {
  const contents = pages.map((lines) => lines.map((line) => (typeof line === "string" ? line
    : `BT /${line[4] === "italic" ? "F2" : "F1"} ${line[3] ?? 10} Tf ${line[0]} ${line[1]} Td (${line[2].replace(/[()\\]/g, "\\$&")}) Tj ET`)).join("\n"));
  const firstContent = 3 + pages.length;
  const firstFont = firstContent + pages.length;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + i} 0 R`).join(" ")}] /Count ${pages.length} >>`,
    ...pages.map((_, i) => `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Contents ${firstContent + i} 0 R /Resources << /Font << /F1 ${firstFont} 0 R /F2 ${firstFont + 1} 0 R >> >> >>`),
    ...contents.map((content) => `<< /Length ${content.length} >>\nstream\n${content}\nendstream`),
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique >>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => { const at = pdf.length; pdf += `${i + 1} 0 obj\n${body}\nendobj\n`; return at; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}

const TITLE_PAGE = writtenPdf([
  [60, 740, "Metamaterial Mechanisms", 20],
  [60, 712, "Alexandra Ion, Johannes Frohnhofen and Patrick Baudisch", 11],
  [60, 698, "Hasso Plattner Institute, Potsdam, Germany", 9],
  [60, 660, "Abstract", 11],
  [60, 645, "Metamaterials are designed to exhibit unusual behavior, which we turn into mechanisms."],
  [60, 120, "Published online: 16 October 2016. https://doi.org/10.1145/2984511.2984540", 8],
]);

describe("the title block", () => {
  it("reads the title block: the largest line, the names under it, the printed DOI and date", async () => {
    {
      const body = (await headerWithRules(TITLE_PAGE)).header;
      assert.deepEqual(body, {
        title: "Metamaterial Mechanisms", authors: ["Alexandra Ion", "Johannes Frohnhofen", "Patrick Baudisch"],
        journal: null, year: 2016, doi: "10.1145/2984511.2984540", arxiv_id: null,
      });
    }
  });

  it("ignores a large drop cap whose remaining letters are superscript (c8d08f75)", async () => {
    const page = writtenPdf([
      [250, 740, "RipTide", 24],
      [50, 708, "A programmable, energy-minimal dataflow compiler and architecture", 18],
      [50, 675, "Graham Gobieski, Souradip Ghosh and Marijn Heule", 10],
      [50, 640, "Abstract", 10],
      // TeX-style drop cap: only the R is on the baseline. The rest of the
      // word is raised and must not make this look like a 26-point title.
      "BT /F1 26 Tf 50 300 Td (R) Tj /F1 10 Tf 7 Ts (ECENT) Tj ET",
    ]);
    const { header } = await headerWithRules(page);
    assert.equal(header.title, "RipTide: A programmable, energy-minimal dataflow compiler and architecture");
    assert.deepEqual(header.authors, ["Graham Gobieski", "Souradip Ghosh", "Marijn Heule"]);
  });

  it("prefers the coherent title and author block to a larger conference logo", async () => {
    const page = writtenPdf([
      [150, 760, "SYSTEMS WEEK", 28],
      [70, 690, "Small but complete paper title", 17],
      [70, 665, "Ada Lovelace and Alan Turing", 10],
      [70, 640, "University of Example, London, UK", 9],
      [70, 610, "Abstract", 10],
      [70, 590, "This paper presents a result whose body is set in ordinary type."],
    ]);
    const { header } = await headerWithRules(page);
    assert.equal(header.title, "Small but complete paper title");
    assert.deepEqual(header.authors, ["Ada Lovelace", "Alan Turing"]);
  });

  it("returns no low-confidence title for an isolated display label", async () => {
    const page = writtenPdf([
      [220, 700, "SYSTEM", 30],
      [60, 620, "Ordinary body text continues here with enough words to establish its normal font size."],
      [60, 605, "It has no title block, author row, abstract boundary, or corroborating document title."],
    ]);
    const { header } = await headerWithRules(page);
    assert.equal(header.title, null);
    assert.deepEqual(header.authors, []);
  });

  it("removes a source line number merged onto a review manuscript's title", async () => {
    const page = writtenPdf([
      [20, 740, "1 Choreographing Effects", 15],
      [20, 720, "2", 7],
      [45, 712, "The abstract begins without a heading and fills the width of the manuscript."],
      [20, 700, "3", 7],
      [45, 692, "Its next line establishes the ordinary body font size for title scoring."],
      [20, 680, "4", 7],
    ]);
    const { header } = await headerWithRules(page);
    assert.equal(header.title, "Choreographing Effects");
  });

  it("finds a title page after a cover and joins quirky author names", async () => {
    const pdf = writtenPdfPages([
      [[60, 700, "A publisher cover leaf with ordinary descriptive copy and no title block."]],
      [[60, 700, "This page intentionally left blank."]],
      [
        [70, 680, "Geometric Folding", 28],
        [70, 645, "Algorithms", 28],
        [70, 585, "Linkages, Origami, Polyhedra", 18],
        [70, 530, "Xiaoyu (Rayne) Zheng, and Michael Kirkedal", 11],
        [250, 512, "Thomsen", 11],
        [70, 485, "Example University, Denmark", 9],
      ],
    ]);
    const { header } = await headerWithRules(pdf);
    assert.equal(header.title, "Geometric Folding Algorithms: Linkages, Origami, Polyhedra");
    assert.deepEqual(header.authors, ["Xiaoyu Zheng", "Michael Kirkedal Thomsen"]);
  });

  it("reads an AI Magazine article: the subtitle over two lines, and the issue stamped on its opening page (d3959dcd)", async () => {
    const pdf = writtenPdfPages([
      [
        [200, 775, "AI Magazine Volume 26 Number 2 (2005)", 9],
        [90, 150, "A general game playing system is one that can accept a formal description of a game and play it.", 8],
        [100, 140, "In order to promote work in this area, the AAAI is sponsoring an open competition this summer.", 8],
        [42, 50, "62 AI MAGAZINE", 9],
      ],
      [
        [130, 740, "General Game", 36],
        [180, 704, "Playing:", 36],
        [175, 655, "Overview of the", 20],
        [165, 625, "AAAI Competition", 20],
        [115, 570, "Michael Genesereth, Nathaniel Love, and Barney Pell", 12],
        [50, 500, "Games of strategy, such as chess, couple intellectual activity with competition, and we can"],
        [50, 488, "exercise and improve our intellectual skills by playing such games against one another."],
        [50, 476, "The competition adds excitement and allows us to compare our skills to those of others."],
        [50, 464, "The same motivation accounts for interest in computer game playing as a testbed for AI."],
      ],
    ]);
    const { header } = await headerWithRules(pdf);
    assert.equal(header.title, "General Game Playing: Overview of the AAAI Competition");
    assert.deepEqual(header.authors, ["Michael Genesereth", "Nathaniel Love", "Barney Pell"]);
    assert.equal(header.journal, "AI Magazine");
    assert.equal(header.year, 2005);
  });

  it("reads a Stanford technical report: the title's short first line, no group among the authors, and the dated head (946f7dd3)", async () => {
    const pdf = writtenPdf([
      [72, 693, "LG-2006-01"],
      [478, 693, "March 4, 2008"],
      [226, 593, "General Game Playing:", 17],
      [162, 567, "Game Description Language Specification", 17],
      [70, 510, "Nathaniel Love, Timothy Hinrichs, David Haley, Eric Schkufza, Michael Genesereth", 12],
      [250, 259, "Stanford Logic Group", 12],
      [227, 243, "Computer Science Department", 12],
      [256, 226, "Stanford University", 12],
      [268, 209, "353 Serra Mall", 12],
      [255, 193, "Stanford, CA 94305", 12],
    ]);
    const { header } = await headerWithRules(pdf);
    assert.equal(header.title, "General Game Playing: Game Description Language Specification");
    assert.deepEqual(header.authors, ["Nathaniel Love", "Timothy Hinrichs", "David Haley", "Eric Schkufza", "Michael Genesereth"]);
    assert.equal(header.year, 2008);
  });

});

// PACMPL's first page, as acmart sets it: the venue is only in the
// ACM reference paragraph and the page foot, and the issue is the
// conference.
const PACMPL_PAGE = writtenPdf([
  [60, 740, "Sparcl: A Language for Partially-Invertible Computation", 16],
  [60, 715, "KAZUTAKA MATSUDA, Tohoku University, Japan", 9],
  [60, 700, "MENG WANG, University of Bristol, UK", 9],
  [60, 670, "Invertibility is a fundamental concept in computer science, with various manifestations."],
  [60, 180, "ACM Reference Format:", 8],
  [60, 170, "Kazutaka Matsuda and Meng Wang. 2020. Sparcl: A Language for Partially-Invertible Computation. Proc. ACM", 8],
  [60, 160, "Program. Lang. 4, ICFP, Article 118 (August 2020), 31 pages. https://doi.org/10.1145/3408990", 8],
  [60, 60, "Proc. ACM Program. Lang., Vol. 4, No. ICFP, Article 118. Publication date: August 2020.", 7],
]);

describe("the venue", () => {
  it("reads a PACMPL paper's issue as its conference, as Crossref keeps it", async () => {
    const { header } = await headerWithRules(PACMPL_PAGE);
    assert.equal(header.journal, "Proceedings of the ACM on Programming Languages (ICFP)");
    assert.equal(header.year, 2020);
    assert.equal(header.doi, "10.1145/3408990");
  });
});

// An acmart sigplan paper (PEPM '26, aea8d5e8): the title sits at the top
// of page one, within the margin running heads keep to, and the odd pages
// carry it again as their running head; the reference paragraph names the
// series without "the", and the template's placeholder DOI stands in for
// the one ACM has not yet assigned. (Helvetica's standard encoding sets the
// apostrophe written here as the ’ the paper prints.)
const SIGPLAN_PAGES = writtenPdfPages([
  [
    [170, 745, "Epistemic Logic for Polyglots", 20],
    [278, 720, "Luis Garcia", 12],
    [271, 706, "Chris Martens", 12],
    [248, 694, "garcia.lui@northeastern.edu", 10],
    [257, 682, "Northeastern University", 10],
    [280, 670, "Boston, USA", 10],
    [54, 650, "Abstract", 12],
    [54, 635, "A pattern in programming is to stitch together code from disparate programming languages."],
    [54, 623, "This pattern is a manifestation of multilanguage computation, a subject concerning languages."],
    [54, 200, "ACM Reference Format:", 9],
    [54, 190, "Luis Garcia and Chris Martens. 2025. Epistemic Logic for Polyglots. In Proceedings of Partial", 9],
    [54, 180, "Evaluation and Program Manipulation (PEPM '26). ACM, New York, NY, USA, 6 pages. https://doi.org/10.", 9],
    [54, 170, "1145/nnnnnnn.nnnnnnn", 9],
    [54, 80, "(c) 2025 Copyright held by the owner/author(s). Publication rights licensed to ACM.", 8],
    [54, 60, "https://doi.org/10.1145/nnnnnnn.nnnnnnn", 8],
  ],
  [
    [54, 760, "PEPM '26, January 13, 2026, Rennes, France", 8],
    [450, 760, "Luis Garcia, Chris Martens", 8],
    [54, 700, "We introduce the epistemic S4 type system with proof terms following the judgmental approach."],
    [54, 688, "Our presentation of the logic can be viewed as both an extension of the modal logic S4."],
  ],
  [
    [54, 760, "Epistemic Logic for Polyglots", 8],
    [400, 760, "PEPM '26, January 13, 2026, Rennes, France", 8],
    [54, 700, "In the logic developed by Pfenning and Davies, the modality represents validity, a truth."],
    [54, 688, "We can generalize validity by asking to whom is a proposition valid, among principals."],
  ],
]);

describe("an acmart sigplan paper", () => {
  it("keeps the title its odd pages repeat as their running head, and reads past the template's DOI (aea8d5e8)", async () => {
    const { header } = await headerWithRules(SIGPLAN_PAGES);
    assert.equal(header.title, "Epistemic Logic for Polyglots");
    assert.deepEqual(header.authors, ["Luis Garcia", "Chris Martens"]);
    assert.equal(header.journal, "PEPM ’26");
    assert.equal(header.year, 2025);
    assert.equal(header.doi, null);
  });
});

describe("the paper", () => {
  it("reads the references, citations and figure links", async () => {
    const pdf = writtenPdf([
      [60, 740, "Mechanisms were studied before [1], and again [2]."],
      [60, 725, "The latch is shown in Figure 1 below, as in [1, 2]."],
      [60, 500, "Figure 1: A door latch made of cells."],
      [60, 300, "References", 12],
      [60, 280, "[1] Alexandra Ion. 2016. Metamaterial Mechanisms. In Proc. UIST."],
      [60, 265, "[2] Ludwig Wall. 2017. Digital Mechanical Metamaterials. In Proc. CHI."],
      [60, 250, "[3] Robert Kovacs. 2018. Trussformer. In Proc. CHI."],
    ]);
    {
      const body = (await analyzeWithRules(pdf)).analysis;
      assert.deepEqual(Object.keys(body), ["references", "citations", "floats", "links"]);
      assert.deepEqual(body.references.map((r) => [r.key, r.year, r.title]), [
        ["b0", 2016, "Metamaterial Mechanisms"], ["b1", 2017, "Digital Mechanical Metamaterials"], ["b2", 2018, "Trussformer"],
      ]);
      // One citation a marker: "[1, 2]" names two works and is one thing.
      assert.deepEqual(body.citations.map((c) => [c.keys, c.label, c.boxes.length]), [
        [["b0"], "[1]", 1], [["b1"], "[2]", 1], [["b0", "b1"], "[1, 2]", 1],
      ]);
      assert.deepEqual(body.floats.map((f) => [f.key, f.kind, f.label, f.page]), [["f0", "figure", "1", 1]]);
      // Its caption's words after the number, for the nav bar to name it by.
      assert.equal(body.floats[0].title, "A door latch made of cells");
      assert.deepEqual(body.links.map((l) => [l.float, l.label, l.page]), [["f0", "1", 1]]);
    }
  });

  it("reads a range bracketed at each end, [2]–[5], as one citation of every entry in it", async () => {
    const pdf = writtenPdf([
      // An en dash is \\261 in a standard font's own encoding.
      "BT /F1 10 Tf 60 740 Td (Mechanisms were studied before [2]\\261[5]. Cells came later [1], [3]-[4];) Tj ET",
      "BT /F1 10 Tf 60 725 Td (none of [5]\\261[2], [4]\\261[9], [3] and [5], or [1] \\261) Tj ET",
      [60, 710, "[2] is a range, but the last is one broken over a line."],
      [60, 300, "References", 12],
      [60, 280, "[1] Alexandra Ion. 2016. Metamaterial Mechanisms. In Proc. UIST."],
      [60, 265, "[2] Ludwig Wall. 2017. Digital Mechanical Metamaterials. In Proc. CHI."],
      [60, 250, "[3] Robert Kovacs. 2018. Trussformer. In Proc. CHI."],
      [60, 235, "[4] Stefanie Mueller. 2014. WirePrint. In Proc. UIST."],
      [60, 220, "[5] Patrick Baudisch. 2019. Kyub. In Proc. CHI."],
    ]);
    const { analysis, trace } = await analyzeWithRules(pdf);
    assert.deepEqual(analysis.citations.map((c) => [c.label.replace(/\s+/g, " "), c.keys, c.boxes.length]), [
      ["[2]\u2013[5]", ["b1", "b2", "b3", "b4"], 1],
      ["[1]", ["b0"], 1],
      ["[3]-[4]", ["b2", "b3"], 1],
      // Backwards, or to an entry the paper does not list: each end alone.
      ["[5]", ["b4"], 1], ["[2]", ["b1"], 1],
      ["[4]", ["b3"], 1],
      ["[3]", ["b2"], 1], ["[5]", ["b4"], 1],
      // "[1] –" ends one line and "[2]" starts the next: a box for each.
      ["[1] \u2013 [2]", ["b0", "b1"], 2],
    ]);
    assert.equal(trace.items.filter((t) => t.rule === "citation.bracket-range").length, 3);
  });

  it("reads titleless physics references as authors, venue and year", async () => {
    const pdf = writtenPdf([
      [60, 740, "The mechanism follows earlier work [1]."],
      [60, 300, "References", 12],
      [60, 280, "[1] D. Mamaluy and X. Gao, Appl. Phys. Lett. 106, 193503 (2015)."],
      [60, 265, "[2] K. Proesmans, J. Ehrich, and J. Bechhoefer, Phys. Rev. E 102, 032105 (2020)."],
      [60, 250, "[3] J. Hernandez, E. Kay, and D. R. Leigh, Science 306, 1532 (2004)."],
    ]);
    const references = (await analyzeWithRules(pdf)).analysis.references;
    assert.deepEqual(references.map((r) => ({ title: r.title, authors: r.authors, journal: r.journal, year: r.year })), [
      { title: null, authors: ["D. Mamaluy", "X. Gao"], journal: "Appl. Phys. Lett", year: 2015 },
      { title: null, authors: ["K. Proesmans", "J. Ehrich", "J. Bechhoefer"], journal: "Phys. Rev. E", year: 2020 },
      { title: null, authors: ["J. Hernandez", "E. Kay", "D. R. Leigh"], journal: "Science", year: 2004 },
    ]);
  });

  it("reads Physics Today references: book titles, et al., and the first of several works", async () => {
    const pdf = writtenPdf([
      [60, 740, "Information was studied before [1], and again [2], [3] and [4]."],
      [60, 300, "References", 12],
      [60, 280, "[1] C. E. Shannon, W. Weaver, The Mathematical Theory of Communication, U. Illinois Press (1963)."],
      [60, 265, "[2] R. Clausius, The Mechanical Theory of Heat, W. R. Browne, trans., MacMillan (1879)."],
      [60, 250, "[3] S. Toyabe et al., Nat. Phys. 6, 988 (2010)."],
      [60, 235, "[4] C. H. Bennett, Int. J. Theor. Phys. 21, 905 (1982); O. Penrose, Foundations of Statistical Mechanics, Pergamon Press (1970)."],
    ]);
    const references = (await analyzeWithRules(pdf)).analysis.references;
    assert.deepEqual(references.map((r) => ({ title: r.title, authors: r.authors, journal: r.journal, year: r.year })), [
      { title: "The Mathematical Theory of Communication", authors: ["C. E. Shannon", "W. Weaver"], journal: null, year: 1963 },
      { title: "The Mechanical Theory of Heat", authors: ["R. Clausius"], journal: null, year: 1879 },
      { title: null, authors: ["S. Toyabe"], journal: "Nat. Phys", year: 2010 },
      { title: null, authors: ["C. H. Bennett"], journal: "Int. J. Theor. Phys", year: 1982 },
    ]);
  });

  it("ends a quoted title at the stop inside its quotes", async () => {
    const pdf = writtenPdf([
      [60, 740, "Persistence was studied before [1], [2] and [3]."],
      [60, 300, "References", 12],
      [60, 280, "[1] J. R. Driscoll, N. Sarnak, D. D. Sleator, and R. E. Tarjan. 1989. \u201cMaking data structures persistent.\u201d Journal of Computer and System Sciences, 38, 1, 86\u2013124."],
      [60, 265, "[2] H. G. Baker. 1978. \u201cShallow binding in Lisp 1.5.\u201d Communications of the ACM, 21, 7, 565\u2013569."],
      [60, 250, "[3] P. F. Dietz. 1989. \u201cFully persistent arrays.\u201d In: Algorithms and Data Structures, 67\u201374."],
    ]);
    const references = (await analyzeWithRules(pdf)).analysis.references;
    assert.deepEqual(references.map((r) => r.title), ["Making data structures persistent", "Shallow binding in Lisp 1.5", "Fully persistent arrays"]);
  });

  it("reads an OCR'd author-year list: a letter-spaced heading, given names in full, the year before a quoted title", async () => {
    const pdf = writtenPdf([
      [60, 740, "As quoted (von N e u m a n n , 1966), and shown by Fredkin and Toffoli (1982) and Bennett (1973)."],
      [60, 300, "R E F E R E N C E S", 9],
      [60, 280, "von Neumann, J. (1966). Theory of Self-Reproducing Automata. Univ. of Illinois Press."],
      [60, 260, "Bennett, C. H. (1973). \"Logical Reversibility of Computation\", IBM J. Res., 17, 525."],
      [60, 240, "Fredkin, Edward, and Toffoli, Tommaso, (1982). \"Conservative Logic,\" MIT Report."],
    ]);
    const { references, citations } = (await analyzeWithRules(pdf)).analysis;
    assert.deepEqual(references.map((r) => ({ title: r.title, authors: r.authors, year: r.year })), [
      { title: "Theory of Self-Reproducing Automata", authors: ["J. Neumann"], year: 1966 },
      { title: "Logical Reversibility of Computation", authors: ["C. H. Bennett"], year: 1973 },
      { title: "Conservative Logic", authors: ["Edward Fredkin", "Tommaso Toffoli"], year: 1982 },
    ]);
    assert.deepEqual(citations.map((c) => c.keys), [["b0"], ["b2"], ["b1"]]);
  });

  it("reads AAAI's references, parted only by a little more space than the leading, with names parted by semicolons", async () => {
    // No numbers, no hanging indent: lines 11pt apart within an entry, 12.8
    // between two, as AAAI sets them.
    const pdf = writtenPdf([
      [60, 740, "Games were played before (Pell 1992; Browne and Maire 2010),"],
      [60, 725, "as in (Genesereth, Love, and Pell 2005), after Pitrat (1968)."],
      [60, 300, "References", 12],
      [60, 280, "Browne, C.; and Maire, F. 2010. Evolutionary game design."],
      [60, 269, "IEEE Transactions on Computational Intelligence and AI in"],
      [60, 258, "Games, 2(1): 1-16."],
      [60, 245.2, "Genesereth, M.; Love, N.; and Pell, B. 2005. General Game"],
      [60, 234.2, "Playing: Overview of the AAAI Competition. AI Magazine,"],
      [60, 223.2, "26: 62-72."],
      [60, 210.4, "Pell, B. 1992. METAGAME in Symmetric Chess-Like"],
      [60, 199.4, "Games. In Heuristic Programming in Artificial Intelligence."],
      [60, 186.6, "Pitrat, J. 1968. Realization of a general game-playing pro-"],
      [60, 175.6, "gram. In IFIP Congress, 1570-1574."],
    ]);
    const { references, citations } = (await analyzeWithRules(pdf)).analysis;
    assert.deepEqual(references.map((r) => ({ title: r.title, authors: r.authors, year: r.year })), [
      { title: "Evolutionary game design", authors: ["C. Browne", "F. Maire"], year: 2010 },
      { title: "General Game Playing: Overview of the AAAI Competition", authors: ["M. Genesereth", "N. Love", "B. Pell"], year: 2005 },
      { title: "METAGAME in Symmetric Chess-Like Games", authors: ["B. Pell"], year: 1992 },
      { title: "Realization of a general game-playing program", authors: ["J. Pitrat"], year: 1968 },
    ]);
    assert.deepEqual(citations.map((c) => [c.label, c.keys]), [
      ["Pell 1992", ["b2"]], ["Browne and Maire 2010", ["b0"]], ["Genesereth, Love, and Pell 2005", ["b1"]], ["Pitrat (1968)", ["b3"]],
    ]);
  });

  it("reads a citation on across a column's foot, past the small notice set there", async () => {
    // AAAI's copyright notice closes the first column of page 1, in the
    // middle of a sentence that runs on at the top of the second.
    const left = ["Games were described before in the", "first general language for them, as", "the competition required it to be", "(Pell 1992), and then again in the", "language of the competition (Gene-"];
    const right = ["sereth and Love 2005; Love et al. 2006),", "which many systems took up, though", "they found it slow to reason in (Pell", "1992; Browne and Maire 2010) for", "the larger games they wanted to play."];
    const pdf = writtenPdf([
      ...left.map((text, i) => [60, 740 - 12 * i, text]),
      [60, 670, "Copyright 2026, Association for the Advancement", 8],
      [60, 661, "of Artificial Intelligence. All rights reserved.", 8],
      ...right.map((text, i) => [320, 740 - 12 * i, text]),
      [320, 620, "References", 12],
      [320, 600, "Browne, C.; and Maire, F. 2010. Evolutionary game design."],
      [320, 580, "Genesereth, M.; and Love, N. 2005. General Game Playing."],
      [320, 560, "Love, N.; and Hinrichs, T. 2006. Game Description Language."],
      [320, 540, "Pell, B. 1992. METAGAME in Symmetric Chess-Like Games."],
    ]);
    const { citations } = (await analyzeWithRules(pdf)).analysis;
    assert.deepEqual(citations.map((c) => [c.label, c.keys]), [
      ["Pell 1992", ["b3"]], ["Genesereth and Love 2005", ["b1"]], ["Love et al. 2006", ["b2"]], ["Pell 1992", ["b3"]], ["Browne and Maire 2010", ["b0"]],
    ]);
  });

  it("reads a list labelled by each work's name, whatever the label looks like, and links the citations of it", async () => {
    const pdf = writtenPdf([
      [60, 740, "Programs were once edited as trees [Intentional Programming], and are"],
      [60, 728, "now rewritten by search [egg, Halide]; prompts are the new source [Software 3.0]."],
      [60, 716, "A bracket that labels nothing [see below] cites nothing, nor does [Online]."],
      [60, 300, "References", 12],
      [60, 280, "[egg] Max Willsey and Chandrakana Nandi. 2021. egg: Fast and extensible"],
      [60, 268, "equality saturation. POPL 5, 1-29."],
      [60, 256, "[Halide] Jonathan Ragan-Kelley and Connelly Barnes. 2013. Halide: A language"],
      [60, 244, "[Online] and compiler for image processing pipelines. PLDI, 519-530."],
      [60, 232, "[Intentional Programming] Charles Simonyi. 1995. The Death of Computer"],
      [60, 220, "Languages, the Birth of Intentional Programming. Microsoft Research."],
      [60, 208, "[Software 3.0] Andrej Karpathy. 2025. Software Is Changing (Again)."],
      [60, 196, "[Online] Talk at the AI Startup School, San Francisco."],
    ].map(([x, y, text]) => [y < 300 && !text.startsWith("[") ? x + 10 : x, y, text]));
    const { references, citations } = (await analyzeWithRules(pdf)).analysis;
    assert.deepEqual(references.map((r) => r.raw.slice(0, 16)), ["Max Willsey and ", "Jonathan Ragan-K", "Charles Simonyi.", "Andrej Karpathy."]);
    assert.match(references[1].raw, /\[Online\] and compiler/);
    assert.deepEqual(citations.map((c) => [c.label, c.keys]), [
      ["[Intentional Programming]", ["b2"]], ["[egg, Halide]", ["b0", "b1"]], ["[Software 3.0]", ["b3"]],
    ]);
  });

  it("reads IJCAI's references, each headed by how the text cites it, and links the et al. citations to them", async () => {
    const pdf = writtenPdf([
      [60, 740, "Games are played without human help [Genesereth et"],
      [60, 728, "al., 2005], and the rules are written [Genesereth and Thielscher, 2014]."],
      [60, 716, "Love et al. [2006] give the language; see also [Chang, 2015]."],
      [60, 300, "References", 12],
      [60, 280, "[Chang, 2015] Kenneth Chang. A math problem from Singapore goes viral."],
      [60, 268, "The New York Times, 14 Apr 2015."],
      [60, 256, "[Genesereth and Thielscher, 2014] Michael Genesereth and"],
      [60, 244, "Michael Thielscher. General Game Playing. Morgan & Claypool, 2014."],
      [60, 232, "[Genesereth et al., 2005] Michael Genesereth, Nathaniel"],
      [60, 220, "Love, and Barney Pell. General game playing: Overview of"],
      [60, 208, "the AAAI competition. AI Magazine, 26(2):62-72, 2005."],
      [60, 196, "[Love et al., 2006] Nathaniel Love, Timothy Hinrichs, and"],
      [60, 184, "Michael Genesereth. General Game Playing: Game Description"],
      [60, 172, "Language Specification. Technical Report, Stanford, 2006."],
    ].map(([x, y, text]) => [text.startsWith("[") && y < 300 ? x : x + (y < 300 ? 10 : 0), y, text]));
    const { references, citations } = (await analyzeWithRules(pdf)).analysis;
    assert.deepEqual(references.map((r) => r.authors), [
      ["Kenneth Chang"], ["Michael Genesereth", "Michael Thielscher"],
      ["Michael Genesereth", "Nathaniel Love", "Barney Pell"], ["Nathaniel Love", "Timothy Hinrichs", "Michael Genesereth"],
    ]);
    assert.deepEqual(citations.map((c) => [c.label, c.keys]), [
      ["Genesereth et al., 2005", ["b2"]], ["Genesereth and Thielscher, 2014", ["b1"]], ["Chang, 2015", ["b0"]], ["Love et al. [2006]", ["b3"]],
    ]);
  });

  it("links narrative citations with a remark, a possessive, a word between, letter-spaced names, a misread letter and swapped authors", async () => {
    const pdf = writtenPdf([
      [60, 740, "Bennett (1973; see also below), McCarthy's (1956) method, as Toffoli suggests (1981),"],
      [60, 725, "of Landauer and Keyes (1970), and as F r e d k i n a n d T o f f o l i (1982) show."],
      [60, 300, "References", 12],
      [60, 280, "Bennett, C. H. (1973). \"Logical Reversibility of Computation\", IBM J. Res., 17, 525."],
      [60, 260, "Fredkin, Edward, and Toffoli, Tommaso, (1982). \"Conservative Logic,\" MIT Report."],
      [60, 240, "Keyes, R. W., and Landuer, R. (1970). IBM Journal of Research and Development, 14, 152."],
      [60, 220, "McCarthy, John (1956). \"The Inversion of Functions,\" in Automata Studies."],
      [60, 200, "Toffofi, Tommaso (1981). \"Bicontinuous Extensions,\" Math. Systems Theory, 14, 13-23."],
    ]);
    const { citations } = (await analyzeWithRules(pdf)).analysis;
    assert.deepEqual(citations.map((c) => [c.label, c.keys]), [
      ["Bennett (1973; see also below)", ["b0"]],
      ["McCarthy\u2019s (1956)", ["b3"]],
      ["Toffoli suggests (1981)", ["b4"]],
      ["Landauer and Keyes (1970)", ["b2"]],
      ["F r e d k i n a n d T o f f o l i (1982)", ["b1"]],
    ]);
    // The word between is not boxed: the name, then the year.
    assert.equal(citations[2].boxes.length, 2);
  });

  // "Matsuda et al. | 2007", "[1, | 2]": a marker the line breaks inside.
  const WRAPPED = writtenPdf([
    [60, 740, "Mechanisms were studied before [1], and again [2]."],
    [60, 725, "The latch is shown in Figure 1 below, as in [1,"],
    [60, 712, "2], and as the survey [3] says."],
    [60, 500, "Figure 1: A door latch made of cells."],
    [60, 300, "References", 12],
    [60, 280, "[1] Alexandra Ion. 2016. Metamaterial Mechanisms. In Proc. UIST."],
    [60, 265, "[2] Ludwig Wall. 2017. Digital Mechanical Metamaterials. In Proc. CHI."],
    [60, 250, "[3] Robert Kovacs. 2018. Trussformer. In Proc. CHI."],
  ]);

  it("answers a marker broken over a line as one citation, a box for each line", async () => {
    {
      const body = (await analyzeWithRules(WRAPPED)).analysis;
      const wrapped = body.citations.filter((c) => c.label === "[1, 2]");
      assert.equal(wrapped.length, 1);
      assert.deepEqual(wrapped[0].keys, ["b0", "b1"]);
      const [end, start] = wrapped[0].boxes;
      assert.equal(wrapped[0].boxes.length, 2);
      // "[1," ends the first line; "2]" starts the second, below and to the left.
      assert.ok(start.y > end.y && start.x < end.x);
      assert.ok([end, start].every((box) => box.page === 1));
      // And "[3]", after it on the second line, is a citation of its own.
      assert.deepEqual(body.citations.filter((c) => c.label === "[3]").map((c) => [c.keys, c.boxes.length]), [[["b2"], 1]]);
    }
  });

  it("links a footnote mark to its note at the foot of the page", async () => {
    const pdf = writtenPdf([
      [60, 500, "Iteration is possible by compiling programs to linear neurons"],
      [326.5, 504, "1", 7],
      [60, 485, "and this lets us express differentiable algorithms with structure."],
      [60, 470, "The rest of the paragraph carries on at the size of the text here."],
      [60, 120, "1", 6],
      [65, 117, "Linear neurons are essentially linear maps.", 8],
    ]);
    {
      const body = (await analyzeWithRules(pdf)).analysis;
      const notes = body.floats.filter((f) => f.kind === "footnote");
      assert.deepEqual(notes.map((f) => [f.label, f.page]), [["1", 1]]);
      assert.deepEqual(body.links.filter((l) => l.float === notes[0].key).map((l) => [l.label, l.page]), [["1", 1]]);
    }
  });

  it("links a rule's name in the text to the rule its label stands beside", async () => {
    // Two typing rules, each a bar with premises over it and the conclusion
    // under it, named at the bar's right: "T-App" in faked small capitals
    // ("T-A" at 8pt, "PP" at 6.4pt on one baseline), "(T-Var)" in brackets.
    // A law named at its right, an em from its text: "(RUNIT)". A rule
    // "T-Lam" set left of T-App on the same row, its label a hair from
    // T-App's bar, is not in T-App's box.
    const pdf = writtenPdf([
      [60, 740, "Application is typed by T-App, as [T-Abs] and (T-Var) are, and the"],
      [60, 725, "law (RUNIT) holds. By T-App the argument is checked; see also T-Sub."],
      [22, 600, "x |- e : u"],
      "0 0 0 RG 0.4 w 20 596 m 72 596 l S",
      [22, 585, "G |- x.e"],
      [75, 592, "T-Lam", 8],
      [100, 600, "G |- e1 : t1 -> t2"],
      [220, 600, "G |- e2 : t1"],
      "0 0 0 RG 0.4 w 100 596 m 320 596 l S",
      [150, 585, "G |- e1 e2 : t2"],
      [330, 592, "T-A", 8],
      [342.9, 592, "PP", 6.4],
      [100, 560, "x : t in G"],
      "0 0 0 RG 0.4 w 100 556 m 200 556 l S",
      [110, 545, "G |- x : t"],
      [210, 552, "(T-Var)", 8],
      [100, 500, "m >>= return = m"],
      [189, 500, "(RUNIT)"],
    ]);
    {
      const body = (await analyzeWithRules(pdf)).analysis;
      const rules = body.floats.filter((f) => f.kind === "rule").sort((a, b) => a.label.localeCompare(b.label));
      assert.deepEqual(rules.map((f) => [f.label, f.page]), [["RUNIT", 1], ["T-APP", 1], ["T-Lam", 1], ["T-Var", 1]]);
      const [law, app, lam, variable] = rules;
      // T-App is its bar's width and its label, from its premises at 800 −
      // 608 down to its conclusion at 800 − 575, not the rule under it,
      // nor T-Lam's label three points left of its bar.
      assert.ok(app.x < 100 / 600 && app.x > 96 / 600 && app.x + app.w > 350 / 600 && app.x + app.w < 400 / 600, `T-App is as wide as its bar and label: ${JSON.stringify(app)}`);
      assert.ok(lam.x < 20 / 600 && lam.x + lam.w > 96 / 600 && lam.x + lam.w < 101 / 600, `T-Lam ends at its label: ${JSON.stringify(lam)}`);
      assert.ok(app.y < 192 / 800 && app.y + app.h > 215 / 800 && app.y + app.h < 235 / 800, `T-App is its premises and conclusion: ${JSON.stringify(app)}`);
      assert.ok(variable.y >= 229 / 800 && variable.y + variable.h < 262 / 800, `T-Var is under T-App, apart from it: ${JSON.stringify(variable)}`);
      assert.ok(law.x < 100 / 600 && law.x + law.w > 220 / 600 && law.h < 20 / 800, `the law is its one line: ${JSON.stringify(law)}`);
      // "T-App" twice and "(T-Var)" once, from the text; "[T-Abs]" and
      // "T-Sub" name no rule, and the labels are not mentions of themselves.
      const mentions = body.links.filter((l) => rules.some((r) => r.key === l.float)).map((l) => [l.float, l.label, Math.round(l.y * 800)]);
      assert.deepEqual(mentions, [[app.key, "T-App", 52], [variable.key, "(T-Var)", 52], [law.key, "(RUNIT)", 67], [app.key, "T-App", 67]]);
    }
  });

  it("links a name two rules go by to the one labelled in the mention's colour", async () => {
    // Two laws named (swap): the first page's in blue, the second's in
    // orange. On the second page, under its own, "(swap)" in blue is the
    // first page's; in black it is the last one before it.
    const blue = "0 0.45 0.75 rg", orange = "1 0.36 0.19 rg", black = "0 g";
    const label = (colour) => `${colour} BT /F1 10 Tf 189 500 Td ((swap)) Tj ET ${black}`;
    const pdf = writtenPdfPages([
      [
        [60, 740, "The first calculus has one law, used by the rule (swap) below."],
        [100, 500, "a ; b = b ; a"],
        label(blue),
      ],
      [
        [60, 740, "The second calculus has its own law of the name."],
        [100, 500, "p | q = q | p"],
        label(orange),
        `BT /F1 10 Tf 60 440 Td (Lemma 2 holds only by the rule ) Tj ${blue} ((swap)) Tj ${black} ( of the first calculus,) Tj ET`,
        [60, 425, "while the rule (swap) is all Lemma 3 needs."],
      ],
    ]);
    const body = (await analyzeWithRules(pdf)).analysis;
    const rules = body.floats.filter((f) => f.kind === "rule").sort((a, b) => a.page - b.page);
    assert.deepEqual(rules.map((f) => [f.label, f.page]), [["swap", 1], ["swap", 2]]);
    const [first, second] = rules;
    const mentions = body.links.filter((l) => rules.some((r) => r.key === l.float)).map((l) => [l.page, Math.round(l.y * 800), l.float, Boolean(l.byColour)]);
    assert.deepEqual(mentions, [[1, 52, first.key, false], [2, 352, first.key, true], [2, 367, second.key, false]]);
  });

  it("links a name in the case its label is set in, not the same word in the text's lowercase", async () => {
    // A law named "(DUAL)" in capitals: "the rule DUAL" cites it, and so
    // does "(dual)" set off in italic, but "the rule is exactly the dual
    // of" is the English word, however near "rule" it stands; "the dual
    // rule", with "rule" hard by, is the rule again.
    const pdf = writtenPdf([
      [60, 740, "By the rule DUAL the relation flips; the rule is exactly the dual of"],
      [60, 725, "the one before, as"],
      [150, 725, "(dual)", 10, "italic"],
      [190, 725, "shows."],
      [60, 710, "Finally the dual rule is sound."],
      [100, 500, "m <= n = n >= m"],
      [189, 500, "(DUAL)"],
    ]);
    const body = (await analyzeWithRules(pdf)).analysis;
    const [law] = body.floats.filter((f) => f.kind === "rule");
    assert.equal(law?.label, "DUAL");
    const mentions = body.links.filter((l) => l.float === law.key).map((l) => [l.label, Math.round(l.y * 800)]);
    assert.deepEqual(mentions, [["DUAL", 52], ["(dual)", 67], ["dual", 82]]);
  });

  it("links a bracketed word in capitals listed with a hyphenated name's citation", async () => {
    // "(STORE, LOAD-G)": LOAD-G is cited by its shape, and STORE, set off
    // from it by a comma, with it, though no "rule" stands near.
    const pdf = writtenPdf([
      [60, 740, "Values move to and from main memory (STORE, LOAD-G) as the thread runs."],
      [100, 600, "x : t in G"],
      "0 0 0 RG 0.4 w 100 596 m 200 596 l S",
      [110, 585, "G |- x := v"],
      [210, 592, "(STORE)", 8],
      [100, 540, "x : t in G"],
      "0 0 0 RG 0.4 w 100 536 m 200 536 l S",
      [110, 525, "G |- v := x"],
      [210, 532, "(LOAD-G)", 8],
      [300, 600, "b is empty"],
      "0 0 0 RG 0.4 w 300 596 m 380 596 l S",
      [310, 585, "G |- fence"],
      [390, 592, "(FENCE)", 8],
    ]);
    const body = (await analyzeWithRules(pdf)).analysis;
    const rules = body.floats.filter((f) => f.kind === "rule");
    assert.deepEqual(rules.map((r) => r.label).sort(), ["FENCE", "LOAD-G", "STORE"]);
    const named = (key) => rules.find((r) => r.key === key).label;
    assert.deepEqual(body.links.filter((l) => rules.some((r) => r.key === l.float)).map((l) => [named(l.float), l.label]), [["STORE", "STORE"], ["LOAD-G", "LOAD-G"]]);
  });

  it("names a rule in lowercase or by a bare word beside its bar, and takes no heading or production comment for one", async () => {
    // Small capitals from a text font reach the text layer in lowercase
    // ("s-refl"); Sequent Core names its rules with a bare word beside
    // the bar ("Cut"). "(Kinding)" at the text's right margin, level with
    // the judgement's form, heads the rules, "(value)" comments a grammar
    // production, "sql-01" is a benchmark, and "Max" is a cell over a
    // table's rule: none is a rule.
    const pdf = writtenPdf([
      [60, 740, "By s-refl every type is its own subtype. The Cut rule is admissible, and"],
      [60, 725, "the cut of two proofs, as (value) shows, is cheap; sql-01 runs in a second."],
      [60, 690, "G |- t : k", 10],
      [346, 690, "(Kinding)", 10, "italic"],
      [60, 670, "e ::= v"],
      [160, 670, "(value)"],
      [75, 672, "| e e"],
      [100, 630, "t <: t"],
      [160, 630, "s-refl", 8],
      [100, 590, "G |- e : t"],
      [180, 590, "G, x : t |- f : u"],
      "0 0 0 RG 0.4 w 100 586 m 300 586 l S",
      [150, 575, "G |- f[e/x] : u"],
      [304, 584, "Cut", 8],
      [60, 540, "sql-01"],
      [200, 540, "12.3"],
      [60, 500, "Max"],
      "0 0 0 RG 0.4 w 60 496 m 340 496 l S",
      [60, 485, "42"],
    ]);
    {
      const body = (await analyzeWithRules(pdf)).analysis;
      const rules = body.floats.filter((f) => f.kind === "rule").sort((a, b) => a.label.localeCompare(b.label));
      assert.deepEqual(rules.map((f) => f.label), ["Cut", "s-refl"]);
      const [cut, refl] = rules;
      assert.ok(cut.x < 100 / 600 && cut.x + cut.w > 315 / 600 && cut.y < 210 / 800 && cut.y + cut.h > 225 / 800, `Cut is its premises, bar, conclusion and name: ${JSON.stringify(cut)}`);
      assert.ok(refl.h < 20 / 800, `s-refl is its one line: ${JSON.stringify(refl)}`);
      // "s-refl" and "Cut" beside "rule" from the text; "cut" in prose,
      // "(value)" and "sql-01" name no rule.
      const mentions = body.links.filter((l) => rules.some((r) => r.key === l.float)).map((l) => [l.float, l.label, Math.round(l.y * 800)]);
      assert.deepEqual(mentions, [[refl.key, "s-refl", 52], [cut.key, "Cut", 52]]);
    }
  });

  it("finds a label under a boxed form, over a stack of premises, beside a bracketed word's bar, and takes no heading, listing or grammar word for one", async () => {
    // Kind Inference boxes each judgement form, and the box's bottom edge
    // lies right over "k-var", set mathpar-style over an axiom's bar with
    // nothing else over it. "a-dt-decl" stands over three lines of
    // premises, its bar as wide as the text, the conclusion centred under
    // it. "[sapp]" is a bracketed word beside its bar, cited bare as "the
    // sapp rule"; "[fvar]" is beside its bar with the next rule's bar a
    // few points off, not a group heading. "1 INTRODUCTION" has only a
    // number on its row, "m-bind" is a listing's line in a framed box over
    // a rule it overhangs, and "Syntax" ends a grammar's row: none names
    // a rule.
    const pdf = writtenPdf([
      [60, 740, "The sapp rule splits the environment, and k-var and a-dt-decl are standard"],
      [60, 725, "rules of the declarative system, as the appendix shows at length here."],
      [60, 700, "1 INTRODUCTION"],
      [64, 663, "G |- t : k"],
      "0 0 0 RG 0.4 w 60 672 m 130 672 l S", "0 0 0 RG 0.4 w 60 672 m 60 651 l S", "0 0 0 RG 0.4 w 130 672 m 130 651 l S", "0 0 0 RG 0.4 w 60 651 m 130 651 l S",
      [62, 646, "k-var", 8],
      "0 0 0 RG 0.4 w 62 636 m 100 636 l S",
      [64, 626, "G |- x : k"],
      [205, 600, "a-dt-decl", 8],
      [120, 588, "D, a |- k ~ (a -> *) -| T"],
      [300, 588, "T |- D : t -| T2"],
      [120, 576, "T2, a : k |- e : t"],
      "0 0 0 RG 0.4 w 60 570 m 400 570 l S",
      [176, 558, "D |- data T a = D : t -| T2"],
      "0 0 0 RG 0.4 w 60 520 m 340 520 l S", "0 0 0 RG 0.4 w 60 520 m 60 470 l S", "0 0 0 RG 0.4 w 340 520 m 340 470 l S", "0 0 0 RG 0.4 w 60 470 m 340 470 l S",
      [70, 508, "[m-result identity"],
      [76, 496, "m-bind"],
      [130, 496, "(fn m-result-id [mv f] (f mv)) ; bind"],
      [140, 484, "(fn m-zero [] nil)"],
      "0 0 0 RG 0.4 w 76 462 m 200 462 l S",
      [80, 452, "x = 1"],
      [100, 420, "G1 |- e1 : t1"],
      [200, 420, "G2 |- e2 : t2"],
      "0 0 0 RG 0.4 w 100 416 m 300 416 l S",
      [130, 405, "G1 + G2 |- e1 e2 : t"],
      [306, 413, "[sapp]", 8],
      [100, 380, "x : s in G"],
      "0 0 0 RG 0.4 w 100 376 m 160 376 l S",
      [102, 365, "G |- x : s"],
      [164, 373, "[fvar]", 8],
      [190, 388, "G |- v : s"],
      "0 0 0 RG 0.4 w 186 376 m 260 376 l S",
      [188, 365, "G |- /\\a. v : s"],
      [60, 340, "Syntax"],
      [200, 340, "e ::= x | e e"],
    ]);
    {
      const body = (await analyzeWithRules(pdf)).analysis;
      const rules = body.floats.filter((f) => f.kind === "rule").sort((a, b) => a.label.localeCompare(b.label));
      assert.deepEqual(rules.map((f) => f.label), ["a-dt-decl", "fvar", "k-var", "sapp"]);
      const [decl, , variable] = rules;
      // k-var is its bar, name and conclusion under the box, not the box.
      assert.ok(variable.y > 140 / 800 && variable.y + variable.h < 180 / 800, `k-var is under the boxed form: ${JSON.stringify(variable)}`);
      // a-dt-decl reaches from its name at 800 − 606 over the premises to
      // the conclusion at 800 − 550, across the wide bar.
      assert.ok(decl.y < 196 / 800 && decl.y + decl.h > 240 / 800 && decl.x < 70 / 600 && decl.x + decl.w > 390 / 600, `a-dt-decl is its name, premises, bar and conclusion: ${JSON.stringify(decl)}`);
      const mentions = body.links.filter((l) => rules.some((r) => r.key === l.float)).map((l) => [l.label, Math.round(l.y * 800)]);
      assert.deepEqual(mentions, [["sapp", 52], ["k-var", 52], ["a-dt-decl", 52]]);
    }
  });

  it("does not take a mention wrapped onto a line's start for a caption (caption.not-wrapped)", async () => {
    // "…as shown in / Fig. 2. Most passes…": the paragraph runs on into the
    // line. Fig. 2 is the real caption further down, under its drawing.
    const pdf = writtenPdf([
      [60, 740, "The lemmas that preserve the stack across the passes are shown in"],
      [60, 728, "Fig. 2. Most passes keep the stack structure at every point of the run."],
      [60, 716, "For these passes the injection is a list of ones."],
      "0 0 0 RG 1 w 100 400 m 300 560 l S 100 560 m 300 400 l S",
      [60, 380, "Fig. 2: The stack injections of the passes."],
    ]);
    {
      const body = (await analyzeWithRules(pdf)).analysis;
      const figure = body.floats.find((f) => f.kind === "figure" && f.label === "2");
      assert.ok(figure, "Fig. 2 is found");
      // Its caption is at 800 − 380 = 420 from the top, and its drawing over it.
      assert.ok(figure.y > 0.25 && figure.y + figure.h > 0.52, `Fig. 2 is the drawing and its caption, not the paragraph: ${JSON.stringify(figure)}`);
    }
  });

  it("bounds a table captioned under itself, over a paragraph's last line carried into the column (AAAI10a page 2)", async () => {
    // The table heads the column and its caption is under it; past a gap,
    // the column's text opens with the last line of a paragraph from the
    // column before. That line is running text, not the table under its
    // caption: the table is the rows over the caption.
    const rows = [["role(R)", "R is a player"], ["init(F)", "F holds in the initial position"], ["true(F)", "F holds in the current position"],
      ["next(F)", "F holds in the next position"], ["random", "the random player"]];
    const prose = "of the moves the players make and what each of them sees of the others, in turn";
    const pdf = writtenPdf([
      ...rows.flatMap(([a, b], i) => [[70, 760 - 12 * i, a], [160, 760 - 12 * i, b]]),
      [60, 690, "Table 1: The keywords: the first four are the standard ones while the last is"],
      [60, 678, "added in view of elements of chance in the games it describes."],
      [60, 650, "player's knowledge."],
      [70, 638, "The rest of the paper is organised as follows. In the next section we show the"],
      ...Array.from({ length: 8 }, (_, i) => [60, 626 - 12 * i, prose]),
    ]);
    {
      const body = (await analyzeWithRules(pdf)).analysis;
      const table = body.floats.find((f) => f.kind === "table" && f.label === "1");
      // The first row is 800 − 760 = 40 from the top; the carried line at 150.
      assert.ok(table && table.y < 45 / 800 && table.y + table.h < 140 / 800, `Table 1 is its rows and its caption, not the line under it: ${JSON.stringify(table)}`);
    }
  });

  // A page of two columns, each line set full to its column's width.
  const LEFT = "of the moves the players make and what each of", RIGHT = "them sees of the others, in turn, as the game is";
  const columns = (from, to) => Array.from({ length: Math.floor((from - to) / 12) + 1 }, (_, i) => [[60, from - 12 * i, LEFT], [320, from - 12 * i, RIGHT]]).flat();

  it("takes a table as wide as the rule under its caption, where the caption is short of it (f33c1cb8ca page 5)", async () => {
    // Springer's tables: "Table 1  Example VSAs" over the left column, the
    // table ruled across both. The band under the caption's own column was
    // the table's left half, its rules and right-hand columns left out.
    const rule = (y) => `0.5 w 60 ${y} m 540 ${y} l S`;
    const pdf = writtenPdf([
      [60, 760, "Table 1  Example VSAs", 8],
      rule(748), [60, 736, "Space"], [180, 736, "Smolensky"], [330, 736, "Kanerva"], [460, 736, "Gayler"],
      rule(730), [60, 718, "Bundle"], [180, 718, "Elementwise sum"], [330, 718, "Thresholded sum"], [460, 718, "Limited sum"],
      [60, 706, "Bind"], [180, 706, "Tensor product"], [330, 706, "Elementwise XOR"], [460, 706, "Product"],
      rule(700),
      ...columns(670, 100),
    ]);
    const table = (await analyzeWithRules(pdf)).analysis.floats.find((f) => f.kind === "table" && f.label === "1");
    assert.ok(table && table.x < 62 / 600 && table.x + table.w > 538 / 600, `Table 1 runs across both columns: ${JSON.stringify(table)}`);
    assert.ok(table.y + table.h > 98 / 800 && table.y + table.h < 125 / 800, `and down to its last rule, not into the text: ${JSON.stringify(table)}`);
  });

  it("takes a table between its rules whole, its cells paragraphs of running text (float.ruled; db025b7916 page 3)", async () => {
    // A table of two columns, a word and what it means, the meaning set as
    // a justified paragraph in the text's own font and size. Three such
    // lines read as running text, and the table ended at the first of
    // them: its caption and its header row. The rules are what bound it:
    // from the one under the caption to the last as wide, with only cells
    // between. The rule further down, past the text that resumes under the
    // table, is not the table's.
    // (In Helvetica "tt" is as wide as "o": lines of one width and not of
    // one length, as justified lines are.)
    const FULL = `${LEFT} ${RIGHT}`, CELL = `${RIGHT} played out`, SAME = CELL.replace("o", "tt");
    const rule = (y) => `0.5 w 60 ${y} m 486 ${y} l S`;
    const cell = (y, label) => [[60, y, label], [160, y, CELL], [160, y - 12, SAME], [160, y - 24, CELL]];
    const pdf = writtenPdf([
      [60, 760, "Table 1: What each stage expects of the one before it"],
      rule(750), [60, 738, "Should be"], [160, 738, "Meaning"],
      rule(732), ...cell(718, "Precise"), ...cell(676, "Explicit"),
      rule(644),
      ...Array.from({ length: 12 }, (_, i) => [60, 620 - 12 * i, FULL]),
      rule(470),
      ...Array.from({ length: 28 }, (_, i) => [60, 450 - 12 * i, FULL]),
    ]);
    const table = (await analyzeWithRules(pdf)).analysis.floats.find((f) => f.kind === "table" && f.label === "1");
    // The closing rule is 800 − 644 = 156 from the top; the text under it at 172.
    assert.ok(table && table.y < 45 / 800 && table.y + table.h > 150 / 800, `Table 1 runs down to its last rule: ${JSON.stringify(table)}`);
    assert.ok(table.y + table.h < 165 / 800, `and not into the text under it, to the rule past that: ${JSON.stringify(table)}`);
  });

  it("takes of a drawing only what its clip lets through (f33c1cb8ca page 2)", async () => {
    // A plot placed in a window, painted on a white ground wider and taller
    // than the window: the ground beyond the clip is not on the page, and
    // the figure is the window, not the margin and the text over it.
    const pdf = writtenPdf([
      ...columns(760, 520),
      "q 330 380 200 100 re W n 1 g 380 340 300 200 re f 0 g 1 w 340 390 m 520 470 l S Q",
      [320, 360, "Fig. 1  Example visualization of the areas", 8],
      ...Array.from({ length: 30 }, (_, i) => [60, 500 - 12 * i, LEFT]),
    ]);
    const figure = (await analyzeWithRules(pdf)).analysis.floats.find((f) => f.kind === "figure" && f.label === "1");
    assert.ok(figure && figure.x + figure.w < 545 / 600, `Fig. 1 ends where its window does: ${JSON.stringify(figure)}`);
    // The window's top is 800 − 480 = 320 from the page's; the ground's, 260.
    assert.ok(figure.y > 310 / 800 && figure.y < 325 / 800, `and starts at the window's top: ${JSON.stringify(figure)}`);
  });

  it("keeps two figures apart on a page one of them draws in thousands of strokes (f33c1cb8ca page 2)", async () => {
    // A mesh of 6,000 small fills. Past 5,000 strokes a page's were once
    // taken as the one box they all cover: a box over both figures and the
    // text between, which neither caption could take, and each figure was
    // left as its caption alone.
    const mesh = Array.from({ length: 6000 }, (_, i) => `${(340 + (i % 100) * 1.8).toFixed(1)} ${(390 + Math.floor(i / 100) * 1.4).toFixed(1)} 1 1 re f`).join("\n");
    const pdf = writtenPdf([
      "1 w 70 700 m 280 700 l 280 760 l 70 760 l h S",
      [60, 680, "Fig. 1  Capacity of dense and sparse spaces", 8],
      ...Array.from({ length: 45 }, (_, i) => [60, 650 - 12 * i, LEFT]),
      ...Array.from({ length: 22 }, (_, i) => [320, 760 - 12 * i, RIGHT]),
      mesh,
      [320, 370, "Fig. 2  Example visualization of the areas", 8],
      ...Array.from({ length: 20 }, (_, i) => [320, 340 - 12 * i, RIGHT]),
    ]);
    const floats = (await analyzeWithRules(pdf)).analysis.floats;
    const one = floats.find((f) => f.kind === "figure" && f.label === "1"), two = floats.find((f) => f.kind === "figure" && f.label === "2");
    assert.ok(one && one.y < 45 / 800 && one.x + one.w < 300 / 600, `Fig. 1 is its frame, in its column: ${JSON.stringify(one)}`);
    assert.ok(two && two.x > 300 / 600 && two.y > 300 / 800 && two.y < 330 / 800, `Fig. 2 is its mesh, in its column: ${JSON.stringify(two)}`);
  });

  it("parts one picture between two captions set level under it (818f2aef00 page 23)", async () => {
    // Two plots saved as one picture, "Fig. 1" under its left half and
    // "Fig. 2" under its right. Taken whole by the first caption, it left
    // the second with nothing but its caption.
    const pdf = writtenPdf([
      ...columns(760, 660),
      "0.8 g 60 540 480 100 re f 0 g",
      [60, 522, "Fig. 1  Performance of the interpreter alone", 8], [320, 522, "Fig. 2  Performance with the compiler on", 8],
      ...columns(490, 100),
    ]);
    const floats = (await analyzeWithRules(pdf)).analysis.floats;
    const one = floats.find((f) => f.kind === "figure" && f.label === "1"), two = floats.find((f) => f.kind === "figure" && f.label === "2");
    // The picture's top is 800 − 640 = 160 from the page's.
    assert.ok(one && one.y < 165 / 800 && one.x + one.w < 310 / 600, `Fig. 1 is the picture's left half: ${JSON.stringify(one)}`);
    assert.ok(two && two.y < 165 / 800 && two.x > 255 / 600 && two.x + two.w > 535 / 600, `Fig. 2 is its right half: ${JSON.stringify(two)}`);
  });

  it("keeps a caption whole past a legend's swatch drawn in its text", async () => {
    // A short line drawn between the caption's lines ("(red line)") is a
    // swatch, not the rule under an algorithm's caption.
    const pdf = writtenPdf([
      "0 0 0 RG 1 w 150 460 m 250 540 l S",
      [60, 420, "Figure 1: The pattern with the standard fold (red line) and the"],
      "1 0 0 RG 1 w 200 414 m 220 414 l S",
      [60, 408, "variant (blue line) as particular cases of the family."],
      [60, 300, "Figure 1 shows the pattern. Its folds are set by one parameter only."],
    ]);
    {
      const body = (await analyzeWithRules(pdf)).analysis;
      const figure = body.floats.find((f) => f.kind === "figure" && f.label === "1");
      // The caption's second line sits at 800 − 408 = 392 from the top.
      assert.ok(figure && figure.y + figure.h >= 395 / 800, `Figure 1 keeps its second caption line: ${JSON.stringify(figure)}`);
    }
  });
});

describe("statements", () => {
  it("marks where theorems, lemmas, definitions and proofs open, and not a sentence that names one", async () => {
    const pdf = writtenPdf([
      [60, 700, "Definition 1 (Typing). A term is typed when it is.", 10, "italic"],
      [60, 680, "Theorem 2. Every typed term halts.", 10, "italic"],
      [60, 660, "Proof. By induction on the typing derivation."],
      [60, 640, "Proposition 3. It is decidable.", 10, "italic"],
      [60, 620, "Lemma 4 (Weakening): Extra variables do no harm.", 10, "italic"],
      [60, 600, "Theorem 2 shows that typed terms halt, which the text goes on to use."],
      [60, 580, "Lemma 4. Said in the text's own face, with the text's upright words after it."],
    ]);
    const { analysis } = await analyzeWithRules(pdf);
    const found = analysis.floats.filter((f) => ["theorem", "lemma", "definition", "proof"].includes(f.kind)).map((f) => [f.kind, f.label]);
    assert.deepEqual(found, [["definition", "Definition 1"], ["theorem", "Theorem 2"], ["proof", "Proof"], ["theorem", "Proposition 3"], ["lemma", "Lemma 4"]]);
    // What each is about, for the nav bar to name it by: the name in
    // brackets, else the words it opens with; a proof by its head alone.
    const titles = analysis.floats.filter((f) => ["theorem", "lemma", "definition", "proof"].includes(f.kind)).map((f) => f.title);
    assert.deepEqual(titles, ["Typing", "Every typed term halts", undefined, "It is decidable", "Weakening"]);
  });

  it("links a mention of a statement, whole or shortened, to where it opens, and not a cited work's", async () => {
    const pdf = writtenPdf([
      [60, 700, "Definition 3.1. (Syntax) We collect our types and values.", 10, "italic"],
      [60, 680, "Lemma 7.2 (Cloning). Every type can be cloned.", 10, "italic"],
      [60, 660, "Proposition 3.2. It is reversible.", 10, "italic"],
      [60, 640, "Lemma 7.3. And again.", 10, "italic"],
      [60, 620, "Lemma 7.4. And once more.", 10, "italic"],
      [60, 580, "We extend Def. 3.1 as follows, by Lemma 7.2 and Prop. 3.2, and Lemmas 7.2-7.4 hold."],
      [60, 560, "It is unlike Theorem 3.1 of Knuth (1974) and Definition 9.9, which this paper has not."],
    ]);
    const { analysis } = await analyzeWithRules(pdf);
    const labelled = new Map(analysis.floats.map((f) => [f.key, f.label]));
    const links = analysis.links.map((l) => [l.label, labelled.get(l.float)]);
    assert.deepEqual(links, [
      ["3.1", "Definition 3.1"], ["7.2", "Lemma 7.2"], ["3.2", "Proposition 3.2"],
      ["7.2", "Lemma 7.2"], ["7.2-7.4", "Lemma 7.3"], ["7.4", "Lemma 7.4"],
    ]);
    // "Def. 3.1" is one thing to press, the word with its number.
    const def = analysis.links[0];
    assert.ok(def.w * 600 > 25, `the link covers the word and the number: ${JSON.stringify(def)}`);
  });

  it("reads a definition whole: down to the end of its paragraph, through a formula it displays", async () => {
    const pdf = writtenPdf([
      [60, 700, "Definition 1 (Typing). A term is typed when a derivation of its type exists, and", 10, "italic"],
      [60, 688, "the derivation ends in one of the rules of the figure, which is to say that"],
      [150, 668, "G |- e : t"],
      [60, 648, "where G holds the types of its free variables."],
      [60, 620, "The text goes on here, in a paragraph of its own, about something else entirely."],
      [60, 608, "And on, for another line of the same paragraph that is not the definition's."],
      [60, 580, "Definition 2. One line and no more.", 10, "italic"],
      [60, 552, "Lemma 3. Every typed term has a type.", 10, "italic"],
      [60, 540, "And its type is the only one it has."],
    ]);
    const { analysis } = await analyzeWithRules(pdf);
    const [first, second] = analysis.floats.filter((f) => f.kind === "definition");
    // From the head's line to "where G holds…", and not the paragraph after.
    assert.ok(first.whole, "the definition has a whole");
    assert.ok(Math.abs(first.whole.y - first.y) < 0.01, "it starts at its head");
    const bottom = (first.whole.y + first.whole.h) * 800;
    assert.ok(bottom > 800 - 648 && bottom < 800 - 620 - 8, `it ends under its last line (${bottom})`);
    assert.ok(first.whole.w > 0.5, "it is as wide as its lines");
    // A definition of one line is its own box; only definitions are read whole.
    assert.equal(second.whole, undefined);
    assert.equal(analysis.floats.find((f) => f.kind === "lemma").whole, undefined);
  });

  it("reads a definition whole through the list it sets out, the names of its formulas and a tall sign's own glyph", async () => {
    const pdf = writtenPdf([
      [60, 760, "The text before the definitions, a line of it and then another line of it."],
      [70, 740, "Definition 1 (Order). A poset is a set with a least element where all", 10, "italic"],
      [60, 728, "compatible subsets have least upper bounds. In detail:"],
      [75, 714, "(1) the order is reflexive, transitive and antisymmetric, as an order is,"],
      [90, 702, "which is to say a partial order;"],
      // A big join, read as a line of its own a little over its row.
      [92, 694, "V"],
      [75, 690, "(2) joins of compatible subsets exist."],
      [70, 676, "Example 2. The subsets of a set, ordered by inclusion, are one."],
      [60, 664, "The text goes on here, about the example and not the definition."],
      [70, 640, "Definition 3 (Rules). Rules of a program have one of the two forms that follow, called open and closed.", 10, "italic"],
      [200, 622, "p is? v <- F"],
      [180, 606, "p is {v} <- F"],
      // The forms' names, at the right of their rows and read after both.
      [400, 622, "(open form rule)"],
      [400, 606, "(closed form rule)"],
      [60, 588, "In both cases the premises stand to the right of the arrow, and the conclusion to the left of it, alone."],
      [70, 576, "A paragraph of the text's own follows, set in as its paragraphs are, and as wide as the others."],
      [70, 550, "Definition 4. A fact is given by the items of this list:", 10, "italic"],
      [85, 536, "- its attribute;"],
      [85, 524, "- its value."],
      [85, 512, "Set in where the items are, but no item: the text again, and not the list."],
      [60, 500, "And the text goes on under it for another line."],
    ]);
    const { analysis } = await analyzeWithRules(pdf);
    const [order, rules, fact] = analysis.floats.filter((f) => f.kind === "definition");
    const bottom = (d) => (d.whole.y + d.whole.h) * 800;
    // Through item (2) at 800 − 690, and not the example under it.
    assert.ok(bottom(order) > 800 - 690 && bottom(order) < 800 - 676 - 8, `Definition 1 ends under its list (${bottom(order)})`);
    // Through "In both cases…", as wide as the names at the right, and not the paragraph after.
    assert.ok(bottom(rules) > 800 - 588 && bottom(rules) < 800 - 576, `Definition 3 ends under what it says after its formulas (${bottom(rules)})`);
    assert.ok((rules.whole.x + rules.whole.w) * 600 > 450, `Definition 3 holds its formulas' names (${JSON.stringify(rules.whole)})`);
    // Through "- its value." and not the line under it.
    assert.ok(bottom(fact) > 800 - 524 && bottom(fact) < 800 - 512, `Definition 4 ends under its list (${bottom(fact)})`);
  });
});

describe("a reference list printed from a publisher's web page", () => {
  it("reads the entries and none of what the page sets among them", async () => {
    const pdf = writtenPdfPages([[
      [60, 760, "Sharp praises such games (Sharp 2015, 77-97), as Dewey did (Dewey [1934] 2005, 3)."],
      [60, 746, "Lopes (2018, 53-87) agrees, and so does a designer (Knizia, quoted in Chalkey 2008)."],
      [60, 732, "Scheffler (2011) is cited too, and Browne (2017) after a page's mark."],
      [60, 700, "References", 15],
      [60, 684, "Published: 23 April 2020"],
      [70, 670, "Subject: Aesthetics and Philosophy of Art"],
      [70, 656, "Collection: Oxford Scholarship Online"],
      [60, 630, "Chalkey, Dave. 2008. Reiner Knizia: Creation of a Successful Game. Critical Hits, July 3."],
      [60, 604, "Dewey, John. [1934] 2005. Art As Experience. New York: Perigee Books."],
      [60, 591, "Google Scholar"], [135, 591, "Google Preview"], [212, 591, "WorldCat"], [266, 591, "COPAC"],
      [60, 565, "Lopes, Dominic McIver. 2018. Being for Beauty: Aesthetic Agency and Value. Oxford: Oxford"],
      [60, 552, "University Press."],
      [60, 539, "Google Scholar"], [135, 539, "Google Preview"], [212, 539, "WorldCat"], [266, 539, "COPAC"],
      [8, 513, "p. 228", 8],
      [60, 513, "Browne, Pierson. 2017. Engineering Luck. Cardboard Journal, May 2."],
      // The font's ff maps to no letter: the name is printed with a hole.
      [60, 487, "Sche ler, Samuel. 2011. Valuing. In Reasons and Recognition, 23-42. New York: Oxford University Press."],
      [60, 474, "Google Scholar"], [135, 474, "WorldCat"],
      [60, 448, "Sharp, John. 2015. Works of Game: On the Aesthetics of Games and Art. Cambridge, MA: MIT Press."],
      [60, 435, "Google Scholar"], [135, 435, "Google Preview"], [212, 435, "WorldCat"], [266, 435, "COPAC"],
    ], [
      // The next chapter's head, on a page of its own.
      [130, 760, "C. Thi Nguyen", 9],
      [130, 746, "https://doi.org/10.1093/oso/9780190052089.001.0001", 9],
      [60, 720, "Search in this book", 9],
      [60, 700, "Index", 15],
      [60, 680, "abilities 1, 12, 15"],
    ]]);
    const { analysis } = await analyzeWithRules(pdf);
    assert.deepEqual(analysis.references.map((r) => r.raw.split(".")[0]), ["Chalkey, Dave", "Dewey, John", "Lopes, Dominic McIver", "Browne, Pierson", "Sche ler, Samuel", "Sharp, John"]);
    assert.ok(analysis.references.every((r) => !/Google|WorldCat|COPAC|p\. 228|Nguyen|Published/.test(r.raw)), JSON.stringify(analysis.references.map((r) => r.raw)));
    assert.match(analysis.references[2].raw, /Oxford University Press\.$/);
    const cited = (label) => analysis.references.find((r) => r.key === analysis.citations.find((c) => c.label.startsWith(label))?.keys[0])?.raw.split(",")[0];
    assert.deepEqual(["Sharp 2015", "Dewey [1934] 2005", "Lopes (2018", "Chalkey 2008", "Scheffler (2011)", "Browne (2017)"].map(cited), ["Sharp", "Dewey", "Lopes", "Chalkey", "Sche ler", "Browne"]);
  });
});
