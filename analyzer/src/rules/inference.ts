// Named inference rules: where each one is defined, and the places in the
// text that name it. A programming-language paper sets its typing and
// reduction rules in a figure, each labelled with a name ("T-App",
// "[LT-IF]", "(BIND)", "Cut", "E Beta"), and cites the names throughout
// its prose. A rule is kept as a float of kind `rule` whose box is the
// rule as set — its premises, bar and conclusion around the label — so a
// link to it is stored and followed like a link to a figure, and a clip
// of it shows the rule whole (cloudflare/src/papers/reading.ts).
//
// The shape of a name is the least stable thing about a rule: small
// capitals reach the text layer in lowercase or in capitals by font, LNCS
// puts a space where acmart puts a hyphen, Sequent Core uses a bare word.
// What is stable is the setting — how the label stands to its rule — and
// that one paper sets every label the same way. So a label is read in
// passes: a token set apart (rule.candidate); its setting to the nearest
// bar and its row, which is its category (rule.setting); what a name may
// look like in that category (rule.name.*); whether the paper sets its
// labels that way (rule.convention); and what stands like a label but is
// a comment, a heading or a cell (rule.heading, rule.cell).

import type { DocumentLink } from "../../../cloudflare/src/papers/reading";
import { citedAway } from "./cited";
import { typeOf, type Found, type Type } from "./floats";
import { BIG_OPERATOR, boxesOf, drawnAt, type Flow, type Layout, type Line } from "./layout";
import type { Drawn } from "./page";
import {
  RULE_CONNECTIVES, RULE_MODALITIES, RULE_OPENERS,
  RULE_BAR,
  RULE_BOX, RULE_CANDIDATE, RULE_CELL, RULE_CLAUSE, RULE_CONVENTION, RULE_DEFINITION, RULE_DERIVATION, RULE_HEADING, RULE_MENTION, RULE_NAME_BESIDE, RULE_NAME_LETTERS,
  RULE_NAME_MARGIN, RULE_NAME_OVER, RULE_NAME_ROW, RULE_SETTING, RULE_SHAPE_HYPHEN, RULE_SHAPE_PHRASE, RULE_PHRASE_AT_BAR, RULE_SHAPE_SHORT, RULE_SHAPE_SPACED, RULE_SHAPE_SYMBOL, RULE_SHAPE_TITLE, RULE_SHAPE_WORD,
} from "./registry";
import type { Trace } from "./trace";

export type Shape = "hyphen" | "spaced" | "word" | "symbol" | "phrase" | "short" | "title";
export type Category = "beside" | "over" | "row" | "margin";

export interface Rule extends Found {
  name: string; // as printed at its label, without brackets
  shape: Shape;
  bracketed: boolean; // the label is in brackets
  category: Category;
  labels: Line[]; // every line that labels a rule by this name
}

type Page = Layout["pages"][number];

// How far a label stands from the rest of its line, in its size, to be set
// apart from it (rule.candidate). How far a bar may be from a label, in
// the text's leading, and how far beside its bar a rule's lines may begin
// or end, in the label's size; a label stands up to twice that from its
// bar's end (rule.setting). How much blank two lines of
// one rule may have between them, in their size, and how many lines a
// rule reaches from its label (rule.box). How wide a rule's bar may be, in
// the page's width: a table's rule spans the column (rule.cell). How much
// larger than the body a label may be (rule.name.letters).
const APART = 1;
const NEAR_BAR = 1.5;
const LEVEL = 0.6; // sizes a bar may stand from a label's middle and be beside it
const BESIDE = 1;
const TOUCH = 0.35;
const REACH = 4; // leadings from the label a rule's lines may reach: a stack of four premises
const PAD = 2;
const BAR_SHARE = 0.92; // of the text column: a wider bar needs its conclusion centred under it
const OVER_REACH = 7; // leadings a label over its premises may stand from the bar
const LABEL_SIZE = 1.2;
const LABEL_LEAST = 0.55; // of the text's size: smaller is a diagram's lettering ("(Level J)")
const HUGGED = 0.6; // of the text's width: a bar a column wide between premises and conclusion
const FAR = 8; // label sizes a label level with its bar may stand from it, blank between
const INDENT = 4; // label sizes a label heading its row stands in from the column's left edge at most

const keyOf = (name: string) => name.toLowerCase().replace(/[‐‑–]/g, "-").replace(/\s+/g, " ");

// ------------------------------------------------------------ pass 1: candidates

interface Token {
  text: string; // the name as printed, without brackets or a trailing colon
  bracketed: boolean;
  square: boolean; // in square brackets ([Int]), not parentheses
  colon: boolean; // set off by a colon after it ("Load:")
  closed?: boolean; // the colon ends a word ("Load:", "follows:")
  side: "whole" | "head" | "tail"; // the whole line, or its head or tail set apart
  start: number; // in the line's text
  end: number;
}

// A token begins with a letter or digit, or with the connectives of a
// symbol name (→L, ∀R, ×T, <:-Param) where a capital or a hyphened part follows them; it may end in a
// sign (WF-var+), a parenthesised tag (Choice(L)), an abbreviation's case
// in parentheses (cong. (bind), cong. (variadic)) or a spaced capital,
// digit or arrow (Val T, Interchange 1, Propagate ↓, Propagate-Var ↓1).
// A capital as a rule name has it: in the text's face, or a mathematical
// bold or italic one (𝑇 in ×𝑇); a Greek letter likewise (𝛽 in 𝛽 Box).
const CAP = "A-Z\\u{1D400}-\\u{1D419}\\u{1D434}-\\u{1D44D}\\u{1D468}-\\u{1D481}";
const GREEK = "\\p{Script=Greek}\\u{1D6A8}-\\u{1D7CB}";
const CONNECTIVE = RULE_CONNECTIVES;
const MODAL = RULE_MODALITIES;
const OPENER = RULE_OPENERS;
// Accents a PDF sets as spacing characters of their own, after the
// letter or glyph they stand over or at the end of its word: Löb's
// umlaut ("LOB¨"), the dot over an Iris update's ⇛ (txsys's "¤" in
// "|⇛¤ -mono"). A token takes them in and puts each back on the
// character under it.
const ACCENTS: Record<string, string> = { "¨": "\u0308", "¤": "\u0307", "˙": "\u0307", "´": "\u0301", "˝": "\u030B", "ˇ": "\u030C", "˘": "\u0306", "˚": "\u030A", "¯": "\u0304" };
const ACCENT = Object.keys(ACCENTS).join("");
// Mathematical partials (𝜕, bold and sans too) fold to the connective ∂
// (bdg-𝜕 in a POPL paper's text layer).
const PARTIAL = "\\u{1D6DB}\\u{1D715}\\u{1D74F}\\u{1D789}\\u{1D7C3}";
const MATH_LOWER = "\\u{1D44E}-\\u{1D467}";
const TOKEN = `(?:(?:[A-Z]{1,2}|[${GREEK}]) (?=[${CAP}])|(?<=[[(]\\s*)[${GREEK}${MATH_LOWER}]{1,2} (?=\\p{L}))?(?:[\\p{L}\\d]|[${CONNECTIVE}]{1,2}(?=[${CAP}\\d∞\\p{Ll}])|[${MODAL}](?=[A-Z]{1,2}(?![\\p{L}\\d]))|\\|?[${CONNECTIVE}${MODAL}]{1,2}[${ACCENT}]? ?(?=-[\\p{L}${CONNECTIVE}${MODAL}↑↓↕])|(?:−(?=∗))?[${OPENER}](?=[-−]\\p{L})|⟨\\p{Ll}{1,8}⟩(?=-\\p{L}))(?:[\\p{L}\\d\\p{Co}'′’${CONNECTIVE}${MODAL}${PARTIAL}${ACCENT}\u200D~*∗|/_\\-‐‑–−∞]|[•◦](?=\\p{L})|(?<=-)⟨\\p{Ll}{1,8}⟩(?=-)|\\{\\}){0,47}(?:#\\d{1,2})?[+−±†‡♠♣♦★?!↓↑↕-]{0,2}(?: ?\\([\\p{L}\\d]{1,4}\\)|\\. \\(\\p{L}{1,8}\\)| (?:[${CAP}]{1,2}|\\d{1,2}|[↓↑]\\d?)| \\[[A-Z]{1,2}\\])?`;
const WHOLE = new RegExp(`^\\s*(?:(?<open>[\\[(])\\s*)?(?<token>${TOKEN})(?:\\s?•)?(?<colon>[:.])?(?:\\s*(?<close>[\\])]))?\\s*$`, "u");
const HEAD = new RegExp(`^\\s*(?:(?<open>[\\[(])\\s*)?(?<token>${TOKEN})(?:\\s?•)?(?<colon>:)?(?:\\s*(?<close>[\\])]))?(?=\\s)`, "u");
// A line of capitalised words, a name set in small capitals whose
// letters after the first reach the text layer in lowercase ("Free Ok",
// "If (Multi-Outcome)"): a token only as the whole line, and only where the
// line is weighed as a label itself; read as a neighbour it stays words (a
// grammar's glosses, "Powerset Lattices", keep "Set 𝑈" a table's cell)
// (rule.shape.title).
const TITLED = new RegExp(`^\\s*(?<token>${RULE_SHAPE_TITLE.pattern!.source.slice(1, -1)})\\s*$`, "u");
const TAIL = new RegExp(`(?:(?<=\\s)|(?<=\\S)(?=[\\[(]))(?:(?<open>[\\[(])\\s*)?(?<token>${TOKEN})(?:\\s?•)?(?<colon>:)?(?:\\s*(?<close>[\\])]))?\\s*$`, "u");
// A name as its shape is judged: mathematical letters folded to the
// plain ones (×𝑇 is ×T, 𝜂-Red is η-Red).
// A minus sign joins a name's parts as a hyphen does, an asterisk operator
// marks it as an asterisk (Hyper Hoare Logic's While−∀∗∃∗, cited While-∀*∃*).
// A connective opening a name may stand a space from its hyphen, as its
// glyph's width leaves it (a refinement-reflection paper's ⇒ -I).
// An accent on a connective or one no letter takes (WFL̄IST's stray
// macron in a refinement-types thesis), and the bar an Iris update sets before its
// ⇛ (|⇛-mono), are no part of the shape, nor is a mark raised inside a
// word (stacks•IN-unique is shaped as stacksIN-unique).
// A name is folded each time it is compared, so the folds are kept, a
// paper's worth at a time.
const folds = new Map<string, string>();
const fold = (text: string) => {
  let folded = folds.get(text);
  if (folded === undefined) {
    if (folds.size >= 100_000) folds.clear();
    folds.set(text, folded = folded1(text));
  }
  return folded;
};
const folded1 = (text: string) => text.normalize("NFKC").replace(/(?<=\p{L})[•◦∘](?=\p{L})/gu, "").replace(/\p{M}+/gu, "").replace(/^\|(?=⇛)/u, "").replace(/−/g, "-").replace(/∗/g, "*").replace(/(?<=\p{L}) - (?=\p{L})/gu, "-").replace(new RegExp(`^([${CONNECTIVE}${MODAL}]{1,2}) (?=-)`, "u"), "$1");

// Where a character of a line begins and ends across the page.
function edgesOf(line: Line, char: number): [number, number] | null {
  const ref = line.chars[char];
  if (!ref || ref.run < 0) return null;
  const run = line.runs[ref.run];
  const at = (i: number) => run.offsets?.[i] ?? (run.width * i) / Math.max(run.text.length, 1);
  return [run.x + at(ref.at), run.x + at(ref.at + 1)];
}

// The blank between a stretch of a line and the nearest printed character
// past it, in points: the label's distance from the rest of the line.
function blankAfter(line: Line, end: number): number {
  const last = edgesOf(line, end - 1);
  let next: [number, number] | null = null;
  for (let i = end; i < line.text.length && !next; i += 1) if (!/\s/.test(line.text[i])) next = edgesOf(line, i);
  return last && next ? next[0] - last[1] : Infinity;
}
function blankBefore(line: Line, start: number): number {
  const first = edgesOf(line, start);
  let prev: [number, number] | null = null;
  for (let i = start - 1; i >= 0 && !prev; i -= 1) if (!/\s/.test(line.text[i])) prev = edgesOf(line, i);
  return first && prev ? first[0] - prev[1] : Infinity;
}

// The layout may run a line into the next column's ("… 0" then DISP's
// conclusion "!x(x′).P −!−x−→ …"): where a piece starts near x, an em
// clear of the rest, its left edge.
function pieceAt(line: Line, x: number, size: number): number | null {
  for (let i = 0; i < line.text.length; i += 1) {
    const at = /\S/.test(line.text[i]) ? edgesOf(line, i) : null;
    if (at && at[0] >= x - 2 * size && at[0] <= x + size && blankBefore(line, i) >= size) return at[0];
  }
  return null;
}
// A line's left edge as a rule's box takes it: from its piece at the bar
// where it runs on from the next column's, the label on the bar's right.
// So does one run on from a neighbour's under a label over the bar.
const leftOf = (line: Line, bar: Drawn | null, label: Line) => (bar && line.x0 < bar.x - 2 * label.size && label.x0 >= bar.x - 2 * label.size ? pieceAt(line, bar.x, label.size) ?? line.x0 : line.x0);

// A token could be a label: a letter in it, brackets that pair, not a
// number, a citation or a word ending a sentence (rule.candidate).
// The fonts that hold the pieces of large braces and brackets: a piece
// set at a label's end reaches the text as a letter ("m-typen").
// (txex and pxex hold newtx's and newpx's: Σ and Π reach the text as "X"
// and "Y", "X YK" over a sum of products.)
const EXTENSION = /exs$|cmex|txex|pxex|MathExt|Extension/i;
// The symbol fonts: a letter read from one is a bracket or an operator
// drawn as that letter ("J" and "K" for the ⟦ ⟧ of a denotation).
const SYMBOLIC = /stmary|symbol|txsy|cmsy|msam|msbm|esint|wasy|rsfs|MnSymbol/i;
// The italic text faces: a lowercase word set in one after a connective
// is a variable, not a rule's side. Libertine names its italic cuts by
// a closing "I" ("LinLibertineI", "Z_Q" over "Z_P" in a proof's fraction).
const ITALIC = /italic|ital|cmmi|lmmi|(?:T|M|-)I\d*$|(?:Libertine|Biolinum)(?:T|TB|B|Z)?I\d*$|-It$|Italic/i;
// The math italic faces: a letter set in one is a variable of a formula,
// as a mathematical alphanumeric is ("β−p" in cmmi, "δ″" and "j/N" in the
// Libertine math italic newtxmath sets, its text italic being LinLibertineTI).
const MATH_ITALIC = /cmmi|lmmi|MathMI|MTMI|txmi|pxmi|LinLibertineI\d*$/i;

// A PDF that gives no Unicode for a TeX symbol font's glyphs leaves
// their codes in the text: stmary's □ and ⊡ reach it as control
// characters (MoSeL's □-mono, ⊡-intro), msam's □ likewise (□I in a
// logic for Hoare-style reasoning), cmsy's ≼ likewise (≼-BASE in
// Refinement Types for Haskell). lasy's □ and cmmi's ▷ come out as the
// digit and the stop in their place (a relational modal logic's 2-INTRO
// and .-MONO), cmmi's ♭ as a bracket (Cartesian Hoare Logic's
// "([−intro 1)" for ♭-intro 1), so those are glyphs only where they open
// a word before a hyphen or a minus. A label reads them all as the
// glyphs they are.
const GLYPHS: { face: RegExp; map: Record<string, string>; opening: boolean }[] = [
  { face: /stmary/i, map: { "\u0018": "⊛", "\u001a": "⊡", "\u001f": "□" }, opening: false },
  { face: /msam/i, map: { "\u0003": "□" }, opening: false },
  { face: /cmsy/i, map: { "\u0014": "≤", "\u0015": "≥", "\u0016": "≼", "\u0017": "≽" }, opening: false },
  { face: /lasy/i, map: { "2": "□", "3": "◇" }, opening: true },
  { face: /cmmi/i, map: { ".": "▷", "/": "◁", "[": "♭" }, opening: true },
  // mathabx's matha sets its prime where a "1" is: math.h's R1′ and R4′
  // reach the text as "R11" and "R41", no R11 of their own.
  { face: /TeX-matha|^[A-Z]{6}\+matha/i, map: { "1": "′" }, opening: false },
];
function glyphsOf(line: Line): string {
  const glyph = (i: number) => {
    const ref = line.chars[i];
    const font = ref && ref.run >= 0 ? line.runs[ref.run].font : "";
    return GLYPHS.find((g) => g.face.test(font) && g.map[line.text[i]]);
  };
  const out = line.text.split("");
  for (let i = 0; i < out.length;) {
    let j = i;
    while (j < out.length && glyph(j)) j += 1;
    const run = Array.from({ length: j - i }, (_, k) => glyph(i + k)!);
    const opening = (i === 0 || /[\s([]/u.test(line.text[i - 1])) && /^[-−]$/u.test(line.text[j] ?? "");
    if (run.length && (opening || run.every((g) => !g.opening))) run.forEach((g, k) => { out[i + k] = g.map[line.text[i + k]]; });
    i = Math.max(j, i + 1);
  }
  return out.join("");
}

// A word space the PDF puts before an accent set over the next letter
// ("L ¨OB" for LÖB) is none: a token reads it as a joiner.
const JOIN = "\u200D";
// A token's text with each spacing accent in it put back, as a combining
// one, on the character it stands over ("LOB¨" is LÖB).
function accented(line: Line, start: number, token: string): string {
  if (!new RegExp(`[${ACCENT}]`, "u").test(token)) return token;
  const chars = [...token].map((c, i, all) => ({ c, at: start + all.slice(0, i).join("").length }));
  const marks = new Map<number, string>();
  for (const { c, at } of chars) {
    const edges = ACCENTS[c] ? edgesOf(line, at) : null;
    if (!edges) continue;
    const middle = (edges[0] + edges[1]) / 2;
    const under = chars.find((o) => !ACCENTS[o.c] && ((e) => e !== null && e[0] <= middle && e[1] >= middle)(edgesOf(line, o.at)))
      ?? [...chars].reverse().find((o) => o.at < at && !ACCENTS[o.c] && o.c !== JOIN);
    if (under) marks.set(under.at, (marks.get(under.at) ?? "") + ACCENTS[c]);
  }
  return chars.filter((o) => !ACCENTS[o.c] && o.c !== JOIN).map((o) => o.c + (marks.get(o.at) ?? "")).join("").normalize("NFC");
}
// newtxmath's math italic names its right triangle uni22B2 and its left
// one uni22B3, so a PDF reads the ▷ it prints as ⊲ and the ◁ as ⊳ (the
// later modality's ▷-Intro and Impl-▷ in Scala Step-by-Step, ▷𝑉 and ◁𝑅
// beside "▷ʷA | ◁ʷA" in a grammar).
const SWAPPED = /NewTXMI|txmi/i;
const TRIANGLES: Record<string, string> = { "⊲": "▷", "⊳": "◁" };
// A rule's name as a reader reads it, for its label: each triangle as
// printed, and each mathematical letter as the letter it is (𝐴𝑃𝐼 is API,
// 𝑀𝑒𝑡ℎ𝑜𝑑 Method, its italic h the Planck constant ℎ, 𝛽-match β-match,
// P-𝜇-I P-μ-I, T-∀-E𝑝 T-∀-Ep), which a label's face has.
// The name itself stays as the text has it, which the paper's citations
// of the rule share.
function printedName(line: Line, token: Token): string {
  const swapped = new Set<string>();
  for (let i = token.start; i < token.end; i += 1) {
    const ref = line.chars[i];
    if (TRIANGLES[line.text[i]] && ref?.run >= 0 && SWAPPED.test(line.runs[ref.run].font)) swapped.add(line.text[i]);
  }
  return [...token.text].map((c) => (swapped.has(c) ? TRIANGLES[c] : /[\u{1D400}-\u{1D7FF}ℎ]/u.test(c) ? c.normalize("NFKC") : c)).join("");
}
// Two lowercase words or more in a stretch of a line: a sentence's, no
// formula's ("such that 𝑣 ∈ 𝑀(𝑟ᵢ′) and … From" before "[T-UpRgn]").
const sentence = (text: string) => (text.match(/(?:^|\s)\p{Ll}{3,}[,.;:]?(?=\s|$)/gu) ?? []).length >= 2;

// A line's token is read once for each way of asking: lines are asked
// again and again, by every label near them.
const tokens = new WeakMap<Line, (Token | null | undefined)[]>();
function tokenOf(line: Line, column = false, titles = false): Token | null {
  let known = tokens.get(line);
  if (!known) tokens.set(line, known = []);
  const way = (column ? 2 : 0) + (titles ? 1 : 0);
  if (known[way] === undefined) known[way] = tokenIn(line, column, titles);
  return known[way];
}
function tokenIn(line: Line, column: boolean, titles: boolean): Token | null {
  const text = glyphsOf(line).split("").map((c, i) => (line.chars[i]?.run >= 0 && EXTENSION.test(line.runs[line.chars[i].run].font) ? " " : c)).join("")
    .replace(new RegExp(`(?<=\\p{L}) (?=[${ACCENT}]\\p{L})`, "gu"), JOIN);
  const found = (match: RegExpExecArray | null, side: Token["side"]): Token | null => {
    if (!match?.groups) return null;
    const { open, close } = match.groups;
    // A colon after a letter ends the label, no part of its name ("Load:"
    // heading its rule; the colon is a connective only among others, "<:").
    const trailing = /[\p{L}\d]:$/u.test(match.groups.token);
    let token = trailing ? match.groups.token.slice(0, -1) : match.groups.token;
    // A word after the name whose letters are all read from a symbol font,
    // off the name's baseline, is a formula's script beside it, not a word
    // of the name: "InvPreAlloc" with the superscript 𝒩 of its premise's
    // invariant (txsys's "N") read after it.
    for (let cut = /\s\S+$/u.exec(token); cut && !open; cut = /\s\S+$/u.exec(token)) {
      const from = match.index + match[0].indexOf(token) + cut.index + 1;
      const word = [...cut[0].slice(1)];
      const letters = word.map((c, i) => ({ c, i: from + word.slice(0, i).join("").length })).filter(({ c }) => /\p{L}/u.test(c));
      const first = line.chars[match.index + match[0].indexOf(token)];
      const base = first?.run >= 0 ? line.runs[first.run].baseline : line.baseline;
      if (!letters.length || !letters.every(({ i }) => line.chars[i]?.run >= 0 && SYMBOLIC.test(line.runs[line.chars[i].run].font)
        && Math.abs(line.runs[line.chars[i].run].baseline - base) > 0.2 * line.size)) break;
      token = token.slice(0, cut.index).trimEnd();
    }
    const colon = match.groups.colon || (trailing ? ":" : undefined);
    // Straight after its last letter the colon closes the word ("Party A:"
    // over a listing), after a bullet it only sets the label off. A period
    // ending a line of one word, letters and hyphens, closes it as a colon
    // does ("BRANCHEXT." over its premises); after a formula's signs it
    // ends a sentence ("∏ q:Q∗."). So does an exponential before a
    // capital, a symbol name ("!W." beside Silq's restated rule).
    if (match.groups.colon === "." && !/^\p{L}[\p{L}\d-]*$/u.test(match.groups.token) && !/^[!?][A-Z]{1,2}$/u.test(match.groups.token)) return null;
    const closed = trailing || (Boolean(match.groups.colon) && /[\p{L}\d]$/u.test(match.groups.token) && match[0].includes(`${match.groups.token}${match.groups.colon}`));
    if (Boolean(open) !== Boolean(close)) return null;
    if (open && close && "[(".indexOf(open) !== "])".indexOf(close)) return null;
    // A mathematical prefix, or a Greek one before a lowercase word, names
    // a rule only in brackets ("(𝑐𝑐 enter)", "(𝛽 as)"); bare, "𝑥 fresh" is
    // a side condition.
    if (!open && new RegExp(`^(?:[${MATH_LOWER}]{1,2} |[${GREEK}] \\p{Ll})`, "u").test(match.groups.token)) return null;
    // A letter in it, unless it opens with a connective (⋍0); not a
    // number or a citation. A capital with two digits, bare, numbers a
    // rule among its siblings (math.h's R10 to R12 after R1 to R9); in
    // square brackets it is a citation's key ("[L19]").
    if ((!/\p{L}/u.test(token) && !new RegExp(`^\\|?[${CONNECTIVE}]`, "u").test(token)) || /^\d+$/.test(token) || (/^[A-Z][A-Za-z]*\d{2,4}[a-z]?$/.test(token) && !(/^[A-Z]\d{2}$/.test(token) && open !== "["))) return null;
    // A preposition opening it makes it a proof step's justification,
    // citing what it names ("By IH", "By 18" in a proof's column of
    // reasons, beside the step each justifies).
    if (/^(?:By|From|Using|Via)\s/u.test(token)) return null;
    // A bare keyword opening a definition's clause or a side condition
    // ("where" under PLE's equation, "otherwise") names nothing.
    if (!open && /^(?:where|otherwise|when|unless|provided)$/u.test(token)) return null;
    const start = match.index + match[0].indexOf(token);
    const font = (i: number) => (line.chars[i]?.run >= 0 ? line.runs[line.chars[i].run].font : "");
    // One opening with a letter whose letters are all mathematical
    // alphanumerics is a formula (𝑒0, 𝜇𝐹); ×𝑇 and 1𝐼 open otherwise. A
    // letter from a symbol font is a glyph the PDF maps wrong, no letter
    // ("𝐴𝑏 F", txsyc's F being ⩴).
    const plain = [...token].map((c, i, all) => (SYMBOLIC.test(font(start + all.slice(0, i).join("").length)) ? " " : c)).join("");
    // In brackets making up its line, one such capital with its number
    // tags a row as its name ("(𝑅1)", "(𝐹 )" heading reductions).
    const tag = side === "whole" && Boolean(open) && new RegExp(`^[${CAP}]\\d{0,2}$`, "u").test(token);
    // In brackets, one hyphened to a connective names a rule after the
    // types it relates, however its letters are set ("(𝜇-<:-𝜇)", a DOT
    // paper's subtyping of recursive types).
    const related = Boolean(open) && new RegExp(`^(?:\\p{L}{1,2}-[${CONNECTIVE}]|[${CONNECTIVE}]{1,2}-\\p{L}{1,2}$)`, "u").test(token);
    // In brackets making up its line, a capitalised word of three letters
    // or more set in math italic is a name as its text face would be
    // ("(𝑀𝑒𝑡ℎ𝑜𝑑)", "(𝐶𝑙𝑎𝑠𝑠)" and "(𝑆𝑒𝑞)" beside an API-protocol paper's
    // rules): a formula's variables are one letter each. In capitals
    // too ("(𝐴𝑃𝐼)" over the others there), where findRules finds it at a
    // bar among such words: elsewhere it tags a goal ("(𝐺𝑂𝐴𝐿)").
    // A modality before an italic capital is a formula (□P); before an
    // upright one, a rule's name (□I).
    if (new RegExp(`^[${MODAL}][A-Z]`, "u").test(token) && [...token].some((c, i) => /[A-Z]/.test(c) && ITALIC.test(font(start + i)))) return null;
    const spelled = side === "whole" && Boolean(open) && /^[A-Z](?:[a-z]{2,}|[A-Z]{2,})$/.test(fold(token));
    // An accent among mathematical letters is a formula's bar or dot over
    // a variable ("𝑃a¯𝐶 𝑄"), no name's.
    if (new RegExp(`[${ACCENT}]`, "u").test(token) && /[\u{1D400}-\u{1D7FF}]/u.test(token)) return null;
    const math = [...plain].map((c, i, all) => (MATH_ITALIC.test(font(start + all.slice(0, i).join("").length)) ? " " : c)).join("");
    if (/^\p{L}/u.test(token) && !tag && !related && !spelled && !/\p{L}/u.test(math.replace(/[\u{1D400}-\u{1D7FF}]/gu, ""))) return null;
    // A TeX symbol font's capital is a calligraphic letter: opening a
    // name before a hyphen, it is the name's (a relational modal logic's
    // 𝓛-WEAKEN, weakening its island context 𝓛).
    if (/\p{L}/u.test(token[0]) && SYMBOLIC.test(font(start)) && !(TEX_SYMBOLS.test(font(start)) && /^[A-Z]-\p{L}/u.test(token))) return null;
    // One or two italic letters with an index is a metavariable (S1, e′),
    // not a name; in brackets too where the index is set as a subscript
    // (a constraint's tag "(ℓ1)").
    const run = (i: number) => (line.chars[i]?.run >= 0 ? line.runs[line.chars[i].run] : null);
    const subscripted = /\d$/.test(token) && [...token].every((c, i) => !/\d/.test(c) || ((r) => r !== null && r.size < line.size - 0.5 && r.baseline > line.baseline + 0.5)(run(start + i)));
    if ((!open || subscripted) && /^\p{L}{1,2}\d*['′]*$/u.test(token) && [...token].every((c, i) => !/\p{L}/u.test(c) || ITALIC.test(font(start + i)))) return null;
    // Italic letters taking up full size again after an index are a
    // product of indexed variables ("LⱼₖLᵢₖ" read as "LjkLik").
    const offsets = [...token].map((c, i, all) => start + all.slice(0, i).join("").length);
    const scripts = offsets.map((at) => ((r) => Boolean(r && (r.sub || r.sup)))(run(at)));
    if (/^\p{L}+$/u.test(token) && offsets.every((at) => ITALIC.test(font(at))) && scripts.some((s, i) => !s && scripts.slice(0, i).some(Boolean))) return null;
    // A mathematical letter in parentheses after an index is an argument:
    // an indexed function applied ("𝟙𝐿(𝜎)", its 𝟙 read as "i"), no case.
    const applied = new RegExp(`\\([\\u{1D400}-\\u{1D7FF}]\\)$`, "u").exec(token);
    if (applied && ((r) => r !== null && r.size < line.size - 0.5)(run(start + applied.index - 1))) return null;
    // One opening with a connective whose letters are all mathematical
    // alphanumerics with no capital among them (⊕𝜎𝑓, ¬𝜑), or all set in
    // an italic face (× 1/fps), is a formula: ×𝑇 and <:eq open otherwise.
    // Its sub- and superscripts aside: "!h_I", a dereference in a proof
    // outline, is a formula.
    if (!related && new RegExp(`^[${CONNECTIVE}]`, "u").test(token)) {
      const letters = [...token.matchAll(/\p{L}/gu)];
      if (letters.length && !/\p{L}/u.test(token.replace(/[\u{1D400}-\u{1D7FF}]/gu, "")) && !new RegExp(`[${CAP}]`, "u").test(token)) return null;
      const base = letters.filter((m) => !((r) => r && (r.sub || r.sup))(run(start + m.index!)));
      if (base.length && base.every((m) => /[a-z]/.test(m[0]) && ITALIC.test(font(start + m.index!)))) return null;
      // ... or all in a math italic face, a variable among them full size
      // and a capital only as an index ("∀t_F : PCM" over a ghost move's
      // bar): ∧I and →E set their capital full size, <:_S has no variable.
      const indexed = (m: RegExpExecArray) => ((r) => Boolean(r && (r.sub || r.sup || r.size < line.size - 0.5)))(run(start + m.index!));
      if (letters.length && letters.every((m) => MATH_ITALIC.test(font(start + m.index!)) && (!/\p{Lu}/u.test(m[0]) || indexed(m))) && letters.some((m) => /\p{Ll}/u.test(m[0]) && !indexed(m))) return null;
    }
    // A lowercase roman numeral in brackets numbers an item of a list
    // ("(ii)" among "(i)" and "(iii)" over a proof's cases), no name.
    if (open && /^(?:i{1,3}|iv|vi{0,3}|ix)$/.test(token)) return null;
    // A word with its argument in brackets hard by it, the argument a
    // variable or a lowercase word, is a predicate applied, a premise or a
    // term ("CurTh(j)", "is_mask(mask)", "Transition-system(π6)"): a tag
    // naming a rule's case is an upright capital or numeral ("Choice(L)").
    const argument = /(?<=[\p{L}\d_])\((?<args>[^()\s]+)\)$/u.exec(token);
    if (argument && /\p{L}/u.test(argument.groups!.args) && !argument.groups!.args.split("").some((c, i) => /[A-Z]/.test(c) && !ITALIC.test(font(start + argument.index + 1 + i)))) return null;
    return { text: accented(line, start, token), bracketed: Boolean(open), square: open === "[", colon: Boolean(colon), closed, side, start, end: start + token.length };
  };
  // A whole line of capitalised words is a title's only (Set 𝑈 is a
  // grammar's type former, not a name spaced from its capital).
  const whole = found(WHOLE.exec(text), "whole") ?? (titles ? ((t) => (t && shapeOf(t.text) === "title" ? t : null))(found(TITLED.exec(text), "whole")) : null);
  if (whole) return whole;
  const headMatch = HEAD.exec(text);
  const head = found(headMatch, "head");
  // In a column of bracketed labels heading rows, a long one may stand
  // closer to its row: "(perform)" as its row's text aligns with the rest.
  const apart = column && head?.bracketed ? 0.25 : APART;
  // A name a wide blank before a colon and a formula declares a law's
  // type, the blank aligning its colon with the longer names' under it
  // ("∗-swap   : ∀[ (𝑃 ∗ 𝑄) ⇒ (𝑄 ∗ 𝑃) ]" over "∗-assocᵣ : …"): it is no
  // wider than the one after the colon where the listing spaces evenly.
  const colonAt = headMatch ? headMatch.index + headMatch[0].length + text.slice(headMatch.index + headMatch[0].length).search(/\S/u) : -1;
  const declared = Boolean(headMatch) && text[colonAt] === ":" && /\s/u.test(text[colonAt + 1] ?? "")
    && blankAfter(line, headMatch!.index + headMatch![0].trimEnd().length) > 2 * blankAfter(line, colonAt + 1);
  if (head && headMatch && !declared && (head.colon || blankAfter(line, headMatch.index + headMatch[0].trimEnd().length) >= apart * line.size)) return head;
  // A hyphenated name heading a judgment, its turnstile a thin blank after
  // it in a symbol font, labels an axiom set bare as mathpar sets a rule
  // with no premise beside it (a visualization synthesizer's "Base-Ref ⊢
  // {𝜈 : 𝜏 | 𝜙} <: 𝜏" and Table-Width): no context is named so. Words
  // joined by an underscore are a predicate's name ("has_state(𝜎) ⊢ wp …"
  // stating a theorem, "heap_ctx ⊢ □heap_ctx").
  if (head && headMatch && !head.bracketed && /^[\p{L}\d]+(?:[-‐‑–][\p{L}\d]+)+$/u.test(head.text)) {
    const after = headMatch.index + headMatch[0].trimEnd().length;
    const turnstile = after + (/^\s*/u.exec(text.slice(after))?.[0].length ?? 0);
    if (/[⊢⊨]/u.test(text[turnstile] ?? "") && line.chars[turnstile]?.run >= 0 && SYMBOLIC.test(line.runs[line.chars[turnstile].run].font) && blankAfter(line, after) >= 0.2 * line.size) return head;
  }
  // A hyphenated name with a note on it in parentheses making up the rest
  // of the line, words set in the name's face, labels as the name alone
  // does ("HOARE-BIND (INADMISSIBLE IN PRESENCE OF CONTINUATIONS)" over its
  // rule); one word there is a gloss ("list-concat (append)" on a plot's
  // axis), a section a pointer ("One-shot (§2.2)" heading a diagram's box).
  const noted = head && headMatch && !head.bracketed && /^\s*\(\p{L}+(?:\s+\p{L}+)+\)\s*$/u.test(text.slice(headMatch.index + headMatch[0].length))
    && HYPHEN.test(fold(head.text)) && faceOf(line, { start: headMatch.index + headMatch[0].length, end: text.length }) === faceOf(line, head);
  if (head && noted) return { ...head, side: "whole" };
  let tailMatch = TAIL.exec(text);
  let tail = found(tailMatch, "tail");
  // A formula's last letter may read with a bracketed name after it as a
  // name with its tag ("𝜏 (Tvar)" ending "Γ, 𝑣 : 𝜏 ⊢ 𝑣 : 𝜏 (Tvar)"): no
  // name, a mathematical letter opening it: the bracketed one alone is
  // the label, after a formula (not a sentence citing it).
  const tag = tailMatch ? text.lastIndexOf(" (") : -1;
  if ((!tail || /^[\u{1D400}-\u{1D7FF}] \(/u.test(tail.text)) && tailMatch && tag > tailMatch.index && !sentence(text.slice(0, tag))) { tailMatch = TAIL.exec(" ".repeat(tag) + text.slice(tag)); tail = found(tailMatch, "tail"); }
  // A bracketed label at a smaller size may run into the formula it ends,
  // no blank read between ("𝑇₁(∧₁-<:)", its size setting it apart below).
  const hard = /[[(][^()[\]\s]+[)\]]\s*$/u.exec(text);
  if (!tail && hard && hard.index > 0 && /\S/u.test(text[hard.index - 1])) { tailMatch = TAIL.exec(" ".repeat(hard.index) + text.slice(hard.index)); tail = found(tailMatch, "tail"); }
  // A label in brackets set at another size than the formula it ends, on
  // its baseline, is set apart by its size ("[E-App]" in 7pt small
  // capitals after Nested Refinements' 9pt reduction, "(E-Null)" at 10pt
  // after its 9pt judgment): a thin blank will do. After a line's length
  // of running text it is a citation in small capitals ("From [T-UpRgn]");
  // after a longer formula, a relation in it and no two words of prose,
  // it ends that formula all the same (a DOT paper's "(Distr-∧-∨-<:)").
  const from = tailMatch ? tailMatch.index + tailMatch[0].length - tailMatch[0].trimStart().length : 0;
  const sized = (i: number) => (line.chars[i]?.run >= 0 ? line.runs[line.chars[i].run] : null);
  const before = line.text.slice(0, from);
  // Small capitals faked from two sizes of a text face's capitals set it
  // apart as well ("(TYINT)", its Y and NT smaller, after Terra's
  // "P Γ ⊢ cInt : Int").
  const faked = (at: number) => Boolean(tail && /^\p{Lu}+$/u.test(tail.text) && sized(at) && Math.abs(sized(at)!.baseline - line.baseline) <= 0.5
    && new Set([...tail.text].map((_, i) => Math.round((sized(tail.start + i)?.size ?? 0) * 2))).size === 2 && !MONO.test(sized(at)!.font) && !SYMBOLIC.test(sized(at)!.font));
  const resized = Boolean(tail?.bracketed && (before.trim().length < 40 || (RELATION.test(before) && (before.match(/(?<!\p{L})[a-z]{2,}(?!\p{L})/gu) ?? []).length < 2) || (!sentence(before) && RELATION.test(relational(line).text.slice(0, from)))) && sized(from)
    && ((Math.abs(sized(from)!.size - line.size) >= 0.5 && Math.abs(sized(from)!.baseline - line.baseline) <= 0.5) || faked(from)));
  // So is a name in capitals throughout ending a formula set in the math
  // fonts, in an upright text face of its own: a bar-less axiom's label
  // a thin space after its triple ("C ⊢ {True} i ⇛ v {x. x = v} RET" in
  // small capitals, CaReSL's Ret and SFork). The formula is whole before
  // it: after a relation or an operator the capitals are its operand
  // ("mode(𝑎) = NA", "C11 → IMM").
  const math = (i: number) => (line.chars[i]?.run >= 0 ? ((f) => SYMBOLIC.test(f) || /cmmi|cmr\d|cmex|lmmi|lmr/i.test(f))(line.runs[line.chars[i].run].font) : false);
  const last = line.text.slice(0, from).trimEnd().length - 1;
  const faced = Boolean(tail && !tail.bracketed && capitals(tail.text) && /\p{Lu}{2}/u.test(tail.text) && line.text.slice(0, from).trim().length < 60
    && RELATION.test(relational(line).text.slice(0, from)) && math(last) && /[\p{L}\d)\]}⟩⟧|′']/u.test(relational(line).text[last] ?? "")
    && ![...tail.text].some((c, i) => math(from + i) || ITALIC.test(sized(from + i)?.font ?? "")));
  if (tail && tailMatch && blankBefore(line, from) >= (column ? 0.25 : resized || faced ? 0.2 : APART) * line.size) return tail;
  return null;
}

// A bracketed phrase making up its line ("(Sequential composition)"):
// a label only in a column of labels set alike (rule.shape.phrase). At
// a bar, words in any case, a colon after the first, or a name spaced
// round its hyphen ("(MEMORY: NEW)", "(call parameter)",
// "(Transform − single)").
function phraseOf(line: Line, bar = false): Token | null {
  const match = /^\s*\((?<token>[^()]+)\)\s*$/u.exec(line.text);
  if (!match?.groups || !(PHRASE.test(match.groups.token) || (bar && (BAR_PHRASE.test(match.groups.token) || /\s/u.test(match.groups.token) && HYPHEN.test(fold(match.groups.token)))))) return null;
  const start = line.text.indexOf(match.groups.token);
  return { text: match.groups.token, bracketed: true, square: false, colon: false, side: "whole", start, end: start + match.groups.token.length };
}

// A name as its short shape is judged: a letter read from a symbol font
// is a glyph, ⋆ here (⅋ and & reach the text layer as stmary's "O" and
// "N"), and mathematical letters fold to the plain ones.
function notation(line: Line, token: Token): string {
  return fold([...token.text].map((c, i, all) => {
    const ref = line.chars[token.start + all.slice(0, i).join("").length];
    return /\p{L}/u.test(c) && ref?.run >= 0 && SYMBOLIC.test(line.runs[ref.run].font) ? "⋆" : c;
  }).join(""));
}

// A line that is a short name alone, bracketed or not: connectives, signs,
// digits and Greek letters ("⊗", "!", "1⊥", ":π1", "|⊗", "(β→)", "(𝛽1)"),
// or one upright letter or digit (rule.shape.short). A lone letter or
// digit in brackets tags an item or an equation ("(a)", "(1)"); an
// italic Latin letter makes it a formula ("?A", "x⊥"), unless in brackets
// with a sign, as a column of labels sets it ("(𝑐𝑐→)"). In a column of
// labels heading rows, one in brackets may head its own line, a blank
// apart ("(𝜂×) match 𝑉 as …").
const SHORT_LINE = /^\s*(?:(?<open>[[(])\s*)?(?<token>[^\s[\]()]{1,4})(?:\s*(?<close>[\])]))?\s*$/u;
const SHORT_HEAD = /^\s*(?<open>[[(])\s*(?<token>[^\s[\]()]{1,4})\s*(?<close>[\])])(?=\s)/u;
function shortOf(line: Line, column = false, tags = false): Token | null {
  const text = line.text.split("").map((c, i) => (line.chars[i]?.run >= 0 && EXTENSION.test(line.runs[line.chars[i].run].font) ? " " : c)).join("");
  const head = column ? SHORT_HEAD.exec(text) : null;
  const match = SHORT_LINE.exec(text) ?? (head && blankAfter(line, head[0].length) >= 0.25 * line.size ? head : null);
  if (!match?.groups) return null;
  const { open, close, token: name } = match.groups;
  if (Boolean(open) !== Boolean(close) || (open && "[(".indexOf(open) !== "])".indexOf(close))) return null;
  const start = match.index + match[0].indexOf(name);
  const token: Token = { text: name, bracketed: Boolean(open), square: open === "[", colon: false, side: match === head ? "head" : "whole", start, end: start + name.length };
  const glyphs = notation(line, token);
  if (!SHORT.test(glyphs) || (open && !tags && /^[A-Za-z\d]$/.test(glyphs))) return null;
  const font = (i: number) => (line.chars[i]?.run >= 0 ? line.runs[line.chars[i].run].font : "");
  const italic = [...name].some((c, i, all) => /[A-Za-z]/.test(fold(c)) && ((f) => !SYMBOLIC.test(f) && (/[\u{1D400}-\u{1D7FF}]/u.test(c) || ITALIC.test(f)))(font(start + all.slice(0, i).join("").length)));
  if (italic && !(open && /[^A-Za-z\d]/.test(glyphs))) return null;
  // A connective before a mathematical lowercase letter is a formula, as
  // tokenOf reads it ("¬𝜑" over a diagram's edge).
  if (new RegExp(`^[${CONNECTIVE}¬]+[\\u{1D44E}-\\u{1D467}\\u{1D6FC}-\\u{1D71B}]`, "u").test(name)) return null;
  return token;
}

// ------------------------------------------------------------ pass 2: setting

interface Setting {
  category: Category | "cell" | "group" | "comment" | "clause" | "none";
  bar: Drawn | null;
  row: Line[]; // the lines level with the label, in its column
  side: "left" | "right" | "over"; // where the label stands to its rule
  other?: Setting; // beside a bar on either side: the setting on the other side
  derived?: boolean; // the bar is a step of a derivation, not a rule's definition
  step?: Drawn | null; // the wider bar under it the conclusion leads into: a step, unless that bar has a label
  perched?: boolean; // raised onto the last premise's line at the bar's end, not level with the bar
  quantified?: boolean; // at the margin of a row opening with a quantifier: a lemma, unless among rules set so
  ended?: boolean; // on a line of its own under its formula's end: the rule's last line
  tabled?: boolean; // ending its formula's row in a ruled table of axioms: the rule is that row alone
}

const tolerance = (a: { size: number }, b: { size: number }) => TOUCH * Math.min(a.size, b.size);
const level = (a: Line, b: Line) => a.top <= b.bottom + tolerance(a, b) && b.top <= a.bottom + tolerance(a, b);
// Level as lines of a size are: a tall delimiter touches only what its
// ends reach, not a text's size further (Hb-Pop's ⟨ under Hb-Push's).
const levelBy = (a: Line, b: Line, size: number) => a.top <= b.bottom + TOUCH * size && b.top <= a.bottom + TOUCH * size;
// Sharing most of its height with the label: on its row, not the line
// under it that merely touches.
// A delimiter stretched over a stack of lines (a spec's tall braces)
// stands on no row.
const STRETCHED = /^[(){}[\]⟨⟩⟪⟫|‖⌈⌉⌊⌋\s]+$/u;
const onRow = (a: Line, b: Line) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) >= 0.5 * Math.min(a.size, b.size)
  && !(STRETCHED.test(a.text) && a.size > 1.5 * b.size) && !(STRETCHED.test(b.text) && b.size > 1.5 * a.size);

// Two lines are in one column: on a two-column page, on the same side of
// the middle.
// Whether a page's text runs in two columns: judged so by the layout, with
// no line of running text across the middle (a one-column page is judged
// two-column when a figure on it sets things side by side). A caption
// across the middle is a figure's as wide as the page, read in one column
// (Silq's rules drawn across the page) unless a rule drawn down its middle
// parts it in two (Figure 4 of Aiken's dynamic hierarchical data
// partitioning, typing on the left and evaluation on the right).
const columns = new WeakMap<Page, boolean>();
function twoColumn(page: Page): boolean {
  let two = columns.get(page);
  if (two === undefined) {
    const middle = page.width / 2;
    const crosses = (x0: number, x1: number) => x0 < middle - 0.1 * page.width && x1 > middle + 0.1 * page.width;
    const captions = page.lines.filter((l) => !l.furniture && CAPTION.test(l.text) && l.text.length >= 40 && crosses(l.x0, l.x1));
    // Nor where nothing but the caption crosses the middle at all: the
    // figure over it sets its rules in two columns (sdnracer's Figure 2,
    // SWITCHDATAPLANE to DATAPLANE on the left, CONTROLPLANETO to TIME2 on
    // the right).
    const parted = !page.lines.some((l) => !l.furniture && !captions.includes(l) && l.x0 < middle - 0.01 * page.width && l.x1 > middle + 0.01 * page.width);
    two = page.twoColumn && !page.lines.some((l) => !l.furniture && !captions.includes(l) && l.text.length >= 40 && crosses(l.x0, l.x1))
      && (captions.length === 0 || parted || page.drawn.some((d) => upright(d) && Math.abs(d.x - middle) <= 0.1 * page.width && d.h >= 0.1 * page.height));
    columns.set(page, two);
  }
  return two;
}

function sameColumn(page: Page, a: Line, b: Line): boolean {
  if (!twoColumn(page)) return true;
  const middle = page.width / 2;
  const gutter = 0.02 * page.width;
  const left = (l: Line) => l.x1 <= middle + gutter;
  const right = (l: Line) => l.x0 >= middle - gutter;
  return !((left(a) && right(b)) || (right(a) && left(b)));
}

// The lines a rule may be made of: not furniture, not the label, near the
// label's size (a page whose broken font reads as 120pt does not reach
// into a rule). A big operator is no broken font: a line whose large runs
// hold no letter is sized by its lettered ones (multris' ⁎ over its
// range "𝑖 ↦ p ∈ p⃗"); a big brace's pieces are no letters ("Û" for ⋀).
// So is a big operator set alone with its limits under or over it
// (PROTO-ALLOC's ∗ over "i ↦ p ∈ p⃗"); one bare, or with only a big
// bracket's pieces beside it, stands as tall as its size, lines over and
// under.
// Where a line's letters and figures reach up to: an accent set over them
// (the dots of Terra's "ė") may reach the layout as a run of its own,
// raising the line's top.
const inked = (l: Line) => ((runs) => (runs.length ? Math.max(l.top, Math.min(...runs.map((r) => r.baseline - 0.8 * r.size))) : l.top))(l.runs.filter((r) => /[\p{L}\d]/u.test(r.text)));
const lettered = (l: Line) => ((runs) => (runs.length ? Math.max(...runs.map((r) => r.size)) : l.size))(l.runs.filter((r) => /\p{L}/u.test(r.text) && !EXTENSION.test(r.font)));
function limited(l: Line): boolean {
  const op = l.runs.filter((r) => !r.sub && !r.sup);
  return BIG_OPERATOR.test(op.map((r) => r.text).join("")) && l.runs.some((r) => (r.sub || r.sup) && op.some((o) => r.x < o.x + o.width && r.x + r.width > o.x));
}
// Nor is a number in the page's margin, clear of the text: a
// submission's line numbers ("1823" level with REG-FRAG-1).
const ruleLines = (page: Page, label: Line, type: Type) => page.lines.filter((l) => !l.furniture && l !== label && /[^\s\p{C}]/u.test(l.text) && (l.size <= 2 * label.size || lettered(l) <= 2 * label.size || limited(l))
  && !(/^\s*\d+\s*$/.test(l.text) && (l.x1 < type.text.x0 - 1 || l.x0 > type.text.x1 + 1)));

// What a line level with a bracketed word says when the word comments a
// grammar production: the production itself, or a "|" alternative under
// one within a few lines at the production's own indent ("| f" in "H | f"
// is a heap).
// A "|" inside brackets after ":=" is no alternative ("[𝑥 := do𝐺 [𝜌|Γ]]"
// in a machine's transition), nor one inside a set's braces with the "≔"
// or ":=" ("{𝑥 ≔ 𝑘 𝑑 | 𝑥 ≔ 𝑑 ∈ 𝑑}" ending LET-ATTR-ATTR's reduction; "Good :=
// {β | …}" is an algorithm's assignment all the same), nor is a ":="
// inside brackets a sign, a "|" past them notwithstanding (a
// substitution's "𝜎 [𝑎 := 𝜏] | 𝜖"). The alternatives may be parted by a
// "∣" as well ("Token T := C+ ∣ [¬C]+").
const SIGNED = /⩴|::=|∷=|∶∶=|(?<!\{[^{}]*):=[^|∣]*[|∣]/u;
const grammars = new Map<string, boolean>();
const GRAMMAR = {
  test: (text: string) => {
    let grammar = grammars.get(text);
    if (grammar === undefined) {
      if (grammars.size >= 100_000) grammars.clear();
      grammars.set(text, grammar = SIGNED.test(unbracketed(text.replace(/\{[^{}]*(?::=|≔)[^{}]*\}/gu, "{}"))));
    }
    return grammar;
  },
};
function unbracketed(text: string): string {
  for (let prev = ""; prev !== text;) { prev = text; text = text.replace(/\[[^[\]]*\]|\([^()]*\)/gu, " "); }
  return text;
}
const SIGN = /^\s*(?:⩴|::=|∷=|∶∶=|:=)\s*$/u;
// Whether a line is a production is asked of the lines round it, and of
// theirs in turn: each line's answer at each depth is kept, or a grammar's
// stack of alternatives is asked over and over (poplmark's).
const productions = new WeakMap<Page, Map<Line, boolean[]>>();
function production(line: Line, page: Page, type: Type, depth = 0): boolean {
  let lines = productions.get(page);
  if (!lines) productions.set(page, lines = new Map());
  let known = lines.get(line);
  if (!known) lines.set(line, known = []);
  if (known[depth] === undefined) known[depth] = productionIn(line, page, type, depth);
  return known[depth];
}
function productionIn(line: Line, page: Page, type: Type, depth: number): boolean {
  if (GRAMMAR.test(line.text) || signColumn(line, page, type)) return true;
  // A grammar may set a spaced colon for its sign, the "|" of its
  // alternatives hung under the colon, its categories stacked line by line
  // ("Definitions 𝐷 : […]" over "Expressions 𝑒 : 𝑖" over "| 𝑒 [𝑒]").
  const colon = colonAt(line);
  if (colon !== null && depth <= 12) {
    const next = (l: Line) => l !== line && l.top > line.top + 1 && l.top <= line.bottom + type.leading;
    if (page.lines.some((l) => next(l) && /^\s*\|/.test(l.text) && Math.abs(l.x0 - colon) <= line.size)) return true;
    if (page.lines.some((l) => next(l) && colonAt(l) !== null && production(l, page, type, depth + 1))) return true;
  }
  // A grammar's sign may be set as a line of its own, the signs stacked
  // in a column and the "|" of the alternatives hung under the last
  // ("Parser 𝑃" beside ":=" over ":=" over "|").
  if (SIGN.test(line.text) && depth <= 12) {
    const under = (l: Line) => l !== line && l.top > line.top + 1 && l.top <= line.bottom + type.leading && Math.abs(l.x0 - line.x0) <= line.size;
    if (page.lines.some((l) => under(l) && (/^\s*\|\s*$/.test(l.text) || (SIGN.test(l.text) && production(l, page, type, depth + 1))))) return true;
  }
  if (!/^\s*[|∣]/.test(line.text) || depth > 12) return false;
  const over = (l: Line) => Math.abs(l.x0 - line.x0) <= 4 * line.size && l.top < line.top && l.top >= line.top - 1.5 * type.leading;
  return page.lines.some((l) => over(l) && (GRAMMAR.test(l.text) || production(l, page, type, depth + 1)))
    || page.lines.some((l) => GRAMMAR.test(l.text) && Math.abs(l.x0 - line.x0) <= 4 * line.size && l.top < line.top && l.top >= line.top - 4 * type.leading);
}

// The sign a grammar defines its categories by, opening a line's right
// side: after nothing, or after the category's name alone ("Program P" set
// apart from ":= e+", "Update U :=", "Application 𝐴 → map(𝐴, 𝜆𝑉.𝐴) | …").
// An arrow is BNF's sign ("Prog 𝑃 → 𝑆 | 𝑃; 𝑆"), a "def=" or "≜" a
// definition's, set in the same column as a grammar's ("List X def= {…}"
// over "v ∈ Val ::= w | l̂").
const SIGNS = /::=|⩴|∷=|∶∶=|:=|def=|≜|≝/u;
const PRODUCES = /→|⟶/u;
function signAt(line: Line): { x: number; kind: "defines" | "produces"; at: number; end: number } | null {
  for (const [kind, re] of [["defines", SIGNS], ["produces", PRODUCES]] as const) {
    const m = re.exec(line.text);
    if (!m || !/^[\p{L}\p{N}\s.'′-]*$/u.test(line.text.slice(0, m.index))) continue;
    const x = edgesOf(line, m.index)?.[0];
    if (x !== undefined) return { x, kind, at: m.index, end: m.index + m[0].length };
  }
  return null;
}
// Alternatives parted by a "|" or "∣" standing apart, not inside brackets
// ("{ (x₀, …) | n ∈ N }" is a set).
const alternatives = (text: string) => /(?:^|\s)[|∣]|[|∣](?:\s|$)/u.test(text.replace(/\{[^{}]*\}|\([^()]*\)|\[[^[\]]*\]|⟨[^⟨⟩]*⟩/gu, " "));
// A grammar's signs stand in a column, one to a category, each within a
// leading or so of the next (a category's alternatives may run on to a
// line of their own between), their right sides holding alternatives, on
// the sign's line, on its row or hung under it ("Program P  := e+" over
// "Expression e  := v | c | nil" over "| letρ v : τ = e in e′"; "Query Q
// := Πa+(Q) | σϕ(Q) | J", its sign apart from both). Two signs so, with
// alternatives among them, make each line a production: a reduction's
// arrows stack too, but after a term, and with no alternatives.
function signColumn(line: Line, page: Page, type: Type): boolean {
  const own = signAt(line);
  if (!own) return false;
  const column = page.lines.flatMap((l) => {
    const s = l.furniture || !sameColumn(page, l, line) ? null : signAt(l);
    return s && s.kind === own.kind && Math.abs(s.x - own.x) <= line.size ? [{ l, s }] : [];
  }).sort((a, b) => a.l.top - b.l.top);
  const i = column.findIndex((c) => c.l === line);
  if (i < 0) return false;
  let from = i, to = i;
  while (from > 0 && column[from].l.top - column[from - 1].l.bottom <= 1.5 * type.leading) from -= 1;
  while (to < column.length - 1 && column[to + 1].l.top - column[to].l.bottom <= 1.5 * type.leading) to += 1;
  if (to === from) return false;
  const signs = column.slice(from, to + 1);
  // A category's name stands before a sign, on its line or its row: a
  // worked reduction's arrows open lines with nothing to their left
  // ("→ νr.({read r >>= …} | ⟨0⟩r)" by "(READIO)").
  const named = (t: string) => /\p{L}/u.test(t) && /^[\p{L}\p{N}\s.'′-]+$/u.test(t);
  if (!signs.some(({ l, s }) => named(l.text.slice(0, s.at)) || page.lines.some((o) => o !== l && !o.furniture && onRow(o, l) && o.x1 <= s.x + 1 && s.x - o.x1 <= 4 * l.size && named(o.text)))) return false;
  const top = signs[0].l.top, bottom = signs[signs.length - 1].l.bottom;
  // A grammar may list a category's alternatives as productions of their
  // own, each repeating the category ("Property → x" over "Property → y").
  const category = (c: (typeof signs)[number]) => c.l.text.slice(0, c.s.at).replace(/\s/g, "");
  if (/^\p{L}{2,}$/u.test(category(signs[0])) && signs.every((c) => category(c) === category(signs[0]))) return true;
  return signs.some(({ l, s }) => alternatives(l.text.slice(s.end)))
    || page.lines.some((o) => !o.furniture && o.x0 >= own.x && sameColumn(page, o, line) && !signs.some((c) => c.l === o)
      && (signs.some((c) => onRow(o, c.l)) || (/^\s*[|∣]/u.test(o.text) && o.top > top && o.top <= bottom + 1.5 * type.leading)) && alternatives(o.text));
}

// Where a line's first colon standing apart (" : ") sits.
function colonAt(line: Line): number | null {
  const i = line.text.search(/\s:\s/);
  const c = i < 0 ? undefined : line.chars[i + 1];
  if (!c || c.run < 0) return null;
  const run = line.runs[c.run];
  return run.x + (run.width * c.at) / Math.max(1, run.text.length);
}

// The edges of the text column a line is in: the furthest lines of
// running text over or under it reach.
// A caption across a two-column page is neither column's (sdnracer's
// Figure 2 under two columns of rules).
function columnSpan(page: Page, line: Line): [number, number] | null {
  const across = (l: Line) => twoColumn(page) && l.x0 < page.width / 2 - 0.02 * page.width && l.x1 > page.width / 2 + 0.02 * page.width;
  const text = page.lines.filter((l) => !l.furniture && l.text.length >= 40 && sameColumn(page, l, line) && !across(l));
  return text.length ? [Math.min(...text.map((l) => l.x0)), Math.max(...text.map((l) => l.x1))] : null;
}
const columnRight = (page: Page, line: Line) => columnSpan(page, line)?.[1] ?? null;

// A stroke drawn across or down the page: a path, or the thin image some
// TeX engines paint a rule as.
const across = (d: Drawn) => d.h <= 1.5 && d.w > d.h;
// A line set into a rule, a stroke touching it on both sides at its
// middle, heads a group of rules ("——— Structural rules ———").
const setInto = (page: Page, l: Line) => {
  const level = (x: number) => drawnAt(page.drawn, x - TOUCH * l.size, x + TOUCH * l.size, l.top, l.bottom).filter((d) => across(d) && d.y > l.top && d.y < l.bottom);
  return level(l.x0).some((d) => Math.abs(d.x + d.w - l.x0) <= TOUCH * l.size) && level(l.x1).some((d) => Math.abs(d.x - l.x1) <= TOUCH * l.size);
};
const upright = (d: Drawn) => d.w < 1.5 && d.h > d.w;

// Whether a stroke is framed is asked once.
const framings = new WeakMap<Drawn[], Map<Drawn, boolean>>();

// A horizontal line with a vertical one standing at either end, or as
// wide as a rectangle drawn round it: the edge of a box drawn round a
// judgement form or a diagram's cell, not a rule's bar. One with a small
// mark at an end is an arrow.
function framed(page: Page, d: Drawn): boolean {
  let known = framings.get(page.drawn);
  if (!known) framings.set(page.drawn, known = new Map());
  let framed = known.get(d);
  if (framed === undefined) known.set(d, framed = edged(page, d));
  return framed;
}
function edged(page: Page, d: Drawn): boolean {
  const ends = (v: Drawn) => Math.abs(v.x - d.x) <= 1 || Math.abs(v.x + v.w - d.x - d.w) <= 1;
  const through = (v: Drawn) => v.y <= d.y + 1 && v.y + v.h >= d.y - 1;
  return drawnAt(page.drawn, d.x - 2, d.x + d.w + 2, d.y - 1, d.y + 1).some((v) => v !== d && through(v)
    && ((upright(v) && v.h >= 3 && ends(v))
      || (v.w > 1.5 && v.h > 1.5 && Math.abs(v.x - d.x) <= 1.5 && Math.abs(v.x + v.w - d.x - d.w) <= 1.5)
      // Laid along a box's top or bottom edge within its span: a plot's
      // flat series on its axis (a memory curve at its floor over "iterations").
      || (v.w > 1.5 && v.h > 1.5 && (Math.abs(v.y - d.y) <= 0.5 || Math.abs(v.y + v.h - d.y) <= 0.5) && v.x <= d.x + 0.5 && v.x + v.w >= d.x + d.w - 0.5)
      || (v.w > 1.5 && v.w <= 8 && v.h > 1.5 && v.h <= 8 && [d.x, d.x + d.w].some((end) => end >= v.x - 2 && end <= v.x + v.w + 2))));
}

// A line drawn just under a line of text, from its first letter or to its
// last: an underline, not a bar (a premise stands clear of its bar).
// An overline with its index at its end ("‾Σ ⊢ τ‾ⁱ", a premise repeated
// over i): no bar.
const overlinings = new WeakMap<Page, Map<Drawn, boolean>>();
function overline(page: Page, d: Drawn, type: Type): boolean {
  return remembered(overlinings, page, d, () => overlining(page, d, type));
}
function overlining(page: Page, d: Drawn, type: Type): boolean {
  return page.lines.some((l) => !l.furniture && l.runs.some((r) => r.size <= 0.8 * type.bodySize && /^[\p{L}\p{N}]$/u.test(r.text.trim())
    && r.x >= d.x + d.w - 2 && r.x <= d.x + d.w + 3 && r.baseline <= d.y + 0.6 * r.size && r.baseline >= d.y - 1.5 * r.size));
}

// A sub- or superscript: a line set smaller than a line it sits on the
// row of, beside or around it ("ᵢ" by "Δ"); a derivation
// set small throughout (staging's) has no larger line beside its
// judgments.
function script(page: Page, l: Line): boolean {
  return page.lines.some((o) => o !== l && !o.furniture && o.size >= 1.25 * l.size && level(o, l) && o.x0 <= l.x1 + o.size && o.x1 >= l.x0 - o.size);
}

// An index or a limit the layout set as a line of its own: a line set
// smaller than one it hangs from, hard under or over it within its span
// and in from its start, reaching into its height ("NOM" under the arrow
// of "δ ⇝ δ[…]"; a label over its premise stands clear of it, from its
// start), or level with it, from within it or glued to its end, its
// baseline within the larger line's height ("local_data" of
// "c_local_data"); a label set hard over its axiom, flush with it, only
// touches its top ("INV-ALLOC" over "I ⇛ [I]ⁱ"). A big operator is
// sized by its letters, its limits, not its glyph ("∗ⁿ" before a row it
// opens). An index set at full size is lowered and glued to its lone
// letter, no blank between ("non-terminating" after the "p" of
// "p_non-terminating ≥ 1 − c").
function hanging(page: Page, l: Line): boolean {
  // An index is set at least 0.4 of its line's size: a line read as far
  // larger is a broken font's (the Awkward Squad's at 120pt).
  // It hangs from a term: a bracket set larger round a label is no term
  // ("(" before RA-CORE-ID in its parentheses).
  const larger = (o: Line) => /[\p{L}\d]/u.test(o.text) && lettered(o) >= 1.25 * l.size && lettered(o) <= 2.5 * l.size;
  // A line with a formula of its own on its row heads that row, tucked
  // under the row over it (RA-CORE-ID left of "∀𝑎. |𝑎| ∈ M ⇒ …", hard under
  // RA-COMM's "∀𝑎, 𝑏. 𝑎 · 𝑏 = 𝑏 · 𝑎"): no index of that row.
  const rowed = (o: Line) => page.lines.some((r) => r !== l && r !== o && !r.furniture && larger(r) && onRow(r, l) && RELATION.test(r.text));
  return page.lines.some((o) => o !== l && !o.furniture && /[^\s\p{C}]/u.test(o.text)
    && ((larger(o) && l.x0 >= o.x0 + 0.5 * o.size && l.x1 <= o.x1 && !rowed(o)
        && ((l.top >= o.bottom - 0.5 * o.size && l.top < o.bottom) || (l.bottom <= o.top + 0.5 * o.size && l.bottom > o.top)))
      || (larger(o) && level(o, l) && l.baseline > o.top + 0.3 * o.size && l.baseline < o.bottom + 0.2 * o.size && l.x0 >= o.x0 && l.x0 <= o.x1 + 0.1 * o.size)
      || (level(o, l) && l.baseline - o.baseline >= 0.15 * l.size && o.x1 <= l.x0 + 0.5 && l.x0 - o.x1 <= 0.1 * l.size && /^\s*\p{L}\s*$/u.test(o.text))));
}

// Text reaching up to a stroke from under it, or another
// stroke just under it, is what it overlines (TCInst's "‾Γ ⊢ τ′ₖ : κₖ‾",
// PRODORSUM's; a box's edge under it is a boxed tag's, "9d" in a
// conclusion): a conclusion stands clear of its bar, its baseline a
// full size under it however tight its box (a compact derivation's
// "• ⊢¹ λx. x ⇒ a → a"); a subscript's overline hugs it all the same
// ("‾Δᵢ‾"), a stroke about as wide as it. An accent alone (T⃗'s arrow,
// set as "#»" under sequent's Case bar) is overlined by nothing, nor is
// a big bracket's top piece, which reaches the text as a letter ("h"
// and "i" for the tall [ ] round CISL's pre- and postconditions): a line
// reaches under the stroke by its letters, such a piece aside (PARER's
// label run into the bracket's piece at the bar's end).
// Asked of a stroke by every label near it: each page's answers are kept.
function remembered(answers: WeakMap<Page, Map<Drawn, boolean>>, page: Page, d: Drawn, answer: () => boolean): boolean {
  let known = answers.get(page);
  if (!known) answers.set(page, known = new Map());
  let it = known.get(d);
  if (it === undefined) known.set(d, it = answer());
  return it;
}
const huggings = new WeakMap<Page, Map<Drawn, boolean>>();
function hugs(page: Page, d: Drawn, type: Type): boolean {
  return remembered(huggings, page, d, () => hugging(page, d, type));
}
function hugging(page: Page, d: Drawn, type: Type): boolean {
  const lettered = (l: Line) => l.runs.filter((r) => !EXTENSION.test(r.font) && /[\p{L}\p{N}]/u.test(r.text));
  return page.lines.some((l) => !l.furniture && lettered(l).length > 0 && l.top < d.y + 0.6 && l.top > d.y - 0.5 * l.size && l.bottom > d.y + 0.5 * l.size && (l.baseline - d.y < 0.95 * l.size || (script(page, l) && d.w <= l.x1 - l.x0 + 2 * l.size))
    && lettered(l).some((r) => r.x < d.x + d.w && r.x + r.width > d.x))
    || drawnAt(page.drawn, d.x - 1, d.x + d.w + 1, d.y, d.y + 0.4 * type.bodySize).some((e) => e !== d && across(e) && e.y > d.y + 0.2 && e.y - d.y <= 0.4 * type.bodySize && !framed(page, e) && e.x >= d.x - 1 && e.x + e.w <= d.x + d.w + 1);
}

function underline(page: Page, d: Drawn): boolean {
  return page.lines.some((l) => !l.furniture && l.x0 <= d.x + 1 && l.x1 >= d.x + d.w - 1 && (Math.abs(l.x0 - d.x) <= 0.8 || Math.abs(l.x1 - d.x - d.w) <= 0.8)
    && d.y > l.bottom - 0.22 * l.size && d.y <= l.bottom + 0.05 * l.size);
}

// Four lowercase words or more: a sentence's.
const worded = (l: Line) => l.text.trim().split(/\s+/).filter((w) => /^\p{Ll}{2,}[,.;:]?$/u.test(w)).length >= 4;
// A line drawn through a line of running text: a leader or a rule set
// inline, not a bar.
const prose = (l: Line, type: Type) => !l.furniture && l.text.length >= 40 && faceOf(l) === family(type.font);
// A line at a paragraph's left edge hard under a line of its running text
// that breaks off mid-sentence, a lowercase word ending it, goes on with
// that sentence ("… the rule R4 is" over "extended to", "… can be derived
// from" over "APPV:").
const runsOn = (page: Page, line: Line, type: Type) => page.lines.some((l) => l !== line && prose(l, type) && l.bottom <= line.top + 1 && line.top - l.bottom <= 0.6 * type.leading
  && Math.abs(l.x0 - line.x0) <= line.size && /\p{Ll}\s*$/u.test(l.text));
// So is a fraction's bar set in a sentence, short, running text level
// with it hard by either end ("tanh(𝑥) = (eˣ − e⁻ˣ)/(eˣ + e⁻ˣ) both satisfy these
// conditions", "the precision of Ĉ by |E ∩ L*|/|E|").
function inProse(page: Page, d: Drawn, type: Type): boolean {
  const bar = { x0: d.x, x1: d.x + d.w } as Line;
  return page.lines.some((l) => prose(l, type) && l.top + 0.3 * l.size < d.y && l.bottom - 0.3 * l.size > d.y
    && ((l.x0 < d.x + d.w && l.x1 > d.x) || (d.w <= 8 * l.size && sameColumn(page, l, bar) && ((l.x1 <= d.x && d.x - l.x1 <= 2.5 * l.size) || (l.x0 >= d.x + d.w && l.x0 - d.x - d.w <= 2.5 * l.size)))));
}

// A line struck through (a rule withdrawn, "(tapp)" in Evidently): the
// stroke runs through the words' lower-case letters over most of its
// length (a bar of dashes set as text runs through its own line, which
// has none).
function struck(page: Page, d: Drawn): boolean {
  const through = page.lines.filter((l) => !l.furniture && /\p{L}/u.test(l.text) && d.y >= l.baseline - 0.6 * l.size && d.y <= l.baseline - 0.1 * l.size);
  const crossed = through.reduce((n, l) => n + Math.max(0, Math.min(l.x1, d.x + d.w) - Math.max(l.x0, d.x)), 0) >= 0.5 * d.w;
  // A conclusion hard under the stroke makes it a bar, a big operator's
  // raised line through it notwithstanding.
  return crossed && !page.lines.some((l) => !through.includes(l) && l.top >= d.y - 1 && l.top <= d.y + 0.5 * l.size && l.x0 < d.x + d.w && l.x1 > d.x);
}

// A stroke with a heading set level between it and another stroke on
// its line, the two across the text's width ("—— Structural rules ——"
// over kokke-popl19's rules), rules the heading off: no step's bar (a
// label between two steps' bars leaves the width open).
function headed(page: Page, d: Drawn, type: Type): boolean {
  return page.lines.some((l) => !l.furniture && Math.abs((l.top + l.bottom) / 2 - d.y) <= LEVEL * l.size
    && [[d.x + d.w, l.x0], [l.x1, d.x]].some(([a, b]) => b - a >= -1 && b - a <= 2 * l.size)
    && page.drawn.some((e) => e !== d && across(e) && Math.abs(e.y - d.y) <= 1 && (e.x >= l.x1 - 1 && e.x - l.x1 <= 2 * l.size || l.x0 >= e.x + e.w - 1 && l.x0 - e.x - e.w <= 2 * l.size)
      && Math.max(d.x + d.w, e.x + e.w) - Math.min(d.x, e.x) >= BAR_SHARE * (type.text.x1 - type.text.x0)));
}
// A step boxed apart from a bar over it: a term of that rule's
// conclusion (kokke-popl19's AXCUT concludes with a boxed H-CUT), not
// the next step of its tree.
function boxedApart(page: Page, inner: Drawn, outer: Drawn): boolean {
  const beside = (v: Drawn, d: Drawn) => v.y < d.y - 1 && v.y + v.h > d.y + 1;
  const holds = (v: Drawn, d: Drawn) => v.x <= d.x + 1 && v.x + v.w >= d.x + d.w - 1 && beside(v, d);
  const sides = page.drawn.filter((v) => v.w <= 1.5 && v.h > 1.5);
  return page.drawn.some((v) => v.w > 1.5 && v.h > 1.5 && holds(v, inner) && !holds(v, outer))
    || sides.some((a) => beside(a, inner) && a.x <= inner.x + 1 && sides.some((b) => beside(b, inner) && b.x >= inner.x + inner.w - 1 && b.y === a.y && b.h === a.h
      && !(beside(a, outer) && a.x <= outer.x + 1 && b.x >= outer.x + outer.w - 1)));
}
// A stroke over a subterm of a line, from a character's start to another's
// end with the line going on past it ("‾τ ↦ t†‾" in M-SIG's "η ⊢ ‾τ ↦ t†‾"),
// overlines that part: a step's bar spans its conclusion. Premises set
// side by side may reach the layout as one line, the bar over the second
// starting where it does, clear of the first by more than a relation's
// spaces ("Γ ⊢ 4 : Int{…}  Γ ⊢ Int{…} ≼ Int{…}" under an axiom's bar and
// S-BASE's): a premise set apart, no subterm.
function subterm(d: Drawn, l: Line): boolean {
  const apart = [...l.text].some((c, i) => /\S/.test(c) && ((e) => e !== null && Math.abs(e[0] - d.x) <= 1)(edgesOf(l, i)) && blankBefore(l, i) >= 0.4 * l.size);
  return (l.x0 < d.x - 1 || l.x1 > d.x + d.w + 1) && !apart && l.runs.some((r) => Math.abs(r.x - d.x) <= 1) && l.runs.some((r) => Math.abs(r.x + r.width - d.x - d.w) <= 1.5);
}

// A bar is a step of a derivation tree, not a rule's definition, where a
// narrower bar stands within its span just over it with a line between
// touching both and as wide as the upper bar: that line is the upper
// step's conclusion and this step's premise (rule.derivation); an accent
// drawn over part of a premise, or an overline, is no bar, nor a stroke
// with no premise over it and no label beside it. The line between holds
// a letter or digit: a row of vector arrows under a judgment's framed
// form is no conclusion.
// Or a wider bar stands just under it spanning it with a line between:
// this step's conclusion is the lower step's premise.
// A tree need not nest: a step's bar may stand to one side of the one it
// leads into (POPL-011's DT-App over the root's), or be the wider of the
// two (its premises the longer). The two bars then share half the
// narrower's span, the line between lies over the lower bar and mostly
// under the upper, is a judgment (a relation in it) with nothing else
// beside it over the lower bar, and the upper bar has premises over it
// (no caption), nor is either boxed apart from the other.
// Lines on the lower bar's premise row, clear of the upper bar, running
// well past both its ends are other rules' conclusions set hard over it:
// the rows packed tight, the lower bar is a rule's of its own (T-While's
// axiom bar under T-Seq1's conclusion, T-If's and T-Seq2's on each side,
// in a persistency paper's Fig. 4).
// For a label over its bar the upper bar stands under the label (`from`):
// a heading's underline over the label is no step.
const straddled = (lower: Drawn, upper: Drawn, lines: Line[], type: Type) => {
  const row = lines.filter((o) => o.top >= upper.y - 1 && o.bottom <= lower.y + 1 && o.bottom >= lower.y - type.leading
    && o.x0 < lower.x + lower.w && o.x1 > lower.x && (o.x1 <= upper.x || o.x0 >= upper.x + upper.w));
  return row.some((o) => o.x0 < lower.x - 2 * type.bodySize) && row.some((o) => o.x1 > lower.x + lower.w + 2 * type.bodySize);
};
function derivation(page: Page, bar: Drawn, lines: Line[], type: Type, slack: number, from = -Infinity): boolean {
  const fits = (l: Line, d: Drawn) => l.x0 >= d.x - slack && l.x1 <= d.x + d.w + slack;
  // A step's bar has premises over it (under the rule's label) or its
  // label beside it; a stroke with neither over a premise is its overline
  // (CDRcd's "‾Γ ⊢ eᵢ : Aᵢ‾", LIST's). Running text over it is no
  // premise ("… it sends the next queued event:" over dispatch's
  // "‾A_Q −→α A′‾"), unless it stands within the stroke's span in
  // parentheses: a premise in words ("(derived via Seq, Atom and CISL_RD
  // axioms on p. 14)" over each of PAR's premises in an example
  // derivation); a float's caption over its rule ("Semantics 4 …") is none.
  const within = (l: Line, d: Drawn) => l.x0 >= d.x - type.bodySize && l.x1 <= d.x + d.w + type.bodySize && /^\s*\(.*\)\s*$/u.test(l.text);
  const premised = (d: Drawn, running = true) => lines.some((l) => !CAPTION.test(l.text) && (running || !prose(l, type) || within(l, d)) && l.top > from && l.bottom <= d.y + 1 && l.bottom >= d.y - type.leading && Math.min(l.x1, d.x + d.w) - Math.max(l.x0, d.x) >= 0.5 * Math.min(l.x1 - l.x0, d.w));
  const held = (d: Drawn) => premised(d, false)
    || lines.some((l) => Math.abs((l.top + l.bottom) / 2 - d.y) <= LEVEL * l.size && (Math.abs(l.x0 - d.x - d.w) <= 2 * l.size || Math.abs(d.x - l.x1) <= 2 * l.size));
  return page.drawn.some((d) => d !== bar && across(d) && d.w >= 1.5 * type.bodySize && !framed(page, d) && !headed(page, d, type) && !dividing(page, d, type) && !overline(page, d, type) && held(d) && !hugs(page, d, type) && d.y > from && d.y < bar.y - 2
    && Math.min(d.x + d.w, bar.x + bar.w) - Math.max(d.x, bar.x) >= 0.5 * Math.min(bar.w, d.w) && !straddled(bar, d, lines, type)
    && ((stack) => (d.y >= bar.y - 2.2 * type.leading || stack !== null) && lines.some((l) => /[\p{L}\d]/u.test(l.text) && (stack ? stack.includes(l) : l.top >= d.y - 1 && l.top <= d.y + 0.8 * type.leading && l.bottom <= bar.y + 1 && l.bottom >= bar.y - 0.8 * type.leading)
      && Math.min(l.x1, d.x + d.w) - Math.max(l.x0, d.x) >= 0.5 * (l.x1 - l.x0) && !subterm(d, l)
      && ((fits(l, bar) && d.w < bar.w) || ((fits(l, bar) || hangs(l, bar, lines)) && judged(page, l) && premised(d) && !boxedApart(page, bar, d)
        && !lines.some((o) => o.top >= d.y - 1 && o.bottom <= bar.y + 1 && o.x0 < d.x + d.w && o.x1 > d.x && (o.x1 < bar.x - slack || o.x0 > bar.x + bar.w + slack))))))(d.y >= bar.y - 2.2 * type.leading ? null : tall(d, bar, lines, type)));
}
// A step's bar has its conclusion right under it, its baseline within a
// leading (a label raised beside the bar may lift the line's top): a
// table's rule has running text under it, or the next row's labels; a
// figure's closing rule its caption, which concludes nothing (Fig. 13
// under SV-CS in CISL, Fig. 6 under T-FO's bar in Px86).
// A formula set in the text's face concludes all the same, a relation
// in it and no sentence's words (a hyper-triple "x⃗(1) = x⃗(2) ⊢ wp […] {…}"
// under the bars of a derivation).
function concludes(page: Page, d: Drawn, type: Type): boolean {
  return page.lines.some((l) => !l.furniture && !(prose(l, type) && (worded(l) || !RELATION.test(l.text))) && !CAPTION.test(l.text) && tokenOf(l)?.side !== "whole" && l.baseline > d.y + 1 && l.baseline <= d.y + 1.2 * type.leading && l.x0 < d.x + d.w && l.x1 > d.x);
}
// A line across the text's width with no conclusion centred under it
// and a good part as wide divides a figure's parts (PLDI-199's Fig. 8
// over its boxed judgments, a table's rule), no rule's bar.
// A conclusion the layout broke into pieces is measured whole: pieces
// a word space or so apart (a big brace splitting ConstructTerm's; tall
// braces and a big operator split "{ I(0, ∅) ∗ ⊛ Rᵢ } [ι : while …]" under
// WHILE's bar). A table's row is no conclusion: its cells stand columns
// apart ("Core Choice   [53, 136]   𝑒 ::= …" under Table 1's header rule).
// A label set level with the stroke's end, a blank or so past it and
// alone there, names it a bar: a figure's own rule carries no name
// (WP-SEQ at the end of a derivation's last bar across a slide, its
// conclusion set off-centre under the wider premises).
function dividing(page: Page, d: Drawn, type: Type): boolean {
  if (d.w < BAR_SHARE * (type.text.x1 - type.text.x0)) return false;
  const named = page.lines.some((l) => !l.furniture && Math.abs((l.top + l.bottom) / 2 - d.y) <= LEVEL * l.size && l.x0 >= d.x + d.w - 1 && l.x0 - d.x - d.w <= 2 * l.size
    && tokenOf(l)?.side === "whole" && !page.drawn.some((e) => e !== d && across(e) && Math.abs(e.y - d.y) <= 1 && e.x >= l.x1 - 1));
  if (named) return false;
  const centre = d.x + d.w / 2;
  const under = page.lines.filter((l) => !l.furniture && l.top >= d.y - 1 && l.top <= d.y + type.leading);
  // However short, a formula centred under it alone concludes
  // (MWP-bind-gen's "mwp 𝐾[𝑒] {𝛷}" under a bar across the column); a
  // caption or heading is set in the text's face, and a row of rules
  // under a figure's rule has others beside the one in the middle.
  const alone = (l: Line) => !under.some((o) => o !== l && onRow(o, l) && (o.x1 < l.x0 - 2 * type.bodySize || o.x0 > l.x1 + 2 * type.bodySize));
  const centred = (x0: number, x1: number, l?: Line) => Math.abs((x0 + x1) / 2 - centre) <= 2 * type.bodySize && (x1 - x0 >= 0.3 * d.w || (l !== undefined && /[\u{1D400}-\u{1D7FF}]/u.test(l.text) && faceOf(l) !== family(type.font) && alone(l)));
  // A brace reaching up past the bar is a piece all the same.
  const pieces = page.lines.filter((l) => !l.furniture && l.bottom > d.y + 1 && l.top <= d.y + type.leading);
  const whole = (l: Line): [number, number] => {
    const taken = [l];
    let [x0, x1] = [l.x0, l.x1];
    for (let grew = true; grew;) {
      grew = false;
      for (const o of pieces) {
        if (taken.includes(o) || !taken.some((t) => level(o, t)) || !((o.x1 <= x0 + 1 && x0 - o.x1 <= type.bodySize) || (o.x0 >= x1 - 1 && o.x0 - x1 <= type.bodySize))) continue;
        taken.push(o); x0 = Math.min(x0, o.x0); x1 = Math.max(x1, o.x1); grew = true;
      }
    }
    return [x0, x1];
  };
  return !under.some((l) => centred(l.x0, l.x1, l) || centred(...whole(l)));
}
// The bar a step's conclusion leads into (the wider, or one as a tree
// that does not nest has it: derivation), where no label of its
// own names that bar (findRules knows): a rule's own bar set right under
// another's conclusion is not a step, nor is a frame's edge under it (the
// judgment's box under NEVER) a bar, nor a table's rule with no
// conclusion under it (Table 8's LoadLarger over running text).
function stepInto(page: Page, bar: Drawn, lines: Line[], type: Type, slack: number): Drawn | null {
  const fits = (l: Line, d: Drawn) => l.x0 >= d.x - slack && l.x1 <= d.x + d.w + slack;
  const shared = (d: Drawn) => Math.min(d.x + d.w, bar.x + bar.w) - Math.max(d.x, bar.x);
  return page.drawn.find((d) => d !== bar && across(d) && d.w >= 1.5 * type.bodySize && !framed(page, d) && !headed(page, d, type) && !hugs(page, d, type) && d.y > bar.y + 2
    && shared(d) >= 0.5 * Math.min(bar.w, d.w) && !straddled(d, bar, lines, type)
    && concludes(page, d, type) && !dividing(page, d, type)
    && ((stack) => (d.y <= bar.y + 2.2 * type.leading || stack !== null) && lines.some((l) => (stack ? stack.includes(l) : l.top >= bar.y - 1 && l.top <= bar.y + 0.8 * type.leading && l.bottom <= d.y + 1 && l.bottom >= d.y - 0.6 * type.leading)
      && Math.min(l.x1, bar.x + bar.w) - Math.max(l.x0, bar.x) >= 0.5 * (l.x1 - l.x0)
      && ((fits(l, d) && d.w > bar.w + 1) || ((fits(l, d) || hangs(l, d, lines)) && judged(page, l) && !boxedApart(page, d, bar)
        && !lines.some((o) => o.top >= bar.y - 1 && o.bottom <= d.y + 1 && o.x0 < bar.x + bar.w && o.x1 > bar.x && (o.x1 < d.x - slack || o.x0 > d.x + d.w + slack))))))(d.y <= bar.y + 2.2 * type.leading ? null : tall(bar, d, lines, type))) ?? null;
}
// A judgment set tall between two steps' bars, its braces and stacked
// parts reaching the layout as lines that overlap one another (the
// hyper-triple "⊢ {x⃗(1) = x⃗(3) = x⃗(2)} [1: t₁;t₂;t₂ / 3: … / 2: …] {…}"
// between WP-CONJ₀'s bar and WP-PROJᵢ's, three lines tall): the lines
// between the bars within their shared span, each overlapping the stack
// so far, run from hard under the upper bar to hard over the lower, no
// more than a stack of premises apart. Two rows, one rule's conclusion
// over the next one's premise, stand a blank apart or barely touch, the
// next rule's label between them.
function tall(upper: Drawn, lower: Drawn, lines: Line[], type: Type): Line[] | null {
  if (lower.y - upper.y > REACH * type.leading) return null;
  const x0 = Math.max(upper.x, lower.x), x1 = Math.min(upper.x + upper.w, lower.x + lower.w);
  const stack = lines.filter((l) => l.top >= upper.y - 1 && l.bottom <= lower.y + 1 && l.x0 < x1 && l.x1 > x0).sort((a, b) => a.top - b.top);
  if (stack.length < 2 || stack[0].top > upper.y + 0.8 * type.leading) return null;
  let end = stack[0].bottom;
  for (const l of stack.slice(1)) {
    if (l.top >= end - 0.25 * l.size || tokenOf(l)?.side === "whole") return null;
    end = Math.max(end, l.bottom);
  }
  // What makes it tall is its big braces and brackets, set from an
  // extension font.
  return end >= lower.y - 0.8 * type.leading && stack.some((l) => l.runs.some((r) => EXTENSION.test(r.font))) ? stack : null;
}

// What stands at a row's end names a rule only where the row is one: a
// relation between its sides (an arrow, a turnstile, an equation), not a
// table's numbers or a paragraph's words. The supplemental arrows (⤇,
// ⤳, Leaf's ⤔ "guards", the hooked ↪ of a small step) are all
// relations, as are an equivalence and the orders beside ⊑ and ≤
// (Ghost-Mod's "a ⇔ Δ a", ModeSub-Nil's "m ⪯ ∅").
const RELATION = /[→⟶↦⟼⇒⟹⇛⇓⇝↝↠⇐↪↩⇔⟺⊢⊣⊨⊩⊑⊆≡≜≔=∼≈≤≥⪯≼⊕⊗∗⊸⊳⊲▷◁⤀-⥿]|[−-]∗|->|=>|~>|<:|:>|::=/u;
// A definition's sign, "≜" or "=" with "def" over it: its row defines a
// notation or a clause, no rule ("lift Ψ (rec f x. e) ≜ …").
const DEFINES = /[≜≝≙]|\bdef\b/u;

// A defining sign (rule.definition): ≜ and its kin. msam sets ≜ where
// a comma is, so a comma read from it is one ("hb , (sb ∪ sw)+" in a
// relaxed-memory paper's definitions).
const DEFINING = RULE_DEFINITION.pattern!;
const signsOf = (line: Line) => line.text.split("").map((c, i) => (c === "," && line.chars[i]?.run >= 0 && /msam/i.test(line.runs[line.chars[i].run].font) ? "≜" : c)).join("");

// A row ending in its relation, its right side on the lines under it.
const OPEN = new RegExp(`(?:^|\\s)(?:${RELATION.source})\\s*$`, "u");
// ... or one run into the term before it ("hb(a, b) =⇒").
const RUN_OPEN = new RegExp(`(?:${RELATION.source})\\s*$`, "u");

// A relation between two terms, a blank on each side of it: a term on
// its left, not a list's comma or an opening bracket ("{< 0.1, ≤ 0.8}"
// lists bounds). An arrow built of pieces reaches the text as its shaft or
// hook before its head ("−→" for ⟶, "↪→" for a hooked arrow, "=⇒"): the
// pieces before the head are the relation's own; an assignment as a colon
// and an equals sign ("𝑥 := e").
const BETWEEN = new RegExp(`(?:^|(?<![,;({[]\\s*)\\s)[−–=↪:-]{0,2}(?:${RELATION.source})\\S{0,2}(?:\\s|$)`, "u");

// A Hoare triple, a command between its pre- and postcondition's
// braces, the line's whole text.
// An incorrectness triple sets its assertions in square brackets
// ("[emp] l: error [er(l) : emp]", DC-Error).
const TRIPLE = /^\s*(?:\{[^{}]+\}\s*[^{}\s][^{}]*\{[^{}]+\}|\[[^[\]]+\]\s*[^[\]\s][^[\]]*\[[^[\]]+\])\s*$/u;

// Whether the line under a label over it states a rule: a relation
// between terms, a Hoare triple ("{$E} empty () {λq. …}"), or, under a
// hyphenated or spaced name, or a camelCase one, one predicate applied to
// its terms ("persistent(Thunk F t n R φ)", "timeless(£𝑛)" under
// CreditTimeless), or a modality to the proposition in its braces ("OU
// {elb 0}" under OU-eb-0); under a hyphenated or spaced name, a lone
// membership too ("p ∈ p" under proto-in-refl).
function related(text: string, token: Token): boolean {
  const strong = ["hyphen", "spaced"].includes(shapeOf(fold(token.text)) ?? "");
  return BETWEEN.test(text) || TRIPLE.test(text) || ((strong || camel(token.text)) && /^\s*\p{L}[\p{L}\d]*(?:\(.+\)| ?\{.+\})\s*$/u.test(text))
    || (strong && /^\s*\S{1,12}\s+[∈∉]\s+\S{1,12}\s*$/u.test(text))
    // A resource's validity asserted, or denied with the check struck
    // through ("✓\ (ex(𝑎) · 𝑏)" under Exclusive), is a statement under any
    // name.
    || /^\s*[✓√]\s?\\?\s?\(.+\)\s*$/u.test(text);
}

// The relations of the TeX symbol fonts (cmsy and its txfonts, pxfonts
// and Latin Modern cuts; the AMS msam) that reach the text layer as the
// letter at their slot: ⊢ as "`", ⊑ as "v", ⇛ as msam's "V" and ≜ as
// its "," ("Γ, Φ, Ω ` bv : bool" under T-Bool, Spirea's "ℓ %p 𝜎 ` ℓ %f
// 𝜎", GPS's "… V UsedUP(t + 1)" and "consistentC11(A, sb, mo, rf) ,").
const TEX_SYMBOLS = /cmsy|txsy|pxsy|lmsy/i;
const AMS_SYMBOLS = /msam/i;
const TEX_RELATIONS: Record<string, string> = { "`": "⊢", a: "⊣", v: "⊑", w: "⊒" };
const AMS_RELATIONS: Record<string, string> = { V: "⇛", W: "⇚", ",": "≜" };
const texRelation = (c: string, font: string) => (TEX_SYMBOLS.test(font) && TEX_RELATIONS[c]) || (AMS_SYMBOLS.test(font) && AMS_RELATIONS[c]) || c;
// A line as its relations read: a symbol font's letters read as the
// relations they draw.
function relational(line: Line): Line {
  if (!line.runs.some((r) => (TEX_SYMBOLS.test(r.font) && /[`avw]/.test(r.text)) || (AMS_SYMBOLS.test(r.font) && /[VW,]/.test(r.text)))) return line;
  const text = line.text.split("").map((c, i) => (line.chars[i]?.run >= 0 ? texRelation(c, line.runs[line.chars[i].run].font) : c)).join("");
  return { ...line, text, runs: line.runs.map((r) => ({ ...r, text: r.text.split("").map((c) => texRelation(c, r.font)).join("") })) };
}

// A relation the text layer lacks, drawn as a picture between two terms
// on one row (Iris's ⇛ painted as strokes in "True ⇛ ∃𝛾. MonoVal(𝛾, 𝑛)"
// under MonoInit): a mark no larger than a letter fills the blank
// between them, and nothing drawn there runs out of it (a diagram's
// arrow, its head in the blank and its shaft reaching past).
function drawnRelation(page: Page, row: Line[]): boolean {
  return row.some((a) => row.some((b) => {
    if (b === a || !onRow(a, b) || b.x0 <= a.x1 || b.x0 - a.x1 > 3 * a.size || row.some((c) => c !== a && c !== b && onRow(c, a) && c.x0 < b.x0 && c.x1 > a.x1)) return false;
    const [x0, x1, y0, y1] = [a.x1 - 1, b.x0 + 1, Math.min(a.top, b.top) - 1, Math.max(a.bottom, b.bottom) + 1];
    const there = page.drawn.filter((d) => d.x < x1 && d.x + d.w > x0 && d.y < y1 && d.y + d.h > y0);
    return there.some((d) => d.w > 1.5 && d.h > 1.5 && d.w <= 1.5 * a.size && d.h <= 1.2 * a.size)
      && there.every((d) => d.x >= x0 && d.x + d.w <= x1 && d.y >= y0 && d.y + d.h <= y1);
  }));
}

// Lines read as they are set: their runs row by row and left to right,
// a tall brace on the row it spans, scripts and runs set much smaller
// dropped. The layout may part a triple's big brace from its
// postcondition and run the rest together ("{True} init_client 𝑠𝑟𝑣 𝑐.
// ConnectionState(𝑐, CanStart)}" with "{" apart under rc-init-client-spec,
// its "RC" prefix at a script's size).
function asSet(lines: Line[], size: number): string {
  const runs = lines.flatMap((l) => l.runs).filter((r) => !r.sub && !r.sup && r.size >= 0.7 * size && r.text.trim());
  const normal = runs.filter((r) => r.size <= 1.3 * size);
  const rowOf = (r: (typeof runs)[number]) => (r.size <= 1.3 * size ? r.baseline
    : normal.map((n) => n.baseline).filter((b) => b <= r.baseline + 0.3 * r.size && b >= r.baseline - r.size).sort((a, b) => Math.abs(a - r.baseline) - Math.abs(b - r.baseline))[0] ?? r.baseline);
  const placed = runs.map((r) => ({ r, y: rowOf(r) })).sort((a, b) => a.y - b.y);
  const rows: (typeof placed)[] = [];
  for (const p of placed) { const last = rows[rows.length - 1]; if (last && p.y - last[0].y <= 0.5 * size) last.push(p); else rows.push([p]); }
  // Runs a blank apart are words apart; runs set hard by each other one word.
  return rows.map((row) => row.sort((a, b) => a.r.x - b.r.x).map((p, i, all) => (i > 0 && p.r.x - all[i - 1].r.x - all[i - 1].r.width > 0.05 * size ? " " : "") + p.r.text).join("")).join(" ");
}

// A program displayed with its name, no rule: a program's keywords
// ("let … in", "if … then", "fork") or a statement's closing semicolon
// ("pwrite(d_f, "bar", 0);" named OW-NA), and no relation but its bindings',
// tests' and assignments' ("let r = ref(0) in λf. r ← 0; …" named
// VAE-check); where the keywords are set in a listing's face, no
// relation but equals signs ("let x = new-mutex() in {…} ∥ a = load(x)").
const KEYWORD = /^(?:let|in|if|then|else|while|do|for|fork|return|case|of|match|with|fun)$/;
function coded(lines: Line[], text: string): boolean {
  if (!/\blet\b.*\bin\b|\bif\b.*\bthen\b|\bwhile\b.*\bdo\b|\bdo\b.*\bwhile\b|\bfork\b|;\s*$/u.test(text)) return false;
  const listing = lines.some((l) => l.runs.some((r) => MONO.test(r.font) && r.text.split(/\s+/).some((w) => KEYWORD.test(w))));
  const rest = text.replace(/\blet\s+[^=]*=/gu, " ").replace(/\bif\b.*?\bthen\b/gu, " ").replace(/:=|==|←/gu, " ");
  return !RELATION.test(listing ? rest.replace(/=/g, " ") : rest);
}

// A listing's line number: a numeral opening the line, or set as a line
// of its own on the line's row to its left, the code indented past it
// ("171" beside "part_list"), and where it stands. A number in the
// page's margin, out of the text's column, numbers the manuscript's lines
// for review ("450" by TABLE-PERMUTATION), no listing's.
const LINE_NO = /^\s*(\d{1,4}):?(?:\s|$)/;
function lineNumber(page: Page, l: Line, type: Type): { n: number; x: number } | null {
  const own = LINE_NO.exec(l.text);
  if (own) return l.x0 >= type.text.x0 - l.size ? { n: Number(own[1]), x: l.x0 } : null;
  const tag = page.lines.filter((o) => o !== l && !o.furniture && /^\s*\d{1,4}:?\s*$/.test(o.text) && o.x0 >= type.text.x0 - l.size && o.x1 <= l.x0 + 1 && l.x0 - o.x1 <= 8 * l.size && onRow(o, l)).sort((a, b) => b.x1 - a.x1)[0];
  return tag ? { n: Number(/\d+/.exec(tag.text)![0]), x: tag.x0 } : null;
}
// A line of a numbered listing: its number and the next or last one's
// stand a line apart in one column.
function listed(page: Page, l: Line, type: Type): boolean {
  const at = lineNumber(page, l, type);
  if (!at) return false;
  return page.lines.some((o) => o !== l && !o.furniture && Math.abs(o.top - l.top) > 0.3 * l.size && Math.abs(o.top - l.top) <= 1.6 * type.leading
    && ((m) => m !== null && Math.abs(m.n - at.n) === 1 && Math.abs(m.x - at.x) <= 1.5 * l.size)(lineNumber(page, o, type)));
}
// A line inside an algorithm's float: between the rule over its caption
// ("Algorithm 2 Predicting …") and the rule closing it, of one span.
const ALGORITHM = /^\s*Algorithm\s+\d+/;
function inAlgorithm(page: Page, l: Line, type: Type): boolean {
  return page.lines.some((a) => !a.furniture && ALGORITHM.test(a.text) && a.top < l.top && page.drawn.some((top) => across(top) && top.y <= a.top + 1 && top.y >= a.top - type.leading && top.x <= a.x0 + 1
    && top.x <= l.x0 + 1 && top.x + top.w >= l.x1 - 1
    && page.drawn.some((end) => end !== top && across(end) && end.y > l.bottom - 1 && Math.abs(end.x - top.x) <= 2 && Math.abs(end.w - top.w) <= 2
      && !page.drawn.some((mid) => across(mid) && Math.abs(mid.x - top.x) <= 2 && Math.abs(mid.w - top.w) <= 2 && mid.y > a.bottom + type.leading && mid.y < l.top && page.lines.some((c) => ALGORITHM.test(c.text) && c.top > mid.y && c.top < l.top)))));
}

// What stands hard left of a bar on its conclusion's row, the line
// broken there or not, ends with an equals sign.
function equated(page: Page, bar: Drawn, type: Type): boolean {
  return page.lines.some((l) => {
    if (l.furniture || l.top > bar.y + 0.8 * type.leading || l.bottom < bar.y + 0.3 * l.size || l.x0 >= bar.x) return false;
    let text = "", end = -Infinity;
    for (let i = 0; i < l.text.length; i += 1) {
      const e = edgesOf(l, i);
      if (e && e[1] > bar.x + 1) break;
      text += l.text[i];
      if (e && /\S/.test(l.text[i])) end = e[1];
    }
    return /[=≜≡]\s*$/u.test(text) && bar.x - end <= 2 * l.size;
  });
}

// A step's conclusion set to one side of the bar it leads into, mostly
// over it, hanging past its end, another premise beside it over the bar
// (S-INJ-CONS's "φ₁ ++ ev : … ⇝ φ₂" over the end of S-CABS's bar, beside
// S-SPLICE's conclusion). A line merely wider than the bar under it is
// a rule's conclusion over the next rule's axiom ([Fun] over [Check]).
const hangs = (l: Line, d: Drawn, lines: Line[]) => Math.min(l.x1, d.x + d.w) - Math.max(l.x0, d.x) >= 0.5 * (l.x1 - l.x0)
  && lines.some((o) => o !== l && onRow(o, l) && /[\p{L}\d]/u.test(o.text) && (o.x1 <= l.x0 || o.x0 >= l.x1) && o.x0 < d.x + d.w && o.x1 > d.x);

// A judgment: a relation in its text, or one drawn in strokes within
// it, a turnstile's pieces set by hand under its index ("const x : 𝔹 ⊢ᵅ
// x : 𝔹" in Silq's derivations reaches the text as "Bα x").
function judged(page: Page, l: Line): boolean {
  return RELATION.test(l.text) || page.drawn.some((e) => across(e) && e.w <= l.size && e.x > l.x0 && e.x + e.w < l.x1 && e.y > l.top && e.y < l.bottom && framed(page, e));
}

// A line's text without its subscripts, smaller runs set below its
// baseline, each read as the blank it leaves: a relation indexed so
// ("⊢CSL", "→p" run into the term after it) stands between its terms.
// A symbol font's turnstile may reach the text layer as the grave accent
// at its place in the font (cmsy's ⊢ as "`"): so set, a blank on each
// side, it is the relation ("Γ ` 〈 〉 . ·" under T-CtxEmp). Its other
// places hold signs of their own ("+" is a plus in most).
const MISREAD = /(?<=^|\s)`(?=\s|$)/gu;
function unscripted(from: Line): string {
  const line = relational(from);
  let text = line.text, at = 0;
  for (const r of line.runs) {
    const i = text.indexOf(r.text, at);
    if (i < 0) continue;
    if (r.size < line.size - 0.5 && r.baseline > line.baseline + 0.5) { text = text.slice(0, i) + " " + text.slice(i + r.text.length); at = i + 1; continue; }
    if (SYMBOLIC.test(r.font)) {
      const read = `${text[i - 1] ?? " "}${r.text}${text[i + r.text.length] ?? " "}`.replace(MISREAD, "⊢").slice(1, -1);
      text = text.slice(0, i) + read + text.slice(i + r.text.length);
    }
    at = i + r.text.length;
  }
  return text;
}

// A clause of a definition, set as an item of its list: the row opens with
// a bullet or an item's number ("• acyclic(po ∪ rf)  (No-Thin-Air)", "(1) Φ ∧
// x⃗ = y⃗ ⊨ Qᵢ = Qᵢ′  (Sufficiency)", "10. (Π_L(A) = …) → …  (Πσ introduction)"),
// or with a connective going on from the formula over it ("∧ ∀x. decode(encode(x))
// = x  (inversion)" under a relational specification's examples), or it
// states a proposition, opening with a quantifier at the margin or in words
// with no relation between terms ("The allocation of a block must
// happen-before all accesses to it.  (Alloc-Safe)"). Rules are laid out,
// not listed or told (rule.clause).
const ITEM = RULE_CLAUSE.pattern!;
// A list's mark stands a blank apart from its item, a quarter em or more,
// as a list sets it: a bullet hard by a term is an operator ("•M ∗ ◦{i ← e} ⇒ …",
// Iris's authoritative element, over AUTH-AGREE).
function itemised(lines: Line[]): boolean {
  const [first, next] = [...lines].sort((a, b) => a.x0 - b.x0 || a.top - b.top);
  const mark = first ? ITEM.exec(first.text) : null;
  if (!mark) return false;
  const end = mark[0].trimEnd().length;
  const blank = end < first.text.trimEnd().length ? blankAfter(first, end) : next ? next.x0 - first.x1 : Infinity;
  return blank >= 0.25 * first.size;
}
const CONJUNCT = /^\s*[∧∨]/u;
const QUANTIFIED = /^\s*[∀∃]/u;
function proposition(text: string): boolean {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const plain = words.filter((w) => /^[(]?[\p{L}’'-]{2,}[,.;:)]?$/u.test(w));
  return plain.length >= 4 && plain.length >= 0.6 * words.length && !RELATION.test(text);
}

// A table's cell of figures: numerals and their marks, no term.
const NUMERALS = /^[\s\d.,%±×†*()]*\d[\s\d.,%±×†*()]*$/u;

// A table's cell of figures, a dash standing in a blank cell ("- 4",
// "4 55.9", "7.0 sec"); and a cell of plain words or figures, no term,
// relation or formula in it ("lines", "Instruct-hf", "91.2%", "L/W").
const tallied = (l: Line) => NUMERALS.test(l.text.replace(/(?<=^|\s)[-–—](?=\s|$)|\b(?:sec|ms|s|k|K|M|x|×)\b/gu, " "));
const cellular = (l: Line) => tallied(l) || (/^[\p{L}\d\s().,%/'’+×±†*[\]-]+$/u.test(l.text) && /\p{L}{2}/u.test(l.text) && !/[\u{1D400}-\u{1D7FF}]/u.test(l.text)
  && l.runs.every((r) => !/\p{L}/u.test(r.text) || !(SYMBOLIC.test(r.font) || /cmmi|lmmi|math/i.test(r.font))));

// A declaration's colon or a definition's sign opening a row.
const DECLARES = /^\s*(?:≐|≜|≔|:=|:(?![:=]))/u;

// A figure's or table's caption under a rule concludes nothing.
const CAPTION = /^\s*(?:Fig(?:ure)?|Table|Listing)\.?\s*\d/i;

// ... and so does the rest of the caption, each line hard under the one
// before, set as it is ("patterns marked dc (don't care) are
// unconstrained." under Figure 1's first line, under a table's rule).
const captions = new WeakMap<Page, Set<Line>>();
function captioned(page: Page, line: Line): boolean {
  if (!captions.has(page)) {
    const set = new Set(page.lines.filter((l) => CAPTION.test(l.text)));
    for (let grew = true; grew;) {
      grew = false;
      for (const l of page.lines) {
        if (set.has(l) || l.furniture) continue;
        if ([...set].some((c) => c.top < l.top && l.top - c.bottom <= 0.5 * c.size && l.x0 < c.x1 && l.x1 > c.x0 && Math.abs(l.size - c.size) <= 0.3 && family(faceOf(l)) === family(faceOf(c)))) { set.add(l); grew = true; }
      }
    }
    captions.set(page, set);
  }
  return captions.get(page)!.has(line);
}

// A listing's face (Computer Modern's typewriter in its cm, lm, EC and
// CM-Super cuts, and the like): a word at the head of a row set in it is code.
const MONO = /mono|consol|courier|typewriter|cmtt|lmtt|sftt|ectt|menlo|firacode|sourcecodepro|dejavusansm|inconsolata/i;

// A stroke one of three or more drawn alike, each as wide from the same
// left edge, evenly spaced down the page, is a plot's gridline
// ("ArrayBlockingQueue" titling its plot over the top one), no bar.
const grids = new WeakMap<Drawn[], Set<Drawn>>();
function gridded(page: Page, d: Drawn): boolean {
  if (!grids.has(page.drawn)) {
    const lines = new Set<Drawn>();
    const strokes = page.drawn.filter((o) => across(o) && o.w > 1.5).sort((a, b) => a.y - b.y);
    // Each stroke is asked only of those starting within a point of it
    // (a plot of 40,000 dashes asked each of all the others), and strokes
    // starting at one place, as wide, are asked once.
    const columns = new Map<number, number[]>();
    strokes.forEach((o, i) => { const at = Math.floor(o.x), column = columns.get(at); if (column) column.push(i); else columns.set(at, [i]); });
    const asked = new Set<string>();
    for (const o of strokes) {
      if (asked.has(`${o.x} ${o.w}`)) continue;
      asked.add(`${o.x} ${o.w}`);
      const at = Math.floor(o.x);
      // The three columns' strokes, each column in the page's order down,
      // merged.
      const near = [...new Set([at - 1, at, at + 1])].map((x) => (columns.get(x) ?? []).filter((i) => Math.abs(strokes[i].x - o.x) <= 1 && Math.abs(strokes[i].w - o.w) <= 1));
      const alike: Drawn[] = [];
      for (const k = near.map(() => 0); ;) {
        let next = -1;
        near.forEach((column, c) => { if (k[c] < column.length && (next < 0 || column[k[c]] < near[next][k[next]])) next = c; });
        if (next < 0) break;
        alike.push(strokes[near[next][k[next]++]]);
      }
      for (let i = 0; i + 2 < alike.length; i += 1) {
        const a = alike[i], b = alike[i + 1], c = alike[i + 2];
        if (b.y - a.y > 2 && Math.abs((b.y - a.y) - (c.y - b.y)) <= 1) { lines.add(a); lines.add(b); lines.add(c); }
      }
    }
    grids.set(page.drawn, lines);
  }
  return grids.get(page.drawn)!.has(d);
}

// An arrow's head: a small shape drawn (no bigger than most of a letter)
// where a longer, thin stroke ends, within a size of the token's ends.
function arrowheadAt(page: Page, label: Line): boolean {
  // Level with the token: an arrow drawn in the rule under a label
  // (RPL-TRANS over "𝐹 ⟹ 𝐺") is the rule's.
  const m = label.size, v = 0.25 * label.size;
  const meets = (a: Drawn, b: Drawn) => a.x <= b.x + b.w + 0.5 && b.x <= a.x + a.w + 0.5 && a.y <= b.y + b.h + 0.5 && b.y <= a.y + a.h + 0.5;
  return page.drawn.some((d) => !d.image && d.w > 1.2 && d.h > 1.2 && d.w <= 0.8 * label.size && d.h <= 0.8 * label.size && d.x < label.x1 + m && d.x + d.w > label.x0 - m && d.y < label.bottom + v && d.y + d.h > label.top - v
    && page.drawn.some((o) => o !== d && !o.image && Math.max(o.w, o.h) >= 2 * Math.max(d.w, d.h) && Math.min(o.w, o.h) <= Math.max(d.w, d.h) && meets(o, d)));
}

// A vertical rule drawn beside the label, on its row: a table's.
function ruledAside(page: Page, label: Line, span: [number, number], type: Type): boolean {
  const mid = (label.top + label.bottom) / 2;
  return page.drawn.some((d) => upright(d) && d.h >= label.size && d.h <= 3 * type.leading && d.y <= mid && d.y + d.h >= mid && !boxSide(page, d, label)
    && d.x >= span[0] - 3 * label.size && d.x <= span[1] + 3 * label.size);
}
// Where a token stands across the page: the line's extent for a whole
// line, the token's own characters for its head or tail.
function spanOf(label: Line, token: Token): [number, number] {
  if (token.side === "whole") return [label.x0, label.x1];
  const first = edgesOf(label, token.start), last = edgesOf(label, token.end - 1);
  return [first?.[0] ?? label.x0, last?.[1] ?? label.x1];
}

// An upright stroke closed by a stroke across at each end is the side of
// a box no taller than two lines: a judgment's form set in a box beside
// its rules, not a table's rule. A stroke across closing three uprights
// level with it or more is a table's row (a grid of ticks and "n/a").
function boxSide(page: Page, d: Drawn, label: Line): boolean {
  if (d.h >= 3 * label.size) return false;
  const sides = (h: Drawn) => page.drawn.filter((u) => upright(u) && Math.abs(u.y - d.y) <= 1 && Math.abs(u.h - d.h) <= 1 && u.x >= h.x - 1 && u.x <= h.x + h.w + 1).length;
  const closes = (y: number) => page.drawn.some((h) => across(h) && Math.abs(h.y - y) <= 1 && h.x <= d.x + 1 && h.x + h.w >= d.x - 1 && sides(h) <= 2);
  return closes(d.y) && closes(d.y + d.h);
}

// A frame drawn round a label and nothing else, its sides within a size
// of the label's ends and its top and bottom within a size of its own
// (Race-1's): a rectangle, or four strokes.
function framedLabel(page: Page, label: Line): boolean {
  const s = label.size;
  const round = (x0: number, y0: number, x1: number, y1: number) => x0 <= label.x0 + 1 && x0 >= label.x0 - s && x1 >= label.x1 - 1 && x1 <= label.x1 + s
    && y0 <= label.top + 1 && y0 >= label.top - s && y1 >= label.bottom - 1 && y1 <= label.bottom + s;
  if (page.drawn.some((d) => d.w > 1.5 && d.h > 1.5 && round(d.x, d.y, d.x + d.w, d.y + d.h))) return true;
  const top = page.drawn.find((d) => across(d) && d.y <= label.top + 1 && d.y >= label.top - s && d.x <= label.x0 + 1 && d.x >= label.x0 - s && d.x + d.w >= label.x1 - 1 && d.x + d.w <= label.x1 + s);
  const bottom = page.drawn.find((d) => across(d) && top && d !== top && d.y >= label.bottom - 1 && d.y <= label.bottom + s && Math.abs(d.x - top.x) <= 1 && Math.abs(d.w - top.w) <= 1);
  if (!top || !bottom) return false;
  const side = (x: number) => page.drawn.some((d) => upright(d) && Math.abs(d.x - x) <= 1 && d.y <= top.y + 1 && d.y + d.h >= bottom.y - 1);
  return side(top.x) && side(top.x + top.w);
}

// The blank between two pieces of a row, less what is drawn in it on the
// row: a symbol set as paths, not text (Iris's ⇛∗ between "[†𝛼]" and
// "⊲ 𝑃" under LftL-borrow), fills the blank it leaves.
function blankBetween(page: Page, a: { x1: number }, b: Line): number {
  const from = a.x1, to = b.x0;
  if (to <= from) return to - from;
  const marks = drawnAt(page.drawn, from, to, b.top, b.bottom).filter((d) => d.x < to && d.x + d.w > from && d.y < b.bottom && d.y + d.h > b.top && d.h <= 2 * b.size && d.w <= 2 * b.size)
    .map((d) => [Math.max(from, d.x), Math.min(to, d.x + d.w)] as [number, number]).sort((p, q) => p[0] - q[0]);
  let covered = 0, end = from;
  for (const [x0, x1] of marks) { if (x1 > end) { covered += x1 - Math.max(x0, end); end = x1; } }
  return to - from - covered;
}

// A vertical stroke or a box's edge crossing the label's row between the
// label and its row: the row is a diagram's other panel or a listing's.
function walled(page: Page, label: Line, span: [number, number], row: Line[]): boolean {
  const mid = (label.top + label.bottom) / 2;
  const x0 = Math.min(label.x0, ...row.map((l) => l.x0)), x1 = Math.max(label.x1, ...row.map((l) => l.x1));
  const edges = (d: Drawn) => (upright(d) && d.h >= label.size && !boxSide(page, d, label) ? [d.x] : d.w > 1.5 && d.h >= 3 * label.size ? [d.x, d.x + d.w] : []);
  return page.drawn.some((d) => d.y <= mid && d.y + d.h >= mid && edges(d).some((x) => x > x0 + 1 && x < x1 - 1 && (x >= span[1] - 1 || x <= span[0] + 1)));
}

// How a token stands to notation: beside a bar, over it, at the end of a
// row, at the margin (rule.setting); or as a cell, a group heading or a
// comment (rule.cell, rule.heading).
// A bracket alone, hard against a label's start or end, is the label's
// own, set in the text's face round a name in small capitals ("(" and
// ")" either side of RA-ASSOC in a higher-order ghost state paper's
// Fig. 3): no term of its row, and the name is bracketed.
function fenceOf(page: Page, label: Line): Line[] {
  const hard = (l: Line) => l !== label && !l.furniture && onRow(l, label);
  const open = page.lines.find((l) => hard(l) && /^\s*[([]\s*$/u.test(l.text) && l.x1 <= label.x0 + 1 && label.x0 - l.x1 <= 0.5 * label.size);
  const close = page.lines.find((l) => hard(l) && /^\s*[)\]]\s*$/u.test(l.text) && l.x0 >= label.x1 - 1 && l.x0 - label.x1 <= 0.5 * label.size);
  return open && close ? [open, close] : [];
}
const fenced = (page: Page, line: Line, token: Token | null): Token | null => (token && token.side === "whole" && !token.bracketed && fenceOf(page, line).length
  ? { ...token, bracketed: true, square: fenceOf(page, line)[0].text.trim() === "[" } : token);

// A label standing second on its row: on its left, lines of a formula
// and, first, a label set as this one is (in its face and size, bracketed
// alike) heading the row at the column's left edge.
function secondOnRow(page: Page, label: Line, token: Token, lines: Line[], colLeft: number, slack: number): boolean {
  const left = lines.filter((l) => l !== label && onRow(l, label) && sameColumn(page, l, label) && l.x1 <= label.x0 + tolerance(l, label));
  if (left.length < 2) return false;
  const first = left.reduce((a, b) => (b.x0 < a.x0 ? b : a));
  const t = tokenOf(first);
  return Boolean(t) && t!.side === "whole" && t!.bracketed === token.bracketed && Math.abs(first.size - label.size) <= 0.5 && faceOf(first, t!) === faceOf(label, token)
    && Math.abs(first.x0 - colLeft) <= slack && left.some((l) => l !== first && tokenOf(l)?.side !== "whole");
}

function settingOf(page: Page, label: Line, token: Token, type: Type, unclaimed: Set<Line> = new Set()): Setting {
  const lines = ruleLines(page, label, type);
  if (CAPTION.test(label.text)) return { category: "none", bar: null, row: [], side: "right" };
  // A name closed by a colon on a line that runs on with a paragraph's
  // sentence ends that sentence ("… the following rule can be derived
  // from" over "APPV:", SEQ's premises under it): the text cites the
  // rule. So does a name ending such a line ("can prove: (i) (Idem³ₜ) ⇒
  // (Idemₜ) … ⇒ (Idem³ₜ)" under "… For example, we").
  if (((token.side === "whole" && token.colon) || token.side === "tail") && runsOn(page, label, type)) return { category: "none", bar: null, row: [], side: "right" };
  const slack = BESIDE * label.size;
  const mid = (label.top + label.bottom) / 2;
  // Set over an arrow, the token is the arrow's annotation, a relation's
  // index ("TId:Lab" over "Com × Store −−−−→ Com × Store"): what lies
  // under it, in the line hard under it, is the arrow's shaft and head.
  if (token.side === "whole") {
    const shaft = page.lines.some((l) => l !== label && !l.furniture && l.top > label.top + 0.3 * label.size && l.top <= label.bottom + 0.3 * label.size && l.x0 < label.x0 && l.x1 > label.x1 && ((under) => under.length >= 2 && /[→⟶⇀⇁⇢↦⟼⇒⟹]/u.test(under) && /^[−–—\-→⟶⇀⇁⇢↦⟼⇒⟹=]+$/u.test(under))(
      [...l.text].map((c, i) => ({ c, at: edgesOf(l, i) })).filter(({ c, at }) => /\S/u.test(c) && at && (at[0] + at[1]) / 2 >= label.x0 && (at[0] + at[1]) / 2 <= label.x1).map(({ c }) => c).join("")));
    if (shaft) return { category: "comment", bar: null, row: [], side: "right" };
  }
  // A token with an arrow's head drawn at it, within a size of it, where
  // a stroke ends, is a node or an edge's label in a diagram ("[init]"
  // in an execution graph, "Circuit 𝐶" in a flowchart), no rule's.
  if (arrowheadAt(page, label)) return { category: "cell", bar: null, row: [], side: "right" };
  // A bare name the row opens after with a colon or a sign of definition
  // is the name declared there, no rule's: a signature's ("mfix  :  ∀A P.
  // …", "partialParse  :  PCFG → 𝑒⊥ → 𝑡𝑎" in an API's table). The colon
  // may run on in the name's own line ("array_make :").
  if (token.side !== "tail" && !token.bracketed) {
    const next = page.lines.filter((l) => l !== label && !l.furniture && onRow(l, label) && l.x0 >= label.x1 - tolerance(l, label) && l.x0 - label.x1 <= 6 * label.size && /\S/u.test(l.text)).sort((a, b) => a.x0 - b.x0)[0];
    const after = label.text.slice(token.end);
    // A colon hard after the name closes it, a label's ("BarrierPre:").
    if (/\S/u.test(after) ? /^\s/u.test(after) && DECLARES.test(after) : next && next.x0 - label.x1 >= 0.25 * label.size && DECLARES.test(next.text)) return { category: "comment", bar: null, row: next ? [next] : [], side: "right" };
  }
  const centre = (label.x0 + label.x1) / 2;
  // The column is the paper's at least: on a page given to a figure the
  // lines of text's length are its formulas (Iron's Fig. 4, tinv-open's bar
  // wider than any of them).
  const paper = type.columns.find((c) => c.x0 <= centre && centre <= c.x1) ?? type.text;
  const spanned = columnSpan(page, label);
  // A table's rules, three or more as long and set from one edge, are no
  // figure's formulas: in a table the column is its lines' (TypeWhich's
  // Fig. 17, a rule across it under each benchmark's rows).
  const ruled = page.drawn.filter((d) => across(d) && d.w >= 0.6 * (paper.x1 - paper.x0));
  const table = ruled.some((d) => ruled.filter((o) => Math.abs(o.x - d.x) <= 1 && Math.abs(o.w - d.w) <= 1).length >= 3);
  const column: [number, number] = spanned && table ? spanned : spanned ? [Math.min(spanned[0], paper.x0), Math.max(spanned[1], paper.x1)] : [paper.x0, paper.x1];
  const measure = column[1] - column[0];
  const wide = BAR_SHARE * measure;
  const widest = measure + 3 * label.size;
  // A label alone on its row at the column's left edge heads the rule
  // under it wherever the rule stands in the column (OOPSLA's "[Query]"
  // over a centred rule); a word in the text's face there, unbracketed,
  // opens a paragraph's line ("argument p and …") or ends one ("subtyping:"),
  // unless in capitals throughout, a colon closing it (small capitals
  // scaled from the text's face, "DATAPLANE:").
  const [colLeft, colRight] = column;
  // A premise clear to its right, rising into its row over the bar hard
  // under it, leaves it alone all the same (SDNRacer's HOST: level with
  // its first premise's top).
  const rising = (l: Line) => l.x0 >= label.x1 + label.size && l.top > label.top + 0.2 * label.size
    && page.drawn.some((d) => across(d) && d.w >= 2 * label.size && d.y >= l.bottom - 1 && d.y <= l.bottom + 1.5 * type.leading && d.x <= l.x0 + label.size && d.x + d.w >= l.x1 - label.size);
  // Labels set in a column of their own, two more at the label's left
  // edge and size, each bracketed or closed by a colon (a diagram's node
  // names are neither: v_f1 over v_f2 in a synthesis paper's Fig. 9),
  // head their rules from there however far in from the text's edge the
  // column stands ((Transform − single) to (Fusion 2) in Cartesian Hoare
  // Logic's Fig. 6, rules set far right of them); such a column is the
  // left edge of its own column of rules, what stands left of it
  // another's, and a label on its row another rule's (SDNRacer's TIME1 under BARRIERPOST:,
  // level with CONTROLLER: and its premise, Fig. 2 read in one column
  // under its caption across the page).
  const listed = page.lines.filter((l) => l !== label && !l.furniture && Math.abs(l.x0 - label.x0) <= 1 && Math.abs(l.size - label.size) <= 0.5 && Math.abs(l.top - label.top) <= 2 * OVER_REACH * type.leading
    && ((t) => t?.side === "whole" && t.bracketed === token.bracketed && (t.bracketed || Boolean(t.closed)))(tokenOf(l) ?? phraseOf(l, true))).length >= 2
    && (token.bracketed || Boolean(token.closed));
  const alone = ruleLines(page, label, type).every((l) => l === label || !onRow(l, label) || !sameColumn(page, l, label) || rising(l) || tokenOf(l)?.side === "whole" || (listed && l.x1 <= label.x0 - label.size));
  const margined = alone && (Math.abs(label.x0 - colLeft) <= slack || listed) && (token.bracketed || (Boolean(token.closed) && capitals(token.text)) || faceOf(label, token) !== family(type.font));
  // A bar as wide as the text could be a figure's own rule: it is a rule's
  // only with a conclusion centred under it and clearly shorter.
  // A conclusion the layout broke into pieces a big bracket apart is
  // measured whole (R-LOOP-REPEAT's "Γ, Δ, [for 𝑖 in 𝐼 do … end]ₚ ∥ ∏ …"
  // under a bar across the text).
  // Its pieces make up the row under the bar: a table's cells under its
  // rule stand columns apart.
  const pieced = (d: Drawn) => {
    const pieces = lines.filter((o) => !CAPTION.test(o.text) && o.top >= d.y - 1 && o.top <= d.y + 2 * type.leading && o.x0 < d.x + d.w && o.x1 > d.x);
    if (!pieces.length) return false;
    const first = Math.min(...pieces.map((o) => o.top));
    const taken = [pieces.find((o) => o.top === first)!];
    const near = (o: Line, t: Line) => level(o, t) && Math.max(o.x0, t.x0) - Math.min(o.x1, t.x1) <= 2.5 * label.size;
    for (let grew = true; grew;) {
      grew = false;
      for (const o of pieces) if (!taken.includes(o) && taken.some((t) => near(o, t))) { taken.push(o); grew = true; }
    }
    const [x0, x1] = [Math.min(...taken.map((t) => t.x0)), Math.max(...taken.map((t) => t.x1))];
    return pieces.every((o) => taken.includes(o) || o.top > first + 0.5 * type.leading) && Math.abs((x0 + x1) / 2 - (d.x + d.w / 2)) <= 2 * label.size && x1 - x0 <= 0.8 * d.w && x1 - x0 >= 0.3 * d.w;
  };
  const concluded = (d: Drawn) => lines.some((l) => !CAPTION.test(l.text) && l.top >= d.y - 1 && l.top <= d.y + 2 * type.leading && l.x0 < d.x + d.w && l.x1 > d.x
    && Math.abs((l.x0 + l.x1) / 2 - (d.x + d.w / 2)) <= 2 * label.size && l.x1 - l.x0 <= 0.8 * d.w);
  // A bar set close under its premises is no underline where a
  // conclusion as wide stands under it (CD-ST-DEF): text underlined runs
  // on past the stroke.
  // A line may reach the layout in pieces on one row, a big brace or
  // operator apart (ConstructTerm's "⟨t⟩ —Construct(k),G→" and its set of
  // edges): it fits, and is sized, as one.
  const joined = (l: Line, d: Drawn) => {
    const row = lines.filter((o) => onRow(o, l) && o.x0 >= d.x - label.size && o.x1 <= d.x + d.w + label.size);
    return { x0: Math.min(l.x0, ...row.map((o) => o.x0)), x1: Math.max(l.x1, ...row.map((o) => o.x1)) };
  };
  const fits = (l: { x0: number; x1: number }, d: Drawn) => l.x0 >= d.x - label.size && l.x1 <= d.x + d.w + label.size
    && (l.x1 - l.x0 >= 0.5 * d.w || Math.abs((l.x0 + l.x1) / 2 - (d.x + d.w / 2)) <= 2 * label.size);
  const fitting = (l: Line, d: Drawn) => fits(l, d) || fits(joined(l, d), d);
  // A table's figures ("2.59±0.05" under a best result's underline)
  // conclude nothing.
  const tabulated = (l: Line) => /^[\d\s.,:±%×+−–-]+$/u.test(l.text);
  const topping = (d: Drawn) => lines.some((l) => l.top >= d.y - 1 && l.top <= d.y + type.leading && fitting(l, d) && !tabulated(l));
  // ... and as wide as a column of text only between premises and a
  // conclusion that fit it, well short of the page's text (a figure's
  // own rule runs across it).
  const capping = (d: Drawn) => lines.some((l) => l.bottom <= d.y + 1 && l.bottom >= d.y - type.leading && fitting(l, d));
  // ... or drawn exactly as wide as the conclusion under it or a premise
  // over it, however wide (E-APP-FUNCTOR's across the column): a figure's
  // own rule is drawn to the figure, not to a line of it.
  const edge = (l: { x0: number; x1: number }, d: Drawn) => Math.abs(l.x0 - d.x) <= 0.5 * label.size && Math.abs(l.x1 - d.x - d.w) <= 0.5 * label.size;
  const sized = (d: Drawn) => topping(d) && capping(d) && lines.some((l) => ((l.top >= d.y - 1 && l.top <= d.y + type.leading) || (l.bottom <= d.y + 1 && l.bottom >= d.y - type.leading)) && (edge(l, d) || edge(joined(l, d), d)));
  // ... or with the label standing beside it, level with it.
  const besides = (d: Drawn) => Math.abs(d.y - mid) <= LEVEL * label.size && (d.x >= label.x1 - slack || d.x + d.w <= label.x0 + slack);
  // A label level with its bar may stand further off to its right (JFP's
  // \\infer sets T_Var an inch from its bar) where nothing but blank lies
  // between them. To its left too, a line of its own heading its rule
  // (a consolidation calculus's (Skip 1) to (If 2)), and anywhere in the
  // column where the label stands at its left edge, rules centred beside
  // a column of labels (CHL's (Lift) to (Loop)); not where something
  // stands on its row to its left but another label: a formula's last
  // piece ("&κfrac Φ" ending an axiom's row) or a bar's end hard by it
  // (Env's own, not the next rule's Const) has it. A review copy's line
  // numbers stand outside the column. A stroke the line under it runs on
  // past overlines a premise (CLS left of "‾TC′ᵢ : κ ⇝ A′ᵢ‾ ∈ Γ_C"), and a
  // token heading a line with more on it ("FLast = …") heads that row.
  // A label with a line just under it heads a rule of its own (DirVal, and
  // DirVar left of DirLet's bar); a row of accents' dots, the layout's
  // line of the next row's dotted letters, is no line (". . . . ." under
  // Terra's TYFUN1).
  const under = lines.filter((l) => l.top >= label.bottom - 1 && l.top <= label.bottom + 0.8 * type.leading && l.x0 < label.x1 && l.x1 > label.x0 && /[\p{L}\d]/u.test(l.text));
  const gapTo = (d: Drawn) => Math.max(0, d.x - label.x1, label.x0 - (d.x + d.w));
  const overrun = (d: Drawn) => lines.some((l) => l.top >= d.y - 1 && l.top <= d.y + type.leading && l.x0 < d.x + d.w && l.x1 > d.x && (l.x0 < d.x - 2 * label.size || l.x1 > d.x + d.w + 2 * label.size));
  // Another rule's conclusion on its row, hard under that rule's bar and
  // blank apart from the label, leaves it heading its own (SIG right of
  // Frag-Stmt's "(ℒ, 𝒜, 𝒫), 𝒢 ⊢ 𝑠 ⇝ 𝑠″" in Fig. 16 of a synchronization-
  // protocol paper, CCR right of Method's), where that bar is no step of a
  // derivation tree.
  const concludedElsewhere = (l: Line) => label.x0 - l.x1 >= 2 * label.size && page.drawn.some((e) => across(e) && e.w >= 2 * label.size && e.y <= l.top + 1 && e.y >= l.top - 0.5 * type.leading
    && e.x <= (l.x0 + l.x1) / 2 && e.x + e.w >= (l.x0 + l.x1) / 2 && e.x + e.w <= label.x0 - label.size
    && !derivation(page, e, lines, type, slack) && !stepInto(page, e, lines, type, slack));
  const leftmost = token.side === "whole" && !lines.some((l) => onRow(l, label) && sameColumn(page, l, label) && l.x1 <= label.x0 + tolerance(l, label) && l.x1 > colLeft - slack && tokenOf(l)?.side !== "whole" && !concludedElsewhere(l))
    && !page.drawn.some((o) => across(o) && Math.abs(o.y - mid) <= LEVEL * label.size && o.x + o.w <= label.x0 + slack && o.x + o.w >= label.x0 - 2 * slack);
  // Between the bar ending its left neighbour's rule and a bar to its
  // right, what stands on its row to its left is that rule's: the label
  // may head the bar to its right too, and findRules picks the side the
  // page's labels stand on (Sig between Frag-Stmt's bar and its own, labels
  // left of their bars in a synthesis paper's Fig. 16).
  const ended = page.drawn.filter((o) => across(o) && o.w >= 2 * label.size && Math.abs(o.y - mid) <= LEVEL * label.size && o.x + o.w <= label.x0 + slack && label.x0 - o.x - o.w <= FAR * label.size && !framed(page, o));
  const between = token.side === "whole" && !leftmost && ended.length > 0
    && !lines.some((l) => onRow(l, label) && sameColumn(page, l, label) && l.x1 <= label.x0 + tolerance(l, label) && l.x1 > colLeft - slack && tokenOf(l)?.side !== "whole"
      && !ended.some((o) => l.x0 >= o.x - slack && l.x1 <= o.x + o.w + slack));
  // ... unless that bar has a label of its own level past its end (Env
  // between its bar and Const's, Const after it).
  const ends = (d: Drawn) => lines.some((l) => l !== label && Math.abs((l.top + l.bottom) / 2 - d.y) <= LEVEL * label.size && l.x0 >= d.x + d.w - slack && l.x0 - d.x - d.w <= FAR * label.size && tokenOf(l)?.side === "whole");
  // Two rules to a row, each headed by its label: what stands to the
  // label's left is the first rule's, its own label heading the row at
  // the column's edge, set as this one is (def right of if's axiom,
  // Choreographing Effects' Figure 5).
  const second = token.side === "whole" && !leftmost && secondOnRow(page, label, token, lines, colLeft, slack);
  const heading = (d: Drawn) => (leftmost || second || (between && !ends(d))) && d.x >= label.x1 - slack && !overrun(d)
    && (gapTo(d) <= FAR * label.size || ((label.x0 - colLeft <= INDENT * label.size || listed) && d.x + d.w <= colRight + slack));
  // Or, unless something stands between, a column of labels flush at
  // their left, each left of its rule ("(If 3)" an inch left of its bar,
  // under "(If 2)").
  const edged = token.side === "whole" && lines.filter((o) => o !== label && Math.abs(o.x0 - label.x0) <= 1 && Math.abs(o.size - label.size) <= 0.5 && Math.abs(o.top - label.top) <= 12 * type.leading
    && tokenOf(o)?.side === "whole").length >= 2;
  // A label in a frame of its own is a label on either side of its bar
  // at any distance, blank between (Race-1 and Max-Par boxed at the
  // column's edge, their rules centred): it heads nothing under it.
  const boxed = framedLabel(page, label);
  const blankTo = (d: Drawn) => {
    const from = Math.min(label.x1, d.x + d.w), to = Math.max(label.x0, d.x);
    return (d.x + d.w <= label.x0 + slack ? gapTo(d) <= (boxed ? measure : FAR * label.size) : heading(d) || ((edged || boxed) && gapTo(d) <= (boxed ? measure : 2 * FAR * label.size))) && !under.length && !lines.some((l) => level(l, label) && l.x0 < to - 0.5 * label.size && l.x1 > from + 0.5 * label.size)
      && !page.drawn.some((o) => o !== d && across(o) && Math.abs(o.y - mid) <= LEVEL * label.size && o.x < to && o.x + o.w > from)
      // A stroke down the page between them parts two columns of rules
      // ([T-New] left of E-New's bar); a box's side round the label is none.
      && !page.drawn.some((o) => upright(o) && o.h >= label.size && o.y <= mid && o.y + o.h >= mid && o.x > from && o.x < to && !boxSide(page, o, label))
      // So does the gutter of a two-column page: a bar in the other column
      // is that column's (Terra's (LTDEFN) under its conclusion, level with
      // the rule closing the next column's figure; RSL's (ACQ-SPLIT) ending
      // its row, level with RMW-ACQ-SPLIT's bar across the gutter).
      && sameColumn(page, { ...label, x0: d.x, x1: d.x + d.w }, label);
  };
  // Another label standing between the label and a bar, over it, heads
  // that bar (SDNRacer's CONTROLPLANEFROM: over its own bar, level with
  // SWITCHCONTROLPLANE: at the margin across the page), as a bar across a
  // two-column page's gutter or a stroke down the page is the other
  // column's ([T-Read] in a column of labels ending rows, over E-Read's
  // bar past the figure's rule between its columns).
  const otherColumn = (d: Drawn) => !sameColumn(page, { ...label, x0: d.x, x1: d.x + d.w }, label)
    || page.drawn.some((o) => upright(o) && o.h >= 2 * type.leading && o.x > label.x1 && o.x < d.x && o.y <= label.top && o.y + o.h >= d.y);
  const fronted = (d: Drawn) => lines.some((l) => l !== label && l.x0 >= label.x1 && l.x0 < d.x && l.x1 > d.x && l.top < d.y && l.top >= label.top - type.leading && tokenOf(l)?.side === "whole");
  // What counts as a rule's bar (rule.bar).
  // A short bar (an axiom's, as wide as its one-symbol conclusion) is a
  // bar only level with the label or under it; a stroke that touches the
  // line over it is a bar only with a conclusion centred under it.
  // Further down, a bar ends a stack of premises that runs unbroken from
  // the label, each line hard under the last (a specification's
  // precondition, nine lines in braces over FUTURE-ITER-SPEC's bar).
  const unbroken = (d: Drawn) => {
    const stack = lines.filter((l) => l !== label && l.bottom > label.bottom && l.bottom < d.y + 1 && l.x0 < d.x + d.w && l.x1 > d.x).sort((a, b) => a.top - b.top);
    let end = label.bottom;
    for (const l of stack) { if (l.top - end > 0.5 * type.leading) return false; end = Math.max(end, l.bottom); }
    return d.y - end <= 0.5 * type.leading;
  };
  // Under the label, a bar as wide as the one line under it is an
  // axiom's however short (Ctx-Empty's "⊢ ·").
  const matched = (d: Drawn) => lines.some((l) => l.top >= d.y - 1 && l.top <= d.y + type.leading && Math.abs(l.x0 - d.x) <= 1 && Math.abs(l.x1 - d.x - d.w) <= 1);
  // A bar as wide as the column divides nothing where it is drawn to its
  // premises or conclusion, however short the conclusion centred under it
  // (REL-COUPLE-TAPE-L's premises end to end over "Δ ⊨ e ≲ K′[rand(N)] : τ"),
  // or where a conclusion in pieces makes up the row under it (pieced).
  // A bar drawn to its premises' ends, its conclusion centred under it
  // and narrower, is a rule's however wide: a figure filling a page
  // sets no line of the text's width to measure it by (tinv-open's
  // premises "N ⊆ E  atomic(e)  uniform(I)  {P ∗ …}" in Iron's Fig. 4).
  const fitted = (d: Drawn) => d.w <= type.text.x1 - type.text.x0 + 3 * label.size && ((over) => over.length > 0 && Math.abs(Math.min(...over.map((l) => l.x0)) - d.x) <= 1.5 && Math.abs(Math.max(...over.map((l) => l.x1)) - d.x - d.w) <= 1.5)(lines.filter((l) => l.bottom <= d.y + 1 && d.y - l.bottom <= 0.5 * type.leading && l.x0 < d.x + d.w && l.x1 > d.x))
    && lines.some((l) => l.top >= d.y - 1 && l.top - d.y <= 0.5 * type.leading && Math.abs((l.x0 + l.x1) / 2 - d.x - d.w / 2) <= 2 * label.size && l.x1 - l.x0 <= 0.8 * d.w);
  // A stroke ending just short of the label, level with it, is named by
  // it however wide: a slide's derivation runs wider than the formulas
  // its column is measured by (WP-SEQ at its last bar's end).
  const named = (d: Drawn) => besides(d) && label.x0 - d.x - d.w >= -1 && label.x0 - d.x - d.w <= 2 * label.size;
  const near = drawnAt(page.drawn, -Infinity, Infinity, label.top - OVER_REACH * type.leading, label.bottom + 2 * OVER_REACH * type.leading, label.size).filter((d) => across(d) && (d.w <= widest || fitted(d) || named(d)) && !gridded(page, d) && (d.w >= 2 * label.size || (d.w >= 1.3 * label.size && (besides(d) || d.y >= label.bottom - 1)) || (d.w >= label.size && d.y >= label.bottom - 1 && matched(d)))
    && (d.w <= wide || concluded(d) || pieced(d) || besides(d) || sized(d) || (topping(d) && capping(d) && d.w <= HUGGED * (type.text.x1 - type.text.x0)))
    && d.y >= label.top - OVER_REACH * type.leading && (d.y <= label.bottom + OVER_REACH * type.leading || (d.y <= label.bottom + 2 * OVER_REACH * type.leading && unbroken(d)))
    && ((d.x <= label.x1 + 2 * slack && d.x + d.w >= label.x0 - 2 * slack) || (besides(d) && blankTo(d)) || (margined && d.y > label.bottom && d.x >= label.x0 && d.x + d.w <= colRight + slack && !fronted(d) && !otherColumn(d))) && !framed(page, d) && (!dividing(page, d, type) || (besides(d) && blankTo(d) && capping(d)) || sized(d) || (pieced(d) && capping(d))) && !overline(page, d, type) && !struck(page, d) && (!underline(page, d) || concluded(d) || topping(d)) && !inProse(page, d, type));
  const bars = near.filter((d) => d.y >= label.top - NEAR_BAR * type.leading && d.y <= label.bottom + NEAR_BAR * type.leading)
    .sort((a, b) => Math.abs(a.y - mid) - Math.abs(b.y - mid) || gapTo(a) - gapTo(b));
  // The nearest bar under the label, for a label standing over its premises.
  const aside = (d: Drawn) => Math.abs(d.x + d.w / 2 - (label.x0 + label.x1) / 2);
  const below = near.filter((d) => d.y >= label.bottom - 1).sort((a, b) => (Math.abs(a.y - b.y) > 1 ? a.y - b.y : aside(a) - aside(b)));
  // A line hard under another label is that label's premise, on no row
  // of this one's (HThunk-Force's precondition, set lower beside
  // HThunk-Consequence), unless it shares the label's baseline (a
  // table's cells, each under the one over it).
  const headedBy = (l: Line) => lines.some((o) => o !== label && o.top < l.top && l.top - o.bottom <= 0.5 * type.leading && o.x0 < l.x1 && o.x1 > l.x0 && tokenOf(o)?.side === "whole");
  const lowered = (l: Line) => headedBy(l) && Math.abs(l.baseline - label.baseline) > 1;
  // A label ending its line ends its row, one heading its line heads it:
  // what stands past it is the next rule's ("∀a. a ⊑ a  (ora-⊑-refl)" past
  // "… = a · (b · c)  (ora-assoc)", two axioms to a row).
  const [spanStart, spanEnd] = spanOf(label, token);
  const past = (l: Line) => (token.side === "tail" && l.x0 >= spanEnd - tolerance(l, label)) || (token.side === "head" && l.x1 <= spanStart + tolerance(l, label));
  // A premise hard over a bar another label stands beside, no step of a
  // derivation, is that rule's, on no row of this one's (R-CAST's "Γ ⊢ K.H(l): S; S ≤ T" level with
  // Q-CAST, whose axiom stands under it).
  const claimedElsewhere = (l: Line) => drawnAt(page.drawn, (l.x0 + l.x1) / 2, (l.x0 + l.x1) / 2, l.bottom - 1, l.bottom + 0.8 * type.leading).some((d) => across(d) && d.w >= 2 * label.size && d.y >= l.bottom - 1 && d.y <= l.bottom + 0.8 * type.leading && d.x <= (l.x0 + l.x1) / 2 && d.x + d.w >= (l.x0 + l.x1) / 2
    && (d.x > label.x1 || d.x + d.w < label.x0) && !derivation(page, d, lines, type, slack) && !stepInto(page, d, lines, type, slack) && lines.some((o) => o !== label && tokenOf(o)?.side === "whole" && Math.abs((o.top + o.bottom) / 2 - d.y) <= LEVEL * o.size
      && ((o.x1 <= d.x + slack && d.x - o.x1 <= 2 * o.size) || (o.x0 >= d.x + d.w - slack && o.x0 - d.x - d.w <= 2 * o.size)))
    // ... or a hyphenated name over that bar from its left end, alone on
    // its line, hard over the premise centred over the bar (Mixtris's
    // Wp-load over "ℓ ↦ 𝑣", level with Wp-alloc heading its axiom; "is_var"
    // heads its row of a signature, a table's "k-depth" its row).
    || lines.some((o) => o !== label && o.bottom <= l.top + 1 && l.top - o.bottom <= 0.8 * type.leading && Math.abs(o.x0 - d.x) <= 2 * o.size && Math.abs((l.x0 + l.x1) / 2 - d.x - d.w / 2) <= 2 * o.size && l.x0 >= o.x0 + 2 * o.size && !onRow(o, label) && ((t) => t?.side === "whole" && HYPHEN.test(fold(t.text)))(tokenOf(o))
      && !lines.some((r) => r !== o && onRow(r, o) && r.x0 >= o.x1 - 1 && r.x0 - o.x1 <= 4 * o.size)));
  // A star set level with a bar's right end, hard by it, marks that bar
  // (Mixtris's Wp-load, Wp-store and Wp-free, each bar ending in "∗", on
  // Wp-alloc's row): no term of a row.
  const marking = (l: Line) => /^\s*[∗*]\s*$/u.test(l.text) && page.drawn.some((d) => across(d) && d.w >= 2 * label.size && d.y >= l.top && d.y <= l.bottom + 1
    && l.x0 >= d.x + d.w - 0.5 * l.size && l.x0 - d.x - d.w <= l.size);
  let row = lines.filter((l) => onRow(l, label) && sameColumn(page, l, label) && !lowered(l) && !past(l) && !claimedElsewhere(l) && !marking(l) && !fenceOf(page, label).includes(l));
  // A stroke down a figure parting it in two halves, crossing the label's
  // row, parts the row: what lies past it is the other half's, where the
  // label's own half holds lines set with it (a C11 paper's Figure 5, its
  // axioms set on either side of a rule down its middle: "(ConsSC)" left
  // of it, level with its two-line axiom, "(CohWW)"'s row right of it),
  // the labels ending the rows of each half: at the stroke, or past it at
  // the column's edge, and the other half labelled so too. A row wholly
  // past it, nothing level with the label on its side, is a panel's or a
  // listing's (walled), as is a word inside a panel (a diagram's "rf" by
  // its arrow) and a program's label beside its threads' bars ("(LBfd)"
  // after "𝑥 := 𝑦;"). A label ending its own line has its formula there
  // ("(ConsRF)" after its axiom, "(CohRW)"'s row past the stroke).
  const rightEdge = columnRight(page, label);
  const alike = (l: Line) => ((t) => t?.side === "whole" && t.bracketed === token.bracketed && Math.abs(l.size - label.size) <= 0.5 && faceOf(l, t) === faceOf(label, token))(tokenOf(l));
  const walls = token.side !== "head" ? page.drawn.filter((d) => upright(d) && d.h >= 3 * label.size && d.y <= mid && d.y + d.h >= mid && !boxSide(page, d, label)
    && ((d.x >= label.x1 && d.x - label.x1 <= 2 * label.size) || (d.x <= label.x0 && rightEdge !== null && label.x1 >= rightEdge - label.size))
    && lines.some((l) => l.top >= d.y - 1 && l.bottom <= d.y + d.h + 1 && (d.x >= label.x1 ? l.x0 >= d.x : l.x1 <= d.x) && alike(l))) : [];
  const walledOff = (l: Line) => walls.some((wall) => (wall.x >= label.x1 ? l.x1 > wall.x : l.x0 < wall.x));
  const halved = row.some(walledOff) && (token.side === "tail" || lines.some((l) => l !== label && !walledOff(l) && level(l, label) && sameColumn(page, l, label)));
  if (halved) row = row.filter((l) => !walledOff(l));
  // A conclusion stands under a bar; an axiom's has nothing over it.
  // The conclusion sits within the bar's span, the bar being as wide as
  // the widest of premises and conclusion: a plot's tick labels and a
  // caption run past a legend's line sample.
  const concluded1 = (bar: Drawn) => {
    const spans = (l: Line) => l.x0 < bar.x + bar.w && l.x1 > bar.x;
    // A conclusion run into the next column's line on the left starts at
    // the bar an em clear of it (DISP's), the label on the bar's right:
    // one on its left would stand in the column's line.
    // So does one run on from a neighbour's under a label over the bar.
    const starts = (l: Line) => l.x0 >= bar.x - 2 * label.size || ((label.x0 >= bar.x + bar.w - slack || label.x0 >= bar.x - 2 * label.size) && pieceAt(l, bar.x, label.size) !== null);
    return lines.some((l) => spans(l) && !captioned(page, l) && l.top >= bar.y - 1 && l.top <= bar.y + 2 * type.leading && starts(l) && l.x1 <= bar.x + bar.w + 2 * label.size);
  };
  // A bracketed hyphenated name ending its formula's row, a table's rule
  // past it, ends an axiom in a table of axioms: the rule parts it from
  // the next column, not from its formula, and the rules over and under
  // its row part rows (Px86's Fig. 10, "(tso-po)" after "([𝑊 ∪ 𝑈 ∪ 𝑅];
  // po; …) ⊆ tso", left of the column of figures checking it, "A1–C4");
  // its row is what stands before the rule past it.
  const ruledPast = token.side === "whole" && token.bracketed && HYPHEN.test(fold(token.text)) ? page.drawn.filter((d) => upright(d) && d.h >= label.size && d.y <= mid && d.y + d.h >= mid && !boxSide(page, d, label) && d.x >= label.x1 - 1 && d.x <= label.x1 + 3 * label.size) : [];
  const before = ruledPast.length ? row.filter((l) => l.x1 <= Math.min(...ruledPast.map((d) => d.x)) + 1) : [];
  const tabled = before.some((l) => l.x1 <= label.x0 && RELATION.test(relational(l).text)) && !walled(page, label, spanOf(label, token), before);
  if (tabled) row = before;
  // A token between two rules of one span, the upper right over it, sits
  // in a table's header band (rule.cell).
  const banded = !tabled && page.drawn.some((top) => across(top) && top.y < label.top && top.y >= label.top - 0.8 * type.leading && top.x <= label.x0 + 1 && top.x + top.w >= label.x1 - 1 && !framed(page, top)
    && page.drawn.some((b) => b !== top && across(b) && b.y > label.bottom - 1 && b.y <= label.bottom + 2 * type.leading && Math.abs(b.x - top.x) <= 1 && Math.abs(b.w - top.w) <= 1 && top.w >= 4 * label.size));
  if (banded) return { category: "cell", bar: null, row, side: "over" };
  // Under the label's row, beside the label's own column, stand
  // numerals, a row's heading at most to their left: the row heads a
  // table's columns ("MLKit" over its timings, "Program/Compiler" over
  // counts), however its cells are ruled. A review copy's line numbers,
  // outside the text column, are no cells ("446" left of Base-Trans,
  // "1846" and "1847" left of FLD-2's row).
  const cells = lines.filter((l) => l.top >= label.bottom - 1 && l.top <= label.bottom + 1.5 * type.leading && sameColumn(page, l, label) && (l.x1 <= label.x0 || l.x0 >= label.x1) && l.x1 > colLeft - slack && l.x0 < colRight + slack);
  const figures = cells.filter((l) => NUMERALS.test(l.text));
  if (token.side === "whole" && figures.length >= 2 && cells.every((l) => figures.includes(l) || figures.every((f) => l.x1 <= f.x0))) return { category: "cell", bar: null, row, side: "over" };
  // A bar with a label of its own set beside it (SSub_Refine) is that
  // label's rule: a label over it is the axiom's under the rule above.
  const claimed = (bar: Drawn) => lines.some((l) => !unclaimed.has(l) && Math.abs((l.top + l.bottom) / 2 - bar.y) <= LEVEL * label.size && l.x0 >= bar.x + bar.w - slack && l.x0 - bar.x - bar.w <= 2 * label.size
    && Math.abs(l.size - label.size) <= 0.5 && tokenOf(l)?.side === "whole" && faceOf(l) === faceOf(label));
  const beside: Setting[] = [];
  for (const bar of bars) {
    if (!concluded1(bar)) continue;
    // Raised onto the last premise's line, an em clear of it, its right
    // edge at the bar's end (Oxidizing OCaml's CASE): beside it all the
    // same. A table's header over its rule has no premise beside it, and
    // a bar with its own label level beside it (Cex-Emp) is that one's.
    const perched = token.side === "whole" && !claimed(bar) && !RELATION.test(label.text) && row.some((l) => l.x1 <= label.x0 && RELATION.test(l.text)) && row.every((l) => l.x1 <= label.x0 - label.size || l.x0 >= label.x1) && label.x0 > bar.x && Math.abs(label.x1 - bar.x - bar.w) <= 2 * slack && bar.y >= label.bottom - 1 && bar.y - label.bottom <= 0.5 * type.leading;
    if (perched) beside.push({ category: "beside", bar, row, side: "right", perched, derived: derivation(page, bar, lines, type, slack), step: stepInto(page, bar, lines, type, slack) });
    else if (Math.abs(bar.y - mid) <= LEVEL * label.size) {
      // Level with the bar: beside it, or a cell over a table's rule.
      // A premise's overline running under the label is neither, nor
      // one the label only clips (a table's header stands over its rule).
      if (label.x0 < bar.x + bar.w - slack && label.x1 > bar.x + slack) {
        // Hard under a rule that starts where it does and runs well past
        // it, the label heads a ruled table's first row, beside no other
        // bar ("Variables" under Namespaces' rule, Constructs' rule to
        // its left).
        const under = bar.y <= label.top + 1 && Math.abs(label.x0 - bar.x) <= slack && bar.x + bar.w >= label.x1 + 2 * label.size;
        if (under) return { category: "cell", bar, row, side: "over" };
        if (hugs(page, bar, type) || Math.min(label.x1, bar.x + bar.w) - Math.max(label.x0, bar.x) < 0.5 * (label.x1 - label.x0)) continue;
        return { category: "cell", bar, row, side: "over" };
      }
      const right = bar.x + bar.w <= label.x0 + slack;
      // Second on a row of rules headed by their labels, with a formula
      // past it, the label heads that formula: the bar on its left is the
      // rule before it's (BOTTOM right of P-DEF's bar, over "⊥ ⊥ ↦ ⊥",
      // Choreographing Effects' Figure 9).
      // The formula may run on in the label's own line ("bottom ⊥ ⊥ ↦ ⊥").
      const past = token.side === "head" || lines.some((l) => l !== label && onRow(l, label) && sameColumn(page, l, label) && l.x0 >= label.x1 - tolerance(l, label) && tokenOf(l)?.side !== "whole");
      if (right && past && (second || (token.side === "head" && secondOnRow(page, label, token, lines, colLeft, slack)))) continue;
      // Wholly under the bar, the bar reaching over it, the label stands
      // among what the bar concludes, not beside it ("pgn", first of a
      // plot's tick labels under its axis).
      if (label.top >= bar.y - 0.5 && Math.min(label.x1, bar.x + bar.w) - Math.max(label.x0, bar.x) > tolerance(label, label)) continue;
      // A word set into a rule, the bar touching it on both sides, heads a
      // group ("——— Structural ———"); a rule's label has a gap on its side.
      const touching = (d: Drawn) => across(d) && Math.abs(d.y - bar.y) <= 1
        && (Math.abs(d.x - label.x1) <= TOUCH * label.size || Math.abs(d.x + d.w - label.x0) <= TOUCH * label.size);
      const goesOn = touching(bar) && page.drawn.some((d) => d !== bar && touching(d));
      if (goesOn) return { category: "group", bar, row, side: right ? "right" : "left" };
      // To the left of a stroke with nothing over it that runs straight
      // into a wider bar under it, the label heads the rule: the stroke is
      // its premise's overline (LIST's "‾Δ ⊢ Aᵢ : K‾").
      const bare = !lines.some((l) => l !== label && l.bottom <= bar.y + 1 && l.bottom >= bar.y - type.leading && l.x0 < bar.x + bar.w && l.x1 > bar.x);
      if (!right && bare && stepInto(page, bar, lines, type, slack)) continue;
      // Two sizes or more from the label, a stroke past a bar just under
      // the label spanning it is another rule's: the label stands over
      // that bar (M-Interface beside M-Struct's "‾η ⊢ τ ↦ t†‾"). A stroke
      // running on under the bar as well is the figure's own rule under
      // its last row ((Loop) and MAX-PAR over the rule closing their figure).
      const far = (right ? label.x0 - bar.x - bar.w : bar.x - label.x1) >= 2 * label.size;
      const closing = (d: Drawn) => d.x <= Math.min(bar.x, label.x0) + slack && d.x + d.w >= Math.max(bar.x + bar.w, label.x1) - slack;
      if (far && !edged && page.drawn.some((d) => d !== bar && across(d) && !framed(page, d) && !dividing(page, d, type) && !closing(d) && d.y > label.bottom - 1 && d.y - label.bottom <= 2 * type.leading && d.x <= label.x0 + slack && d.x + d.w >= label.x1)) continue;
      beside.push({ category: "beside", bar, row, side: right ? "right" : "left", derived: derivation(page, bar, lines, type, slack), step: stepInto(page, bar, lines, type, slack) });
    }
  }
  // Level with a bar on either side (TypeWhich sets Id's rule, "Const" and
  // its rule on one row), the label stands on the side the paper's other
  // labels do: findRules picks, so the other side is kept.
  if (beside.length) {
    // A bar found only as the one past a neighbour's rule is the other
    // side's choice, never the first.
    if (between && beside.length > 1 && beside[0].side === "left") beside.push(beside.shift()!);
    const other = beside.find((s) => s.side !== beside[0].side);
    return other ? { ...beside[0], other } : beside[0];
  }
  // A bar a wider one runs under, from its left edge, its conclusion the
  // one row between, may end a premise's own derivation (PGM-DT-TT): the
  // rule's is the wider where the label stands over it.
  const oneRow = (between: Line[]) => between.length > 0 && Math.max(...between.map((l) => l.top)) - Math.min(...between.map((l) => l.top)) < 0.5 * type.leading;
  const main = (bar: Drawn): Drawn => {
    const wider = near.find((d) => d.y > bar.y && d.y - bar.y <= 2 * type.leading && d.x <= bar.x + 2 && d.x + d.w >= bar.x + bar.w - 2 && d.w >= bar.w + label.size && concluded1(d) && concludes(page, d, type)
      && oneRow(lines.filter((l) => l.top > bar.y - 1 && l.bottom < d.y + 1 && l.x0 < bar.x + bar.w && l.x1 > bar.x)));
    return wider ? main(wider) : bar;
  };
  // On its own line over the premises, aligned with the rule's left edge
  // or its middle: mathpar's label, as far up as the premises stack.
  // A stroke with nothing between it and the label that runs straight
  // into a wider bar under it is a premise's overline (ROW's "‾Γ ⊢ ξᵢ : L‾").
  const overlining = (d: Drawn) => !lines.some((l) => l !== label && l.top >= label.bottom - 1 && l.bottom <= d.y + 1 && l.x0 < d.x + d.w && l.x1 > d.x)
    && Boolean(stepInto(page, d, lines, type, slack));
  for (const bar of below.flatMap((lower) => (claimed(lower) || overlining(lower) ? [] : main(lower) === lower ? [lower] : [main(lower), lower]))) {
    const spans = (l: Line) => l.x0 < bar.x + bar.w && l.x1 > bar.x;
    const under = concluded1(bar);
    // A line the layout ran on from a neighbour's, a blank apart, starts
    // at its piece at the bar (Wp-load's "wp !ℓ {…}" after Wp-alloc's axiom
    // on one baseline).
    const fits = (l: Line) => (l.x0 >= bar.x - 2 * label.size || (pieceAt(l, bar.x, label.size) ?? -Infinity) >= bar.x - 2 * label.size) && l.x1 <= bar.x + bar.w + 2 * label.size;
    // The conclusion under the bar fits it: a table's header runs past
    // the rule over its column.
    const spanning = lines.filter((l) => spans(l) && !captioned(page, l) && l.top >= bar.y - 1 && l.top <= bar.y + 2 * type.leading);
    const first = Math.min(...spanning.map((l) => l.top));
    const concluding = spanning.filter((l) => l.top <= first + 0.5 * type.leading);
    // Nothing else on the label's row reaches over the bar, a bracketed
    // heading at the margin aside ("(Moving)") and the premises the
    // label heads ("Assume  Γ ⊨ e ⇓ z"); accents and braces the layout
    // sets as lines of their own block nothing, nor a big operator rising
    // to the label (a ⋀ its font maps to "Û").
    // A side condition set further along a premise the label heads, on
    // its baseline, is one more premise ("𝑖 ∈ 1..𝑛" beside Join's), but
    // where the row fills the bar end to end the token is its first
    // premise ("Γ RRG" over param's bar).
    const led = (l: Line) => spans(l) && RELATION.test(l.text) && l.x0 >= label.x1 - tolerance(l, label) && fits(l);
    const reach = [label, ...row.filter(spans)];
    const filled = Math.abs(Math.min(...reach.map((l) => l.x0)) - bar.x) <= 2 * label.size && Math.abs(Math.max(...reach.map((l) => l.x1)) - bar.x - bar.w) <= 2 * label.size;
    const along = (l: Line) => !filled && row.some((h) => h !== l && led(h) && h.x1 <= l.x0 && Math.abs(h.baseline - l.baseline) <= 0.5);
    // A fraction's numerator rising into the label's row, over its own
    // stroke under the label and a denominator hard under that, centred
    // on it, is a premise's ("(M−N)/(M+1)" in wp-couple-rand-rand-err-le's
    // first premise); a letter over an arrow is none.
    const middle = (x0: number, x1: number) => (x0 + x1) / 2;
    const numerator = (l: Line) => page.drawn.some((d) => d !== bar && across(d) && !framed(page, d) && d.y > label.bottom && d.y < bar.y - 1 && d.y >= l.bottom - 0.5 * label.size && d.y <= l.bottom + 1
      && Math.abs(middle(l.x0, l.x1) - middle(d.x, d.x + d.w)) <= label.size && d.w <= l.x1 - l.x0 + label.size
      && lines.some((u) => u.top >= d.y - 1 && u.top <= d.y + 0.5 * label.size && Math.abs(middle(u.x0, u.x1) - middle(d.x, d.x + d.w)) <= label.size));
    const blocks = (l: Line) => spans(l) && /[\p{L}\d]/u.test(l.text) && !numerator(l) && !(margined && rising(l) && fits(l)) && !(l.text.trim().length === 1 && l.runs.every((r) => EXTENSION.test(r.font))) && !/^\s*[[(].*[\])]\s*$/.test(l.text) && (l.x0 < label.x1 - tolerance(l, label) || !fits(l) || !(RELATION.test(l.text) || along(l)) || GRAMMAR.test(l.text));
    const heads = row.some(led);
    // A label at the margin heads the first bar under it only: bars
    // stacked over this one are a derivation's ("Θ₂ = …" over Fig. 9).
    const stacked = page.drawn.some((d) => d !== bar && across(d) && d.w >= 2 * label.size && d.y > label.bottom - 1 && d.y < bar.y - 1 && d.x < bar.x + bar.w && d.x + d.w > bar.x);
    // ... and the first bar on its row to its right: MT-Abs's is not
    // MT-Expand's, two rules along.
    const skipped = page.drawn.some((d) => d !== bar && across(d) && d.w >= 2 * label.size && Math.abs(d.y - bar.y) <= 1 && d.x >= label.x0 - slack && d.x < bar.x);
    // Flush with the right end of a bar reaching well left of it, a
    // hyphenated name set at a column's right edge heads the rule under it
    // too ([E-Partition] and [E-Unpack] over their premises in Aiken's
    // Figure 4; a word there titles a group, "(Kinding)"), where no premise
    // stands hard over it: [E-Call] beside its second premise ends a row of them.
    // A line hard under another stroke is that rule's conclusion.
    const topped = lines.some((l) => spans(l) && l.bottom <= label.top + tolerance(l, label) && label.top - l.bottom <= 0.5 * type.leading
      && !page.drawn.some((d) => d !== bar && across(d) && d.y <= l.top + 1 && l.top - d.y <= 0.8 * type.leading && d.x < l.x1 && d.x + d.w > l.x0));
    // Nor does a heading over another label of the bar ("(Type Checking)"
    // right-aligned over T-SUB).
    const relabels = lines.some((l) => l !== label && l.top >= label.bottom - 1 && l.bottom <= bar.y + 1 && spans(l) && tokenOf(l)?.side === "whole");
    const flushRight = HYPHEN.test(fold(token.text)) && label.x0 >= bar.x + 2 * label.size && Math.abs(label.x1 - bar.x - bar.w) <= 2 * label.size && !topped && !relabels;
    const aligned = Math.abs(label.x0 - bar.x) <= 2 * label.size || Math.abs((label.x0 + label.x1) / 2 - (bar.x + bar.w / 2)) <= 2 * label.size || flushRight
      || (heads && label.x0 >= bar.x - 2 * label.size && label.x1 <= bar.x + bar.w) || (margined && bar.x >= label.x0 - slack && !stacked && !skipped);
    // The premises between the label and the bar stand over the bar; a
    // listing's lines run past a rule drawn under it.
    const between = lines.filter((l) => l.top >= label.bottom - tolerance(l, label) && l.bottom <= bar.y + 1 && spans(l));
    const overhangs = between.some((l) => !fits(l)) || concluding.some((l) => !fits(l));
    // A hyphenated, spaced or symbol name between them, set smaller than
    // the label, labels the bar itself: the label over it heads the group
    // ("Implements" over <:-Param; a premise "strongly-stuck(e)" is set
    // as the text is).
    const relabelled = between.some((l) => { const t = tokenOf(l); return t?.side === "whole" && l.size < label.size - 0.5 && ["hyphen", "spaced", "symbol"].includes(shapeOf(fold(t.text)) ?? ""); });
    // The premises stand in one stack from the label to the bar: a blank
    // line's height between parts the label's own barless row from the
    // next rule's premises (NB-BIGMIX over an unlabelled rule).
    const stack = [label, ...between].sort((a, b) => a.top - b.top);
    const gapped = stack.some((l, i) => i > 0 && l.top - Math.max(...stack.slice(0, i).map((o) => o.bottom)) > type.leading);
    // Another label set as this one is, between them, heads the bar: this
    // label's rule is set without one (HOARE-UNITARY over HOARE-MEASURE,
    // both barless, over HOARE-SEQ's bar).
      const headed = between.some((l) => { const t = tokenOf(l); return t?.side === "whole" && Math.abs(l.size - label.size) <= 0.5 && faceOf(l) === faceOf(label) && shapeOf(fold(t.text)) === shapeOf(fold(token.text)); });
    // No other bar between the label and this one spans the label, but a
    // premise's own: the label is that rule's, or its premise.
    const barred = drawnAt(page.drawn, label.x0, label.x1, label.bottom - 1, bar.y).some((d) => d !== bar && across(d) && main(d) !== bar && d.w >= 2 * label.size && d.y > label.bottom - 1 && d.y < bar.y && d.x < label.x1 && d.x + d.w > label.x0 && !overline(page, d, type)
      && !lines.some((l) => l.top < d.y && d.y < l.bottom && l.x0 <= d.x + 1 && d.x + d.w <= l.x1 + 1));
    // A relation on the label's row clear of the bar is the row the
    // label heads ("(tapp)" over the next figure's rule); a premise over a
    // bar of its own is the next rule's (ENV-R-KVAR's beside ENV-R-EMPTY).
    const premised = (l: Line) => page.drawn.some((d) => d !== bar && across(d) && d.y >= l.bottom - 1 && d.y <= l.bottom + type.leading && d.x <= (l.x0 + l.x1) / 2 && d.x + d.w >= (l.x0 + l.x1) / 2);
    // ... nor is one hard under another label, that label's premise
    // (POOL-RUN-SPEC's "model t ∗" beside POOL-CREATE-SPEC).
    const rowed = row.some((l) => !spans(l) && l.x0 >= label.x1 - tolerance(l, label) && l.x0 - label.x1 <= 4 * label.size && RELATION.test(l.text) && !premised(l) && !headedBy(l));
    // Three plain upright words or more with no relation or formula under
    // the bar are a table's subheadings ("LOC Spec Time (s)" under Flux's rule) or a
    // plot's axis labels ("pgn ppm sexp" under ParTS's legend swatch),
    // on one line or each word a line of its own; a Greek letter makes
    // them a formula whose braces the layout set apart ("clwp π₁(v, w) Φ"
    // under fst-clwp's bar).
    // A lone constant ("False", "Proph") concludes all the same, as does
    // a word among bare letters ("clwp 𝑒 {𝑥. 𝑄}" under inv-open-clwp's bar,
    // its braces set apart, every letter upright): a heading's words are
    // words ("Synthetiq (s)").
    // Braces set as lines of their own round its words make it a formula
    // (inv-open-clwp's "clwp 𝑒 {𝑥. 𝑄}").
    const braced = (l: Line) => lines.some((o) => o !== l && /[{}⟨⟩]/u.test(o.text) && STRETCHED.test(o.text) && level(o, l) && o.x0 >= l.x0 - label.size && o.x1 <= l.x1 + label.size);
    const worded = concluding.length > 0 && concluding.every((l) => /\p{L}{3}/u.test(l.text) && !braced(l) && (l.text.trim().split(/\s+/).length >= 3 || concluding.length >= 3)
      && l.text.trim().split(/\s+/).filter((w) => /^\p{L}[.,]?$/u.test(w)).length < 2 && l.text.split(/\s+/).every((w) => /^[\p{L}\d().,%-]*$/u.test(w))
      && !/[\u{1D400}-\u{1D7FF}\p{Script=Greek}]/u.test(l.text) && l.runs.every((r) => !/\p{L}/u.test(r.text) || (!ITALIC.test(r.font) && !SYMBOLIC.test(r.font) && !MONO.test(r.font))));
    // A token centred hard over the bar, nothing between, is its premise
    // ("is_mask(𝑡)" over "is_mask(nested(𝑡))"): a label over its rule stands
    // over the premises, or flush with the bar's start.
    // A label on its premises' row ("Join" heading "Nbind(…) ⇒ …") heads them.
    const premise = !between.length && !row.some(spans) && bar.y - label.bottom <= 0.6 * type.leading && Math.abs(label.x0 - bar.x) > 2 * label.size
      && Math.abs((label.x0 + label.x1) / 2 - (bar.x + bar.w / 2)) <= 2 * label.size;
    // A table's row under the bar concludes nothing: three pieces or more
    // along it, each a blank apart, two of them cells of words or figures
    // ("0 (0)  1 (0)  - -" under Approach's rule, "lines  functions
    // branches" under Z3's); nor do columns of figures just under it
    // ("3 3", "- 4", "4 55.9" under T-depth's). The label heads the
    // table's columns (rule.cell).
    const cellsAlong = [...concluding].sort((a, b) => a.x0 - b.x0);
    const spread = cellsAlong.length >= 3 && cellsAlong.every((l, i) => i === 0 || l.x0 - cellsAlong[i - 1].x1 >= label.size);
    const tabled = (spread && cellsAlong.filter(cellular).length >= 2)
      || lines.filter((l) => spans(l) && l.top > bar.y && l.top <= bar.y + 3 * type.leading && tallied(l)).length >= 3;
    if (under && aligned && tabled) return { category: "cell", bar, row, side: "over" };
    // A token on a grammar's row is a term of the production, over its
    // own overline ("f:ftypm" over "{f := g}", both beside "fenv ::="),
    // and one over productions heads a list of the grammar's ("rules:"
    // over "Property → x" and "Property → y"): no rule's.
    const produced = [...row, ...concluding].some((l) => GRAMMAR.test(l.text) || signColumn(l, page, type));
    if (under && token.side === "whole" && aligned && !premise && !overhangs && !worded && !relabelled && !headed && !gapped && !barred && !rowed && !row.some(blocks)) return produced ? { category: "comment", bar: null, row, side: "right" } : { category: "over", bar, row, side: "over", derived: derivation(page, bar, lines, type, slack, label.bottom - 1), step: stepInto(page, bar, lines, type, slack) };
  }
  // Over the one line of an axiom set without a bar, aligned with it:
  // the line under the label holds a relation between terms and nothing
  // else on the label's row reaches over it. A bare word stands so only
  // where the paper sets two labels over bars the same way (findRules):
  // alone it heads a listing ("in", "Core") or a grammar's column ("id ⇒
  // Return").
  const overRow = (): Line[] | null => {
    if (token.side !== "whole") return null;
    // Labels set side by side over theirs, each line is the nearest's
    // ("[MergeIdempotence]" between two other labelled equations).
    // Labels set flush over the left of their rows (a table of reductions,
    // "(Ast-Gen)" and "(Sec-Tls)" heading two columns) take the lines from
    // their left edge on, the next column's label ending them.
    const others = row.filter((l) => tokenOf(l)?.side === "whole");
    const middle = (l: Line) => (l.x0 + l.x1) / 2;
    const flush = (o: Line) => lines.some((u) => u !== o && Math.abs(u.x0 - o.x0) <= o.size && u.top >= o.bottom - tolerance(u, o) && u.top <= o.bottom + type.leading);
    const heads = others.length > 0 && flush(label) && others.every(flush);
    const reach = (l: Line, o: Line) => (heads ? (l.x0 >= o.x0 - o.size ? l.x0 - o.x0 : Infinity) : Math.abs(middle(l) - middle(o)));
    // A big operator hangs from its baseline, whatever its line's top says.
    const hangs = (l: Line) => l.runs.every((r) => EXTENSION.test(r.font) || r.size < l.size - 0.5) && l.runs.some((r) => EXTENSION.test(r.font)) && l.baseline > label.bottom;
    // A line ending short of the label, starting far left of it, on a
    // baseline of its own, is a figure's other part beside the axiom (a
    // grammar's "Constraints 𝑘 ::= …" left of Sol-Empty's "𝜎 ⊢ ∅"); with
    // more of its row under the label it is the row's start (T-Sub's first
    // premise under "(Type Checking)").
    const aside = (l: Line) => l.x1 <= label.x0 && l.x0 < label.x0 - 4 * label.size
      && !lines.some((o) => o !== l && Math.abs(o.baseline - l.baseline) <= 1 && o.x0 >= l.x1 && o.x0 < label.x1 && o.x1 > label.x0);
    // A line set as the label is, in brackets as it is and flush with it,
    // is the next row's label, whatever relation its name holds ("(Π⟨ ◁ ⟩
    // introduction)" under "(Πσ introduction)"); a line of words is the
    // paragraph wrapped round the rule ("this point, we use the rule …"
    // under MU-inv-alloc-simpl's left end).
    const bracket = (t: string) => /^\s*[[(].*[\])]\s*$/u.test(t);
    const labelLike = (l: Line) => Math.abs(l.size - label.size) <= 0.5 && faceOf(l) === faceOf(label) && bracket(l.text) === bracket(label.text) && bracket(l.text)
      && (Math.abs(l.x1 - label.x1) <= label.size || Math.abs(l.x0 - label.x0) <= label.size);
    const under = lines.filter((l) => (l.top >= label.bottom - tolerance(l, label) || hangs(l)) && l.top <= label.bottom + 1.2 * type.leading
      && l.x0 < label.x1 + 2 * label.size && l.x1 > label.x0 - 2 * label.size && !aside(l) && !labelLike(l) && !plainWords(l) && sameColumn(page, l, label)
      && !others.some((o) => reach(l, o) < reach(l, label)));
    if (!under.length) return null;
    // The row runs on past the label in pieces a big operator apart, or a
    // relation drawn as a picture (drawnRelation), or past a stack of
    // lines set level with it between big brackets (wp-if𝐼's "wp […] λ𝒃.
    // wp" and "𝑄 ⊣⊢ wp […]" either side of the two cases its brackets
    // stack): the blank between is filled, a bracket's piece among what
    // fills it.
    const bridged = (u: Line, l: Line) => {
      const [from, to] = [Math.min(u.x1, l.x1), Math.max(u.x0, l.x0)];
      const fill = lines.filter((o) => o !== u && o !== l && o.top < u.bottom && o.bottom > u.top && o.x1 > from && o.x0 < to).sort((a, b) => a.x0 - b.x0);
      if (!fill.some((o) => STRETCHED.test(o.text))) return false;
      let at = from;
      for (const o of fill) { if (o.x0 - at > 2 * label.size) return false; at = Math.max(at, o.x1); }
      return to - at <= 2 * label.size;
    };
    // A piece hard under a bar clear of the label is that rule's
    // conclusion (Wp-load's "wp !ℓ {…}" on the row of Wp-alloc's axiom).
    const concludedBy = (l: Line) => drawnAt(page.drawn, l.x0, l.x1, l.top - 0.8 * type.leading, l.top + 1).some((d) => across(d) && d.w >= 2 * label.size && d.y <= l.top + 1 && l.top - d.y <= 0.8 * type.leading && d.x < l.x1 && d.x + d.w > l.x0 && (d.x >= label.x1 || d.x + d.w <= label.x0) && !framed(page, d)
      && lines.some((u) => u.bottom <= d.y + 1 && d.y - u.bottom <= 0.8 * type.leading && u.x0 >= d.x - label.size && u.x1 <= d.x + d.w + label.size));
    // A piece hard under a bar of its own spanning it is that rule's
    // conclusion, set level beside the axiom (Wp-load's beside Wp-alloc's);
    // a box drawn round a term has an edge over it, no bar (the invariant
    // "ℓ | 𝓘" boxed at the end of iRC11-CInv-New's axiom).
    const barred = (l: Line) => drawnAt(page.drawn, -Infinity, Infinity, l.top - 0.5 * type.leading, l.top + 1).some((d) => across(d) && d.w >= 2 * label.size && d.y <= l.top + 1 && l.top - d.y <= 0.5 * type.leading && d.x <= l.x0 + label.size && d.x + d.w >= l.x1 - label.size && !framed(page, d));
    for (let grew = true; grew;) {
      grew = false;
      for (const l of lines) {
        if (under.includes(l) || !sameColumn(page, l, label) || others.some((o) => reach(l, o) < reach(l, label)) || concludedBy(l) || barred(l)) continue;
        // Not into a line split off as another rule's (parted).
        if (under.some((u) => !apart(u, l) && ((Math.abs(u.baseline - l.baseline) <= 1 || (hangs(l) && l.baseline < u.baseline && u.top - l.bottom < 0)) && (Math.max(u.x0, l.x0) - Math.min(u.x1, l.x1) <= 2 * label.size || (Math.abs(u.baseline - l.baseline) <= 1 && bridged(u, l)) || (u.x1 <= l.x0 && blankBetween(page, u, l) <= 2 * label.size))) || drawnRelation(page, [u, l]))) { under.push(l); grew = true; }
      }
    }
    const x0 = Math.min(...under.map((l) => l.x0)), x1 = Math.max(...under.map((l) => l.x1)), bottom = Math.max(...under.map((l) => l.bottom));
    const aligned = Math.abs(x0 - label.x0) <= 2 * label.size || Math.abs((x0 + x1) / 2 - centre) <= 2 * label.size;
    // A stroke under one letter ($N̲) marks the letter, no bar; an
    // overline over a term, well short of the row, is the term's
    // ("‾a:†α T‾" under ENDLFT), as is one hard over part of a line under
    // the label ("{nonrec 𝑑̄}" under let-attr-attr).
    const overlines = (d: Drawn) => under.some((l) => d.y >= l.top - 0.3 * label.size && d.y <= l.top + 0.5 * l.size && d.x >= l.x0 - 1 && d.x + d.w <= l.x1 + 1 && d.w < 0.8 * (l.x1 - l.x0));
    const stroke = page.drawn.some((d) => across(d) && d.w >= 1.3 * label.size && d.y > label.bottom - 1 && d.y < bottom && d.x < x1 && d.x + d.w > x0 && d.w >= 0.5 * (x1 - x0) && !overlines(d));
    const blocked = row.some((l) => !hangs(l) && l.x0 < x1 && l.x1 > x0 && /[\p{L}\d]/u.test(l.text));
    // A specification stacked line by line, its precondition in braces
    // alone on the line under the label, runs on to its postcondition,
    // each line hard under the last within the block ("{True}" over
    // "⟨ip; socket ()⟩" over "{𝑤. ∃𝑠ℎ. 𝑤 = 𝑠ℎ ∗ …}" under Ht-newsocket).
    const stack = [...under];
    if (/^\s*\{[^{}]*\}\s*$/u.test([...under].sort((a, b) => a.top - b.top)[0].text)) {
      for (let grew = true; grew;) {
        grew = false;
        const end = Math.max(...stack.map((l) => l.bottom)), from = Math.min(...stack.map((l) => l.x0)), to = Math.max(...stack.map((l) => l.x1));
        for (const l of lines) {
          if (stack.includes(l) || l.x0 < from - label.size || l.x0 > to + label.size || !sameColumn(page, l, label) || tokenOf(l)?.side === "whole" || others.some((o) => reach(l, o) < reach(l, label))) continue;
          if ((l.top < end - 1 && !stack.some((t) => level(t, l))) || l.top - end > 0.6 * type.leading) continue;
          stack.push(l); grew = true;
        }
      }
    }
    // The lines are read as set (asSet) only where the layout parted a
    // brace from them (ru-init-client-spec's postcondition): a judgment's
    // scripts read so no longer cling to its turnstile ("values" over
    // "Ω | Σ | Γ ⊢ᵢ 𝑣 : 𝑇" in a diagram's box).
    const parted = (set: Line[]) => set.some((l) => STRETCHED.test(l.text));
    const told = (set: Line[]) => related(set.map(unscripted).join(" "), token) || (parted(set) && related(asSet(set, label.size), token)) || (drawnRelation(page, set) && set.length >= 2);
    // A line of running text under it is a paragraph citing the name, the
    // relation its prose names ("GHOST-ALLOC is a view shift …: P ⇛ Q").
    const running = under.some((l) => prose(l, type) && worded(l));
    return aligned && !stroke && !blocked && !running && !under.some((l) => production(l, page, type)) && (told(under) || (stack.length > under.length && TRIPLE.test(asSet(stack, label.size)))) ? under : null;
  };
  // Under the conclusion, its edge at the bar's: the bar just over the
  // label with a conclusion between, nothing on the label's row over it.
  // A conclusion set over two lines puts its bar two leadings over the
  // label (LProp's "P runprop S C′[prop t v1…vn] −→L" over "P runprop S
  // C′[runprop (S ∪ …)]" in ExoLua's Figure 4), past the bars level with it.
  // Only for a name in brackets over such a conclusion, two rows between
  // the bar and the label: not a heading a line under a rule's one-line
  // conclusion ("Kind Checking" under a rule of the figure before), nor a
  // table's row heading under its rule ("Well-staged?").
  const twoRowed = (d: Drawn) => ((rows) => rows.length >= 2 && rows.every((l) => rows.some((o) => o !== l && !onRow(o, l))))(
    lines.filter((l) => l.top >= d.y - 1 && l.bottom <= label.top + 1 && l.x0 < d.x + d.w && l.x1 > d.x));
  const overConclusion = [...bars, ...near.filter((d) => !bars.includes(d) && d.y < label.top && label.top - d.y <= (NEAR_BAR + 1) * type.leading && token.bracketed && twoRowed(d)).sort((a, b) => b.y - a.y)];
  if (token.side === "whole") {
    for (const bar of overConclusion) {
      if (bar.y >= label.top || !concluded1(bar)) continue;
      const spans = (l: Line) => l.x0 < bar.x + bar.w && l.x1 > bar.x;
      // Ticks on the label's own row are a table's cells, no conclusion.
      const conclusion = lines.filter((l) => spans(l) && l.top >= bar.y - 1 && l.top <= bar.y + 2 * type.leading && !onRow(l, label));
      if (!conclusion.length || Math.min(...conclusion.map((l) => l.top)) >= label.top || label.top - Math.max(...conclusion.map((l) => l.bottom)) > type.leading) continue;
      // Set smaller than the conclusion, hard under it and inside its
      // span, it is a script of the conclusion's, no label: the index
      // under its arrow (a liveness paper's "NOM" under "𝛿 ⇝ 𝛿′" in
      // noms-exchanges-fuel's conclusion).
      if (conclusion.some((l) => label.size <= 0.85 * l.size && label.top - l.bottom <= 0.3 * l.size && label.x0 >= l.x0 + 0.5 * label.size && label.x1 <= l.x1 - label.size)) continue;
      // A label nearer its own row under it than the conclusion over it
      // heads that row (SUM-BIGBMIX under HOARE-SUM's conclusion).
      const own = overRow();
      const above = label.top - Math.max(...conclusion.filter((l) => l.bottom <= label.top + 1).map((l) => l.bottom), -Infinity);
      if (own && Math.min(...own.map((l) => l.top)) - label.bottom < above) continue;
      // So does one no nearer the conclusion than the premises hard under
      // it, over bars of their own: a heading centred over the next row of
      // rules ("Concatenation" under Product's rules in Fig. 27).
      const premises = lines.filter((l) => !onRow(l, label) && l.top >= label.bottom - 1 && l.top <= label.bottom + type.leading && l.x0 < label.x1 && l.x1 > label.x0
        && page.drawn.some((d) => d !== bar && across(d) && d.y >= l.bottom - 1 && d.y <= l.bottom + type.leading && d.x < l.x1 && d.x + d.w > l.x0));
      if (premises.length && Math.min(...premises.map((l) => l.top)) - label.bottom <= above) continue;
      // Its right edge at the bar's, or hanging past it from within (JFP
      // sets F_Compat under the conclusion's end, past the bar's; SWF_Refine
      // stops short of the bar's).
      const right = Math.abs(label.x1 - bar.x - bar.w) <= 2 * slack || (label.x0 > bar.x && label.x1 >= Math.max(...conclusion.map((l) => l.x1)) - 2 * slack && label.x1 - bar.x - bar.w <= 4 * slack);
      const left = Math.abs(label.x0 - bar.x) <= 2 * slack;
      // Figures level with the label make it a table's row, in whatever
      // column the layout read them ("Facile  97.5 ± 0.09" under a rule).
      const figured = lines.some((l) => onRow(l, label) && spans(l) && NUMERALS.test(l.text));
      if ((right || left) && !figured && !row.some((l) => spans(l) && /[\p{L}\d]/u.test(l.text))) return { category: "beside", bar, row, side: right ? "right" : "left" };
    }
  }
  {
    const own = overRow();
    // A sentence in the text's face level with it, words a blank apart
    // (no label beside it, "Prf-Nat-Distinct1"), makes it an entry of a
    // table, described there ("?𝑄   If 𝑄 is true, continue running; else
    // abort." over the next entry "𝑥′ = 𝑓 (𝑥) & 𝑄").
    const described = row.some((l) => faceOf(l) === family(type.font) && !RELATION.test(l.text) && l.text.trim().split(/\s+/).filter((w) => /\p{L}{3}/u.test(w)).length >= 3);
    if (own && described) return { category: "cell", bar: null, row, side: "right" };
    if (own) return { category: "over", bar: null, row: own, side: "over" };
  }
  // A label set level with a stack of lines touches each without sharing
  // half its height with any: the stack is its row. Other labels on the
  // label's row (the next rule's, set beside) are not its row, nor the
  // lines hard under them; nor, for one heading or ending its line, a
  // line on another label's row ("(enter)"'s side condition under the
  // row "(do)" heads).
  const others = (l: Line) => lines.some((o) => o !== label && onRow(o, l) && tokenOf(o)?.side === "whole");
  // A line of words touching the label is the prose round it, no part of
  // the stack ("The first condition (sufficiency) is …" under "(2) {Φ ∧ …}
  // (Inductiveness)").
  // A formula in the math's face that reads as a token ("V(ε)" left of
  // "(ora-unit-valid)") is a row all the same.
  if (row.every((l) => WHOLE.test(l.text) && !((ITALIC.test(faceOf(l)) || SYMBOLIC.test(faceOf(l))) && faceOf(l) !== faceOf(label, token) && token.bracketed))) row = lines.filter((l) => level(l, label) && !onRow(l, label) && sameColumn(page, l, label) && tokenOf(l)?.side !== "whole" && !(halved && walledOff(l)) && (token.side === "whole" || !others(l)) && !plainWords(l));
  // Bracketed labels set alike along a row part it: what lies past another is
  // that one's, and with lines on both sides, those between this label and
  // another are the other's, which heads or ends them ("(𝛽 Clos)" right
  // of "(𝛽 Box)"'s row, two reductions to a line). One heads a row part;
  // at the row's end it is a side condition ("(𝑑 fresh)"), unless set in
  // this label's face, ending a part of its own past this label: two
  // axioms to a row, each labelled at its end ("(ra-valid-op)" ending the
  // row "(ra-assoc)" ends on its left).
  const parted = new Set<Line>();
  let underEnd = false, last = false;
  if (token.side === "whole" && token.bracketed) {
    // A hyphenated name at the row's end, set in this label's face past a
    // formula, ends a row part of its own: a table of axioms two to a row
    // ("∀𝑎. 𝑎 ⊑ 𝑎  (ora-⊑-refl)" right of "(ora-assoc)").
    const fences = [...row, ...lines.filter((l) => !row.includes(l) && onRow(l, label) && sameColumn(page, l, label) && lowered(l))].filter((l) => { const t = tokenOf(l) ?? shortOf(l); return t?.side === "whole" && t.bracketed && Math.abs(l.size - label.size) <= 0.5
      && (row.some((o) => o !== l && onRow(o, l) && o.x0 >= l.x1 - 1)
        || (l.x0 > label.x1 && HYPHEN.test(fold(t.text)) && faceOf(l, t) === faceOf(label, token) && row.some((o) => o !== l && o.x0 >= label.x1 - 1 && o.x1 <= l.x0 + 1 && /[\p{L}\d]/u.test(o.text)))
        || (l.x0 >= label.x1 && faceOf(l, t) === faceOf(label, token) && row.some((o) => o !== l && o.x0 >= label.x1 - 1 && o.x1 <= l.x0 + 1) && row.some((o) => o.x1 <= label.x0 + 1)));
    });
    // ... and so does a formula past it ending in such a name of its own,
    // run into its line ("∀𝑎, 𝑏, 𝑐. 𝑎 ⊑ 𝑏 ∧ … (ora-⊑-trans)" right of
    // "(ora-comm)").
    for (const l of row) {
      const t = tokenOf(l, true);
      if (l.x0 > label.x1 && t?.side === "tail" && t.bracketed && HYPHEN.test(fold(t.text)) && faceOf(l, t) === faceOf(label, token) && RELATION.test(l.text.slice(0, t.start)) && !fences.includes(l)) fences.push(l);
    }
    if (fences.length) {
      const beyond = (l: Line) => fences.some((f) => (f.x0 >= label.x1 && l.x0 >= f.x1 - 1) || (f.x1 <= label.x0 && l.x1 <= f.x0 + 1));
      const between = (l: Line) => fences.some((f) => (f.x0 >= label.x1 && l.x0 >= label.x1 - 1 && l.x1 <= f.x0 + 1) || (f.x1 <= label.x0 && l.x1 <= label.x0 + 1 && l.x0 >= f.x1 - 1));
      row = row.filter((l) => !fences.includes(l) && !beyond(l));
      const left = row.filter((l) => l.x1 <= label.x0 + tolerance(l, label)), right = row.filter((l) => l.x0 >= label.x1 - tolerance(l, label));
      if (left.length && right.length && left.length + right.length === row.length) {
        if (left.every(between) && !right.some(between)) row = right;
        else if (right.every(between) && !left.some(between)) row = left;
      } else if (right.length && right.length === row.length && right.every(between)) {
        // All its row the next label's, a label in a table's cell ends
        // the formula hard over it, set under that formula's end
        // ("(ora-valid-mono)" under "∀𝑎, 𝑏. 𝑎 ⊑ 𝑏 ⇒ (V(𝑏) ⇒ V(𝑎))").
        const over = lines.filter((l) => !onRow(l, label) && level(l, label) && l.bottom <= label.top + tolerance(l, label) && l.x0 < label.x0 && l.x1 >= label.x0 && l.x1 <= label.x1 + label.size && tokenOf(l)?.side !== "whole");
        if (over.length === 1 && RELATION.test(over[0].text)) { underEnd = true; row = over; }
      }
      for (const l of page.lines) if (fences.includes(l) || beyond(l) || (onRow(l, label) && !row.includes(l) && between(l))) parted.add(l);
    }
  }
  // A bracketed label alone on its line under a bar-less formula's end,
  // the formula hard over it reaching from well left of the label to
  // within a size of its right end, nothing on its row but what stands
  // well off to either side (another rule's, the next column's prose),
  // the lines it touches over and under aside, ends that formula (a
  // sentence over it leads into the next row: "… is PTSO-valid iff:" over
  // "• tso is total on E \ R;  (tso-total)"): Terra's
  // (TAPP) and (LAPP) set under their reductions' right ends, a relational
  // verification paper's (CallIncr-incorrect-spec) under its specification.
  if (token.side === "whole" && token.bracketed && !underEnd && row.filter((l) => onRow(l, label)).every((l) => l.x1 <= label.x0 - 2 * label.size || l.x0 >= label.x1 + 2 * label.size)) {
    const over = lines.filter((l) => l.bottom <= label.top + tolerance(l, label) && label.top - l.bottom <= 0.5 * type.leading && l.x0 < label.x0 - label.size && l.x1 >= label.x0 && l.x1 <= label.x1 + label.size
      && sameColumn(page, l, label) && !["whole", "tail"].includes(tokenOf(l)?.side ?? "") && !worded(l));
    const barred = (l: Line) => drawnAt(page.drawn, l.x0, l.x1, l.top - type.leading, l.top + 1).some((d) => across(d) && d.w >= 2 * label.size && d.y <= l.top + 1 && d.y >= l.top - type.leading && d.x < l.x1 && d.x + d.w > l.x0);
    // The formula is one line, nothing hard over it but prose, a label or
    // a grammar's production (Terra's "Ċ ::= …" over TAPP's reduction): the
    // last line of a stack is a display's ("(tysp-sem-1)" under a two-line
    // interpretation), and a definition is no rule ("(blocking-initial)"
    // under "obls := …").
    const stacked = (l: Line) => lines.some((o) => o !== l && o.bottom <= l.top + tolerance(o, l) && l.top - o.bottom <= 0.5 * type.leading && o.x0 < l.x1 && o.x1 > l.x0
      && !prose(o, type) && tokenOf(o)?.side !== "whole" && !GRAMMAR.test(o.text));
    if (over.length === 1 && RELATION.test(relational(over[0]).text) && !barred(over[0]) && !stacked(over[0]) && !DEFINES.test(over[0].text) && !/:=|≔/u.test(over[0].text)) { underEnd = true; last = true; row = over; }
  }
  // A label ending a formula of its own line, set apart only by its size,
  // has its row in that line and what runs on from it: what stands a
  // blank off on the row is a neighbour's ((<:-∧)'s rule left of
  // "Γ ⊢ T <: T (<:-Refl)").
  if (token.side === "tail" && RELATION.test(relational(label).text.slice(0, token.start)) && blankBefore(label, token.start - (token.bracketed ? 1 : 0)) < APART * label.size) {
    const kept = [label];
    for (let grew = true; grew;) {
      grew = false;
      for (const l of row) if (!kept.includes(l) && kept.some((k) => Math.max(k.x0, l.x0) - Math.min(k.x1, l.x1) <= label.size)) { kept.push(l); grew = true; }
    }
    row = row.filter((l) => kept.includes(l));
  }
  // However far apart, a formula past such a label on its row is the next
  // rule's, two axioms to a row ("∀𝑎. 𝑎 ⊑ 𝑎" right of the line the layout
  // ended with "(ora-assoc)").
  else if (token.side === "tail" && RELATION.test(relational(label).text.slice(0, token.start))) row = row.filter((l) => l.x0 < label.x1 - tolerance(l, label) || !RELATION.test(relational(l).text));
  const rest = (token.side === "whole" ? "" : label.text.slice(0, token.start) + " " + label.text.slice(token.end) + " ") + row.map((l) => l.text).join(" ");
  const body = /\p{L}|[^\p{L}\d\s\[\]()]/u.test(rest.replace(/[\[\]()]/g, "")) && rest.replace(/\s/g, "").length >= 3;
  if (!body) return { category: "none", bar: null, row, side: "right" };
  // A relation level with the label counts, on its row or in a line the
  // layout set apart (a tall arrow between two lines of terms).
  const levelled = page.lines.filter((l) => l !== label && onRow(l, label) && sameColumn(page, l, label) && !lowered(l) && !parted.has(l)).map((l) => l.text).join(" ");
  const span = spanOf(label, token);
  // A name a colon set apart follows is a declaration's: code, an Agda
  // signature ("weaken-val   : ∀ {t}{Σ Σ′ : StoreTy} → Σ ⊑ Σ′ → …").
  const after = token.side === "head" ? label.text.slice(token.end) : token.side === "whole" ? row.filter((l) => l.x0 >= label.x1 - tolerance(l, label) && onRow(l, label)).sort((a, b) => a.x0 - b.x0).map((l) => l.text).join(" ") : "";
  if (/^\s*:(?![:=])/u.test(after)) return { category: "none", bar: null, row, side: "right" };
  if (token.side !== "whole") {
    // The line the token ends opens as a clause does, or the words it heads
    // make a sentence ("No-duplicates (f_dup): There is another usage change"
    // heading a condition of a list): no rule's (rule.clause).
    const own = token.side === "tail" ? label.text.slice(0, token.start) : label.text.slice(token.end).replace(/^\s*[\])]?\s*:?/u, "");
    // A connective opening the line goes on from the formula over it,
    // not from one the layout split off on its row just left of it ("Γ ⊢ 𝑇₁"
    // before "∧ 𝑇₂ <: 𝑇₂ (∧2-<:)").
    const split = page.lines.some((o) => o !== label && !o.furniture && onRow(o, label) && o.x1 <= label.x0 + 1 && label.x0 - o.x1 <= label.size);
    if ((token.side === "tail" && (itemised([label]) || (CONJUNCT.test(own) && !split))) || proposition(own)) return { category: "clause", bar: null, row, side: "right" };
    // Heading or ending a production, or a line of a grammar's categories
    // over their productions ("Machines M  Tensors T" over "Dimension
    // Name 𝑛 ::= 𝑑 | N | ’∗’", level with both).
    if (production(label, page, type) || row.some((l) => production(l, page, type))) return { category: "comment", bar: null, row, side: "right" };
    // A name ending or opening a line of running text is cited there, no
    // label: the rest of the line is in the text's face and a line of the
    // paragraph over or under it is justified to the same edges ("… recall
    // from Def. 4 that the (nvo-loc), (nvo-wu-fofl), and (nvo-fofl-d)").
    const justified = page.lines.some((l) => l !== label && prose(l, type) && Math.abs(l.x0 - label.x0) <= label.size && Math.abs(l.x1 - label.x1) <= label.size
      && Math.abs(l.top - label.top) <= 1.5 * type.leading && Math.abs(l.top - label.top) >= 0.5 * label.size);
    if (justified && label.text.length >= 40 && faceOf(label, { start: token.start, end: token.end, but: true }) === family(type.font)) return { category: "none", bar: null, row, side: "right" };
    // A name heading a condition is a case of a definition split by cases
    // ("Divide-by-Zero   if 𝑥 ≠ 0 ∧ 𝑦 = 0" under "T(𝑥 / 𝑦) = {"), no rule; a
    // conditional's reduction heads its row with "if" too, stepping ("if
    // true then 𝑒₁ else 𝑒₂ → 𝑒₁").
    const after = label.text.slice(token.end).replace(/^\s*[\])]/u, "");
    if (token.side === "head" && /^\s*(?:if|otherwise|when|unless)\b/u.test(after) && !/\bthen\b/u.test(after) && !steps({ ...label, text: after } as Line)) return { category: "none", bar: null, row, side: "right" };
    if (MONO.test(faceOf(label, token))) return { category: "comment", bar: null, row, side: "right" };
    if (ruledAside(page, label, span, type) || walled(page, label, span, row)) return { category: "cell", bar: null, row, side: "right" };
    // A label heading its line heads what follows it: a line on its row
    // ending left of it is another rule's (Base-Trans's conclusion left of
    // "Base-Ref ⊢ {𝜈 : 𝜏 | 𝜙} <: 𝜏").
    const ahead = token.side === "head" ? row.filter((l) => l.x1 > label.x0 + tolerance(l, label)) : row;
    return RELATION.test(rest + " " + levelled) ? { category: "row", bar: null, row: ahead, side: token.side === "head" ? "left" : "right" } : { category: "none", bar: null, row, side: "right" };
  }
  if (!row.length) return { category: "none", bar: null, row, side: "right" };
  // Hard under a bar spanning it, the token is that bar's conclusion
  // ("is_mask(mask)" under an axiom's bar), its row the other rules'.
  if (page.drawn.some((d) => across(d) && d.w >= 2 * label.size && !framed(page, d) && d.y <= label.top + 1 && label.top - d.y <= 0.5 * type.leading && d.x <= label.x0 + label.size && d.x + d.w >= label.x1 - label.size)) return { category: "none", bar: null, row, side: "right" };
  if (row.some((l) => production(l, page, type))) return { category: "comment", bar: null, row, side: "right" };
  // Two sizes or more past the end of its row, level with a premise, the
  // label may stand beside a stack of premises that runs unbroken down to
  // the bar under it, the conclusion under the bar: a column of rules
  // labelled at its right, each label level with a premise and clear of
  // its bar (Figure 4 of Aiken's dynamic hierarchical data partitioning,
  // T-Read beside its second premise, E-Read beside a case split, E-Call
  // over ten lines of premises). The bar starts left of the label, no
  // more than eight sizes short of it, in its column; it runs on under
  // the label only as far as a line of the rule does from its left end
  // (T-Program's conclusion). No other stroke stands between, no line of
  // the stack hard under the label reaches under it (a table's column of
  // cells under its header, a premise under the premise "specCtx"), and
  // no other label set as this one is heads a line of the stack; a row
  // of figures is a table's.
  const propped = token.side === "whole" && !row.some((l) => NUMERALS.test(l.text)) && row.every((l) => l.x1 <= label.x0 - 2 * label.size) && drawnAt(page.drawn, -Infinity, label.x0, label.bottom - 1, label.bottom + 2 * OVER_REACH * type.leading).filter((d) => across(d) && d.w >= 2 * label.size && d.y > label.bottom - 1 && d.y <= label.bottom + 2 * OVER_REACH * type.leading && d.x < label.x0 - 2 * label.size
    && !framed(page, d) && !overline(page, d, type) && !struck(page, d) && !claimed(d) && concluded1(d)
    && row.every((l) => l.x0 >= d.x - label.size && l.x1 <= d.x + d.w + label.size)
    && label.x0 - d.x - d.w <= FAR * label.size && sameColumn(page, { ...label, x0: d.x, x1: d.x + d.w }, label)
    && (d.x + d.w <= label.x0 + slack || lines.some((l) => !CAPTION.test(l.text) && !prose(l, type) && l.top >= label.top && l.top <= d.y + type.leading && Math.abs(l.x0 - d.x) <= 2 * label.size && l.x1 >= label.x0))
    && !page.drawn.some((e) => e !== d && across(e) && e.w >= label.size && e.y > label.top && e.y < d.y - 1 && e.x < d.x + d.w && e.x + e.w > d.x)
    && ((stack) => {
      let end = Math.max(label.bottom, ...row.map((l) => l.bottom));
      for (const l of stack) {
        if (l.x0 < d.x - label.size || (l.x1 > label.x0 + tolerance(l, label) && l.top - label.bottom <= 1.5 * type.leading) || l.x1 > d.x + d.w + label.size || l.top - end > 0.5 * type.leading || ((t) => t?.side === "whole" && t.bracketed === token.bracketed && Math.abs(l.size - label.size) <= 0.5 && faceOf(l, t) === faceOf(label, token))(tokenOf(l))) return false;
        end = Math.max(end, l.bottom);
      }
      return d.y - end <= 0.5 * type.leading;
    })(lines.filter((l) => !row.includes(l) && l.top >= label.top && l.bottom <= d.y + 1 && l.x0 < d.x + d.w && l.x1 > d.x).sort((a, b) => a.top - b.top)))
    .sort((a, b) => a.y - b.y)[0];
  if (propped) return { category: "beside", bar: propped, row, side: "right", derived: derivation(page, propped, lines, type, slack), step: stepInto(page, propped, lines, type, slack) };
  if (!tabled && (ruledAside(page, label, span, type) || walled(page, label, span, row))) return { category: "cell", bar: null, row, side: "right" };
  const right = columnRight(page, label);
  const atMargin = right !== null && label.x1 >= right - label.size && row.every((l) => l.x1 < label.x0);
  // A formula of its own far left of the row the label ends, six sizes
  // of blank between and a formula of the label's own nearer, is a
  // table's other column (a side condition is no formula: 𝜂-reduction's
  // "if 𝑥 not free in 𝑓"): its label stands under
  // it ("∀𝑎, 𝑏. 𝑎 ⊑ 𝑏 ⇒ (V(𝑏) ⇒ V(𝑎))" over "(ora-valid-mono)", left of
  // "∀𝑎. 𝜀 ⊑ |𝑎|  (ora-⊑-unit-core)").
  if (atMargin && token.bracketed && HYPHEN.test(fold(token.text)) && row.length > 1) {
    const kept = [[...row].sort((a, b) => b.x1 - a.x1)[0]];
    for (let grew = true; grew;) {
      grew = false;
      for (const l of row) if (!kept.includes(l) && kept.some((k) => l.x1 >= k.x0 - 6 * label.size && l.x0 <= k.x1)) { kept.push(l); grew = true; }
    }
    const far = row.filter((l) => !kept.includes(l));
    if (far.length && RELATION.test(far.map((l) => l.text).join(" ")) && RELATION.test(kept.map((l) => l.text).join(" "))) row = kept;
  }
  // A row opening with a quantifier states a lemma, no rule
  // ("∀𝑥 : Nat. half (add 𝑥 𝑥) ≐ 𝑥   (half_double)"), unless the paper
  // sets rules so beside it (findRules: rwp-alloc's "∀ℓ. ℓ ↦ 𝑣 ∗ 𝛷(ℓ) ⊢
  // rwp ref 𝑣 {𝛷}" among rwp-load and rwp-store); a premise over its
  // conclusion is a rule however it opens ("∃ 𝑑𝑏 ∈ 𝐷 (…)" over
  // G–Collective-Local's step).
  const stacked = row.some((a) => row.some((b) => b.top >= a.bottom - 1));
  if (atMargin && !stacked && /^\s*[∀∃]/u.test([...row].sort((a, b) => a.x0 - b.x0)[0].text)) return { category: "margin", bar: null, row, side: "right", quantified: true };
  const lead = [...row].sort((a, b) => a.x0 - b.x0 || a.top - b.top).map((l) => l.text).join(" ");
  // Ending a line of a conclusion set over several lines, each hard under
  // the last from the bar down within its span, and past the bar's end,
  // the label stands beside that rule (ExecCallback at its call's line,
  // between the precondition and the postcondition under the bar). No
  // other stroke stands between: a row over a bar of its own is that
  // rule's (P-Seq's premise under P-Arm's conclusion), a row in a frame
  // a judgment's form ("⊢ σ ⊲ σ₁ → σ₂" boxed under LT-LAMC).
  if (row.every((l) => l.x1 <= label.x0 + tolerance(l, label))) {
    const hung = drawnAt(page.drawn, -Infinity, label.x0, label.top - REACH * type.leading, label.top).filter((d) => across(d) && d.w >= 2 * label.size && d.y < label.top && d.y >= label.top - REACH * type.leading && d.x + d.w <= label.x0 && !framed(page, d) && !overline(page, d, type) && !struck(page, d)
      && row.every((l) => l.x0 >= d.x - label.size && l.x1 <= d.x + d.w + label.size)
      && !page.drawn.some((e) => e !== d && across(e) && e.w >= label.size && e.y > d.y + 1 && e.y < label.bottom && e.x < d.x + d.w && e.x + e.w > d.x)
      && lines.some((l) => l.bottom <= d.y + 1 && l.bottom >= d.y - type.leading && l.x0 >= d.x - label.size && l.x1 <= d.x + d.w + label.size)
      && ((stack) => {
        let end = d.y;
        for (const l of stack) { if (l.x0 < d.x - label.size || l.x1 > d.x + d.w + label.size || l.top - end > 0.5 * type.leading) return false; end = Math.max(end, l.bottom); }
        return stack.length >= 2 && row.every((r) => stack.includes(r));
      })(lines.filter((l) => l.top >= d.y - 1 && l.top < label.bottom && l.x0 < d.x + d.w && l.x1 > d.x).sort((a, b) => a.top - b.top)))
      .sort((a, b) => b.y - a.y)[0];
    if (hung) return { category: "beside", bar: hung, row, side: "right", derived: derivation(page, hung, lines, type, slack), step: stepInto(page, hung, lines, type, slack) };
  }
  if (itemised(row) || CONJUNCT.test(lead) || proposition(row.map((l) => l.text).join(" "))) return { category: "clause", bar: null, row, side: "right" };
  // A sentence's words on the row, in the text's face with no relation,
  // and other names set as this one is, make the name one of a list the
  // sentence cites at its line's end ("of the inference rules SEP-COMM,
  // SEP-EXIST-DISTR and EXIST-ELIM", the names set as lines of their own
  // in small capitals); an axiom stated in words has no names beside it
  // ("sb ∪ rf is acyclic." left of NO-THIN-AIR).
  const namesListed = row.some((l) => { const t = tokenOf(l); return t?.side === "whole" && faceOf(l, t) === faceOf(label, token); });
  const cites = namesListed && row.some((l) => faceOf(l) === family(type.font) && !RELATION.test(relational(l).text) && l.text.trim().split(/\s+/).filter((w) => /^\p{Ll}{2,}[,.;:]?$/u.test(w)).length >= 3);
  if (atMargin && cites) return { category: "cell", bar: null, row, side: "right" };
  // At the margin a row states a law or a step; a program there is
  // displayed and named (a litmus test's "pwrite(d_f, "bar", 0);   (OW-NA)",
  // "fork {g (λ_. ())}; g (λ_. ())").
  // A program between a precondition and a postcondition in braces, set
  // on the lines over and under it, is a specification's (awkward-spec's
  // "{True} let r = ref(0) in … {g. ∀f. …}"; VAE-spec's ⦇ ⦈ reach the text
  // as stmary's "L" and "M").
  const opens = (l: Line) => { const i = l.text.search(/\S/); return i >= 0 && (/[{⦃⦇]/u.test(l.text[i]) || (l.chars[i]?.run >= 0 && SYMBOLIC.test(l.runs[l.chars[i].run].font))); };
  const specified = row.length > 0 && ((top, bottom, x0, x1) => lines.some((l) => !row.includes(l) && l.x0 < x1 && l.x1 > x0 && opens(l)
    && ((l.top >= bottom - 1 && l.top - bottom <= 0.8 * type.leading) || (l.bottom <= top + 1 && top - l.bottom <= 0.8 * type.leading))))(
    Math.min(...row.map((l) => l.top)), Math.max(...row.map((l) => l.bottom)), Math.min(...row.map((l) => l.x0)), Math.max(...row.map((l) => l.x1)));
  if (atMargin && !specified && coded(row, rest + " " + levelled)) return { category: "none", bar: null, row, side: "right" };
  if (atMargin) return { category: "margin", bar: null, row, side: "right", ...(tabled ? { tabled } : {}) };
  // A row holding words in the text's face with no relation is a
  // table's ("MaxMigrate" beside a benchmark's name); another label set
  // as this one is (a rule beside, Wp-store beside Wp-load) is not.
  const sibling = (l: Line) => { const t = tokenOf(l); return Boolean(t) && faceOf(l, t!) === faceOf(label, token) && Math.abs(l.size - label.size) <= 0.5; };
  // A side condition in parentheses, or opening with "where", "if" and
  // the like, ends a rule's row ("(d fresh)", "where η fresh").
  // The layout may break one in pieces along the row ("(𝑀 : Proc 𝑄" and
  // "𝐹𝑉 (𝑀) ∩ 𝐹𝑉 (𝑞...) = ∅)"): its brackets close in the last.
  const sideNote = (l: Line) => /^\s*(?:\(.*\)|(?:where|when|if|iff|provided|unless)\s.*)$/.test(l.text)
    || (/^\s*\(/.test(l.text) && /^\s*\(.*\)\s*$/.test(row.filter((o) => onRow(o, l) && o.x0 >= l.x0).sort((a, b) => a.x0 - b.x0).map((o) => o.text).join(" ")));
  if (row.some((l) => !sibling(l) && !sideNote(l) && faceOf(l) === family(type.font) && !RELATION.test(relational(l).text) && /\p{L}{3}/u.test(l.text))) return { category: "cell", bar: null, row, side: "right" };
  // A sentence of running text is no rule's row, whatever relation it
  // names ("tion, wb ⊆ mo, which (similarly to lb) infers the order
  // between writes." beside a graph's "[init]").
  if (row.some((l) => prose(l, type) && l.text.split(/\s+/).filter((w) => /^\p{L}{3,}[,.;:]?$/u.test(w)).length >= 6)) return { category: "none", bar: null, row, side: "right" };
  // The label stands at a side of its row, or over it. With lines on
  // both sides, its row is the nearer side where the other is twice as
  // far (a page of axioms set two to a row).
  const sideOf = (lines: Line[]): Setting["side"] | null => (lines.every((l) => l.x0 >= label.x1 - tolerance(l, label)) ? "left" : lines.every((l) => l.x1 <= label.x0 + tolerance(l, label)) ? "right"
    : lines.every((l) => l.top >= label.bottom - tolerance(l, label)) ? "over" : null);
  let side = underEnd ? "right" : sideOf(row);
  if (!side) {
    const toRight = row.filter((l) => l.x0 >= label.x1 - tolerance(l, label)), toLeft = row.filter((l) => l.x1 <= label.x0 + tolerance(l, label));
    if (toRight.length && toLeft.length && toRight.length + toLeft.length === row.length) {
      const gapRight = Math.min(...toRight.map((l) => l.x0)) - label.x1, gapLeft = label.x0 - Math.max(...toLeft.map((l) => l.x1));
      // Names set flush at one edge in a column, as this one is, end their
      // rows or head them by that edge: flush right, a row's end ("(ora-comm)"
      // among "(ora-core-idem)" and "(ora-valid-op)", two axioms to a row,
      // the next axiom a blank past it). A column of words glosses a
      // grammar's productions ("(Variables)", "(Booleans)").
      const named = (t: Token | null) => t?.side === "whole" && t.bracketed === token.bracketed && ["hyphen", "spaced", "symbol"].includes(shapeOf(fold(t.text), t.bracketed) ?? "");
      const column = !named(token) ? [] : page.lines.filter((l) => l !== label && !l.furniture && Math.abs(l.size - label.size) <= 0.5 && Math.abs(l.top - label.top) <= 8 * type.leading
        && named(tokenOf(l)));
      const flushRight = column.filter((l) => Math.abs(l.x1 - label.x1) <= 1).length, flushLeft = column.filter((l) => Math.abs(l.x0 - label.x0) <= 1).length;
      if (flushRight >= 2 && flushLeft === 0) { row = toLeft; side = "right"; } else if (flushLeft >= 2 && flushRight === 0) { row = toRight; side = "left"; }
      // A label heading the row at the column's edge, set as this one is,
      // heads the first of two rules on it: this one heads the second
      // (select right of com's axiom).
      else if (token.side === "whole" && secondOnRow(page, label, token, toLeft, colLeft, slack)) { row = toRight; side = "left"; }
      else if (gapRight * 2 <= gapLeft) { row = toRight; side = "left"; } else if (gapLeft * 2 <= gapRight) { row = toLeft; side = "right"; }
    }
  }
  const text = (token.side === "whole" ? "" : label.text.slice(0, token.start) + " " + label.text.slice(token.end) + " ") + row.map((l) => l.text).join(" ");
  // A row hard over a bar it fills from end to end is that rule's
  // premises, the token its first ("Γ RRG" over param's bar); a stroke
  // reaching well past the row parts a figure ((obs) over one).
  const from = Math.min(label.x0, ...row.map((l) => l.x0)), to = Math.max(label.x1, ...row.map((l) => l.x1));
  if (bars.some((b) => b.y > label.bottom - 1 && b.y - label.bottom <= type.leading && Math.abs(b.x - from) <= 2 * label.size && Math.abs(b.x + b.w - to) <= 2 * label.size)) return { category: "none", bar: null, row, side: "right" };
  // A relation only inside a note of figures is a table's measurement,
  // no row's ("✗ (2.3s / B=4)" beside a benchmark).
  const figured = (t: string) => t.replace(/\([^()]*\d[^()]*\)/gu, " ");
  // A relation read from a symbol font's letter (relational) makes no
  // row of a sentence ("GHOST-ALLOC is a view shift, also known as a
  // ghost move: P ⇛ Q").
  const read = row.filter((l) => !worded(l)).map((l) => relational(l).text).join(" ");
  // A judgment's form framed alone beside a heading ("Well-Formedness"
  // with "Γ ⊢U τ" boxed at the column's end) is no rule's row.
  if (token.side === "whole" && row.length && row.every((l) => framedAlone(page, l))) return { category: "none", bar: null, row, side: "right" };
  // A bare name in the text's face heading a column of glosses, phrases
  // in that face flush with it a line or two over or under, names a
  // judgment in a table of them ("Well-kindedness" over "Well-formedness
  // of propositions", each right of its form "Σ ⊢ A : κ"); a column of
  // reductions named so is rules ("β-reduction" by "Case of known
  // constr." after "(𝜆𝑥. 𝑒) 𝑒′ ⟹ 𝑒[𝑒′/𝑥]").
  const glossed = !token.bracketed && row.length > 0 && row.every((l) => l.x1 <= label.x0) && !row.some(reduces) && faceOf(label, token) === family(type.font)
    && page.lines.some((l) => l !== label && !l.furniture && Math.abs(l.x0 - label.x0) <= 0.5 * label.size && Math.abs(l.top - label.top) <= 2.5 * type.leading
      && faceOf(l) === family(type.font) && !RELATION.test(l.text) && l.text.trim().split(/\s+/).filter((w) => /\p{L}{2}/u.test(w)).length >= 2);
  if (token.side === "whole" && glossed) return { category: "cell", bar: null, row, side: "right" };
  // A bracketed hyphenated name ending a row that applies one predicate
  // to its term states that axiom as a relation would ("V(ε)  (ora-unit-valid)"
  // closing MoSeL's Fig. 9).
  const predicate = token.bracketed && side === "right" && HYPHEN.test(fold(token.text)) && row.length === 1 && /^\s*\p{L}[\p{L}\d]{0,2}\s?\([^()]+\)\s*$/u.test(row[0].text);
  // Over its row, the label heads the block of lines stacked under it,
  // a procedure's body ("do {", "while (…)" under Inductive-Synthesis).
  const block: Line[] = [];
  if (side === "over") {
    let end = label.bottom;
    for (const l of lines.filter((o) => o.top >= label.bottom - 1 && o.x0 >= label.x0 - label.size && o.x0 <= label.x1 && sameColumn(page, o, label)).sort((a, b) => a.top - b.top)) {
      if (l.top - end > 0.6 * type.leading) break;
      block.push(l); end = Math.max(end, l.bottom);
    }
  }
  if ((!specified && coded(row, text + " " + levelled)) || (block.length > 0 && coded(block, block.map((l) => l.text).join(" ")))) return { category: "none", bar: null, row, side: "right" };
  return side && (RELATION.test(figured(text + " " + levelled)) || RELATION.test(figured(read)) || predicate) ? { category: "row", bar: null, row, side, ...(last ? { ended: true } : {}), ...(tabled ? { tabled } : {}) } : { category: "none", bar: null, row, side: "right" };
}

// ------------------------------------------------------------ pass 3: names

const HYPHEN = RULE_SHAPE_HYPHEN.pattern!;
const SPACED = RULE_SHAPE_SPACED.pattern!;
const WORD = RULE_SHAPE_WORD.pattern!;
const SYMBOL = RULE_SHAPE_SYMBOL.pattern!;
const PHRASE = RULE_SHAPE_PHRASE.pattern!;
const BAR_PHRASE = RULE_PHRASE_AT_BAR;
const SHORT = RULE_SHAPE_SHORT.pattern!;
const TITLE = RULE_SHAPE_TITLE.pattern!;

// A name whose lowercase letters are all drawn as small capitals is
// shaped as the capitals it shows: a long lowercase prefix is then no
// word of prose (error credits' presample-exp and statestep-simple,
// ReLoC's inadmissible-bind).
function smallCapped(line: Line, token: Token): boolean {
  const lower = Array.from({ length: token.end - token.start }, (_, k) => token.start + k).filter((i) => /\p{Ll}/u.test(line.text[i]));
  return lower.length > 0 && lower.every((i) => { const ref = line.chars[i]; return ref?.run >= 0 && Boolean(line.runs[ref.run].smallCaps?.[ref.at]); });
}

// Capitalised words in brackets are a phrase ("(Fixed Point)"); bare,
// a title. A hyphenated name may be numbered after a space (Cartesian
// Hoare Logic's ♭-intro 1 and ♭-intro 2).
function shapeOf(text: string, bracketed = false): Shape | null {
  if (HYPHEN.test(text) || (/^\S*[-‐‑–]\S* \d{1,2}$/u.test(text) && HYPHEN.test(text.replace(/ \d{1,2}$/u, "")))) return "hyphen";
  if (SPACED.test(text)) return "spaced";
  if (WORD.test(text)) return "word";
  if (SYMBOL.test(text)) return "symbol";
  if (!bracketed && TITLE.test(text)) return "title";
  if (PHRASE.test(text) || (bracketed && BAR_PHRASE.test(text))) return "phrase";
  return null;
}

// A short name, or in brackets a Greek or mathematical prefix spaced
// from a word or a capital, as a column of labels sets it ("(𝛽 as)",
// "(𝑐𝑐 enter)", "(𝛽 F)"); bare, that is a side condition ("𝑥 fresh") or
// a judgment ("Γ F").
// A lone Latin letter or digit in brackets tags an item or a panel
// ("(a)"); a Greek one names a rule ("(μ)").
function shortShape(line: Line, token: Token, setting: Setting): Shape | null {
  const glyphs = notation(line, token);
  if (SHORT.test(glyphs)) return token.bracketed && /^[A-Za-z\d]$/.test(glyphs) && !(setting.category === "beside" && setting.bar) ? null : "short";
  // A type's upright letter and a mathematical capital for its
  // introduction or elimination ("U 𝐼", "F 𝐸"), as ×𝐸 and 1𝐼 are named.
  if (new RegExp(`^[A-Z] [${CAP}]$`, "u").test(token.text) && !/[A-Z]/.test(token.text.slice(-2))) return "short";
  return token.bracketed && new RegExp(`^[${GREEK}\\u{1D44E}-\\u{1D467}]{1,2} \\p{L}[\\p{L}\\d]{0,15}$`, "u").test(token.text) ? "spaced" : null;
}

// A line enclosed by a ring or box drawn round it alone, no more than
// twice its size across.
const ringed = (page: Page, line: Line) => page.drawn.some((d) => d.w > 1.5 && d.h > 1.5 && d.w <= 2.5 * line.size && d.h <= 2.5 * line.size
  && d.x <= line.x0 + 0.5 && d.x + d.w >= line.x1 - 0.5 && d.y <= line.top + 0.5 && d.y + d.h >= line.bottom - 0.5);

// A line in a frame drawn round it alone, a rectangle or two uprights and
// two strokes across hugging it: a judgment's form.
function framedAlone(page: Page, line: Line): boolean {
  const pad = 1.5 * line.size;
  const holds = (x0: number, y0: number, x1: number, y1: number) => x0 <= line.x0 + 0.5 && x1 >= line.x1 - 0.5 && y0 <= line.top + 0.5 && y1 >= line.bottom - 0.5
    && x0 >= line.x0 - pad && x1 <= line.x1 + pad && y0 >= line.top - pad && y1 <= line.bottom + pad;
  if (page.drawn.some((d) => d.w > 1.5 && d.h > 1.5 && holds(d.x, d.y, d.x + d.w, d.y + d.h))) return true;
  const sides = page.drawn.filter((d) => upright(d) && d.y <= line.top + 0.5 && d.y + d.h >= line.bottom - 0.5 && d.h <= line.bottom - line.top + 2 * pad);
  return sides.some((a) => sides.some((b) => b.x > a.x && holds(a.x, Math.max(a.y, b.y), b.x, Math.min(a.y + a.h, b.y + b.h))));
}

// A short name with a sign or a Greek letter in it, not a lone letter
// or digit: its face is the math's (a lone "c" is set as its paper's
// labels are, or is a diagram's lettering).
const signed = (shape: Shape, line: Line, token: Token) => shape === "short" && /[^A-Za-z\d]/.test(notation(line, token));

const capitals = (text: string) => text === text.toUpperCase();
const capitalised = (text: string) => /^\p{Lu}/u.test(text);

// Whether a name of this shape may label a rule in this category, and
// the rule that says so; null where it may not.
// A row that steps: an arrow or a turnstile between its sides, not the
// equation a grammar defines its categories by.
const STEP = /[→⟶↦⟼⇒⟹⇛⤇⇓⇝↝⤳↠⇐⊢⊣⊨⊩]|->|=>|~>/u;
// An arrow starred is the relation's closure: its row states where many
// steps lead, a goal reached, no step of its own ("𝑚𝑎𝑝 (𝑛1 × 32) 𝑓 ↦−→∗ …"
// tagged "(Tile1D)").
const CLOSURE = /(?:[→⟶↦⟼⇒⟹⇛⤇⇝↝⤳↠−-]|->|=>|~>)+\s*[∗*⋆]/gu;
const steps = (l: Line) => STEP.test(l.text.replace(CLOSURE, " "));
const LAW = /[⇔⟺]|[−-]∗/u;
// A row that reduces: an arrow between its sides. A turnstile's row
// states a judgment, and a bare word heading one names its form
// ("Typing" before "Γ ⊢ 𝑒 : 𝜏"), as one heading a grammar's row names
// its category.
const ARROW = /[→⟶↦⟼⇒⟹⇛⤇⇓⇝↝⤳↠]|->|=>|~>/u;
const reduces = (l: Line) => ARROW.test(l.text.replace(CLOSURE, " "));

// A phrase in parentheses at the margin ending a row with a relation, or
// a capitalised word (not camelCase) ending one that neither steps nor
// states a law (one that does may name its rule already): a group's title
// ("(Kinding)") or a rule's name, as findRules weighs it. A numeral, roman
// or a letter's with digits, tags an equation or a program ("(II)", "(P2)");
// by a definition the name is the definition's ("(Conflict relation)" by
// "G.cf ≜ …"), and a program's bindings relate nothing ("(Awkward)" by
// "let r = ref(0) in λf. r ← 1; f (); !r").
const entitled = (shape: Shape, token: Token, category: Category | Setting["category"], row: Line[]) => category === "margin" && token.bracketed && !token.square
  && (shape === "phrase" || (shape === "word" && capitalised(token.text) && !camel(token.text) && /\p{L}{3}/u.test(token.text) && !/^[IVXL]+$/u.test(token.text) && !row.map(relational).some((l) => steps(l) || LAW.test(l.text))))
  && !row.some((l) => DEFINES.test(l.text) || /:=|≔/u.test(l.text)) && RELATION.test(row.map((l) => relational(l).text.replace(/\blet\s+[^=]{1,20}=/gu, " ")).join(" "));

function allowed(shape: Shape, token: Token, category: Category, row: Line[] = [], side: Setting["side"] = "right"): string | null {
  // A word in parentheses at the margin names a row that steps ("(send)"
  // after a reduction) or states a separation logic's law, an equivalence
  // or a wand ("(TokSplit)" after "TokState𝑞₁+𝑞₂(𝛾, 𝑠) ⇔ …"); beside a
  // grammar's equation it tags a category ("(Actors)" after "A = x :
  // Σ"), unless in lower case it names a law
  // as below ("(filter)" after "push(𝑣) · pop(𝑤) ≡ 0").
  if (category === "margin" && shape === "word" && token.bracketed && !token.square && row.map(relational).some((l) => steps(l) || LAW.test(l.text))) return RULE_NAME_MARGIN.id;
  // Capitalised words name a rule only beside its bar: over one they head
  // a group of rules or a table's rows ("Well-formed Type", "Prior Work"),
  // at a row or the margin a figure's group (rule.shape.title).
  if (shape === "title" && category !== "beside" && category !== "over") return null;
  switch (category) {
    case "beside":
      return RULE_NAME_BESIDE.id;
    case "over":
      return shape === "short" && !token.bracketed ? null : RULE_NAME_OVER.id;
    case "row":
      // A bare word heading a row that reduces stands as the paper's
      // convention allows, a weak label among strong ones set as it is
      // (app and beta in small capitals at the head of reductions headed
      // unw-inter-zone), or an entailment as they do (bind among
      // standard-bind and unsound-bind; findRules holds it to such a
      // column); heading a grammar's row, or ending a row, it names the
      // judgment's form or the category, unless in capitals ending its
      // formula's own line, as a bar-less axiom's
      // label is set (CaReSL's RET after its triple; tokenOf).
      const ends = token.side === "tail" && capitals(token.text) && /\p{Lu}{2}/u.test(token.text);
      return shape === "symbol" || (shape === "short" && !token.bracketed) || (shape === "word" && !token.bracketed && !ends && (token.colon || side !== "left" || !row.some((l) => reduces(l) || /[⊢⊨]/u.test(l.text)))) || (shape === "phrase" && !token.bracketed) ? null : RULE_NAME_ROW.id;
    case "margin":
      // A parenthesised word there in lower case names a law as its
      // neighbours do ("(filter)" between "(push-pop)" and "(pop-push)");
      // a capitalised one titles a group ("(Kinding)"), unless camelCase,
      // no word of a title, by an axiom: it stands as findRules weighs it,
      // cited or among cited ones ("(IrrHB)" and "(CohWW)" by their
      // axioms). By a definition it names the clause or the definition
      // ("(LiftRec)" by "lift Ψ (rec f x. e) ≜ …"), by a program the program
      // ("(LBfd)" by "𝑥 := 𝑦;", a statement ending in its semicolon).
      // A bare name in capitals there, small capitals as a bar-less axiom's
      // label is set, names a law or a step at the row's end as a bracketed
      // one does (CaReSL's SPLITISL after "s₁; T₁ ∗ s₂; T₂ ⇔ …").
      // A capitalised word or phrase in parentheses ending a row that
      // relates stands as findRules weighs it (entitled): cited in its
      // brackets, or set among strong names or a figure of axioms
      // ("(Neutrality)" after "𝑒 ⪯ctx () : 1", cited as "Refinement
      // (Neutrality) expresses …"; "(Atomicity)" among "(RR-coherence)"
      // and "(No-promises)").
      if (entitled(shape, token, category, row)) return RULE_NAME_MARGIN.id;
      return shape === "phrase" || shape === "short" ? null : shape === "hyphen" || shape === "spaced" || (shape === "word" && (token.square || (token.bracketed && (!capitalised(token.text) || (camel(token.text) && !row.some((l) => DEFINES.test(l.text) || /:=|≔|;\s*$/u.test(l.text)))))))
        || (shape === "word" && !token.bracketed && capitals(token.text) && /\p{Lu}{2}/u.test(token.text) && row.map(relational).some((l) => steps(l) || LAW.test(l.text))) ? RULE_NAME_MARGIN.id : null;
  }
}

// ------------------------------------------------------------ pass 4: conventions

// The font most of a line is set in, whatever its size ("CMSS8" and
// "CMSS9" are one face).
const family = (font: string) => font.replace(/\d+$/, "");
// The face of a stretch of a line, or of all of it but a stretch: the
// font most of its letters are set in (a line naming five rules in small
// capitals is still running text).
// A whole line's face is read once.
const faces = new WeakMap<Line, string>();
function faceOf(line: Line, stretch?: { start: number; end: number; but?: boolean }): string {
  if (stretch) return faceIn(line, stretch);
  let face = faces.get(line);
  if (face === undefined) faces.set(line, face = faceIn(line, { start: 0, end: line.text.length }));
  return face;
}
function faceIn(line: Line, stretch: { start: number; end: number; but?: boolean }): string {
  const counts = new Map<string, number>();
  for (let i = 0; i < line.text.length; i += 1) {
    const inside = i >= stretch.start && i < stretch.end;
    if (stretch.but ? inside : !inside) continue;
    const ref = line.chars[i];
    if (!ref || ref.run < 0 || !/[\p{L}\d]/u.test(String.fromCodePoint(line.text.codePointAt(i)!))) continue;
    const font = family(line.runs[ref.run].font);
    counts.set(font, (counts.get(font) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
}
// Where a label stands across the page, its brackets with it.
function labelSpan(line: Line, token: Token): [number, number] {
  if (token.side === "whole") return [line.x0, line.x1];
  const open = token.bracketed ? line.text.slice(0, token.start).search(/[[(]\s*$/) : token.start;
  const close = token.bracketed ? token.end + line.text.slice(token.end).search(/[\])]/) : token.end - 1;
  return [edgesOf(line, open)?.[0] ?? line.x0, edgesOf(line, close)?.[1] ?? line.x1];
}
// The face of the bracket opening a bracketed token.
function bracketFace(line: Line, token: Token): string {
  const at = line.text.slice(0, token.start).search(/[[(]\s*$/);
  const ref = at < 0 ? undefined : line.chars[at];
  return ref && ref.run >= 0 ? family(line.runs[ref.run].font) : "";
}
// Every face a token's letters are set in, as one string ("CMBX+CMTI"
// for a bold name with an italic subscript).
// A glyph read as a letter or digit (matha's prime as "1") is no letter.
function facesOf(line: Line, token: Token): string {
  const faces = new Set<string>();
  const text = glyphsOf(line);
  for (let i = token.start; i < token.end; i += 1) {
    const ref = line.chars[i];
    if (!ref || ref.run < 0 || !/[\p{L}\d]/u.test(String.fromCodePoint(text.codePointAt(i)!))) continue;
    faces.add(family(line.runs[ref.run].font));
  }
  return [...faces].sort().join("+");
}

interface Candidate { line: Line; page: Page; token: Token; shape: Shape; setting: Setting & { category: Category }; rule: string; convention: string }

// A weak label — a single word — stands only where the paper sets two or
// more labels the same way, or where the text cites it (rule.convention).
const weak = (c: Candidate) => c.shape === "word" || (c.shape === "phrase" && Boolean(c.setting.bar)) || c.shape === "short" || c.shape === "title" || (c.shape === "spaced" && new RegExp(`^(?:[${MATH_LOWER}]|[${GREEK}] \\p{Ll})`, "u").test(c.token.text)) || (c.shape === "spaced" && /[\d↓↑]$/u.test(c.token.text));

// ------------------------------------------------------------ pass 6: boxes

interface Box { x: number; y: number; w: number; h: number }

// A line of delimiters alone: stretched ones set as a line of their own
// (a spec's tall braces), or the pieces of one from the extension font.
const extended = (l: Line) => l.runs.some((r) => EXTENSION.test(r.font)) && l.runs.every((r) => EXTENSION.test(r.font) || !r.text.trim());
// Its index goes with it (the "tid,Φ" of a triple's closing brace).
const delimiting = (l: Line) => STRETCHED.test(l.text) || extended(l)
  || (l.runs.some((r) => EXTENSION.test(r.font)) && l.runs.every((r) => EXTENSION.test(r.font) || !r.text.trim() || r.size < l.size - 0.5));
// Where a line reaches up and down the page. A big delimiter set alone
// from the extension font hangs from where it is set, its glyph under its
// baseline, at least as deep as the smallest (a \big one, 1.2 of its
// size): the layout sets it as a letter, raised off the row it encloses
// (Ht-na-alloc's "}" closing its postcondition). The pieces of one
// stretched further stand one on the next, a step apart, and the
// layout's letter box holds each. A line of them may hold both (case_def's
// "⟨" beside a piece of its "‖"), so each run is weighed on its own; a
// line of text with a big bracket in it is as tall as its text.
const extensionRuns = new WeakMap<Page, Line["runs"]>();
function extentOf(page: Page, l: Line): [number, number] {
  if (!extended(l)) return [l.top, l.bottom];
  let all = extensionRuns.get(page);
  if (!all) { all = page.lines.flatMap((o) => o.runs.filter((r) => EXTENSION.test(r.font) && r.text.trim())); extensionRuns.set(page, all); }
  const reach = l.runs.filter((r) => r.text.trim()).map((r): [number, number] => {
    if (!EXTENSION.test(r.font)) return [r.baseline - 0.8 * r.size, r.baseline + 0.22 * r.size];
    const stacked = all.some((o) => o !== r && o.x < r.x + r.width && o.x + o.width > r.x && Math.abs(o.baseline - r.baseline) <= r.size);
    return stacked ? [r.baseline - 0.8 * r.size, r.baseline + 0.22 * r.size] : [r.baseline - 0.1 * r.size, r.baseline + 1.2 * r.size];
  });
  return reach.length ? [Math.min(...reach.map((e) => e[0])), Math.max(...reach.map((e) => e[1]))] : [l.top, l.bottom];
}
// A side condition: an equation, an order, a membership or a word that
// sets one; an arrow or a turnstile makes a judgment, the next rule's.
const CONDITION = /[=≠≡∈∉⊆⊂⊇⊃<>≤≥∤#]|\b(?:if|where|when|fresh|provided|unless)\b/u;

// The rule a label names, as set (rule.box). With a bar, the bar's width
// joined with the label, the lines within 0.8 of a leading of the bar,
// then every line touching those within reach. Without one, the row. A
// line takes part only where it overlaps the bar and the label: the next
// rule's label, set a hair from the bar on its other side, is not in it.
// Nor is a caption, another label (`others`), a line set just under or over
// another bar (that rule's conclusion or premise), a line of running
// text round a rule set inline, a line over a label that stands over
// its premises, or, in a row, a line on another label's row (but for a
// label over its rule, one heading the next column a blank to the right:
// ru-write-spec beside ru-commit-spec's second precondition line).
interface Others { lines: Set<Line>; bars: Drawn[] } // the other labels on the page and their bars
// A line of plain words, upright, no letter of a formula or a listing in
// it and no relation between them, is a heading over a group of rules
// ("Server Setup Specifications:", "Path typing", "Rules for the
// post-crash modality") or a line of the prose round a figure (the
// sentence's end "consequence." over ACSQ), however short and in whatever
// weight: no premise, conclusion or side condition, which have a term in
// them ("x fresh", "tight T") or a lone constant ("False"). A heading set
// in bold may be italic, or name a thing in code ("Fuel burning, fork and
// the full transition of OM"); a program's bold keywords have its
// variables between them ("match 𝑜 with").
const WORDS = /^[\s\p{L}\d().,;:§'’\-–[\]]+$/u;
function plainWords(l: Line): boolean {
  const text = l.text.trim();
  if (!WORDS.test(text) || RELATION.test(text)) return false;
  const lettered = l.runs.filter((r) => /\p{L}/u.test(r.text));
  const letters = (runs: typeof lettered) => runs.reduce((n, r) => n + r.text.replace(/[^\p{L}]/gu, "").length, 0);
  const bold = lettered.every((r) => r.bold || MONO.test(r.font)) && letters(lettered.filter((r) => r.bold)) >= (2 / 3) * letters(lettered);
  const plain = !/[\u{1D400}-\u{1D7FF}]/u.test(text) && !lettered.some((r) => r.italic || ITALIC.test(r.font) || SYMBOLIC.test(r.font) || MONO.test(r.font) || r.sub || r.sup);
  if (!bold && !plain) return false;
  const words = text.split(/\s+/).filter((w) => /\p{L}{3}/u.test(w));
  return words.length >= 2 || (words.length === 1 && /[.:]$/.test(text));
}
// What a box holds: its lines, and the ends of a bar it found for itself.
interface Held { lines: Line[]; strokes: number[] }
const SIDE_CONDITION = /^\s*(?:where|when|provided|unless)\s/iu;
function boxOf(page: Page, label: Line, setting: Setting, type: Type, others: Others = { lines: new Set(), bars: [] }, out?: Held): Box {
  const bars = others.bars.filter((d) => d !== setting.bar);
  // A line nearer this rule's own bar, over or under it within its span,
  // is this rule's (T-If2's conclusion, its arrow's label raising its top
  // to the bar, over T-Write's axiom bar).
  const gap = (l: Line, d: Drawn) => Math.min(Math.abs(l.top - d.y), Math.abs(l.bottom - d.y));
  // A line opening with a relation hard under a bar's conclusion runs it
  // on, whatever bar is nearer (Lookup's "→ ⟨𝐸[access(body, 𝑗…)], …⟩" over
  // AcceptRun's premises).
  const continues = (l: Line, d: Drawn) => /^\s*[→⟶⇒↦=≡⊢]/u.test(l.text) && page.lines.some((o) => o !== l && !o.furniture && o.bottom <= l.top + 1 && l.top - o.bottom <= 0.5 * type.leading
    && o.x0 < l.x1 && o.x1 > l.x0 && o.top >= d.y - 1 && o.top <= d.y + 0.8 * type.leading && d.x < o.x1 && d.x + d.w > o.x0);
  const own = (l: Line, d: Drawn) => Boolean(setting.bar) && setting.bar!.x < l.x1 && setting.bar!.x + setting.bar!.w > l.x0 && (gap(l, setting.bar!) < gap(l, d) || continues(l, setting.bar!));
  // A glyph at another bar's end (Iris's "∗" closing each bar) is that
  // rule's too.
  const another = (l: Line) => bars.some((d) => (d.x - TOUCH * label.size < l.x1 && d.x + d.w + TOUCH * label.size > l.x0 && (Math.abs(l.top - d.y) <= 0.8 * type.leading || Math.abs(l.bottom - d.y) <= 0.8 * type.leading) && !own(l, d)) || continues(l, d));
  // A premise in words ("t₂ →* true implies …") over the bar, within its
  // span, is no running text.
  const bar = setting.bar;
  const premise = (l: Line) => Boolean(bar) && l.x0 >= bar!.x - label.size && l.x1 <= bar!.x + bar!.w + label.size && l.bottom <= bar!.y + 1 && l.bottom >= bar!.y - 1.5 * type.leading;
  // Nor is a line of a specification under its label set well in from
  // the column's edge with a relation in it (AU-ACCESS-DIAFRAME's
  // "… match 𝑚𝑣 with None ⇒ … | Some 𝑣 ⇒ 𝑄 end").
  const specified = (l: Line) => !bar && setting.side === "over" && l.top >= label.bottom - 1 && RELATION.test(l.text) && l.x0 > (columnSpan(page, l)?.[0] ?? type.text.x0) + 4 * label.size;
  // Nor is a conclusion set in the text's face hard under the bar,
  // within its span (wp-conj0's "wp 𝒕₁{𝑄₁} ∧ wp 𝒕₂{𝑄₂} ⊢ wp (𝒕₁ + 𝒕₂) {…}",
  // Sub-recv's "?(𝑥₁)⟨𝑣₁⟩{𝑃₁}; p₁ ⊑ …" under its bar of dashes).
  const conclusion = (l: Line) => Boolean(bar) && l.x0 >= bar!.x - label.size && l.x1 <= bar!.x + bar!.w + label.size && l.top >= bar!.y - 1 && l.top <= bar!.y + 0.8 * type.leading && RELATION.test(l.text);
  // Nor is a line set smaller than the text, as a figure is ("when T₂ ≠
  // … and …" under E_Forget).
  // A side condition ("where 0−free(ℓ, E) and …") set in from the rule's
  // edge under its row is no running text either.
  // Nor is a line set in from both edges of the paper's column, as a
  // display is: a paragraph's lines start at the column's edge or an
  // indent from it and fill it but the last (au-access-diaframe's "∅|⇛ match
  // 𝑚𝑣 with None ⇒ … end").
  // A heading set so over the rules ("Rules for congruence … plus:" over
  // Symm) holds no relation.
  const displayed = (l: Line) => RELATION.test(l.text) && ((c) => l.x0 > c.x0 + 2 * label.size && l.x1 < c.x1 - label.size)(type.columns.find((c) => c.x0 <= (l.x0 + l.x1) / 2 && (l.x0 + l.x1) / 2 <= c.x1) ?? type.text);
  // Nor is a bar set as a line of dashes, its star and all (Inv-Open's
  // "−−−∗", set in the text's face).
  // A line of a paragraph set in words from the column's edge to its
  // edge is running text, whatever face its emphasis takes ("The final
  // state of the borrow is prophesied as …" under mutbor).
  const measure = columnSpan(page, label);
  const paragraph = (l: Line) => measure !== null && l.text.length >= 40 && l.x0 <= measure[0] + label.size && l.x1 >= measure[1] - label.size
    && l.text.split(/\s+/).filter((w) => /^[(“"]?[^\P{L}\u{1D400}-\u{1D7FF}]{3,}[)”",.;:]?$/u.test(w)).length >= 4;
  const running = (l: Line) => (prose(l, type) || paragraph(l)) && l.size >= 0.95 * type.bodySize && !displayed(l)
    && !(/^\s*(?:where|if|when|provided|unless)\b/i.test(l.text) && l.x0 > label.x0 + 2 * label.size)
    && !l.text.split(/\s+/).filter(Boolean).every(textBar);
  // Nor is a line set from the column's left edge reaching well left of
  // the bar and its label: a paragraph's line hard by a rule set in the
  // text ("ℓ₁ ≻ ℓ₂, and …:" over N-Strict, a theorem under E-β).
  // Without a bar, the same holds of a line over the label, not level
  // with it, reaching well left of the rest of its row ("when decoding
  // variant V :" over P-Fld's axiom, the label set level with both).
  const inset = setting.row.filter((l) => l.x0 > type.text.x0 + label.size);
  const rowStart = Math.min(label.x0, ...inset.map((l) => l.x0));
  const flushLeft = (l: Line) => l.x0 <= type.text.x0 + label.size && (bar ? l.x0 < Math.min(bar.x, label.x0) - 2 * label.size && leftOf(l, bar, label) === l.x0
    : inset.length > 0 && l.x0 < rowStart - 2 * label.size && l.bottom <= label.top + 1);
  // A gloss set under a bar-less row, in past where its formula starts
  // and not past where it ends, explains the rule's notation ("𝐺\𝑛′→𝛼 𝑛′
  // is 𝐺 with all … removed" under fix's "where"): a paragraph round a
  // rule set inline starts at the column's edge, or beside the rule.
  const body = setting.row.filter((l) => l !== label && l.x0 > label.x1);
  const gloss = (l: Line) => !bar && setting.side !== "over" && body.length > 0 && l.top >= label.bottom - 1
    && l.x0 > Math.min(...body.map((r) => r.x0)) + 2 * label.size && l.x0 < Math.max(...body.map((r) => r.x1));
  // A label beside its row stands clear of the lines over it: one
  // reaching over the label is no part of the row, but the paragraph or
  // row over it ("to the conjunction of the following constraints of C11:"
  // over "• hb is irreflexive.  (IRREFLEXIVE-HB)").
  const overhead = (l: Line) => !bar && setting.side !== "over" && l.bottom <= label.top + tolerance(l, label) && !onRow(l, label)
    && Math.min(l.x1, label.x1) - Math.max(l.x0, label.x0) > tolerance(l, label);
  // Nor, beside a bar-less row, is a line set in the label's column as
  // the label is, in brackets or with no relation in it, or a line on its
  // row: that is another row's label, found or not, and its row
  // ("(stacks•IN-unique)", split in two by its raised IN, under
  // stacksIN-agree; "(Π⟨ ◁ ⟩ introduction)" under "(Πσ introduction)"); a
  // premise set under the label is no label.
  const alike = (m: Line) => m !== label && !m.furniture && !onRow(m, label) && Math.min(m.x1, label.x1) - Math.max(m.x0, label.x0) > tolerance(m, label)
    && (!RELATION.test(m.text) || /^\s*[[(].*[\])]\s*$/u.test(m.text)) && Math.abs(m.size - label.size) <= 0.5 && faceOf(m) === faceOf(label);
  let alikes: Line[] | undefined;
  const labelled = (l: Line) => !bar && setting.side !== "over" && !onRow(l, label) && (alike(l) || (alikes ??= page.lines.filter(alike)).some((m) => m !== l && onRow(m, l)));
  // A bracket's piece at the text's size hanging under the row's baseline
  // is the next row's, its big bracket reaching up to this one (NewGhost's
  // ")" level with GetTicket's second line).
  const hung = (l: Line) => !bar && setting.side !== "over" && STRETCHED.test(l.text) && l.size <= LABEL_SIZE * label.size && l.baseline > label.baseline + 0.3 * label.size
    && !setting.row.includes(l);
  // Along a bar-less row, a label set as this one is, level with it and
  // with more past it, is the next rule's, found or not: the row stops
  // short of it (FLD-2 along FLD-1's row, each boxed beside its rule); at
  // the row's end it is a side condition ("(𝑑 fresh)").
  const token = tokenOf(label, false, true) ?? shortOf(label, false, true);
  const alikeLabels = bar || !token ? [] : page.lines.filter((l) => l !== label && !l.furniture && level(l, label) && sameColumn(page, l, label)
    && Math.abs(l.size - label.size) <= 0.5 && ((t) => t?.side === "whole" && t.bracketed === token!.bracketed && faceOf(l, t) === faceOf(label, token!))(tokenOf(l))
    && page.lines.some((o) => o !== l && !o.furniture && level(o, l) && (l.x0 >= label.x1 ? o.x0 >= l.x1 - 1 : o.x1 <= l.x0 + 1)));
  const rowFences = setting.side === "over" ? [] : alikeLabels;
  const pastFence = (l: Line) => rowFences.some((f) => (f.x0 >= label.x1 && l.x0 >= f.x0 - 1) || (f.x1 <= label.x0 && l.x1 <= f.x1 + 1));
  // A delimiter stretched over a stack of lines (a specification's tall
  // braces) is set larger than any line of the rule, however far from a
  // broken font: it takes part, and carries what it brackets (Acq-Read's
  // postcondition in braces after "{⊒𝑉 ∗ ℓ ↦ ℎ} ∗acq ℓ").
  const tall = page.lines.filter((l) => !l.furniture && /\S/.test(l.text) && STRETCHED.test(l.text) && l.size > 2 * label.size && l.size <= 12 * label.size);
  // A line hard under another bar with a label of its own beside it is
  // that rule's conclusion, found or not (T-While's "while (e) do c, s →
  // …" over T-Read's premise).
  const labelledBar = (d: Drawn) => page.lines.some((o) => o !== label && !o.furniture && tokenOf(o)?.side === "whole" && Math.abs((o.top + o.bottom) / 2 - d.y) <= LEVEL * o.size
    && (Math.abs(o.x0 - d.x - d.w) <= 2 * o.size || Math.abs(d.x - o.x1) <= 2 * o.size));
  const concluding = (l: Line) => Boolean(bar) && l.bottom <= bar!.y + 1 && page.drawn.some((d) => d !== bar && across(d) && d.w >= 2 * label.size && l.top >= d.y - 1 && l.top <= d.y + 0.5 * type.leading
    && Math.min(l.x1, d.x + d.w) - Math.max(l.x0, d.x) >= 0.5 * Math.min(l.x1 - l.x0, d.w) && !hugs(page, d, type) && labelledBar(d));
  // A piece of the extension font stands on no row the layout's letter
  // box for it meets, its glyph hanging from where it is set: it joins
  // the rows it encloses (below), not the one over them ("(β∀)"'s over
  // case_cons's "⟨" and "‖"), unless it is set as tall as a stack.
  // Nor is a heading: words in bold, or a phrase closed by a colon, set
  // over the rules they head ("Path typing" over P-VAR, "Flush actions:"
  // over F1, "Evaluation contexts:" under bin-op's conclusion), nor a
  // numbered paragraph's head ("G.2.6 [!C]. The rule is" over !C).
  const heading = (l: Line) => l !== label && ((!RELATION.test(l.text) && /^\s*\p{L}[\p{L}\s.,-]*\s\p{L}[\p{L}\s.,-]*:?\s*$/u.test(l.text) && (l.bold || /:\s*$/u.test(l.text)))
    || /^\s*(?:[A-Z]|\d+)(?:\.\d+)+\.?\s.*\b\p{Ll}{2,}\s+\p{Ll}{2,}/u.test(l.text));
  // A definition's head over a bar-less row ("consistentC11(…) ≜" over
  // ConsistentMO1's axiom) and a "where" clause set out left of the row
  // under it, what stands on its line with it ("where hb ≜ (sb ∪ sw)⁺"
  // under GPS's ConsistentAlloc, RSL's "where iswrite…(𝑎) ≝ …"), are the
  // definition's, no rule's lines.
  const rowTop = Math.min(...setting.row.map((l) => l.top)), rowBottom = Math.max(...setting.row.map((l) => l.bottom)), rowLeft = Math.min(...setting.row.map((l) => l.x0));
  const defining = (l: Line) => !bar && setting.side === "right" && setting.row.length > 0 && !setting.row.includes(l)
    && ((/[≜≝≙]\s*$/u.test(relational(l).text) && l.bottom <= rowTop + 1) || (l.top >= rowBottom - 1 && page.lines.some((w) => /^\s*where\s/u.test(w.text) && (w === l || onRow(w, l)) && w.x0 < rowLeft - label.size)));
  // Under the label of a bar-less rule, the line hard under it is its
  // axiom, in words or not (T-low-copy's "LowPtr copy"): a heading stands
  // over the rules it heads.
  const axiom = (l: Line) => !bar && l.top >= label.bottom - tolerance(l, label) && l.top - label.bottom <= 0.6 * type.leading
    && l.x0 < label.x1 && l.x1 > label.x0;
  const lines = [...ruleLines(page, label, type), ...tall].filter((l) => (!extended(l) || tall.includes(l)) && !others.lines.has(l) && !overhead(l) && !labelled(l) && !hung(l) && !pastFence(l) && !another(l) && !concluding(l) && !setInto(page, l) && !heading(l) && !defining(l) && (!running(l) || premise(l) || conclusion(l) || gloss(l) || specified(l)) && (!plainWords(l) || setting.row.includes(l) || axiom(l)) && !flushLeft(l) && !CAPTION.test(l.text)
    && (setting.side !== "over" || l.top >= label.top - tolerance(l, label))
    && (setting.bar || ![...others.lines].some((o) => onRow(o, l) && !(setting.side === "over" && o.x0 >= l.x1 + 4 * label.size))));
  // Labels set level over bar-less rows head columns: a row keeps to its
  // own, from its label's left edge to the next label's ("(Ast-Gen)" and
  // "(Sec-Tls)" over two reductions), found or not (err-1 beside
  // err-split).
  const columns = !bar && setting.side === "over" ? [...new Set([...others.lines, ...alikeLabels])].filter((o) => o !== label && level(o, label)) : [];
  const fence = Math.min(...columns.filter((o) => o.x0 > label.x1).map((o) => o.x0));
  const fenced = (l: Line) => columns.length > 0 && ((l.x0 + l.x1) / 2 < label.x0 || (l.x0 + l.x1) / 2 > fence);
  const slack = setting.bar ? 0 : BESIDE * label.size;
  const taken = new Set<Line>([label]);
  let x0: number, x1: number;
  if (bar) {
    x0 = Math.min(bar.x, label.x0); x1 = Math.max(bar.x + bar.w, label.x1);
    for (const l of lines) if (l.x0 <= x1 + slack && l.x1 >= x0 - slack && l.bottom >= bar.y - 0.8 * type.leading && l.top <= bar.y + 0.8 * type.leading) taken.add(l);
    // A conclusion set tall, in big brackets, may start further under its
    // bar (R-LOOP-REPEAT's "Γ, Δ, [for 𝑖 in 𝐼 do …]"): with nothing taken
    // under the bar, the first lines under it within its span are its.
    if (![...taken].some((t) => t.top > bar.y - 1)) {
      const next = lines.filter((l) => l.x0 >= bar.x - label.size && l.x1 <= bar.x + bar.w + label.size && l.top > bar.y && l.top <= bar.y + 1.2 * type.leading && !others.lines.has(l) && tokenOf(l)?.side !== "whole");
      const first = Math.min(...next.map((l) => l.top));
      for (const l of next) if (l.top <= first + 0.5 * type.leading) taken.add(l);
    }
    // A side condition set level with the bar, a blank past its end, is the
    // rule's ("ξ ∉ Δ" right of ∀-INTRO's bar, "e is atomic" right of
    // inv-open-clwp's): no label, nor a line of another rule's.
    for (const l of lines) {
      if (taken.has(l) || Math.abs((l.top + l.bottom) / 2 - bar.y) > LEVEL * l.size || tokenOf(l)?.side === "whole" || !sameColumn(page, l, label) || worded(l)) continue;
      if (l.x0 >= x1 && l.x0 - x1 <= label.size) { taken.add(l); x1 = Math.max(x1, l.x1); }
    }
    // Under a label over the rule, a side condition level with the bar
    // just past its end is the rule's ("(⊗ ∈ {♦, ♣})" after Update's bar),
    // a token among them ("proj(𝑡)" by wp-projᵢ's bar) too.
    if (setting.side === "over") {
      for (const l of lines) {
        if (l.top > bar.y + 0.5 * l.size || l.bottom < bar.y - 0.5 * l.size || !sameColumn(page, l, label)) continue;
        if (tokenOf(l)?.side === "whole" && !(Math.abs((l.top + l.bottom) / 2 - bar.y) <= LEVEL * l.size && l.x0 >= x1 - 1 && l.x0 - x1 <= 2 * label.size)) continue;
        // Past its end only: what stands level before its start is the
        // figure's other part (a listing left of T-Body's bar).
        if (!(l.x0 >= bar.x + bar.w - label.size && l.x0 - bar.x - bar.w <= 2 * label.size)) continue;
        // One over or under a bar of its own is the next rule's premise or
        // conclusion (AltNNot WHNF's beside AltNWHNF).
        if (page.drawn.some((d) => d !== bar && across(d) && d.w >= 2 * label.size && d.x < l.x1 && d.x + d.w > l.x0 && (Math.abs(d.y - l.bottom) <= 0.5 * type.leading || Math.abs(d.y - l.top) <= 0.5 * type.leading))) continue;
        taken.add(l); x0 = Math.min(x0, l.x0); x1 = Math.max(x1, l.x1);
      }
    }
  } else {
    // A glyph at another's bar is that rule's, on this row or not.
    for (const l of setting.row) if (!flushLeft(l) && !another(l) && !extended(l) && !pastFence(l) && !fenced(l)) taken.add(l);
    x0 = Math.min(...[...taken].map((l) => l.x0)); x1 = Math.max(...[...taken].map((l) => l.x1));
  }
  // Past the conclusion, a line over another bar is that rule's premise
  // (Assign's over Access's conclusion; 1⊥'s over ⊗⅋'s, though "1⊥" is no
  // name found), unless it opens with a relation: the conclusion broken
  // over two lines (Define's "→ ⟨body…⟩"). That bar has a conclusion
  // under it: a frame's edge under the figure concludes nothing (CAS's
  // "B′(x) = ε" over the edge of Semantics 2). Running on from a line
  // over it (`end`), a line hard under that and further from the lines
  // under it hangs from this rule, the other rule's premise between (STORE's
  // "B′(x) = l · pc" over FLUSH's "B(x) = l · b").
  // Or it hangs from the conclusion within its bar's span, half as far as
  // it stands over the other bar's premises (∨-E's "Right x₂ → e₂} : ϕ" a
  // blank over ⇒-E's).
  const hangs = (l: Line, d: Drawn) => {
    if (l.x0 < bar!.x - label.size || l.x1 > bar!.x + bar!.w + label.size) return false;
    const over = [...taken].filter((t) => t.bottom <= l.top + 1 && t.x0 < l.x1 && t.x1 > l.x0).map((t) => t.bottom);
    const under = lines.filter((o) => o.top >= l.bottom - 1 && o.bottom <= d.y + 1 && o.x0 < l.x1 && o.x1 > l.x0).map((o) => o.top);
    return over.length > 0 && 2 * Math.max(0, l.top - Math.max(...over)) < Math.min(d.y, ...under) - l.bottom;
  };
  // The premises may stack a few lines deep over that bar, each hard over
  // the next (∝-INTRO's three under POP-MONO's conclusion).
  const stacked = (l: Line, d: Drawn) => {
    let end = l.bottom;
    for (const o of lines.filter((o) => o.top >= l.bottom - 1 && o.bottom <= d.y + 1 && o.x0 < d.x + d.w && o.x1 > d.x).sort((a, b) => a.top - b.top)) {
      if (o.top - end > 0.6 * type.leading) break;
      end = Math.max(end, o.bottom);
    }
    return d.y - end <= 2 * type.leading && d.y - l.bottom <= REACH * type.leading;
  };
  const beyond = (l: Line, end?: number) => Boolean(bar) && l.top > bar!.y + 0.8 * type.leading && !/^\s*[→⟶⇒↦=≡⊢]/u.test(l.text)
    && page.drawn.some((d) => {
      if (d === bar || !across(d) || d.y <= l.bottom || !stacked(l, d) || d.x > l.x0 + label.size || d.x + d.w < l.x1 - label.size || !concludes(page, d, type) || hangs(l, d)) return false;
      if (end === undefined) return true;
      const between = page.lines.filter((o) => o !== l && !o.furniture && o.top >= l.bottom - 1 && o.bottom <= d.y + 1 && o.x0 < l.x1 && o.x1 > l.x0);
      return !between.length || Math.min(...between.map((o) => o.top)) - l.bottom <= l.top - end + 1;
    });
  // Over the bar, a line with another bar just over its letters is that
  // bar's conclusion, whatever accents rise past the bar (SAPP's dotted
  // "ė₁(ė₂)" over SLET's premises; TYFUN1's, touching TYFUN2's premises).
  // An accent drawn over a letter is no bar (the arrows over "𝛼⃗"), nor
  // a stroke over a term, shorter than half the line (EMMATCH's "‾𝑥 : 𝜏‾").
  const capped = (l: Line) => Boolean(bar) && l.bottom <= bar!.y + 1 && page.drawn.some((d) => d !== bar && across(d) && !overline(page, d, type) && d.x < l.x1 && d.x + d.w > l.x0
    && d.w >= 1.5 * type.bodySize && d.w >= 0.5 * (l.x1 - l.x0) && d.y >= l.top - 0.8 * type.leading && d.y <= inked(l) + 1);
  // A row opening with a relation goes on from the line hard over it
  // (GetTicket's "⇛ MyTkts(…)" under "MyTkts(…) ∗ AllTkts(M) ∗ t = …"):
  // that line is the row's first, not the row's over it.
  const opens = (l: Line) => /^\s*(?:[→⟶⇒⟹⇛↦=≡⊢⇔∗]|[−-]∗)/u.test(relational(l).text);
  const leads = (l: Line, r: Line) => r !== l && r.top >= l.bottom - tolerance(l, r) && r.top - l.bottom <= 0.6 * type.leading && r.x0 >= l.x0 && r.x0 < l.x1 && opens(r);
  const continued = (l: Line) => !bar && page.lines.some((r) => !setting.row.includes(r) && leads(l, r) && [...others.lines].some((o) => onRow(o, r)));
  // So does a row from a line hard over it left open by its relation, set
  // out left of it with no label on its row ("∀a, b. hb(a, b) ⟹" over
  // Coherence's "a ≠ b, ¬mo(rf(b), rf(a)), …").
  const heads = (l: Line, r: Line) => setting.side === "right" && r.top >= l.bottom - tolerance(l, r) && r.top - l.bottom <= 0.6 * type.leading && l.x0 < r.x0 - label.size && l.x1 > r.x0
    && RUN_OPEN.test(relational(l).text) && ![...others.lines].some((o) => onRow(o, l));
  if (!bar) {
    for (const r of setting.row.filter(opens)) for (const l of lines) if (leads(l, r) && !taken.has(l)) taken.add(l);
    for (const r of setting.row) for (const l of lines) if (heads(l, r) && !taken.has(l)) taken.add(l);
    x0 = Math.min(...[...taken].map((l) => l.x0)); x1 = Math.max(...[...taken].map((l) => l.x1));
  }
  // Without a bar, a relation drawn rather than set (Raw-CInv-Model-
  // Update's "⇛", a path between its two sides) carries the row across
  // the blank it stands in.
  const bridged = (l: Line) => !bar && ((ends) => drawnAt(page.drawn, Math.min(...ends), Math.max(...ends), l.top, l.bottom))(l.x0 > x1 ? [x1 + 2 * label.size, l.x0 - 2 * label.size] : [x0 - 2 * label.size, l.x1 + 2 * label.size]).some((d) => d.w <= 3 * label.size && across(d) && d.y >= l.top && d.y <= l.bottom
    && (l.x0 > x1 ? d.x <= x1 + 2 * label.size && d.x + d.w >= l.x0 - 2 * label.size : d.x + d.w >= x0 - 2 * label.size && d.x <= l.x1 + 2 * label.size));
  // A label over a tall stack of premises reaches its bar's conclusion;
  // one set under its formula's end ends its rule ((TAPP) over TUNWRAP's
  // reduction).
  // A bar-less specification labelled at its middle opens with its
  // quantifier: a triple closing in its brace hard over that line is the
  // specification before, and nothing over it is this one's
  // (acquireSpec's "{∃𝑠ᵣ ∉ O. …}𝜏" over "(∀𝜏, 𝜋, O, 𝑠ᵣ, 𝑄." opening
  // releaseSpec in Lawyer's Fig. 15).
  const closes = (l: Line) => lines.some((o) => o.bottom <= l.top + tolerance(o, l) && l.top - o.bottom <= 1.2 * type.leading && o.text.trim().length > 3 && /[}⟩][})⟩]*[^\s∗*−-]{0,3}\s*$/u.test(o.text) && o.x0 <= l.x0 + 2 * label.size && o.x1 > l.x0);
  const opening = !bar && setting.side === "right" ? lines.filter((l) => /^\s*\(?\s*∀/u.test(l.text) && l.top <= label.top + 1 && label.top - l.top <= REACH * type.leading && l.x1 < label.x0 && closes(l)).sort((a, b) => b.top - a.top)[0] : undefined;
  const closed = Boolean(opening);
  const within = (l: Line) => l.bottom >= label.top - REACH * type.leading && l.top <= Math.max(label.bottom + REACH * type.leading, bar ? bar.y + type.leading : -Infinity)
    && !(setting.ended && l.top >= label.bottom - tolerance(l, label)) && !(closed && opening && l !== opening && l.bottom <= opening.top + tolerance(l, opening));
  // A table's rule down the page between the row and a line parts them:
  // the line is the next column's cell (Px86's "B7,C7,G2,G3,G7" past the
  // rule closing (tso-fl-wufl)'s row).
  const ruledOff = (l: Line) => !bar && page.drawn.some((d) => upright(d) && d.h >= l.size && d.y <= (l.top + l.bottom) / 2 && d.y + d.h >= (l.top + l.bottom) / 2 && !boxSide(page, d, label)
    && ((d.x >= x1 - 1 && d.x <= l.x0 + 1) || (d.x <= x0 + 1 && d.x >= l.x1 - 1)));
  // A symbol drawn as a path, no text, is a piece of the row all the same
  // (RustBelt's ⇛∗ between "▷P" and "&κfull P ∗ …" in LftL-borrow).
  const paths = bar ? [] : page.drawn.filter((d) => d.w >= 1.5 && d.h > 1.5 && d.w <= 2 * label.size && d.h <= 2 * label.size);
  // Without a bar, a glyph the font drew as a path, level with the row,
  // carries it on over the blank it fills (the ⇛ of Raw-CInv-Model-Update
  // and the ⇛∗ of LftL-full-acc, drawn, the right side set past them).
  const glyph = (d: Drawn) => !bar && d.w <= 2 * label.size && d.h <= 1.5 * label.size && (d.h > 1.5 || d.w <= label.size);
  const inkedSpan = (from: number, to: number, line: Line) => {
    const row = (d: Drawn) => [...taken].some((t) => level(t, line) && d.y >= Math.max(t.top, line.top) - 1 && d.y + d.h <= Math.min(t.bottom, line.bottom) + 1);
    for (let grew = true; grew;) {
      grew = false;
      for (const d of drawnAt(page.drawn, from - slack, to + slack, line.top - 1, line.bottom + 1).filter(glyph)) {
        if (!row(d) || d.x > to + slack || d.x + d.w < from - slack || (d.x >= from && d.x + d.w <= to)) continue;
        from = Math.min(from, d.x); to = Math.max(to, d.x + d.w); grew = true;
      }
    }
    return [from, to];
  };
  const reaches = (line: Line) => {
    if (line.x0 <= x1 + slack && line.x1 >= x0 - slack) return true;
    const [from, to] = inkedSpan(x0, x1, line);
    return line.x0 <= to + slack && line.x1 >= from - slack;
  };
  for (let grew = true; grew;) {
    grew = false;
    for (const d of paths) {
      if (d.x > x1 + slack || d.x + d.w < x0 - slack || (d.x >= x0 && d.x + d.w <= x1) || fenced({ x0: d.x, x1: d.x + d.w } as Line)) continue;
      if (![...taken].some((t) => t !== label && d.y < t.bottom && d.y + d.h > t.top && sameColumn(page, t, label))) continue;
      x0 = Math.min(x0, d.x); x1 = Math.max(x1, d.x + d.w);
    }
    for (const line of lines) {
      // A line reaching up into a conclusion's line already taken is that
      // conclusion's, set tight, whatever bar is under it (R3's last
      // where-line "𝒦′ = 𝒦₂[…]" over R4's premise).
      const tight = Boolean(bar) && [...taken].some((t) => t !== label && t.top > bar!.y - 1 && line.top < t.bottom - 1 && line.top > t.top && line.x0 < t.x1 && line.x1 > t.x0);
      if (taken.has(line) || (!reaches(line) && !bridged(line) && !(line.x0 > x1 + slack && !bar && blankBetween(page, { x1 }, line) <= slack)) || !within(line) || !sameColumn(page, line, label) || (beyond(line) && !tight) || fenced(line) || capped(line) || continued(line) || ruledOff(line)) continue;
      // A table's rows are set hard on each other: one touching the
      // label's row is the next row (Px86's header over (tso-mo)'s).
      if (setting.tabled && !onRow(line, label)) continue;
      // A side condition sets under its rule's row: one over a bar-less
      // label's row is the row's over it, whatever reaches up to it from
      // this one ("where p̄ = pn(𝑉)" under (let), over (if)'s "↦" with its
      // process raised over the arrow).
      if (!bar && SIDE_CONDITION.test(line.text) && line.bottom <= label.top + 1 && !setting.row.includes(line)) continue;
      if (![...taken].some((t) => (tall.includes(t) || tall.includes(line) ? levelBy(t, line, label.size) : level(t, line))) || [...taken].some((t) => apart(t, line))) continue;
      // A bar is about as wide as its rule's widest line: one running far
      // past an end of the rule is another rule's, touching a premise
      // over it (T-While's axiom over T-Read's and T-ReadL's premises).
      if (bar && (line.x0 < x0 - 4 * label.size || line.x1 > x1 + 4 * label.size)) continue;
      taken.add(line); grew = true;
      // Without a bar the row is as wide as its pieces, set a blank apart
      // (a big operator splits "⨁ₓ Pₓ ⊢ (⨁ₓ Pₓ) + (⨁ₓ Qₓ)" into lines).
      if (!bar) { x0 = Math.min(x0, line.x0); x1 = Math.max(x1, line.x1); }
    }
  }
  // Premises stacked over the bar reach up the same way, each line hard
  // over the next within the bar's span (T-If's three premises, each in
  // its grey panel).
  if (bar) {
    for (let grew = true; grew;) {
      grew = false;
      const over = [...taken].filter((t) => t.bottom < bar.y + 1 && t !== label);
      if (!over.length) break;
      const start = Math.min(...over.map((t) => t.top));
      // A big operator pieced from the extension font stands in the stack
      // too, however the layout sets it (Rec's ⋁ in "𝜙_R2 = ⋁ ⋁ 𝜋(…)").
      for (const line of [...lines, ...page.lines.filter((l) => !l.furniture && extended(l) && !lines.includes(l) && !others.lines.has(l))]) {
        // A row centred over the bar may run past its ends (Wp-Conj's side
        // conditions "idx(Q₁) ⊆ supp(t₁) …" over its premise).
        const centred = Math.abs((line.x0 + line.x1) / 2 - (bar.x + bar.w / 2)) <= label.size && line.x1 - line.x0 <= 2 * bar.w;
        // A name's shape on a premise's row is a premise all the same
        // ("red(𝜌₁)" beside step-exp's "Pr_step(𝜌₁)[¬𝑅] ≤ 𝜀").
        if (taken.has(line) || (!centred && (line.x0 < bar.x - label.size || line.x1 > bar.x + bar.w + label.size)) || !sameColumn(page, line, label)
          || (tokenOf(line)?.side === "whole" && ![...taken].some((t) => t !== label && t.bottom < bar.y + 1 && onRow(t, line)))) continue;
        // A big operator's glyph the layout set apart, reaching down into
        // the premise it opens, is that premise's: the premises over it
        // stack on from its top (step-exp's ∑ between "red(𝜌₁)" and
        // "𝜀₁ + ∑ … ≤ 𝜀").
        const operator = line.text.trim().length === 1 && line.runs.every((r) => !/\S/.test(r.text) || EXTENSION.test(r.font) || BIG_OPERATOR.test(r.text)) && line.top < start
          && line.bottom > start - 1 && over.some((t) => t.top <= start + 1 && t.x0 <= line.x1 + label.size && t.x1 >= line.x0 - label.size);
        if (operator) { taken.add(line); grew = true; continue; }
        if (line.bottom > start + 1 || start - line.bottom > 0.6 * type.leading || line.text.replace(/\s/g, "").length < 2) continue;
        // Upright words in the text's face are a note beside the rules
        // ("No ⊤L rules"), no premise; with a relation between them they
        // are one ("idx(Q₁) ⊆ supp(t₁)").
        // A heading over the rules ("Storage transitions:" over M-Read*)
        // is such a note, however its words fall into runs.
        const upright = line.text.split(/\s+/).filter((w) => /^\p{L}{2,}[:.,]?$/u.test(w) && line.runs.some((r) => r.text.includes(w.replace(/[:.,]$/, "")) && !ITALIC.test(r.font)));
        if ((faceOf(line) === family(type.font) || line.bold) && !RELATION.test(line.text) && (line.runs.filter((r) => /\p{L}{2,}/u.test(r.text) && !ITALIC.test(r.font)).length >= 2 || upright.length >= 2 || worded(line))) continue;
        // Nor does a paragraph's sentence running on over the premises
        // ("extended to" over R4′'s).
        if (runsOn(page, line, type)) continue;
        // Another bar over it or under it makes it another rule's; so does
        // one hard over another piece of the line the layout read, parted
        // at that bar (parted): the line is that rule's conclusion's row
        // (axioms set along DISP's conclusion, over DUP's premises).
        // A stroke overlining a term of a premise is none (T-UNFOLD's
        // "θτ̄⁺" and its hat accents).
        const barred = (l: Line) => drawnAt(page.drawn, l.x0, l.x1, Math.min(l.top - 0.8 * type.leading, l.bottom - 1), Math.max(l.top + 1, start + 1)).some((d) => d !== bar && across(d) && d.x < l.x1 && d.x + d.w > l.x0
          && ((d.y >= l.top - 0.8 * type.leading && d.y <= l.top + 1) || (l === line && d.y >= l.bottom - 1 && d.y <= start + 1)) && !overline(page, d, type) && !hugs(page, d, type));
        // So does another rule's conclusion on its row: the axioms set
        // level with that conclusion (DISP's "!x(x′).P −!x→ …" beside the
        // unlabelled "x ▷ {inl: P; inr: Q} −inr→ Q", over DUP's premises).
        const besideConclusion = page.lines.some((o) => o !== line && !o.furniture && onRow(o, line) && page.drawn.some((d) => d !== bar && across(d) && d.w >= 1.5 * type.bodySize
          && !overline(page, d, type) && d.x < o.x1 && d.x + d.w > o.x0 && d.y >= o.top - 0.5 * type.leading && d.y <= inked(o) + 1));
        if (capped(line) || besideConclusion || barred(line) || page.lines.some((o) => o !== line && parents.get(o) !== undefined && parents.get(o) === parents.get(line) && barred(o))) continue;
        // A row running across the bar's end, a piece of it past the span,
        // is wider than the rule: a table's over it (the atomic triples'
        // "⟅…⟆ CAS(𝑣, 𝑣ₒ, 𝑣ₙ) ⟅ret. … ∨ (…)⟆" over ACSQ's premises).
        if (!centred && page.lines.some((o) => o !== line && !o.furniture && onRow(o, line) && o.x0 < bar.x + bar.w && o.x1 > bar.x + bar.w + label.size && sameColumn(page, o, label))) continue;
        taken.add(line); grew = true;
      }
    }
  }
  // A line stands under the last where its top does, or where only a
  // tall parenthesis or a prime raises it into the last, its baseline
  // clear (HT-MICRO-MEMWRITE's "(Lob(dom(𝑚), 𝑒) ∗ …)", Tr-Br-If's "S₁′; S₂′").
  const clear = (line: Line, end: number) => line.top >= end - 1 || (line.baseline > end + 0.5 * line.size && line.top >= end - 0.3 * line.size);
  // A conclusion set over several lines runs on, each line hard under
  // the last within the bar's span: a specification's program and its
  // postcondition in braces under a stack of bars (POOL-SIZE-SPEC).
  // A line heading another rule's stack of premises, each line hard over
  // the next down to that rule's bar, is that rule's (E-Call's first
  // premise hard under E-Unpack's conclusion in Aiken's Figure 4).
  const premising = (l: Line) => bars.some((d) => d.y > l.bottom && d.x < l.x1 && d.x + d.w > l.x0 && ((stack) => {
    let end = l.bottom;
    for (const o of stack) { if (o.top - end > 0.5 * type.leading) return false; end = Math.max(end, o.bottom); }
    return d.y - end <= 0.5 * type.leading;
  })(page.lines.filter((o) => !o.furniture && o !== l && o.top > l.top && o.bottom <= d.y + 1 && o.x0 < d.x + d.w && o.x1 > d.x).sort((a, b) => a.top - b.top)));
  if (bar) {
    for (let grew = true; grew;) {
      grew = false;
      const under = [...taken].filter((t) => t.top > bar.y - 1 && t.size <= 2 * label.size);
      // A conclusion holding a program's block set over lines stands
      // further under its bar, the block's first line a leading down
      // (R-Loop-Upd's "for q in Q do" over "A" and "end"). A lone glyph
      // hanging under a line (a product's range "𝑄" under its ∏ in
      // R-Recv-Unfold's conclusion) ends nothing.
      const full = under.filter((t) => t.text.replace(/\s/g, "").length >= 2);
      const end = under.length ? Math.max(...(full.length ? full : under).map((t) => t.bottom)) : bar.y;
      const reach = under.length ? 0.4 * type.leading : 1.2 * type.leading;
      for (const line of lines) {
        // A conclusion's line run on hard under the last, nearer it than
        // the line under it, is no premise of the rule whose bar is below
        // (∨-E's "Right 𝑥₂ → 𝑒₂} : 𝜙" over ⇒-E's premises, DIST's "𝑖=1"
        // under its ⋃ over SPLIT's); a table's rule under it is no rule's.
        const below = Math.min(...page.lines.filter((o) => !o.furniture && o !== line && o.x0 < line.x1 && o.x1 > line.x0 && o.top >= line.bottom - 1).map((o) => o.top - line.bottom));
        const runsOn = line.top - end <= 0.3 * type.leading && line.top - end <= 0.5 * below
          && bars.some((d) => d.y > line.bottom && d.x < line.x1 && d.x + d.w > line.x0 && d.y - line.bottom <= 6 * type.leading);
        if (taken.has(line) || line.size > 2 * label.size || line.x0 < bar.x - label.size || line.x1 > bar.x + bar.w + label.size || !sameColumn(page, line, label) || ((beyond(line, end) || premising(line)) && !runsOn)) continue;
        // A lone glyph (a piece of the next line's tall brace) runs nothing on.
        // A big operator's limit hanging past the last line lets the next
        // row start above its foot (R-Recv-Unfold's "Q" under ∏ over
        // "Γ, ∆, [x ← recv(q∗, t)]p ∥").
        const lastTop = Math.max(...under.filter((t) => t.text.replace(/\s/g, "").length >= 2).map((t) => t.top));
        if ((!clear(line, end) && !(line.top > lastTop + 0.5 * label.size)) || line.top - end > reach || line.text.replace(/\s/g, "").length < 2) continue;
        // Upright words with no relation between them head the next
        // group ("Fuel burning, fork and the full transition of OM" under
        // oms-expects-ep's conclusion): no conclusion runs on in words.
        if (!RELATION.test(line.text) && line.runs.filter((r) => /\p{L}{3}/u.test(r.text) && !ITALIC.test(r.font) && !SYMBOLIC.test(r.font) && !MONO.test(r.font)).reduce((n, r) => n + r.text.split(/\s+/).filter((w) => /\p{L}{3}/u.test(w)).length, 0) >= 3) continue;
        // A label under the conclusion heads a rule of its own, found or
        // not (LET-ATTR-ATTR under 𝛽-MATCH's conclusion); a lowercase word
        // there is the program's keyword ("end" closing Wp-try-recv's match).
        if (tokenOf(line)?.side === "whole" && !RELATION.test(line.text) && !/^\s*\p{Ll}+\s*$/u.test(line.text)) continue;
        taken.add(line); grew = true;
      }
    }
  }
  // Without a bar, a specification set under its label runs on the same
  // way: its program and postcondition, each line hard under the last,
  // opening within the block (STREAM-APPEND's "append s₁ s₂" under its
  // precondition in braces), until a definition opens under it
  // ("interp(to, vs) ::=" under Hist-Hb-Stack-Linearizable). A sentence
  // under it, four words of plain lowercase letters, is the paragraph's,
  // in whatever faces its words are set ("The final state of the borrow is
  // prophesied …" under MUTBOR).
  if (!bar && setting.side === "over") {
    // A big bracket level with a line taken opens the rest of the triple:
    // what stands in it is the spec's, but its foot carries nothing on
    // (Hb-Push's postcondition bracket over Hb-Pop's postcondition).
    const opened = new Set<Line>();
    for (let grew = true; grew;) {
      grew = false;
      // Its braces, however tall, carry the stack on: one opening on its
      // last line, reaching down past it, takes in what it brackets
      // (rc-commit-spec's postcondition, two cases in one tall ⟨ ⟩).
      // A tall bracket may reach the layout with the big operator inside it
      // on its line ("⟨ ⊛ .𝑘 ↦ 𝑉 ⟩" of ru-commit-spec's postcondition).
      const delimited = (l: Line) => l.size > 2 * label.size && (STRETCHED.test(l.text) || /^\s*[⟨({[⦃]/u.test(l.text));
      const braces = [...taken].filter(delimited);
      const stack = [...taken].filter((t) => !braces.includes(t));
      // A brace closing on the stack's last line ends there with it.
      const end = ((e) => Math.max(e, ...braces.filter((b) => b.bottom <= e + type.leading).map((b) => b.bottom)))(Math.max(...stack.map((t) => t.bottom)));
      const last = Math.max(...stack.map((t) => t.top));
      const from = Math.min(...[...taken].map((t) => t.x0)), to = Math.max(...[...taken].map((t) => t.x1));
      // The next label under this one, level with the stack or left of
      // it, heads the lines from its top down (Hb-Pop under Hb-Push's
      // postcondition, its own in tall brackets further right).
      const next = Math.min(...[...others.lines].filter((o) => o.top > label.bottom + 1 && o.x0 < to && o.x1 > from - label.size && sameColumn(page, o, label)).map((o) => o.top));
      // An opening brace set as a line of its own reaches to its closing
      // one, as tall on its row.
      const closing = (b: Line) => Math.max(b.x1, ...page.lines.filter((t) => !t.furniture && STRETCHED.test(t.text) && t.x0 > b.x0 && Math.abs(t.top - b.top) <= 1 && Math.abs(t.bottom - b.bottom) <= 1).map((t) => t.x1));
      const bracketed = (l: Line) => braces.some((b) => l.x0 >= b.x0 - 1 && l.x1 <= closing(b) + 1 && l.top >= b.top - 1 && l.bottom <= b.bottom + 1);
      // A row set level with such braces stands centred on them, further
      // down than a line's leading (Abs-Hb-Enq's "⟨𝐺, vs. Queue(…)⟩ enq(q, v)"
      // beside its postcondition's two lines).
      const talls = page.lines.filter((l) => !l.furniture && delimited(l) && l.size <= 12 * label.size);
      const opens = (d: Line) => d.x0 >= from - label.size && d.x0 <= to + 2 * label.size && d.top >= last - label.size && d.top <= end + type.leading && d.bottom > end + type.leading;
      // A brace pieced from the extension font stands beside the lines it
      // encloses: the stack runs on from its last line of text, and the
      // brace's first piece, set in the blank under it, carries it on to
      // the lines beside it (HT-MICRO-MEMREAD-RDEP-EXT's postcondition,
      // a big operator's limits spacing it from "MemRead os vr x d").
      const flat = Math.max(...[...taken].filter((t) => !extended(t)).map((t) => t.bottom));
      const braced = (line: Line) => [...taken].some((p) => extended(p) && p.top >= flat - 1 - type.leading && p.top <= line.bottom && p.bottom >= line.top);
      // A line level with one of the stack's stands in it: a piece the
      // layout broke off at a blank, running on past the block's edge (the
      // ") ∗" ending a postcondition's first line), or a big operator with
      // its limits and the tall brackets round it (ru-start-spec's
      // "⟨ … ∗(𝑘,𝑉)∈𝑚 … ⟩" beside its postcondition's first line).
      // One hard by a stroke past the block's end is another rule's, however
      // the layout joined it on (GE-Proj2Cong's conclusion run on from
      // GE-Proj1Cong's by an index).
      const piece = (line: Line) => line.x0 <= to + label.size && line.x1 >= from - label.size
        && [...taken].some((t) => t !== label && t.top >= label.bottom - 1 && level(t, line))
        && !page.drawn.some((d) => across(d) && d.w >= 1.5 * type.bodySize && d.x > to && d.x < line.x1
          && (Math.abs(line.top - d.y) <= 0.8 * type.leading || Math.abs(line.bottom - d.y) <= 0.8 * type.leading));
      const pieces = page.lines.filter((l) => !l.furniture && ((STRETCHED.test(l.text) && l.size > 2 * label.size) || extended(l)));
      // Its braces, however tall, carry the stack on, and so do the pieces
      // of the extension font or of a row beside them.
      const carried = (line: Line) => {
        const tallOne = talls.includes(line);
        if (line.x0 < from - label.size || (line.x0 > (tallOne ? to + 2 * label.size : to) && !bracketed(line))) return false;
        const opening = tallOne && opens(line);
        const centred = !tallOne && line.top > end - 1 && talls.some((d) => opens(d) && levelBy(d, line, label.size));
        return opening || centred || bracketed(line) || !(tallOne && line.x0 > to || line.top < end - 1 || line.top - end > 0.6 * type.leading || (!STRETCHED.test(line.text) && line.text.replace(/\s/g, "").length < 2));
      };
      const run = (line: Line) => line.x0 >= from - label.size && (line.x0 <= to || piece(line))
        && ((clear(line, flat) && (line.top - flat <= 0.6 * type.leading || braced(line))) || piece(line)) && (STRETCHED.test(line.text) || extended(line) || line.text.replace(/\s/g, "").length >= 2);
      // What the stack has run on to, a bracket opened aside.
      const mEnd = Math.max(...[...taken].filter((t) => !opened.has(t)).map((t) => t.bottom));
      // A brace's piece the layout ran on into the next spec's ("} {"
      // between Wait-spec's precondition and Weak-wait-spec's) widens nothing.
      const spread = [...taken].filter((t) => !STRETCHED.test(t.text));
      const mFrom = Math.min(...spread.map((t) => t.x0)), mTo = Math.max(...spread.map((t) => t.x1));
      // A big bracket's lines, and a postcondition further under the
      // program in its brackets, carry the stack on too; a sentence under
      // it ends it ("The final state of the borrow is …" under MUTBOR).
      const held = (line: Line): { ok: boolean; open: boolean } => {
        if (line.x0 < mFrom - label.size || line.x0 > mTo + (STRETCHED.test(line.text) ? label.size : 0)) return { ok: false, open: false };
        const end = mEnd, from = mFrom, to = mTo;
          // A row's pieces stand level with what it took of it, and a big
          // operator's limits hang under it, starting over the row's foot
          // ("(𝑘, 𝑉) ∈ 𝑚" under ru-commit-spec's ⁎); a bracket may rise
          // over the row to the label. So do the lines in a bracket opened
          // so (rc-commit-spec's postcondition, its disjuncts in parentheses).
          const hung = [...taken].some((t) => t !== label && !opened.has(t) && level(t, line) && line.top >= (STRETCHED.test(line.text) ? label.top : t.top - 1))
            || [...opened].some((o) => line.top >= o.top - 1 && line.bottom <= o.bottom + 1 && line.x0 >= o.x0 - 1 && line.x1 <= o.x1 + 1);
          // A postcondition in its brackets may stand further under the
          // program (ru-commit-spec's "⟨𝑣. ConnectionState(𝑐, CanStart) ∗ …⟩"
          // under "commit 𝑐").
          const bracketed = /^\s*[⟨{]/u.test(line.text) && !STRETCHED.test(line.text);
          // An opened bracket's foot carries it on all the same (Wait-spec's
          // "wait 𝑐 𝑘 cond" under its precondition's brace), short of
          // another label set past the stack's end (Hb-Pop's postcondition
          // under Hb-Push's bracket).
          const footed = [...opened].some((o) => line.top >= o.bottom - 1 && line.top - o.bottom <= 0.6 * type.leading)
            && ![...others.lines].some((o) => o.top >= end - 1 && o.top < line.top && o.x0 < to && sameColumn(page, o, label));
          const under = line.top >= end - 1 && (line.top - end <= (bracketed ? 0.8 : 0.6) * type.leading || footed);
          // A side condition in words with a relation between its terms,
          // set in from the block's edge, is no sentence (binop-eq-attr's
          // "dom 𝑒 = dom 𝑑 and 𝑥₁ ⊏ … ⊏ 𝑥ₙ cover dom 𝑒}").
          const sentence = (line.text.match(/(?:^|\s)[a-z]{3,}[,.;:]?(?=\s|$)/g) ?? []).length >= 4 && !(BETWEEN.test(line.text) && line.x0 > from + 2 * label.size);
          if ((!under && !hung) || sentence || (!STRETCHED.test(line.text) && line.text.replace(/\s/g, "").length < 2)) return { ok: false, open: false };
        return { ok: true, open: !under && STRETCHED.test(line.text) };
      };
      for (const line of new Set([...lines, ...talls, ...pieces, ...page.lines.filter((l) => !l.furniture && STRETCHED.test(l.text) && l.size > 2 * label.size)])) {
        // A spec keeps to its own column of the figure, short of the next
        // label level with its own (Weak-wait-spec's lines beside Wait-spec's).
        if (taken.has(line) || !sameColumn(page, line, label) || tokenOf(line)?.side === "whole" || line.top >= next - 1 || GRAMMAR.test(line.text) || (worded(line) && !RELATION.test(line.text)) || fenced(line)) continue;
        const kept = held(line);
        if (!carried(line) && !run(line) && !kept.ok) continue;
        // Upright words with no relation among them head what follows
        // ("Rules for the post-crash modality" under pfs-pf, "Termination-
        // preserving refinements in RefinementSHL:" under StoreT).
        const words = line.text.split(/\s+/).map((w) => w.replace(/[:.,]$/, "")).filter((w) => /^\p{L}[\p{L}-]{2,}$/u.test(w));
        const face = faceOf(line);
        if (words.length >= 3 && !RELATION.test(line.text) && !/[\u{1D400}-\u{1D7FF}]/u.test(line.text) && !MONO.test(face) && !SYMBOLIC.test(face) && !/cmmi|lmmi|MathMI/i.test(face)) continue;
        if (kept.open) opened.add(line);
        taken.add(line); grew = true;
      }
    }
  }
  // A program ending its row, its pre- and postcondition in braces on the
  // lines hard over and under it, is a triple set over three lines
  // ("{ℓm ↦ m ∗ ℓn ↦ n}" over "RDCSS(ℓm, ℓn, m1, n1, n2)  (rdcss-spec-seq)"
  // over "{n′. …}"): the box holds all three.
  if (!bar && setting.side !== "over" && setting.row.length) {
    // stmaryrd's ⦇ ⦈ reach the text as "L" and "M" (VAE-spec's "⦇True⦈").
    const read = (l: Line) => l.text.replace(/[LM]/g, (c, i) => (l.chars[i]?.run >= 0 && /stmary/i.test(l.runs[l.chars[i].run].font) ? (c === "L" ? "⦇" : "⦈") : c));
    const ASSERTION = /^\s*[{⟨⦇].*[}⟩⦈]\s*$/u;
    const brace = (l: Line) => /^[\s(){}[\]⟨⟩⦇⦈|‖]+$/u.test(read(l));
    // A brace alone on the row is a piece of the postcondition's, rising
    // into it (awkward-spec's "{" opening "{True} 𝑓 () {…}"): the row is
    // its words.
    const words = setting.row.some((l) => !brace(l)) ? setting.row.filter((l) => !brace(l)) : setting.row;
    const top = Math.min(...words.map((l) => l.top)), bottom = Math.max(...words.map((l) => l.bottom));
    const from = Math.min(...setting.row.map((l) => l.x0)) - 2 * label.size, to = Math.max(...setting.row.map((l) => l.x1));
    const near = (l: Line) => l.x0 >= from && l.x0 <= to && sameColumn(page, l, label) && ASSERTION.test(read(l));
    const pre = lines.filter((l) => near(l) && l.bottom <= top + 1 && top - l.bottom <= 0.6 * type.leading);
    // A postcondition set in big braces stands from their top (VAE-spec's
    // "⦇𝑔. ∀𝑓." set large).
    const rise = (l: Line) => Math.min(l.top, ...page.lines.filter((o) => !o.furniture && (brace(o) || o.size >= 1.5 * l.size) && level(o, l) && o.x0 >= from && o.top >= bottom - 1).map((o) => o.top));
    const post = lines.filter((l) => near(l) && l.top >= bottom - 1 && rise(l) - bottom <= 0.6 * type.leading);
    if (pre.length === 1 && post.length === 1) {
      for (const l of lines) if (l === pre[0] || l === post[0] || (l.top >= pre[0].bottom - 1 && l.bottom <= post[0].top + 1 && l.x0 >= from && l.x1 <= to + label.size && !taken.has(l))) taken.add(l);
      // So does what stands level with the pre- or postcondition short of
      // a label ending the row: the postcondition's own triple and its
      // braces, set large maybe ("𝑔. ∀𝑓. {{True} 𝑓 () {…}} 𝑔 𝑓 {…}" under
      // awkward-spec's program).
      const end = setting.side === "right" && label.x0 > to ? label.x0 : to + label.size;
      for (const l of [...lines, ...page.lines.filter((o) => !o.furniture && (brace(o) || o.size >= 1.5 * post[0].size) && !lines.includes(o))]) {
        if (!taken.has(l) && (level(l, pre[0]) || level(l, post[0])) && l.x0 >= from && l.x1 <= end && sameColumn(page, l, label) && tokenOf(l)?.side !== "whole") taken.add(l);
      }
      x0 = Math.min(x0, ...[...taken].map((l) => l.x0)); x1 = Math.max(x1, ...[...taken].map((l) => l.x1));
    }
  }
  // A row left open by its relation ("⟪ e[e′](e₁, …) ⟫ =") runs on under
  // itself, each line hard under the last and set in past the row's
  // start, until a line back at the start opens the next row (DS-CTOR's
  // six lines of lets). A line left open itself runs on to the next back
  // at the start (SS-share's premises, each ending "∗", the last opening
  // with a big ⁎ rising over it); a stroke under it ends it.
  if (!bar && setting.side !== "over") {
    const row = [...taken].filter((t) => t !== label).sort((a, b) => a.x0 - b.x0);
    const start = Math.min(...row.map((t) => t.x0));
    if (row.length && OPEN.test(row.map((t) => t.text).join(" "))) {
      for (let grew = true; grew;) {
        grew = false;
        const end = Math.max(...[...taken].map((t) => t.bottom));
        const last = [...taken].filter((t) => t !== label).reduce((a, b) => (b.top > a.top ? b : a));
        for (const line of lines) {
          if (taken.has(line) || (line.x0 <= start + 0.5 * label.size && !(OPEN.test(last.text) && line.x0 >= start - 0.5 * label.size)) || !sameColumn(page, line, label) || tokenOf(line)?.side === "whole") continue;
          if (line.top <= last.top + 0.5 * type.leading || line.top - end > 0.6 * type.leading) continue;
          if (page.drawn.some((d) => across(d) && d.w >= 2 * label.size && d.y > last.bottom - 1 && d.y < line.top + 1 && d.x < line.x1 && d.x + d.w > line.x0)) continue;
          taken.add(line); grew = true;
        }
      }
    }
  }
  // A specification set as a stack, its label level with the program at
  // the margin, opens with its precondition alone on the line hard over
  // the program, set from where the program starts (awkward-spec's
  // "{True}" over "let 𝑟 = ref(0) in …", rdcss-spec-seq's "{ℓm ↦ m ∗ ℓn ↦ n}").
  if (!bar && setting.side !== "over") {
    const row = [...taken].filter((t) => t !== label);
    const start = Math.min(...row.map((t) => t.x0)), width = Math.max(...row.map((t) => t.x1)) - start;
    for (let grew = row.length > 0; grew;) {
      grew = false;
      const top = Math.min(...[...taken].map((t) => t.top));
      for (const line of lines) {
        if (taken.has(line) || Math.abs(line.x0 - start) > 2 * label.size || line.x1 - line.x0 > width || line.x1 > label.x0 - label.size || !sameColumn(page, line, label) || tokenOf(line)?.side === "whole") continue;
        if (line.bottom > top + 1 || top - line.bottom > 0.6 * type.leading || line.text.replace(/\s/g, "").length < 3 || NUMERALS.test(line.text)) continue;
        if (page.lines.some((o) => o !== line && !o.furniture && onRow(o, line) && sameColumn(page, o, label))) continue;
        // An assertion, in brackets end to end (a symbol font's letter for
        // stmary's ⦇ ⦈, VAE-spec's "L True M"): a signature over equations
        // ("inject : α × C → C" over relay-in's) is none.
        const glyph = (i: number) => { const c = line.text[i], ref = line.chars[i]; return "{⟨([⦃⦇⟦}⟩)]⦄⦈⟧".includes(c) || (/\p{L}/u.test(c) && ref?.run >= 0 && SYMBOLIC.test(line.runs[ref.run].font)); };
        if (!glyph(line.text.search(/\S/)) || !glyph(line.text.trimEnd().length - 1)) continue;
        taken.add(line); grew = true;
      }
    }
  }
  // A side condition set past the bar's right end, short of a label
  // beside it there, level with the bar or on the row of the premise or
  // conclusion hard by it, is the rule's (wp-idx-post's "𝑗 ∉ supp(𝒕)"
  // right of its bar, T-Sub's "(FRV(ε₂) ⊆ Π)" beside its conclusion): a
  // condition, with no other bar over or under it as wide (a neighbour's
  // premise stands over its own; T-goto's "Σ = (𝐶, …, ∃𝑥 . 𝜏(𝑥); 𝐻(𝑥))"
  // overlines a term).
  if (bar) {
    const hard = [...taken].filter((t) => t !== label && ((t.bottom <= bar.y + 1 && t.bottom >= bar.y - 0.5 * t.size) || (t.top >= bar.y - 1 && t.top <= bar.y + 0.5 * t.size)));
    for (const l of lines) {
      if (taken.has(l) || !sameColumn(page, l, label) || !CONDITION.test(l.text) || tokenOf(l)?.side === "whole") continue;
      const past = l.x0 - bar.x - bar.w;
      if (past < -1 || past > 2 * label.size || (setting.side === "right" && l.x0 >= label.x1 - 1)) continue;
      if (Math.abs((l.top + l.bottom) / 2 - bar.y) > LEVEL * l.size && !hard.some((t) => onRow(t, l))) continue;
      if (page.drawn.some((d) => d !== bar && across(d) && d.w >= Math.max(type.bodySize, 0.5 * (l.x1 - l.x0)) && d.x < l.x1 && d.x + d.w > l.x0 && Math.abs(d.y - bar.y) <= type.leading)) continue;
      taken.add(l);
    }
  }
  // A delimiter stretched round what the rule holds is the rule's, set as
  // a line of its own however tall (Ht-send's braces round its two-line
  // pre- and postcondition), or pieced from the extension font, hanging
  // from where the layout sets it (Ht-na-alloc's "}" closing its
  // postcondition): it stands on the rows it encloses, within their span.
  const held = [...taken].filter((t) => t !== label);
  for (const l of page.lines) {
    if (l.furniture || taken.has(l) || others.lines.has(l) || !delimiting(l) || !sameColumn(page, l, label)) continue;
    // Where a piece's glyph reaches is its font's to say: it meets a row
    // if it may, by the layout's box or hanging from where it is set.
    const [top, bottom] = extended(l) ? [Math.min(l.top, extentOf(page, l)[0]), Math.max(l.bottom, l.baseline + 1.2 * l.size)] : extentOf(page, l);
    // The rows are those of terms, letters in them: an accent over the
    // next row's (the "#»" of case_cons's vectors) is no row of this rule.
    if (!held.some((t) => /[\p{L}\d]/u.test(t.text) && Math.min(t.bottom, bottom) - Math.max(t.top, top) >= 0.5 * Math.min(t.bottom - t.top, bottom - top))) continue;
    const from = Math.min(x0, ...held.map((t) => t.x0)), to = Math.max(x1, ...held.map((t) => t.x1));
    // It stands within the span, a glyph's width past it at most: a line
    // of brackets the layout joined across two rules (ws-deque's "⟨ ⟩ ⟨ ⟩")
    // is neither's.
    const glyph = Math.min(l.x1 - l.x0, label.size);
    if (l.x0 < from - label.size - glyph || l.x1 > to + label.size + glyph) continue;
    // Past the end it closes, past the start it opens: a neighbour's
    // opening brace a blank past this rule's end is the neighbour's.
    if ((l.x1 > to + 1 && /^[\s({[⟨⟪⌈⌊]+$/u.test(l.text)) || (l.x0 < from - 1 && /^[\s)}\]⟩⟫⌉⌋]+$/u.test(l.text))) continue;
    taken.add(l);
  }
  // A row read without its bar still has it: a stroke between two of the
  // lines it holds, one set on it and one hard under it, running at most
  // a little past them, is the rule's bar, and the box holds its ends
  // (Flatten's, its right end past the premises').
  const strokes: number[] = [];
  if (!bar) {
    const from = Math.min(...[...taken].map((t) => t.x0)), to = Math.max(...[...taken].map((t) => t.x1));
    const onIt = (d: Drawn, t: Line) => t !== label && t.x0 < d.x + d.w && t.x1 > d.x;
    for (const d of page.drawn) {
      if (!across(d) || d.w < 1.5 * type.bodySize || d.x < from - 2 * label.size || d.x + d.w > to + 2 * label.size) continue;
      if (![...taken].some((t) => onIt(d, t) && t.bottom <= d.y + 1 && t.bottom >= d.y - 0.6 * type.leading)
        || ![...taken].some((t) => onIt(d, t) && t.top >= d.y - 1 && t.top <= d.y + 0.6 * type.leading)) continue;
      x0 = Math.min(x0, d.x); x1 = Math.max(x1, d.x + d.w); strokes.push(d.x, d.x + d.w);
    }
  }
  // A box drawn round a term of a line or round the line, within its
  // height and a hair past its letters, is the term's: the rule's box
  // holds its edges (the invariant "ℓ | 𝓘" boxed at the end of
  // iRC11-CInv-New's axiom, Race-1's label framed).
  for (const l of taken) {
    for (const d of drawnAt(page.drawn, l.x0 - l.size, l.x1 + l.size, l.top - l.size, l.bottom + l.size)) {
      if (d.y < l.top - 0.3 * l.size || d.y + d.h > l.bottom + 0.3 * l.size || !(upright(d) || framed(page, d))) continue;
      const left = d.x, right = d.x + d.w;
      if (left < l.x0 - 0.5 * l.size || right > l.x1 + 0.5 * l.size || right <= l.x0 || left >= l.x1) continue;
      if (right > l.x1) { x1 = Math.max(x1, right); strokes.push(right); }
      if (left < l.x0) { x0 = Math.min(x0, left); strokes.push(left); }
    }
  }
  const all = [...taken];
  if (out) { out.lines = all; out.strokes = strokes; }
  const b = padded(page, Math.min(x0, ...all.map((l) => leftOf(l, bar, label))), Math.max(x1, ...all.map((l) => l.x1)), Math.min(...all.map((l) => extentOf(page, l)[0])), Math.max(...all.map((l) => extentOf(page, l)[1])));
  return { x: b.x0 / page.width, y: b.y0 / page.height, w: (b.x1 - b.x0) / page.width, h: (b.y1 - b.y0) / page.height };
}
// A box padded round what it holds, the padding stopping at a caption
// set hard over or under it ("Fig. 7." under Sample's indexed sum), or at
// the page's running head (loc-unknown's label a hair under "N. Patton,
// K. Rahmani, …"): the box holds the rule, not their letters.
function padded(page: Page, x0: number, x1: number, y0: number, y1: number): { x0: number; x1: number; y0: number; y1: number } {
  let top = y0 - PAD, bottom = y1 + PAD;
  for (const l of page.lines) {
    if ((!l.furniture && !CAPTION.test(l.text)) || l.x0 >= x1 || l.x1 <= x0) continue;
    if (l.top >= y1 - 1 && l.top < bottom) bottom = Math.max(y1, l.top);
    if (l.bottom <= y0 + 1 && l.bottom > top) top = Math.min(y0, l.bottom);
  }
  return { x0: Math.max(0, x0 - PAD), x1: Math.min(page.width, x1 + PAD), y0: Math.max(0, top), y1: Math.min(page.height, bottom) };
}

// ------------------------------------------------------------ pass 7: mentions

const NEAR = 60;
// A name calling what it labels definitions or a goal: "Aux-Defs",
// "(Goal_op)".
const SELF_STATED = /(?:^|[-‐‑–_\s])(?:defs|definitions?)$|^(?:goal|claim)(?:$|[-‐‑–_\s\p{Ll}\d])/iu;
// "rule" (or a kin) within six words before or after the name: "the
// sapp rule", "rule containTrans", "rules slam, sbind and sapp".
const RULE_WORDS = /\b(?:rules?|laws?|axioms?)\b/i;
// Not across a sentence's end: "the more general Fusion 2 rule. If it is
// the procedure" does not cite the rule If ("(Unit, ..., Inr)" goes on).
const RULE_BEFORE = /\b(?:rules?|laws?|axioms?)(?![.!?]\s)\s*[[(]?\s*(?:(?:[^\s,()[\]]*[^\s,()[\].!?]|\.{3}|…),?\s+(?:and\s+|or\s+)?){0,6}$/iu;
const RULE_AFTER = /^\s*(?:[\])]\s*)?(?:,?\s*(?:and\s+|or\s+)?[^\s,()[\]]+){0,6}\s+(?:rules?|laws?|axioms?)\b/iu;
// ... and for a short name, "rule" hard by it, or a list of names in
// between, bare or each in its brackets: "rule !", "rules ⊗, ⅋, 1 and ⊥",
// "the c and w rules", "rules (com), (select), (app)", "The (if) and (def)
// rules"; not "rules displayed in Figure 1".
const LISTED = String.raw`(?:[^\s,()[\]]+|\([^\s,()[\]]+\)|\[[^\s,()[\]]+\])`;
export const RULE_JUST_BEFORE = new RegExp(String.raw`\b(?:rules?|laws?|axioms?)\s+(?:${LISTED}(?:\s*,\s*(?:and\s+|or\s+)?|\s+(?:and|or)\s+))*$`, "iu");
// Only a rule has premises: "the premise of tarski" calls it one.
const PREMISE_OF = /\b(?:premises?|conclusion) of\s*$/iu;
export const RULE_JUST_AFTER = new RegExp(String.raw`^(?:(?:\s*,\s*(?:and\s+|or\s+)?|\s+(?:and|or)\s+)${LISTED})*\s+(?:rules?|laws?|axioms?)\b`, "iu");
// A word with a capital after a lowercase letter, or capitals running
// into a capitalised word (MKSVar, MALam1), is no English word: a
// camelCase name cites its rule wherever it is printed.
const camel = (text: string) => /\p{Ll}\p{Lu}|\p{Lu}{2}\p{Ll}{2}/u.test(text);
// A word indexed by a mathematical letter, raised maybe, names a family
// of rules ("Idemₜ", "Idem³ₜ" read "Idem𝑡3"): no group's title is.
const indexed = (text: string) => new RegExp(`^\\p{Lu}\\p{Ll}+[${MATH_LOWER}]\\d?$`, "u").test(text);
// A Latin capital alone in brackets, set in the math face ("(𝐹 )" among
// "(𝑅1)" … "(𝑅9)"), tags its row as a word does; an upright one letters a
// displayed term as a numeral numbers an equation ("(A)" and "(B)"
// tagging a program before and after its rewriting).
const mathCapital = (token: Token) => token.bracketed && /^[A-Z]$/.test(fold(token.text)) && !/^[A-Z]$/.test(token.text);
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// A name in the text is the label's, whatever its case, only where one of
// the two is in capitals throughout: small capitals reach the text layer
// as capitals from some fonts and as the name from others, while
// "well-typed" is not the rule "Well-Typed".
// A hyphenated name whose prefix is printed as labelled and whose parts
// differ only in case is the same name (WS-app for WS-App).
const prefix = (text: string) => text.split(/[-‐‑–:/_]/)[0];
const sameName = (printed: string, name: string) => fold(printed) === fold(name)
  || (fold(printed).toLowerCase() === fold(name).toLowerCase() && (capitals(printed) || capitals(name) || (name.includes("-") && prefix(printed) === prefix(name))));

// Whether a place in the text cites the rule, in the form its shape and
// setting allow (rule.mention): a hyphenated name, a symbol or a spaced
// name in capitals as it is; a bracketed word in brackets; a bare word,
// or a spaced name with a capitalised word, in its printed case within a
// few words of "rule".
// pdf.js may set a blank between two mathematical italic letters of a
// name, after the italic correction of an 𝑓 ("while𝑓 𝑎𝑙𝑠𝑒" citing
// while𝑓𝑎𝑙𝑠𝑒): no blank of the name's.
const MATH_GAP = /(?<=[\u{1D400}-\u{1D7FF}])\s(?=[\u{1D400}-\u{1D7FF}])/gu;

function cites(rule: { name: string; shape: Shape; bracketed: boolean }, spaced: string, bracketed: boolean, before: string, after: string): boolean {
  const printed = spaced.replace(MATH_GAP, "");
  const exact = printed.replace(/\s+/g, " ") === rule.name;
  if (rule.shape === "symbol") return exact;
  // A short name only with "rule" by it ("rule !", "rules ⊗, ⅋, 1 and
  // ⊥", "rules c and w"), or in brackets where it holds a sign and a
  // letter ("(β→)"; "(⋆)" marks a table's entries):
  // a bare "1" or "!" in prose is a number or a sign, "(1)" an equation.
  if (rule.shape === "short") return exact && (RULE_JUST_BEFORE.test(before) || RULE_JUST_AFTER.test(after) || (bracketed && /[^\p{L}\d]/u.test(rule.name) && /\p{L}/u.test(rule.name)));
  if (rule.shape === "hyphen" || (rule.shape === "spaced" && capitals(rule.name))) return sameName(printed.replace(/[\s\u00ad]+/g, " ").replace(/([-‐‑–]) /g, "$1"), rule.name);
  // A word: in brackets as the label was, or as printed with "rule"
  // (or a kin) within three words: "the sapp rule", "(rule slam and
  // sbind)", or after "the premise of" ("the premise of tarski"); a
  // camelCase word as printed anywhere.
  if (bracketed) return sameName(printed, rule.name);
  // A label of a lowercase letter or two, set in brackets, is a keyword
  // or a little word in prose ("(do)", "(as)"; "the do identity", "rules
  // do a switch"): bare, it cites its rule only as a short name does, a
  // list of names ending where "rule" stands by it.
  if (rule.bracketed && /^\p{Ll}{1,2}$/u.test(rule.name)) return sameName(printed, rule.name) && (RULE_JUST_AFTER.test(after) || (RULE_JUST_BEFORE.test(before) && /^\s*(?:[,.;:)]|(?:and|or)\s|$)/u.test(after)));
  return sameName(printed, rule.name) && (camel(rule.name) || RULE_BEFORE.test(before) || PREMISE_OF.test(before) || RULE_AFTER.test(after));
}

// Every place in the text that names one of the rules, longest names
// first so "T-App-Abs" is not "T-App".
type Named = { name: string; shape: Shape; bracketed: boolean; set?: Line }; // set: its label's line
// A short name is cited set as its label is, sign by sign: a letter
// where the label has a symbol font's glyph is no citation of it ("O" in
// "O(n)" is not stmary's ⅋).
function setAsLabel(at: Flow["at"], start: number, rule: Named): boolean {
  if (rule.shape !== "short" || !rule.set) return true;
  const from = rule.set.text.indexOf(rule.name);
  const glyph = (line: Line, char: number) => line.chars[char]?.run >= 0 && SYMBOLIC.test(line.runs[line.chars[char].run].font);
  return from < 0 || [...rule.name].every((c, i, all) => {
    const k = all.slice(0, i).join("").length, there = at[start + k];
    return /\s/u.test(c) || (Boolean(there) && glyph(rule.set!, from + k) === glyph(there.line, there.char));
  });
}

// A name is cited in the case its label is set in: a label in capitals
// or small capitals throughout ("dual", "While" and "FENCE" drawn as small
// capitals) is not cited by the same word in ordinary lowercase letters
// ("exactly the dual of", "basic while loops", "memory fence semantics").
// Small capitals reach the text layer as lowercase letters, and their
// glyphs say what they are (page.ts). A hyphenated name's parts after its
// prefix may differ in case (T-App for T-APP set in faked small capitals):
// only the prefix is held to the label's. Only lowercase set as the text
// around it is prose: a name set off in another face is marked as a name
// however its label is set ("Rule (step) says" in italic, "the Σfm and
// Πfm rules" in the sans face, "While. This rule decomposes …" in bold),
// and so is one with "rule" hard by ("the bind rule"; see mentionsIn).
const smallCapital = (line: Line, char: number) => {
  const from = line.chars[char];
  return Boolean(from && from.run >= 0 && line.runs[from.run]?.smallCaps?.[from.at]);
};
const capitalForm = (line: Line, char: number) => /\p{Lu}/u.test(line.text[char] ?? "") || smallCapital(line, char);
function caseAsLabel(at: Flow["at"], start: number, end: number, rule: Named): boolean {
  if (!rule.set) return true;
  const from = rule.set.text.toLowerCase().indexOf(rule.name.toLowerCase());
  if (from < 0) return true;
  for (let k = from; k < from + rule.name.length; k += 1) {
    if (/\p{L}/u.test(rule.set.text[k]) && !capitalForm(rule.set, k)) return true;
  }
  const stop = rule.shape === "hyphen" ? start + prefix(rule.name).length : end;
  for (let i = start; i < Math.min(end, stop); i += 1) {
    const there = at[i];
    if (!there) continue;
    const from = there.line.chars[there.char];
    const face = from?.run >= 0 ? family(there.line.runs[from.run].font) : "";
    if (face !== faceOf(there.line)) return true;
    if (/\p{Ll}/u.test(there.line.text[there.char] ?? "") && !smallCapital(there.line, there.char)) return false;
  }
  return true;
}

// A word whose label is set in small capitals is cited where the text
// sets it in them too, as the label is, though no "rule" stands by it:
// prose sets no word so but a name ("via Compute", "via Commute2,
// Bottom2, or HandleRet" in Choreographing Effects). Only the letters
// past the first are held to it.
function smallCapsAsLabel(at: Flow["at"], start: number, end: number, rule: Named): boolean {
  if (!rule.set || rule.shape !== "word" || rule.bracketed) return false;
  const from = rule.set.text.indexOf(rule.name);
  if (from < 0) return false;
  // Most of them: a font that names no glyphs shows a small capital only
  // where its page draws the letter both ways (page.ts).
  const most = (flags: boolean[]) => flags.length > 0 && flags.filter(Boolean).length * 2 > flags.length;
  const label = [...rule.name].map((c, k) => from + k).filter((k, n) => n > 0 && /\p{Ll}/u.test(rule.set!.text[k]));
  const mention: boolean[] = [];
  for (let i = start + 1; i < end; i += 1) {
    const there = at[i];
    if (there && /\p{Ll}/u.test(there.line.text[there.char] ?? "")) mention.push(smallCapital(there.line, there.char));
  }
  return most(label.map((k) => smallCapital(rule.set!, k))) && most(mention);
}

// The colour a stretch of a line is printed in: that of most of its
// letters, where they are not black (page.ts, layout.colour).
function colourOf(line: Line, start: number, end: number): string | undefined {
  const count = new Map<string | undefined, number>();
  let letters = 0;
  for (let i = start; i < end; i += 1) {
    const ref = line.chars[i];
    if (!ref || ref.run < 0 || !/[\p{L}\d]/u.test(line.text[i] ?? "")) continue;
    const color = line.runs[ref.run].colors?.[ref.at];
    count.set(color, (count.get(color) ?? 0) + 1);
    letters += 1;
  }
  for (const [color, n] of count) if (color && n * 2 > letters) return color;
  return undefined;
}
// The colour a rule's name is printed in at its label.
function labelColour(rule: Rule): string | undefined {
  const label = rule.labels[0];
  const from = label ? label.text.indexOf(rule.name) : -1;
  return from < 0 ? undefined : colourOf(label, from, from + rule.name.length);
}

function* mentionsIn(text: string, rules: Named[], at?: Flow["at"], linking = false): Generator<{ index: number; length: number; nameStart: number; nameEnd: number; bracketed: boolean; printed: string; rule: number }> {
  if (!rules.length) return;
  const order = rules.map((r, i) => i).sort((a, b) => rules[b].name.length - rules[a].name.length);
  // A hyphen may break the name over a line ("(Sec-" / "Chs)").
  // A minus sign and an asterisk operator stand for a hyphen and an
  // asterisk (While−∀∗∃∗ cited as While-∀*∃*).
  const names = order.map((i) => escape(rules[i].name).replace(/[-−]/g, "[-‐‑–−]\\s?").replace(/\\\*|∗/g, "[*∗]").replace(/ /g, "\\s+")
    .replace(/(?<=[\u{1D400}-\u{1D7FF}])(?=[\u{1D400}-\u{1D7FF}])/gu, "\\s?")).join("|");
  // A name is a whole name, not a part of a longer hyphenated one
  // ("sim-vis" in no-sim-vis-ex-comm). A name ending in a subscript may
  // reach the text a blank short of its closing bracket ("(Detop )" for
  // (Det_op)).
  const re = new RegExp(`(?<![\\p{L}\\d]|[\\p{L}\\d][-‐‑])(?<open>[\\[(])?(?<name>${names})(?: ?(?<close>[\\])]))?(?![\\p{L}\\d]|[-‐‑][\\p{L}\\d])`, "giu");
  type Found = { index: number; length: number; nameStart: number; nameEnd: number; bracketed: boolean; printed: string; rule: number };
  const found: Found[] = [];
  // A bare word is cited where a name it is listed with is ("are raise,
  // unw-intra-zone, and then invoke"; "unw-intra-zone, and invoke"): a
  // word set off by a comma, an "and" or an "and then" from a hyphenated
  // or spaced name's citation names its rule too. Such a match waits
  // for its neighbours.
  const listed: (Found & { fits: number[] })[] = [];
  // Its label bare, or bracketed in capitals ("(STORE, LOAD-G, LOAD-B,
  // FLUSH)" with STORE labelled "(STORE)"); a bracketed lowercase label
  // is a word prose lists too ("reflexivity, anti-symmetry, totality").
  const listable = (i: number) => rules[i].shape === "word" && (!rules[i].bracketed || capitals(rules[i].name));
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    const groups = match.groups!;
    const bracketed = Boolean(groups.open && groups.close);
    const before = text.slice(Math.max(0, match.index - NEAR), match.index);
    const after = text.slice(match.index + match[0].length, match.index + match[0].length + NEAR);
    const nameStart = match.index + (groups.open ? 1 : 0);
    // "rule" hard by names the word a rule whatever its case ("the bind
    // rule", "the exhaustion rule").
    const hard = RULE_JUST_BEFORE.test(before) || PREMISE_OF.test(before) || RULE_JUST_AFTER.test(after);
    const asLabel = (i: number) => !at || (setAsLabel(at, nameStart, rules[i]) && (hard || caseAsLabel(at, nameStart, nameStart + groups.name.length, rules[i])));
    const fits = order.filter((i) => sameName(groups.name.replace(MATH_GAP, "").replace(/\s+/g, " "), rules[i].name) && asLabel(i));
    // A hyphen broken over the line leaves the name a part of a longer one
    // ("Order3-" / "Fun", a benchmark named in small capitals).
    const marked = (i: number) => linking && Boolean(at) && !bracketed && !/[\p{L}\d][-‐‑]\s*$/u.test(before) && groups.name === rules[i].name && smallCapsAsLabel(at!, nameStart, nameStart + groups.name.length, rules[i]);
    const rule = order.find((i) => (cites(rules[i], groups.name, bracketed, before, after) || marked(i)) && asLabel(i));
    const m = { index: match.index, length: match[0].length, nameStart, nameEnd: nameStart + groups.name.length, bracketed, printed: groups.name, rule: rule ?? -1 };
    if (rule !== undefined) found.push(m);
    else if (!bracketed && fits.some(listable)) listed.push({ ...m, fits: fits.filter(listable) });
  }
  const strong = (m: Found) => rules[m.rule].shape === "hyphen" || rules[m.rule].shape === "spaced";
  const LIST = /^(?:\s*,\s*(?:(?:and|or)\s+(?:then\s+)?)?|\s+(?:and|or)\s+(?:then\s+)?)$/u;
  const joined = (a: Found, b: Found) => a.index + a.length <= b.index && LIST.test(text.slice(a.index + a.length, b.index));
  for (const m of listed) {
    if (!found.some((o) => strong(o) && (joined(o, m) || joined(m, o)))) continue;
    found.push({ ...m, rule: m.fits[0] });
  }
  yield* found.sort((a, b) => a.index - b.index);
}

// Whether the running text cites a name anywhere: what lets a weak label
// stand alone (rule.convention).
// Whether a name printed at a place in a line stands in running text: the
// rest of the line is in the text's face, or the line is the name alone
// set as its label is (a proof case headed "T CONTRACT"); a name in a
// listing's face is code ("[Response]" is a list type, not the law).
// The text's italic, at its size, is running text too: a lemma's statement
// is set in it ("only by (commute) and (app) reductions" in Relax!'s
// Lemma 4.8). Its words make it so: math's italic is letters alone ("a,
// b, c ∈ TyVar ::=" is a grammar).
function inText(at: { line: Line; char: number }, length: number, labelFace: string, type: Type): boolean {
  const rest = faceOf(at.line, { start: at.char, end: at.char + length, but: true });
  if (rest === family(type.font) || slantedText(at, length, rest, type)) return true;
  return rest === "" && faceOf(at.line) === labelFace;
}
function slantedText(at: { line: Line; char: number }, length: number, face: string, type: Type): boolean {
  const { line } = at;
  const runs = line.runs.filter((r) => family(r.font) === face);
  if (face === "" || !runs.length || !runs.every((r) => (r.italic || /ital|obli/i.test(r.font)) && Math.abs(r.size - type.bodySize) <= 0.03 * type.bodySize)) return false;
  let words = "";
  for (let i = 0; i < line.text.length; i += 1) {
    const ref = line.chars[i];
    const ours = (i < at.char || i >= at.char + length) && ref && ref.run >= 0 && family(line.runs[ref.run].font) === face;
    words += ours ? line.text[i] : " ";
  }
  return /\p{L}{3}/u.test(words);
}

// ... and only so: the rest of its line in the text's face.
const amidText = (at: { line: Line; char: number }, length: number, type: Type) => faceOf(at.line, { start: at.char, end: at.char + length, but: true }) === family(type.font);

function citedAnywhere(flows: Flow[], rule: Named, labels: Set<Line>, labelFace: string, type: Type): boolean {
  for (const flow of flows) {
    for (const m of mentionsIn(flow.text, [rule], flow.at)) {
      const at = flow.at[m.nameStart];
      if (!at || labels.has(at.line) || !inText(at, m.nameEnd - m.nameStart, labelFace, type)) continue;
      return true;
    }
  }
  return false;
}

/**
 * Every named rule, by its name in lower case (and `#n` for its n-th
 * definition again): each label in reading order defines one. `skip` holds lines that label nothing
 * (the bibliography's); `flows` is the text, read for what it cites.
 */
// A bar set as text: a line of dashes, with digits on it or a star at
// its end as Iris draws its rules (rule.bar).
// Two such bars on one baseline reach the layout as one line ("−−−∗ −−−∗")
// and are two bars, split at the blank between them.
const TEXT_BAR = /^[−–—\-][−–—\-\d]*∗?$/;
const textBar = (part: string) => TEXT_BAR.test(part) && part.replace(/[^−–—\-]/g, "").length >= 4;
const textBars = (page: Page): Drawn[] => page.lines.flatMap((l) => {
  const parts = l.text.split(/\s+/).filter(Boolean);
  if (!parts.length || !parts.every(textBar)) return [];
  const bars: Drawn[] = [];
  for (const m of l.text.matchAll(/\S+/g)) {
    const x0 = edgesOf(l, m.index!)?.[0] ?? l.x0, x1 = edgesOf(l, m.index! + m[0].length - 1)?.[1] ?? l.x1;
    bars.push({ x: x0, y: l.bottom - 0.4 * l.size, w: x1 - x0, h: 0, image: false });
  }
  return bars;
});
// A reduction's long arrow set as text under its redex, over its result,
// is its rule's bar where a label heads it on its line ("Red-Do −−−→h",
// Affect's head reductions, two to a line as "Red-Eff −−→h  Red-Cont −−→h"):
// the line is split into its labels, each a line of its own, and its
// arrows, each a bar. An arrow with no label so set is a formula's; one
// with its action set small over it is a labelled transition, a step of
// a derivation ("c −−−→" under "(?x[x1,x2]: ?cA∥l)" in a session calculus).
const ARROW_BAR = /^[−–—-]{4,}(?:→|>)\p{L}{0,2}$/u;
function arrowBars(page: Page): { page: Page; bars: Drawn[] } {
  const out: Line[] = [], bars: Drawn[] = [];
  for (const line of page.lines) {
    const parts = line.furniture ? [] : [...line.text.matchAll(/\S+/g)];
    const pairs = parts.length >= 2 && parts.length % 2 === 0 && parts.every((m, i) => ARROW_BAR.test(m[0]) === (i % 2 === 1));
    const pieces = pairs ? parts.map((m) => {
      const from = m.index!, to = from + m[0].length;
      const k0 = Math.min(...line.chars.slice(from, to).map((c) => c.run)), k1 = Math.max(...line.chars.slice(from, to).map((c) => c.run)) + 1;
      return { from, to, k0, k1 };
    }) : [];
    const clean = pieces.length > 0 && pieces.every((p, i) => p.k0 >= 0 && (i === 0 || p.k0 >= pieces[i - 1].k1));
    if (!clean) { out.push(line); continue; }
    const split = pieces.map((p) => {
      const runs = line.runs.slice(p.k0, p.k1);
      return { ...line, runs, text: line.text.slice(p.from, p.to), chars: line.chars.slice(p.from, p.to).map((c) => ({ run: c.run - p.k0, at: c.at })),
        x0: runs[0].x, x1: Math.max(...runs.map((r) => r.x + r.width)) } as Line;
    });
    const acted = (a: Line) => page.lines.some((l) => l.size < line.size - 1 && l.x0 >= a.x0 - 1 && l.x1 <= a.x1 + 1 && l.top < line.top && l.bottom >= line.top - 0.5 * line.size);
    if (split.some((a, i) => i % 2 === 1 && acted(a))) { out.push(line); continue; }
    for (const [i, piece] of split.entries()) {
      if (i % 2 === 0) { parents.set(piece, line); out.push(piece); continue; }
      bars.push({ x: piece.x0, y: line.bottom - 0.4 * line.size, w: piece.x1 - piece.x0, h: 0, image: false });
    }
  }
  return bars.length ? { page: { ...page, lines: out }, bars } : { page, bars };
}

// A paragraph wrapped round a figure can reach the layout with the
// figure's label on its line, a blank apart past the paragraph's edge
// ("… for 𝑚’s   Focus" over the rule the paragraph wraps): the lines under
// it end at that edge, short of the label. The label is split off as a
// line of its own; `parents` maps it back to the line it came from.
const parents = new WeakMap<Line, Line>();
function unwrapped(page: Page, type: Type): Page {
  const out: Line[] = [];
  let split = false;
  for (const line of page.lines) {
    // A review copy numbers its lines in the margin, left of the text: a
    // label set at the column's edge reaches the layout on its number's
    // line ("1486 Scatter" beside Scatter's bar), and is split off too.
    const after = line.chars.findIndex((c) => c.run >= 1);
    const numbered = !line.furniture && after > 0 && /^\d{1,5}$/.test(line.runs[0].text.trim()) && line.runs[0].x + line.runs[0].width < type.text.x0;
    const token = numbered ? { start: after, side: "tail" } : line.furniture ? null : tokenOf(line, false, true);
    const k = token?.side === "tail" ? line.chars[token.start]?.run ?? -1 : -1;
    const whole = k > 0 && line.chars.slice(token!.start).every((c) => c.run < 0 || c.run >= k) && line.chars.slice(0, token!.start).every((c) => c.run < k)
      && line.runs.slice(k).map((r) => r.text).join("").trim() === line.text.slice(token!.start).trim();
    if (!whole || !(numbered || prose({ ...line, text: line.text.slice(0, token!.start) } as Line, type))) { out.push(line); continue; }
    const edge = line.runs[k - 1].x + line.runs[k - 1].width;
    const wrapped = numbered || page.lines.some((l) => l !== line && !l.furniture && l.top > line.bottom - 1 && l.top <= line.bottom + type.leading && prose(l, type)
      && Math.abs(l.x1 - edge) <= 0.5 * line.size && l.x0 <= line.x0 + 2 * line.size);
    if (!wrapped) { out.push(line); continue; }
    const piece = (runs: typeof line.runs, from: number, to: number, shift: number): Line => ({
      ...line, runs, text: line.text.slice(from, to), chars: line.chars.slice(from, to).map((c) => (c.run < 0 ? c : { run: c.run - shift, at: c.at })),
      x0: runs[0].x, x1: Math.max(...runs.map((r) => r.x + r.width)),
    });
    const rest = piece(line.runs.slice(0, k), 0, token!.start, 0), label = piece(line.runs.slice(k), token!.start, line.text.length, k);
    if (numbered && tokenOf(label, false, true)?.side !== "whole") { out.push(line); continue; }
    parents.set(rest, line); parents.set(label, line);
    out.push(rest, label);
    split = true;
  }
  return split ? { ...page, lines: out } : page;
}

// Rules set side by side can reach the layout as one line, their
// conclusions run together a blank apart ("wp ref 𝑣 {…}   wp !ℓ {…}" under
// Wp-alloc and Wp-load's bar; "[emp] 𝑥 := e [ok : emp]   [𝜏 ↦ 𝐻] lock 𝑙 …"
// under RD-Assign and RD-Lock). Where a run of the line starts an em or
// more clear of the one before, at the end of a bar just over or under the
// line, under the left edge of a label over it or at the edge of a column
// of labels, the line is split there;
// `parents` maps each piece back to the line it came from.
const pieces = new WeakSet<Line>();
const apart = (a: Line, b: Line) => pieces.has(a) && pieces.has(b) && parents.get(a) === parents.get(b);
function parted(page: Page, type: Type): Page {
  const out: Line[] = [];
  let split = false;
  // A bar as wide as a short conclusion at least: a plot's legend swatch
  // splits nothing ("108   memory" by its line sample).
  // An overline over a premise's term parts nothing ("‾p ∝ a.(B, H)‾" in
  // ISL-UPD's premises), nor a frame's or a table's rule.
  const bars = page.drawn.filter((d) => across(d) && d.w >= 3 * type.bodySize && !hugs(page, d, type) && !overline(page, d, type) && !framed(page, d));
  const labels = page.lines.filter((l) => !l.furniture && tokenOf(l)?.side === "whole");
  for (const line of page.lines) {
    // A row of figures (a plot's ticks, "1 2 3 4 5") or of words (a
    // table's header, "LOC Spec Time (s)") is no rule's.
    if (line.furniture || line.runs.length < 2 || !/\p{L}/u.test(line.text) || plainWords(line)) { out.push(line); continue; }
    const size = line.size;
    const ends = [
      ...bars.filter((d) => (d.y >= line.top - type.leading && d.y <= line.top + 1) || (d.y >= line.bottom - 1 && d.y <= line.bottom + type.leading)).flatMap((d) => [d.x, d.x + d.w]),
      ...labels.filter((l) => l !== line && l.bottom <= line.top + 1 && line.top - l.bottom <= 0.8 * type.leading).map((l) => l.x0),
      // ... or at the edge of a column of bracketed labels over and under it, a
      // label run into the next rule ("(ora-comm)   ∀a, b, c. a ⊑ b …"
      // among "(ora-core-idem)" and "(ora-valid-op)", all ending at one edge).
      ...[...labels.filter((l) => l !== line && Math.abs(l.top - line.top) <= 6 * type.leading && tokenOf(l)!.bracketed)].flatMap((l, _, all) => [l.x0, l.x1].filter((x) => all.filter((o) => Math.abs(o.x0 - x) <= 1 || Math.abs(o.x1 - x) <= 1).length >= 2)),
    ];
    // The runs a piece may start at: an em clear of the run before, every
    // character after it from later runs (the text runs in the runs' order).
    const cuts: number[] = [];
    for (let k = 1; k < line.runs.length; k += 1) {
      const run = line.runs[k], prev = Math.max(...line.runs.slice(0, k).map((r) => r.x + r.width));
      if (run.x - prev < 0.8 * size || run.x < line.x0 + size || !ends.some((x) => Math.abs(run.x - x) <= size || Math.abs(prev - x) <= size)) continue;
      const at = line.chars.findIndex((c) => c.run >= k);
      // Each piece is a term at least, no footnote's mark ("1" by its rule),
      // and no relation is cut from a side of it (Terra's "e₂ Σ₂[x ← v₁]
      // −→L v₂ Σ₃", its arrow set wide).
      const from = cuts.length ? line.chars.findIndex((c) => c.run >= cuts[cuts.length - 1]) : 0;
      const whole = (text: string) => text.replace(/\s/g, "").length >= 3;
      const joined = new RegExp(`(?:${RELATION.source})\\S{0,2}\\s*$`, "u").test(line.text.slice(from, at)) || new RegExp(`^\\s*[−-]?(?:${RELATION.source})`, "u").test(line.text.slice(at));
      if (at > 0 && line.chars.slice(0, at).every((c) => c.run < k) && line.chars.slice(at).every((c) => c.run < 0 || c.run >= k)
        && whole(line.text.slice(from, at)) && whole(line.text.slice(at)) && !joined
        // A relation on one side at least: two rules' terms, no table's
        // cells ("L/L   L/W" under its header's rule).
        && (RELATION.test(line.text.slice(from, at)) || RELATION.test(line.text.slice(at)))) cuts.push(k);
    }
    if (!cuts.length) { out.push(line); continue; }
    const root = parents.get(line) ?? line;
    const bounds = [0, ...cuts, line.runs.length];
    for (let i = 0; i + 1 < bounds.length; i += 1) {
      const [from, to] = [bounds[i], bounds[i + 1]];
      const runs = line.runs.slice(from, to);
      const c0 = from === 0 ? 0 : line.chars.findIndex((c) => c.run >= from);
      const c1 = to === line.runs.length ? line.text.length : line.chars.findIndex((c) => c.run >= to);
      const text = line.text.slice(c0, c1).replace(/\s+$/, "");
      const piece: Line = {
        ...line, runs, text, chars: line.chars.slice(c0, c0 + text.length).map((c) => (c.run < 0 ? c : { run: c.run - from, at: c.at })),
        x0: Math.min(...runs.map((r) => r.x)), x1: Math.max(...runs.map((r) => r.x + r.width)),
        top: Math.min(...runs.map((r) => r.baseline - 0.8 * r.size)), bottom: Math.max(...runs.map((r) => r.baseline + 0.22 * r.size)),
      };
      parents.set(piece, root); pieces.add(piece);
      out.push(piece);
    }
    split = true;
  }
  return split ? { ...page, lines: out } : page;
}

// A label the layout ran into another line is set back on its own
// (rule.candidate). One level with its bar, smaller than the conclusion
// under it and a blank past its end, reaches the layout as that line's
// superscript ("… : ∀𝑧 : 𝑆. 𝑇 }(D-∀)" in a DOT paper): it is split off.
// One whose closing bracket the layout set apart, past an index at the
// name's end, is joined to it ("(T-∀-E𝑝" and ")"), as is the rest of a
// name set under a mark raised over it ("(stacks•" and "IN-unique)", a
// stack's name with • over and IN under its end).
function relined(page: Page): Page {
  const lines = page.lines.slice();
  const geometry = (runs: Line["runs"]) => {
    const size = Math.max(...runs.map((r) => r.size)), baseline = Math.max(...runs.map((r) => r.baseline));
    return { size, baseline, top: Math.min(...runs.map((r) => r.baseline - 0.8 * r.size)), bottom: Math.max(...runs.map((r) => r.baseline + 0.22 * r.size)) };
  };
  let changed = false;
  for (let n = 0; n < lines.length; n += 1) {
    const line = lines[n];
    if (line.furniture) continue;
    const tail = /\s?[[(][^\s[\]()]{2,}[\])]\s*$/u.exec(line.text);
    const k = tail ? line.chars[tail.index + tail[0].search(/[[(]/)]?.run ?? -1 : -1;
    if (tail && k > 0 && line.chars.slice(tail.index).every((c) => c.run < 0 || c.run >= k) && line.chars.slice(0, tail.index).every((c) => c.run < k)
      && line.runs.slice(k).every((r) => r.sup && r.size <= line.size - 0.5) && line.runs.slice(0, k).some((r) => !r.sup && !r.sub)
      && blankBefore(line, tail.index + tail[0].search(/[[(]/)) >= 0.25 * line.size) {
      const at = tail.index + tail[0].search(/[[(]/);
      const piece = (runs: Line["runs"], from: number, to: number, shift: number, own: boolean): Line => ({
        ...line, ...(own ? geometry(runs) : {}), runs: own ? runs.map((r) => ({ ...r, sup: false })) : runs, text: line.text.slice(from, to).trimEnd(),
        chars: line.chars.slice(from, to).map((c) => (c.run < 0 ? c : { run: c.run - shift, at: c.at })).slice(0, line.text.slice(from, to).trimEnd().length),
        x0: runs[0].x, x1: Math.max(...runs.map((r) => r.x + r.width)),
      });
      lines.splice(n, 1, piece(line.runs.slice(0, k), 0, at, 0, false), piece(line.runs.slice(k), at, line.text.length, k, true));
      changed = true;
      continue;
    }
    if (!/[[(][^\s[\]()]{2,}$/u.test(line.text)) continue;
    const close = lines.filter((o) => o !== line && !o.furniture && /^\s*[^\s[\]()]*[\])]\s*$/u.test(o.text) && onRow(o, line)
      && o.x0 >= line.x1 - (/^\s*[\])]/u.test(o.text) ? 0.5 : 0.6 * line.size) && o.x0 - line.x1 <= 0.5 * line.size).sort((a, b) => Math.abs(a.baseline - line.baseline) - Math.abs(b.baseline - line.baseline))[0];
    if (!close) continue;
    const joined: Line = { ...line, runs: [...line.runs, ...close.runs], text: line.text + close.text.trim(), chars: [...line.chars, ...close.chars.filter((c, i) => /\S/u.test(close.text[i])).map((c) => ({ run: c.run + line.runs.length, at: c.at }))], x1: close.x1, top: Math.min(line.top, close.top), bottom: Math.max(line.bottom, close.bottom) };
    lines.splice(n, 1, joined);
    lines.splice(lines.indexOf(close), 1);
    changed = true;
  }
  return changed ? { ...page, lines } : page;
}

// A table of axioms set two to a row, each formula with its label after
// it, can reach the layout with a label run into the next formula's line
// ("(ora-core-id)   ∀𝑎, 𝑏, 𝑐. 𝑎 ⊑ 𝑏 ⇒ …" right of "∀𝑎. |𝑎| · 𝑎 = 𝑎") or a
// formula run into its label and parted from the next formula on its
// row ("∀𝑎, 𝑏, 𝑐. (𝑎 · 𝑏) · 𝑐 = … (ora-assoc)" left of "∀𝑎. 𝑎 ⊑ 𝑎"):
// where a bracketed hyphenated name heads or ends a line, a blank apart,
// and another line stands on its row past its free side, the line is
// split at the name, which then stands between two rows as a label of its
// own (MoSeL's Figs. 8 and 9). `parents` maps the pieces back.
function untabled(page: Page): Page {
  const out: Line[] = [];
  let split = false;
  for (const line of page.lines) {
    const token = line.furniture ? null : tokenOf(line);
    // A big brace's pieces run into a label's line split off the same way
    // ("fst-clwp { }" over the premise the braces enclose).
    const braced = token?.side !== "tail" && !token?.bracketed && token !== null && token.end < line.text.trimEnd().length && HYPHEN.test(fold(token.text)) && STRETCHED.test(line.text.slice(token.end)) && /[{}]/u.test(line.text.slice(token.end));
    if (!token || (token.side === "whole" && !braced) || (!braced && (!token.bracketed || !HYPHEN.test(fold(token.text))))) { out.push(line); continue; }
    // Where the line parts: before the name's opening bracket, or after
    // its closing one.
    const cut = braced ? token.end : token.side === "tail" ? line.text.slice(0, token.start).search(/[[(]\s*$/) : token.end + line.text.slice(token.end).search(/[\])]/) + 1;
    const first = line.chars.slice(cut).find((c) => c.run >= 0);
    const k = first?.run ?? -1;
    const clean = k > 0 && line.chars.slice(0, cut).every((c) => c.run < k) && line.chars.slice(cut).every((c) => c.run < 0 || c.run >= k);
    const free = (o: Line) => o !== line && !o.furniture && onRow(o, line) && sameColumn(page, o, line) && /[^\s\p{C}]/u.test(o.text)
      && (token.side === "tail" ? o.x0 >= line.x1 - 1 && o.x0 - line.x1 <= 8 * line.size : o.x1 <= line.x0 + 1 && line.x0 - o.x1 <= 8 * line.size);
    if (!clean || (!braced && !page.lines.some(free))) { out.push(line); continue; }
    // A table sets its labels in a column: another row's label ends where
    // this one does.
    const end = (l: Line, t: Token) => edgesOf(l, t.end + l.text.slice(t.end).search(/[\])]/))?.[1] ?? l.x1;
    const x1 = end(line, token);
    if (!braced && !page.lines.some((o) => o !== line && !o.furniture && !onRow(o, line) && ((t) => Boolean(t?.bracketed) && Math.abs(end(o, t!) - x1) <= 1)(tokenOf(o)))) { out.push(line); continue; }
    const piece = (from: number, to: number, runs: typeof line.runs, shift: number): Line => ({
      ...line, runs, text: line.text.slice(from, to), chars: line.chars.slice(from, to).map((c) => (c.run < 0 ? c : { run: c.run - shift, at: c.at })),
      x0: runs[0].x, x1: Math.max(...runs.map((r) => r.x + r.width)), size: ((main) => (main.length ? Math.max(...main.map((r) => r.size)) : line.size))(runs.filter((r) => !r.sub && !r.sup && r.text.trim() && !EXTENSION.test(r.font))),
    });
    const a = piece(0, cut, line.runs.slice(0, k), 0), b = piece(cut, line.text.length, line.runs.slice(k), k);
    if (!a.text.trim() || !b.text.trim()) { out.push(line); continue; }
    parents.set(a, parents.get(line) ?? line); parents.set(b, parents.get(line) ?? line);
    out.push(a, b);
    split = true;
  }
  if (split) page = { ...page, lines: out };
  // Axioms set side by side under their labels can reach the layout as
  // one line (CISL's "[emp] 𝑥 := e [ok : emp]   [𝜏 ↦ 𝐻] lock𝜏 𝑙 …" under
  // RD-Assign, RD-Lock and RD-Unlock): the line is split at the blank
  // nearest where each label after the first begins. So is an axiom
  // under its label run into the next rule's conclusion, at the blank
  // nearest where that rule's bar begins over it (Mixtris's Wp-alloc,
  // "wp ref 𝑣 {ℓ. ℓ ↦ 𝑣}", and Wp-load's "wp !ℓ {…}" under its bar).
  const parted: Line[] = [];
  let cut = false;
  for (const line of page.lines) {
    const heads = page.lines.filter((o) => o !== line && !o.furniture && o.bottom <= line.top + 1 && line.top - o.bottom <= 0.8 * line.size && o.x0 >= line.x0 - line.size && o.x0 < line.x1
      && ((t) => t?.side === "whole" && HYPHEN.test(fold(t.text)))(tokenOf(o))).sort((a, b) => a.x0 - b.x0);
    if (line.furniture || !heads.length || !heads.every((h) => level(h, heads[0]))) { parted.push(line); continue; }
    const bars = page.drawn.filter((d) => across(d) && d.w >= 2 * line.size && d.y <= line.top + 1 && line.top - d.y <= 0.8 * line.size && d.x >= line.x0 + 2 * line.size && d.x < line.x1 - 2 * line.size
      && !heads.some((h) => h.x0 < d.x + d.w && h.x1 > d.x));
    const starts = [...heads.slice(1).map((h) => ({ x: h.x0, to: h.x0 + line.size })), ...bars.map((d) => ({ x: d.x, to: d.x + d.w / 2 }))].sort((a, b) => a.x - b.x)
      .filter((s, i, all) => i === 0 || s.x - all[i - 1].x > 2 * line.size);
    if (!starts.length) { parted.push(line); continue; }
    const at: number[] = [];
    for (const h of starts) {
      let best = -1, off = Infinity;
      for (let i = 1; i < line.text.length; i += 1) {
        if (/\s/.test(line.text[i]) || line.chars[i]?.run < 0) continue;
        const gap = blankBefore(line, i), x = edgesOf(line, i)?.[0];
        if (x === undefined || gap < 0.8 * line.size || x < h.x - 3 * line.size || x > h.to) continue;
        if (Math.abs(x - h.x) < off) { off = Math.abs(x - h.x); best = i; }
      }
      const k = line.chars[best]?.run ?? -1;
      if (best > 0 && k > 0 && line.chars.slice(0, best).every((c) => c.run < k) && line.chars.slice(best).every((c) => c.run < 0 || c.run >= k)) at.push(best);
    }
    if (at.length !== starts.length) { parted.push(line); continue; }
    const bounds = [0, ...at, line.text.length];
    for (let p = 0; p + 1 < bounds.length; p += 1) {
      const [from, to] = [bounds[p], bounds[p + 1]];
      const k0 = line.chars.slice(from, to).find((c) => c.run >= 0)?.run ?? 0;
      const k1 = Math.max(...line.chars.slice(from, to).map((c) => c.run)) + 1;
      const runs = line.runs.slice(k0, k1);
      const piece: Line = { ...line, runs, text: line.text.slice(from, to), chars: line.chars.slice(from, to).map((c) => (c.run < 0 ? c : { run: c.run - k0, at: c.at })),
        x0: runs[0].x, x1: Math.max(...runs.map((r) => r.x + r.width)) };
      parents.set(piece, parents.get(line) ?? line);
      parted.push(piece);
    }
    cut = true;
  }
  return cut ? { ...page, lines: parted } : page;
}

export function findRules(layout: Layout, skip: Set<Line>, flows: Flow[], trace: Trace, found: Iterable<Found> = []): Map<string, Rule> {
  const type = typeOf(layout);
  const floats = [...found];
  let candidates: Candidate[] = [];
  const at = (page: Page, line: Line, box: Box) => [{ page: page.number, ...box }];
  const seen: { page: Page; line: Line; token: Token; setting: Setting }[] = [];
  // The size labels are measured against: the layout's body size, or the
  // size most lines of prose length are set in where that is larger (a
  // paper whose listings or plots outweigh its text).
  const sizes = new Map<number, number>();
  for (const page of layout.pages) for (const l of page.lines) if (!l.furniture && l.text.length >= 60) sizes.set(Math.round(l.size * 2) / 2, (sizes.get(Math.round(l.size * 2) / 2) ?? 0) + 1);
  const proseSize = [...sizes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? layout.bodySize;
  const bodySize = Math.max(layout.bodySize, proseSize);
  const pages = layout.pages.map((original) => {
    const { page, bars: arrows } = arrowBars(original);
    const bars = [...textBars(page), ...arrows];
    return parted(untabled(relined(unwrapped(bars.length ? { ...page, drawn: [...page.drawn, ...bars] } : page, type))), type);
  });
  for (const page of pages) {
    for (const line of page.lines) {
      if (line.furniture || skip.has(parents.get(line) ?? line) || line.size > LABEL_SIZE * bodySize || line.size < LABEL_LEAST * bodySize) continue;
      const named = fenced(page, line, tokenOf(line, false, true) ?? shortOf(line, false, true));
      // A bracketed phrase stands only at a bar (rule.shape.phrase).
      const phrase = named ? null : phraseOf(line, true);
      const token = named ?? phrase;
      // A lone letter or digit in brackets counts only beside a bar
      // (shortShape): elsewhere it tags an item or an equation.
      const setting = token && settingOf(page, line, token, type);
      if (phrase && !setting?.bar) continue;
      if (token && setting && (!token.bracketed || mathCapital(token) || !/^[A-Za-z\d]$/.test(notation(line, token)) || (setting.category === "beside" && setting.bar))) seen.push({ page, line, token, setting });
    }
  }
  // A word in math-italic capitals in brackets stands at a bar among
  // words spelled so in brackets on its page ("(𝐴𝑃𝐼)" over "(𝑆𝑒𝑞)" and
  // "(𝑀𝑒𝑡ℎ𝑜𝑑)"); elsewhere it tags a goal ("(𝐺𝑂𝐴𝐿)" among "(1)" and "(2)",
  // or ending its row).
  const spelled = (s: { token: Token }, re: RegExp) => s.token.bracketed && /^[\u{1D400}-\u{1D7FF}]+$/u.test(s.token.text) && re.test(fold(s.token.text));
  seen.splice(0, seen.length, ...seen.filter((s) => !spelled(s, /^[A-Z]{3,}$/) || (s.setting.bar && seen.some((o) => o.page === s.page && spelled(o, /^[A-Z][a-z]{2,}$/)))));
  // A label in a column of labels heading or ending rows (two or more
  // set alike at its edge) may stand closer to its row than one alone:
  // "(perform)" as long as its row's indent, E_PreCheck at the end of a
  // long reduction.
  for (const page of pages) {
    // A quantified row's bracketed hyphenated label counts too: a table
    // of axioms sets its right column's labels at the margin ("(ora-⊑-refl)"
    // over "(ora-⊑-trans)" run tight into its long row); findRules weighs
    // each as a lemma's or a rule's.
    const rows = seen.filter((s) => s.page === page && (s.setting.category === "row" || s.setting.category === "margin")
      && (!s.setting.quantified || (s.token.bracketed && HYPHEN.test(fold(s.token.text)))));
    const edge = (l: Line, side: Token["side"]) => (side === "head" ? l.x0 : l.x1);
    const labels = new Set(seen.map((s) => s.line));
    for (const line of page.lines) {
      if (line.furniture || skip.has(parents.get(line) ?? line) || labels.has(line) || line.size > LABEL_SIZE * bodySize || line.size < LABEL_LEAST * bodySize) continue;
      const token = fenced(page, line, tokenOf(line, true, true) ?? phraseOf(line) ?? shortOf(line, true));
      if (!token || (token.side === "whole" && !PHRASE.test(token.text)) || (token.side === "head" && !token.bracketed)) continue;
      // A justified paragraph ends its lines at one edge: the last word of a
      // line of running text is no label in a column ("… and that
      // non-initialization" over "events related by po …").
      if (token.side === "tail" && prose({ ...line, text: line.text.slice(0, token.start) } as Line, type)) continue;
      const column = rows.filter((s) => (s.token.side === token.side || s.token.side === "whole") && Math.abs(edge(s.line, token.side) - edge(line, token.side)) <= 1 && Math.abs(s.line.size - line.size) <= 0.5
        && faceOf(s.line, s.token) === faceOf(line, token));
      // Rows set at their own indents head a column of labels only in
      // kind: bracketed labels set alike heading rows, this one a wide
      // blank from its row ("(Proc)" run into its transition among
      // "(Ret)" and "(Fun)").
      const close = line.text.indexOf(")", token.end);
      const alike = token.side === "head" && close >= 0 && blankAfter(line, close + 1) >= 0.5 * line.size
        && rows.filter((s) => s.token.bracketed && s.setting.side === "left" && Math.abs(s.line.size - line.size) <= 0.5 && faceOf(s.line, s.token) === faceOf(line, token)).length >= 3;
      if (column.length >= 2 || alike) { seen.push({ page, line, token, setting: settingOf(page, line, token, type) }); labels.add(line); }
    }
  }
  // A token inside a float captioned as a table is one of its cells
  // (rule.cell), however its cells are ruled ("k-prenex" heading its row
  // of Table 1, "≥ 2|Gk|" read as a relation), unless the table sets
  // rules: two labels or more at bars of their own, each well short of
  // the table's width and more than a fraction's (Table 5's toDef and
  // toPtr over theirs; not "C√SWAP" over its root's stroke).
  for (const t of floats) {
    if (t.kind !== "table") continue;
    const page = pages.find((p) => p.number === t.page);
    if (!page) continue;
    const inside = seen.filter((s) => s.page === page && ((x, y) => x >= t.x && x <= t.x + t.w && y >= t.y && y <= t.y + t.h)((s.line.x0 + s.line.x1) / 2 / page.width, (s.line.top + s.line.bottom) / 2 / page.height));
    const barred = inside.filter((s) => (s.setting.category === "over" || s.setting.category === "beside") && s.setting.bar && s.setting.bar.w < 0.6 * t.w * page.width
      && s.setting.bar.w >= 5 * s.line.size);
    if (barred.length < 2) for (const s of inside) s.setting = { category: "cell", bar: null, row: [], side: "right" };
  }
  // A bare token set in a listing's face is code (a bracketed one names a
  // lemma), unless the paper sets its labels so: five or more at bars.
  const mono = seen.filter((s) => !s.token.bracketed && MONO.test(faceOf(s.line, s.token)));
  if (mono.filter((s) => (s.setting.category === "beside" || s.setting.category === "over") && s.setting.bar).length < 5) {
    for (const s of mono) s.setting = { category: "comment", bar: null, row: [], side: "right" };
  }
  // A label in a listing is code: a procedure's name heading numbered
  // lines, or a name on one of them, or on a line of an algorithm's float
  // ("Synthesize-Classical(f)" over "1 assert f.effect < m", "part_list"
  // on Listing 5's line 171, "Program P" in Algorithm 2's input).
  for (const s of seen) {
    if (s.setting.category === "none" || s.setting.category === "comment") continue;
    const next = s.page.lines.filter((l) => !l.furniture && l !== s.line && l.top >= s.line.bottom - 1 && l.top <= s.line.bottom + type.leading && Math.abs(l.x0 - s.line.x0) <= 2 * s.line.size).sort((a, b) => a.top - b.top)[0];
    if (listed(s.page, s.line, type) || (next && listed(s.page, next, type)) || inAlgorithm(s.page, s.line, type)) s.setting = { category: "comment", bar: null, row: [], side: "right" };
  }
  // A label level with a bar on either side stands on the side most of
  // the other labels on its page do, or short of a majority there, of the
  // paper's (FLD-2 left of its bar as the rest of Fig. 16's labels, not
  // right of FLD-1's); short of one, on the first found.
  const sides = { left: 0, right: 0, over: 0 };
  const paged = new Map<Page, typeof sides>();
  for (const s of seen) {
    if (s.setting.category !== "beside" || s.setting.other) continue;
    sides[s.setting.side] += 1;
    if (!paged.has(s.page)) paged.set(s.page, { left: 0, right: 0, over: 0 });
    paged.get(s.page)![s.setting.side] += 1;
  }
  for (const s of seen) {
    if (!s.setting.other) continue;
    const here = paged.get(s.page), [to, from] = [s.setting.other.side, s.setting.side];
    if (here && here[to] !== here[from] ? here[to] > here[from] : sides[to] > sides[from]) s.setting = s.setting.other;
  }
  // A label in a column of row labels, set as they are, labels its row
  // too where the row's relation did not reach the text (a ⇝ drawn from
  // a font with no character for it leaves "k w h [[k]](w)").
  // Bracketed labels are set alike by their brackets, whatever face the
  // name inside takes ("(β∀)" in math italic among "(jump)" in sans);
  // one heading its own line heads that line ("(ret) ⟨H; J, …⟩").
  for (const s of seen) {
    const heading = s.token.side === "head" && s.token.bracketed;
    if (s.setting.category !== "none" || (s.token.side !== "whole" && !heading) || (!heading && !s.setting.row.length)) continue;
    const [x0, x1] = labelSpan(s.line, s.token);
    const column = seen.filter((o) => o !== s && o.page === s.page && o.setting.category === "row" && o.token.side !== "tail"
      && (Math.abs(labelSpan(o.line, o.token)[1] - x1) <= 1 || Math.abs(labelSpan(o.line, o.token)[0] - x0) <= 1) && Math.abs(o.line.size - s.line.size) <= 0.5
      && (faceOf(o.line, o.token) === faceOf(s.line, s.token) || (o.token.bracketed && s.token.bracketed && bracketFace(o.line, o.token) === bracketFace(s.line, s.token)))
      && Math.abs(o.line.top - s.line.top) <= 8 * type.leading);
    const side = heading ? "left" : s.setting.row.every((l) => l.x1 <= s.line.x0 + tolerance(l, s.line)) ? "right" : s.setting.row.every((l) => l.x0 >= s.line.x1 - tolerance(l, s.line)) ? "left" : null;
    if (column.length >= 2 && side && column.every((o) => o.setting.side === side)) s.setting = { category: "row", bar: null, row: s.setting.row, side };
  }
  // A tree set as an equation's right side, a name and "=" hard left of
  // its bar on its conclusion's row, is a subtree named for a derivation
  // (Silq's "①  = ‾const x : 𝔹 ⊢ x : 𝔹‾ var"), no rule's definition.
  // So is a tree marked by a letter in a ring, at its bar's left end or
  // standing for a subtree as its premise (Ⓐ, Ⓑ and Ⓒ over E-M-APP's
  // bar, each marking an example derivation above).
  // The ring is round, centred on its letter: a shaded box round "⇝ s"
  // highlights a term.
  const circled = (page: Page, l: Line) => page.drawn.some((d) => d.w > 1.5 && d.h > 1.5 && Math.abs(d.w - d.h) <= 0.25 * Math.max(d.w, d.h) && d.w <= 2.5 * l.size
    && Math.abs(d.x + d.w / 2 - (l.x0 + l.x1) / 2) <= 0.3 * l.size && Math.abs(d.y + d.h / 2 - (l.top + l.bottom) / 2) <= 0.4 * l.size);
  const marked = (page: Page, bar: Drawn) => page.lines.some((l) => /^\s*[\p{L}\d]{1,2}\s*$/u.test(l.text) && ringed(page, l) && circled(page, l) && (l.top + l.bottom) / 2 >= bar.y - type.leading
    && (l.top + l.bottom) / 2 <= bar.y + 0.5 * l.size && l.x1 >= bar.x - 3 * l.size && l.x0 <= bar.x + bar.w
    // Before the bar's start, or a premise of rings alone, two or more: a
    // letter ringed at the end of a premise ("⇝ E" shaded) is part of it,
    // and a lone one boxed is a term (INV-DUP's invariant box I over I ∗ I).
    && (l.x1 <= bar.x + 1 || (!page.lines.some((o) => o !== l && onRow(o, l) && o.x0 < bar.x + bar.w && o.x1 > bar.x && /\p{L}/u.test(o.text) && !circled(page, o))
      && page.lines.some((o) => o !== l && onRow(o, l) && circled(page, o)))));
  for (const s of seen) if (s.setting.bar && !s.setting.derived && (equated(s.page, s.setting.bar, type) || marked(s.page, s.setting.bar))) s.setting.derived = true;
  // A bar leading into a wider one under it is a step where no label
  // names that wider bar.
  const barred = new Set(seen.map((s) => s.setting.bar).filter(Boolean));
  for (const s of seen) if (s.setting.step && !barred.has(s.setting.step)) s.setting.derived = true;
  // ... and a bar leading into a step is one: its conclusion is that
  // step's premise (T-Lam over T-App in let-arguments' desugared tree);
  // so is a label at a step's bar (a second label beside it). A bar is
  // a step where any label found at it is, whatever else (a premise's
  // cell) stands there too.
  const steps = new Set(seen.filter((s) => s.setting.derived && s.setting.bar).map((s) => s.setting.bar));
  for (let grown = true; grown;) {
    grown = false;
    for (const s of seen) {
      if (s.setting.derived || !((s.setting.step && steps.has(s.setting.step)) || (s.setting.category === "beside" && s.setting.bar && steps.has(s.setting.bar)))) continue;
      s.setting.derived = true; grown = true;
      if (s.setting.bar) steps.add(s.setting.bar);
    }
  }
  const boxAt = (page: Page, line: Line, setting: Setting, out?: Held) => {
    const rest = seen.filter((s) => s.page === page && s.line !== line);
    return boxOf(page, line, setting, type, { lines: new Set(rest.map((s) => s.line)), bars: rest.flatMap((s) => (s.setting.bar ? [s.setting.bar] : [])) }, out);
  };
  // Whether a label's rule states a definition (rule.definition): a
  // bar-less row whose sign is a defining one; one defining by "iff" with
  // no step of its own ("(R2) u ↷ q iff …"; one that steps has a side
  // condition, "(perform) … −→ f v k iff op ∉ …"); or, at the margin, one
  // line giving a bare name its value by "=" with no other relation and
  // no stroke under it ("(happens-before)  hb = (sb ∪ sw)⁺"; a premise's side
  // condition "S′ = apply(S, E₁)" stands over E-Reduce's bar). Only the
  // row, up to a side condition ("… when known(v) ∗ P(v, 𝑦⃗) ≜ 𝑄" ends
  // ex-unfold's entailment): a neighbour's definition the box runs into
  // is no part of it. Premises over a bar make a rule whatever its
  // conclusion says (Assume's "N̂.assume(𝑒̂, Γ♯) ≜ Γ′♯" defines a transfer
  // function by a rule).
  const stated = (page: Page, line: Line, token: Token, setting: Setting): boolean => {
    if (setting.bar) return false;
    const signs = signsOf(line);
    const rest = token.side === "whole" ? "" : `${signs.slice(0, token.start).replace(/[[(]\s*$/u, "")} ${signs.slice(token.end).replace(/^\s*[\])]/u, "")}`;
    const row = [...setting.row].sort((a, b) => a.x0 - b.x0);
    const whole = [rest, ...row.map(signsOf)].join(" ").replace(/(?:^|[\s,])(?:where|when|if|provided|unless)\s.*$/u, "");
    if (DEFINING.test(whole)) return true;
    if (/\biff\b/u.test(whole) && !STEP.test(whole.replace(CLOSURE, " "))) return true;
    const single = row.length > 0 && row.every((a) => row.every((b) => onRow(a, b)));
    const barred = page.drawn.some((d) => across(d) && row.some((l) => d.y > l.bottom - 1 && d.y - l.bottom <= type.leading && d.x < l.x1 && d.x + d.w > l.x0));
    // ... and no other relation between its sides: "let 𝑦 = 𝑒₁ in Λ 𝑒₂ ⪯ctx …"
    // relates two programs, the "=" a let's.
    return setting.category === "margin" && single && !barred && !STEP.test(whole) && !/[⪯⪰≼≽⊑⊒≤≥≃≅≈≡∼]/u.test(whole) && /^\s*\p{L}[\p{L}\d.|′'_]*\s*=(?![=>⇒])/u.test(whole);
  };
  // A label tagging a display (at the margin or heading its row) that
  // calls it a definition, a goal or a specification tags that statement,
  // no rule: "Aux-Defs" over Fig. 8's auxiliary definitions, "(Goal_op)"
  // after the hyper-triple to prove, "(CallIncr-incorrect-spec)" and
  // "(runAsync-spec)" ending a program's triple in the text. A
  // specification set as a figure's rules are, heading or over its
  // triple (typed-prophet-resolve-spec, MaxAnySpec), is one of them.
  const tags = (setting: Setting) => !setting.bar && (setting.category === "margin" || setting.category === "row");
  // Labels set aside as a definition's or a clause's, for a figure of
  // laws to take back (axiomatic).
  const defining: { page: Page; line: Line; token: Token; setting: Setting }[] = [];
  {
    for (const { page, line, token, setting } of seen) {
      const box = boxAt(page, line, setting);
      trace.add(RULE_CANDIDATE.id, page.number, token.text, at(page, line, box));
      if (setting.category === "none") continue;
      // A word closed by a colon names the rule at its bar ("Load:");
      // elsewhere it opens a sentence's clause ("as follows:", "Otherwise:").
      if (token.closed && !setting.bar) continue;
      if (setting.category === "cell" || setting.category === "group") { trace.add(RULE_CELL.id, page.number, token.text, at(page, line, box)); continue; }
      if (setting.category === "comment") { trace.add(RULE_HEADING.id, page.number, token.text, at(page, line, box)); continue; }
      if (setting.category === "clause") { trace.add(RULE_CLAUSE.id, page.number, token.text, at(page, line, box)); defining.push({ page, line, token, setting }); continue; }
      if (setting.bar) trace.add(RULE_BAR.id, page.number, token.text, [{ page: page.number, x: setting.bar.x, y: setting.bar.y, w: setting.bar.w, h: Math.max(setting.bar.h, 1) }]);
      trace.add(RULE_SETTING.id, page.number, `${token.text} ${setting.category}`, at(page, line, box));
      if (stated(page, line, token, setting) || (tags(setting) && (SELF_STATED.test(fold(token.text)) || (setting.side === "right" && /spec$/iu.test(fold(token.text)))))) { trace.add(RULE_DEFINITION.id, page.number, token.text, at(page, line, box)); defining.push({ page, line, token, setting }); continue; }
      // A name ending a line of running text is mentioned there, no label
      // ("We use the identity shot(n) = shot(n) · shot(n) with GHOST-OP").
      if (setting.category === "margin" && !token.bracketed && setting.row.length > 0 && setting.row.every((r) => worded(r) && sentence(r.text))) { trace.add(RULE_CLAUSE.id, page.number, token.text, at(page, line, box)); continue; }
      // A bare name in math letters with no bar is a formula, a diagram's
      // edge label ("α̂(S_H)" by a transition's arrow), no rule's name.
      if (!token.bracketed && !setting.bar && /[\u{1D400}-\u{1D7FF}]/u.test(token.text) && !/[A-Za-z]/.test(token.text)) { trace.add(RULE_NAME_LETTERS.id, page.number, token.text, at(page, line, box)); continue; }
      const shape = shapeOf(fold(token.text), token.bracketed) ?? (smallCapped(line, token) ? shapeOf(fold(token.text).toUpperCase(), token.bracketed) : null) ?? (mathCapital(token) ? "word" : null) ?? shortShape(line, token, setting);
      if (!shape) continue;
      // A hyphen before a numeral numbers a capitalised word's variants
      // (Continuous-1, Continuous-2), as it does a word in capitals or small
      // capitals (Foxtrot's err-1); after a lone letter it is a formula.
      if (shape === "hyphen" && !/[-‐‑–−:/_][^-‐‑–−:/_]*[\p{L}→⇒⇓⇛∀∃⊢⊗⊕⊸∧∨¬<∂⊤⊥⊲⊳▷◁↑↓↕★□◇⊡*]/u.test(fold(token.text)) && !/\p{Lu}\p{Ll}{2,}[-‐‑–]\d{1,2}$/u.test(token.text)
        && !((/^\p{Lu}{3,}[-‐‑–]\d{1,2}$/u.test(token.text) || smallCapped(line, token)) && /^\p{L}{3,}[-‐‑–]\d{1,2}$/u.test(token.text))) { trace.add(RULE_NAME_LETTERS.id, page.number, token.text, at(page, line, box)); continue; }
      // A name set wholly raised or lowered is a script of its line, no
      // label ("Wrh⟦ ⟧" over a bracket's end).
      const scripted = [...token.text].every((c, i) => { const ref = line.chars[token.start + [...token.text].slice(0, i).join("").length]; return /\s/u.test(c) || (ref?.run >= 0 && (line.runs[ref.run].sup || line.runs[ref.run].sub)); });
      // So is a line of its own set smaller within a larger line's span on
      // its row, off its baseline: the index of a relation the layout split
      // off (NOM under the "d" of noms-exchanges-fuel's conclusion).
      const indexing = page.lines.some((o) => o !== line && !o.furniture && o.size >= 1.25 * line.size && o.size <= 2 * line.size && level(o, line) && o.x0 < line.x0 - 1 && o.x1 > line.x1 + 1
        && Math.abs(o.baseline - line.baseline) >= 0.2 * line.size);
      if (scripted || indexing || hanging(page, line)) { trace.add(RULE_NAME_LETTERS.id, page.number, token.text, at(page, line, box)); continue; }
      // A short name set a blank apart from its row, as a label is: one
      // hard by it is a piece of the formula the layout split off ("(Γ)"
      // after a big ⨂).
      const [left, right] = labelSpan(line, token);
      if (shape === "short" && setting.category === "row" && token.side === "whole" && setting.row.some((l) => onRow(l, line) && Math.max(l.x0 - right, left - l.x1) < APART * line.size)) {
        trace.add(RULE_NAME_LETTERS.id, page.number, token.text, at(page, line, box)); continue;
      }
      // A letter in a ring drawn round it marks a step for the prose to
      // point at (Ⓐ beside a derivation's bar), no rule's name.
      if (shape === "short" && ringed(page, line)) { trace.add(RULE_NAME_LETTERS.id, page.number, token.text, at(page, line, box)); continue; }
      // A row opening with "where" goes on from the line over it
      // ("where π′ = …" under spawn's reduction).
      const over = (r: Line) => page.lines.filter((l) => !l.furniture && l.bottom <= r.top + 1 && r.top - l.bottom <= 0.5 * type.leading && l.x0 < r.x1 && l.x1 > r.x0);
      const rule = allowed(shape, token, setting.category, (token.side === "head" && setting.category === "row" && setting.side === "left" ? [{ ...line, text: line.text.slice(token.end) }, ...setting.row] : setting.row).flatMap((r) => (/^\s*where\s/.test(r.text) ? [r, ...over(r)] : [r])), setting.side);
      if (!rule) {
        if (setting.category === "margin") trace.add(RULE_HEADING.id, page.number, token.text, at(page, line, box));
        continue;
      }
      // The size of the label's own letters: a brace's piece set on its
      // line ("MSLocalConflict{") sizes nothing. A short name's signs and Greek
      // letters come from the math fonts, whatever face its paper's labels
      // take: its face is no convention.
      const size = line.runs[line.chars[token.start]?.run]?.size ?? line.size;
      const convention = `${setting.category}|${setting.side}|${token.bracketed ? "[]" : ""}|${signed(shape, line, token) ? "" : facesOf(line, token)}|${Math.round(size * 2) / 2}`;
      candidates.push({ line, page, token, shape, setting: setting as Candidate["setting"], rule, convention });
    }
  }
  // A bare word heading a row stands in a column of labels with a
  // hyphenated or spaced name heading a row on its page, set in its face
  // and size and aligned with it at either end (app, beta and invoke
  // under unw-inter-zone, all flush right). The column's strong name may
  // head its row beside its rule's bar instead, an axiom's word over a
  // rule's in one figure (app and if over c-norm and return-early,
  // Choreographing Effects' Figure 5), or two bare words beside their
  // bars. Alone it is a grammar's
  // category or a judgment's form (rule.name.row).
  const headed = (c: Candidate) => c.setting.category === "row" && c.setting.side === "left" && !c.token.bracketed;
  const inColumn = (o: Candidate) => headed(o) || (o.setting.category === "beside" && o.setting.side === "left" && !o.token.bracketed);
  const setAs = (c: Candidate) => c.convention.slice(c.convention.indexOf("|"));
  const aligned = (o: Candidate, c: Candidate) => o !== c && o.page === c.page && inColumn(o) && setAs(o) === setAs(c) && (Math.abs(o.line.x1 - c.line.x1) <= 1 || Math.abs(o.line.x0 - c.line.x0) <= 1);
  // Two bare words beside their bars in the column, set as this one is,
  // make it a column of rules' labels as well, where the paper names its
  // rules by words alone (NTConst under NTSend and NTChoice, Bottom2
  // under Compute and Commute2, Choreographing Effects' Figures 10, 14).
  const columnHead = (c: Candidate) => !(headed(c) && c.shape === "word") || candidates.some((o) => aligned(o, c) && !weak(o))
    || candidates.filter((o) => aligned(o, c) && o.setting.category === "beside" && o.setting.bar).length >= 2;
  // A bare word second on its row, a blank past a rule headed by a word
  // in such a column and set as it is, heads the row's second rule
  // (select right of com, let right of app).
  const heads = new Set(candidates.filter(columnHead));
  const seconded = (c: Candidate) => headed(c) && c.shape === "word" && [...heads].some((o) => o !== c && o.page === c.page && headed(o) && setAs(o) === setAs(c)
    && onRow(o.line, c.line) && o.line.x1 < c.line.x0);
  for (const c of candidates) if (!heads.has(c) && seconded(c)) heads.add(c);
  for (const c of candidates) if (!heads.has(c)) trace.add(RULE_NAME_ROW.id, c.page.number, `${c.token.text} alone`, at(c.page, c.line, boxAt(c.page, c.line, c.setting)));
  candidates = candidates.filter((c) => heads.has(c));
  // Conventions: how many labels the paper sets each way, and whether the
  // text cites any weak name set that way (rule.convention): a table's
  // headers and a plot's legend are set alike too, but never cited.
  // A weak label also stands where two strong ones (hyphenated, spaced,
  // symbols) are set the same way.
  // Labels over a bar, by convention: a bar-less axiom's word stands
  // only among two of them (rule.setting), and counts for nothing else.
  const overBarred = new Map<string, number>();
  for (const c of candidates) if (c.setting.category === "over" && c.setting.bar) overBarred.set(c.convention, (overBarred.get(c.convention) ?? 0) + 1);
  // So does one of three or more set alike without a bar on a page, where
  // the paper sets one so over a bar (RepeatStandby, RepeatHalt and
  // RepeatFail beside RepeatSingle's rule): a figure of axioms.
  const alikeBarless = (c: Candidate) => candidates.filter((o) => o.page === c.page && o.convention === c.convention && o.setting.category === "over" && !o.setting.bar).length;
  const barless = (c: Candidate) => weak(c) && c.setting.category === "over" && !c.setting.bar && (overBarred.get(c.convention) ?? 0) < 2
    && !((overBarred.get(c.convention) ?? 0) >= 1 && alikeBarless(c) >= 3);
  for (const c of candidates) if (barless(c)) trace.add(RULE_CONVENTION.id, c.page.number, `${c.token.text} alone`, at(c.page, c.line, boxAt(c.page, c.line, c.setting)));
  candidates = candidates.filter((c) => !barless(c));
  // A quantified row's label names a rule only beside a strong label set as
  // it is on its page (rwp-alloc among rwp-load and rwp-store, rwp-tape-alloc
  // over rwp-tape-empty); alone it names a lemma (settingOf). A label
  // ending its row mid-column is set as one ending it at the margin: a
  // figure of axioms two to a row ("(ora-⊑-refl)" at the margin among
  // "(ora-comm)" and "(ora-core-id)" ending the left column's rows).
  const ending = (c: Candidate) => c.convention.replace(/^margin\|/, "row|");
  // A camelCase word is as strong a name here ("(ConsistentMO)" among
  // "(IrreflexiveHB)" and "(CoherentRR)", their rows opening otherwise),
  // but for a conjunct of a definition ("(lockedExcl)" ending "… ∧").
  const open = (o: Candidate) => /[∧∨∗]\s*$/u.test([...o.setting.row].sort((a, b) => a.x0 - b.x0).map((l) => l.text).join(" "));
  // A column of three bracketed labels or more set alike at the margin,
  // under a heading a few leadings over it that calls what follows axioms,
  // rules or laws, is a figure of axioms whatever their rows open with
  // and however their names are cited ("(ConsistentMO1)" to
  // "(ConsistentAlloc)" closing consistentC11's definition under GPS's
  // "A.3.5 Axioms").
  const figureOf = (o: { page: Page; line: Line }) => floats.find((f) => f.kind === "figure" && f.page === o.page.number
    && ((x, y) => x >= f.x && x <= f.x + f.w && y >= f.y && y <= f.y + f.h)((o.line.x0 + o.line.x1) / 2 / o.page.width, (o.line.top + o.line.bottom) / 2 / o.page.height));
  const axiomatic = (() => {
    const found = new Set<Candidate>();
    for (const c of candidates) {
      if (found.has(c) || c.setting.category !== "margin" || !c.token.bracketed) continue;
      const column = candidates.filter((o) => o.page === c.page && o.setting.category === "margin" && o.token.bracketed && o.convention === c.convention);
      if (column.length < 3) continue;
      const top = Math.min(...column.map((o) => o.line.top));
      const [x0, x1] = [Math.min(...column.flatMap((o) => [o.line.x0, ...o.setting.row.map((l) => l.x0)])), Math.max(...column.map((o) => o.line.x1))];
      const headed = c.page.lines.some((l) => !l.furniture && l.bold && l.bottom <= top && top - l.bottom <= 4 * type.leading && l.x0 >= x0 - 2 * l.size && l.x0 < x1 && l.text.trim().length <= 60 && RULE_WORDS.test(l.text));
      // So is a column of hyphenated names inside a figure, the figure
      // setting the algebra's laws as a paper's rules ("(RA-ASSOC)" to
      // "(RA-VALID-OP)" in a higher-order ghost state paper's Fig. 3
      // "Resource algebras", COFE-EQUIV to COFE-NONEXP in its Fig. 6).
      const figured = column.every((o) => o.shape === "hyphen" && figureOf(o) !== undefined);
      if (headed || figured) for (const o of column) found.add(o);
    }
    return found;
  })();
  // A label of a figure of laws, ending its row flush with three of them
  // or more in that figure, names a law however its row reads: one that
  // defines a relation or splits in clauses is the algebra's law too
  // ("(RA-INCL)" after "a ≼ b ≜ ∃c ∈ M. b = a · c" under RA-VALID-OP,
  // CMRA-INCL likewise).
  for (const d of defining) {
    const figure = figureOf(d);
    const shape = shapeOf(fold(d.token.text), true) ?? (smallCapped(d.line, d.token) ? shapeOf(fold(d.token.text).toUpperCase(), true) : null);
    if (!figure || !d.token.bracketed || shape !== "hyphen") continue;
    const column = candidates.filter((o) => o.page === d.page && o.setting.category === "margin" && o.token.bracketed && o.shape === "hyphen" && figureOf(o) === figure
      && Math.abs(o.line.x1 - d.line.x1) <= 1 && Math.abs(o.line.size - d.line.size) <= 0.5 && faceOf(o.line, o.token) === faceOf(d.line, d.token));
    if (column.length < 3) continue;
    const c: Candidate = { ...d, shape: "hyphen", setting: { ...d.setting, category: "margin", side: "right" } as Candidate["setting"], rule: RULE_NAME_MARGIN.id, convention: column[0].convention };
    candidates.push(c);
    axiomatic.add(c);
  }
  const lemma = (c: Candidate) => Boolean(c.setting.quantified) && !axiomatic.has(c) && !candidates.some((o) => o.page === c.page && !o.setting.quantified && (!weak(o) || (camel(o.token.text) && !open(o))) && ending(o) === ending(c));
  for (const c of candidates) if (lemma(c)) trace.add(RULE_CONVENTION.id, c.page.number, `${c.token.text} alone`, at(c.page, c.line, boxAt(c.page, c.line, c.setting)));
  candidates = candidates.filter((c) => !lemma(c));
  // A bare word over a bar with a hyphenated, spaced or symbol name
  // between it and the bar heads a group of rules ("(Reduction)" over
  // R-Proj2Beta) and labels nothing (rule.heading).
  // So does a word set unlike the paper's labels over one set like them
  // ("All", italic, over allEmpty), or over a bar a name stands beside
  // ("Typing" over FT-PRIM's).
  const alike = new Map<string, number>();
  for (const c of candidates) alike.set(c.convention, (alike.get(c.convention) ?? 0) + 1);
  // The name stands hard by that bar, nothing between: one a formula
  // apart heads its own axiom (INV-ALLOC left of "𝐼 ⇛ …", INV over the bar).
  const hard = (o: Candidate, bar: Drawn) => (o.line.x0 >= bar.x + bar.w - o.line.size && o.line.x0 - bar.x - bar.w <= 2 * o.line.size)
    || (o.line.x1 <= bar.x + o.line.size && bar.x - o.line.x1 <= 2 * o.line.size);
  const heading = (c: Candidate) => weak(c) && c.setting.category === "over" && Boolean(c.setting.bar)
    && candidates.some((o) => o !== c && (!weak(o) || alike.get(o.convention)! >= Math.max(3, 3 * alike.get(c.convention)!))
      && o.setting.bar === c.setting.bar && ((o.setting.category === "over" && o.line.top > c.line.top) || (o.setting.category === "beside" && !weak(o) && hard(o, c.setting.bar!))));
  for (const c of candidates) if (heading(c)) trace.add(RULE_HEADING.id, c.page.number, `${c.token.text} heading`, at(c.page, c.line, boxAt(c.page, c.line, c.setting)));
  candidates = candidates.filter((c) => !heading(c));
  // Capitalised words over a bar name its rule only where two more labels
  // on the page, no titles, are set over their bars as they are (Angelic
  // Recursion and Switch Left among Init, Unit and Pair); over rules
  // labelled otherwise they head a group ("Well-formed Type") or a table
  // ("Prior Work") (rule.shape.title).
  const grouping = (c: Candidate) => c.shape === "title" && c.setting.category === "over"
    && candidates.filter((o) => o !== c && o.page === c.page && o.shape !== "title" && o.setting.category === "over" && Boolean(o.setting.bar) && o.convention === c.convention).length < 2;
  for (const c of candidates) if (grouping(c)) trace.add(RULE_HEADING.id, c.page.number, `${c.token.text} heading`, at(c.page, c.line, boxAt(c.page, c.line, c.setting)));
  candidates = candidates.filter((c) => !grouping(c));
  // A bracketed label ending its rule is set one way whether the rule has
  // a bar beside it, a row or the column's edge to end at: Terra's (LVAL)
  // after an axiom's row is set as (SESC) beside its bar, and the text's
  // citing SESC confirms both.
  const kind = (c: Candidate) => (c.token.bracketed && c.setting.side === "right" && ["row", "beside", "margin"].includes(c.setting.category) ? c.convention.replace(/^[^|]*/, "ending") : c.convention);
  // A word in parentheses at the margin names a rule only among hyphenated
  // names set so ("(send)" by "(relay-in)"); alone it heads a judgment's
  // form ("(Matching)" by "σ ⊲ σ1 → σ2").
  const hyphened = new Map<string, number>();
  const titling = (c: Candidate) => entitled(c.shape, c.token, c.setting.category, c.setting.row);
  for (const c of candidates) if (!weak(c) && !titling(c)) hyphened.set(c.convention, (hyphened.get(c.convention) ?? 0) + 1);
  // A camelCase word the text cites names its rule all the same
  // ("(RegRoot)" after its Hoare triple, cited as RegRoot), as does a
  // word indexed by a mathematical letter ("(Idem³ₜ)" after its
  // hyper-triple): a group's title is a plain word. A row left open by a
  // connective is a conjunct of a definition running on under it, no rule ("(lockedExcl)" after
  // "□ (∀s₁, s₂. …) ∧"); a name another label sets at its bar is that
  // rule's, cited by a proof's step ("(HavocS)" after HavocS's rule).
  // Small capitals reach the text layer in capitals throughout, a
  // camelCase name's case lost ("(SVAR)" for Terra's SVar): such words set
  // alike at the margin on one page name rules where the text cites one of
  // them ("Rule SVAR" for (SBAS), (SVAR), (TVAR) and (TAPP)), or ending
  // their rules as they do, beside bars or rows (kind). A word in
  // lower case (small capitals read so) the text calls a rule, "rule" hard
  // by it, names one too, no group's title (a table's "(seconds)" is cited
  // nowhere so) ("(affine)" after "P ∗ Q ⊢ P", cited as "the
  // weakening rule affine").
  const capital = (c: Candidate) => capitals(c.token.text) && /\p{Lu}{2}/u.test(c.token.text);
  const conjunct = (c: Candidate) => /[∧∨∗]\s*$/u.test([...c.setting.row].sort((a, b) => a.x0 - b.x0).map((l) => l.text).join(" "));
  const named = (c: Candidate) => candidates.some((o) => o !== c && Boolean(o.setting.bar) && keyOf(fold(o.token.text)) === keyOf(fold(c.token.text)));
  const cited = (c: Candidate) => citedAnywhere(flows, { name: c.token.text, shape: c.shape, bracketed: c.token.bracketed, set: c.line }, new Set(candidates.map((o) => o.line)), faceOf(c.line, c.token), type);
  const called = (c: Candidate) => flows.some((flow) => [...mentionsIn(flow.text, [{ name: c.token.text, shape: c.shape, bracketed: c.token.bracketed, set: c.line }], flow.at)].some((m) => {
    const at = flow.at[m.nameStart];
    const before = flow.text.slice(Math.max(0, m.index - NEAR), m.index);
    return at && at.line !== c.line && (RULE_JUST_BEFORE.test(before) || PREMISE_OF.test(before) || RULE_JUST_AFTER.test(flow.text.slice(m.index + m.length, m.index + m.length + NEAR)));
  }));
  // A word in capitals is set alike with a cited one at the margin on
  // its page, or anywhere in the paper at the margin as it is (COEN after
  // its principle, set as TARSKI is pages before and cited "(TARSKI)").
  const titled = (c: Candidate) => conjunct(c) || named(c)
    || !(camel(c.token.text) || indexed(c.token.text) ? cited(c) : !capitalised(c.token.text) ? called(c) : capital(c) && candidates.some((o) => (o.page === c.page || (o.setting.category === "margin" && o.convention === c.convention)) && (o.setting.category === "margin" || kind(o) !== o.convention) && kind(o) === kind(c) && capital(o) && cited(o)));
  // One set as a cited camelCase name next to it, within a few rows, is a
  // rule as that one is ("(TokSplit)" over the cited "(TokCombine)"); a
  // conjunct is none, whatever its neighbours ("(lockedLvl)" in a lock's
  // specification).
  const kin = (c: Candidate) => !conjunct(c) && candidates.some((o) => o !== c && o.page === c.page && o.convention === c.convention && o.setting.category === "margin"
    && Math.abs(o.line.top - c.line.top) <= 4 * type.leading && camel(o.token.text) && !titled(o));
  // A capitalised word or a phrase (entitled, or a capitalised word after
  // a row that steps) names its rule where the text cites it in its
  // brackets ("Refinement (Neutrality) expresses …", "the hyper-triple
  // (Idem𝑡)"), or one set as it is at the margin on its page is cited
  // ("(Left Identity)" in Fig. 3 under Fig. 2's cited "(Neutrality)"),
  // among two strong names set as it is ("(Atomicity)" by
  // "(RR-coherence)" and "(No-promises)"), or in a figure of axioms
  // ("(Coherence)" among "(ConsistentRF2)" and "(AtomicCAS)"); else it
  // titles a group ("(Kinding)").
  const plain = (c: Candidate) => titling(c) || (c.shape === "word" && capitalised(c.token.text) && !capital(c) && !camel(c.token.text));
  // In its brackets, in a line of running text: "the Kinding rules" cites
  // a group by its title, and a figure's label lines cite nothing.
  const bracketedly = (c: Candidate) => flows.some((flow) => [...mentionsIn(flow.text, [{ name: c.token.text, shape: c.shape, bracketed: true, set: c.line }], flow.at)].some((m) => {
    const at = flow.at[m.nameStart];
    return m.bracketed && at && !seen.some((o) => o.line === at.line) && amidText(at, m.nameEnd - m.nameStart, type);
  }));
  const quoted = (c: Candidate) => bracketedly(c) || candidates.some((o) => o !== c && o.page === c.page && o.setting.category === "margin" && o.convention === c.convention && plain(o) && bracketedly(o));
  // Strong names set alike count on its own page for a name after a row
  // with no step nor law (a grammar's "(Actors)" after "A = x : Σ" in a
  // paper setting (E-Send) at the margin elsewhere).
  const strongHere = (c: Candidate) => candidates.filter((o) => o.page === c.page && o.convention === c.convention && !weak(o) && !titling(o)).length;
  const tagged = (c: Candidate) => c.setting.category === "margin" && c.token.bracketed && !c.token.square && !axiomatic.has(c)
    && (titling(c) ? !quoted(c) && strongHere(c) < 2 : (hyphened.get(c.convention) ?? 0) < 2 && (plain(c) ? !quoted(c) : c.shape === "word" && titled(c) && !(camel(c.token.text) && kin(c))));
  for (const c of candidates) if (tagged(c)) trace.add(RULE_CONVENTION.id, c.page.number, `${c.token.text} alone`, at(c.page, c.line, boxAt(c.page, c.line, c.setting)));
  candidates = candidates.filter((c) => !tagged(c));
  // A lone letter or digit in brackets beside a bar names a rule only
  // among glyphs named so on its page ("(1)" by "(𝜔)" and "(𝜌)"); a run of
  // numbers alone numbers equations ("(7)" to "(9)" at a fraction's end).
  const tag = (c: Candidate) => c.token.bracketed && !mathCapital(c.token) && /^[A-Za-z\d]$/.test(notation(c.line, c.token));
  const glyphed = (c: Candidate) => candidates.some((o) => o.page === c.page && o.token.bracketed && o.setting.category === "beside" && Boolean(o.setting.bar) && !tag(o) && signed(o.shape, o.line, o.token));
  // A capital so set beside its bar names a rule where a strong label
  // set as it is stands beside a bar on its page ("(C)" under "(no-C)" in
  // a remote-memory model's Fig. 4): an item's tag is lowercase, an
  // equation's a digit.
  const lettered = (c: Candidate) => /^[A-Z]$/.test(notation(c.line, c.token)) && c.setting.category === "beside" && Boolean(c.setting.bar)
    && candidates.some((o) => o.page === c.page && !tag(o) && !weak(o) && o.setting.category === "beside" && Boolean(o.setting.bar) && o.convention === c.convention);
  const kept = (c: Candidate) => !tag(c) || glyphed(c) || lettered(c);
  for (const c of candidates) if (!kept(c)) trace.add(RULE_NAME_LETTERS.id, c.page.number, c.token.text, at(c.page, c.line, boxAt(c.page, c.line, c.setting)));
  candidates = candidates.filter(kept);
  const conventions = new Map<string, number>();
  const strong = new Map<string, number>();
  for (const c of candidates) {
    conventions.set(kind(c), (conventions.get(kind(c)) ?? 0) + 1);
    if (!weak(c)) strong.set(kind(c), (strong.get(kind(c)) ?? 0) + 1);
  }
  const labels = new Set(candidates.flatMap((c) => [c.line, ...(parents.has(c.line) ? [parents.get(c.line)!] : [])]));
  const confirmed = new Set<string>();
  // A paper that sets eight or more strong names at bars is a paper of
  // rules: a bare word at a bar of its own, in the face those
  // names are set in, stands there too (Löb, LET, Work), as do camelCase
  // words at bars set five or more alike.
  const atBar = (c: Candidate) => (c.setting.category === "beside" || c.setting.category === "over") && Boolean(c.setting.bar);
  // The face, and whether at the text's size or a figure's, whatever
  // size a figure is scaled to (Fig. 7's labels set at 6.5pt, Fig. 26's
  // at 9pt). A text italic and a math italic are one face to the reader
  // (Work among ⊕𝑅 and ∃𝑅).
  const italics = (faces: string) => [...new Set(faces.split("+").map((f) => (ITALIC.test(f) ? "italic" : f)))].sort().join("+");
  const style = (c: Candidate) => `${italics(c.convention.split("|")[3])}|${Math.abs(c.line.size - type.bodySize) <= 0.25 ? "text" : "figure"}`;
  const styles = new Map<string, number>();
  for (const c of candidates) if (!weak(c) && atBar(c)) styles.set(style(c), (styles.get(style(c)) ?? 0) + 1);
  const ruled = [...styles.values()].reduce((a, b) => a + b, 0) >= 8;
  const camelled = new Map<string, number>();
  for (const c of candidates) if (weak(c) && atBar(c) && camel(c.token.text)) camelled.set(c.convention, (camelled.get(c.convention) ?? 0) + 1);
  // A short name with a sign in it beside a bar of its own stands there
  // too, whatever its face (⊗, 1 and ! among h-cut and h-mix), where it
  // is one of a figure's labels, two more beside bars on its page on its
  // side; one of signs alone, a letter nowhere in it, where the paper
  // names two rules so or more (∀ and ∃×; ⊗, ⅋ and !). Alone, a sign
  // beside a stroke is a diagram's ("⊥" at an edge's end) or a goal's
  // mark ("?" over an open premise).
  const beside = (c: Candidate) => c.setting.category === "beside" && Boolean(c.setting.bar);
  const bare = (c: Candidate) => !/[\p{L}\d]/u.test(notation(c.line, c.token));
  const family = new Set(candidates.filter((c) => beside(c) && signed(c.shape, c.line, c.token) && bare(c)).map((c) => notation(c.line, c.token)));
  const figured = (c: Candidate) => candidates.filter((o) => o !== c && o.page === c.page && beside(o) && o.setting.side === c.setting.side).length >= 2;
  // A name that calls itself a law, a rule or an axiom by its number, two
  // or more set alike on its page, names what it labels whatever the text
  // cites ("(Law 1)" to "(Law 6)" ending a weak isolation paper's
  // entailments).
  const selfNamed = (c: Candidate) => /^(?:Law|Rule|Axiom) \d{1,2}$/u.test(c.token.text) && (c.setting.category === "margin" || c.setting.category === "row")
    && candidates.filter((o) => o.page === c.page && o.convention === c.convention && /^(?:Law|Rule|Axiom) \d{1,2}$/u.test(o.token.text)).length >= 2;
  const established = (c: Candidate) => selfNamed(c) || (atBar(c) && ((ruled && (styles.get(style(c)) ?? 0) >= 2) || (camel(c.token.text) && (camelled.get(c.convention) ?? 0) >= 5)
    || (ruled && signed(c.shape, c.line, c.token) && beside(c) && figured(c) && (!bare(c) || family.size >= 2))));
  {
    const byConvention = new Map<string, Candidate[]>();
    for (const c of candidates) if (weak(c) && !confirmed.has(kind(c))) byConvention.set(kind(c), [...(byConvention.get(kind(c)) ?? []), c]);
    for (const [convention, members] of byConvention) {
      if ((strong.get(convention) ?? 0) >= 2) { confirmed.add(convention); continue; }
      // Words set alike over their rules, two of them over premises over
      // a bar and the rest over a triple or relation each, are a figure's
      // labels (Snapshottable Stores' CREATE, REF, GET, CAPTURE, SET,
      // RESTORE); a table's headers stand right over its rule. Such a
      // label heads its rule, flush with its bar's left end ("Get" over
      // "𝑟 ∈ dom(𝜎)"); a word centred over a table's rule ("Inner" over
      // "𝐴 ⋈ 𝐵") or over a row of rules ("Union") titles them.
      const premised = (c: Candidate) => c.setting.category === "over" && Boolean(c.setting.bar) && Math.abs(c.line.x0 - c.setting.bar!.x) <= 0.5 * c.line.size
        && c.page.lines.some((l) => l !== c.line && l.top >= c.line.bottom - 1 && l.bottom <= c.setting.bar!.y + 1 && l.x0 < c.setting.bar!.x + c.setting.bar!.w && l.x1 > c.setting.bar!.x);
      if (members.length >= 3 && members.filter(premised).length >= 2) { confirmed.add(convention); continue; }
      const names = members.map((c) => ({ name: c.token.text, shape: c.shape, bracketed: c.token.bracketed, set: c.line }));
      const face = faceOf(members[0].line, members[0].token);
      if (flows.some((flow) => [...mentionsIn(flow.text, names, flow.at)].some((m) => { const at = flow.at[m.nameStart]; return at && !labels.has(at.line) && inText(at, m.nameEnd - m.nameStart, face, type); }))) confirmed.add(convention);
    }
  }
  // A weak name in brackets is one of the labels on its page set as it
  // is, by their brackets, at its size and on its side, where two of them
  // stand ("(Prim𝑔)" and "(𝛽𝜆)" among "(𝛽 Box)" and "(𝛽 Ret)", "(μ)" among
  // "(jump)" and "(lookup)"); those it joins count in turn.
  const columned = new Set<Candidate>();
  const sure = (c: Candidate) => !weak(c) || confirmed.has(kind(c)) || established(c) || columned.has(c);
  for (let grew = true; grew;) {
    grew = false;
    for (const c of candidates) {
      if (!weak(c) || !c.token.bracketed || sure(c)) continue;
      // A bar-less axiom's label ending its row stands among labels set
      // so beside their bars, in its face ("(Tvar)" after "Γ, 𝑣 : 𝜏 ⊢ 𝑣 : 𝜏"
      // among "(Tabs)", "(Tapp)" and "(Tctr)").
      const axiom = (o: Candidate) => c.setting.category === "row" && o.setting.category === "beside" && Boolean(o.setting.bar) && faceOf(o.line, o.token) === faceOf(c.line, c.token);
      const alike = candidates.filter((o) => o !== c && o.page === c.page && o.token.bracketed && (o.setting.category === c.setting.category || axiom(o)) && o.setting.side === c.setting.side
        && Math.abs(o.line.size - c.line.size) <= 0.5 && bracketFace(o.line, o.token) === bracketFace(c.line, c.token));
      // Beside bars of their own, one sure among them will do ("(1)", "(𝜔)"
      // and "(𝜌)", three axioms in a row).
      const bars = c.setting.category === "beside" && Boolean(c.setting.bar) && alike.every((o) => o.setting.bar);
      if (alike.filter(sure).length >= 2 || (bars && alike.length >= 2 && alike.some(sure))) { columned.add(c); grew = true; }
    }
  }
  const rules = new Map<string, Rule>();
  // A label at a step of a derivation cites its rule, never defines it
  // (rule.derivation); a step's label read after the rule's own setting
  // lets a stacked rule keep its place.
  const ordered = [...candidates.filter((c) => !c.setting.derived), ...candidates.filter((c) => c.setting.derived)];
  // One label stands over a bar: under a rule's label found over it, a
  // token over the same bar is a premise ("⌉A⌈" under TL-and).
  const labelled = new Map<Drawn, number>();
  const placed: Placed[] = [];
  // A token raised onto the premises' line at the bar's end, where a
  // label over the premises heads that bar, is the last premise: a side
  // condition ("atomic(e)" after SC-CInv-Acc's premise, "is_mask(𝑡₂)"
  // on Ty-mask's row), no second name for the rule. So is one level with
  // the bar where the paper sets more labels over their rules than beside
  // ("proj(𝑡)" beside wp-projᵢ's bar).
  // The label over the premises stands over that bar, however the token
  // beside it laid claim to it (wp-projᵢ left barless by "proj(𝑡)").
  const atBars = (category: Category) => candidates.filter((c) => c.setting.category === category && c.setting.bar).length;
  const overs = atBars("over") > atBars("beside");
  // Level with the bar, not under the conclusion by its end (containConcat
  // under local's conclusion stands over a rule of its own).
  // A side condition hugs the bar's end: a label an inch off heads a rule
  // of its own (OWN-OP beside OWN-ALLOC's bar).
  const aside = (c: Candidate) => c.setting.perched || (overs && Math.abs((c.line.top + c.line.bottom) / 2 - c.setting.bar!.y) <= LEVEL * c.line.size
    && c.line.x0 >= c.setting.bar!.x + c.setting.bar!.w - c.line.size && c.line.x0 - c.setting.bar!.x - c.setting.bar!.w <= 2 * c.line.size);
  for (const c of candidates) {
    if (c.setting.category !== "beside" || !c.setting.bar || !aside(c)) continue;
    for (const o of candidates) {
      if (o.page !== c.page || o.setting.category !== "over" || o.setting.bar) continue;
      const again = settingOf(o.page, o.line, o.token, type, new Set([c.line]));
      if (again.category === "over" && again.bar === c.setting.bar) o.setting = again as Candidate["setting"];
    }
  }
  // A label over its own axiom, a formula apart from the end of a bar a
  // label over the premises heads, stands beside that bar only as the
  // page sets them side by side: it heads its axiom as the labels over
  // their rules round it do, the bar left to the rule over it (INV-ALLOC
  // over "𝐼 ⇛ [𝐼]^ι" left of INV's premises; OWN-OP over "a·b ⊣⊢ …" right
  // of OWN-ALLOC's bar, its conclusion under that bar).
  for (const c of candidates) {
    const b = c.setting.bar;
    if (c.setting.category !== "beside" || !b || hard(c, b) || aside(c)) continue;
    const over = candidates.find((o) => o !== c && o.page === c.page && o.setting.category === "over" && o.setting.bar === b && o.line.x0 >= b.x - o.line.size && o.line.x1 <= b.x + b.w + o.line.size);
    if (!over) continue;
    const again = settingOf({ ...c.page, drawn: c.page.drawn.filter((d) => d !== b) }, c.line, c.token, type);
    if (again.category === "over" && !again.bar) c.setting = again as Candidate["setting"];
  }
  const overBars = new Set(candidates.filter((c) => c.setting.category === "over" && c.setting.bar).map((c) => c.setting.bar));
  for (const c of ordered) {
    if (c.setting.category === "beside" && c.setting.bar && aside(c) && overBars.has(c.setting.bar)) { trace.add(RULE_CELL.id, c.page.number, c.token.text, at(c.page, c.line, boxAt(c.page, c.line, c.setting))); continue; }
    const key = keyOf(fold(c.token.text));
    // So is a token beside the bar on its premises' row, over the bar: a
    // side condition ("atomic(e)" right of SC-CInv-Acc's premise).
    const overBar = c.setting.category === "over" || (c.setting.category === "beside" && c.setting.bar !== null && c.line.bottom <= c.setting.bar.y + 1);
    const premise = overBar && c.setting.bar && labelled.get(c.setting.bar) !== undefined && c.line.top - labelled.get(c.setting.bar)! <= 3 * type.leading
      && c.setting.bar.y - labelled.get(c.setting.bar)! <= 3.5 * type.leading;
    // So is a token raised onto the last premise's line within the bar's
    // span where a label stands over that bar (phys_atomic(e) beside inv's
    // premise "{R ∗ P} e {v. R ∗ Q(v)}").
    const raised = (b: Drawn) => c.setting.category === "beside" && c.line.x0 > b.x + c.line.size && c.line.x1 <= b.x + b.w + c.line.size && c.line.bottom <= b.y + 1
      && candidates.some((o) => o !== c && o.setting.category === "over" && o.setting.bar === b && o.line.top < c.line.top);
    if (premise || (c.setting.bar && raised(c.setting.bar))) { trace.add(RULE_CELL.id, c.page.number, c.token.text, at(c.page, c.line, boxAt(c.page, c.line, c.setting))); continue; }
    // A name defined again (a second system's Var, a rule restated in
    // related work) is a rule of its own there; a mention names the
    // definition it follows (findRuleMentions). A derivation's step
    // cites one.
    const known = rules.get(key);
    if (known && c.setting.derived) { labels.delete(c.line); trace.add(RULE_DERIVATION.id, c.page.number, c.token.text, at(c.page, c.line, boxAt(c.page, c.line, c.setting))); continue; }
    const again = known ? `${key}#${[...rules.keys()].filter((k) => k === key || k.startsWith(`${key}#`)).length}` : key;
    // A rule defined just over the bar, its conclusion standing as this
    // bar's premise, is a figure's rule stacked on another, no step
    // (S-Elem over the axiom S-ElemPartial).
    const bar = c.setting.bar;
    const stacked = bar && placed.some((p) => p.page === c.page && p.bar && p.bar !== bar && p.bar.y < bar.y - 2 && p.bar.y >= bar.y - 2.2 * type.leading
      && p.bar.x >= bar.x - type.bodySize && p.bar.x + p.bar.w <= bar.x + bar.w + type.bodySize && p.bar.w < bar.w);
    if (c.setting.derived && !stacked) {
      labels.delete(c.line); trace.add(RULE_DERIVATION.id, c.page.number, c.token.text, at(c.page, c.line, boxAt(c.page, c.line, c.setting))); continue;
    }
    const set: Held = { lines: [], strokes: [] };
    const box = boxAt(c.page, c.line, c.setting, set);
    const boxes = at(c.page, c.line, box);
    // A phrase at a bar stands only where two more labels stand at bars
    // on its page, bracketed, on its side and at its size ("(MEMORY: NEW)"
    // among "(READ-HELPER)" and "(PROMISE)", "(THREAD: READ)" among
    // "(THREAD: WRITE)" and "(MACHINE STEP)", whatever their face): cited
    // or not, one alone titles a judgment ("(Kind Elaboration)" by "⊢ 𝜅 ⇝ 𝐾").
    // Alone on its page, it stands where the paper sets two more phrases
    // so on others ("(THREAD: FULFILL UPDATE)" under Fig. 2's thread steps,
    // "(MACHINE STEP)" restated on its own page).
    const setAlike = (o: Candidate) => o !== c && o.token.bracketed && Boolean(o.setting.bar) && o.setting.category === c.setting.category && o.setting.side === c.setting.side && Math.abs(o.line.size - c.line.size) <= 0.5;
    const phrased = c.shape === "phrase" && Boolean(c.setting.bar) && candidates.filter((o) => o.page === c.page && setAlike(o)).length < 2
      && candidates.filter((o) => o.page !== c.page && o.shape === "phrase" && setAlike(o)).length < 2;
    if (phrased || (weak(c) && !established(c) && !columned.has(c) && !axiomatic.has(c) && (((conventions.get(kind(c)) ?? 0) < 2 && (strong.get(kind(c)) ?? 0) < 2) || !confirmed.has(kind(c)))
      && !citedAnywhere(flows, { name: c.token.text, shape: c.shape, bracketed: c.token.bracketed, set: c.line }, labels, faceOf(c.line, c.token), type))) {
      trace.add(RULE_CONVENTION.id, c.page.number, `${c.token.text} alone`, boxes);
      continue;
    }
    rules.set(again, {
      key: `r${rules.size}`, kind: "rule", label: printedName(c.line, c.token), caption: c.line, page: c.page.number, ...box,
      name: c.token.text, shape: c.shape, bracketed: c.token.bracketed, category: c.setting.category, labels: [c.line, ...(parents.has(c.line) ? [parents.get(c.line)!] : [])],
    });
    if (c.setting.category === "over" && c.setting.bar && !labelled.has(c.setting.bar)) labelled.set(c.setting.bar, c.line.top);
    trace.add(c.rule, c.page.number, c.token.text, boxes);
    if (weak(c)) trace.add(RULE_CONVENTION.id, c.page.number, c.token.text, boxes);
    placed.push({ rule: rules.get(again)!, page: c.page, label: c.line, bar: c.setting.bar, lines: set.lines, strokes: set.strokes, setting: c.setting });
  }
  // Each box again, kept only from the labels and bars of the rules found:
  // a token weighed and dropped (the Γ heading a conclusion) is no label.
  // A bracketed label at the margin is its row's, its name standing or
  // not: the row is no part of the next ("(GetPerms)" over GetTicket's
  // rows, uncited).
  // (A quantified row's label is weighed as a lemma's, no fence.)
  const margins = seen.filter((s) => s.setting.category === "margin" && s.token.bracketed && !s.setting.quantified);
  for (const p of placed) {
    const rest = placed.filter((o) => o.page === p.page && o !== p);
    const set: Held = { lines: [], strokes: [] };
    const fences = margins.filter((s) => s.page === p.page && s.line !== p.label).map((s) => s.line);
    Object.assign(p.rule, boxOf(p.page, p.label, p.setting, type, { lines: new Set([...rest.map((o) => o.label), ...fences]), bars: rest.flatMap((o) => (o.bar ? [o.bar] : [])) }, set));
    p.lines = set.lines; p.strokes = set.strokes;
  }
  separate(placed, type);
  for (const p of placed) trace.add(RULE_BOX.id, p.page.number, p.rule.name, [{ page: p.page.number, x: p.rule.x, y: p.rule.y, w: p.rule.w, h: p.rule.h }]);
  return rules;
}

// Rules set side by side never share ground (rule.box): a line two boxes
// took belongs to the rule whose label it is or stands level with, or
// whose row it opens (a row broken over two lines), else to the rule
// whose bar (or label) it sits nearest, each box
// is drawn again round its own lines, and two boxes that still meet — a
// wide bar reaching past a neighbour's corner, the padding round each —
// are cut apart halfway across the blank between what each holds.
interface Placed { rule: Rule; page: Page; label: Line; bar: Drawn | null; lines: Line[]; strokes: number[]; setting: Setting }
function separate(placed: Placed[], type: Type): void {
  const pages = new Map<Page, Placed[]>();
  for (const p of placed) pages.set(p.page, [...(pages.get(p.page) ?? []), p]);
  for (const [page, here] of pages) {
    if (here.length < 2) continue;
    // A line's distance from a rule: from its bar, or from its label.
    const distance = (l: Line, p: Placed) => {
      const mid = (l.top + l.bottom) / 2;
      if (p.bar) {
        const dx = Math.max(0, p.bar.x - l.x1, l.x0 - (p.bar.x + p.bar.w));
        return Math.hypot(dx, Math.max(0, Math.abs(mid - p.bar.y) - (l.bottom - l.top) / 2));
      }
      // A row's rule runs on under its label ("when …"), never over it:
      // a line over the label is the row's above.
      const d = Math.hypot(Math.max(0, p.label.x0 - l.x1, l.x0 - p.label.x1), Math.max(0, p.label.top - l.bottom, l.top - p.label.bottom));
      return l.bottom <= p.label.top + 1 ? d + page.height : d;
    };
    const owners = new Map<Line, Placed[]>();
    for (const p of here) for (const l of p.lines) owners.set(l, [...(owners.get(l) ?? []), p]);
    // Two passes: the lines a label, a brace or a broken row settles
    // first, then the rest, by the rows those went to, else by distance.
    const unsettled: [Line, Placed[]][] = [];
    for (const [l, ps] of owners) {
      if (ps.length < 2) continue;
      // A row broken over two lines, its label at the end of the second
      // set in past the first's start, owns the first (ALLOC's
      // "(σ; η[r.ref r′]) ⟶ …" over its "if l fresh, …").
      const heads = (p: Placed) => !p.bar && l.bottom <= p.label.top + 1 && p.label.top - l.bottom <= p.label.size && l.x1 < p.label.x0
        && p.lines.some((o) => o !== p.label && onRow(o, p.label)) && p.lines.every((o) => o === p.label || !onRow(o, p.label) || o.x0 >= l.x0 + 4 * p.label.size);
      // A big brace's piece reaches the layout raised off its row, its
      // depth under the baseline lost, into the row over it: it is the
      // bar-less row's whose baseline is the first at or under its own, a
      // label on its row giving the baseline (RegRoot's precondition braces
      // reaching up to AllocCustom's row).
      const onOwn = (p: Placed) => !p.bar && p.setting.side !== "over";
      const rows = STRETCHED.test(l.text) ? ps.filter((p) => onOwn(p) && p.label.baseline >= l.baseline - 1) : [];
      const braced = rows.length && ps.every(onOwn) ? rows.reduce((a, b) => (b.label.baseline < a.label.baseline ? b : a)) : undefined;
      // A line hard over a bar or hard under it, within its span, is that
      // rule's premise or conclusion, whatever bar-less label stands level
      // with it further along (T-NEW's premise "Γ, z : C, … ⊢ Tᵢ ≤ R, …"
      // level with T-CTXEMP across the figure); so is one between a label
      // over its premises and the bar (the tall brackets round T-NEW's
      // "class(C)").
      const barred = ps.find((p) => p.bar && leftOf(l, p.bar, p.label) >= p.bar.x - p.label.size && l.x1 <= p.bar.x + p.bar.w + p.label.size
        && ((l.bottom <= p.bar.y + 1 && l.bottom >= p.bar.y - 0.8 * type.leading) || (l.top >= p.bar.y - 1 && l.top <= p.bar.y + 0.8 * type.leading) || (l.top <= p.bar.y && l.bottom >= p.bar.y)
          || (p.setting.side === "over" && l.top >= p.label.bottom - 1 && l.bottom <= p.bar.y + 1)));
      // A row parted between labels along it (settingOf's fences) is the
      // label's whose row settingOf gave it: "∀𝑎. 𝑎 ⊑ 𝑎" is ora-⊑-refl's
      // at the margin, not ora-assoc's left of it.
      // So does one left open by its relation, set in past its start by a
      // size or more ("∀a, b. hb(a, b) ⟹" over Coherence's second line,
      // not ConsistentRFNA's over it).
      const opens = (p: Placed) => !p.bar && RUN_OPEN.test(relational(l).text) && l.bottom <= p.label.top + 1 && p.label.top - l.bottom <= p.label.size
        && p.lines.some((o) => o !== p.label && onRow(o, p.label)) && p.lines.every((o) => o === p.label || !onRow(o, p.label) || o.x0 >= l.x0 + p.label.size);
      const own = ps.find((p) => p.label === l) ?? (barred && ps.every((p) => p === barred || !p.bar) ? barred : undefined) ?? ps.find((p) => !p.bar && onRow(l, p.label) && p.setting.row.includes(l)) ?? ps.find((p) => !p.bar && onRow(l, p.label)) ?? braced ?? ps.find(heads) ?? ps.find(opens);
      if (!own) { unsettled.push([l, ps]); continue; }
      for (const p of ps) if (p !== own) p.lines = p.lines.filter((x) => x !== l);
    }
    const settled = (o: Line) => here.filter((p) => p.lines.includes(o)).length === 1;
    for (const [l, ps] of unsettled) {
      // A line on the row of a line only one of them holds is that one's:
      // the row broken over two lines, its label ending the second
      // ("−→ (σ, l ↦ e; η[l])" beside ALLOC's "(σ; η[r.ref r′])", under
      // RENAME's row).
      const rowed = ps.filter((p) => !p.bar && p.lines.some((o) => o !== l && o !== p.label && onRow(o, l) && settled(o)));
      const own = rowed.length === 1 ? rowed[0] : ps.reduce((a, b) => (distance(l, b) < distance(l, a) ? b : a));
      for (const p of ps) if (p !== own) p.lines = p.lines.filter((x) => x !== l);
    }
    // Each box round its own lines and bar, and what it holds (unpadded).
    const held = here.map((p) => {
      const xs = [...p.lines.flatMap((l) => [leftOf(l, p.bar, p.label), l.x1]), ...(p.bar ? [p.bar.x, p.bar.x + p.bar.w] : []), ...p.strokes];
      const ys = [...p.lines.flatMap((l) => extentOf(page, l)), ...(p.bar ? [p.bar.y] : [])];
      return { p, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    });
    const box = held.map((h) => padded(page, h.x0, h.x1, h.y0, h.y1));
    // Cut across a blank, the two edges keep a hair of it between them, no
    // shared edge (Stale1's label three points from NStale's bar).
    const apart = (gap: number) => Math.max(0, Math.min(0.5, gap / 4));
    for (let i = 0; i < held.length; i += 1) {
      for (let j = i + 1; j < held.length; j += 1) {
        const a = box[i], b = box[j];
        if (a.x0 >= b.x1 || b.x0 >= a.x1 || a.y0 >= b.y1 || b.y0 >= a.y1) continue;
        const [ha, hb] = [held[i], held[j]];
        // Cut across the axis the two hold apart on, with the wider blank;
        // where their holdings overlap both ways, across the smaller overlap.
        const gapY = Math.max(hb.y0 - ha.y1, ha.y0 - hb.y1), gapX = Math.max(hb.x0 - ha.x1, ha.x0 - hb.x1);
        const overY = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0), overX = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
        const vertical = gapY >= 0 || gapX >= 0 ? gapY >= gapX : overY <= overX;
        if (vertical) {
          const [up, down, hu, hd] = (ha.y0 + ha.y1) <= (hb.y0 + hb.y1) ? [a, b, ha, hb] : [b, a, hb, ha];
          const cut = gapY >= 0 ? (hu.y1 + hd.y0) / 2 : (Math.max(up.y0, down.y0) + Math.min(up.y1, down.y1)) / 2;
          up.y1 = Math.min(up.y1, cut - apart(gapY)); down.y0 = Math.max(down.y0, cut + apart(gapY));
        } else {
          const [lf, rt, hl, hr] = (ha.x0 + ha.x1) <= (hb.x0 + hb.x1) ? [a, b, ha, hb] : [b, a, hb, ha];
          const cut = gapX >= 0 ? (hl.x1 + hr.x0) / 2 : (Math.max(lf.x0, rt.x0) + Math.min(lf.x1, rt.x1)) / 2;
          lf.x1 = Math.min(lf.x1, cut - apart(gapX)); rt.x0 = Math.max(rt.x0, cut + apart(gapX));
        }
      }
    }
    here.forEach((p, i) => {
      const b = box[i];
      Object.assign(p.rule, { x: b.x0 / page.width, y: b.y0 / page.height, w: (b.x1 - b.x0) / page.width, h: (b.y1 - b.y0) / page.height });
    });
  }
}

/** The places in a flow of text that name a rule, as links to it (rule.mention). */
export function findRuleMentions(flow: Flow, rules: Map<string, Rule>, layout: Layout, trace: Trace): DocumentLink[] {
  const links: DocumentLink[] = [];
  if (!rules.size) return links;
  const size = (page: number): [number, number] => [layout.pages[page - 1].width, layout.pages[page - 1].height];
  const labels = new Set([...rules.values()].flatMap((r) => r.labels));
  const type = typeOf(layout);
  const all = [...rules.values()];
  // Where a rule is defined, in reading order.
  const place = (page: number, top: number) => page * 1e5 + top;
  const byName = new Map<string, Rule[]>();
  for (const r of all) byName.set(keyOf(fold(r.name)), [...byName.get(keyOf(fold(r.name))) ?? [], r]);
  for (const named of byName.values()) named.sort((a, b) => place(a.caption.page, a.caption.top) - place(b.caption.page, b.caption.top));
  for (const m of mentionsIn(flow.text, all.map((r) => ({ ...r, set: r.labels[0] })), flow.at, true)) {
    const at = flow.at[m.nameStart];
    if (!at || labels.has(at.line)) continue;
    // A name defined more than once names the last definition before it,
    // or the first where it comes before them all.
    const named = byName.get(keyOf(fold(all[m.rule].name)))!;
    const here = place(at.line.page, at.line.top);
    // Printed in a colour one of them alone is labelled in, it names that
    // one wherever it stands (Relax! sets its choreographies in blue and
    // its networks in orange, each with a (commute), and cites each in
    // its colour).
    const colour = named.length > 1 ? colourOf(at.line, at.char, at.char + (m.nameEnd - m.nameStart)) : undefined;
    const coloured = colour ? named.filter((r) => labelColour(r) === colour) : [];
    const byColour = coloured.length === 1;
    const rule = byColour ? coloured[0] : named.filter((r) => place(r.caption.page, r.caption.top) <= here).pop() ?? named[0];
    // A word only from running text, a line mostly in the text's face:
    // "[Response]" in a listing is a list type, not the law.
    if ((rule.shape === "word" || rule.shape === "title" || rule.shape === "spaced" || rule.shape === "symbol" || rule.shape === "short") && !inText(at, m.nameEnd - m.nameStart, faceOf(rule.labels[0]), type)) continue;
    if (citedAway(flow.text, m.index, m.index + m.length)) continue;
    const from = m.bracketed ? m.index : m.nameStart;
    const to = m.bracketed ? m.index + m.length : m.nameEnd;
    const boxes = boxesOf(flow, from, to, size);
    // Inside the rule's own box, the name is its label, whatever line
    // the text puts it on: no citation ("(T-∀-E𝑝)" by its rule, its
    // subscript a line of its own).
    const within = (b: (typeof boxes)[number]) => b.page === rule.page && b.x >= rule.x - 1e-3 && b.y >= rule.y - 1e-3 && b.x + b.w <= rule.x + rule.w + 1e-3 && b.y + b.h <= rule.y + rule.h + 1e-3;
    if (boxes.length && boxes.every(within)) continue;
    for (const box of boxes) links.push({ float: rule.key, label: flow.text.slice(from, to), ...box, ...(byColour ? { byColour } : {}) });
    trace.add(RULE_MENTION.id, boxes[0]?.page ?? 0, m.printed, boxes);
  }
  return links;
}


