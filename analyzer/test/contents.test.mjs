// A paper's contents read off its printed headings (contents.ts), on PDFs
// written here: what the viewer's Navigator falls back on when a PDF has no
// outline. How it does on real papers is scripts/contents.ts's to measure.
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import * as esbuild from "esbuild";
import { getDocumentProxy, getResolvedPDFJS } from "unpdf";

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(os.tmpdir(), `papol-rules-contents-${process.pid}.mjs`);
await esbuild.build({
  stdin: { contents: 'export { readContents } from "./contents";', resolveDir: path.join(here, "../src/rules"), loader: "ts" },
  outfile: out, bundle: true, platform: "node", format: "esm", logLevel: "error",
});
const { readContents } = await import(pathToFileURL(out).href);
const { OPS } = await getResolvedPDFJS();

const TEXT = "The quick brown fox jumps over the lazy dog while the committee reads its report aloud";

// Pages written here, each a list of lines from the top: a string is a line
// of text; [text, size, bold] a line in Helvetica, bold in Helvetica-Bold
// ([text, size, bold, true] set straight below the line before, as a
// heading's wrapped title is);
// { at: x, text } is set on the line before, further right; { rule: true } is
// a rule across the text's width.
function writtenPdf(pages) {
  const contents = pages.map((lines) => {
    let y = 760;
    const ops = [];
    for (const line of lines) {
      if (line?.rule) {
        ops.push(`60 ${y + 6} 380 0.5 re f`);
        y -= 4;
        continue;
      }
      if (line && typeof line === "object" && !Array.isArray(line)) {
        ops.push(`BT /F1 10 Tf ${line.at} ${y + 14} Td (${line.text}) Tj ET`);
        continue;
      }
      const [text, size = 10, bold = false, wrapped = false] = typeof line === "string" ? [line] : line;
      if ((size > 10 || bold) && !wrapped) y -= 6;
      ops.push(`BT /${bold ? "F2" : "F1"} ${size} Tf 60 ${y} Td (${text.replace(/[()\\]/g, "\\$&")}) Tj ET`);
      y -= size + 4;
    }
    return ops.join("\n");
  });
  const n = pages.length;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pages.map((_, i) => `${5 + 2 * i} 0 R`).join(" ")}] /Count ${n} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",
  ];
  contents.forEach((content, i) => {
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Contents ${6 + 2 * i} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> >>`);
    objects.push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
  });
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => { const at = pdf.length; pdf += `${i + 1} 0 obj\n${body}\nendobj\n`; return at; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}

const text = (count) => Array.from({ length: count }, () => TEXT);

async function contentsOf(pages, options) {
  const doc = await getDocumentProxy(writtenPdf(pages));
  try {
    return await readContents(doc, OPS, options);
  } finally {
    await doc.destroy?.();
  }
}
const named = (headings) => headings.map((h) => [h.number, h.title, h.level, h.page]);

test("a numbered paper: its sections and subsections in order, with the headings it leaves unnumbered", async () => {
  const headings = await contentsOf([
    [["A Study of Things", 18, true], ...text(3), ["Abstract", 10, true], ...text(5), ["1 Introduction", 12, true], ...text(12), ["2 Method", 12, true], ...text(8)],
    [["2.1 Setup", 10, true], ...text(8), ["3 Results", 12, true], ...text(10), ["4 Conclusion", 12, true], ...text(6), ["References", 12, true],
      "[1] A. Author. A title of a paper. Journal of Things, 2001.",
      "[2] B. Author. Another title of a paper. Journal of Things, 2003.",
      "[3] C. Author. A third title of a paper. Journal of Things, 2005."],
  ]);
  assert.deepEqual(named(headings), [
    ["", "Abstract", 0, 1],
    ["1", "Introduction", 0, 1],
    ["2", "Method", 0, 1],
    ["2.1", "Setup", 1, 2],
    ["3", "Results", 0, 2],
    ["4", "Conclusion", 0, 2],
    ["", "References", 0, 2],
  ]);
  // Where each is printed: its top, as a fraction of the page from the top.
  assert.ok(headings[1].top > headings[0].top && headings[1].top < 1);
});

test("a bold numbered line out of the paper's count is a list item, not a section (section.in-sequence)", async () => {
  const headings = await contentsOf([
    [["1 Introduction", 12, true], ...text(8), ["2 Method", 12, true], ...text(6), ["7 Things we noticed on the way", 10, true], ...text(3), ["3 Results", 12, true], ...text(6)],
  ]);
  assert.deepEqual(headings.map((h) => h.number), ["1", "2", "3"]);
});

test("a heading too long for its column carries its title onto the next line (section.title-wraps)", async () => {
  const headings = await contentsOf([
    [["1 Introduction", 12, true], ...text(8), ["2 Go", 12, true], ["Concurrency and Call Graph Enrichment", 12, true, true], ...text(6),
      ["3 Results.", 12, true], ["Not part of the title", 12, true, true], ...text(6)],
  ]);
  assert.deepEqual(headings.map((h) => h.title), ["Introduction", "Go Concurrency and Call Graph Enrichment", "Results."]);
});

test("a heading between two listings captioned under their code is not inside either (float.ruled-above)", async () => {
  const code = ["for (const x of xs) {", "  if (!x) return;", "  total += x;", "}"];
  const listing = (n) => [{ rule: true }, ...code, { rule: true }, `Listing ${n}. What the loop keeps.`];
  const headings = await contentsOf([
    [["1 Introduction", 12, true], ...text(6), ...listing(1), ["1.1 Loops", 10, true], ...text(6), ...listing(2), ["2 Results", 12, true], ...text(6)],
  ]);
  assert.deepEqual(headings.map((h) => h.number), ["1", "1.1", "2"]);
});

test("a run-in heading set bold up to its stop is titled by its bold words (section.run-in-face)", async () => {
  const headings = await contentsOf([
    [["1 Introduction", 12, true], ...text(8), ["1.1 Error Conversion.", 10, true], { at: 175, text: "Listing 10 checks and returns" }, ...text(6), ["2 Results", 12, true], ...text(6)],
  ]);
  assert.deepEqual(headings.map((h) => [h.number, h.title]), [["1", "Introduction"], ["1.1", "Error Conversion"], ["2", "Results"]]);
});

test("one numbered line is no numbering: an affiliation is not a section", async () => {
  const headings = await contentsOf([
    [["1 University of Somewhere", 12, true], ...text(10), ["Summary", 12, true], ...text(10), ["Statement of need", 12, true], ...text(10)],
  ]);
  assert.deepEqual(named(headings), [["", "Summary", 0, 1], ["", "Statement of need", 0, 1]]);
});

test("a paper that numbers none: the named headings, and the lines set as they are (section.unnumbered-style)", async () => {
  const headings = await contentsOf([
    [["Keywords", 11, true], ...text(3), ["Introduction", 11, true], ...text(10), ["Graphene growth on copper", 11, true], ...text(10),
      ["This line is bold but it ends as a sentence does.", 11, true], ...text(4)],
    [["Discussion", 11, true], ...text(10), ["Methods", 11, true], ...text(10)],
  ]);
  assert.deepEqual(headings.map((h) => h.title), ["Introduction", "Graphene growth on copper", "Discussion", "Methods"]);
});

test("a magazine that names only its references: the lines set as that heading is, one nearly the measure wide (section.unnumbered-style)", async () => {
  const headings = await contentsOf([
    [...text(10), ["Maxwell and Szilard", 11, true], ...text(10), ["Dancing with the demon", 11, true], ...text(10)],
    [["From experiments to the applications of erasure in machines and cells", 11, true], ...text(10), ["References", 11, true], ...text(4)],
  ]);
  assert.deepEqual(headings.map((h) => h.title), ["Maxwell and Szilard", "Dancing with the demon", "From experiments to the applications of erasure in machines and cells", "References"]);
});

test("one named heading and one line in its style are not yet a style", async () => {
  const headings = await contentsOf([
    [...text(10), ["Maxwell and Szilard", 11, true], ...text(10), ["References", 11, true], ...text(4)],
  ]);
  assert.deepEqual(headings.map((h) => h.title), ["References"]);
});

test("a paper whose headings are not set apart from its text has none", async () => {
  const headings = await contentsOf([
    ["Introduction", ...text(10), "Some Further Words", ...text(10), "Discussion", ...text(10)],
  ]);
  assert.deepEqual(headings, []);
});

test("a contents on the title page lists the headings; the headings are where they are printed (section.contents-page)", async () => {
  const headings = await contentsOf([
    [["A Long Report", 18, true], ["1 Introduction", 10, true], { at: 520, text: "2" }, ["2 Method", 10, true], { at: 520, text: "2" },
      ["3 Results", 10, true], { at: 520, text: "3" }, ...text(10)],
    [...text(4), ["1 Introduction", 12, true], ...text(10), ["2 Method", 12, true], ...text(10)],
    [...text(4), ["3 Results", 12, true], ...text(10)],
  ]);
  assert.deepEqual(headings.map((h) => [h.number, h.page]), [["1", 2], ["2", 2], ["3", 3]]);
});

// A paper as dvips set it before Type 1 Computer Modern: the text in
// Helvetica, and every other face a Type 3 font, its glyphs drawn as
// pictures (here, boxes) and named nowhere. Each line is a string, in the
// text's face, or [text, face]: "H" the headings' Type 3 font, "C" the
// code's. A "\f" or "\r" in a Type 3 line is the glyph TeX keeps "fi" or
// "fl" at ("\x0b", "ff"), which the font maps to no letter. { at, text, face } is set on
// the line before, further right.
function type3Pdf(lines) {
  const hex = (text) => `<${Array.from(text, (c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("")}>`;
  const faces = { H: "T1", C: "T2" };
  let y = 770;
  const ops = [];
  for (const line of lines) {
    if (line && typeof line === "object" && !Array.isArray(line)) {
      ops.push(`BT /${faces[line.face] ?? "F1"} 10 Tf ${line.at} ${y + 12} Td ${hex(line.text)} Tj ET`);
      continue;
    }
    const [text, face] = typeof line === "string" ? [line] : line;
    if (face === "H") y -= 8;
    ops.push(`BT /${faces[face] ?? "F1"} 10 Tf 60 ${y} Td ${hex(text)} Tj ET`);
    y -= 12;
  }
  const content = ops.join("\n");
  const glyph = "<< /Length 30 >>\nstream\n500 0 d0 50 0 400 600 re f     \nendstream";
  // Codes 32 to 126 by their own names, so the text layer reads them; 11,
  // 12 and 13 by names that say nothing.
  const names = ["space", "exclam", "quotedbl", "numbersign", "dollar", "percent", "ampersand", "quotesingle", "parenleft", "parenright", "asterisk", "plus", "comma", "hyphen", "period", "slash",
    "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "colon", "semicolon", "less", "equal", "greater", "question", "at",
    ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ", "bracketleft", "backslash", "bracketright", "asciicircum", "underscore", "grave", ..."abcdefghijklmnopqrstuvwxyz", "braceleft", "bar", "braceright", "asciitilde"];
  const type3 = `<< /Type /Font /Subtype /Type3 /FontBBox [0 0 500 700] /FontMatrix [0.001 0 0 0.001 0 0] /FirstChar 11 /LastChar 126 /Widths [${Array.from({ length: 116 }, () => 500).join(" ")}]`
    + ` /Encoding << /Type /Encoding /Differences [11 /g11 /g12 /g13 32 ${names.map((n) => `/${n}`).join(" ")}] >>`
    + ` /CharProcs << /g11 6 0 R /g12 6 0 R /g13 6 0 R ${names.map((n) => `/${n} 6 0 R`).join(" ")} >> >>`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [7 0 R] /Count 1 >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    type3,
    type3,
    glyph,
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Contents 8 0 R /Resources << /Font << /F1 3 0 R /T1 4 0 R /T2 5 0 R >> >> >>",
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => { const at = pdf.length; pdf += `${i + 1} 0 obj\n${body}\nendobj\n`; return at; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}
async function type3ContentsOf(lines) {
  const doc = await getDocumentProxy(type3Pdf(lines), { fontExtraProperties: true });
  try {
    return await readContents(doc, OPS);
  } finally {
    await doc.destroy?.();
  }
}
const code = (count) => Array.from({ length: count }, () => ["if (x) throw new E(); else return y;", "C"]);

test("headings in a Type 3 font of their own are set apart from the paper's other Type 3 fonts (layout.type3)", async () => {
  const headings = await type3ContentsOf([
    ["Abstract", "H"], ...text(6), ["1 Introduction", "H"], ...text(8), ...code(2), ["2 Language overview", "H"], ...text(8), ...code(2),
    ["2.1 Labels", "H"], ...text(8), ["3 Related work", "H"], ...text(8), ["A Grammar extensions", "H"], ...text(6), ["References", "H"], ...text(2),
  ]);
  assert.deepEqual(named(headings), [
    ["", "Abstract", 0, 1],
    ["1", "Introduction", 0, 1],
    ["2", "Language overview", 0, 1],
    ["2.1", "Labels", 1, 1],
    ["3", "Related work", 0, 1],
    ["A", "Grammar extensions", 0, 1],
    ["", "References", 0, 1],
  ]);
});

test("a Type 3 font's ligatures are read into the words they are set in (layout.type3-ligature)", async () => {
  const headings = await type3ContentsOf([
    ["1 Implicit \rows", "H"], ...text(12), ...code(3), ["2 Authority and declassi\fcation", "H"], ...text(12), ["3 Proof sta\x0b", "H"], ...text(12),
  ]);
  assert.deepEqual(headings.map((h) => h.title), ["Implicit flows", "Authority and declassification", "Proof staff"]);
});

test("a numbered heading's title goes on along its row in another face (section.title-row)", async () => {
  const headings = await type3ContentsOf([
    ["1 Introduction", "H"], ...text(12), ...code(3), ["2 Example:", "H"], { at: 115, text: "passwordFile", face: "C" }, ...text(12), ["3 Related work", "H"], ...text(12),
  ]);
  assert.deepEqual(headings.map((h) => h.title), ["Introduction", "Example: passwordFile", "Related work"]);
});

test("reading stops between pages once cancelled, and gives way before each", async () => {
  let pauses = 0;
  const pages = [[["1 Introduction", 12, true], ...text(10)], [["2 Method", 12, true], ...text(10)]];
  assert.equal(await contentsOf(pages, { cancelled: () => pauses >= 1, pause: async () => { pauses += 1; } }), null);
  assert.equal(pauses, 1);
});
