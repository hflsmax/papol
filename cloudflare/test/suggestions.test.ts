// People to ask: whom the Lounge suggests, and whom it never does.
import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import { lotOf, suggestionsFor, weightOf } from "../src/routes/suggestions";
import { call, count, defaultShelf, exec, ok, paperWithCopy, register, row, rows, uuid, type Account } from "./helpers";

const suggested = (account: Account) => ok("GET", "/api/friends/suggestions", { headers: account.headers });
const names = async (account: Account) => (await suggested(account)).map((s: any) => s.user.display_name);
// Those who share something with a user, the likeliest first.
const shares = (account: Account) => suggestionsFor(env, account.uuid);
const sharers = async (account: Account) => (await shares(account)).map((s) => s.user.display_name);

async function befriend(a: Account, b: Account) {
  await ok("POST", `/api/friends/${b.uuid}`, { headers: a.headers });
  await ok("POST", `/api/friends/${a.uuid}/accept`, { headers: b.headers });
}

// Ada and someone made friends of friends, through a friend made for it.
async function linked(a: Account, b: Account, via?: Account) {
  const between = via ?? await register(`${uuid()}@example.test`, "Between");
  await befriend(a, between);
  await befriend(between, b);
  return between;
}

async function project(keeper: Account, name: string, ...joiners: Account[]) {
  const made = await ok("POST", "/api/projects", { headers: keeper.headers, json: { name } });
  const { invite_code } = await ok("POST", `/api/projects/${made.uuid}/invite`, { headers: keeper.headers });
  for (const joiner of joiners) await ok("POST", `/api/project-invites/${invite_code}`, { headers: joiner.headers });
  return made.uuid as string;
}

describe("people to ask", () => {
  it("are anyone in the Lounge, drawn afresh each time, with what we share said where there is any", async () => {
    const ada = await register("ada@example.test", "Ada");
    // A user alone has nobody to be shown, and nobody is shown themselves.
    expect(await suggested(ada)).toEqual([]);
    const grace = await register("grace@example.test", "Grace");
    // Someone they share nothing with is suggested, with nothing said of why.
    expect(await suggested(ada)).toEqual([{ user: expect.objectContaining({ uuid: grace.uuid }), project_count: 0, projects: [], mutual_count: 0 }]);
    const lab = await project(ada, "Control Lab", grace);
    expect(await suggested(ada)).toMatchObject([{ user: { uuid: grace.uuid }, project_count: 1, projects: [{ uuid: lab, name: "Control Lab" }] }]);
    expect((await call("GET", "/api/friends/suggestions")).status).toBe(401);

    // Six at a time out of everyone, and not the same six in the same order every time.
    for (let i = 0; i < 12; i += 1) await register(`${uuid()}@example.test`, `Reader ${i}`);
    const draws = new Set<string>();
    for (let i = 0; i < 8; i += 1) {
      const drawn = await names(ada);
      expect(drawn).toHaveLength(6);
      expect(new Set(drawn).size).toBe(6);
      draws.add(drawn.join());
    }
    expect(draws.size).toBeGreaterThan(1);
    // A draw named by a seed is the same draw again.
    const of = async (seed: string) => (await suggestionsFor(env, ada.uuid, { anyone: true, seed })).map((s) => s.user.display_name);
    expect(await of("one")).toEqual(await of("one"));

    // Whoever I send away is in no later draw.
    const [gone] = (await suggested(ada)).filter((s: any) => s.user.uuid !== grace.uuid);
    const left = await ok("DELETE", `/api/friends/suggestions/${gone.user.uuid}`, { headers: ada.headers });
    expect(left).toHaveLength(6);
    for (let i = 0; i < 4; i += 1) expect((await suggested(ada)).map((s: any) => s.user.uuid)).not.toContain(gone.user.uuid);

    // Someone I asked is in no later draw either, and the draw is still full.
    await ok("POST", `/api/friends/${grace.uuid}`, { headers: ada.headers });
    for (let i = 0; i < 4; i += 1) {
      const drawn = await names(ada);
      expect(drawn).not.toContain("Grace");
      expect(drawn).toHaveLength(6);
    }
  });

  it("are likelier a friend of a friend than a stranger, though a stranger may still be drawn", async () => {
    // What someone shares is their weight in the lot.
    expect(weightOf(0, 0)).toBe(5);
    expect(weightOf(1, 0)).toBe(9);
    expect(weightOf(1, 0)).toBeGreaterThan(weightOf(0, 0));
    expect(weightOf(2, 0)).toBeGreaterThan(weightOf(1, 0));
    expect(weightOf(9, 0)).toBe(weightOf(3, 0));
    expect(weightOf(0, 1)).toBeGreaterThan(weightOf(0, 0));
    expect(weightOf(1, 1)).toBeGreaterThan(weightOf(1, 0));
    // The same lot for the same draw and user, another for any other.
    expect(lotOf("a", "b", 1)).toBe(lotOf("a", "b", 1));
    expect(lotOf("a", "b", 1)).not.toBe(lotOf("c", "b", 1));
    expect(lotOf("a", "b", 1)).not.toBe(lotOf("b", "a", 1));

    // Two friends of a friend among eighteen strangers, three to a draw, 365 draws.
    const ada = await register("ada@example.test", "Ada");
    const near = [await register("grace@example.test", "Near 1"), await register("edsger@example.test", "Near 2")];
    const between = await linked(ada, near[0]);
    await befriend(between, near[1]);
    for (let i = 0; i < 18; i += 1) await register(`${uuid()}@example.test`, `Far ${i}`);
    let nearDrawn = 0, farDrawn = 0;
    for (let d = 0; d < 365; d += 1) {
      for (const s of await suggestionsFor(env, ada.uuid, { anyone: true, limit: 3, seed: `draw ${d}` })) {
        if (s.mutual_count > 0) nearDrawn += 1; else farDrawn += 1;
      }
    }
    // Each of the two comes up more often than each of the eighteen, who still come up.
    expect(nearDrawn / 2).toBeGreaterThan(1.3 * (farDrawn / 18));
    expect(farDrawn).toBeGreaterThan(100);
  });

  it("share a project with me or are friends of my friends, a project first", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace");
    const edsger = await register("edsger@example.test", "Edsger"), stranger = await register("stranger@example.test", "Stranger");
    const one = await register("one@example.test", "One"), two = await register("two@example.test", "Two");
    await linked(ada, grace, one);
    await linked(ada, grace, two);
    const lab = await project(ada, "Control Lab", edsger);

    // Two friends in common are less than one project, and who they are is not said.
    expect(await shares(ada)).toEqual([
      { user: expect.objectContaining({ uuid: edsger.uuid, display_name: "Edsger" }), project_count: 1, projects: [{ uuid: lab, name: "Control Lab" }], mutual_count: 0 },
      { user: expect.objectContaining({ uuid: grace.uuid }), project_count: 0, projects: [], mutual_count: 2 },
    ]);
    // It runs both ways, and to someone with nothing in common nobody is suggested.
    expect(await sharers(grace)).toEqual(["Ada"]);
    // The two in between share both of them.
    expect(await sharers(one)).toEqual(["Two"]);
    expect(await shares(stranger)).toEqual([]);
  });

  it("share nothing by papers two people both keep, or by a request not yet accepted", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace"), between = await register("between@example.test", "Between");
    await paperWithCopy(ada, "a".repeat(64), "Loss Curves", { shelfUuid: await defaultShelf(ada) });
    await ok("POST", `/api/papers/${"a".repeat(32)}/add-to-nook`, { headers: grace.headers, json: {} });
    expect(await shares(ada)).toEqual([]);
    await befriend(ada, between);
    await ok("POST", `/api/friends/${grace.uuid}`, { headers: between.headers });
    expect(await shares(ada)).toEqual([]);
    await ok("POST", `/api/friends/${between.uuid}/accept`, { headers: grace.headers });
    expect(await sharers(ada)).toEqual(["Grace"]);
    // A friendship ended is a reason no longer.
    await ok("DELETE", `/api/friends/${grace.uuid}`, { headers: between.headers });
    expect(await shares(ada)).toEqual([]);
  });

  it("leave out friends, anyone asked or asking, and whoever cannot be found", async () => {
    const ada = await register("ada@example.test", "Ada");
    const [friend, asked, asking, declined, unfindable, open] = await Promise.all(
      ["Friend", "Asked", "Asking", "Declined", "Unfindable", "Open"].map((name) => register(`${name.toLowerCase()}@example.test`, name)));
    await project(ada, "Control Lab", friend, asked, asking, declined, unfindable, open);
    expect((await names(ada)).sort()).toEqual(["Asked", "Asking", "Declined", "Friend", "Open", "Unfindable"]);

    await befriend(ada, friend);
    await ok("POST", `/api/friends/${asked.uuid}`, { headers: ada.headers });
    await ok("POST", `/api/friends/${ada.uuid}`, { headers: asking.headers });
    await ok("POST", `/api/friends/${ada.uuid}`, { headers: declined.headers });
    await ok("POST", `/api/friends/${declined.uuid}/decline`, { headers: ada.headers });
    await ok("PUT", "/api/auth/profile", { headers: unfindable.headers, json: { findable: false } });
    expect(await names(ada)).toEqual(["Open"]);
    // Whoever asked her is not suggested her either, whatever she answered.
    expect(await names(declined)).not.toContain("Ada");
    expect(await names(asking)).not.toContain("Ada");
    // Someone who cannot be found is still suggested people.
    expect(await names(unfindable)).toContain("Open");
  });

  it("drop someone I asked at once, whatever comes of the request", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace");
    await project(ada, "Control Lab", grace);
    await ok("POST", `/api/friends/${grace.uuid}`, { headers: ada.headers });
    expect(await names(ada)).toEqual([]);
    // The one asked is not suggested the asker: the request is in her inbox.
    expect(await names(grace)).toEqual([]);
    // A quiet Not now, or taking it back, does not bring her card again.
    await ok("POST", `/api/friends/${ada.uuid}/decline`, { headers: grace.headers });
    expect(await names(ada)).toEqual([]);
    await ok("DELETE", `/api/friends/${grace.uuid}`, { headers: ada.headers });
    expect(await names(ada)).toEqual([]);
  });

  it("stop naming someone I am not interested in, and tell them nothing", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace"), edsger = await register("edsger@example.test", "Edsger");
    await project(ada, "Control Lab", grace, edsger);
    const told = await count("notifications");
    const left = await ok("DELETE", `/api/friends/suggestions/${grace.uuid}`, { headers: ada.headers });
    expect(left.map((s: any) => s.user.display_name)).toEqual(["Edsger"]);
    await ok("DELETE", `/api/friends/suggestions/${grace.uuid}`, { headers: ada.headers });
    expect(await count("friend_suggestions")).toBe(1);
    expect(await names(ada)).toEqual(["Edsger"]);
    // It is hers alone: Grace is still suggested Ada, hears nothing, and can still be asked.
    expect((await names(grace)).sort()).toEqual(["Ada", "Edsger"]);
    expect(await count("notifications")).toBe(told);
    await ok("POST", `/api/friends/${grace.uuid}`, { headers: ada.headers });
    expect((await call("DELETE", `/api/friends/suggestions/${ada.uuid}`, { headers: ada.headers })).status).toBe(404);
    expect((await call("DELETE", `/api/friends/suggestions/${uuid()}`, { headers: ada.headers })).status).toBe(404);
    expect((await call("DELETE", `/api/friends/suggestions/${grace.uuid}`)).status).toBe(401);
  });

  it("go with a closed account", async () => {
    const ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace");
    const between = await linked(ada, grace);
    await ok("DELETE", `/api/friends/suggestions/${grace.uuid}`, { headers: ada.headers });
    await ok("DELETE", `/api/friends/suggestions/${ada.uuid}`, { headers: grace.headers });
    const closed = await ok("DELETE", "/api/auth/account", { headers: grace.headers, json: { confirm_email: "grace@example.test" } });
    expect(closed.removed.friend_suggestions).toBe(2);
    expect(await suggested(ada)).toEqual([]);
    expect(await suggested(between)).toEqual([]);
  });
});

describe("projects to join", () => {
  const suggested = (account: Account) => ok("GET", "/api/project-suggestions", { headers: account.headers });

  it("are the ones marked to be suggested, to whoever is not in them and has not asked", async () => {
    const keeper = await register("keeper@example.test", "Keeper"), ada = await register("ada@example.test", "Ada");
    const workshop = await project(keeper, "Writers Workshop");
    await ok("PUT", `/api/projects/${workshop}`, { headers: keeper.headers, json: { description: "Sharing and critiquing short stories." } });
    await project(keeper, "Control Lab");
    // No project is suggested until one is marked.
    expect(await suggested(ada)).toEqual([]);
    await exec("UPDATE projects SET suggested = 1 WHERE uuid = ?", workshop);
    expect(await suggested(ada)).toEqual([{ uuid: workshop, name: "Writers Workshop", description: "Sharing and critiquing short stories.", member_count: 1 }]);
    expect((await call("GET", "/api/project-suggestions")).status).toBe(401);
    // Not to someone in it already.
    expect(await suggested(keeper)).toEqual([]);

    // Asked to join, it is suggested no more, whatever the keeper answers.
    await ok("POST", `/api/projects/${workshop}/ask`, { headers: ada.headers });
    expect(await suggested(ada)).toEqual([]);
    await ok("POST", `/api/projects/${workshop}/asks/${ada.uuid}/decline`, { headers: keeper.headers });
    expect(await suggested(ada)).toEqual([]);

    // Nor while its keeper's invitation waits for an answer.
    const grace = await register("grace@example.test", "Grace");
    expect(await suggested(grace)).toHaveLength(1);
    await ok("POST", `/api/projects/${workshop}/invitations`, { headers: keeper.headers, json: { user_uuid: grace.uuid } });
    expect(await suggested(grace)).toEqual([]);

    // A project deleted is not suggested.
    const edsger = await register("edsger@example.test", "Edsger");
    expect(await suggested(edsger)).toHaveLength(1);
    await ok("DELETE", `/api/projects/${workshop}`, { headers: keeper.headers });
    expect(await suggested(edsger)).toEqual([]);
  });

  it("are not suggested again to whoever said Not interested", async () => {
    const keeper = await register("keeper@example.test", "Keeper"), ada = await register("ada@example.test", "Ada"), grace = await register("grace@example.test", "Grace");
    const workshop = await project(keeper, "Writers Workshop");
    await exec("UPDATE projects SET suggested = 1 WHERE uuid = ?", workshop);
    expect(await ok("DELETE", `/api/project-suggestions/${workshop}`, { headers: ada.headers })).toEqual([]);
    expect(await suggested(ada)).toEqual([]);
    // Said twice is said once, and it is one user's no.
    await ok("DELETE", `/api/project-suggestions/${workshop}`, { headers: ada.headers });
    expect(await count("project_suggestions")).toBe(1);
    expect(await suggested(grace)).toHaveLength(1);
    // The door still opens, and can be asked at.
    await ok("POST", `/api/projects/${workshop}/ask`, { headers: ada.headers });
    expect((await call("DELETE", `/api/project-suggestions/${uuid()}`, { headers: ada.headers })).status).toBe(404);
    expect((await call("DELETE", "/api/project-suggestions/nothing", { headers: ada.headers })).status).toBe(404);
  });
});
