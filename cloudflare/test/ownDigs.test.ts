// Digs outside any project: what someone writes at a place on a page, or
// about a paper, when no project is on. Theirs alone.
import { describe, expect, it } from "vitest";

import { call, defaultShelf, ok, paperWithCopy, register } from "./helpers";

const PAPER = "e".repeat(64);
const name = PAPER.slice(0, 32);

describe("a dig of one's own", () => {
  it("is written at an anchor or on a paper, pinned for its owner, and seen by nobody else", async () => {
    const ada = await register(), grace = await register();
    await paperWithCopy(ada, PAPER, "Alone", { shelfUuid: await defaultShelf(ada) });
    // Grace keeps the same paper: a copy of her own.
    await ok("POST", `/api/papers/${name}/add-to-nook`, { headers: grace.headers, json: {} });
    const anchor = await ok("POST", `/api/papers/${name}/annotations`, { headers: ada.headers, json: { kind: "anchor", page: 3, body: { anchor: { x: 0.4, y: 0.25 } } } });
    const graces = await ok("POST", `/api/papers/${name}/annotations`, { headers: grace.headers, json: { kind: "anchor", page: 1, body: { anchor: { x: 0.4, y: 0.25 } } } });

    expect(await ok("GET", `/api/papers/${name}/digs`, { headers: ada.headers })).toEqual({ digs: {}, paper_digs: null });
    const empty = await ok("GET", `/api/digs?subject=annotation:${anchor.uuid}`, { headers: ada.headers });
    expect(empty).toMatchObject({ mine: null, digs: [], project: null, subject: { kind: "annotation", annotation_kind: "anchor", page: 3, down: 0.75, label: "On page 3" } });

    const dig = await ok("POST", "/api/digs", { headers: ada.headers, json: { subject: `annotation:${anchor.uuid}`, text: "Lemma 2 again" } });
    expect(dig).toMatchObject({ project: null, is_mine: true, text: "Lemma 2 again", posts: [], subject: { annotation_uuid: anchor.uuid } });
    expect((await call("POST", "/api/digs", { headers: ada.headers, json: { subject: `annotation:${anchor.uuid}`, text: "twice" } })).status).toBe(409);
    const onPaper = await ok("POST", "/api/digs", { headers: ada.headers, json: { subject: `paper:${PAPER}`, text: "Worth rereading" } });

    const pins = await ok("GET", `/api/papers/${name}/digs`, { headers: ada.headers });
    expect(pins.digs[anchor.uuid]).toMatchObject({ uuid: dig.uuid, mine: dig.uuid, dig_count: 1, post_count: 0, is_new: false, lead: { excerpt: "Lemma 2 again" } });
    expect(pins.paper_digs).toMatchObject({ uuid: onPaper.uuid, lead: { excerpt: "Worth rereading" } });
    expect((await ok("GET", `/api/digs?subject=paper:${PAPER}`, { headers: ada.headers })).mine).toBe(onPaper.uuid);
    // Asked for whole, the reader's own comes with the list.
    expect((await ok("GET", `/api/digs?subject=paper:${PAPER}&whole=1`, { headers: ada.headers })).whole).toEqual(await ok("GET", `/api/digs/${onPaper.uuid}`, { headers: ada.headers }));
    expect((await ok("GET", `/api/digs?subject=paper:${PAPER}`, { headers: ada.headers })).whole).toBeUndefined();

    // Its owner rewords and removes it; it has no posts.
    expect((await ok("PUT", `/api/digs/${dig.uuid}`, { headers: ada.headers, json: { text: "Lemma 2, twice" } })).text).toBe("Lemma 2, twice");
    expect((await call("POST", `/api/digs/${dig.uuid}/posts`, { headers: ada.headers, json: { body: "hi" } })).status).toBe(403);

    // Nobody else reads, changes or removes it, or digs Ada's anchor as their own.
    expect(await ok("GET", `/api/papers/${name}/digs`, { headers: grace.headers })).toEqual({ digs: {}, paper_digs: null });
    for (const [method, json] of [["GET", undefined], ["PUT", { text: "mine now" }], ["DELETE", undefined]] as const) {
      expect((await call(method, `/api/digs/${dig.uuid}`, { headers: grace.headers, json })).status).toBe(404);
    }
    expect((await call("POST", "/api/digs", { headers: grace.headers, json: { subject: `annotation:${anchor.uuid}`, text: "?" } })).status).toBe(404);
    expect((await call("POST", "/api/digs", { headers: ada.headers, json: { subject: `annotation:${graces.uuid}`, text: "?" } })).status).toBe(404);
    // Only a paper Papol holds.
    expect((await call("POST", "/api/digs", { headers: ada.headers, json: { subject: `paper:${"f".repeat(64)}`, text: "?" } })).status).toBe(404);
    expect((await call("POST", "/api/digs", { headers: ada.headers, json: { subject: "card:x", text: "?" } })).status).toBe(422);

    expect((await call("DELETE", `/api/digs/${dig.uuid}`, { headers: ada.headers })).status).toBe(204);
    expect((await ok("GET", `/api/papers/${name}/digs`, { headers: ada.headers })).digs).toEqual({});
  });

  it("is listed for its owner's jacket with the others at places in the paper, in reading order", async () => {
    const ada = await register(), grace = await register();
    await paperWithCopy(ada, PAPER, "Alone", { shelfUuid: await defaultShelf(ada) });
    const at = (page: number, y: number) => ok("POST", `/api/papers/${name}/annotations`, { headers: ada.headers, json: { kind: "anchor", page, body: { anchor: { x: 0.4, y } } } });
    const low = await at(6, 0.2), high = await at(6, 0.9), early = await at(2, 0.5);
    const marks = async (who = ada) => (await ok("GET", `/api/papers/${name}/mark-digs`, { headers: who.headers })).digs;
    expect(await marks()).toEqual([]);

    const dig = (subject: string, text: string) => ok("POST", "/api/digs", { headers: ada.headers, json: { subject, text } });
    const onLow = await dig(`annotation:${low.uuid}`, "Lower on six");
    const onHigh = await dig(`annotation:${high.uuid}`, "Higher on six");
    const onEarly = await dig(`annotation:${early.uuid}`, "On two");
    await dig(`paper:${PAPER}`, "The whole paper");
    // Each comes whole, as it is read by itself, so the jacket asks once.
    for (const d of await marks()) expect(d.whole).toEqual(await ok("GET", `/api/digs/${d.uuid}`, { headers: ada.headers }));

    // The paper's own dig is not among them; nobody else is answered any.
    expect((await marks()).map((d: any) => [d.uuid, d.text, d.is_mine, d.subject.page, d.subject.annotation_uuid])).toEqual([
      [onEarly.uuid, "On two", true, 2, early.uuid],
      [onHigh.uuid, "Higher on six", true, 6, high.uuid],
      [onLow.uuid, "Lower on six", true, 6, low.uuid],
    ]);
    expect(await marks(grace)).toEqual([]);

    // A dig goes with its mark, and comes back with it.
    await ok("DELETE", `/api/annotations/${high.uuid}`, { headers: ada.headers });
    expect((await marks()).map((d: any) => d.uuid)).toEqual([onEarly.uuid, onLow.uuid]);
    await ok("POST", `/api/annotations/${high.uuid}/restore`, { headers: ada.headers });
    expect((await marks()).map((d: any) => d.uuid)).toEqual([onEarly.uuid, onHigh.uuid, onLow.uuid]);
  });

  it("comes back with its anchor when a removed anchor is restored", async () => {
    const ada = await register(), grace = await register();
    await paperWithCopy(ada, PAPER, "Alone", { shelfUuid: await defaultShelf(ada) });
    const anchor = await ok("POST", `/api/papers/${name}/annotations`, { headers: ada.headers, json: { kind: "anchor", page: 2, body: { anchor: { x: 0.5, y: 0.5 } } } });
    const dig = await ok("POST", "/api/digs", { headers: ada.headers, json: { subject: `annotation:${anchor.uuid}`, text: "Here" } });
    // Nothing to restore while it stands.
    expect((await call("POST", `/api/annotations/${anchor.uuid}/restore`, { headers: ada.headers })).status).toBe(404);
    await ok("DELETE", `/api/annotations/${anchor.uuid}`, { headers: ada.headers });
    expect((await ok("GET", `/api/papers/${name}/annotations`, { headers: ada.headers }))).toEqual([]);
    // Only its owner brings it back.
    expect((await call("POST", `/api/annotations/${anchor.uuid}/restore`, { headers: grace.headers })).status).toBe(404);
    expect(await ok("POST", `/api/annotations/${anchor.uuid}/restore`, { headers: ada.headers })).toMatchObject({ uuid: anchor.uuid, kind: "anchor", page: 2 });
    expect((await ok("GET", `/api/papers/${name}/annotations`, { headers: ada.headers })).map((a: { uuid: string }) => a.uuid)).toEqual([anchor.uuid]);
    expect((await ok("GET", `/api/papers/${name}/digs`, { headers: ada.headers })).digs[anchor.uuid]).toMatchObject({ uuid: dig.uuid, digs: [{ uuid: dig.uuid, is_new: false }] });
  });
});

describe("the digs someone wrote", () => {
  it("are listed for them alone, the newest first, each with what it is on", async () => {
    const ada = await register(), grace = await register();
    await paperWithCopy(ada, PAPER, "Alone", { shelfUuid: await defaultShelf(ada) });
    expect(await ok("GET", "/api/my/digs", { headers: ada.headers })).toEqual([]);
    const anchor = await ok("POST", `/api/papers/${name}/annotations`, { headers: ada.headers, json: { kind: "anchor", page: 3, body: { anchor: { x: 0.4, y: 0.25 } } } });
    const onPaper = await ok("POST", "/api/digs", { headers: ada.headers, json: { subject: `paper:${PAPER}`, text: "Worth rereading #thesis" } });
    const onMark = await ok("POST", "/api/digs", { headers: ada.headers, json: { subject: `annotation:${anchor.uuid}`, text: "Lemma 2 again #todo" } });

    const listed = await ok("GET", "/api/my/digs", { headers: ada.headers });
    expect(listed.map((d: any) => d.uuid).sort()).toEqual([onPaper.uuid, onMark.uuid].sort());
    // The words are the only record of a tag: they come as written.
    expect(listed.find((d: any) => d.uuid === onMark.uuid)).toMatchObject({
      text: "Lemma 2 again #todo", project: null,
      subject: { kind: "annotation", annotation_uuid: anchor.uuid, paper_sha256: PAPER, paper_title: "Alone", page: 3 },
    });
    expect(listed.find((d: any) => d.uuid === onPaper.uuid)).toMatchObject({ subject: { kind: "paper", paper_sha256: PAPER, label: "Alone" } });
    // Nobody else's list holds them, and a dig whose mark is gone leaves the list.
    expect(await ok("GET", "/api/my/digs", { headers: grace.headers })).toEqual([]);
    await call("DELETE", `/api/annotations/${anchor.uuid}`, { headers: ada.headers });
    expect((await ok("GET", "/api/my/digs", { headers: ada.headers })).map((d: any) => d.uuid)).toEqual([onPaper.uuid]);
    expect((await call("GET", "/api/my/digs")).status).toBe(401);
  });
});
