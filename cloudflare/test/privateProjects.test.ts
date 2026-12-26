// A private project: said as it is started, its keeper's to change, and
// told to nobody outside it but someone its keeper invited.
import { describe, expect, it } from "vitest";

import { call, exec, ok, register, type Account } from "./helpers";

const listed = async (account: Account) => (await ok("GET", "/api/projects", { headers: account.headers })).map((p: any) => p.uuid) as string[];
const news = async (account: Account) => ((await ok("GET", "/api/room", { headers: account.headers })).rows as any[]).filter((r) => r.kind === "project").map((r) => r.project.uuid);
const onNook = async (of: Account, reader: Account) => (await ok("GET", `/api/users/${of.uuid}/nook`, { headers: reader.headers })).projects.map((p: any) => p.uuid);
const suggested = async (account: Account) => (await ok("GET", "/api/project-suggestions", { headers: account.headers })).map((p: any) => p.uuid);

async function befriend(a: Account, b: Account) {
  await ok("POST", `/api/friends/${b.uuid}`, { headers: a.headers });
  await ok("POST", `/api/friends/${a.uuid}/accept`, { headers: b.headers });
}

describe("a private project", () => {
  it("is public unless said, and private when started so", async () => {
    const grace = await register("grace@example.test", "Grace");
    expect(await ok("POST", "/api/projects", { headers: grace.headers, json: { name: "Open" } })).toMatchObject({ is_private: false });
    expect(await ok("POST", "/api/projects", { headers: grace.headers, json: { name: "Closed", is_private: true } })).toMatchObject({ is_private: true });
    expect((await call("POST", "/api/projects", { headers: grace.headers, json: { name: "Odd", is_private: "yes" } })).status).toBe(422);
  });

  it("is told to nobody outside it: not among the projects, in the Lounge, on a nook, or suggested", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace");
    await befriend(ada, grace);
    const open = await ok("POST", "/api/projects", { headers: grace.headers, json: { name: "Open" } });
    const closed = await ok("POST", "/api/projects", { headers: grace.headers, json: { name: "Closed", is_private: true } });
    await exec("UPDATE projects SET suggested = 1 WHERE uuid IN (?, ?)", open.uuid, closed.uuid);
    const at = `/api/projects/${closed.uuid}`;

    // Its keeper has it everywhere a project of hers is.
    expect(await listed(grace)).toEqual([closed.uuid, open.uuid]);
    expect((await news(grace)).sort()).toEqual([closed.uuid, open.uuid].sort());
    expect(await onNook(grace, grace)).toEqual([closed.uuid, open.uuid]);

    // Her friend is told of the public one alone, and the private one has
    // no door to open or ask at.
    expect(await listed(ada)).toEqual([open.uuid]);
    expect(await news(ada)).toEqual([open.uuid]);
    expect(await onNook(grace, ada)).toEqual([open.uuid]);
    expect(await suggested(ada)).toEqual([open.uuid]);
    expect((await call("GET", at, { headers: ada.headers })).status).toBe(404);
    expect((await call("POST", `${at}/ask`, { headers: ada.headers })).status).toBe(404);

    // Invited by its keeper, she is shown it, to answer; joined, it is hers too.
    await ok("POST", `${at}/invitations`, { headers: grace.headers, json: { user_uuid: ada.uuid } });
    expect(await listed(ada)).toEqual([closed.uuid, open.uuid]);
    expect(await ok("GET", at, { headers: ada.headers })).toMatchObject({ is_member: false, is_private: true });
    await ok("POST", `${at}/invitation/accept`, { headers: ada.headers });
    expect(await ok("GET", at, { headers: ada.headers })).toMatchObject({ is_member: true, is_private: true });
    expect(await news(ada)).toContain(closed.uuid);
    expect(await onNook(grace, ada)).toEqual([closed.uuid, open.uuid]);
  });

  it("is let into by its invitation link, and made public or private by its keeper alone", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace"), alan = await register("alan@example.test", "Alan");
    const closed = await ok("POST", "/api/projects", { headers: grace.headers, json: { name: "Closed", is_private: true } });
    const at = `/api/projects/${closed.uuid}`;
    const { invite_code } = await ok("POST", `${at}/invite`, { headers: grace.headers });
    expect(await ok("GET", `/api/project-invites/${invite_code}`, { headers: ada.headers })).toMatchObject({ uuid: closed.uuid, is_private: true });
    await ok("POST", `/api/project-invites/${invite_code}`, { headers: ada.headers });
    expect(await listed(ada)).toEqual([closed.uuid]);

    expect((await call("PUT", at, { headers: ada.headers, json: { is_private: false } })).status).toBe(403);
    expect(await listed(alan)).toEqual([]);
    expect(await ok("PUT", at, { headers: grace.headers, json: { is_private: false } })).toMatchObject({ is_private: false, name: "Closed" });
    expect(await listed(alan)).toEqual([closed.uuid]);
    expect(await ok("PUT", at, { headers: grace.headers, json: { is_private: true } })).toMatchObject({ is_private: true });
    expect(await listed(alan)).toEqual([]);
  });
});
