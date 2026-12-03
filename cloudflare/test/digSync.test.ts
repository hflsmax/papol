// A dig of its writer's own, kept in the desktop's replica: pushed like a
// summary, sent back by the snapshot and the log, and the same dig
// whichever side wrote it.
import { describe, expect, it } from "vitest";

import { call, count, defaultShelf, mutation, ok, paperWithCopy, push, pushed, register, uuid } from "./helpers";

const PAPER = "d".repeat(64);
const name = PAPER.slice(0, 32);

const pulledDigs = async (account: any, cursor = 0) => {
  const pulled = await ok("GET", `/api/sync/pull?cursor=${cursor}&limit=100`, { headers: account.headers });
  return pulled.changes.filter((change: any) => change.table === "digs").map((change: any) => change.row);
};
const snapshotDigs = async (account: any) =>
  (await ok("GET", "/api/sync/snapshot", { headers: account.headers })).rows.filter((row: any) => row.table === "digs");

describe("a dig in the replica", () => {
  it("is pushed on a paper and on a mark, read on the website, reworded and removed", async () => {
    const ada = await register();
    await paperWithCopy(ada, PAPER, "Dug offline", { shelfUuid: await defaultShelf(ada) });
    const anchor = await ok("POST", `/api/papers/${name}/annotations`, { headers: ada.headers, json: { kind: "anchor", page: 2, body: { anchor: { x: 0.4, y: 0.25 } } } });
    const onPaper = uuid(), onMark = uuid();
    const made = await pushed(ada, mutation([
      { table: "digs", uuid: onPaper, base_revision: 0, operation: "upsert", values: { paper_sha256: PAPER, annotation_uuid: null, text: "Written on the train" } },
      { table: "digs", uuid: onMark, base_revision: 0, operation: "upsert", values: { paper_sha256: PAPER, annotation_uuid: anchor.uuid, text: "At the lemma" } },
    ]));
    expect(made.conflicts).toEqual([]);
    expect(made.rows.map((row: any) => [row.uuid, row.revision, row.text, row.phase, row.edited_at, row.deleted_at]))
      .toEqual([[onPaper, 1, "Written on the train", "digging", null, null], [onMark, 1, "At the lemma", "digging", null, null]]);
    // What never leaves the service does not travel.
    expect(Object.keys(made.rows[0]).filter((key) => ["subject", "project_uuid", "board_item_uuid"].includes(key))).toEqual([]);

    const found = await ok("GET", `/api/digs?subject=paper:${PAPER}`, { headers: ada.headers });
    expect(found.mine).toBe(onPaper);
    expect((await ok("GET", `/api/digs/${onMark}`, { headers: ada.headers })).subject).toMatchObject({ kind: "annotation", annotation_uuid: anchor.uuid, page: 2 });
    expect((await snapshotDigs(ada)).map((row: any) => row.uuid).sort()).toEqual([onPaper, onMark].sort());

    const reworded = await pushed(ada, mutation([
      { table: "digs", uuid: onPaper, base_revision: 1, operation: "upsert", values: { paper_sha256: PAPER, annotation_uuid: null, text: "Written on the train, twice" } },
    ]));
    expect(reworded.rows[0]).toMatchObject({ revision: 2, text: "Written on the train, twice" });
    expect(reworded.rows[0].edited_at).not.toBeNull();

    const removed = await pushed(ada, mutation([{ table: "digs", uuid: onMark, base_revision: 1, operation: "delete", values: {} }]));
    expect(removed.rows[0].deleted_at).not.toBeNull();
    expect(removed.rows[0].revision).toBe(2);
    expect(await count("digs", "uuid = ?", onMark)).toBe(0);
    expect((await snapshotDigs(ada)).map((row: any) => row.uuid)).toEqual([onPaper]);
    const log = await pulledDigs(ada);
    expect(log.at(-1)).toMatchObject({ uuid: onMark, revision: 2 });
    expect(log.at(-1).deleted_at).not.toBeNull();
  });

  it("needs words, a paper Papol holds, and a mark of the writer's own", async () => {
    const ada = await register(), grace = await register();
    await paperWithCopy(ada, PAPER, "Held", { shelfUuid: await defaultShelf(ada) });
    await ok("POST", `/api/papers/${name}/add-to-nook`, { headers: grace.headers, json: {} });
    const graces = await ok("POST", `/api/papers/${name}/annotations`, { headers: grace.headers, json: { kind: "anchor", page: 1, body: { anchor: { x: 0.4, y: 0.25 } } } });
    const dig = (values: object) => push(ada, mutation([{ table: "digs", uuid: uuid(), base_revision: 0, operation: "upsert", values }]));
    expect((await dig({ paper_sha256: PAPER, text: "   " })).status).toBe(422);
    expect((await dig({ paper_sha256: "f".repeat(64), text: "?" })).status).toBe(409);
    expect((await dig({ paper_sha256: PAPER, annotation_uuid: graces.uuid, text: "?" })).status).toBe(409);
    expect((await dig({ paper_sha256: PAPER, text: "?", phase: "gold" })).status).toBe(422);
    expect(await count("digs")).toBe(0);
  });

  it("is sent to the replica when the website writes, rewords and removes it", async () => {
    const ada = await register();
    await paperWithCopy(ada, PAPER, "Dug on the web", { shelfUuid: await defaultShelf(ada) });
    const dig = await ok("POST", "/api/digs", { headers: ada.headers, json: { subject: `paper:${PAPER}`, text: "From the browser" } });
    expect((await pulledDigs(ada)).at(-1)).toMatchObject({ uuid: dig.uuid, revision: 1, text: "From the browser", deleted_at: null });
    await ok("PUT", `/api/digs/${dig.uuid}`, { headers: ada.headers, json: { text: "From the browser, again" } });
    expect((await pulledDigs(ada)).at(-1)).toMatchObject({ uuid: dig.uuid, revision: 2, text: "From the browser, again" });
    expect((await call("DELETE", `/api/digs/${dig.uuid}`, { headers: ada.headers })).status).toBe(204);
    const last = (await pulledDigs(ada)).at(-1);
    expect(last).toMatchObject({ uuid: dig.uuid, revision: 3 });
    expect(last.deleted_at).not.toBeNull();
    expect(await snapshotDigs(ada)).toEqual([]);
  });

  it("joins the dig already on the thing, keeping the words of both", async () => {
    const ada = await register();
    await paperWithCopy(ada, PAPER, "Dug twice", { shelfUuid: await defaultShelf(ada) });
    const there = await ok("POST", "/api/digs", { headers: ada.headers, json: { subject: `paper:${PAPER}`, text: "On the website" } });
    const offline = uuid();
    const joined = await pushed(ada, mutation([
      { table: "digs", uuid: offline, base_revision: 0, operation: "upsert", values: { paper_sha256: PAPER, annotation_uuid: null, text: "On the Mac" } },
    ]));
    expect(joined.aliases).toEqual({ [offline]: there.uuid });
    expect(joined.rows[0]).toMatchObject({ uuid: there.uuid, text: "On the website\n\nOn the Mac" });
    expect(await count("digs")).toBe(1);
    // The same words written on both sides are said once.
    const same = uuid();
    const again = await pushed(ada, mutation([
      { table: "digs", uuid: same, base_revision: 0, operation: "upsert", values: { paper_sha256: PAPER, annotation_uuid: null, text: "On the website\n\nOn the Mac" } },
    ]));
    expect(again.rows[0].text).toBe("On the website\n\nOn the Mac");
  });

  it("holds a paper dug from outside the nook, and leaves a project's dig to the service", async () => {
    const ada = await register(), grace = await register();
    await paperWithCopy(grace, PAPER, "Somebody else's", { shelfUuid: await defaultShelf(grace) });
    const dig = uuid();
    await pushed(ada, mutation([{ table: "digs", uuid: dig, base_revision: 0, operation: "upsert", values: { paper_sha256: PAPER, text: "Not in my nook" } }]));
    expect(await count("copies", "user_uuid = ? AND paper_sha256 = ? AND kept = 0", ada.uuid, PAPER)).toBe(1);
    // The paper it is on comes with it in the snapshot.
    const snapshot = await ok("GET", "/api/sync/snapshot", { headers: ada.headers });
    expect(snapshot.rows.filter((row: any) => row.table === "papers").map((row: any) => row.sha256)).toEqual([PAPER]);
    // Nobody else's replica is sent it, and nobody else's push reaches it.
    expect(await snapshotDigs(grace)).toEqual([]);
    expect((await push(grace, mutation([{ table: "digs", uuid: dig, base_revision: 1, operation: "delete", values: {} }]))).status).toBe(404);
    expect(await count("digs")).toBe(1);
  });
});
