// Reading places: where a user left each paper, kept for their devices,
// the change made last winning whichever device sent it.
import { describe, expect, it } from "vitest";

import { call, ok, paperWithCopy, register, rows, type Account } from "./helpers";

const PAPER = "c".repeat(64);
const MINUTE = 60_000;

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const place = (page: number, madeMsAgo: number, extra: Record<string, unknown> = {}) =>
  ({ sha256: PAPER, page, x: 0.5, y: 0.25, scale: 1.4, at: ago(madeMsAgo), ...extra });

const send = (account: Account, changes: unknown) =>
  ok("POST", "/api/reading-places", { headers: account.headers, json: { changes } });
const placeOf = async (account: Account, paper = PAPER) =>
  (await ok("GET", `/api/reading-places/${paper}`, { headers: account.headers })).place;

describe("reading places", () => {
  it("keeps a place, and gives it back", async () => {
    const ada = await register();
    await paperWithCopy(ada, PAPER, "Read closely");
    expect(await placeOf(ada)).toBeNull();
    const sent = [place(7, MINUTE)];
    expect(await send(ada, sent)).toEqual({ recorded: 1, skipped: 0 });
    expect(await placeOf(ada)).toEqual(sent[0]);
  });

  it("keeps the change made last, not the one that arrived last", async () => {
    const ada = await register();
    await paperWithCopy(ada, PAPER, "Read closely");
    await send(ada, [place(9, MINUTE)]);
    // From a device that was offline, sent late.
    await send(ada, [place(2, 10 * MINUTE)]);
    expect((await placeOf(ada)).page).toBe(9);
    await send(ada, [place(12, 0)]);
    expect((await placeOf(ada)).page).toBe(12);
  });

  it("takes a time ahead of the clock as now", async () => {
    const ada = await register();
    await paperWithCopy(ada, PAPER, "Read closely");
    await send(ada, [place(3, -60 * MINUTE)]);
    expect(Date.parse((await placeOf(ada)).at)).toBeLessThanOrEqual(Date.now());
    await new Promise((resolve) => setTimeout(resolve, 5));
    await send(ada, [place(5, 0)]);
    expect((await placeOf(ada)).page).toBe(5);
  });

  it("is each user's own", async () => {
    const ada = await register(), grace = await register();
    await paperWithCopy(ada, PAPER, "Read closely");
    await send(ada, [place(4, MINUTE)]);
    expect(await placeOf(grace)).toBeNull();
  });

  it("lets go of what cannot be true, and refuses a stranger", async () => {
    const ada = await register();
    await paperWithCopy(ada, PAPER, "Read closely");
    const answer = await send(ada, [
      place(0, 0), place(1.5, 0), place(2, 0, { x: 1.2 }),
      place(2, 0, { scale: 0 }), place(2, 0, { at: "yesterday" }),
      place(2, 90 * 24 * 60 * MINUTE), place(2, 0, { sha256: "d".repeat(64) }), place(2, 0, { sha256: "not-a-paper" }),
      // A place as a build before reading_places sent it.
      { kind: "place", key: PAPER, value: { page: 2, x: 0.5, y: 0.25, scale: 1.4 }, at: ago(0) }, "nonsense",
    ]);
    expect(answer).toEqual({ recorded: 0, skipped: 10 });
    expect(await rows("SELECT * FROM reading_places")).toEqual([]);
    expect((await call("POST", "/api/reading-places", { headers: ada.headers, json: { changes: "all" } })).status).toBe(400);
    expect((await call("POST", "/api/reading-places", { json: { changes: [] } })).status).toBe(401);
    expect((await call("GET", "/api/reading-places/flag", { headers: ada.headers })).status).toBe(404);
  });
});
