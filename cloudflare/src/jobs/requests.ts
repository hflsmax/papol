// The one reminder of a friend request still waiting.
//
// A request is told once, by an inbox line and an email (routes/friends.ts).
// Someone who missed that email, or read it signed out and went no
// further, hears nothing more, and whoever asked waits for good. So a
// request that has waited WAIT_DAYS is said once more, by an email of
// the same words that names the link answering it with no session. Once:
// `reminded_at` is set as it is sent, and nothing reminds twice.
//
// It is a friend request's email, so someone who chose never to be sent
// those is not reminded; whatever else they chose, the reminder is sent
// as it comes due, for it is already days late. A request made before
// requests had a link is given its link here.
//
// The daily cron trigger queues the job. It writes to a chunk of
// requests, oldest first, and queues itself again while a chunk was
// full. `reminded_at` is written before the batch is sent: a job that
// died between the two reminds nobody, where the other order could
// remind twice.

import { all, now, statement, type Row } from "../db";
import { newToken } from "../auth";
import { frequencySql } from "../emails";
import { requestMail } from "../routes/friends";
import { mailConfigured, sendEmails, type Mail } from "./mail";
import { siteUrl } from "./notifications";
import { enqueue, wake } from "./queue";

export const REMIND_REQUESTS = "remind_friend_requests";

// How long a request waits before its reminder.
export const WAIT_DAYS = 3;
// Requests to a job: one batch of mail.
const CHUNK = 50;

export async function queueRequestReminders(env: Env): Promise<string> {
  const first = enqueue(env.DB, REMIND_REQUESTS);
  await first.statement.run();
  await wake(env, [first.uuid]);
  return first.uuid;
}

export async function remindRequestsJob(env: Env, _payload: Row): Promise<Row> {
  if (!mailConfigured(env)) return { sent: false, skipped: "Email not configured" };
  const at = now();
  const before = new Date(Date.parse(at) - WAIT_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const waiting = await all<{ uuid: string; answer_token: string | null; email: string; display_name: string; affiliation: string | null }>(env.DB,
    `SELECT f.uuid, f.answer_token, u.email, a.display_name, a.affiliation FROM friendships f
     JOIN users a ON a.uuid = f.asker_uuid AND a.deleted_at IS NULL
     JOIN users u ON u.uuid = f.asked_uuid AND u.deleted_at IS NULL
     WHERE f.state = 'asked' AND f.reminded_at IS NULL AND f.created_at <= ? AND ${frequencySql("friend_request", "u")} != 'never'
     ORDER BY f.created_at, f.uuid LIMIT ?`, before, CHUNK);
  if (!waiting.length) return { sent: true, reminded: 0 };

  const site = (await siteUrl(env)).replace(/\/$/, "");
  const mails: Mail[] = [];
  const said: D1PreparedStatement[] = [];
  for (const request of waiting) {
    const token = request.answer_token ?? newToken();
    mails.push({ to: request.email, ...requestMail(request, site, token, true) });
    said.push(statement(env.DB, "UPDATE friendships SET reminded_at = ?, answer_token = ? WHERE uuid = ?", at, token, request.uuid));
  }
  await env.DB.batch(said);
  await sendEmails(env, mails);

  if (waiting.length === CHUNK) {
    const next = enqueue(env.DB, REMIND_REQUESTS);
    await next.statement.run();
    await wake(env, [next.uuid]);
  }
  return { sent: true, reminded: mails.length };
}
