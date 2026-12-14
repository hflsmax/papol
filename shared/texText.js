// The words of a paper set in TeX's own fonts, spelled as they are printed.
//
// A PDF's text is codes in a font, and what a code spells is said by the
// font's map to Unicode. Papers from TeX before about 2010, and many since,
// carry no such map for Computer Modern and the AMS symbols, so a reader
// goes by the names of the glyphs. pdf.js knows Adobe's names; for a glyph
// it has no name for it gives the letter that sits at that code in an
// ordinary font. Copying "⊔ r₂ ≤ ⊓ r₁" gave "t r2 ≤ u r1", a turnstile came
// out as a backtick, "⟦e⟧" as "JeK", and searching for "t" stopped on every
// square cup.
//
// This spells those glyphs: by name where the font names its own (an
// encoding with differences), and by the font's layout where it does not
// (texGlyphs.js, built from TeX Live's metrics, has both).
//
// Every correction here is one character for one, so that a line of text
// keeps its length: search counts characters into each line to find its
// match (pdfSearch.js), and a page's text is read more than once, before and
// after its fonts are known. What takes more than that — a slash struck
// through the sign after it, an accent set before its letter — is joined
// when the words are taken off the page (joinTexAccents and joinTexMarks,
// below).

import { TEX_FONT_CODES, TEX_GLYPH_NAMES } from './texGlyphs.js';

/**
 * The TeX family a PDF font belongs to, as texGlyphs.js names it, or null:
 * "LXTSUB+CMSY10" is cmsy, as is "CMSY7". The six letters are a subset's tag.
 */
export function texFamily(fontName) {
  if (typeof fontName !== 'string') return null;
  const name = fontName.replace(/^[A-Z]{6}\+/, '').toLowerCase();
  const sized = /^([a-z]+[a-z0-9]*?)\d*(?:[-_~.].*)?$/.exec(name)?.[1];
  for (const family of [name, sized]) {
    if (family && Object.hasOwn(TEX_FONT_CODES, family)) return family;
  }
  return null;
}

const single = (text) => typeof text === 'string' && text.length === 1;

const kept = new WeakMap();

/**
 * What to read for each character pdf.js gives from this font: a Map from
 * the character it gives to the one printed, or null where it reads the
 * font rightly. `font` is pdf.js's own (a page's commonObjs), from a
 * document opened with fontExtraProperties, which is what hands over the
 * font's encoding.
 */
export function texSpelling(font) {
  if (!font || typeof font !== 'object') return null;
  if (kept.has(font)) return kept.get(font);
  const spelling = read(font);
  kept.set(font, spelling);
  return spelling;
}

function read(font) {
  const given = font.toUnicode?._map ?? font.toUnicode;
  if (!given || typeof given !== 'object' || font.isType3Font || font.composite) return null;
  const family = texFamily(font.name);
  const codes = family ? TEX_FONT_CODES[family] : null;
  const names = font.differences;
  // What each code is printed as, where this knows better than pdf.js.
  const printed = (code) => {
    const name = names?.[code];
    if (name) {
      if (Object.hasOwn(TEX_GLYPH_NAMES, name)) return TEX_GLYPH_NAMES[name];
      // The grave accent, which pdf.js gives as a backtick (see joinTexMarks).
      return family && name === 'grave' ? 'ˋ' : undefined;
    }
    return codes?.[code];
  };
  // One character can be what pdf.js gives for two codes. Where they are
  // printed differently there is no telling which was meant, and the
  // character is left alone.
  const read = new Map();
  for (let code = 0; code < 256; code += 1) {
    const gives = given[code] ?? String.fromCharCode(code);
    if (!single(gives)) continue;
    const prints = printed(code);
    const as = single(prints) ? prints : gives;
    if (!read.has(gives)) read.set(gives, as);
    else if (read.get(gives) !== as) read.set(gives, null);
  }
  const spelling = new Map();
  for (const [gives, as] of read) if (as && as !== gives) spelling.set(gives, as);
  return spelling.size ? spelling : null;
}

/** A run of text from one font, each character as it is printed. */
export function respelled(text, spelling) {
  if (!spelling || !text) return text;
  let out = '';
  let changed = false;
  for (let i = 0; i < text.length; i += 1) {
    const as = spelling.get(text[i]);
    if (as) changed = true;
    out += as ?? text[i];
  }
  return changed ? out : text;
}

/**
 * A page's text (pdf.js's getTextContent) with TeX's glyphs spelled as
 * printed. The items are the same in number, order and length; one that is
 * changed is a copy marked `tex` and `respelled`, and any other from a TeX
 * font a copy marked `tex`, for whoever joins its accents later. Fonts the page has not been drawn with yet are not
 * known, and their text is given as pdf.js read it.
 */
export function texTextContent(content, page) {
  const items = content?.items;
  if (!Array.isArray(items) || !page?.commonObjs) return content;
  const fonts = new Map();
  const fontOf = (id) => {
    if (!fonts.has(id)) {
      let font = null;
      try {
        if (page.commonObjs.has(id)) font = page.commonObjs.get(id);
      } catch { font = null; }
      fonts.set(id, font ? { spelling: texSpelling(font), tex: Boolean(texFamily(font.name)) } : null);
    }
    return fonts.get(id);
  };
  let changed = false;
  const read = items.map((item) => {
    if (typeof item?.str !== 'string' || !item.str || !item.fontName) return item;
    const font = fontOf(item.fontName);
    if (!font || (!font.spelling && !font.tex)) return item;
    changed = true;
    const str = respelled(item.str, font.spelling);
    return { ...item, str, tex: true, ...(str === item.str ? {} : { respelled: true }) };
  });
  return changed ? { ...content, items: read } : content;
}

/**
 * The document as search is to read it: every page's text spelled as above.
 * Only what pdf.js's find controller and pdfSearch.js ask of a document is
 * here (as ocrText.js's withOcrText, which this may wrap).
 */
export function withTexText(doc) {
  return {
    numPages: doc.numPages,
    async getPage(number) {
      const page = await doc.getPage(number);
      if (!page?.commonObjs) return page;
      return {
        view: page.view,
        getTextContent: async (options) => texTextContent(await page.getTextContent(options), page),
      };
    },
  };
}

// An accent TeX sets on its own, before the letter it belongs over, each
// with the mark Unicode joins to a letter. Only the forms no keyboard
// types: a backtick or a caret before a letter is a listing's.
const ACCENTS = ['ˋ\u0300', '´\u0301', 'ˆ\u0302', '˜\u0303', '¯\u0304', '˘\u0306',
  '˙\u0307', '¨\u0308', '˚\u030A', '˝\u030B', 'ˇ\u030C', '¸\u0327'];
// Each accent's stand-in while a selection's pieces are put together, from
// Unicode's private use area: a mark that only text from a TeX font carries.
const HELD = 0xE7A0;
const ACCENT = new RegExp(`[${ACCENTS.map(([accent]) => accent).join('')}]`, 'g');
const HELD_ACCENT = new RegExp(`([\\u${HELD.toString(16)}-\\u${(HELD + ACCENTS.length - 1).toString(16)}])([A-Za-zıȷ]?)`, 'g');
const DOTLESS = { 'ı': 'i', 'ȷ': 'j' };

/**
 * Text from a TeX font (an item marked `tex`) with its accents held for
 * joinTexAccents. The two are apart because TeX draws an accent and then,
 * stepping back, the letter under it, and pdf.js ends a run of text at the
 * step: "Poincar´" and "e" are two spans, joined only once a selection's
 * pieces are. Text from any other font is not to be marked: "it´s" is
 * someone's apostrophe.
 */
export function holdTexAccents(text) {
  if (!text) return text;
  return text.replace(ACCENT, (accent) => String.fromCharCode(HELD + ACCENTS.findIndex(([own]) => own === accent)));
}

/**
 * A selection's text with each held accent on the letter after it:
 * "Poincar´e" is "Poincaré" and "Erd˝os" "Erdős". One with no letter after
 * it is given back as it was printed.
 */
export function joinTexAccents(text) {
  if (!text) return text;
  return text.replace(HELD_ACCENT, (_, held, letter) => {
    const [accent, mark] = ACCENTS[held.charCodeAt(0) - HELD];
    return letter ? `${DOTLESS[letter] ?? letter}${mark}`.normalize('NFC') : accent;
  });
}

const STRUCK = /( ?)\u0338( ?)([^\s\u0300-\u036F])/gu;

/**
 * The two-glyph signs of TeX's mathematics as the one sign each is: "≠" is
 * printed as a slash and then "=" over it, "∉" likewise, and "↦" as a
 * short bar and then the arrow. Safe for any text: none of the pairs is
 * spelled so anywhere else.
 */
export function joinTexMarks(text) {
  if (!text || !/[\u0338↦]|\/∈/.test(text)) return text;
  return text
    // \not: the slash comes first, where Unicode wants it after. A space
    // pdf.js put after the slash, which has no width, belongs before both.
    .replace(STRUCK, (whole, before, after, sign) => {
      const struck = `${sign}\u0338`.normalize('NFC');
      return struck.length < sign.length + 1 ? `${before || after}${struck}` : whole;
    })
    // LaTeX's \notin: an ordinary slash, then the sign under it.
    .replace(/\/ ?∈/g, '∉')
    .replace(/↦ ?(−*) ?→/g, (_, bars) => (bars ? '⟼' : '↦'));
}
