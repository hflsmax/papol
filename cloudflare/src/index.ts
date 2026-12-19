// Papol's backend as a Worker. The routes are added as they are ported
// (docs/cloud-migration.md, phase 4); what is not here yet is not here.

import { requirements, verdict } from "./clientRequirements";
import { steady } from "./db";
import { json, Router } from "./http";
import { forgetFinished } from "./jobs/queue";
import { consume, sweep, type Wakeup } from "./jobs/run";
import { DAILY_CRON, queueDigests, WEEKLY_CRON } from "./jobs/digests";
import { queueLoungeNews } from "./jobs/lounge";
import { accountRoutes } from "./routes/account";
import { activityRoutes } from "./routes/activity";
import { userPreferenceRoutes } from "./routes/userPreferences";
import { readingPlaceRoutes } from "./routes/readingPlaces";
import { termRoutes } from "./routes/terms";
import { threadRoutes } from "./routes/threads";
import { reactionRoutes } from "./routes/reactions";
import { adminRoutes } from "./routes/admin";
import { annotationRoutes } from "./routes/annotations";
import { authRoutes } from "./routes/auth";
import { boardRoutes } from "./routes/boards";
import { fileRoutes } from "./routes/files";
import { friendRoutes } from "./routes/friends";
import { inboxRoutes } from "./routes/inbox";
import { jobRoutes } from "./routes/jobs";
import { nookRoutes } from "./routes/nook";
import { paperRoutes } from "./routes/papers";
import { digRoutes } from "./routes/digs";
import { projectRoutes } from "./routes/projects";
import { referenceRoutes } from "./routes/references";
import { roomRoutes } from "./routes/room";
import { sharableRoutes } from "./routes/sharables";
import { suggestionRoutes } from "./routes/suggestions";
import { optionalUser } from "./auth";
import { getBlob } from "./sync/blobs";
import { pull, snapshot } from "./sync/pull";
import { push } from "./sync/push";
import { during } from "./usage";

// What no route claims is the website: the main frontend's files and,
// for any clean path, its document (History API routing). An unknown
// API or upload path is an error, not a page, and so is a built file the
// site does not have: a page asking for one is from a build whose files
// are gone (scripts/keep-assets.mjs), and handed a document in place of a
// script it would fail without saying why.
const BUILT = /^\/(viewer\/|boards\/)?assets\//;
const router = new Router(async ({ request, env, url }) => {
  if (url.pathname.startsWith("/api/") || url.pathname.startsWith("/uploads/") || url.pathname.startsWith("/letter-pictures/")) return json({ detail: "Not Found" }, { status: 404 });
  const response = await env.ASSETS.fetch(request);
  // No build puts a document among its hashed files: one answered from
  // there is the site's document standing in for a missing file.
  if (BUILT.test(url.pathname) && response.headers.get("content-type")?.includes("text/html")) {
    return new Response("Not Found", { status: 404 });
  }
  return response;
});

// A board is its own full-screen app with its own build, served under
// /boards; its document answers for every board's URL.
router.on("GET", "/boards/:uuid", ({ request, env, url }) => env.ASSETS.fetch(new Request(`${url.origin}/boards/`, request)));

// Deliberately unauthenticated: a user who is signed out, or whose
// credential was just refused, is the one most likely to be holding a
// build that can no longer sign in, and they still need to be told. It
// also says where the files are, which the desktop reads before it
// fetches any.
router.on("GET", "/api/client-requirements", ({ request, env }) => json({ ...requirements(), verdict: verdict(request) }));

authRoutes(router);
accountRoutes(router);
fileRoutes(router);
jobRoutes(router);
boardRoutes(router);
nookRoutes(router);
projectRoutes(router);
suggestionRoutes(router);
friendRoutes(router);
roomRoutes(router);
digRoutes(router);
paperRoutes(router);
annotationRoutes(router);
inboxRoutes(router);
sharableRoutes(router);
adminRoutes(router);
referenceRoutes(router);
activityRoutes(router);
readingPlaceRoutes(router);
userPreferenceRoutes(router);
termRoutes(router);
threadRoutes(router);
reactionRoutes(router);

router.on("POST", "/api/sync/push", push);
router.on("GET", "/api/sync/snapshot", snapshot);
router.on("GET", "/api/sync/pull", pull);
router.on("GET", "/api/sync/blobs/:sha256", getBlob);

// The handler is this module's only export: workerd reads every named
// export of the entry module as a handler or a class, and refuses to
// start on anything else — under `wrangler dev`, though not in the suite.
// Every handler is given the database with its passing failures waited
// out (db.ts).
const steadied = (env: Env): Env => ({ ...env, DB: steady(env.DB) });

export default {
  fetch(request: Request, given: Env): Promise<Response> {
    const env = steadied(given);
    // What the request asks of the services outside is counted as its
    // user's (usage.ts): whoever its route found signed in, or, where the
    // route asked nobody, whoever its credential names.
    return during(env, () => router.handle(request, env), { who: async () => (await optionalUser(request, env))?.uuid ?? null });
  },

  // A wake-up for a job the API just wrote.
  queue(batch: MessageBatch<Wakeup>, env: Env, _ctx: ExecutionContext): Promise<void> {
    return consume(batch, steadied(env));
  },

  // Every two minutes, what nobody was woken for; once a day, the emails
  // sent daily (held emails, the Lounge's news); and on
  // Sunday evening, those sent weekly, as jobs the sweep's own machinery
  // runs.
  async scheduled(controller: ScheduledController, given: Env, _ctx: ExecutionContext): Promise<void> {
    const env = steadied(given);
    if (controller.cron === DAILY_CRON || controller.cron === WEEKLY_CRON) {
      const weekly = controller.cron === WEEKLY_CRON;
      await queueDigests(env, weekly);
      await queueLoungeNews(env, weekly);
      await forgetFinished(env.DB);
    } else await sweep(env);
  },
} satisfies ExportedHandler<Env, Wakeup>;
