import { pdfjsReady } from './pdfRuntime.js';
import { keepReading, keptReading } from './readingCache.js';

/**
 * A paper read in the browser by the analyzer's rules
 * (analyzer/src/rules/paper.ts): its references, the citations that
 * point at them, the links to its figures, tables, sections and footnotes,
 * and its printed headings, which the Navigator falls back on when the PDF
 * has no outline.
 *
 * It is read from the document the viewer already has, so a paper opened
 * from disk is read the same as one from the library, and offline. Nothing
 * is kept anywhere: the reading is always the rules' current one. The pages
 * are read one per idle moment, so reading never stands between the reader
 * and the page they are on; most of that is pdf.js's own worker. The rules
 * then run in a worker of their own (readingWorker.js). `onProgress` is told
 * how far through the pages the reading is, from 0 to 1.
 *
 * A paper read before on this device, by the same rules, is not read
 * again (readingCache.js): its reading is there at once, with no progress
 * to show.
 *
 * A scanned paper from the library (`words`: how to ask for its pages'
 * better words, and fetch them) is read from those words where Papol has
 * them. Where it has not, the paper is read from its own text now, and
 * the reading carries `better`: a promise of the reading from the better
 * words, once they are in, or of null. A reading made from the better
 * words carries `words`: a promise of them (the kept file), or of null,
 * for the pages' own text to be laid from (ocrText.js).
 *
 * Resolves to { headings, analysis, scanned }, or null when cancelled.
 */
export async function readPaper(doc, { cancelled = () => false, onProgress, words = null } = {}) {
  const started = performance.now();
  const kept = await keptReading(doc);
  if (cancelled()) return null;
  if (kept) {
    measure(started, doc, true);
    // A scan read from its own text may have better words by now.
    if (words && kept.scanned?.length && !kept.ocr) return { ...kept, better: betterReading(doc, null, kept.scanned, words, cancelled) };
    // The reading is kept; the words it was made from are fetched again
    // for the reader to select and search.
    if (words && kept.scanned?.length && kept.ocr) return { ...kept, words: keptWords(kept.scanned, words) };
    return kept;
  }
  onProgress?.(0);
  const pages = await pagesOf(doc, cancelled, (read, of) => onProgress?.(read / of));
  if (!pages || cancelled()) return null;
  const { scannedPages } = await import('../../analyzer/src/rules/ocr.ts');
  const scanned = words ? scannedPages(pages) : [];
  const asked = scanned.length ? await words.ask(scanned).catch(() => null) : null;
  const ocr = asked?.status === 'ready' ? await words.fetch(asked.url).catch(() => null) : null;
  if (cancelled()) return null;
  const paper = await readWith(doc, pages, scanned, ocr, cancelled);
  if (!paper) return null;
  measure(started, doc, false);
  if (asked?.status === 'pending') return { ...paper, better: betterReading(doc, pages, scanned, words, cancelled) };
  return paper;
}

async function pagesOf(doc, cancelled, onPage) {
  const [{ readPages }, pdfjs] = await Promise.all([
    import('../../analyzer/src/rules/page.ts'),
    pdfjsReady,
  ]);
  if (cancelled()) return null;
  return readPages(doc, pdfjs.OPS, { cancelled, pause: idle, onPage });
}

// The rules' reading of these pages, kept: with a scan's pages read from
// the words kept for them (`ocr`) where there are any.
async function readWith(doc, pages, scanned, ocr, cancelled) {
  const { withOcr } = await import('../../analyzer/src/rules/ocr.ts');
  const read = await inWorker(ocr ? withOcr(pages, ocr) : pages, cancelled);
  if (!read) return null;
  const paper = { headings: read.headings, analysis: viewerAnalysis(read.analysis), scanned, ocr: Boolean(ocr) };
  keepReading(doc, paper);
  // The words themselves go with the reading, and are not kept with it:
  // the viewer lays them over the scanned pages (ocrText.js).
  return ocr ? { ...paper, words: Promise.resolve(ocr) } : paper;
}

// The words a kept reading was made from, or null when they cannot be had
// now (no network): the pages then keep the text the PDF has.
async function keptWords(scanned, words) {
  try {
    const asked = await words.ask(scanned);
    return asked?.status === 'ready' ? await words.fetch(asked.url) : null;
  } catch {
    return null;
  }
}

// How often, and for how long, a scan's better words are waited for once
// they have been sent for: Google answers a paper in well under a minute.
export const OCR_WAIT = Object.freeze({ every_ms: 5000, times: 36 });

/**
 * A scanned paper read again once its pages have been read by a better
 * eye (cloudflare/src/papers/ocr.ts): the reading the viewer has was made
 * from the text the scanner's own OCR left in the PDF. Asking is what
 * sends the pages to be read, when nobody has yet. Resolves to the new
 * reading, or to null when no better words came: the feature is off, the
 * paper is nobody's to send, the wait ran out, or the document was closed.
 */
async function betterReading(doc, pages, scanned, words, cancelled, wait = OCR_WAIT) {
  try {
    for (let tries = 0; tries < wait.times; tries += 1) {
      const asked = await words.ask(scanned);
      if (cancelled()) return null;
      if (asked?.status === 'ready') {
        const ocr = await words.fetch(asked.url);
        const read = pages ?? await pagesOf(doc, cancelled);
        if (!read || cancelled()) return null;
        return await readWith(doc, read, scanned, ocr, cancelled);
      }
      if (asked?.status !== 'pending') return null;
      await new Promise((resolve) => { window.setTimeout(resolve, wait.every_ms); });
      if (cancelled()) return null;
    }
  } catch {
    // No better words: the reading the viewer has stands.
  }
  return null;
}

/**
 * The analysis as the viewer draws it: the shape the Worker once served
 * from its tables, keyed by the analyzer's own keys. A reference's `uuid`
 * is its key ("b11"), a float's is its key, and a citation names the
 * references it means. A marker that names none of them leads nowhere and
 * is left out.
 */
export function viewerAnalysis(analysis) {
  const keys = new Set(analysis.references.map((r) => r.key));
  return {
    status: 'ready',
    detail: null,
    references: analysis.references.map((r) => ({
      ...r,
      uuid: r.key,
      resolved_status: null,
      resolution: null,
      papol_paper_sha256: null,
    })),
    citations: analysis.citations
      .map((c) => ({
        reference_uuids: c.keys.filter((key) => keys.has(key)),
        label: c.label ?? null,
        inferred: Boolean(c.inferred),
        boxes: c.boxes.map(({ page, x, y, w, h }) => ({ page, x, y, w, h })),
      }))
      .filter((c) => c.reference_uuids.length && c.boxes.length),
    floats: analysis.floats.map((f) => ({ uuid: f.key, kind: f.kind, label: f.label, title: f.title, page: f.page, x: f.x, y: f.y, w: f.w, h: f.h, ...(f.whole ? { whole: f.whole } : {}) })),
    links: analysis.links.map((l) => ({ float_uuid: l.float, label: l.label ?? null, page: l.page, x: l.x, y: l.y, w: l.w, h: l.h, ...(l.byColour ? { by_colour: true } : {}) })),
  };
}

/**
 * What an entry read off the PDF alone says of its work: the title, authors,
 * year and identifiers the analyzer's rules read in the printed line, as
 * they read every entry of a bibliography (analyzer/src/rules/bibliography.ts,
 * parseEntry). The lookup searches by title, and a whole printed line is no
 * title: without this a work the indexes hold only under its title (a
 * technical report, a paper with no DOI) is never found.
 */
export async function entryFields(raw) {
  const { parseEntry } = await import('../../analyzer/src/rules/bibliography.ts');
  const { title, authors, year, journal, doi, arxiv_id: arxivId } = parseEntry(raw);
  return { title: title ?? null, authors: authors ?? [], year: year ?? null, journal: journal ?? null, doi: doi ?? null, arxiv_id: arxivId ?? null };
}

/** What the viewer shows while the paper is being read. */
export const READING = Object.freeze({ status: 'pending', detail: null, references: [], citations: [], floats: [], links: [] });

/** What it shows when the reading failed: no references, and no error bar. */
export const UNREAD = Object.freeze({ status: 'failed', detail: null, references: [], citations: [], floats: [], links: [] });

/**
 * A reference's card from what is printed alone, for when nobody can look
 * it up: a paper opened from disk, or no network. The same card the Worker
 * makes when the indexes know nothing (cloudflare/src/papers/references.ts,
 * bibliographyCard).
 */
export function printedCard(reference) {
  const raw = reference.raw ?? '';
  let url = null;
  if (reference.doi) url = `https://doi.org/${reference.doi}`;
  else if (reference.arxiv_id) url = `https://arxiv.org/abs/${String(reference.arxiv_id).replace(/^arxiv:\s*/i, '')}`;
  const years = raw.match(/\b(?:19|20)\d{2}\b/g);
  return {
    ...reference,
    resolved_status: 'bibliography',
    resolution: {
      title: reference.title || raw.slice(0, 240).trim().replace(/[.,]+$/, '') || 'Cited reference',
      authors: Array.isArray(reference.authors) ? reference.authors : [],
      year: reference.year ?? (years ? Number(years[years.length - 1]) : null),
      venue: reference.journal ?? null,
      url,
      source: 'bibliography',
    },
  };
}

// How long the reading took, for the browser's performance tools
// (Performance panel, or performance.getEntriesByName('papol:reading')).
function measure(start, doc, kept) {
  try {
    performance.measure('papol:reading', { start, detail: { pages: doc.numPages, kept } });
  } catch {
    // A browser without measure details reads the same.
  }
}

function inWorker(pages, cancelled) {
  const worker = new Worker(new URL('./readingWorker.js', import.meta.url), { type: 'module' });
  return new Promise((resolve, reject) => {
    // A document closed while the rules run takes their answer with it.
    const watch = window.setInterval(() => {
      if (!cancelled()) return;
      finish();
      resolve(null);
    }, 250);
    const finish = () => {
      window.clearInterval(watch);
      worker.terminate();
    };
    worker.onmessage = ({ data }) => {
      finish();
      if (data?.error) reject(new Error(data.error));
      else resolve(data);
    };
    worker.onerror = (event) => {
      finish();
      reject(new Error(event.message || 'The analyzer rules failed'));
    };
    worker.postMessage({ pages });
  });
}

const idle = () => new Promise((resolve) => {
  if (window.requestIdleCallback) window.requestIdleCallback(() => resolve(), { timeout: 1000 });
  else window.setTimeout(resolve, 0);
});
