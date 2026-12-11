// A mention of a section links to its heading where the heading is set
// apart only by capitals or a face of its own (section.heading-counted).
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import * as esbuild from "esbuild";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(os.tmpdir(), `papol-section-links-${process.pid}.mjs`);
await esbuild.build({
  stdin: { contents: 'export { analyzePages } from "./paper";', resolveDir: path.join(here, "../src/rules"), loader: "ts" },
  outfile: out, bundle: true, platform: "node", format: "esm", logLevel: "error",
});
const { analyzePages } = await import(pathToFileURL(out).href);

const run = (text, x, baseline, font = "CMR10") => ({ text, x, baseline, width: 5 * text.length, size: 10, font, bold: false, italic: false });
const page = (number, runs) => ({ number, width: 612, height: 792, runs, drawn: [], text: runs.map((r) => r.text).join(" ") });
const PROSE = "Values and answers and expressions are defined by the grammar that we give for them.";
const prose = (from, count) => Array.from({ length: count }, (_, i) => run(PROSE, 126, from + 12 * i));
// As ACM's older journals set them (Pottier and Simonet, 2e92241178): the
// section in capitals, the subsection in a sans face, both at the text's
// size and weight.
const section = (number, title, y) => run(`${number}. ${title}`, 126, y);
const subsection = (number, title, y) => run(`${number} ${title}`, 126, y, "CMSS10");

function paper(...extra) {
  return [
    page(1, [section(1, "INTRODUCTION", 100), ...prose(120, 20),
      run("We present the syntax (Section 2), come back to this in section 2.1, and conclude in Section 3.", 126, 380), ...prose(400, 20), ...extra]),
    page(2, [section(2, "CORE SYNTAX", 100), ...prose(120, 10), subsection("2.1", "Presentation", 260), ...prose(280, 10), subsection("2.2", "Stores and configurations", 420), ...prose(440, 20)]),
    page(3, [section(3, "CONCLUSION", 100), ...prose(120, 40)]),
  ];
}
const sectionLinks = ({ floats, links }) => {
  const sections = new Map(floats.filter((f) => f.kind === "section").map((f) => [f.key, f]));
  return links.filter((l) => sections.has(l.float)).map((l) => [l.label, sections.get(l.float).label, sections.get(l.float).page]);
};

test("\"Section 2\" links to a heading in capitals, and \"section 2.1\" to one in a sans face, neither bold nor larger", () => {
  const { analysis, headings } = analyzePages(paper());
  assert.deepEqual(headings.filter((h) => h.number).map((h) => h.number), ["1", "2", "2.1", "2.2", "3"]);
  assert.deepEqual(sectionLinks(analysis), [["2", "2", 2], ["2.1", "2.1", 2], ["3", "3", 3]]);
});

test("a numbered line out of the paper's count heads nothing for a link", () => {
  // "7. APPENDIX OF NOTES" after section 1 is no section 7: the count runs 1, 2, 3.
  const { analysis } = analyzePages(paper(section(7, "REMARKS APART", 650), run("as Section 7 would have it.", 126, 670)));
  assert.ok(!analysis.floats.some((f) => f.kind === "section" && f.label === "7"));
  assert.ok(!sectionLinks(analysis).some(([label]) => label === "7"));
});
