// The day's and the week's email: what a user chose to be sent daily or
// weekly, gathered.
//
// queueEmail (notifications.ts) holds such an email as a row of
// `email_held` where it would have queued a send. Once a day the cron
// trigger queues this job; it sends each user what is held for them to
// be sent daily, a kind to an email, and deletes the rows. What a user
// is sent weekly waits for the week's run, on Sunday evening, which
// leaves the day's to the day's. One held email goes as it was written;
// several of a kind go as one, each under its own subject.
//
// An email held with a line in the inbox is not sent once that line was
// read, or is gone (a request answered): its user saw it in Papol. Such
// rows go on any day's run, and a user left with nothing is sent nothing.
// An email held with no line is of something the Lounge marks instead
// (a reply in a thread, a post in a dig), and
// is not sent once its user opened the Lounge after it was held.
//
// How often is asked when the job runs, not when the email was held: a
// user who since chose "never" is sent nothing and the rows go, and one
// who since chose "now" is sent what was waiting.
//
// The job writes to a chunk of users, in uuid order, and queues the next
// chunk after itself. Rows are deleted once
// the batch is sent; a job that died between the two is taken up again
// and may send the same twice, where the other order would lose them.

import { all, statement, type Row } from "../db";
import { chosenBy, digestSubject, frequencyOf, isChosenKind, type ChosenEmailKind, type Mailed } from "../emails";
import { mailConfigured, sendEmails, type Mail } from "./mail";
import { enqueue, wake } from "./queue";

export const SEND_DIGESTS = "send_digests";

// Every day at 14:00 UTC, as wrangler.toml declares it: morning in the
// Americas, afternoon in Europe, the evening in Asia.
export const DAILY_CRON = "0 14 * * *";
// The week's, on Sunday at 23:00 UTC: Sunday evening in the Americas
// (6 PM in New York, 7 PM in summer), before Monday begins in Europe.
export const WEEKLY_CRON = "0 23 * * SUN";

// When the day's run (the week's, with `weekly`) next comes after `from`:
// the two crons above, as a date.
export function nextRun(weekly: boolean, from: Date = new Date()): Date {
  const next = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate(), weekly ? 23 : 14));
  if (weekly) next.setUTCDate(next.getUTCDate() + (7 - next.getUTCDay()) % 7);
  if (next <= from) next.setUTCDate(next.getUTCDate() + (weekly ? 7 : 1));
  return next;
}

// Whether a held email (`h`) was seen in Papol since, and so is not sent:
// its inbox line read or gone, or, with no line, the Lounge opened.
export const HELD_SEEN = `CASE WHEN h.notification_uuid IS NOT NULL THEN NOT EXISTS (SELECT 1 FROM notifications n WHERE n.uuid = h.notification_uuid AND n.read = 0)
              ELSE coalesce((SELECT u.room_seen_at FROM users u WHERE u.uuid = h.user_uuid) > h.created_at, 0) END`;

// Users to a job.
const CHUNK = 20;
// Rows to a DELETE: under D1's limit on bound values.
const DELETED = 90;

const SIGNED = /\n*— Papol\s*$/;
const RULE = "\n\n----------\n\n";

interface Held { uuid: string; kind: string; subject: string; body: string }

// One user's held emails of one kind, as the email to send.
export function digestMail(to: string, kind: ChosenEmailKind, held: Held[]): Mail {
  if (held.length === 1) return { to, subject: held[0].subject, body: held[0].body };
  return {
    to,
    subject: digestSubject(kind, held.length),
    body: `${held.map((mail) => `${mail.subject}\n\n${mail.body.replace(SIGNED, "")}`).join(RULE)}\n\n— Papol`,
  };
}

export async function queueDigests(env: Env, weekly: boolean): Promise<string> {
  const first = enqueue(env.DB, SEND_DIGESTS, { weekly, after: "" });
  await first.statement.run();
  await wake(env, [first.uuid]);
  return first.uuid;
}

export async function sendDigestsJob(env: Env, payload: Row): Promise<Row> {
  // What is held stays held until it can be sent.
  if (!mailConfigured(env)) return { sent: false, skipped: "Email not configured" };
  const weekly = Boolean(payload.weekly);
  const after = String(payload.after ?? "");
  const users = await all<Mailed>(env.DB,
    `SELECT uuid, email, is_admin FROM users
     WHERE deleted_at IS NULL AND uuid > ? AND uuid IN (SELECT user_uuid FROM email_held) ORDER BY uuid LIMIT ?`, after, CHUNK);

  const mails: Mail[] = [];
  const gone: string[] = [];
  for (const user of users) {
    const all_ = await all<Held & { seen: number }>(env.DB,
      `SELECT h.uuid, h.kind, h.subject, h.body,
         ${HELD_SEEN} AS seen
       FROM email_held h WHERE h.user_uuid = ? ORDER BY h.created_at, h.uuid`, user.uuid);
    gone.push(...all_.filter((mail) => mail.seen).map((mail) => mail.uuid));
    const held = all_.filter((mail) => !mail.seen);
    const chosen = await chosenBy(env.DB, user.uuid);
    for (const kind of new Set(held.map((mail) => mail.kind))) {
      const theirs = held.filter((mail) => mail.kind === kind);
      // A kind Papol no longer has, or one they no longer want, is let go.
      const often = isChosenKind(kind) ? frequencyOf(chosen, kind) : "never";
      // The day's run leaves the week's held, and the week's the day's.
      if (often === (weekly ? "daily" : "weekly")) continue;
      if (often !== "never") mails.push(digestMail(user.email, kind as ChosenEmailKind, theirs));
      gone.push(...theirs.map((mail) => mail.uuid));
    }
  }
  if (mails.length) await sendEmails(env, mails);
  for (let start = 0; start < gone.length; start += DELETED) {
    const chunk = gone.slice(start, start + DELETED);
    await statement(env.DB, `DELETE FROM email_held WHERE uuid IN (${chunk.map(() => "?").join(",")})`, ...chunk).run();
  }

  if (users.length === CHUNK) {
    const next = enqueue(env.DB, SEND_DIGESTS, { weekly, after: users[users.length - 1].uuid });
    await next.statement.run();
    await wake(env, [next.uuid]);
  }
  return { sent: true, users: users.length, emails: mails.length };
}
