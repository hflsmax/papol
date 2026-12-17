// Where a user left each paper, shared between their devices. (What they
// have answered or chosen are rows of their own,
// routes/userPreferences.ts.) Each device keeps its own copy in its
// storage, and sends a change here when it can (shared/userState.js);
// here the change made last wins, by when it was made, not by when it
// arrived, so a change sent late from a device that was offline does not
// undo one made since elsewhere. A time ahead of the server's clock is
// taken as now, so a fast clock cannot pin a place.

import limits from "../../../config/app_limits.json";
import { currentUser } from "../auth";
import { allIn, batch, one, statement, type Row } from "../db";
import { DIGEST } from "../files";
import { json, readJson, refuse, type Router } from "../http";

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

// Where the middle of the viewer was, as fractions of its page, and the zoom.
export interface Place {
  page: number;
  x: number;
  y: number;
  scale: number;
}

export interface PlaceChange extends Place {
  sha256: string;
  at: string;
}

const fraction = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;

export function placeOf(value: unknown): Place | null {
  if (!value || typeof value !== "object") return null;
  const { page, x, y, scale } = value as Row;
  if (typeof page !== "number" || !Number.isInteger(page) || page < 1 || page > 100_000) return null;
  if (!fraction(x) || !fraction(y)) return null;
  if (typeof scale !== "number" || !Number.isFinite(scale) || scale <= 0 || scale > 20) return null;
  return { page, x: x as number, y: y as number, scale };
}

// A change as a device sent it, or null for one that cannot be true.
export function changeOf(raw: unknown, at = Date.now()): PlaceChange | null {
  const place = placeOf(raw);
  if (!place) return null;
  const row = raw as Row;
  if (typeof row.sha256 !== "string" || !DIGEST.test(row.sha256)) return null;
  if (typeof row.at !== "string" || row.at.length > 40) return null;
  const made = Date.parse(row.at);
  if (!Number.isFinite(made) || made < at - limits.user_state.age_days_max * DAY_MS) return null;
  return { sha256: row.sha256.toLowerCase(), ...place, at: new Date(Math.min(made, at)).toISOString() };
}

export function readingPlaceRoutes(router: Router) {
  // Changes, each kept only if it was made after the one already held.
  // What cannot be true, or is of a paper Papol does not have, is let go
  // and counted, so an outbox can empty itself of it.
  router.on("POST", "/api/reading-places", async ({ request, env }) => {
    const user = await currentUser(request, env);
    const data = await readJson<Row>(request);
    if (!Array.isArray(data.changes)) refuse(400, "changes must be a list");
    if (data.changes.length > limits.user_state.changes_per_request) {
      refuse(400, `At most ${limits.user_state.changes_per_request} changes at a time`);
    }
    const at = Date.now();
    const valid = data.changes.map((c) => changeOf(c, at)).filter((c): c is PlaceChange => c != null);
    const papers = [...new Set(valid.map((c) => c.sha256))];
    const known = new Set(papers.length
      ? (await allIn<{ sha256: string }>(env.DB, papers,
        (marks) => `SELECT sha256 FROM papers WHERE sha256 IN (${marks})`)).map((p) => p.sha256)
      : []);
    const kept = valid.filter((c) => known.has(c.sha256));
    await batch(env.DB, kept.map((c) => statement(env.DB,
      `INSERT INTO reading_places (user_uuid, paper_sha256, page, x, y, scale, at) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (user_uuid, paper_sha256) DO UPDATE SET page = excluded.page, x = excluded.x, y = excluded.y, scale = excluded.scale, at = excluded.at
       WHERE excluded.at > reading_places.at`,
      user.uuid, c.sha256, c.page, c.x, c.y, c.scale, c.at)));
    return json({ recorded: kept.length, skipped: data.changes.length - kept.length });
  });

  // Where the user left one paper, as the viewer asks when it opens it.
  router.on("GET", "/api/reading-places/:sha256", async ({ request, env, params }) => {
    const user = await currentUser(request, env);
    const paper = params.sha256.toLowerCase();
    if (!DIGEST.test(paper)) refuse(404, "Paper not found");
    const row = await one<Place & { at: string }>(env.DB,
      "SELECT page, x, y, scale, at FROM reading_places WHERE user_uuid = ? AND paper_sha256 = ?", user.uuid, paper);
    return json({ place: row ? { sha256: paper, page: row.page, x: row.x, y: row.y, scale: row.scale, at: row.at } : null });
  });
}
