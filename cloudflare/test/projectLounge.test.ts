// A project's lounge: threads its members start in it and reply in,
// seen by the project's members and by nobody else, and new to a member
// until they open them.
import { describe, expect, it } from "vitest";

import { call, ok, register, type Account } from "./helpers";

const room = async (account: Account) => (await ok("GET", "/api/room", { headers: account.headers })).rows as Record<string, any>[];
const start = (account: Account, json: unknown) => call("POST", "/api/threads", { headers: account.headers, json });
const reply = (account: Account, thread: string, body: string, mentions: string[] = []) => call("POST", `/api/threads/${thread}/replies`, { headers: account.headers, json: { body, mentions } });
const opened = (account: Account, project: string) => ok("GET", `/api/projects/${project}`, { headers: account.headers });
const listed = async (account: Account, project: string) => (await ok("GET", "/api/projects", { headers: account.headers })).find((p: any) => p.uuid === project);
const pause = () => new Promise((done) => setTimeout(done, 5));

async function befriend(a: Account, b: Account) {
  await ok("POST", `/api/friends/${b.uuid}`, { headers: a.headers });
  await ok("POST", `/api/friends/${a.uuid}/accept`, { headers: b.headers });
}

async function projectOf(keeper: Account, ...joiners: Account[]) {
  const project = await ok("POST", "/api/projects", { headers: keeper.headers, json: { name: "Error dynamics" } });
  const { invite_code } = await ok("POST", `/api/projects/${project.uuid}/invite`, { headers: keeper.headers });
  for (const joiner of joiners) await ok("POST", `/api/project-invites/${invite_code}`, { headers: joiner.headers });
  return project.uuid as string;
}

describe("a project's lounge", () => {
  it("has no lounge while its keeper has it off, and has it again after", async () => {
    const dana = await register("dana@example.test", "Dana"), ana = await register("ana@example.test", "Ana");
    const project = await projectOf(dana, ana);
    const at = `/api/projects/${project}`;
    const made = await (await start(ana, { words: "Which loop delay do we fit first?", project_uuid: project })).json() as Record<string, any>;
    await ok("PUT", `${at}/membership`, { headers: dana.headers, json: { shows_in_lounge: true } });
    const inMine = async () => ((await ok("GET", "/api/room", { headers: dana.headers })).projects as any[]).map((p) => p.uuid);
    expect(await opened(dana, project)).toMatchObject({ shows_lounge: true, threads: [{ is_new: true, thread: { uuid: made.uuid } }] });
    expect((await listed(dana, project)).new_count).toBe(1);
    expect(await inMine()).toEqual([project]);

    // The keeper's choice, not a member's.
    expect((await call("PUT", at, { headers: ana.headers, json: { shows_lounge: false } })).status).toBe(403);
    expect(await ok("PUT", at, { headers: dana.headers, json: { shows_lounge: false } })).toMatchObject({ shows_lounge: false, shows_boards: true, threads: [] });
    // Off, its threads are no member's to read, answer, react to or start, its starter's included, and none is news.
    for (const member of [dana, ana]) {
      expect(await opened(member, project)).toMatchObject({ shows_lounge: false, threads: [] });
      expect((await call("GET", `/api/threads/${made.uuid}`, { headers: member.headers })).status).toBe(404);
      expect((await reply(member, made.uuid, "Still here?")).status).toBe(404);
      expect((await call("PUT", `/api/reactions/thread/${made.uuid}`, { headers: member.headers, json: { emoji: "👍" } })).status).not.toBe(200);
      expect((await start(member, { words: "Another", project_uuid: project })).status).toBe(403);
    }
    expect((await call("POST", `${at}/reads`, { headers: dana.headers, json: { kind: "thread", item: made.uuid, through: new Date().toISOString() } })).status).toBe(404);
    expect((await listed(dana, project)).new_count).toBe(0);
    // Nor is the project in a member's own Lounge, whatever they chose; the choice is kept.
    expect(await inMine()).toEqual([]);
    expect((await opened(dana, project)).shows_in_lounge).toBe(true);

    // Nothing was removed: turned on again, the thread is there, and still new to Dana.
    expect(await ok("PUT", at, { headers: dana.headers, json: { shows_lounge: true } })).toMatchObject({ shows_lounge: true, threads: [{ is_new: true, thread: { uuid: made.uuid, words: "Which loop delay do we fit first?" } }] });
    expect((await reply(dana, made.uuid, "The one from the night of the 14th.")).status).toBe(200);
    expect(await inMine()).toEqual([project]);
  });

  it("holds threads its members start, seen by members alone", async () => {
    const dana = await register("dana@example.test", "Dana"), ana = await register("ana@example.test", "Ana");
    const friend = await register("friend@example.test", "Friend"), stranger = await register("stranger@example.test", "Stranger");
    const project = await projectOf(dana, ana);
    // Dana's friend is not in the project.
    await befriend(dana, friend);

    const made = await (await start(dana, { words: "Which loop delay do we fit first?", project_uuid: project })).json() as Record<string, any>;
    expect(made).toMatchObject({ is_mine: true, words: "Which loop delay do we fit first?", project_uuid: project, project: { uuid: project, name: "Error dynamics" }, replies: [] });
    // Whom Dana can name in it: the project's other members, friends or not.
    expect(made.mentionable.map((u: any) => u.uuid)).toEqual([ana.uuid]);

    // The project says its threads; Ana, a member and no friend of Dana's, reads it and replies.
    expect((await opened(dana, project)).threads).toMatchObject([{ kind: "thread", is_new: false, thread: { uuid: made.uuid, is_mine: true }, lines: [{ user: { uuid: dana.uuid }, did: "started" }] }]);
    expect((await opened(ana, project)).threads).toMatchObject([{ is_new: true, thread: { uuid: made.uuid, is_mine: false } }]);
    expect((await ok("GET", `/api/threads/${made.uuid}`, { headers: ana.headers })).project).toEqual({ uuid: project, name: "Error dynamics" });
    expect((await reply(ana, made.uuid, "The one from the night of the 14th.")).status).toBe(200);

    // It is in nobody's Lounge: not its starter's, not a member's, not a friend's.
    for (const reader of [dana, ana, friend]) expect((await room(reader)).filter((row) => row.kind === "thread")).toEqual([]);
    // A friend of the starter who is not in the project, and a stranger, cannot read it, reply in it or react to it.
    for (const outsider of [friend, stranger]) {
      expect((await call("GET", `/api/threads/${made.uuid}`, { headers: outsider.headers })).status).toBe(404);
      expect((await reply(outsider, made.uuid, "Let me in")).status).toBe(404);
      expect((await call("PUT", `/api/reactions/thread/${made.uuid}`, { headers: outsider.headers, json: { emoji: "👍" } })).status).not.toBe(200);
    }
    // Nor start one there.
    expect((await start(stranger, { words: "Hello", project_uuid: project })).status).toBe(403);
    expect((await start(dana, { words: "Hello", project_uuid: "not-a-project" })).status).toBe(422);

    // A thread of the Lounge's own is still its starter's friends', and is no project's.
    const loose = await (await start(dana, { words: "For my friends" })).json() as Record<string, any>;
    expect(loose.project_uuid).toBeNull();
    expect((await room(friend)).filter((row) => row.kind === "thread")).toMatchObject([{ thread: { uuid: loose.uuid } }]);
    expect((await opened(ana, project)).threads).toHaveLength(1);
    expect((await call("GET", `/api/threads/${loose.uuid}`, { headers: ana.headers })).status).toBe(404);
  });

  it("is news to the other members until they open the thread", async () => {
    const dana = await register("dana@example.test", "Dana"), ana = await register("ana@example.test", "Ana");
    const project = await projectOf(dana, ana);
    await pause();
    const made = await (await start(dana, { words: "Which loop delay do we fit first?", project_uuid: project })).json() as Record<string, any>;
    // Her own thread is not news to Dana; it is to Ana, on the project's dot.
    expect((await listed(dana, project)).new_count).toBe(0);
    expect((await listed(ana, project)).new_count).toBe(1);
    const row = (await opened(ana, project)).threads[0];
    expect(row).toMatchObject({ is_new: true, news_through: made.created_at });

    // Ana opens it: read through what she was shown.
    await ok("POST", `/api/projects/${project}/reads`, { headers: ana.headers, json: { kind: "thread", item: made.uuid, through: row.news_through } });
    expect((await listed(ana, project)).new_count).toBe(0);
    expect((await opened(ana, project)).threads[0].is_new).toBe(false);

    // Her reply is news to Dana, and not to herself.
    await pause();
    await reply(ana, made.uuid, "The one from the night of the 14th.");
    expect((await listed(ana, project)).new_count).toBe(0);
    expect((await listed(dana, project)).new_count).toBe(1);
    const again = (await opened(dana, project)).threads[0];
    expect(again).toMatchObject({ is_new: true, lines: [{ did: "started" }, { user: { uuid: ana.uuid }, did: "replied" }] });
    expect(again.thread.replies).toHaveLength(1);
    await ok("POST", `/api/projects/${project}/reads`, { headers: dana.headers, json: { kind: "thread", item: made.uuid, through: again.news_through } });
    expect((await listed(dana, project)).new_count).toBe(0);

    // A thread of another project, or of none, is not this project's to mark.
    const loose = await (await start(dana, { words: "For my friends" })).json() as Record<string, any>;
    expect((await call("POST", `/api/projects/${project}/reads`, { headers: dana.headers, json: { kind: "thread", item: loose.uuid, through: loose.created_at } })).status).toBe(404);
  });

  it("is closed to a member who leaves, and names only members", async () => {
    const dana = await register("dana@example.test", "Dana"), ana = await register("ana@example.test", "Ana"), ben = await register("ben@example.test", "Ben");
    const project = await projectOf(dana, ana);
    // Ben is Dana's friend and not in the project: he cannot be named there.
    await befriend(dana, ben);
    const made = await (await start(dana, { words: "@Ben @Ana which night?", project_uuid: project, mentions: [ben.uuid, ana.uuid] })).json() as Record<string, any>;
    expect(made.mentions).toEqual([{ uuid: ana.uuid, name: "Ana" }]);

    await ok("DELETE", `/api/projects/${project}/members/${ana.uuid}`, { headers: ana.headers });
    expect((await call("GET", `/api/threads/${made.uuid}`, { headers: ana.headers })).status).toBe(404);
    expect((await reply(ana, made.uuid, "Still here?")).status).toBe(404);
    expect((await opened(dana, project)).threads).toHaveLength(1);
  });

  it("is listed in a member's own Lounge when they ask for it, and in nobody else's", async () => {
    const ana = await register("ana@example.test", "Ana"), ben = await register("ben@example.test", "Ben"), cal = await register("cal@example.test", "Cal");
    await befriend(ana, cal);
    const project = await projectOf(ana, ben);
    const started = await (await start(ben, { words: "Bench time on the 14th.", project_uuid: project })).json() as any;
    const whole = async (account: Account) => ok("GET", "/api/room", { headers: account.headers });
    const choose = (account: Account, shows: unknown) => call("PUT", `/api/projects/${project}/membership`, { headers: account.headers, json: { shows_in_lounge: shows } });

    // Off to begin with for whoever started it: the Lounge says nothing of the project.
    expect((await whole(ana)).projects).toEqual([]);
    expect((await opened(ana, project)).shows_in_lounge).toBe(false);

    expect((await choose(ana, "yes")).status).toBe(422);
    expect(await (await choose(ana, true)).json()).toMatchObject({ shows_in_lounge: true, shows_in_nook: false });
    const anas = await whole(ana);
    expect(anas.projects.map((p: any) => p.uuid)).toEqual([project]);
    expect(anas.projects[0].threads.map((row: any) => row.thread.uuid)).toEqual([started.uuid]);
    // The thread is still not one of the Lounge's own rows.
    expect(anas.rows.some((row: any) => row.thread?.uuid === started.uuid)).toBe(false);

    // Ben joined, so it is in his from the start; the choice is each
    // member's own, and a friend outside sees nothing.
    expect((await whole(ben)).projects.map((p: any) => p.uuid)).toEqual([project]);
    expect((await choose(ben, false)).status).toBe(200);
    expect((await whole(ben)).projects).toEqual([]);
    expect((await whole(ana)).projects.map((p: any) => p.uuid)).toEqual([project]);
    expect((await whole(cal)).projects).toEqual([]);
    expect((await choose(cal, true)).status).toBe(403);

    expect(await (await choose(ana, false)).json()).toMatchObject({ shows_in_lounge: false });
    expect((await whole(ana)).projects).toEqual([]);
  });
});
