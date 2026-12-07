// The mail Papol sends.
//
// A message to send is a `send_email` job — one per recipient, so one
// refused address fails one job. Each is of a kind (src/emails.ts), and
// how often its recipient chose to be sent that kind says what is done
// with it: queued to send now, held for the day's or the week's email
// (digests.ts), or nothing at all.

import { insert, newUuid, now, type Row } from "../db";
import { frequencyOf, type ChosenEmailKind, type EmailKind, type Mailed, type SureEmailKind } from "../emails";
import { letterHtml, letterText } from "./letter";
import { mailConfigured, sendEmail, sendEmails, siteUrl } from "./mail";

export { siteUrl };
import { enqueue, type Enqueued } from "./queue";

export const SEND_EMAIL = "send_email";

// What goes in the caller's batch, and the jobs to wake once it is
// written: none for an email that is held.
export interface Queued {
  statement: D1PreparedStatement;
  wake: string[];
}

// A kind nobody chooses is always queued, to an address; one its
// recipient chose never to be sent is nothing. `noticeUuid` is the inbox
// line written with the email, if one is: a held email names it, and is
// not sent once the line was read (digests.ts). With none, the Lounge
// marks the thing instead, and a held email is not sent once the Lounge
// was opened.
//
// `waits` is for an email that is never worth one of its own at once: it
// is held for the day's even when its recipient chose "now" for its
// kind, and goes with the next digest run unless they saw it first.
export function queueEmail(db: D1Database, kind: SureEmailKind, to: { email: string }, subject: string, body: string): Queued;
export function queueEmail(db: D1Database, kind: ChosenEmailKind, to: Mailed, subject: string, body: string, noticeUuid?: string, waits?: boolean): Queued | null;
export function queueEmail(db: D1Database, kind: EmailKind, to: { email: string } | Mailed, subject: string, body: string, noticeUuid?: string, waits = false): Queued | null {
  const often = kind === "password_reset" || kind === "announcement" ? "now" : frequencyOf(to as Mailed, kind);
  if (often === "never") return null;
  if (often === "now" && !waits) {
    const job = enqueue(db, SEND_EMAIL, { to: to.email, subject, body });
    return { statement: job.statement, wake: [job.uuid] };
  }
  return { statement: insert(db, "email_held", { uuid: newUuid(), user_uuid: (to as Mailed).uuid, kind, subject, body, created_at: now(), notification_uuid: noticeUuid ?? null }), wake: [] };
}

export async function sendEmailJob(env: Env, payload: Row): Promise<Row> {
  if (!mailConfigured(env)) return { sent: false, skipped: "Email not configured" };
  await sendEmail(env, { to: String(payload.to), subject: String(payload.subject), body: String(payload.body) });
  return { sent: true };
}

// An announcement is a kind nobody chooses (src/emails.ts): it goes to
// whoever the admin addressed. One an admin writes to many users is one job, each recipient
// still getting an email of their own: one batch call, not one call per
// recipient racing the provider's rate limit. The admin writes Markdown;
// each copy carries it as HTML, pictures and all, and as plain text.
export const SEND_ANNOUNCEMENT = "send_announcement";

export function queueAnnouncement(db: D1Database, to: string[], subject: string, body: string): Enqueued {
  return enqueue(db, SEND_ANNOUNCEMENT, { to, subject, body });
}

export async function sendAnnouncementJob(env: Env, payload: Row): Promise<Row> {
  if (!mailConfigured(env)) return { sent: false, skipped: "Email not configured" };
  const to = payload.to as string[];
  const markdown = String(payload.body);
  const body = letterText(markdown), html = letterHtml(markdown, await siteUrl(env));
  await sendEmails(env, to.map((address) => ({ to: address, subject: String(payload.subject), body, html })));
  return { sent: true, recipients: to.length };
}
