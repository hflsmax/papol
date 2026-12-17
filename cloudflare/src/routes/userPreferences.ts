// What a user has answered or chosen, kept with their account. Most are
// hints, what Papol has told a user once or been told by them: the Learn
// Papol cards they have seen, the return pill hidden, "Don't show again"
// on a notice (shared/featureStates.js describes them all); each is true
// once dismissed and false when brought back. The rest are choices with
// a word for an answer. config/user_preferences.json names every hint
// and every choice with the words it may be, and nothing else is kept:
// a user has at most a row for each. These rows are the only
// place they are kept: a window asks for them as it opens, shows no hint
// before it has the answer, and says of each change as it happens.
//
// The change made last wins, by when it was made. A time ahead of the
// server's clock is taken as now, so a fast clock cannot pin an answer.

import limits from "../../../config/app_limits.json";
import known from "../../../config/user_preferences.json";
import { currentUser } from "../auth";
import { all, batch, statement, type Row } from "../db";
import { json, readJson, refuse, type Router } from "../http";

const DAY_MS = 24 * 60 * 60_000;
// What the last column of a nook's papers says, and so lists them by
// (frontend/src/nookColumn.js); the nook itself gives it back
// (routes/nook.ts).
export const NOOK_COLUMN = "nook.column";

const HINTS = new Set<string>(known.hints);
const CHOICES: Record<string, string[]> = known.choices;

export interface PreferenceChange {
  name: string;
  value: boolean | string;
  at: string;
}

// A change as a device sent it, or null for one that cannot be true.
export function preferenceChangeOf(raw: unknown, at = Date.now()): PreferenceChange | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Row;
  if (typeof row.name !== "string") return null;
  const words = Object.hasOwn(CHOICES, row.name) ? CHOICES[row.name] : null;
  if (words ? typeof row.value !== "string" || !words.includes(row.value) : !HINTS.has(row.name) || typeof row.value !== "boolean") return null;
  if (typeof row.at !== "string" || row.at.length > 40) return null;
  const made = Date.parse(row.at);
  if (!Number.isFinite(made) || made < at - limits.user_state.age_days_max * DAY_MS) return null;
  return { name: row.name, value: row.value as boolean | string, at: new Date(Math.min(made, at)).toISOString() };
}

// A choice as its row holds it, or its first word where there is no row
// or the row holds a word it may no longer be.
export function choiceOf(name: string, held: unknown): string {
  const words = CHOICES[name];
  let value: unknown = null;
  try { value = typeof held === "string" ? JSON.parse(held) : null; } catch { /* not JSON: no choice */ }
  return typeof value === "string" && words.includes(value) ? value : words[0];
}

export function userPreferenceRoutes(router: Router) {
  // Everything the user has answered or chosen.
  router.on("GET", "/api/user-preferences", async ({ request, env }) => {
    const user = await currentUser(request, env);
    const rows = await all<{ name: string; value: string; at: string }>(env.DB,
      "SELECT name, value, at FROM user_preferences WHERE user_uuid = ? ORDER BY name", user.uuid);
    return json({
      user_uuid: user.uuid,
      preferences: rows.map((row) => ({ name: row.name, value: JSON.parse(row.value), at: row.at })),
    });
  });

  // Changes, each kept only if it was made after the one already held.
  // What cannot be true is let go and counted.
  router.on("POST", "/api/user-preferences", async ({ request, env }) => {
    const user = await currentUser(request, env);
    const data = await readJson<Row>(request);
    if (!Array.isArray(data.changes)) refuse(400, "changes must be a list");
    if (data.changes.length > limits.user_state.changes_per_request) {
      refuse(400, `At most ${limits.user_state.changes_per_request} changes at a time`);
    }
    const at = Date.now();
    const kept = data.changes.map((c) => preferenceChangeOf(c, at)).filter((c): c is PreferenceChange => c != null);
    await batch(env.DB, kept.map((c) => statement(env.DB,
      `INSERT INTO user_preferences (user_uuid, name, value, at) VALUES (?, ?, ?, ?)
       ON CONFLICT (user_uuid, name) DO UPDATE SET value = excluded.value, at = excluded.at
       WHERE excluded.at > user_preferences.at`,
      user.uuid, c.name, JSON.stringify(c.value), c.at)));
    return json({ recorded: kept.length, skipped: data.changes.length - kept.length });
  });
}
