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
  stdin: { contents: 'export { analyzePages } from "./paper"; export { lineRuns, withOcr, scannedPages } from "./ocr";', resolveDir: path.join(here, "../src/rules"), loader: "ts" },
  outfile: out, bundle: true, platform: "node", format: "esm", logLevel: "error",
});
const { analyzePages, lineRuns, withOcr, scannedPages } = await import(pathToFileURL(out).href);

const WIDTH = 612, HEIGHT = 792, LEFT = 40, RIGHT = 320, MEASURE = 250, LEADING = 10.3, SIZE = 9;
const strips = () => Array.from({ length: 33 }, (_, i) => ({ x: 0, y: i * 24, w: WIDTH, h: 24, image: true }));

// A printed row as Google gives it: a box round its ink, and its words.
const TALL = /[A-Z0-9bdfhklt()[\]]/, TAILED = /[gjpqy()[\],;]/;
function line(text, x, baseline, width = 0) {
  const words = text.split(" ");
  const natural = words.map((w) => w.length * SIZE * 0.38);
  const spare = width ? Math.max(0, width - natural.reduce((a, b) => a + b, 0)) : 0;
  const space = width && words.length > 1 ? spare / (words.length - 1) : SIZE * 0.3;
  let at = x;
  const placed = words.map((word, i) => {
    const from = at;
    at += natural[i] + space;
    return [word, from / WIDTH, (from + natural[i]) / WIDTH];
  });
  const top = baseline - SIZE * (TALL.test(text) ? 0.7 : 0.46), bottom = baseline + (TAILED.test(text) ? SIZE * 0.21 : 0);
  return { box: [x / WIDTH, top / HEIGHT, placed[placed.length - 1][2], bottom / HEIGHT], words: placed };
}

const PROSE = [
  "Programs are often structured around the idea that different",
  "pieces of code comprise distinct principals each with a view",
  "of its environment and typical examples include the modules",
  "of a large program a host and its clients or a collection of",
  "interactive agents which we formalize in the language itself",
];
const paragraph = (x, top, lines = PROSE) => lines.map((text, i) => line(text, x, top + i * LEADING, i === lines.length - 1 ? 0 : MEASURE));

// What the scanner's own OCR left in the PDF: nothing a rule can use.
const baked = () => [{ text: "l lntroductlon", x: LEFT, baseline: 60, width: 60, size: 8.88, font: "Arial", bold: false, italic: false }];

function ocrPaper() {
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

test("a scanned page is read from the words kept for it; a printed page keeps its own", () => {
  const printed = { number: 2, width: WIDTH, height: HEIGHT, runs: baked(), drawn: [], text: "" };
  const ocr = { ...ocrPaper(), pages: [ocrPaper().pages[0], { number: 2, lines: [line("Not this", LEFT, 60)] }] };
  const [first, second] = withOcr([...scan(), printed], ocr);
  assert.ok(first.runs.length > 100 && first.runs.every((run) => run.font === "OCR"));
  assert.deepEqual(second.runs, printed.runs);
  assert.deepEqual(withOcr(scan(), null), scan());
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
