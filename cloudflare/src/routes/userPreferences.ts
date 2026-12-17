// What a user has answered or chosen, kept with their account. Most are
// hints, what Papol has told a user once or been told by them: the Learn
// Papol cards they have seen, the return pill hidden, "Don't show again"
// on a notice (shared/featureStates.js names them all); each is true
// once dismissed and false when brought back. The rest are choices with
// a word for an answer, named in CHOICES below. These rows are the only
// place they are kept: a window asks for them as it opens, shows no hint
// before it has the answer, and says of each change as it happens.
//
// The change made last wins, by when it was made. A time ahead of the
// server's clock is taken as now, so a fast clock cannot pin an answer.

import limits from "../../../config/app_limits.json";
import { currentUser } from "../auth";
import { all, batch, one, statement, type Row } from "../db";
import { json, readJson, refuse, type Router } from "../http";

const DAY_MS = 24 * 60 * 60_000;
const NAME = /^[a-z][a-z0-9_.]{0,63}$/i;

// What the last column of a nook's papers says, and so lists them by
// (frontend/src/nookColumn.js); the nook itself gives it back
// (routes/nook.ts).
export const NOOK_COLUMN = "nook.column";
export const NOOK_COLUMNS = ["added", "read"];

// The choices, and the words each may be. Any other name is a hint.
const CHOICES: Record<string, string[]> = { [NOOK_COLUMN]: NOOK_COLUMNS };

export interface PreferenceChange {
  name: string;
  value: boolean | string;
  at: string;
}

// A change as a device sent it, or null for one that cannot be true.
export function preferenceChangeOf(raw: unknown, at = Date.now()): PreferenceChange | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Row;
  if (typeof row.name !== "string" || !NAME.test(row.name)) return null;
  const words = CHOICES[row.name];
  if (words ? typeof row.value !== "string" || !words.includes(row.value) : typeof row.value !== "boolean") return null;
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
    if (kept.length) {
      const held = await one<{ n: number }>(env.DB, "SELECT count(*) AS n FROM user_preferences WHERE user_uuid = ?", user.uuid);
      if ((held?.n ?? 0) + kept.length > limits.user_state.preferences_max) refuse(400, `At most ${limits.user_state.preferences_max} preferences`);
    }
    await batch(env.DB, kept.map((c) => statement(env.DB,
      `INSERT INTO user_preferences (user_uuid, name, value, at) VALUES (?, ?, ?, ?)
       ON CONFLICT (user_uuid, name) DO UPDATE SET value = excluded.value, at = excluded.at
       WHERE excluded.at > user_preferences.at`,
      user.uuid, c.name, JSON.stringify(c.value), c.at)));
    return json({ recorded: kept.length, skipped: data.changes.length - kept.length });
  });
}
