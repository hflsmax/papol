// What a user has answered or chosen is kept with their account: the hints
// they have seen or dismissed, and their choices. What
// one device says is what every device is told, the change made last
// winning whichever device sent it.
import { describe, expect, it } from "vitest";

import { call, ok, register, rows, type Account } from "./helpers";

const MINUTE = 60_000;
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const change = (name: string, value: unknown, madeMsAgo: number, extra: Record<string, unknown> = {}) =>
  ({ name, value, at: ago(madeMsAgo), ...extra });

const send = (account: Account, changes: unknown) =>
  ok("POST", "/api/user-preferences", { headers: account.headers, json: { changes } });
const preferencesOf = (account: Account) => ok("GET", "/api/user-preferences", { headers: account.headers });

describe("user preferences", () => {
  it("keeps a hint dismissed, and says whose the hints are", async () => {
    const ada = await register();
    expect(await preferencesOf(ada)).toEqual({ user_uuid: ada.uuid, preferences: [] });
    const sent = [change("papol_learn_visibility", true, MINUTE), change("papol.handoff.retired", true, MINUTE)];
    expect(await send(ada, sent)).toEqual({ recorded: 2, skipped: 0 });
    expect(await preferencesOf(ada)).toEqual({
      user_uuid: ada.uuid,
      preferences: [
        { name: "papol.handoff.retired", value: true, at: sent[1].at },
        { name: "papol_learn_visibility", value: true, at: sent[0].at },
      ],
    });
  });

  it("keeps the change made last, not the one that arrived last", async () => {
    const ada = await register();
    await send(ada, [change("papol_link_return_pill", false, MINUTE)]);
    // From a device that was offline, sent late.
    await send(ada, [change("papol_link_return_pill", true, 10 * MINUTE)]);
    expect((await preferencesOf(ada)).preferences[0].value).toBe(false);
    await send(ada, [change("papol_link_return_pill", true, 0)]);
    expect((await preferencesOf(ada)).preferences[0].value).toBe(true);
    expect(await rows("SELECT count(*) AS n FROM user_preferences")).toEqual([{ n: 1 }]);
  });

  it("takes a time ahead of the clock as now", async () => {
    const ada = await register();
    await send(ada, [change("papol_learn_lounge", true, -60 * MINUTE)]);
    expect(Date.parse((await preferencesOf(ada)).preferences[0].at)).toBeLessThanOrEqual(Date.now());
  });

  it("is each user's own", async () => {
    const ada = await register(), grace = await register();
    await send(ada, [change("papol_learn_visibility", true, MINUTE)]);
    expect((await preferencesOf(grace)).preferences).toEqual([]);
  });

  it("keeps what the last column of a nook's papers says, and the nook gives it back", async () => {
    const ada = await register(), grace = await register();
    const column = async (who: Account = ada, whose: Account = ada) => (await ok("GET", `/api/users/${whose.uuid}/nook`, { headers: who.headers })).column;
    expect(await column()).toBe("added");
    expect(await send(ada, [change("nook.column", "read", MINUTE)])).toEqual({ recorded: 1, skipped: 0 });
    expect(await column()).toBe("read");
    expect((await preferencesOf(ada)).preferences).toEqual([{ name: "nook.column", value: "read", at: expect.any(String) }]);
    // Not a column, and not a yes or a no.
    expect(await send(ada, [change("nook.column", "published", 0), change("nook.column", true, 0)])).toEqual({ recorded: 0, skipped: 2 });
    expect(await column()).toBe("read");
    // Theirs alone: nobody else's nook is listed by it, or says it.
    expect(await column(grace, grace)).toBe("added");
    expect(await column(grace, ada)).toBeUndefined();
    await send(ada, [change("nook.column", "added", 0)]);
    expect(await column()).toBe("added");
  });

  it("lets go of what cannot be true, and refuses a stranger", async () => {
    const ada = await register();
    const answer = await send(ada, [
      // Not a name Papol knows (config/user_preferences.json).
      change("papol_x", true, 0), change("constructor", true, 0),
      change("papol_learn_lounge", "seen", 0), change("papol_learn_lounge", null, 0), change("papol_learn_lounge", true, 0, { at: "yesterday" }),
      change("papol_learn_lounge", true, 90 * 24 * 60 * MINUTE), "nonsense",
    ]);
    expect(answer).toEqual({ recorded: 0, skipped: 7 });
    expect(await rows("SELECT * FROM user_preferences")).toEqual([]);
    expect((await call("POST", "/api/user-preferences", { headers: ada.headers, json: { changes: "all" } })).status).toBe(400);
    expect((await call("POST", "/api/user-preferences", { json: { changes: [] } })).status).toBe(401);
    expect((await call("GET", "/api/user-preferences")).status).toBe(401);
  });
});
