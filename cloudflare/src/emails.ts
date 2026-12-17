// Every kind of email Papol sends, and how often each user is sent it.
//
// This list is the one place a kind is declared. A password reset the
// user asked for a moment ago and an announcement, which an admin
// addresses to whoever it is for, are always sent, as they happen;
// Preferences does not list those. Every other kind is the recipient's
// choice of how often, in the Email block of their Preferences:
//
//   now     as it happens, an email each
//   daily   once a day, what gathered since the last as one email
//   weekly  the same, on Sunday evenings (23:00 UTC)
//   never   not at all
//
// A kind says which of those it offers and which it starts at (`preset`).
// A kind with `admins` is one only an admin gets, and only an admin is
// shown its choice.
//
// What a user chose is kept with what else they answered or chose, in
// `user_preferences` (migration 0083): a row named `email.<kind>` for
// each kind they moved from where it starts, its value the frequency as
// JSON. A kind added here is at its preset for everyone. These rows are
// written here alone, through the user's Preferences, which knows what
// each kind offers and to whom; routes/userPreferences.ts takes no change
// to them.
//
// Mail to a user is queued by queueEmail (jobs/notifications.ts), which
// takes the kind and asks here: it sends now, holds for the day's or the
// week's email (jobs/digests.ts), or does nothing. A job that picks its
// own recipients in SQL (jobs/lounge.ts) filters
// with frequencySql.

import { all, now, one, statement } from "./db";
import { refuse } from "./http";

export type Frequency = "now" | "daily" | "weekly" | "never";

interface Choice {
  choices: readonly Frequency[];
  preset: Frequency;
  admins: boolean;
  // The subject of one email carrying several of this kind.
  many?: (count: number) => string;
}

const EVERY: readonly Frequency[] = ["now", "daily", "weekly", "never"];

const CHOSEN = {
  friend_request: { choices: EVERY, preset: "now", admins: false, many: (count) => `${count} new friend requests on Papol` },
  // A project's keeper invites the reader to join (routes/projects.ts).
  project_invitation: { choices: EVERY, preset: "now", admins: false, many: (count) => `${count} new project invitations on Papol` },
  // What friends did in the Lounge since the last (jobs/lounge.ts). Made
  // on a schedule, not by something happening: there is no "now".
  lounge_activity: { choices: ["daily", "weekly", "never"], preset: "daily", admins: false },
  // Talk the reader is in: someone replied in a thread they started,
  // replied in or set an emoji in, or named them in one
  // (routes/threads.ts), or posted in a dig they wrote, posted in or set
  // an emoji in (routes/digs.ts).
  thread_activity: { choices: EVERY, preset: "now", admins: false, many: (count) => `${count} new replies and mentions in threads you’re part of` },
  feedback_report: { choices: EVERY, preset: "now", admins: true, many: (count) => `${count} new feedback reports for Papol` },
} satisfies Record<string, Choice>;

export type ChosenEmailKind = keyof typeof CHOSEN;
export type SureEmailKind = "password_reset" | "announcement";
export type EmailKind = ChosenEmailKind | SureEmailKind;

// As much of a user as the question needs.
export interface Mailed { uuid: string; email: string; is_admin?: number | boolean | null }

// What a user chose, kind to frequency: only the kinds they moved.
export type Chosen = Record<string, string>;

const KINDS = Object.keys(CHOSEN) as ChosenEmailKind[];
// A kind's row in user_preferences, and the frequency its value holds.
const NAMED = "email.";
const FREQUENCY = "json_extract(value, '$')";
const choice = (kind: ChosenEmailKind): Choice => CHOSEN[kind];

export function isChosenKind(kind: string): kind is ChosenEmailKind {
  return Object.hasOwn(CHOSEN, kind);
}

export async function chosenBy(db: D1Database, userUuid: string): Promise<Chosen> {
  const rows = await all<{ name: string; frequency: string }>(db,
    `SELECT name, ${FREQUENCY} AS frequency FROM user_preferences WHERE user_uuid = ? AND name LIKE '${NAMED}%'`, userUuid);
  return Object.fromEntries(rows.map((row) => [row.name.slice(NAMED.length), row.frequency]));
}

// How often a kind is sent given what was chosen: the choice, if the
// kind still offers it, else where the kind starts.
export function frequencyOf(chosen: Chosen, kind: ChosenEmailKind): Frequency {
  return choice(kind).choices.includes(chosen[kind] as Frequency) ? chosen[kind] as Frequency : choice(kind).preset;
}

// How often this user is sent this kind.
export async function frequencyFor(db: D1Database, user: Pick<Mailed, "uuid">, kind: ChosenEmailKind): Promise<Frequency> {
  const row = await one<{ frequency: string }>(db, `SELECT ${FREQUENCY} AS frequency FROM user_preferences WHERE user_uuid = ? AND name = ?`, user.uuid, NAMED + kind);
  return frequencyOf(row ? { [kind]: row.frequency } : {}, kind);
}

// The same as an expression on a users row, for a query that picks who
// to write to.
export function frequencySql(kind: ChosenEmailKind, users = "users"): string {
  return `COALESCE((${chosenSql(`${users}.uuid`, `'${kind}'`)}), '${choice(kind).preset}')`;
}

// What a user chose for a kind, each an expression, or NULL where they
// left it where it starts: for a query that reads it beside other rows.
export function chosenSql(userUuid: string, kind: string): string {
  return `SELECT json_extract(p.value, '$') FROM user_preferences p WHERE p.user_uuid = ${userUuid} AND p.name = '${NAMED}' || ${kind}`;
}

export function digestSubject(kind: ChosenEmailKind, count: number): string {
  return choice(kind).many?.(count) ?? `${count} updates from Papol`;
}

// The choices this user has and what each is set to, as their
// Preferences shows them.
function shown(user: Pick<Mailed, "is_admin">, chosen: Chosen): Partial<Record<ChosenEmailKind, Frequency>> {
  const choices: Partial<Record<ChosenEmailKind, Frequency>> = {};
  for (const kind of KINDS) {
    if (choice(kind).admins && !user.is_admin) continue;
    choices[kind] = frequencyOf(chosen, kind);
  }
  return choices;
}

export async function emailChoices(db: D1Database, user: Pick<Mailed, "uuid" | "is_admin">): Promise<Partial<Record<ChosenEmailKind, Frequency>>> {
  return shown(user, await chosenBy(db, user.uuid));
}

// What to write when a user changes some of their choices: `{ kind:
// frequency }` for any of the kinds they are shown, each to a frequency
// the kind offers. Only what differs from where a kind starts is kept, so
// a kind set back to its preset loses its row. What they chose for a kind
// they are not shown is left as it was.
export function emailChoicesChanged(db: D1Database, user: Pick<Mailed, "uuid" | "is_admin">, change: unknown): D1PreparedStatement[] {
  const mine = shown(user, {});
  const offered = (kind: string, how: unknown) => kind in mine && choice(kind as ChosenEmailKind).choices.includes(how as Frequency);
  if (!change || typeof change !== "object" || Array.isArray(change) || !Object.entries(change).every(([kind, how]) => offered(kind, how))) {
    refuse(422, `emails must set ${Object.keys(mine).map((kind) => `${kind} to ${choice(kind as ChosenEmailKind).choices.join(", ")}`).join("; ")}`);
  }
  return Object.entries(change as Record<ChosenEmailKind, Frequency>).map(([kind, how]) => (how === choice(kind as ChosenEmailKind).preset
    ? statement(db, "DELETE FROM user_preferences WHERE user_uuid = ? AND name = ?", user.uuid, NAMED + kind)
    : statement(db, "INSERT INTO user_preferences (user_uuid, name, value, at) VALUES (?, ?, ?, ?) ON CONFLICT (user_uuid, name) DO UPDATE SET value = excluded.value, at = excluded.at", user.uuid, NAMED + kind, JSON.stringify(how), now())));
}
