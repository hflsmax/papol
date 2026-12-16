// A paper's text as its reading aids are written from it and found in it
// (the Worker's papers/aids.ts). The viewer reads it off the paper it has
// open; the website reads it for a paper a shelf asked aids for
// (frontend/src/shelfAids.js). Both must read the same words, so the
// reading is here.

/**
 * A page's text items as running text, with where each character came from.
 * Items run together as pdf.js's find text does. A line end is a space,
 * except after a hyphen that follows a word, where the line is joined and
 * the hyphen kept — "https://example-\norg.com" is one address — as pdf.js
 * reads text for its Autolinker.
 */
export function runningText(items) {
  let text = '';
  const from = [];
  items.forEach((item, itemIndex) => {
    if (typeof item?.str !== 'string') return;
    for (let offset = 0; offset < item.str.length; offset += 1) {
      text += item.str[offset];
      from.push({ itemIndex, offset });
    }
    if (item.hasEOL && !/\S-$/u.test(text)) {
      text += ' ';
      from.push(null);
    }
  });
  return { text, from };
}

/** A page's running text, as the aids are written from it and found in it. */
export async function pageText(doc, pageNumber) {
  const page = await doc.getPage(pageNumber);
  const items = (await page.getTextContent()).items || [];
  return runningText(items).text;
}

/** Every page's text, as `POST /api/papers/:name/aids` takes it. */
export async function paperText(doc) {
  const pages = [];
  for (let page = 1; page <= doc.numPages; page += 1) pages.push({ page, text: (await pageText(doc, page)).trim() });
  return pages;
}
