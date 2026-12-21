// Reading aids for a reader without a text's cultural and historical
// background: word glosses, context cards and who each character is,
// written once for a paper by Claude and kept beside its PDF, for the
// viewer to lay over the pages (viewer/src/readingAids.js).
//
// A gloss is a word or an expression and a plain note of what it means:
// vocabulary past the common core of the language and expressions that
// mean more than their words say, glossed generously, since the reader's
// first language is often another. A
// context card explains a custom or a piece of history a sentence leans
// on: a title, two or three paragraphs, and the one place it is opened
// from, the first passage that leans on it. A background is explained
// once: no second card says it again, and no later passage is tinted
// for it. A character
// is someone the text follows: the names the text calls them by, and a
// few plain sentences on who they are. The viewer finds every printing
// of those names itself and marks none of them: a press on one says who.
//
// A story also has a shape: the parts it is told in, and the few moments
// it turns on. Each is a place in the text, a name and a line about it,
// which the viewer draws along its bar and down the pages' margins
// (viewer/src/storyMap.js), with where each character first comes in.
//
// The viewer is what reads a paper's text (the Worker never opens a PDF),
// so a reader who asks for the aids sends the pages' running text with
// the asking: `POST /api/papers/:name/aids`. The text is kept as
// `uploads/<sha256>.aids-source.json` until the job (`reading_aids`) has
// read it; what Claude wrote is kept as `uploads/<sha256>.aids.json`,
// written once. One live job a paper, by
// the job's key. Every phrase kept is one the page it names really
// prints, so the aids of a paper can only ever point into that paper.
//
// What it costs is held down three ways: a paper is annotated once, ever,
// and only when a signed-in reader asks; only for a reader or a project
// the admin chose (mayPrepare); and no more papers are sent in a
// calendar month than `reading_aids.papers_per_month`.
//
// One secret turns it on (secrets.d.ts): ANTHROPIC_API_KEY. Without it
// nothing is asked of Claude, and the viewer offers no aids to prepare.

import Anthropic from "@anthropic-ai/sdk";

import limits from "../../../config/app_limits.json";
import type { User } from "../auth";
import { allIn, batch, one, type Row } from "../db";
import { UPLOADS } from "../files";
import { enqueue, JobError, wake } from "../jobs/queue";
import { meter, tokenCost } from "../usage";

export const KIND = "reading_aids";
// The shape and the asking of the aids. Aids written by an earlier
// version are not shown: they are kept under another name, and the paper
// can have its aids prepared again.
export const VERSION = 9;
// The model that writes the aids. Its thinking adapts to the text; the
// effort is said outright, since the model's own default is lower.
export const MODEL = "claude-opus-5-5";
const EFFORT = "high";
const MAX_TOKENS = 64000;

const {
  text_chars_max: TEXT_MAX, page_chars_max: PAGE_MAX, pages_max: PAGES_MAX,
  papers_per_month: PER_MONTH,
  phrase_chars_max: PHRASE_MAX, note_chars_max: NOTE_MAX,
  characters_max: CHARACTERS_MAX, character_names_max: NAMES_MAX, who_chars_max: WHO_MAX,
  parts_max: PARTS_MAX, turns_max: TURNS_MAX,
} = limits.reading_aids;

export const aidsKey = (sha256: string): string => `${UPLOADS}${sha256}.aids.v${VERSION}.json`;
export const sourceKey = (sha256: string): string => `${UPLOADS}${sha256}.aids-source.json`;

// Everything kept for a paper's aids, for when the paper is dropped.
export async function dropAids(env: Env, sha256: string): Promise<void> {
  const listed = await env.FILES.list({ prefix: `${UPLOADS}${sha256}.aid` });
  if (listed.objects.length) await env.FILES.delete(listed.objects.map((object) => object.key));
  await env.DB.prepare("DELETE FROM paper_aids WHERE paper_sha256 = ?").bind(sha256).run();
}

// That a paper's aids are kept, said where a list can read it (migration
// 0086): the file is in the bucket, which a list cannot ask row by row.
const noteKept = (env: Env, sha256: string): Promise<unknown> =>
  env.DB.prepare(`INSERT INTO paper_aids (paper_sha256, version, created_at) VALUES (?, ?, ?)
    ON CONFLICT (paper_sha256) DO UPDATE SET version = excluded.version, created_at = excluded.created_at WHERE version != excluded.version`)
    .bind(sha256, VERSION, new Date().toISOString()).run();

// Of these papers, the ones whose aids are kept: what a list of papers
// asks, to mark the rows that have them. Kept aids are anyone's to read,
// so that a paper has them is anyone's to know who can name it.
export const AIDED_MAX = 2000;
export async function aided(env: Env, given: unknown): Promise<string[] | null> {
  if (!Array.isArray(given) || given.length > AIDED_MAX || given.some((digest) => typeof digest !== "string" || !/^[0-9a-f]{64}$/.test(digest))) return null;
  const digests = [...new Set(given as string[])];
  const rows = await allIn<{ paper_sha256: string }>(env.DB, digests,
    (marks) => `SELECT paper_sha256 FROM paper_aids WHERE version = ? AND paper_sha256 IN (${marks})`, (part) => [VERSION, ...part]);
  return rows.map((row) => row.paper_sha256);
}

export function configured(env: Env): boolean {
  return Boolean(env.ANTHROPIC_API_KEY);
}

export interface PageText { page: number; text: string }

// The pages as a reader sent them: each a page number and its running
// text, in order, each once. Null when they are not that, or are more
// than is read.
export function pagesGiven(given: unknown): PageText[] | null {
  if (!Array.isArray(given) || !given.length || given.length > PAGES_MAX) return null;
  const pages: PageText[] = [];
  let total = 0;
  for (const entry of given) {
    if (!entry || typeof entry !== "object") return null;
    const { page, text } = entry as Row;
    if (!Number.isInteger(page) || (page as number) < 1 || (page as number) > 100000) return null;
    if (typeof text !== "string" || text.length > PAGE_MAX) return null;
    if (pages.length && (page as number) <= pages[pages.length - 1].page) return null;
    total += text.length;
    pages.push({ page: page as number, text });
  }
  if (total > TEXT_MAX || !pages.some((page) => /\p{L}{3}/u.test(page.text))) return null;
  return pages;
}

async function startedSince(db: D1Database, since: Date): Promise<number> {
  const row = await one<{ n: number }>(
    db, "SELECT count(*) AS n FROM jobs WHERE kind = ? AND status != 'failed' AND created_at >= ?", KIND, since.toISOString(),
  );
  return row?.n ?? 0;
}

export type Asked =
  | { status: "ready"; url: string }
  | { status: "pending" | "failed" }
  // None kept, and not this reader's to have prepared (mayPrepare). Kept
  // aids are anyone's to read.
  | { status: "off" }
  // None kept. `can_prepare` says whether asking with the pages would set
  // the writing going; `why` says why not, in words for the reader.
  // `auto` says the reader need not ask: they put the paper on a shelf of
  // theirs that asks for it, or in a project that does, and it waits only
  // for its text.
  | { status: "none"; can_prepare: boolean; why?: string; auto?: true };

// Whether a reader may have this paper's aids prepared. The admin chooses
// who (migration 0075, the admin page's Aids): a person, for the papers
// kept in their own nook; and a project, for the papers it holds, which
// anyone signed in may then have prepared, a member or not. An admin may
// anywhere. "nook" is a chosen person asking about a paper that is not in
// their nook: theirs to prepare once it is.
async function mayPrepare(env: Env, sha256: string, user: User | null): Promise<"yes" | "nook" | "no"> {
  if (!user) return "no";
  if (user.is_admin) return "yes";
  if (await one(env.DB, `SELECT 1 FROM project_papers pp JOIN projects p ON p.uuid = pp.project_uuid
      WHERE pp.paper_sha256 = ? AND p.deleted_at IS NULL AND p.can_prepare_aids = 1 LIMIT 1`, sha256)) return "yes";
  if (!user.can_prepare_aids) return "no";
  return (await one(env.DB, "SELECT 1 FROM copies WHERE paper_sha256 = ? AND user_uuid = ? AND deleted_at IS NULL AND kept", sha256, user.uuid)) ? "yes" : "nook";
}

// Whether a user's shelves may ask for the aids of what is put on them
// (migration 0082): theirs to say while they are someone who has aids
// prepared for their own nook, and while there is a Claude to ask.
export const shelvesMayAsk = (env: Env, user: User): boolean => configured(env) && Boolean(user.is_admin || user.can_prepare_aids);

// Whether a project that holds this paper asks for the aids of what is
// put in it (migration 0085): the admin's to say, of a project chosen to
// have aids prepared.
const projectAsks = async (env: Env, sha256: string): Promise<boolean> =>
  Boolean(await one(env.DB, `SELECT 1 FROM project_papers pp JOIN projects p ON p.uuid = pp.project_uuid
    WHERE pp.paper_sha256 = ? AND p.deleted_at IS NULL AND p.can_prepare_aids = 1 AND p.aids_auto = 1 LIMIT 1`, sha256));

// The statement that makes a paper wait for its aids when the project it
// was just put in asks for them, for the member who put it there; none
// when the project does not ask. Their browser sends the text.
export async function wantedByProject(env: Env, project: { uuid: string }, sha256: string, user: User, at: string): Promise<D1PreparedStatement[]> {
  if (!configured(env)) return [];
  if (!(await one(env.DB, "SELECT 1 FROM projects WHERE uuid = ? AND deleted_at IS NULL AND can_prepare_aids = 1 AND aids_auto = 1", project.uuid))) return [];
  return [env.DB.prepare("INSERT OR IGNORE INTO aids_wanted (user_uuid, paper_sha256, created_at) VALUES (?, ?, ?)").bind(user.uuid, sha256, at)];
}

// A paper waits for its aids when it was put on such a shelf
// (sync/write.ts, aidsWanted) or in such a project (wantedByProject). It
// stops waiting when the writing is set going, or when whoever it waits
// for says there is nothing to prepare.
const waits = async (env: Env, sha256: string, user: User): Promise<boolean> =>
  Boolean(await one(env.DB, "SELECT 1 FROM aids_wanted WHERE user_uuid = ? AND paper_sha256 = ?", user.uuid, sha256));

export async function forgetWanted(env: Env, sha256: string, user: User): Promise<void> {
  await env.DB.prepare("DELETE FROM aids_wanted WHERE user_uuid = ? AND paper_sha256 = ?").bind(user.uuid, sha256).run();
}

// How a paper's aids stand, without starting anything.
export async function aidsFor(env: Env, sha256: string, user: User | null): Promise<Asked> {
  if (await env.FILES.head(aidsKey(sha256))) {
    // Aids kept before the table was are noted when a reader opens them.
    await noteKept(env, sha256);
    return { status: "ready", url: `/${aidsKey(sha256)}` };
  }
  const may = await mayPrepare(env, sha256, user);
  if (may === "no") return { status: "off" };
  if (!configured(env)) return { status: "none", can_prepare: false, why: "Reading aids are not set up on this Papol." };
  if (may === "nook") return { status: "none", can_prepare: false, why: "Add this paper to your nook to prepare its reading aids." };
  const last = await one<{ status: string; created_at: string }>(env.DB, 'SELECT status, created_at FROM jobs WHERE "key" = ? ORDER BY created_at DESC LIMIT 1', `${KIND}:${sha256}`);
  if (last && (last.status === "queued" || last.status === "running")) return { status: "pending" };
  if (last?.status === "failed" && Date.parse(last.created_at) > Date.now() - 10 * 60 * 1000) return { status: "failed" };
  return { status: "none", can_prepare: true, ...(user && await waits(env, sha256, user) && (shelvesMayAsk(env, user) || await projectAsks(env, sha256)) ? { auto: true as const } : {}) };
}

// Set the writing going, from the pages a reader sent. Says how the
// aids stand afterwards; null when the pages are not a paper's text.
export async function prepareAids(env: Env, sha256: string, user: User, given: unknown): Promise<Asked | null> {
  const standing = await aidsFor(env, sha256, user);
  // A try that failed a moment ago may be made again by asking again.
  if (standing.status === "ready" || standing.status === "pending" || standing.status === "off") return standing;
  if (standing.status === "none" && !standing.can_prepare) return standing;
  const pages = pagesGiven(given);
  if (!pages) {
    // A paper with no text to read has nothing to wait for.
    await forgetWanted(env, sha256, user);
    return null;
  }
  const at = new Date();
  const month = new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), 1));
  if ((await startedSince(env.DB, month)) >= PER_MONTH) {
    return { status: "none", can_prepare: false, why: "Papol has prepared all the reading aids it can this month." };
  }
  await env.FILES.put(sourceKey(sha256), JSON.stringify({ pages }), { httpMetadata: { contentType: "application/json" } });
  const job = enqueue(env.DB, KIND, { sha256 }, { key: `${KIND}:${sha256}`, userUuid: user.uuid });
  // Set going, it waits for nobody: one try is made for a paper a shelf
  // asked for, and after it the aids are asked for by hand.
  await batch(env.DB, [job.statement, env.DB.prepare("DELETE FROM aids_wanted WHERE paper_sha256 = ?").bind(sha256)]);
  await wake(env, [job.uuid]);
  return { status: "pending" };
}

// ---------------------------------------------------------------- Claude

// `within`: the words around the phrase, when the page prints the phrase
// more than once and the first is not the one meant.
export interface Gloss { page: number; phrase: string; note: string; within?: string }
// `page` and `phrase` are the one place the card is opened from: the
// first passage that leans on what it explains.
export interface Card { id: string; title: string; body: string[]; page: number; phrase: string }
// `name` is what the character is best known by; `names` is every form
// the text prints for them and for nobody else, `name` among them when
// the text prints it.
// `page` is the first page that prints one of the names: where the
// character comes in.
export interface Character { id: string; name: string; names: string[]; who: string; page: number }
// A part of a story, from the words it begins on (`page`, `phrase`) to
// where the next begins; and a moment the story turns on, at its words.
export interface Part { title: string; note: string; page: number; phrase: string }
export interface Turn { title: string; note: string; page: number; phrase: string }
// A story's shape, in reading order. Both empty for a text that tells none.
export interface Structure { parts: Part[]; turns: Turn[] }
export interface Aids { version: number; model: string; glosses: Gloss[]; cards: Card[]; characters: Character[]; structure: Structure }

const SYSTEM = `You prepare reading aids for a general reader, shown inside a reading app. The reader is a capable adult who does not share the cultural and historical background the text takes for granted: they may come from another country, another language, another generation or another walk of life than the people the author wrote for, and the language of the text is often not their first. The text may be of any kind and any time. Such a reader gets stuck on two things: words, expressions and references they do not know, and customs, institutions or events that a sentence quietly depends on. Your aids are laid over the pages of the text you are given. Their job is to keep the reader in the text, so each one is short, plain and exact.

Judge what needs an aid by what an intelligent outsider to the text's world would miss, not by how old the text is: a recent text set in a particular country, community, profession or subculture can need as many as a hundred-year-old one, and a text that asks for no background of its reader needs none.

You write four kinds of aid.

1. Word glosses. A gloss marks a word or expression (one to six words) that such a reader is likely not to know, or would take in the wrong sense. Think of a fluent reader who learned the language as an adult: they have the everyday words, and they lose the sentence at a word they never met or an expression that means more than its words say, whether it is rare vocabulary, an idiom, a turn of phrase of the period, or a passing reference the author expects them to recognise. Gloss those generously, vocabulary and expressions alike; when in doubt, gloss, since an underline the reader does not need costs them nothing. The note says in a sentence or two what it means in this sentence, without repeating the word. Example: for "stags" in a story about a 1920 dance, the note is "A young man at a dance without a date, expected to ask many girls to dance."
A whole text has at most about six hundred glosses: in a book too long to gloss this freely, spread them over the whole of it and keep the ones the reader could least do without.
The phrase of a gloss is only the words the note explains, because exactly those words are underlined for the reader: "butterflies", not "butterflies with whom"; "bum time", not "She has a bum time". An expression is marked whole where the page prints its words together, and by its main words where other words come between them. Each gloss also has "within": when the phrase is printed more than once on its page, the few words around the use you mean, copied from the page and containing the phrase, so that the right one is underlined; otherwise an empty string.
Gloss a word or an expression where the text first uses it in that sense, and again only if it returns many pages later. Do not gloss the everyday words that anyone who reads the language at all knows.

2. Context cards. A card is for a custom, institution, social rule, belief, event or piece of history that the reader must understand to see what is going on in a passage, and that a dictionary note cannot carry. A text has few of these: a short story may have three to eight, and a text that leans on nothing unfamiliar has none. Each card has:
- a title: the name of the custom or background, a few words, such as "Cutting in".
- a body: two or three short paragraphs of plain explanation, written for someone who has never heard of it. Facts only, as a careful historian would give them; say less if you are not sure.
- page and phrase: the one place the card is opened from, which is the first passage in the text that the reader cannot follow without this background. Quote from that page the few words (about three to twelve) that carry the dependence, not the whole sentence. Those words are tinted on the page, and pressing them opens the card.
Each background is explained once. A later passage that leans on a background already explained gets no second card; a gloss can carry whatever is new there. Give each card a subject of its own, using your judgement about where one background ends and the next begins, and whether two that touch are better told as one card.

3. Characters. A reader who puts a text down and takes it up again, or who meets many unfamiliar names at once, loses track of who is who. For every person the text follows (in a story, each character who is named and comes back or matters; in a memoir or a history, the people the telling returns to), say who they are. A text that follows no people, such as a scientific paper or an essay of argument, has no characters: authors, people cited and people mentioned in passing are not characters. Each character has:
- name: the name the reader would best know them by, such as "Bernice" or "Mrs. Harvey".
- names: every form of the name that the text prints for this person, each copied exactly from the text: the first name, the surname, a title with the surname, a nickname ("Marjorie", "Marjorie Harvey", "Miss Harvey"). The reader can press any printing of any of these anywhere in the text and is shown this character, so list a form only when the text uses it for this person and for nobody else: leave out a surname or title two characters share, and leave out pronouns and plain descriptions such as "her cousin" or "the doctor". A name that is also a common word ("Rose", "Will") is listed only as the text prints it for the person.
- who: two or three plain sentences saying who this person is, as someone who has just met them in the text needs to know it: their relation to the other people, their place in the world of the text, and what marks them out. It must be safe to read at the character's first appearance: say nothing of what happens to them or what they do later in the text, and nothing the text holds back as a surprise.
A character's name is not also glossed.

4. The shape of the story. A reader of a long story wants to see how it is built: the parts it is told in, and where it turns. The app draws this as a map along a bar that stands for the whole text, and in the margins of the pages, which the reader sees from the first page, before they have finished. Only a text that tells a story has a shape (fiction, a memoir, a history told as events): for any other text both lists are empty.
- parts: the story divided, from its first words to its last, into the stretches it is told in: a scene or a run of scenes in one place and time, a movement of the plot. A short story has three to eight; a book has at most about twenty-five. Where the text divides itself into chapters or numbered parts, follow them, grouping neighbours when there are more than that. Each part has a title, a few words naming it by its place, occasion or business ("The Saturday dance", "The quarrel upstairs"); a note, one plain sentence saying where we are, who is there and what the part is concerned with; and page and phrase, the first words of the part (about three to ten), copied from the page it begins on. The first part begins at the story's first words, and each part runs until the next begins.
- turns: the few moments on which the story changes direction: what sets it going, the reversals, the crisis, the close. A short story has two to five; a book has at most about ten. Each has a title, a few words naming the moment ("The dare", "The first lie"); a note, one plain sentence saying what changes in the story's direction here; and page and phrase, the few words (about three to ten) on which it happens.
The map is read by people who have not finished the text. So a title and a note say what a part or a moment is, never how it comes out: nothing of what follows from it, and nothing the text holds back as a surprise. A part's or a turn's phrase may overlap a gloss or a card: nothing is drawn on the words themselves.

Rules for every phrase you mark, gloss or place:
- It is copied character for character from one page of the text, with the same spelling, punctuation and capitals, and it lies wholly on the page you name. If a sentence runs over a page break, mark only the part on one page.
- A card's phrase is found once on its page: lengthen it by a word or two if it would not be. A gloss is never lengthened for that: its "within" says which use is meant.
- A gloss phrase and a card phrase never overlap.
- The phrase a part or a turn begins on is found once on its page: lengthen it by a word or two if it would not be.

Explain a culture's attitudes as they were, plainly and without either excusing or lecturing. Write in plain, modern English. Do not summarise the text and do not give away what happens later than the place being explained.`;

// A part of the story or a moment it turns on: a place, named.
const PLACE = {
  type: "object",
  additionalProperties: false,
  required: ["title", "note", "page", "phrase"],
  properties: { title: { type: "string" }, note: { type: "string" }, page: { type: "integer" }, phrase: { type: "string" } },
};

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["glosses", "cards", "characters", "parts", "turns"],
  properties: {
    parts: { type: "array", items: PLACE },
    turns: { type: "array", items: PLACE },
    characters: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["name", "names", "who"],
        properties: { name: { type: "string" }, names: { type: "array", items: { type: "string" } }, who: { type: "string" } },
      },
    },
    glosses: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["page", "phrase", "within", "note"],
        properties: { page: { type: "integer" }, phrase: { type: "string" }, within: { type: "string" }, note: { type: "string" } },
      },
    },
    cards: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["title", "body", "page", "phrase"],
        properties: {
          title: { type: "string" },
          body: { type: "array", items: { type: "string" } },
          page: { type: "integer" },
          phrase: { type: "string" },
        },
      },
    },
  },
};

const userTurn = (pages: PageText[]): string => [
  "Here is the text, page by page. Prepare its word glosses, its context cards, its characters and, if it tells a story, the story's shape.",
  "",
  ...pages.map(({ page, text }) => `<page number="${page}">\n${text}\n</page>`),
].join("\n");

interface Written {
  glosses?: { page?: unknown; phrase?: unknown; within?: unknown; note?: unknown }[];
  cards?: { title?: unknown; body?: unknown; page?: unknown; phrase?: unknown }[];
  characters?: { name?: unknown; names?: unknown; who?: unknown }[];
  parts?: { title?: unknown; note?: unknown; page?: unknown; phrase?: unknown }[];
  turns?: { title?: unknown; note?: unknown; page?: unknown; phrase?: unknown }[];
}

// What Claude answered, as the JSON the format asks for. Streamed, since
// a long story's aids take minutes to write.
async function ask(env: Env, pages: PageText[]): Promise<Written> {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  let message;
  try {
    message = await client.beta.messages.stream({
      model: MODEL,
      max_tokens: MAX_TOKENS,
      thinking: { type: "adaptive" },
      output_config: { effort: EFFORT, format: { type: "json_schema", schema: SCHEMA } },
      // A request the model declines is taken up by the one the API
      // names for it, inside the same call.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM,
      messages: [{ role: "user", content: userTurn(pages) }],
    }).finalMessage();
  } catch (error) {
    meter("anthropic", "reading_aids", error instanceof Anthropic.RateLimitError ? { throttled: true } : { ok: false });
    if (error instanceof Anthropic.AuthenticationError) throw new JobError("ANTHROPIC_API_KEY was refused");
    if (error instanceof Anthropic.RateLimitError) throw new JobError("Claude is busy; try again in a little while");
    if (error instanceof Anthropic.APIError) throw new JobError(`Claude could not be asked (${error.status ?? "no answer"})`);
    throw error;
  }
  // Counted before it is judged: an answer that is not kept was paid for
  // all the same. The model is the one that answered, which a fallback
  // makes another than the one asked.
  const { input_tokens: input, output_tokens: output, cache_creation_input_tokens: cacheWrite, cache_read_input_tokens: cacheRead } = message.usage;
  meter("anthropic", "reading_aids", {
    input_tokens: input + (cacheWrite ?? 0) + (cacheRead ?? 0), output_tokens: output,
    cost_micros: tokenCost(message.model, { input, output, cacheWrite: cacheWrite ?? 0, cacheRead: cacheRead ?? 0 }),
  });
  if (message.stop_reason === "refusal") throw new JobError("Claude declined to annotate this text");
  if (message.stop_reason === "max_tokens") throw new JobError("The aids for this text ran too long to keep");
  const text = message.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("");
  try {
    return JSON.parse(text) as Written;
  } catch {
    throw new JobError("Claude's answer was not the aids it was asked for");
  }
}

// Text as a phrase is looked for in it: spacing, case, hyphens and the
// shape of quotes aside; a word broken over a line ("terrify- ing") is
// the word whole. The viewer's `foldAidText` (readingAids.js).
export const plain = (text: string): string => text.normalize("NFKC")
  .replace(/[\u2018\u2019\u201B\u2032]/g, "'").replace(/[\u201C\u201D\u201F\u2033]/g, '"')
  .replace(/[\u2010-\u2015\u2212]/g, "-").replace(/\s+/g, " ")
  .replace(/(?<=\p{L})- (?=\p{L})/gu, "").replace(/-/g, "")
  .replace(/ +/g, " ").trim().toLowerCase();

const line = (value: unknown, max: number): string => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");

const slug = (title: string): string => title.normalize("NFKD").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 48) || "card";

// What is kept of what was written: every gloss and card whose phrase
// its page prints, with its words held to length. A card with nothing to
// say is not kept, nor is one under a title a card before it has: a
// background is explained once. Cards are kept in reading order. Nor is
// a character none of whose
// names the text prints as a word of its own; a name is one character's,
// the first to claim it. A part or a turn is kept where its page prints
// the words it begins on, in reading order, one to a place.
export function kept(written: Written, pages: PageText[]): { glosses: Gloss[]; cards: Card[]; characters: Character[]; structure: Structure } {
  const printed = new Map(pages.map(({ page, text }) => [page, plain(text)]));
  const prints = (page: unknown, phrase: string): page is number =>
    typeof page === "number" && phrase.length > 0 && Boolean(printed.get(page)?.includes(plain(phrase)));
  const glosses: Gloss[] = [];
  const marked = new Set<string>();
  for (const gloss of Array.isArray(written.glosses) ? written.glosses : []) {
    const phrase = line(gloss?.phrase, PHRASE_MAX);
    const note = line(gloss?.note, NOTE_MAX);
    if (!note || !prints(gloss?.page, phrase)) continue;
    // Kept only when it does say where: printed on the page, the phrase inside it.
    const around = line(gloss?.within, 240);
    const within = around && plain(around) !== plain(phrase) && plain(around).includes(plain(phrase)) && prints(gloss.page, around) ? around : "";
    const mark = `${gloss.page}:${plain(phrase)}:${plain(within)}`;
    if (marked.has(mark)) continue;
    marked.add(mark);
    glosses.push({ page: gloss.page, phrase, note, ...(within ? { within } : {}) });
  }
  const cards: Card[] = [];
  const ids = new Set<string>();
  const titled = new Set<string>();
  const writtenCards = (Array.isArray(written.cards) ? written.cards : [])
    .filter((card) => typeof card?.page === "number")
    .map((card, at) => ({ card, at }))
    .sort((a, b) => (a.card.page as number) - (b.card.page as number) || a.at - b.at);
  for (const { card } of writtenCards) {
    const title = line(card.title, 80);
    const body = (Array.isArray(card.body) ? card.body : []).map((paragraph) => line(paragraph, 900)).filter(Boolean).slice(0, 4);
    const phrase = line(card.phrase, 600);
    if (!title || !body.length || !prints(card.page, phrase) || titled.has(plain(title))) continue;
    titled.add(plain(title));
    let id = slug(title);
    for (let n = 2; ids.has(id); n += 1) id = `${slug(title)}-${n}`;
    ids.add(id);
    cards.push({ id, title, body, page: card.page, phrase });
  }
  // The first page that prints a name as a word or words of its own
  // ("Tom", not the start of "Tomorrow"); 0 where none does.
  const named = (name: string): number => {
    const wanted = plain(name);
    if (!/[\p{L}\p{N}]/u.test(wanted)) return 0;
    for (const [page, text] of printed) {
      for (let at = text.indexOf(wanted); at >= 0; at = text.indexOf(wanted, at + 1)) {
        if (!/[\p{L}\p{N}]/u.test(text[at - 1] ?? " ") && !/[\p{L}\p{N}]/u.test(text[at + wanted.length] ?? " ")) return page;
      }
    }
    return 0;
  };
  const characters: Character[] = [];
  const claimed = new Set<string>();
  for (const character of Array.isArray(written.characters) ? written.characters : []) {
    if (characters.length >= CHARACTERS_MAX) break;
    const name = line(character?.name, PHRASE_MAX);
    const who = line(character?.who, WHO_MAX);
    if (!name || !who) continue;
    const names: string[] = [];
    let page = 0;
    for (const given of [name, ...(Array.isArray(character?.names) ? character.names : [])]) {
      const form = line(given, PHRASE_MAX);
      const first = names.length >= NAMES_MAX || !form || claimed.has(plain(form)) ? 0 : named(form);
      if (!first) continue;
      claimed.add(plain(form));
      names.push(form);
      page = page ? Math.min(page, first) : first;
    }
    if (!names.length) continue;
    let id = slug(name);
    for (let n = 2; ids.has(id); n += 1) id = `${slug(name)}-${n}`;
    ids.add(id);
    characters.push({ id, name, names, who, page });
  }
  const places = (given: unknown, max: number): Part[] => {
    const found: (Part & { at: number })[] = [];
    for (const place of Array.isArray(given) ? given : []) {
      const title = line(place?.title, 80);
      const phrase = line(place?.phrase, 240);
      if (!title || !prints(place?.page, phrase)) continue;
      const at = printed.get(place.page)!.indexOf(plain(phrase));
      if (found.some((other) => other.page === place.page && other.at === at)) continue;
      found.push({ title, note: line(place?.note, NOTE_MAX), page: place.page, phrase, at });
    }
    return found.sort((a, b) => a.page - b.page || a.at - b.at).slice(0, max).map(({ at, ...place }) => place);
  };
  const parts = places(written.parts, PARTS_MAX);
  // One part is no division, and moments with no parts have no map to stand on.
  const structure: Structure = parts.length > 1 ? { parts, turns: places(written.turns, TURNS_MAX) } : { parts: [], turns: [] };
  return { glosses, cards, characters, structure };
}

export async function readingAidsJob(env: Env, payload: Row): Promise<{ glosses: number; cards: number; characters: number; parts: number }> {
  const sha256 = String(payload.sha256 ?? "");
  if (await env.FILES.head(aidsKey(sha256))) return { glosses: 0, cards: 0, characters: 0, parts: 0 };
  if (!configured(env)) throw new JobError("Reading aids are not set up");
  const source = await env.FILES.get(sourceKey(sha256));
  const pages = pagesGiven(source ? (await source.json<{ pages?: unknown }>().catch(() => null))?.pages : null);
  if (!pages) throw new JobError("The paper's text was not kept to be read");
  const { glosses, cards, characters, structure } = kept(await ask(env, pages), pages);
  const aids: Aids = { version: VERSION, model: MODEL, glosses, cards, characters, structure };
  await env.FILES.put(aidsKey(sha256), JSON.stringify(aids), { httpMetadata: { contentType: "application/json" } });
  await noteKept(env, sha256);
  await env.FILES.delete(sourceKey(sha256));
  return { glosses: glosses.length, cards: cards.length, characters: characters.length, parts: structure.parts.length };
}
