// A work a paper cites by author and year when its file holds no
// reference list: a book taken from its publisher chapter by chapter
// without the References, an excerpt, a chapter of a collection. The
// viewer reads "Sharp 2015" off the text (analyzer/src/rules/citations.ts,
// citation.unlisted) and has nothing printed to show for it.
//
// The list is not lost, only not in the file: a publisher deposits a
// work's references with its DOI, and CrossRef answers them. What is
// deposited varies. Some entries are the line as printed ("Taylor, T. L.
// (2007), “Pushing the Borders…”"), some name their first author, and
// some — Oxford's books — give a title and a year and no author at all.
// So a citation is matched in two steps: an entry that names the cited
// people and the year is the work; among entries of that year that name
// nobody, each is looked up, and the one the cited people wrote is the
// work. Nothing is shown on the year alone.

import { crossrefByDoi, Throttled, Unavailable, type Summary } from "./bibliography";
import { type Paper } from "./detail";
import { resolve } from "./resolve";

// What the viewer read: the people as cited, the year, and its letter.
export interface Cited { surnames: string[]; year: number; letter: string }

// One entry of the deposited list, as CrossRef gives it.
interface Deposited {
  author?: string;
  year?: string;
  unstructured?: string;
  DOI?: string;
  "article-title"?: string;
  "volume-title"?: string;
  "series-title"?: string;
  "journal-title"?: string;
}

interface Listed { at: number; line: string; names: string; title: string | null; year: number | null; letter: string; venue: string | null; doi: string | null }

// How many entries naming nobody are looked up for one citation: a list
// gives a dozen works to a busy year, and each lookup asks two indexes.
const MOST_LOOKUPS = 8;
// How many are asked at once.
const TOGETHER = 4;

const letters = (text: string) => text.normalize("NFKD").replace(/[^A-Za-z]/g, "").toLowerCase();

// "Sharp 2015", "Carter, Gibbs, and Harrop 2012", "Brady et al. 2017",
// "Nguyen 2017c": the raw line of a work the text names.
export function citedOf(raw: string, authors: string[]): Cited | null {
  const year = /\b(?<year>1[5-9]\d\d|20\d\d)(?<letter>[a-z]?)$/.exec(raw.trim());
  const surnames = authors.map(letters).filter((name) => name.length > 1);
  if (!year || !surnames.length) return null;
  return { surnames, year: Number(year.groups!.year), letter: year.groups!.letter };
}

function listed(entry: Deposited, at: number): Listed {
  const line = (entry.unstructured ?? "").split(/\s+/).join(" ").trim();
  const printedYear = /\b(?<year>1[5-9]\d\d|20\d\d)(?<letter>[a-z]?)\b/.exec(entry.year ?? "") ?? /\((?:\[\d{4}\]\s*)?(?<year>1[5-9]\d\d|20\d\d)(?<letter>[a-z]?)\)/.exec(line)
    ?? /\b(?<year>1[5-9]\d\d|20\d\d)(?<letter>[a-z]?)\b/.exec(line);
  const quoted = /[“"](?<title>[^”"]{6,})[”"]/.exec(line)?.groups!.title.replace(/[,.]\s*$/, "") ?? null;
  const title = (entry["article-title"] ?? entry["volume-title"] ?? entry["series-title"] ?? quoted ?? "").trim().replace(/\.$/, "") || null;
  // Who it names: the author field, or the printed line up to its title.
  const names = `${entry.author ?? ""} ${quoted ? line.slice(0, line.indexOf(quoted)) : line}`.trim();
  return {
    at, line, names, title, venue: entry["journal-title"]?.trim() || null, doi: entry.DOI?.trim() || null,
    year: printedYear ? Number(printedYear.groups!.year) : null, letter: printedYear?.groups!.letter ?? "",
  };
}

// The first name an entry is listed under, for where it stands in a list
// kept in alphabetical order.
const leading = (entry: Listed) => letters(entry.names.split(/[,(]/)[0] ?? "");

const wrote = (authors: string[], cited: Cited) => {
  const surnames = authors.map((author) => letters((author.includes(",") ? author.split(",")[0] : author).trim().split(/\s+/).at(-1) ?? ""));
  const full = authors.map(letters);
  // "Di Paolo" is cited whole and indexed under "Paolo": one ending the
  // other counts, as in the rules.
  return surnames.some((surname, i) => surname.length > 1 && (surname === cited.surnames[0] || cited.surnames[0].endsWith(surname) || full[i].endsWith(cited.surnames[0])));
};

// The card of an entry no index knows, from what was deposited.
function depositedCard(entry: Listed, authors: string[]) {
  return {
    title: entry.title ?? entry.line, authors, year: entry.year, venue: entry.venue,
    url: entry.doi ? `https://doi.org/${entry.doi}` : null, source: "bibliography",
  };
}

export type Found = { status: "ok"; summary: Summary } | { status: "bibliography"; summary: ReturnType<typeof depositedCard> } | { status: "unlisted" | "error"; summary: null };

/**
 * The work a citation means, from the list deposited with the paper's
 * DOI. `unlisted` says no entry could be told to be it; `error` that
 * nobody could be asked just now.
 */
export async function findUnlisted(env: Env, paper: Paper, cited: Cited, authors: string[]): Promise<Found> {
  if (!paper.doi) return { status: "unlisted", summary: null };
  let deposited: Deposited[];
  try {
    const record = await crossrefByDoi(env, paper.doi);
    deposited = Array.isArray(record?.reference) ? record.reference : [];
  } catch (error) {
    if (error instanceof Unavailable || error instanceof Throttled) return { status: "error", summary: null };
    throw error;
  }
  const entries = deposited.map(listed);
  const ofYear = entries.filter((entry) => entry.year === cited.year && (!cited.letter || !entry.letter || entry.letter === cited.letter));
  // Entries that name the cited people: the first of them where the
  // letters do not tell them apart.
  const named = ofYear.filter((entry) => entry.names && cited.surnames.every((surname) => letters(entry.names).includes(surname)));
  const exact = named.filter((entry) => entry.letter === cited.letter);
  let unavailable = false;
  const lookUp = async (entry: Listed) => {
    const raw = [authors.join(", "), entry.line || entry.title, entry.line ? null : entry.venue, entry.line ? null : entry.year].filter(Boolean).join(". ");
    const outcome = await resolve(env, { raw, title: entry.title, year: entry.year, doi: entry.doi, arxiv_id: null });
    if (outcome.status === "error") unavailable = true;
    return outcome.status === "ok" && wrote(outcome.summary.authors ?? [], cited) ? outcome.summary : null;
  };
  const own = (exact.length ? exact : named)[0];
  if (own) {
    const summary = await lookUp(own);
    return summary ? { status: "ok", summary } : { status: "bibliography", summary: depositedCard(own, authors) };
  }

  // Entries that name nobody. A list is kept in alphabetical order, so an
  // entry standing between two that are named, where the cited name could
  // not stand, is tried last.
  const anchors = entries.map((entry) => (entry.names ? leading(entry) : ""));
  const fits = (entry: Listed) => {
    const before = anchors.slice(0, entry.at).filter(Boolean).at(-1), after = anchors.slice(entry.at + 1).find(Boolean);
    return (!before || before <= cited.surnames[0]) && (!after || cited.surnames[0] <= after);
  };
  const nameless = ofYear.filter((entry) => !entry.names && entry.title);
  const order = [...nameless.filter(fits), ...nameless.filter((entry) => !fits(entry))].slice(0, MOST_LOOKUPS);
  for (let i = 0; i < order.length; i += TOGETHER) {
    const summaries = await Promise.all(order.slice(i, i + TOGETHER).map(lookUp));
    const summary = summaries.find(Boolean);
    if (summary) return { status: "ok", summary };
  }
  return { status: unavailable ? "error" : "unlisted", summary: null };
}
