// What Papol has told a user once, or been told by them: the Learn Papol
// cards they have seen, the return pill hidden, "Don't show again" on a
// notice (shared/featureStates.js names them all). These rows are what
// decides whether a signed-in user is shown a hint, on whichever device
// they are; a device asks for them as it opens and shows no hint before
// it has the answer.
//
// A device says a hint was dismissed, or brought back, as it happens, and
// what it could not send is sent later; so the change made last wins, by
// when it was made, not by when it arrived. A time ahead of the server's
// clock is taken as now, so a fast clock cannot pin an answer.

import limits from "../../../config/app_limits.json";
import { currentUser } from "../auth";
import { all, batch, one, statement, type Row } from "../db";
import { json, readJson, refuse, type Router } from "../http";

const DAY_MS = 24 * 60 * 60_000;
const NAME = /^[a-z][a-z0-9_.]{0,63}$/i;

export interface HintChange {
  hint: string;
  dismissed: boolean;
  at: string;
}

// A change as a device sent it, or null for one that cannot be true.
export function hintChangeOf(raw: unknown, at = Date.now()): HintChange | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Row;
  if (typeof row.hint !== "string" || !NAME.test(row.hint)) return null;
  if (typeof row.dismissed !== "boolean") return null;
  if (typeof row.at !== "string" || row.at.length > 40) return null;
  const made = Date.parse(row.at);
  if (!Number.isFinite(made) || made < at - limits.user_state.age_days_max * DAY_MS) return null;
  return { hint: row.hint, dismissed: row.dismissed, at: new Date(Math.min(made, at)).toISOString() };
}

export function userHintRoutes(router: Router) {
  // Every hint the user has answered, and whose they are: a device that
  // last held another account's takes these whole.
  router.on("GET", "/api/user-hints", async ({ request, env }) => {
    const user = await currentUser(request, env);
    const rows = await all<{ hint: string; dismissed: number; at: string }>(env.DB,
      "SELECT hint, dismissed, at FROM user_hints WHERE user_uuid = ? ORDER BY hint", user.uuid);
    return json({
      user_uuid: user.uuid,
      hints: rows.map((row) => ({ hint: row.hint, dismissed: row.dismissed === 1, at: row.at })),
    });
  });

  // Changes, each kept only if it was made after the one already held.
  // What cannot be true is let go and counted, so an outbox can empty
  // itself of it.
  router.on("POST", "/api/user-hints", async ({ request, env }) => {
    const user = await currentUser(request, env);
    const data = await readJson<Row>(request);
    if (!Array.isArray(data.changes)) refuse(400, "changes must be a list");
    if (data.changes.length > limits.user_state.changes_per_request) {
      refuse(400, `At most ${limits.user_state.changes_per_request} changes at a time`);
    }
    const at = Date.now();
    const kept = data.changes.map((c) => hintChangeOf(c, at)).filter((c): c is HintChange => c != null);
    if (kept.length) {
      const held = await one<{ n: number }>(env.DB, "SELECT count(*) AS n FROM user_hints WHERE user_uuid = ?", user.uuid);
      if ((held?.n ?? 0) + kept.length > limits.user_state.hints_max) refuse(400, `At most ${limits.user_state.hints_max} hints`);
    }
    await batch(env.DB, kept.map((c) => statement(env.DB,
      `INSERT INTO user_hints (user_uuid, hint, dismissed, at) VALUES (?, ?, ?, ?)
       ON CONFLICT (user_uuid, hint) DO UPDATE SET dismissed = excluded.dismissed, at = excluded.at
       WHERE excluded.at > user_hints.at`,
      user.uuid, c.hint, c.dismissed ? 1 : 0, c.at)));
    return json({ recorded: kept.length, skipped: data.changes.length - kept.length });
  });
}
