import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  holdTexAccents, inTexFace, joinTexAccents, joinTexMarks, respelled, texFace, texFamily, texMath, texProse, texSpelling, texTextContent,
  withTexText,
} from '../../shared/texText.js';

// pdf.js's reading of a font with no map to Unicode: each code as the
// letter an ordinary font has there, but for the glyphs it can name.
const font = (name, known = {}, extra = {}) => ({
  name,
  toUnicode: { _map: Array.from({ length: 256 }, (_, code) => known[code] ?? String.fromCharCode(code)) },
  ...extra,
});

test('a subset of a TeX font at any size is its family', () => {
  assert.equal(texFamily('LXTSUB+CMSY10'), 'cmsy');
  assert.equal(texFamily('CMSY7'), 'cmsy');
  assert.equal(texFamily('LJPVOZ+stmary10'), 'stmary');
  assert.equal(texFamily('txsy'), 'txsy');
  // A tag written as two made-up words.
  assert.equal(texFamily('DbfmwgRlpglcCMMI10'), 'cmmi');
  assert.equal(texFamily('ABCDEF+Times-Roman'), null);
  assert.equal(texFamily('Helvetica'), null);
  assert.equal(texFamily(undefined), null);
});

test('the symbols pdf.js reads as letters are spelled as printed', () => {
  // "⊔ r2 ≤ ⊓ r1" copied as "t r2 ≤ u r1": the cup and cap sit where an
  // ordinary font has t and u. pdf.js names ≤ itself.
  const cmsy = texSpelling(font('LXTSUB+CMSY10', { 20: '≤' }));
  assert.equal(respelled('t', cmsy), '⊔');
  assert.equal(respelled('≤ u', cmsy), '≤ ⊓');
  assert.equal(respelled('`', cmsy), '⊢');
  assert.equal(respelled('>', cmsy), '⊤');
  assert.equal(respelled('bxc', cmsy), '⌊x⌋');
  assert.equal(respelled('`', texSpelling(font('XBLYCJ+CMMI10'))), 'ℓ');
  assert.equal(respelled('JK', texSpelling(font('LJPVOZ+stmary10'))), '⟦⟧');
  assert.equal(respelled('R', texSpelling(font('LGFXAE+MSBM10'))), 'ℝ');
});

test('a line of text keeps its length', () => {
  for (const name of ['CMSY10', 'CMMI10', 'CMEX10', 'MSAM10', 'MSBM10', 'stmary10', 'CMR10', 'CMTT10', 'txsy', 'pxsyb']) {
    for (const [gives, as] of texSpelling(font(name)) ?? []) {
      assert.equal(gives.length, 1, `${name} ${JSON.stringify(gives)}`);
      assert.equal(as.length, 1, `${name} ${JSON.stringify(as)}`);
    }
  }
});

test('a font that is not TeX\'s is read as pdf.js reads it', () => {
  assert.equal(texSpelling(font('ABCDEF+Times-Roman')), null);
  assert.equal(texSpelling({ name: 'CMSY10' }), null);
  assert.equal(texSpelling(null), null);
  assert.equal(respelled('t r2', null), 't r2');
});

test('a font with its own map to Unicode is left as it reads', () => {
  const mapped = font('CMSY10', { 116: '⊔', 117: '⊓', 96: '⊢', 62: '⊤', 98: '⌊', 99: '⌋', 54: '̸', 55: '↦' });
  const spelling = texSpelling(mapped);
  for (const text of ['⊔', '⊓', 't', 'u']) assert.equal(respelled(text, spelling), text);
});

test('a glyph is read by its name where the font names its own', () => {
  // dvips sets Computer Modern under names in an encoding of its own, at
  // any code it likes.
  const differences = [];
  differences[1] = 'unionsq';
  differences[2] = 'llbracket';
  differences[3] = 'a';
  const named = texSpelling(font('F31', {}, { differences }));
  assert.equal(respelled('\u0001\u0002\u0003', named), '⊔⟦\u0003');
  // And a name wins over the family's layout: this "t" is a t.
  const moved = [];
  moved[116] = 't';
  assert.equal(respelled('t', texSpelling(font('CMSY10', {}, { differences: moved }))), 't');
});

test('one character that two glyphs give is left alone', () => {
  // pdf.js gives "t" for the cup (which it cannot name) and for a code this
  // font says is a t.
  const differences = [];
  differences[200] = 't';
  const both = font('CMSY10', { 200: 't' }, { differences });
  assert.equal(respelled('t', texSpelling(both)), 't');
  assert.equal(respelled('u', texSpelling(both)), '⊓');
});

test('the two-glyph signs are joined', () => {
  assert.equal(joinTexMarks('m ↦ → v'), 'm ↦ v');
  assert.equal(joinTexMarks('m ↦→ v'), 'm ↦ v');
  assert.equal(joinTexMarks('f ↦−→ g'), 'f ⟼ g');
  assert.equal(joinTexMarks('a̸ = b'), 'a ≠ b');
  assert.equal(joinTexMarks('m ̸∈ S'), 'm ∉ S');
  assert.equal(joinTexMarks('m /∈ S'), 'm ∉ S');
  assert.equal(joinTexMarks('x ̸⊑ y'), 'x ⋢ y');
  // A sign with no struck form keeps its slash; text without any is untouched.
  assert.equal(joinTexMarks('a ̸b'), 'a ̸b');
  assert.equal(joinTexMarks('and/or x ∈ S → y'), 'and/or x ∈ S → y');
  assert.equal(joinTexMarks(''), '');
});

test('an accent is joined to the letter after it, in text from a TeX font', () => {
  const tex = (...pieces) => joinTexAccents(pieces.map(holdTexAccents).join(''));
  assert.equal(tex('Poincar´', 'e'), 'Poincaré');
  assert.equal(tex('Erd˝', 'os'), 'Erdős');
  assert.equal(tex('Sch¨', 'olkopf'), 'Schölkopf');
  assert.equal(tex('Fran¸', 'cois'), 'François');
  assert.equal(tex('na¨', 'ıve'), 'naïve');
  assert.equal(tex('Jiˇ', 'r´', 'ı ', 'ˇ', 'Cech'), 'Jiří Čech');
  assert.equal(tex('voilˋ', 'a'), 'voilà');
  // One with nothing to sit on is given back as printed.
  assert.equal(tex('´ '), '´ ');
  // Text from any other font is never held, so never joined.
  assert.equal(joinTexAccents('it´s'), 'it´s');
});

test('a font of one face has its letters written in that face', () => {
  assert.equal(texFace('LGFXAE+MSBM10'), 'bb');
  assert.equal(texFace('BBM10'), 'bb-all');
  assert.equal(texFace('HLJNOO+EUFM10'), 'frak');
  assert.equal(texFace('EUFB7'), 'frak-bold');
  assert.equal(texFace('CMSY10'), null);
  assert.equal(texFace('Times-Roman'), null);
  assert.equal(inTexFace('E[X] ∈ R', 'bb'), '𝔼[𝕏] ∈ ℝ');
  // The AMS font's small letters and digits are other symbols; the one is the indicator's.
  assert.equal(inTexFace('k 1 2', 'bb'), 'k 𝟙 2');
  assert.equal(inTexFace('k 1 2', 'bb-all'), '𝕜 𝟙 𝟚');
  assert.equal(inTexFace('g ⊆ S, H', 'frak'), '𝔤 ⊆ 𝔖, ℌ');
  assert.equal(inTexFace('gS', 'frak-bold'), '𝖌𝕾');
  assert.equal(inTexFace('E', null), 'E');
});

test('TeX\'s mathematics fonts are told from its text fonts', () => {
  for (const name of ['XBLYCJ+CMMI10', 'CMSY7', 'CMEX10', 'MSAM10', 'MSBM10', 'stmary8', 'EUFM10', 'txsy', 'rtxmi',
    'LJGGFH+txsys', 'TYKUBL+txexs', 'UZJQXT+txmiaX', 'ZMKHJD+NewTXMI', 'CBDSMJ+LibertineMathMI7', 'LMMathItalic10-Regular',
    'STIXTwoMath-Regular', 'CambriaMath']) assert.equal(texMath(name), true, name);
  for (const name of ['CMR10', 'CMTT10', 'CMBX12', 'Times-Roman', 'LinLibertineT', 'txtt', undefined]) assert.equal(texMath(name), false, String(name));
});

test('a page of a paper with no map to Unicode reads as it is printed', async () => {
  const data = new Uint8Array(await readFile(new URL('../scripts/fixtures/tex-symbols.pdf', import.meta.url)));
  const task = getDocument({ data, verbosity: 0, fontExtraProperties: true });
  const doc = await task.promise;
  try {
    const page = await doc.getPage(1);
    const raw = await page.getTextContent();
    const line = (content, joined = false) => content.items
      .map((item) => (joined && item.tex ? holdTexAccents(item.str) : item.str) + (item.hasEOL ? '\n' : '')).join('');
    // Before the page is drawn its fonts are not known: pdf.js's reading.
    assert.equal(texTextContent(raw, page), raw);
    assert.match(line(raw), /when tr2 ≤ ur1 holds/);
    assert.match(line(raw), /We write JeK and bxc for x ∈ R\./);

    await page.getOperatorList();
    const read = texTextContent(raw, page);
    assert.equal(read.items.length, raw.items.length);
    read.items.forEach((item, i) => assert.equal(item.str?.length, raw.items[i].str?.length));
    const text = joinTexMarks(joinTexAccents(line(read, true)));
    assert.match(text, /when ⊔r2 ≤ ⊓r1 holds/);
    assert.match(text, /m ↦ v and m ∉ S and a ≠ b\./);
    assert.match(text, /Γ ⊢ e : ⊤ at level ℓ\./);
    assert.match(text, /We write ⟦e⟧ and ⌊x⌋ for x ∈ ℝ\./);
    assert.match(text, /Henri Poincaré, Paul Erdős, Bernhard Schölkopf, François Pottier\./);
    assert.match(text, /A naïve café/);
    assert.match(text, /Jiří Čech/);
    // Which items are mathematics, and which a face of their own.
    const marked = (str) => read.items.find((item) => item.str === str);
    assert.equal(marked('ℝ').tex, 'math');
    assert.equal(marked('ℝ').face, 'bb');
    assert.equal(marked('E').face, 'bb');
    assert.equal(marked('g').face, 'frak');
    assert.equal(read.items.find((item) => item.str.startsWith('Henri')).tex, 'text');

    // Search reads the same text, a page at a time.
    const searched = await (await withTexText(doc).getPage(1)).getTextContent({ disableNormalization: true });
    assert.match(line(searched), /when ⊔r2 ≤ ⊓r1 holds/);
  } finally {
    await task.destroy();
  }
});

test('the other text fonts of TeX\'s papers are known', () => {
  for (const name of ['AECCXO+NimbusRomNo9L-Regu', 'JdmdgyNpsbffNimbusRomNo9L-Medi', 'URWPalladioL-Roma', 'SFRM1000', 'TeXGyreTermes-Regular']) {
    assert.equal(texProse(name), true, name);
  }
  for (const name of ['Arial', 'Times-Roman', 'ABCDEF+Calibri', 'LinLibertineT', 'CMMI10']) assert.equal(texProse(name), false, name);
});
