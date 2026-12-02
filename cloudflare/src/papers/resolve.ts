// Turning a printed reference into a work a user can act on: its title,
// who wrote it, where it appeared, how often it has been cited, where a
// copy can be read. Nothing here is Papol's own knowledge — it is
// CrossRef and OpenAlex — and both are asked only when a user opens a
// reference.
//
// The judgment is in choosing between what they answer, because a
// bibliographic search always returns *something*. One test decides
// whether a result is the reference's work: its title and one of its
// authors are in the printed reference. A record that names no author —
// a proceedings volume, a journal's masthead — is nobody's work. (A
// bibliography that omits
// titles is matched on authors, venue and year instead.) Both are read
// from the line as printed, not from what the rules made of it, so a
// misreading of the page cannot throw the right answer away.
//
// The printed year only ranks what passed: titles are not unique across
// time, and of the 2016 conference paper and its 2019 retrospective the
// one nearer the printed year is meant. It never rejects, being the
// field most easily misread ("June 1992. TR 92-1852." was once of 1852).
//
// CrossRef is free and the better matcher, so it goes first. An OpenAlex
// search is metered, so one is spent only when CrossRef has nothing of
// the printed year. Looking up by DOI costs nothing, so enrichment is
// never rationed. Whatever comes back is checked again before it is shown.

import {
  crossrefMatch, openalexByArxiv, openalexByDoi, openalexByTitle, summarizeCrossref, summarizeOpenalex, Throttled, Unavailable, type Summary,
} from "./bibliography";
import { extractArxivId } from "./identifiers";

const STOPWORDS = new Set(["a", "an", "the", "of", "on", "in", "for", "and", "or", "to", "with", "by", "from", "at", "as", "is", "are", "be", "using", "via", "its"]);
// How much of a candidate's title must appear in the printed reference.
// Not 1.0: OCR, line-break hyphens and dropped subtitles cost a word.
const TITLE_AGREEMENT = 0.75;
// At or below this many words, a title has no room to lose one.
const SHORT_TITLE = 4;
// What an unknown year counts as when ranking: worse than agreeing,
// better than disagreeing.
const YEAR_UNKNOWN = 1.5;

export interface Printed {
  raw: string | null;
  title: string | null;
  year: number | null;
  authors?: string | null; // a JSON array, as the row keeps it
  journal?: string | null;
  doi?: string | null;
  arxiv_id?: string | null;
}

export interface Context { raw: string; title: string | null; year: number | null; authors: string[]; journal: string | null }

export function contextOf(reference: Printed): Context {
  let authors: string[] = [];
  try { authors = reference.authors ? JSON.parse(reference.authors) : []; } catch { authors = []; }
  return { raw: (reference.raw ?? "").trim(), title: reference.title ?? null, year: reference.year ?? null, authors, journal: reference.journal ?? null };
}

// Is this result the work the reference prints? Its title is there, and
// so is one of its authors.
export function isTheWork(context: Context, summary: Summary): boolean {
  return titleMatches(summary.title, context.raw, context.title) && authorPrinted(summary.authors ?? [], context.raw);
}

// A surname is looked for in the line's letters run together, so a name
// broken by a line's end or by an accent set beside its letter
// ("Bj¨ornsson") is still found.
function authorPrinted(authors: string[], raw: string): boolean {
  const printed = letters(raw);
  return authors.some((author) => {
    // "Reppy, John H." gives the surname first; "John H. Reppy" last.
    const surname = letters((author.includes(",") ? author.split(",")[0] : author).trim().split(/\s+/).at(-1) ?? "");
    return surname.length > 1 && printed.includes(surname);
  });
}

const letters = (text: string) => text.normalize("NFKD").replace(/[^A-Za-z]/g, "").toLowerCase();

interface Candidate { summary: Summary; provider: "crossref" | "openalex"; rank: number; yearDistance: number }

// Nearest the printed year first; then CrossRef's; then as the index ranked them.
const order = (a: Candidate, b: Candidate) => a.yearDistance - b.yearDistance || Number(b.provider === "crossref") - Number(a.provider === "crossref") || a.rank - b.rank;

export type Outcome = { status: "ok"; summary: Summary } | { status: "miss" | "error"; summary: null };

// Look up one reference. `ok` found a work; `miss` found nothing
// convincing; `error` means nobody could be asked just now, worth trying
// again later, so the caller should not remember it as an answer.
export async function resolve(env: Env, reference: Printed): Promise<Outcome> {
  const context = contextOf(reference);
  let unavailable = false;
  // An index that cannot be asked just now answers nothing.
  const ask = async <T>(what: string, nothing: T, question: () => Promise<T>): Promise<T> => {
    try { return await question(); } catch (error) {
      if (!(error instanceof Throttled || error instanceof Unavailable)) throw error;
      unavailable = true;
      console.warn(`${what} unavailable: ${error.message}`);
      return nothing;
    }
  };

  // An identifier the reference prints, first: a DOI or an arXiv number is the work.
  for (const [identifier, lookup] of [[reference.doi, openalexByDoi], [reference.arxiv_id || extractArxivId(context.raw), openalexByArxiv]] as const) {
    const work = identifier ? await ask(`Lookup of ${identifier}`, null, () => lookup(env, identifier)) : null;
    if (work && isTheWork(context, summarizeOpenalex(work))) return { status: "ok", summary: summarizeOpenalex(work) };
  }

  const found = candidates(context.raw ? (await ask("CrossRef search", [], () => crossrefMatch(env, context.raw))).map(summarizeCrossref) : [], "crossref", context);
  // A CrossRef match of the printed year is enough to avoid the metered search.
  if (!found.some((c) => c.yearDistance === 0)) {
    const works = await ask(`OpenAlex search${env.PAPOL_OPENALEX_KEY ? "" : " (set the PAPOL_OPENALEX_KEY secret)"}`, [], () => openalexByTitle(env, context.title || context.raw));
    found.push(...candidates(works.map(summarizeOpenalex), "openalex", context));
  }
  const best = found.sort(order)[0];
  if (!best) return { status: unavailable ? "error" : "miss", summary: null };
  return { status: "ok", summary: await enriched(env, best, context) };
}

export function candidates(summaries: Summary[], provider: "crossref" | "openalex", context: Context): Candidate[] {
  return summaries.flatMap((summary, rank) => {
    // A compact bibliography may omit article titles. CrossRef's search
    // can still identify the work from authors, venue, year and pages:
    // accept only its top result, and only when the structured fields
    // agree exactly enough to make that unambiguous.
    const untitled = provider === "crossref" && rank === 0 && !context.title && metadataMatchesUntitled(summary, context);
    return isTheWork(context, summary) || untitled ? [{ summary, provider, rank, yearDistance: yearDistance(summary.year, context.year) }] : [];
  });
}

function metadataMatchesUntitled(summary: Summary, context: Context): boolean {
  if (context.year === null || summary.year !== context.year || !context.journal || !context.authors.length) return false;
  const venueWords = contentWords(context.journal);
  const candidateVenue = contentWords(summary.venue ?? "");
  // Printed physics venues are routinely abbreviated ("Appl. Phys. Lett.")
  // while CrossRef returns their full names ("Applied Physics Letters").
  // A token must still agree from its beginning, so an abbreviation cannot
  // merely occur somewhere in an unrelated venue.
  if (!venueWords.size || ![...venueWords].every((w) => [...candidateVenue].some((candidate) => candidate.startsWith(w) || w.startsWith(candidate)))) return false;
  const candidateNames = nameWords((summary.authors ?? []).join(" "));
  const surnames = new Set<string>();
  for (const author of context.authors) {
    const parts = author.match(/[A-Za-zÀ-ÖØ-öø-ÿ]+/g);
    if (parts) { const words = nameWords(parts[parts.length - 1]); if (words.size) surnames.add([...words][0]); }
  }
  // Two authors are decisive. A single-author paper is still safe when the
  // exact year and a multi-word venue agree with CrossRef's first result;
  // a one-word venue plus one surname is too little identity.
  return (surnames.size >= 2 || (surnames.size === 1 && venueWords.size >= 2))
    && [...surnames].every((s) => candidateNames.has(s));
}

function nameWords(text: string): Set<string> {
  const ascii = text.normalize("NFKD").replace(/[^\x00-\x7f]/g, "");
  return new Set((ascii.match(/[A-Za-z]+/g) ?? []).filter((w) => w.length > 1).map((w) => w.toLowerCase()));
}

// Add OpenAlex data to a CrossRef winner without changing its identity.
async function enriched(env: Env, candidate: Candidate, context: Context): Promise<Summary> {
  const summary = candidate.summary;
  if (candidate.provider !== "crossref" || !summary.doi) return summary;
  let work: Record<string, any> | null;
  try { work = await openalexByDoi(env, summary.doi); } catch (error) {
    if (error instanceof Throttled || error instanceof Unavailable) return summary;
    throw error;
  }
  if (!work) return summary;
  const merged = merge(summarizeOpenalex(work), summary, context.year);
  return isTheWork(context, merged) ? merged : summary;
}

function sane(year: number | null | undefined): year is number {
  return Boolean(year) && year! >= 1500 && year! <= 2100;
}

export function yearDistance(candidate: number | null | undefined, printed: number | null | undefined): number {
  if (!sane(candidate) || !sane(printed)) return YEAR_UNKNOWN;
  return Math.abs(candidate - printed);
}

const present = (value: unknown) => value !== null && value !== undefined && value !== "" && !(Array.isArray(value) && !value.length);

// Prefer the richer record, but never lose a field it happens to lack.
// Except the year: where the two disagree, the one that agrees with the
// printed reference is the one the user is looking at. And never
// shorten a correctly matched title: OpenAlex calls the Emscripten paper
// merely "Emscripten" while CrossRef keeps the printed subtitle.
export function merge(primary: Summary, secondary: Summary, printedYear: number | null): Summary {
  const merged: Record<string, unknown> = {};
  const [one, two] = [primary, secondary] as unknown as Record<string, unknown>[];
  for (const key of new Set([...Object.keys(one), ...Object.keys(two)])) merged[key] = present(one[key]) ? one[key] : two[key];
  if (printedYear) {
    for (const candidate of [primary.year, secondary.year]) if (candidate === printedYear) { merged.year = candidate; break; }
  }
  const titles = [primary.title, secondary.title].filter((t): t is string => Boolean(t));
  if (titles.length) merged.title = titles.reduce((a, b) => (contentWords(b).size > contentWords(a).size ? b : a));
  return merged as unknown as Summary;
}

// Is this candidate's title the one printed in the reference? The test
// is containment, not similarity: the printed reference is a superset of
// the title. A long title may lose a word to a line-break hyphen; a
// short one cannot, since "Graph Attention Networks" and "Structured
// attention networks" share two words of three and are different papers.
export function titleMatches(candidate: string | null | undefined, raw: string, parsedTitle: string | null): boolean {
  const words = contentWords(candidate);
  if (!words.size) return false;
  const haystack = contentWords(`${raw} ${parsedTitle ?? ""}`);
  if (!haystack.size) return false;
  if (words.size === 1) {
    // A one-word result somewhere in a long reference has no identity;
    // usable only when the parser says that exact word is the whole title.
    const parsed = contentWords(parsedTitle);
    return parsed.size === 1 && parsed.has([...words][0]);
  }
  const matched = new Set([...words].filter((w) => haystack.has(w)));
  // PDF line-break recovery can join a real compound ("general- purpose"
  // becomes "generalpurpose"): count both words when their concatenation
  // is present.
  for (const first of words) for (const second of words) if (first !== second && haystack.has(first + second)) { matched.add(first); matched.add(second); }
  const missing = words.size - matched.size;
  if (words.size <= SHORT_TITLE) return missing === 0;
  return matched.size / words.size >= TITLE_AGREEMENT;
}

export function contentWords(text: string | null | undefined): Set<string> {
  if (!text) return new Set();
  // Hyphenated line breaks in a PDF split words that should be whole.
  const joined = text.toLowerCase().replace(/-\s+/g, "");
  return new Set((joined.match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 1 && !STOPWORDS.has(w)));
}
