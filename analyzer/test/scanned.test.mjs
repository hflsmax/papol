// A scanned paper (layout.scanned): pages that are pictures, with the text
// OCR laid over them. Built here as the pages pdf.js would give — a scanner's
// strips, and words each a run of its own, a size or a baseline off its
// neighbours, as a 1999 ACM paper's are (Zdancewic, Grossman and Morrisett,
// ICFP 99: no contents, no references, no citations).
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import * as esbuild from "esbuild";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(os.tmpdir(), `papol-rules-scanned-${process.pid}.mjs`);
await esbuild.build({
  stdin: { contents: 'export { analyzePages } from "./paper"; export { layout } from "./layout";', resolveDir: path.join(here, "../src/rules"), loader: "ts" },
  outfile: out, bundle: true, platform: "node", format: "esm", logLevel: "error",
});
const { analyzePages, layout } = await import(pathToFileURL(out).href);

const WIDTH = 612, HEIGHT = 792, LEFT = 40, RIGHT = 320, MEASURE = 250, LEADING = 10.3;

// The scanner's strips: thirty-three pictures, each the page's width.
const strips = () => Array.from({ length: 33 }, (_, i) => ({ x: 0, y: i * 24, w: WIDTH, h: 24, image: true }));

// One printed row as OCR gives it: a run a word, the words spread to `width`
// where the row is justified (so some spaces are wide), the row's size and
// baseline a little off the row before's.
let wobble = 0;
function row(text, x, baseline, { width = 0, size, shift = 0 } = {}) {
  wobble += 1;
  const set = size ?? (wobble % 3 === 0 ? 9.84 : 8.88);
  const words = text.split(" ");
  const natural = words.map((w) => w.length * set * 0.38);
  const spare = width ? Math.max(0, width - natural.reduce((a, b) => a + b, 0)) : 0;
  const space = width && words.length > 1 ? spare / (words.length - 1) : set * 0.3;
  let at = x;
  return words.map((word, i) => {
    const w = natural[i];
    const run = { text: word, x: at, baseline: baseline + shift + (wobble % 2 ? 0.4 : 0), width: w, size: set, font: "Arial", bold: false, italic: false,
      offsets: Array.from({ length: word.length + 1 }, (_, c) => (c * w) / word.length) };
    at += w + space;
    return run;
  });
}

const PROSE = [
  "Programs are often structured around the idea that different",
  "pieces of code comprise distinct principals each with a view",
  "of its environment and typical examples include the modules",
  "of a large program a host and its clients or a collection of",
  "interactive agents which we formalize in the language itself",
];
function paragraph(x, top, lines = PROSE) {
  return lines.flatMap((text, i) => row(text, x, top + i * LEADING, { width: i === lines.length - 1 ? 0 : MEASURE }));
}

function scannedPaper() {
  wobble = 0;
  const first = [
    ...row("1 Introduction", LEFT, 60),
    ...paragraph(LEFT, 78, [
      "Dividing code into such agents is useful for composing pro-",
      "grams and with the increasing use of extensible systems such",
      "as web browsers databases [6], and operating systems [2, 31,",
      "this notion of principal becomes critical for reasoning about",
      "untrusted agents as in Girard's system F [51. See also [ll]",
    ]),
    ...paragraph(LEFT, 140),
    ...row("2 The Two-agent Language", LEFT, 215),
    ...row("2.1 Syntax", LEFT, 235),
    ...paragraph(LEFT, 251, [
      "This section describes a variant of the simply typed calculus",
      "with two principals an agent and a host as in Section 2.2",
      "and the work of Reynolds [4) on type structure and of others",
      "who studied the question extensively [IO, 121and elsewhere",
      "in the literature on abstraction for programming languages",
    ]),
    ...paragraph(LEFT, 313),
    ...row("2.2 Notation", RIGHT, 60),
    ...paragraph(RIGHT, 76),
    ...paragraph(RIGHT, 138),
    ...row("3 Conclusion", RIGHT, 215),
    ...paragraph(RIGHT, 233),
    ...row("References", RIGHT, 310),
  ];
  // The list: labels as OCR read the brackets, three of them not at all, one
  // a size and a baseline off its row; entries a little further apart than
  // their lines.
  const entries = [
    [null, "Martin Abadi and Luca Cardelli. Formal parametric poly-", "morphism. In Principles of Programming Languages, 1993."],
    [null, "Godmar Back and Jay Lepreau. Java operating systems:", "Design and implementation. Technical report, Utah, 1998."],
    ["[31", "Brian Bershad and Stefan Savage. Extensibility and safety", "in the SPIN operating system. In SOSP, December 1995."],
    ["[41", "John C. Reynolds. Towards a theory of type structure. In", "Programming Symposium, pages 408-425. Springer, 1974."],
    ["PI", "Jean-Yves Girard and Paul Taylor. Proofs and Types.", "Cambridge University Press, 1989."],
    ["PI", "Michael Godfrey and Tobias Mayr. Secure and portable", "database extensibility. In SIGMOD, Seattle, June 1998."],
    ["L71", "Chris Hawblitzel and Thorsten von Eicken. Implementing", "multiple protection domains in Java. In USENIX, 1998."],
    ["PI", "Nevin Heintze and Jon Riecke. The SLam calculus. In", "Principles of Programming Languages, ACM Press, 1998."],
    ["PI", "Xavier Leroy and Francois Rouaix. Security properties of", "typed applets. In Principles of Programming, 1998."],
    ["PO1", "Robin Milner and Mads Tofte. The Definition of Standard", "ML (Revised). The MIT Press, 1997."],
    ["[Ill", "John Mitchell. On the equivalence of data representations.", "In Artificial Intelligence, Academic Press, 1991."],
    ["P21", "John Mitchell and Gordon Plotkin. Abstract types have", "existential type. ACM Transactions, July 1988."],
  ];
  let y = 328;
  const list = [];
  entries.forEach(([label, ...lines], n) => {
    // The sixth label is read large and low, a line of its own.
    if (label) list.push(...row(label, RIGHT, y, n === 5 ? { size: 12.96, shift: 2.1 } : { size: 8.88 }));
    lines.forEach((text, i) => list.push(...row(text, RIGHT + 19, y + i * 9.3, { size: 8.88, width: i === 0 ? MEASURE - 19 : 0 })));
    y += lines.length * 9.3 + 4.2;
  });
  return [{ number: 1, width: WIDTH, height: HEIGHT, runs: [...first, ...list], drawn: strips(), text: "" }];
}

test("a scanned row's words are one line, a size or a baseline apart, and the columns stay two", () => {
  const page = layout({ pages: scannedPaper(), info: { title: "", author: "" } }).pages[0];
  const texts = page.lines.map((l) => l.text.trim());
  assert.ok(texts.includes("2 The Two-agent Language"), texts.slice(0, 20).join(" | "));
  assert.ok(texts.includes("Programs are often structured around the idea that different"));
  const crossing = page.lines.filter((l) => l.x0 < 280 && l.x1 > RIGHT + 10).map((l) => l.text);
  assert.deepEqual(crossing, [], "no line crosses the gutter");
});

test("a scanned paper's headings are its contents, numbered and named", () => {
  const { headings } = analyzePages(scannedPaper());
  assert.deepEqual(headings.map((h) => `${h.number} ${h.title}`.trim()),
    ["1 Introduction", "2 The Two-agent Language", "2.1 Syntax", "2.2 Notation", "3 Conclusion", "References"]);
});

test("a scanned list is read entry by entry, its misread labels left out, and numbered in print order", () => {
  const { analysis } = analyzePages(scannedPaper());
  assert.equal(analysis.references.length, 12, analysis.references.map((r) => r.raw.slice(0, 30)).join(" | "));
  assert.match(analysis.references[0].raw, /^Martin Abadi and Luca Cardelli\. Formal parametric polymorphism\./);
  assert.match(analysis.references[3].raw, /^John C\. Reynolds/);
  assert.match(analysis.references[5].raw, /^Michael Godfrey .* June 1998\.$/);
  assert.match(analysis.references[9].raw, /^Robin Milner/);
  assert.equal(analysis.references[4].year, 1989);
});

test("a scanned paper's citations are read as OCR gave them", () => {
  const { analysis } = analyzePages(scannedPaper());
  const cited = Object.fromEntries(analysis.citations.map((c) => [c.label, c.keys.join(",")]));
  assert.equal(cited["[6]"], "b5");
  assert.equal(cited["[2, 31"], "b1,b2");
  assert.equal(cited["[51"], "b4");
  assert.equal(cited["[ll]"], "b10");
  assert.equal(cited["[4)"], "b3");
  assert.equal(cited["[IO, 121"], "b9,b11");
  // And "Section 2.2" is a link to its heading.
  const section = analysis.floats.find((f) => f.kind === "section" && f.label === "2.2");
  assert.ok(section && analysis.links.some((l) => l.float === section.key));
});

test("the same pages without the scan's pictures are read as before: no numbering is made up", () => {
  const pages = scannedPaper().map((page) => ({ ...page, drawn: [] }));
  const { analysis } = analyzePages(pages);
  assert.equal(analysis.citations.length, 0);
});
