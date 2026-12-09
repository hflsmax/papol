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
// a proceedings volume, a journal's masthead — is nobody's work. Both are
// read from the line as printed, not from what the rules made of it, so a
// misreading of the page cannot throw the right answer away.
//
// The printed year only ranks what passed: titles are not unique across
// time, and of the 2016 conference paper and its 2019 retrospective the
// one nearer the printed year is meant. It never rejects, being the
// field most easily misread ("June 1992. TR 92-1852." was once of 1852).
//
// The year shown is the printed one all the same, when the index's is
// near it. An index dates a work by whatever its publisher deposited: the
// month it went online, the year before its conference met, or nothing at
// all, and then OpenAlex makes do with the day the record was filed —
// Myers and Liskov's 1998 Oakland paper was "2002" so. The bibliography
// says when the work appeared as its citers knew it. A printed year far
// from the index's is taken for a misreading and the index's stands.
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
// How far the printed year may be from the index's and still be believed.
// A preprint and its publication, a workshop and its proceedings, a paper
// and the filing of its record are years apart; a report number read as
// the year is decades off.
const YEAR_MISREAD = 10;

export interface Printed {
  raw: string | null;
  title: string | null;
  year: number | null;
  authors?: string | null; // a JSON array, as the row keeps it
  journal?: string | null;
  doi?: string | null;
  arxiv_id?: string | null;
}

export interface Context { raw: string; title: string | null; year: number | null }

export function contextOf(reference: Printed): Context {
  return { raw: (reference.raw ?? "").trim(), title: reference.title ?? null, year: reference.year ?? null };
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
    if (work && isTheWork(context, summarizeOpenalex(work))) return { status: "ok", summary: asPrinted(summarizeOpenalex(work), context) };
  }

  const found = candidates(context.raw ? (await ask("CrossRef search", [], () => crossrefMatch(env, context.raw))).map(summarizeCrossref) : [], "crossref", context);
  // A CrossRef match of the printed year is enough to avoid the metered search.
  if (!found.some((c) => c.yearDistance === 0)) {
    const works = await ask(`OpenAlex search${env.PAPOL_OPENALEX_KEY ? "" : " (set the PAPOL_OPENALEX_KEY secret)"}`, [], () => openalexByTitle(env, context.title || context.raw));
    found.push(...candidates(works.map(summarizeOpenalex), "openalex", context));
  }
  const best = found.sort(order)[0];
  if (!best) return { status: unavailable ? "error" : "miss", summary: null };
  return { status: "ok", summary: asPrinted(await enriched(env, best, context), context) };
}

// The work, dated as the reference prints it, unless the printed year
// looks misread.
export function asPrinted(summary: Summary, context: Context): Summary {
  if (!sane(context.year) || (sane(summary.year) && Math.abs(summary.year - context.year) > YEAR_MISREAD)) return summary;
  return { ...summary, year: context.year };
}

export function candidates(summaries: Summary[], provider: "crossref" | "openalex", context: Context): Candidate[] {
  return summaries.flatMap((summary, rank) => isTheWork(context, summary) ? [{ summary, provider, rank, yearDistance: yearDistance(summary.year, context.year) }] : []);
}

// OpenAlex's record of a CrossRef winner adds what CrossRef lacks: an
// abstract, a copy to read, a citation count.
async function enriched(env: Env, candidate: Candidate, context: Context): Promise<Summary> {
  const summary = candidate.summary;
  if (candidate.provider !== "crossref" || !summary.doi) return summary;
  let work: Record<string, any> | null;
  try { work = await openalexByDoi(env, summary.doi); } catch (error) {
    if (error instanceof Throttled || error instanceof Unavailable) return summary;
    throw error;
  }
  const merged = work ? merge(summarizeOpenalex(work), summary) : summary;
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

// OpenAlex's record, with CrossRef's for whatever it lacks. The year stays
// CrossRef's, which the match was ranked by, and the title is the fuller
// of the two: OpenAlex calls the Emscripten paper merely "Emscripten",
// and CrossRef drops other papers' subtitles.
export function merge(openalex: Summary, crossref: Summary): Summary {
  const [one, two] = [openalex, crossref] as unknown as Record<string, unknown>[];
  const merged = Object.fromEntries(Object.keys({ ...two, ...one }).map((key) => [key, present(one[key]) ? one[key] : two[key]])) as unknown as Summary;
  const fuller = contentWords(openalex.title).size > contentWords(crossref.title).size ? openalex.title : crossref.title;
  return { ...merged, year: crossref.year ?? openalex.year, title: fuller ?? merged.title };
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
