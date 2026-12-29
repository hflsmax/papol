// What Papol asks of the services outside it, counted by who caused the
// asking.
//
// Some of what Papol does is done by somebody else, who charges for it or
// counts it: Claude writes reading aids, Google reads scanned pages, an
// email API sends the mail, CrossRef, OpenAlex and DataCite say what a
// paper is, Cloudflare's browser takes a page's picture, and a link's own
// site says what the link leads to. SERVICES names every one. Each call
// is noted where it is made (`meter`), and kept by the day, the user and
// the service (the `api_usage` table, migration 0058), for the admin's
// Usage page (routes/admin.ts).
//
// Who a call is for is not known where it is made, deep under a route or
// a job, so it is carried there: a request and a job each run `during` a
// scope (AsyncLocalStorage), which holds the user and gathers the calls,
// and writes them in one batch when the work is done. A request's user is
// whoever its route found signed in (auth.ts notes them); a route open to
// anyone finds nobody, and then the request's own credential is read when
// there is a call to write. A job's user is the one it was queued for. An
// email is its recipient's, said by the call itself.
//
// Counting never fails the work it counts: a write that cannot be made is
// logged and let go.

import { AsyncLocalStorage } from "node:async_hooks";

export interface Service {
  key: string;
  label: string;
  // What it is used for, in a line.
  purpose: string;
  // What `units` count for it, if anything; null when a call is the unit.
  unit: string | null;
  // How it charges or limits, in a line for the admin.
  terms: string;
  // The secrets it is off without.
  secrets: (keyof Env)[];
}

export const SERVICES: Service[] = [
  {
    key: "anthropic", label: "Claude", purpose: "Writes a paper's reading aids", unit: null,
    terms: "Paid by the token. Cost is the list price of the model that answered.", secrets: ["ANTHROPIC_API_KEY"],
  },
  {
    key: "google_ocr", label: "Google Document AI", purpose: "Reads a scanned paper's pages again", unit: "pages",
    terms: "Paid by the page. Cost is the list price of Enterprise Document OCR.", secrets: ["GOOGLE_OCR_KEY", "GOOGLE_OCR_PROCESSOR"],
  },
  {
    key: "browser", label: "Cloudflare Browser Rendering", purpose: "Takes a web page's picture for a board card", unit: "browser ms",
    terms: "Paid by browser time past the plan's free hours. Cost is the list price with no free hours taken off.", secrets: [],
  },
  {
    key: "resend", label: "Resend", purpose: "Sends email and keeps the record of it", unit: "emails",
    terms: "A monthly and a daily allowance of emails by plan, and a few requests a second.", secrets: ["EMAIL_API_URL", "EMAIL_API_KEY", "EMAIL_FROM"],
  },
  {
    key: "openalex", label: "OpenAlex", purpose: "Looks up a paper or a reference", unit: null,
    terms: "A daily allowance of requests, larger with a key. Free.", secrets: [],
  },
  {
    key: "crossref", label: "CrossRef", purpose: "Looks up a paper or a reference", unit: null,
    terms: "Free; requests are rate limited, less so with a contact address.", secrets: [],
  },
  {
    key: "datacite", label: "DataCite", purpose: "Looks up an arXiv paper by its DOI", unit: null,
    terms: "Free; requests are rate limited.", secrets: [],
  },
  {
    key: "link_preview", label: "Link previews", purpose: "Reads the page or embed a link in a thread or a video card leads to", unit: null,
    terms: "Free; each site limits how often it is asked (X, FxTwitter for a post on X whole, YouTube, Bluesky, Vimeo, TikTok, Reddit, and any page).", secrets: [],
  },
];

// List prices, in US dollars, as read on 2026-12-06. A model not listed
// here has no cost counted, only its tokens.
const TOKEN_PRICES: Record<string, { input: number; output: number }> = {
  // Dollars a million tokens.
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-opus-5": { input: 5, output: 25 },
  "claude-opus-4-8": { input: 5, output: 25 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-sonnet-5": { input: 2, output: 10 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
};
// Enterprise Document OCR: $1.50 a thousand pages, and $6 more with an
// add-on such as its math OCR. The first thousand pages a month are free,
// which is not taken off here.
const OCR_PAGE_MICROS = 1_500;
const OCR_MATH_PAGE_MICROS = 6_000;
// Browser Rendering: $0.09 a browser hour.
const BROWSER_HOUR_MICROS = 90_000;

// What Claude's answer cost, in millionths of a dollar. Tokens written to
// the cache are a quarter dearer than input, tokens read from it a
// twentieth of it.
export function tokenCost(model: string, tokens: { input: number; output: number; cacheWrite?: number; cacheRead?: number }): number {
  const price = TOKEN_PRICES[model] ?? TOKEN_PRICES[model.replace(/-\d{8}$/, "")];
  if (!price) return 0;
  return Math.round(tokens.input * price.input + tokens.output * price.output
    + (tokens.cacheWrite ?? 0) * price.input * 1.25 + (tokens.cacheRead ?? 0) * price.input * 0.05);
}
export const ocrCost = (pages: number, math: boolean): number => pages * (OCR_PAGE_MICROS + (math ? OCR_MATH_PAGE_MICROS : 0));
export const browserCost = (ms: number): number => Math.round((ms * BROWSER_HOUR_MICROS) / 3_600_000);

export interface Metered {
  // false: refused, or no answer came. Left out, the call went through.
  ok?: boolean;
  // Turned away for asking too often (a 429). Such a call has failed too.
  throttled?: boolean;
  // Requests made; one unless said.
  calls?: number;
  units?: number;
  input_tokens?: number;
  output_tokens?: number;
  cost_micros?: number;
  // Whose it is, where that is not whoever the work is for: a uuid, or
  // null for nobody.
  user?: string | null;
}

interface Entry { user: string | null | undefined; service: string; operation: string; calls: number; failures: number; throttled: number; units: number; input_tokens: number; output_tokens: number; cost_micros: number }

interface Scope { user: string | null; found: boolean; entries: Entry[] }

const scopes = new AsyncLocalStorage<Scope>();

// Note a call. Outside any scope there is nobody to write it and it is
// let go: every request and every job runs inside one.
export function meter(service: string, operation: string, what: Metered = {}): void {
  const scope = scopes.getStore();
  if (!scope) return;
  const failed = what.ok === false || what.throttled === true;
  const calls = what.calls ?? 1;
  scope.entries.push({
    user: what.user, service, operation, calls, failures: failed ? calls : 0, throttled: what.throttled ? calls : 0,
    units: what.units ?? 0, input_tokens: what.input_tokens ?? 0, output_tokens: what.output_tokens ?? 0, cost_micros: what.cost_micros ?? 0,
  });
}

// What an index is being asked for: a citation a reader opened, or else a
// paper's own details (when it is added, viewed, or its venue refreshed).
// Said around the work (`asking`), and read where the request is made, so
// that a user's citation lookups are counted apart from the rest.
export type Purpose = "citation" | "paper";
const purposes = new AsyncLocalStorage<Purpose>();
export const asking = <T>(purpose: Purpose, work: () => Promise<T>): Promise<T> => purposes.run(purpose, work);
export const askingFor = (): Purpose => purposes.getStore() ?? "paper";

// Whoever the work turned out to be for: the signed-in user a route found.
export function noteUser(uuid: string): void {
  const scope = scopes.getStore();
  if (scope) { scope.user = uuid; scope.found = true; }
}

// Answer a status as a call: a 429 was throttled, any other failure failed.
export const answered = (status: number, fine: (status: number) => boolean = (s) => s >= 200 && s < 300): Metered =>
  (status === 429 ? { throttled: true } : { ok: fine(status) });

export const dayOf = (at = new Date()): string => at.toISOString().slice(0, 10);

const NUMBERS = ["calls", "failures", "throttled", "units", "input_tokens", "output_tokens", "cost_micros"] as const;

async function write(db: D1Database, scope: Scope, who?: () => Promise<string | null>): Promise<void> {
  if (!scope.entries.length) return;
  const entries = scope.entries.splice(0);
  if (!scope.found && who && entries.some((entry) => entry.user === undefined)) scope.user = await who().catch(() => null);
  const day = dayOf();
  const sums = new Map<string, Entry>();
  for (const entry of entries) {
    const user = entry.user === undefined ? scope.user : entry.user;
    const key = `${user ?? ""}\n${entry.service}\n${entry.operation}`;
    const sum = sums.get(key);
    if (!sum) sums.set(key, { ...entry, user });
    else for (const name of NUMBERS) sum[name] += entry[name];
  }
  // One row a day for a user and what was asked, and one for nobody
  // (a null user): each kept single by its own index (migration 0065).
  const kept = (user: string | null) => (user
    ? "ON CONFLICT (user_uuid, day, service, operation) WHERE user_uuid IS NOT NULL"
    : "ON CONFLICT (day, service, operation) WHERE user_uuid IS NULL");
  await db.batch([...sums.values()].map((sum) => db.prepare(
    `INSERT INTO api_usage (day, user_uuid, service, operation, ${NUMBERS.join(", ")}) VALUES (?, ?, ?, ?, ${NUMBERS.map(() => "?").join(", ")})
     ${kept(sum.user || null)} DO UPDATE SET ${NUMBERS.map((name) => `${name} = ${name} + excluded.${name}`).join(", ")}`,
  ).bind(day, sum.user || null, sum.service, sum.operation, ...NUMBERS.map((name) => sum[name]))));
}

// Run a piece of work, a request or a job, counting what it asks of the
// services outside. `user` is who it is for when that is known at the
// start; `who` finds them afterwards when it was not and something was
// asked.
export async function during<T>(env: Env, work: () => Promise<T>, { user = null, who }: { user?: string | null; who?: () => Promise<string | null> } = {}): Promise<T> {
  const scope: Scope = { user, found: user !== null, entries: [] };
  try {
    return await scopes.run(scope, work);
  } finally {
    await write(env.DB, scope, who).catch((error) => console.error("Usage could not be written:", error));
  }
}
