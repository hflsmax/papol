// A scanned page read from the words a better eye gave (rules/ocr.ts):
// Google's lines, as fractions of the page, become the runs the rules read.
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import * as esbuild from "esbuild";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(os.tmpdir(), `papol-rules-ocr-${process.pid}.mjs`);
await esbuild.build({
  stdin: { contents: 'export { analyzePages } from "./paper"; export { lineRuns, withOcr, scannedPages, scannedPagesIn, unturned } from "./ocr"; export { buildLines } from "./layout"; export { plain } from "./latex";', resolveDir: path.join(here, "../src/rules"), loader: "ts" },
  outfile: out, bundle: true, platform: "node", format: "esm", logLevel: "error",
});
const { analyzePages, lineRuns, withOcr, scannedPages, scannedPagesIn, unturned, buildLines, plain } = await import(pathToFileURL(out).href);

const WIDTH = 612, HEIGHT = 792, LEFT = 40, RIGHT = 320, MEASURE = 250, LEADING = 10.3, SIZE = 9;
const rowsOf = (page) => buildLines(page).map((runs) => runs.map((run) => run.text).join(" | "));
const strips = () => Array.from({ length: 33 }, (_, i) => ({ x: 0, y: i * 24, w: WIDTH, h: 24, image: true }));

// A printed row as Google gives it: a box round its ink, drawn `pad`
// points clear above it as a line of running text's is, and its tokens.
// A mark of punctuation is a token of its own, abutting the word it
// follows ("[", "1", "]" and then the entry); a token the next follows
// with no space says so.
const TALL = /[A-Z0-9bdfhklt()[\]]/, TAILED = /[gjpqy()[\],;]/;
function line(text, x, baseline, width = 0, pad = 0, SIZE = 9) {
  const words = text.split(" ");
  const natural = words.map((w) => w.length * SIZE * 0.38);
  const spare = width ? Math.max(0, width - natural.reduce((a, b) => a + b, 0)) : 0;
  const space = width && words.length > 1 ? spare / (words.length - 1) : SIZE * 0.3;
  let at = x;
  const placed = [];
  words.forEach((word, i) => {
    const tokens = word.match(/[\p{L}\p{N}]+(?:-[\p{L}\p{N}]*)*|[^\p{L}\p{N}]/gu);
    const each = natural[i] / word.length;
    let from = at;
    tokens.forEach((token, t) => {
      const to = from + token.length * each;
      placed.push(t < tokens.length - 1 ? [token, from / WIDTH, to / WIDTH, 1] : [token, from / WIDTH, to / WIDTH]);
      from = to;
    });
    at += natural[i] + space;
  });
  const top = baseline - SIZE * (TALL.test(text) ? 0.7 : 0.46) - pad, bottom = baseline + (TAILED.test(text) ? SIZE * 0.21 : 0);
  return { box: [x / WIDTH, top / HEIGHT, placed[placed.length - 1][2], bottom / HEIGHT], words: placed };
}

const PROSE = [
  "Programs are often structured around the idea that different",
  "pieces of code comprise distinct principals each with a view",
  "of its environment and typical examples include the modules",
  "of a large program a host and its clients or a collection of",
  "interactive agents which we formalize in the language itself",
];
// Running text: each line's box a little clearer of its ink than the last's.
const paragraph = (x, top, lines = PROSE) => lines.map((text, i) => line(text, x, top + i * LEADING, i === lines.length - 1 ? 0 : MEASURE, 0.4 + 0.4 * (i % 3)));

// What the scanner's own OCR left in the PDF: nothing a rule can use.
const baked = () => [{ text: "l lntroductlon", x: LEFT, baseline: 60, width: 60, size: 8.88, font: "Arial", bold: false, italic: false }];

function ocrPaper(more = () => []) {
  const entries = [
    ["Martin Abadi and Luca Cardelli. Formal parametric poly-", "morphism. In Principles of Programming Languages, 1993."],
    ["Godmar Back and Jay Lepreau. Java operating systems:", "Design and implementation. Technical report, Utah, 1998."],
    ["Brian Bershad and Stefan Savage. Extensibility and safety", "in the SPIN operating system. In SOSP, December 1995."],
    ["John C. Reynolds. Towards a theory of type structure. In", "Programming Symposium, pages 408-425. Springer, 1974."],
  ];
  const list = [];
  let y = 250;
  entries.forEach((lines, n) => {
    lines.forEach((text, i) => list.push(line(i === 0 ? `[${n + 1}] ${text}` : text, i === 0 ? RIGHT : RIGHT + 19, y + i * 9.3, i === 0 ? MEASURE : 0)));
    y += lines.length * 9.3 + 4.2;
  });
  const lines = [
    line("1 Introduction", LEFT, 60),
    ...paragraph(LEFT, 78, [
      "Dividing code into such agents is useful for composing pro-",
      "grams and with the increasing use of extensible systems such",
      "as web browsers databases [2], and operating systems [1, 3],",
      "this notion of principal becomes critical for reasoning about",
      "untrusted agents as in the work of Reynolds [4] and others",
    ]),
    ...paragraph(LEFT, 140),
    line("2 The Two-agent Language", LEFT, 215),
    ...paragraph(LEFT, 233),
    ...paragraph(LEFT, 295),
    line("3 Conclusion", RIGHT, 60),
    ...paragraph(RIGHT, 78),
    ...paragraph(RIGHT, 140),
    line("References", RIGHT, 232),
    ...list,
    // A heading the size of the text ends the list, and what follows is no entry.
    line("Appendix", RIGHT, y + 12),
    ...paragraph(RIGHT, y + 30),
    ...paragraph(RIGHT, y + 92),
    ...more(y + 154),
  ];
  return { version: 1, engine: "google-document-ocr", pages: [{ number: 1, lines }] };
}

const scan = () => [{ number: 1, width: WIDTH, height: HEIGHT, runs: baked(), drawn: strips(), text: "" }];

test("a line's size and baseline are worked back from the box round its ink", () => {
  for (const text of ["Programs of typing", "a common name", "The Host", "gyp"]) {
    const [run] = lineRuns(line(text, LEFT, 100), { width: WIDTH, height: HEIGHT });
    assert.ok(Math.abs(run.baseline - 100) < 0.01, `${text}: baseline ${run.baseline}`);
    assert.ok(Math.abs(run.size - SIZE) < 0.01, `${text}: size ${run.size}`);
    assert.equal(run.offsets.length, run.text.length + 1);
    assert.ok(Math.abs(run.x - LEFT) < 0.01);
  }
});

test("a line is one run: its words with Google's spaces, each character in its own word's box", () => {
  const given = line("databases [2], and (see p. 3) Abadi-Cardelli", LEFT, 100);
  assert.deepEqual(given.words.slice(1, 5).map((w) => [w[0], w[3]]), [["[", 1], ["2", 1], ["]", 1], [",", undefined]]);
  const runs = lineRuns(given, { width: WIDTH, height: HEIGHT });
  assert.equal(runs.length, 1);
  const [run] = runs;
  assert.equal(run.text, "databases [2], and (see p. 3) Abadi-Cardelli");
  assert.equal(run.whole, true);
  assert.equal(run.offsets.length, run.text.length + 1);
  assert.ok(run.offsets.every((at, i) => i === 0 || at >= run.offsets[i - 1]));
  // The label's box is its three tokens', not a share of the line's width.
  const at = run.text.indexOf("[2]");
  assert.ok(Math.abs(run.x + run.offsets[at] - given.words[1][1] * WIDTH) < 0.01);
  assert.ok(Math.abs(run.x + run.offsets[at + 3] - given.words[3][2] * WIDTH) < 0.01);
  assert.ok(Math.abs(run.x + run.width - given.words[given.words.length - 1][2] * WIDTH) < 0.01);
});

test("a scanned page is read from the words kept for it; a printed page keeps its own", () => {
  const printed = { number: 2, width: WIDTH, height: HEIGHT, runs: baked(), drawn: [], text: "" };
  const ocr = { ...ocrPaper(), pages: [ocrPaper().pages[0], { number: 2, lines: [line("Not this", LEFT, 60)] }] };
  const [first, second] = withOcr([...scan(), printed], ocr);
  assert.equal(first.runs.length, ocr.pages[0].lines.length);
  assert.ok(first.runs.every((run) => run.font === "OCR" && run.whole));
  assert.deepEqual(second.runs, printed.runs);
  assert.deepEqual(withOcr(scan(), null), scan());
});

test("a word takes its face, bold or italic, from the scanner's own layer where that lies under it", () => {
  const given = line("Definition: A standard machine is a finite set of", LEFT, 100);
  const [word] = given.words;
  // The scanner misread the word and still saw it slanted, where it stands.
  const own = [
    { text: "Dcfiniti0n:", x: word[1] * WIDTH + 0.4, baseline: 100.3, width: (given.words[1][2] - word[1]) * WIDTH - 0.6, size: 9, font: "Times-Italic", bold: false, italic: true },
    { text: "A standard rnachine", x: given.words[2][1] * WIDTH, baseline: 100.2, width: 70, size: 9, font: "Times", bold: false, italic: false },
    // A slanted line above it is no part of this one.
    { text: "Remark", x: LEFT, baseline: 100 - LEADING, width: 200, size: 9, font: "Times-Italic", bold: false, italic: true },
  ];
  const [page] = withOcr([{ ...scan()[0], runs: own }], { version: 1, engine: "google-document-ocr", pages: [{ number: 1, lines: [given] }] });
  assert.deepEqual(page.runs.map((run) => [run.text, run.italic, run.bold]), [["Definition: ", true, false], ["A standard machine is a finite set of", false, false]]);
  const [lead, rest] = page.runs;
  assert.ok(Math.abs(lead.x + lead.width - rest.x) < 0.01);
  assert.equal(rest.offsets.length, rest.text.length + 1);
  assert.ok(Math.abs(rest.x + rest.width - given.words[given.words.length - 1][2] * WIDTH) < 0.01);
  // One line still, read as it is printed.
  assert.deepEqual(buildLines(page).map((runs) => runs.map((run) => run.text).join("")), ["Definition: A standard machine is a finite set of"]);
});

test("the paper's lines are sized together: the text at one size, a title still larger", () => {
  const lines = [
    line("A Title Set Large", LEFT, 60, 0, 0.5, 16),
    ...paragraph(LEFT, 100),
    // A short line squeezed into its stack reads small alone.
    line("of data in 1998.", LEFT, 100 + 5 * LEADING, 0, -1.6),
    ...paragraph(LEFT, 100 + 6 * LEADING),
  ];
  const alone = lines.map((given) => lineRuns(given, { width: WIDTH, height: HEIGHT })[0].size);
  assert.ok(Math.max(...alone.slice(1)) - Math.min(...alone.slice(1)) > 2, "the boxes disagree");
  const [page] = withOcr(scan(), { version: 1, engine: "google-document-ocr", pages: [{ number: 1, lines }] });
  const [title, ...text] = page.runs;
  assert.equal(new Set(text.map((run) => run.size)).size, 1, text.map((run) => run.size).join(" "));
  // No larger than the leading leaves room for.
  assert.ok(text[0].size <= LEADING / 1.1 + 0.01 && text[0].size > 0.85 * SIZE, `text at ${text[0].size}`);
  assert.ok(title.size > 1.4 * text[0].size, `title at ${title.size}`);
  // And each baseline is still where its line was printed.
  text.slice(0, 5).forEach((run, i) => assert.ok(Math.abs(run.baseline - (100 + i * LEADING)) < 0.5, `baseline ${run.baseline}`));
});

test("two lines level across a narrow gutter are two rows; an equation's parts are one", () => {
  // Fourteen points apart: less than a scan's rows otherwise part at.
  const columns = [0, 1, 2].flatMap((i) => [
    line("the left column's line of running text set to", LEFT, 100 + i * LEADING, 200),
    line("the right column's line beside it, as wide", LEFT + 214, 100 + i * LEADING, 200),
  ]);
  const parts = [line("erase(e)", LEFT, 160), line("=", LEFT + 36, 160), line("erase(e')", LEFT + 48, 160)];
  const [page] = withOcr(scan(), { version: 1, engine: "google-document-ocr", pages: [{ number: 1, lines: [...columns, ...parts] }] });
  const rows = rowsOf(page);
  assert.equal(rows.length, 7, rows.join("\n"));
  assert.ok(rows.includes("the left column's line of running text set to") && rows.includes("the right column's line beside it, as wide"));
  assert.equal(rows[6], "erase(e) | = | erase(e')");
});

test("a page printed sideways is read turned upright, and what is found on it is put back on the paper (float.side)", () => {
  // A plate as Google reads it, turned upright: two drawings, each a
  // commander over lieutenants and the orders between them, its caption
  // set beside it, level with an order. Fractions of
  // the page as turned, HEIGHT wide and WIDTH tall.
  const W = HEIGHT, H = WIDTH;
  const at = (text, x, y) => { const given = line(text, x * W, y * H); const scale = (v, by) => v * by; return { box: [scale(given.box[0], WIDTH / W), scale(given.box[1], HEIGHT / H), scale(given.box[2], WIDTH / W), scale(given.box[3], HEIGHT / H)], words: given.words.map(([word, x0, x1, ...rest]) => [word, x0 * WIDTH / W, x1 * WIDTH / W, ...rest]) }; };
  const lines = [
    at("COMMANDER", 0.36, 0.13), at("V", 0.4, 0.24), at("X", 0.5, 0.67), at("LIEUTENANT", 0.11, 0.35), at("LIEUTENANT", 0.36, 0.35), at("LIEUTENANT", 0.6, 0.35),
    at("Fig. 3. Algorithm OM(1); Lieutenant 3 a", 0.73, 0.24), at("traitor.", 0.73, 0.26),
    at("COMMANDER", 0.59, 0.48), at("LIEUTENANT", 0.35, 0.7), at("LIEUTENANT", 0.59, 0.7), at("LIEUTENANT", 0.84, 0.7),
    at("Fig. 4. Algorithm OM(1); the comman-", 0.1, 0.65), at("der a traitor.", 0.1, 0.67),
  ];
  const paper = ocrPaper();
  const pages = withOcr([...scan(), { ...scan()[0], number: 2 }], { ...paper, pages: [...paper.pages, { number: 2, lines, turned: "left" }] });
  assert.equal(pages[1].turned, "left");
  assert.deepEqual([pages[1].width, pages[1].height], [W, H]);
  const { analysis } = analyzePages(pages);
  const figures = analysis.floats.filter((f) => f.kind === "figure" && f.page === 2).sort((a, b) => a.label - b.label);
  assert.deepEqual(figures.map((f) => f.label), ["3", "4"]);
  const [three, four] = figures;
  // Down the upright page is across the paper: Figure 3 lies to the left
  // of Figure 4, each as tall as its drawing is wide, and neither over
  // the other.
  assert.ok(three.x >= 0.05 && three.x + three.w <= four.x + 0.001, JSON.stringify([three, four]));
  assert.ok(four.x >= 0.4 && four.x + four.w <= 0.8, JSON.stringify(four));
  assert.ok(three.h > 0.6 && four.h > 0.6, JSON.stringify([three, four]));
  // Left on the upright page is the foot of the paper: Figure 4's caption,
  // set at the left, is the lowest thing of it.
  assert.ok(four.y + four.h > 0.85 && three.y + three.h > 0.85, JSON.stringify([three, four]));
});

test("a box on a page read turned upright goes back onto the paper, whichever way the page was turned", () => {
  // A box near the upright page's top-left corner, wider than tall.
  const box = { x: 0.1, y: 0.2, w: 0.3, h: 0.1, page: 2 };
  const near = (got, want) => Object.keys(want).every((k) => Math.abs(got[k] - want[k]) < 1e-9);
  // Tops to the paper's left: the upright top-left is the paper's bottom-left.
  assert.ok(near(unturned(box, "left"), { x: 0.2, y: 0.6, w: 0.1, h: 0.3, page: 2 }));
  // Tops to its right: the upright top-left is the paper's top-right.
  assert.ok(near(unturned(box, "right"), { x: 0.7, y: 0.1, w: 0.1, h: 0.3, page: 2 }));
  // Upside down: the opposite corner, the same shape.
  assert.ok(near(unturned(box, "down"), { x: 0.6, y: 0.7, w: 0.3, h: 0.1, page: 2 }));
  assert.deepEqual(unturned(box, undefined), box);
});

test("only a paper that is mostly scans has scanned pages to send", () => {
  const printed = (number) => ({ number, width: WIDTH, height: HEIGHT, runs: [], drawn: [], text: "" });
  assert.deepEqual(scannedPages(scan()), [1]);
  assert.deepEqual(scannedPages([...scan(), printed(2)]), [1]);
  assert.deepEqual(scannedPages([...scan(), printed(2), printed(3)]), []);
});

test("a scan read from better words has its contents, its references and its citations", () => {
  const before = analyzePages(scan());
  assert.equal(before.headings.length, 0);
  const { headings, analysis } = analyzePages(withOcr(scan(), ocrPaper()));
  assert.deepEqual(headings.map((h) => `${h.number} ${h.title}`.trim()), ["1 Introduction", "2 The Two-agent Language", "3 Conclusion", "References", "Appendix"]);
  assert.equal(analysis.references.length, 4, analysis.references.map((r) => r.raw.slice(0, 30)).join(" | "));
  assert.match(analysis.references[0].raw, /^Martin Abadi and Luca Cardelli\. Formal parametric polymorphism\./);
  const cited = Object.fromEntries(analysis.citations.map((c) => [c.label, c.keys.join(",")]));
  assert.deepEqual(cited, { "[2]": "b1", "[1, 3]": "b0,b2", "[4]": "b3" });
});

test("a bracket set against a letter or inside another is the paper's notation, and so is its number alone (citation.bracket-notation)", () => {
  // The paper writes the integer 3 embedded in an agent's code as "[3]fh".
  const notation = (top) => paragraph(RIGHT, top, [
    "the host passes the file handle [3]fh to the agent and the",
    "term [[3]]int steps to [3]fh while the agent holds [3] and",
    "as in the work of Reynolds [4] the proof is by induction on",
    "the structure of the derivation of the typing judgment and",
    "interactive agents which we formalize in the language itself",
  ]);
  const { analysis } = analyzePages(withOcr(scan(), ocrPaper(notation)));
  assert.deepEqual(analysis.citations.map((c) => c.label), ["[2]", "[1, 3]", "[4]", "[4]"]);
  assert.deepEqual(analysis.citations[1].keys, ["b0", "b2"]);
});

test("a scan's rules are read from their names in brackets, and the text cites them by name (rule.scan.label, rule.scan.box, rule.scan.mention)", () => {
  // A figure of rules as Google reads one: a name beside each, one read
  // with a Greek alpha, three on one line; a step numbered "(1)"; a
  // grammar's rows headed by names no sentence cites, further down.
  const rules = (top) => [
    line("(A1)", RIGHT, top), line("[H] → [H']", RIGHT + 70, top),
    line("(Α3) [λx:τ. H] →", RIGHT, top + 14), line("λx:τ'. [H]", RIGHT + 120, top + 14),
    line("(var) Γ ⊢ x (const) Γ ⊢ c", RIGHT, top + 28),
    line("(1)", RIGHT, top + 42), line("→ [ho(3)]", RIGHT + 30, top + 42),
    ...paragraph(RIGHT, top + 64, [
      "Rules (Al) and (A3) keep the two agents apart and rule",
      "(var). The typing context maps each variable to its type",
      "as step (1) of the figure shows and Lemma 2.3 (Progress)",
      "says of the structure of the derivation of the judgment and",
      "interactive agents which we formalize in the language itself",
    ]),
    // A sentence's end on a line of symbols, and one on a line of its own.
    line("Āk (u) = u. Thus by (const)", RIGHT, top + 130), line("(A1).", RIGHT, top + 144),
    line("(types)", RIGHT, top + 220), line("τ ::= t | b", RIGHT + 70, top + 220),
    line("(labels)", RIGHT, top + 234), line("l ::= i | i:l", RIGHT + 70, top + 234),
  ];
  const { analysis } = analyzePages(withOcr(scan(), ocrPaper(rules)));
  const found = analysis.floats.filter((f) => f.kind === "rule");
  assert.deepEqual(found.map((f) => f.label), ["(A1)", "(A3)", "(var)", "(const)"]);
  const [a1, a3, variable, constant] = found;
  // A rule's box holds what is set level with its name, up to the next name.
  assert.ok(a1.x * WIDTH < RIGHT + 1 && (a1.x + a1.w) * WIDTH > RIGHT + 70 + 20 && a1.h * HEIGHT < 14);
  assert.ok((a3.x + a3.w) * WIDTH > RIGHT + 120 + 20);
  assert.ok((variable.x + variable.w) * WIDTH <= constant.x * WIDTH + 5 && constant.x > variable.x);
  const cited = analysis.links.filter((l) => found.some((f) => f.key === l.float)).map((l) => [l.label, found.find((f) => f.key === l.float).label]);
  assert.deepEqual(cited, [["(A1)", "(A1)"], ["(A3)", "(A3)"], ["(var)", "(var)"], ["(const)", "(const)"], ["(A1)", "(A1)"]]);
});

test("a scan's rules known by number count up from one, and the text cites them as rules (rule.scan.number)", () => {
  // A worked example's three steps, then a figure of five reduction rules:
  // three on its first row, one headed by its number with words in it,
  // one alone on its line beside its formula.
  const rules = (top) => [
    line("(1)", RIGHT, top), line("→ [ho(3)]", RIGHT + 30, top),
    line("(2)", RIGHT, top + 12), line("→ [ho(4)]", RIGHT + 30, top + 12),
    line("(3)", RIGHT, top + 24), line("→ [ho(5)]", RIGHT + 30, top + 24),
    ...paragraph(RIGHT, top + 110, [
      "Step (1) uses the host function and step (3) allows the",
      "embedded code to run as the typing context of each maps",
    ]),
    line("(1)", RIGHT, top + 200), line("e ↦ e'", RIGHT + 24, top + 200), line("(2)", RIGHT + 90, top + 200), line("v e ↦ v e'", RIGHT + 114, top + 200),
    line("(3)", RIGHT + 180, top + 200), line("[e] ↦ [e']", RIGHT + 204, top + 200),
    line("(4) fix f(x:τ).e ↦ λx:τ. {fix f(x:τ).e/f}e", RIGHT, top + 214),
    line("(5)", RIGHT, top + 228), line("[c] ↦ c", RIGHT + 60, top + 228),
    ...paragraph(RIGHT, top + 250, [
      "Rules (1), (2) and (4) establish a typical semantics and",
      "rule (3) allows evaluation inside as the most interesting",
      "rule is (5), which is really what the structure of all the",
      "interactive agents which we formalize in the language itself",
    ]),
  ];
  const { analysis } = analyzePages(withOcr(scan(), ocrPaper(rules)));
  const found = analysis.floats.filter((f) => f.kind === "rule");
  // The figure that counts as far as the text cites, not the example.
  assert.deepEqual(found.map((f) => f.label), ["(1)", "(2)", "(3)", "(4)", "(5)"]);
  assert.ok(found.every((f) => f.y * HEIGHT > 300), JSON.stringify(found.map((f) => f.y * HEIGHT)));
  const [one, two, , four] = found;
  assert.ok((one.x + one.w) * WIDTH <= two.x * WIDTH + 5 && (one.x + one.w) * WIDTH > RIGHT + 40);
  assert.ok(four.w * WIDTH > 100);
  const cited = analysis.links.filter((l) => found.some((f) => f.key === l.float)).map((l) => l.label);
  assert.deepEqual(cited, ["(1)", "(2)", "(4)", "(3)", "(5)"]);
});

test("a scan's heading set clear of the text above it and run on to its paragraph is known by its words (section.scanned)", () => {
  // A magazine's page with no face to go by: each heading a leading and
  // more under the paragraph before it, its own paragraph hard under it.
  const lines = [];
  let y = 60;
  const block = (x, heading, more = []) => {
    for (const text of [heading, ...more]) { lines.push(line(text, x + 12, y)); y += LEADING; }
    lines.push(...paragraph(x, y)); y += 5 * LEADING + 16;
  };
  lines.push(...paragraph(LEFT, y)); y += 5 * LEADING + 16;
  block(LEFT, "Introduction");
  block(LEFT, "Programming and the Programmers'", ["Knowledge"]);
  block(LEFT, "Ryle's Notion of Theory");
  // A paragraph's short first line after as much blank is no title.
  block(LEFT, "In the present discussion");
  const { headings } = analyzePages(withOcr(scan(), { version: 1, engine: "google-document-ocr", pages: [{ number: 1, lines }] }));
  assert.deepEqual(headings.map((h) => h.title), ["Introduction", "Programming and the Programmers' Knowledge", "Ryle's Notion of Theory"]);
});

test("a title in capitals set clear under a scan's references ends them, and the piece after has its headings (bibliography.stop)", () => {
  const entries = [
    ["Martin Abadi and Luca Cardelli. Formal parametric poly-", "morphism. In Principles of Programming Languages, 1993."],
    ["Godmar Back and Jay Lepreau. Java operating systems:", "Design and implementation. Technical report, Utah, 1998."],
    ["Brian Bershad and Stefan Savage. Extensibility and safety", "in the SPIN operating system. In SOSP, December 1995."],
    ["KNUTH DONALD. THE ART OF COMPUTER PROGRAMMING,", "volume 1. Addison-Wesley, Reading, 1968."],
  ];
  const lines = [line("Introduction", LEFT + 12, 60), ...paragraph(LEFT, 60 + LEADING), ...paragraph(LEFT, 140), line("References", LEFT, 215)];
  let y = 233;
  for (const entry of entries) {
    // (Set out by its author's name, the lines under it hung in: the
    // name is the entry's, not a label to take off it.)
    [...entry, "Reprinted with a new preface."].forEach((text, i) => lines.push(line(text, i === 0 ? LEFT : LEFT + 12, y + i * LEADING, i === 0 ? MEASURE : 0)));
    y += 3 * LEADING;
  }
  lines.push(line('APPLYING "THEORY BUILDING"', LEFT, y + 20), ...paragraph(LEFT, y + 45), ...paragraph(LEFT, y + 110));
  lines.push(line("The Metaphor as a Theory", RIGHT + 12, 60), ...paragraph(RIGHT, 60 + LEADING), ...paragraph(RIGHT, 140));
  const { headings, analysis: { references } } = analyzePages(withOcr(scan(), { version: 1, engine: "google-document-ocr", pages: [{ number: 1, lines }] }));
  assert.equal(references.length, 4, JSON.stringify(references.map((r) => r.raw)));
  assert.ok(/1968/.test(references[3].raw) && !/APPLYING/.test(references[3].raw) && references[3].raw.length < 120, references[3].raw);
  assert.match(references[0].raw, /^Martin Abadi and Luca Cardelli\./);
  assert.ok(references.every((r) => !r.number), JSON.stringify(references.map((r) => r.number)));
  const titles = headings.map((h) => h.title);
  assert.ok(titles.includes("The Metaphor as a Theory") && titles.includes('APPLYING "THEORY BUILDING"'), JSON.stringify(titles));
});

test("a formula in LaTeX is read as the text it prints, a command run into the next letter included (latex.ts)", () => {
  assert.equal(plain(String.raw`\tau^{\prime}`), "τ′");
  assert.equal(plain(String.raw`\frac{\Gamma\vdashH:\{\tau_{h}/t\}\tau}{\Gamma\vdash[H]_{h}^{*}:\tau}`), "Γ⊢H:{τh/t}τ / Γ⊢[H]h*:τ");
  assert.equal(plain(String.raw`e~e^{\prime}\mapstoe^{\prime\prime}`), "e e′↦e′′");
  assert.equal(plain(String.raw`\lambdax_{a}:\tau^{\prime}.\hat{H}`), "λxa:τ′.Ĥ");
  assert.equal(plain(String.raw`(f_{i},x_{i}\notinDom(\Gamma))`), "(fi,xi∉Dom(Γ))");
  assert.equal(plain(String.raw`[\begin{matrix}A]_{a}&\mapsto&[A^{\prime}]\end{matrix}`), "[ A]a ↦ [A′]");
});

test("a rule read with its formula as a formula is boxed by the formula's own box (rule.scan.box)", () => {
  const frac = String.raw`\frac{\Gamma\vdashe:\tau}{\Gamma\vdash[e]:\tau}`;
  const formula = (x0, x1, y0, y1) => [frac, x0 / WIDTH, x1 / WIDTH, 0, y0 / HEIGHT, y1 / HEIGHT];
  let at = 0;
  const rules = (top) => {
    at = top;
    // A name on a line of its own beside a fraction three lines tall, and
    // another figure's equation level with them 50 points on.
    const named = line("(trans)", RIGHT, top + 60);
    return [
      line("(embed)", RIGHT, top + 17),
      { box: [(RIGHT + 60) / WIDTH, top / HEIGHT, (RIGHT + 160) / WIDTH, (top + 30) / HEIGHT], words: [formula(RIGHT + 60, RIGHT + 160, top, top + 30)] },
      line("erase(c) = c", RIGHT + 210, top + 17),
      // A name and its fraction read as one line.
      { box: [named.box[0], (top + 44) / HEIGHT, (RIGHT + 170) / WIDTH, (top + 76) / HEIGHT], words: [...named.words.map((w) => [w[0], w[1], w[2], 1]).map((w, i, all) => (i === all.length - 1 ? [w[0], w[1], w[2]] : w)), formula(RIGHT + 70, RIGHT + 170, top + 44, top + 76)] },
      ...paragraph(RIGHT, top + 100, [
        "The rule (embed) uses the relation to make sure that each",
        "type is known and by (trans) it follows that the judgment",
        "says of the structure of the derivation of the judgment and",
        "interactive agents which we formalize in the language itself",
      ]),
    ];
  };
  const { analysis } = analyzePages(withOcr(scan(), ocrPaper(rules)));
  const found = analysis.floats.filter((f) => f.kind === "rule");
  assert.deepEqual(found.map((f) => f.label), ["(embed)", "(trans)"]);
  const [embed, trans] = found.map((f) => ({ x0: f.x * WIDTH, x1: (f.x + f.w) * WIDTH, top: f.y * HEIGHT, bottom: (f.y + f.h) * HEIGHT }));
  // The whole fraction, its conclusion too, and not the equation beyond it.
  assert.ok(embed.top <= at && embed.bottom >= at + 30, JSON.stringify(embed));
  assert.ok(embed.x0 <= RIGHT && embed.x1 >= RIGHT + 160 && embed.x1 < RIGHT + 200, JSON.stringify(embed));
  assert.ok(trans.top <= at + 44 && trans.bottom >= at + 76 && trans.x1 >= RIGHT + 170, JSON.stringify(trans));
  // No heading is made of a line a formula stands tall in.
  assert.equal(analysis.links.filter((l) => found.some((f) => f.key === l.float)).length, 2);
});

test("a rule read from plain words keeps the conclusion stacked under its row and stays in its column (rule.scan.box)", () => {
  let at = 0;
  const rules = (top) => {
    at = top;
    return [
      // A conclusion set a hair too low to be level with the name.
      line("(embed)", LEFT, top + 12), line("Γ ⊢ e : τ' Γ ⊢ τ' ≤ τ", LEFT + 60, top + 8), line("Γ ⊢ [e] : Δ(τ)", LEFT + 75, top + 22.6),
      // Another figure's equation level with a rule, in the next column.
      line("(trans)", LEFT, top + 60), line("Δ ⊢ τ' ≤ τ'' Δ ⊢ τ'' ≤ τ'", LEFT + 150, top + 60), line("erase(c) = c", RIGHT + 2, top + 60),
      ...paragraph(RIGHT, top + 100, [
        "The rule (embed) uses the relation to make sure that each",
        "type is known and by (trans) it follows that the judgment",
        "says of the structure of the derivation of the judgment and",
        "interactive agents which we formalize in the language itself",
      ]),
    ];
  };
  const { analysis } = analyzePages(withOcr(scan(), ocrPaper(rules)));
  const found = analysis.floats.filter((f) => f.kind === "rule");
  assert.deepEqual(found.map((f) => f.label), ["(embed)", "(trans)"]);
  const [embed, trans] = found.map((f) => ({ x0: f.x * WIDTH, x1: (f.x + f.w) * WIDTH, top: f.y * HEIGHT, bottom: (f.y + f.h) * HEIGHT }));
  assert.ok(embed.bottom >= at + 22.6, JSON.stringify(embed));
  assert.ok(trans.x1 > LEFT + 200 && trans.x1 < RIGHT - 10, JSON.stringify(trans));
});

// A PDF as pdf.js hands it over, each page drawing one picture over itself
// (a scan) or nothing.
const OPS = { save: 1, restore: 2, transform: 3, paintImageXObject: 4 };
function pdf(scans) {
  const asked = [];
  return {
    asked,
    numPages: scans.length,
    getPage: async (number) => {
      asked.push(number);
      return {
        view: [0, 0, WIDTH, HEIGHT],
        getOperatorList: async () => (scans[number - 1]
          ? { fnArray: [OPS.save, OPS.transform, OPS.paintImageXObject, OPS.restore], argsArray: [[], [WIDTH, 0, 0, HEIGHT, 0, 0], ["img"], []] }
          : { fnArray: [], argsArray: [] }),
      };
    },
  };
}

test("a PDF about to be sent is a scan by what its pages draw, and a printed one is left after its first pages", async () => {
  assert.deepEqual(await scannedPagesIn(pdf([true, true, true, true, true]), OPS), [1, 2, 3, 4, 5]);
  // A printed cover before the scan is no scan itself.
  assert.deepEqual(await scannedPagesIn(pdf([false, true, true, true, true]), OPS), [2, 3, 4, 5]);
  const printed = pdf([false, false, false, false, false, false, false, true]);
  assert.deepEqual(await scannedPagesIn(printed, OPS), []);
  assert.deepEqual(printed.asked, [1, 2, 3]);
  // A printed paper with a few pictures of pages in it is not sent.
  assert.deepEqual(await scannedPagesIn(pdf([true, true, false, false, false, false]), OPS), []);
  // Out of time, the rest is taken to go on as the paper began.
  let clock = 0;
  const slow = pdf([true, true, true, true, true, true]);
  assert.deepEqual(await scannedPagesIn(slow, OPS, { budgetMs: 10, now: () => (clock += 4) }), [1, 2, 3, 4, 5, 6]);
  assert.ok(slow.asked.length < 6);
  assert.deepEqual(await scannedPagesIn(pdf(Array(301).fill(true)), OPS), []);
});
