// What a PDF's first pages print, read in the browser before it is sent:
// its DOI or arXiv id (identifiers.js) and its title block — title,
// authors, venue, year — by the analyzer's own rules
// (analyzer/src/rules/header.ts). The Worker has too little CPU to
// lay out a page, so an upload carries both, and the server asks the
// indexes from them and fills what they do not know from the title block.

// Safari's ReadableStream cannot be iterated, and pdf.js's getTextContent
// iterates one: without this every reading there throws and comes back empty.
import './readableStreamIteration.js';
import { identifierInDocument } from './identifiers.js';

// The rules are loaded with the first PDF read, not with the page.
const rules = () => import('../analyzer/src/rules/header.ts');

// A scan's pages, by number: what the upload sends along so that Papol can
// have them read by a better eye at once (the Worker's papers/ocr.ts).
// Empty for a paper that is no scan, and for one that could not be asked.
const scannedIn = (pdf, OPS) => import('../analyzer/src/rules/ocr.ts')
  .then(({ scannedPagesIn }) => scannedPagesIn(pdf, OPS))
  .catch(() => []);

// `{ doi }` or `{ arxiv_id }` with `title_block`, and `scanned_pages` for
// a scan, or null when the pages print none of it and are no scan. `OPS`
// is the PDF.js build's operator list table.
export async function printedInDocument(pdf, OPS) {
  const [identifier, titleBlock, scanned] = await Promise.all([
    identifierInDocument(pdf),
    rules().then(({ readHeader }) => readHeader(pdf, OPS)).catch(() => null),
    scannedIn(pdf, OPS),
  ]);
  const read = titleBlock && Object.values(titleBlock).some((value) => (Array.isArray(value) ? value.length : value)) ? titleBlock : null;
  if (!identifier && !read && !scanned.length) return null;
  return { ...(identifier || {}), ...(read ? { title_block: read } : {}), ...(scanned.length ? { scanned_pages: scanned } : {}) };
}
