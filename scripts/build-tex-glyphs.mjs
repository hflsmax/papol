// Builds shared/texGlyphs.js: what the glyphs of TeX's own fonts spell, for
// the ones pdf.js cannot name (shared/texText.js says why).
//
//   node scripts/build-tex-glyphs.mjs <texmf-dist> [pdf.worker.mjs]
//
// <texmf-dist> is a TeX Live tree: Ubuntu's texlive-base, texlive-science
// and texlive-fonts-recommended unpacked (`apt-get download`, `dpkg -x`)
// have every file read here. Nothing of TeX Live is kept in the repository
// but the table this writes. Read from it:
//
//   tex/generic/pdftex/glyphtounicode.tex   glyph name -> Unicode (pdfTeX's)
//   fonts/afm/public/{amsfonts,stmaryrd,rsfs,wasy-type1,txfonts,pxfonts}
//                                           code -> glyph name, each font
//   fonts/afm/public/{newtx,newpx,kpfonts,fourier,libertinust1math,txfontsb,
//                     bbold-type1,bboldx,dsserif}
//                                           the same, from texlive-fonts-extra
//
// A glyph name pdf.js already knows (the Adobe Glyph List in its worker) is
// left out: pdf.js spells those itself.
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const [texmf, workerPath = fileURLToPath(new URL('../viewer/node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs', import.meta.url))] = process.argv.slice(2);
if (!texmf) {
  console.error('usage: node scripts/build-tex-glyphs.mjs <texmf-dist> [pdf.worker.mjs]');
  process.exit(2);
}

// pdf.js's own glyph names: the `t.name = 0x…;` lines of its two tables.
const worker = await readFile(workerPath, 'utf8');
const known = new Map();
for (const table of ['getGlyphsUnicode', 'getDingbatsGlyphsUnicode']) {
  const from = worker.indexOf(`const ${table} = getLookupTableFactory(function (t) {`);
  if (from < 0) throw new Error(`${table} is not in ${workerPath}`);
  const body = worker.slice(from, worker.indexOf('\n});', from));
  for (const [, plain, quoted, code] of body.matchAll(/^\s*t(?:\.([A-Za-z0-9_]+)|\["([^"]+)"\]) = 0x([0-9a-fA-F]+);/gm)) {
    known.set(plain ?? quoted, parseInt(code, 16));
  }
}
if (known.size < 4000) throw new Error(`only ${known.size} glyph names read from pdf.js`);

// pdfTeX's table. `tfm:cmsy10/heart` is one font's own reading of a name.
const spelled = new Map();
const source = await readFile(join(texmf, 'tex/generic/pdftex/glyphtounicode.tex'), 'utf8');
for (const [, name, codes] of source.matchAll(/^\\pdfglyphtounicode\{([^}]+)\}\{([0-9A-Fa-f ]+)\}/gm)) {
  spelled.set(name, String.fromCodePoint(...codes.trim().split(/\s+/).map((code) => parseInt(code, 16))));
}

// A family is its fonts at every size: cmsy10, cmsy7 and cmsy5 are "cmsy".
const familyOf = (font) => font.toLowerCase().replace(/\d+$/, '');

// Where pdfTeX's table is silent, or gives a code point no reader's font
// has (Adobe's private use area), and the glyph is one a reader copies.
// St Mary's Road's are as unicode-math names the same symbols.
const OURS = {
  // Computer Modern's "maps to" is its arrow with this bar set before it.
  mapsto: '\u21A6', mapstochar: '\u21A6',
  // pdfTeX's entry for this one is a mistyped surrogate.
  Digamma: '\u03DC',
  // The pieces big brackets are built from, as Unicode has them.
  parenlefttp: '\u239B', parenleftex: '\u239C', parenleftbt: '\u239D',
  parenrighttp: '\u239E', parenrightex: '\u239F', parenrightbt: '\u23A0',
  bracketlefttp: '\u23A1', bracketleftex: '\u23A2', bracketleftbt: '\u23A3',
  bracketrighttp: '\u23A4', bracketrightex: '\u23A5', bracketrightbt: '\u23A6',
  bracelefttp: '\u23A7', braceleftmid: '\u23A8', braceleftbt: '\u23A9', braceex: '\u23AA',
  bracerighttp: '\u23AB', bracerightmid: '\u23AC', bracerightbt: '\u23AD',
  // stmaryrd
  shortleftarrow: '\u2190', shortrightarrow: '\u2192', shortuparrow: '\u2191', shortdownarrow: '\u2193',
  varcurlyvee: '\u22CE', varcurlywedge: '\u22CF', sslash: '\u2AFD', bbslash: '\u244A',
  varotimes: '\u2297', varoast: '\u229B', varobar: '\u29B6', varodot: '\u2299', varoslash: '\u2298',
  varobslash: '\u29B8', varocircle: '\u229A', varoplus: '\u2295', varominus: '\u2296',
  boxast: '\u29C6', boxbar: '\u25EB', boxdot: '\u22A1', boxslash: '\u29C4', boxbslash: '\u29C5',
  boxcircle: '\u29C7', boxbox: '\u29C8', boxempty: '\u25A1', lightning: '\u21AF', fatsemi: '\u2A1F',
  lbag: '\u27C5', rbag: '\u27C6', Lbag: '\u27C5', Rbag: '\u27C6', varbigcirc: '\u25EF',
  leftslice: '\u2AA6', rightslice: '\u2AA7', varolessthan: '\u29C0', varogreaterthan: '\u29C1',
  talloblong: '\u2AFE', interleave: '\u2AF4', obar: '\u233D', obslash: '\u29B8',
  olessthan: '\u29C0', ogreaterthan: '\u29C1', subsetplus: '\u2ABF', supsetplus: '\u2AC0',
  llbracket: '\u27E6', rrbracket: '\u27E7', llparenthesis: '\u2987', rrparenthesis: '\u2988',
  bindnasrepma: '\u214B', arrownot: '\u0338', Arrownot: '\u0338',
  leftrightarrowtriangle: '\u21FF', leftarrowtriangle: '\u21FD', rightarrowtriangle: '\u21FE',
  bigtriangledown: '\u25BD', bigtriangleup: '\u25B3', bigcurlyvee: '\u22CE', bigcurlywedge: '\u22CF',
  bigsqcap: '\u2A05', bigbox: '\u25A1', bigparallel: '\u2225', biginterleave: '\u2AFC',
  largellbracket: '\u27E6', Largellbracket: '\u27E6', LARGEllbracket: '\u27E6', hugellbracket: '\u27E6',
  largerrbracket: '\u27E7', Largerrbracket: '\u27E7', LARGErrbracket: '\u27E7', hugerrbracket: '\u27E7',
  // txfonts' and pxfonts' own
  Colonequal: '\u2A74', colonequal: '\u2254', equalcolon: '\u2255',
  dblbracketleftbig: '\u27E6', dblbracketleftBig: '\u27E6', dblbracketleftbigg: '\u27E6', dblbracketleftBigg: '\u27E6',
  dblbracketrightbig: '\u27E7', dblbracketrightBig: '\u27E7', dblbracketrightbigg: '\u27E7', dblbracketrightBigg: '\u27E7',
};
// A glyph pdf.js does name, spelled another way in TeX's own fonts: the
// grave accent comes out as the keyboard's backtick, which texText.js could
// not tell from one typed in a listing.
const IN_TEX_FONTS = { grave: '\u02CB' };
// Blackboard bold, in the fonts whose capitals are nothing else. Only the
// letters Unicode has outside its astral planes: the others would change
// the length of a line of text (texText.js keeps it).
const BLACKBOARD = { C: '\u2102', H: '\u210D', N: '\u2115', P: '\u2119', Q: '\u211A', R: '\u211D', Z: '\u2124' };
const BLACKBOARD_FAMILIES = new Set(['msbm', 'txsyb', 'pxsyb', 'txbsyb', 'pxbsyb']);
// Fonts with no metrics in the tree read here, laid out as ASCII.
const BLACKBOARD_ASCII = ['bbm', 'bbmbx', 'bbmss', 'bbold', 'dsrom', 'dsss'];
const PRIVATE = /[\uE000-\uF8FF]/;
const privately = (name) => { const code = known.get(name); return code >= 0xE000 && code <= 0xF8FF; };
const understood = (name) => known.has(name) && !privately(name);
// The AMS symbols' open triangles are the relations ("normal subgroup of"),
// where Computer Modern's of the same name are the operators.
const RELATIONS = { triangleleft: '\u22B2', triangleright: '\u22B3' };
const RELATION_FAMILIES = new Set(['msam', 'txsya', 'pxsya', 'txbsya', 'pxbsya']);
// A name with a variant's suffix ("logicalortext.1", "emptyset.alt2",
// "parenlefttpA"), or a code point's ("uni21A6.endl"), is its plain name's
// glyph at another size or cut. pdf.js knows neither.
const plain = (name) => {
  const base = name.split('.')[0].replace(/^((?:paren|bracket|brace)(?:left|right)(?:tp|ex|bt|mid))A$/, '$1');
  return base && base !== name ? base : null;
};
const byName = (font, name) => OURS[name] ?? spelled.get(`tfm:${font}/${name}`) ?? spelled.get(name);
const spelling = (font, name) => {
  const family = familyOf(font);
  if (BLACKBOARD_FAMILIES.has(family) && BLACKBOARD[name]) return BLACKBOARD[name];
  if (RELATION_FAMILIES.has(family) && RELATIONS[name]) return RELATIONS[name];
  if (font && IN_TEX_FONTS[name]) return IN_TEX_FONTS[name];
  if (understood(name)) return undefined;
  let text = byName(font, name);
  const base = text ? null : plain(name);
  if (base) {
    const code = /^(?:uni|u)([0-9A-F]{4,6})$/.exec(base)?.[1];
    text = code ? String.fromCodePoint(parseInt(code, 16))
      : byName(font, base) ?? (understood(base) ? String.fromCodePoint(known.get(base)) : undefined);
  }
  return text && !PRIVATE.test(text) ? text : undefined;
};

// Each folder of metrics, and for the two that hold text faces as well,
// which of its fonts are the mathematics.
const MATH_OF_NEWTX = /^(?:LibertineMath|NewTX|NewPX|r[tp]x|stx|tx|px|ntx(?!sups)|npx(?!sups))/;
const DIRS = [['amsfonts/cm'], ['amsfonts/cmextra'], ['amsfonts/euler'], ['amsfonts/latxfont'], ['amsfonts/symbols'],
  ['stmaryrd'], ['rsfs'], ['wasy-type1'], ['txfonts'], ['pxfonts'], ['txfontsb'],
  ['newtx', MATH_OF_NEWTX], ['newpx', MATH_OF_NEWTX], ['kpfonts'], ['fourier'], ['libertinust1math'],
  ['bbold-type1'], ['bboldx'], ['dsserif']];
const families = new Map();
const names = new Map();
const disagreed = [];
for (const [dir, only] of DIRS) {
  const folder = join(texmf, 'fonts/afm/public', dir);
  let files;
  try {
    files = (await readdir(folder)).filter((name) => name.endsWith('.afm') && (!only || only.test(name))).sort();
  } catch {
    // texlive-fonts-extra's folders: the table is built without them, and says so.
    console.warn(`no ${folder}: its fonts are left out`);
    continue;
  }
  for (const file of files) {
    const font = basename(file, '.afm');
    const afm = await readFile(join(folder, file), 'latin1');
    // A font is known in a PDF by its own name, which is not always its file's.
    const own = /^FontName (\S+)/m.exec(afm)?.[1];
    const table = new Map();
    for (const [, code, name] of afm.matchAll(/^C (\d+) ;.*? N ([^ ;]+) ;/gm)) {
      const text = spelling(font, name);
      if (!text) continue;
      const anywhere = spelling('', name);
      if (anywhere) names.set(name, anywhere);
      table.set(Number(code), text);
    }
    for (const family of new Set([familyOf(font), ...(own ? [familyOf(own)] : [])])) {
      const kept = families.get(family) ?? new Map();
      families.set(family, kept);
      for (const [at, text] of table) {
        if (kept.has(at) && kept.get(at) !== text) disagreed.push(`${font} ${at}`);
        else kept.set(at, text);
      }
    }
  }
}
// LaTeX's own symbols, whose metrics name no glyph ("a50"): the codes its
// kernel gives \lhd, \mho, \Join, \Box, \Diamond, \leadsto and the two squares.
const LASY = { 1: '\u22B2', 2: '\u22B4', 3: '\u22B3', 4: '\u22B5', 48: '\u2127', 49: '\u22C8', 50: '\u25A1', 51: '\u25C7', 59: '\u21DD', 60: '\u228F', 61: '\u2290' };
for (const family of ['lasy', 'lasyb']) {
  families.set(family, new Map(Object.entries(LASY).flatMap(([code, text]) => [
    [Number(code), text],
    // The same glyphs again above 160, as the AMS fonts repeat their first rows.
    ...(Number(code) < 10 ? [[Number(code) + 161, text]] : []),
  ])));
}
for (const family of BLACKBOARD_ASCII) {
  families.set(family, new Map(Object.entries(BLACKBOARD).map(([letter, text]) => [letter.charCodeAt(0), text])));
}
if (disagreed.length) console.warn(`sizes of one family disagree, first kept:\n  ${disagreed.join('\n  ')}`);

const quoted = (text) => JSON.stringify(text).replace(/[\u007f-￿]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
const lines = [
  '// Written by scripts/build-tex-glyphs.mjs from TeX Live\'s font metrics and',
  '// pdfTeX\'s glyphtounicode.tex: do not edit by hand. What it is for is in',
  '// texText.js.',
  '',
  '// A TeX font family\'s codes, each with what its glyph spells, for the',
  '// glyphs pdf.js has no name for. A family is its fonts at every size.',
  'export const TEX_FONT_CODES = Object.freeze({',
];
// Many families share one layout (a bold and its regular, pxfonts and
// txfonts): each layout is written once.
const layouts = new Map();
const rows = [];
for (const [family, table] of [...families].sort(([a], [b]) => (a < b ? -1 : 1))) {
  if (!table.size) continue;
  const entries = [...table].sort(([a], [b]) => a - b).map(([code, text]) => `${code}: ${quoted(text)}`).join(', ');
  if (!layouts.has(entries)) layouts.set(entries, []);
  layouts.get(entries).push(family);
  rows.push([family, entries]);
}
const shared = new Map();
for (const [entries, among] of layouts) {
  if (among.length < 2) continue;
  shared.set(entries, `L${shared.size}`);
  lines.splice(lines.length - 1, 0, `const ${shared.get(entries)} = Object.freeze({ ${entries} });`);
}
for (const [family, entries] of rows) {
  const key = /^[a-z_$][\w$]*$/i.test(family) ? family : quoted(family);
  lines.push(`  ${key}: ${shared.get(entries) ?? `Object.freeze({ ${entries} })`},`);
}
lines.push('});', '', '// The same glyphs by name, for a font that names its own in its encoding.', 'export const TEX_GLYPH_NAMES = Object.freeze({');
for (const [name, text] of [...names].sort(([a], [b]) => (a < b ? -1 : 1))) lines.push(`  ${/^[A-Za-z_$][\w$]*$/.test(name) ? name : quoted(name)}: ${quoted(text)},`);
lines.push('});', '');
const out = fileURLToPath(new URL('../shared/texGlyphs.js', import.meta.url));
await writeFile(out, lines.join('\n'));
console.log(`${out}: ${families.size} families, ${names.size} glyph names`);
