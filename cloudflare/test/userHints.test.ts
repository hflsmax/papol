// The hints a user has seen or dismissed are kept with their account: what
// one device says is what every device is told, the change made last
// winning whichever device sent it.
import { describe, expect, it } from "vitest";

import { call, ok, register, rows, type Account } from "./helpers";

const MINUTE = 60_000;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const change = (hint: string, dismissed: unknown, madeMsAgo: number, extra: Record<string, unknown> = {}) =>
  ({ hint, dismissed, at: ago(madeMsAgo), ...extra });

const send = (account: Account, changes: unknown) =>
  ok("POST", "/api/user-hints", { headers: account.headers, json: { changes } });
const hintsOf = (account: Account) => ok("GET", "/api/user-hints", { headers: account.headers });

describe("user hints", () => {
  it("keeps a hint dismissed, and says whose the hints are", async () => {
    const ada = await register();
    expect(await hintsOf(ada)).toEqual({ user_uuid: ada.uuid, hints: [] });
    const sent = [change("papol_learn_visibility", true, MINUTE), change("papol.handoff.retired", true, MINUTE)];
    expect(await send(ada, sent)).toEqual({ recorded: 2, skipped: 0 });
    expect(await hintsOf(ada)).toEqual({
      user_uuid: ada.uuid,
      hints: [
        { hint: "papol.handoff.retired", dismissed: true, at: sent[1].at },
        { hint: "papol_learn_visibility", dismissed: true, at: sent[0].at },
      ],
    });
  });

  it("keeps the change made last, not the one that arrived last", async () => {
    const ada = await register();
    await send(ada, [change("papol_link_return_pill", false, MINUTE)]);
    // From a device that was offline, sent late.
    await send(ada, [change("papol_link_return_pill", true, 10 * MINUTE)]);
    expect((await hintsOf(ada)).hints[0].dismissed).toBe(false);
    await send(ada, [change("papol_link_return_pill", true, 0)]);
    expect((await hintsOf(ada)).hints[0].dismissed).toBe(true);
    expect(await rows("SELECT count(*) AS n FROM user_hints")).toEqual([{ n: 1 }]);
  });

  it("takes a time ahead of the clock as now", async () => {
    const ada = await register();
    await send(ada, [change("papol_learn_lounge", true, -60 * MINUTE)]);
    expect(Date.parse((await hintsOf(ada)).hints[0].at)).toBeLessThanOrEqual(Date.now());
  });

  it("is each user's own", async () => {
    const ada = await register(), grace = await register();
    await send(ada, [change("papol_learn_visibility", true, MINUTE)]);
    expect((await hintsOf(grace)).hints).toEqual([]);
  });

  it("lets go of what cannot be true, and refuses a stranger", async () => {
    const ada = await register();
    const answer = await send(ada, [
      change("has space", true, 0), change("x".repeat(70), true, 0), change("papol_x", "seen", 0),
      change("papol_x", null, 0), change("papol_x", true, 0, { at: "yesterday" }),
      change("papol_x", true, 90 * 24 * 60 * MINUTE), "nonsense",
    ]);
    expect(answer).toEqual({ recorded: 0, skipped: 7 });
    expect(await rows("SELECT * FROM user_hints")).toEqual([]);
    expect((await call("POST", "/api/user-hints", { headers: ada.headers, json: { changes: "all" } })).status).toBe(400);
    expect((await call("POST", "/api/user-hints", { json: { changes: [] } })).status).toBe(401);
    expect((await call("GET", "/api/user-hints")).status).toBe(401);
  });
});
