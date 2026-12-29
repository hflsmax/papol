// Projects through the API: one person's, then a group's by invitation,
// what members see of each other's copies, and what stays when people go.
import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";

import { freeColor, PROJECT_COLORS } from "../src/routes/projects";
import { call, count, defaultShelf, exec, ok, paperWithCopy, register, row, rows, type Account } from "./helpers";

const A_PAPER = "a".repeat(64);
const B_PAPER = "b".repeat(64);

async function copyOf(account: Account, digest: string, title: string) {
  const existing = await row("SELECT 1 FROM papers WHERE sha256 = ?", digest);
  if (!existing) return paperWithCopy(account, digest, title, { shelfUuid: await defaultShelf(account) });
  const at = new Date().toISOString();
  const copyUuid = crypto.randomUUID();
  await exec("INSERT INTO copies (uuid, paper_sha256, user_uuid, shelf_uuid, is_author, created_at, updated_at, revision) VALUES (?, ?, ?, ?, 0, ?, ?, 0)",
    copyUuid, digest, account.uuid, await defaultShelf(account), at, at);
  return copyUuid;
}

async function start(account: Account, name = "Error dynamics"): Promise<{ uuid: string } & Record<string, any>> {
  return (await ok("POST", "/api/projects", { headers: account.headers, json: { name } })) as { uuid: string } & Record<string, any>;
}

async function invite(keeper: Account, project: { uuid: string }, ...joiners: Account[]) {
  const { invite_code } = await ok("POST", `/api/projects/${project.uuid}/invite`, { headers: keeper.headers });
  for (const joiner of joiners) await ok("POST", `/api/project-invites/${invite_code}`, { headers: joiner.headers });
  return invite_code as string;
}

describe("a project of one", () => {
  it("is started by its keeper, who adds papers they hold without moving their copy", async () => {
    const dana = await register();
    const project = await start(dana, "  Error   dynamics ");
    expect(project).toMatchObject({ name: "Error dynamics", is_member: true, is_keeper: true, papers: [] });
    expect(project.members.map((m: any) => [m.user.uuid, m.is_keeper])).toEqual([[dana.uuid, true]]);

    const copy = await copyOf(dana, A_PAPER, "Loss Curves");
    const shelf = (await row<{ shelf_uuid: string }>("SELECT shelf_uuid FROM copies WHERE uuid = ?", copy))!.shelf_uuid;
    const added = await ok("POST", `/api/projects/${project.uuid}/papers`, { headers: dana.headers, json: { paper_sha256: A_PAPER } });
    expect(added.papers.map((p: any) => [p.sha256, p.title, p.added_by.uuid, p.is_new, p.in_my_nook])).toEqual([[A_PAPER, "Loss Curves", dana.uuid, false, true]]);

    // Her own fondness of a paper she keeps is on its row, hers to change there.
    expect(added.papers[0].fondness).toBeNull();
    await ok("PUT", `/api/papers/${A_PAPER.slice(0, 32)}`, { headers: dana.headers, json: { fondness: 4 } });
    expect((await ok("GET", `/api/projects/${project.uuid}`, { headers: dana.headers })).papers[0].fondness).toBe(4);
    await ok("PUT", `/api/papers/${A_PAPER.slice(0, 32)}`, { headers: dana.headers, json: { fondness: null } });
    expect((await ok("GET", `/api/projects/${project.uuid}`, { headers: dana.headers })).papers[0].fondness).toBeNull();
    expect((await row<{ shelf_uuid: string }>("SELECT shelf_uuid FROM copies WHERE uuid = ?", copy))!.shelf_uuid).toBe(shelf);

    // Adding it again changes nothing; a paper Dana does not hold cannot be added.
    expect((await ok("POST", `/api/projects/${project.uuid}/papers`, { headers: dana.headers, json: { paper_sha256: A_PAPER } })).papers).toHaveLength(1);
    const unheld = await call("POST", `/api/projects/${project.uuid}/papers`, { headers: dana.headers, json: { paper_sha256: B_PAPER } });
    expect(unheld.status).toBe(400);
  });

  it("says what it is about in one line of its keepers' words, which its members read, and anyone on a member's nook", async () => {
    const dana = await register();
    const project = await start(dana);
    expect(project.description).toBeNull();

    const described = await ok("PUT", `/api/projects/${project.uuid}`, { headers: dana.headers, json: { description: "  Why the loop\nrings,  and how to damp it. " } });
    expect(described).toMatchObject({ name: "Error dynamics", description: "Why the loop rings, and how to damp it." });
    // Renaming leaves it; emptying it leaves none.
    expect(await ok("PUT", `/api/projects/${project.uuid}`, { headers: dana.headers, json: { name: "Loop dynamics" } })).toMatchObject({ name: "Loop dynamics", description: "Why the loop rings, and how to damp it." });
    expect((await ok("PUT", `/api/projects/${project.uuid}`, { headers: dana.headers, json: { description: "  " } })).description).toBeNull();
    await ok("PUT", `/api/projects/${project.uuid}`, { headers: dana.headers, json: { description: "Why the loop rings." } });
    const long = await call("PUT", `/api/projects/${project.uuid}`, { headers: dana.headers, json: { description: "x".repeat(281) } });
    expect(long.status).toBe(422);

    const ana = await register();
    const stranger = await register();
    await invite(dana, project, ana);
    expect((await ok("GET", `/api/projects/${project.uuid}`, { headers: ana.headers })).description).toBe("Why the loop rings.");
    expect(await call("PUT", `/api/projects/${project.uuid}`, { headers: ana.headers, json: { description: "Mine now" } })).toMatchObject({ status: 403 });
    expect((await ok("GET", `/api/projects/${project.uuid}`, { headers: stranger.headers })).description).toBeUndefined();
    expect((await ok("GET", "/api/projects", { headers: stranger.headers })).find((p: any) => p.uuid === project.uuid).description).toBeUndefined();
    // On a member's nook, the project says what it is about to whoever reads the nook.
    const onNook = async (reader: any) => (await ok("GET", `/api/users/${dana.uuid}/nook`, { headers: reader.headers })).projects.find((p: any) => p.uuid === project.uuid);
    expect((await onNook(ana)).description).toBe("Why the loop rings.");
    expect((await onNook(stranger)).description).toBe("Why the loop rings.");
  });

  it("is listed to everyone by name and members, keepers marked, and opens only for members", async () => {
    const dana = await register();
    const project = await start(dana);
    await copyOf(dana, A_PAPER, "Loss Curves");
    await ok("POST", `/api/projects/${project.uuid}/papers`, { headers: dana.headers, json: { paper_sha256: A_PAPER } });

    const stranger = await register();
    const listed = (await ok("GET", "/api/projects", { headers: stranger.headers })).find((p: any) => p.uuid === project.uuid);
    expect(listed).toMatchObject({ name: "Error dynamics", is_member: false, new_count: 0 });
    expect(listed.members).toEqual([expect.objectContaining({ user: expect.objectContaining({ uuid: dana.uuid }), is_keeper: true })]);

    const opened = await ok("GET", `/api/projects/${project.uuid}`, { headers: stranger.headers });
    expect(opened.is_member).toBe(false);
    expect(opened.papers).toBeUndefined();
    expect(opened.invite_code).toBeUndefined();
    await copyOf(stranger, A_PAPER, "Loss Curves");
    expect((await call("POST", `/api/projects/${project.uuid}/papers`, { headers: stranger.headers, json: { paper_sha256: A_PAPER } })).status).toBe(403);
    expect((await call("POST", `/api/projects/${project.uuid}/invite`, { headers: stranger.headers })).status).toBe(403);

    const nook = await ok("GET", `/api/users/${dana.uuid}/nook`, { headers: stranger.headers });
    expect(nook.projects.map((p: any) => [p.name, p.is_member])).toEqual([["Error dynamics", false]]);
  });
});

describe("joining by invitation", () => {
  it("gives one link per project, lets anyone signed in join with it, and stops when revoked", async () => {
    const dana = await register(), ana = await register(), ben = await register();
    const project = await start(dana);
    const code = await invite(dana, project, ana);
    expect((await ok("POST", `/api/projects/${project.uuid}/invite`, { headers: dana.headers })).invite_code).toBe(code);

    const preview = await ok("GET", `/api/project-invites/${code}`, { headers: ben.headers });
    expect(preview).toMatchObject({ name: "Error dynamics", is_member: false });
    expect(preview.members).toHaveLength(2);

    // A visitor who has not signed in reads what the link leads to, and
    // what the project is about, before joining Papol: the link is the key.
    await ok("PUT", `/api/projects/${project.uuid}`, { headers: dana.headers, json: { description: "Where the loop loses phase." } });
    const visiting = await ok("GET", `/api/project-invites/${code}`);
    expect(visiting).toMatchObject({ name: "Error dynamics", description: "Where the loop loses phase.", is_member: false, is_keeper: false });
    expect(visiting.members.map((m: { user: { display_name: string }; is_keeper: boolean }) => m.is_keeper)).toEqual([true, false]);
    // Joining still takes an account.
    expect((await call("POST", `/api/project-invites/${code}`)).status).toBe(401);
    expect((await call("GET", "/api/project-invites/Zz9zz9zz9z")).status).toBe(404);

    // A member who is not a keeper cannot see or hand out the link.
    const asAna = await ok("GET", `/api/projects/${project.uuid}`, { headers: ana.headers });
    expect(asAna).toMatchObject({ is_member: true, is_keeper: false, invite_code: null });
    expect((await call("POST", `/api/projects/${project.uuid}/invite`, { headers: ana.headers })).status).toBe(403);

    await ok("DELETE", `/api/projects/${project.uuid}/invite`, { headers: dana.headers });
    expect((await call("POST", `/api/project-invites/${code}`, { headers: ben.headers })).status).toBe(404);
    expect((await ok("GET", `/api/projects/${project.uuid}`, { headers: ana.headers })).is_member).toBe(true);
    const fresh = await invite(dana, project, ben);
    expect(fresh).not.toBe(code);
    expect((await ok("GET", `/api/projects/${project.uuid}`, { headers: ben.headers })).members).toHaveLength(3);
  });
});

describe("a keeper adding someone already in Papol", () => {
  it("finds people by name or whole address, and makes them members at once", async () => {
    const tag = crypto.randomUUID().slice(0, 8);
    const dana = await register(), ana = await register(`ana-${tag}@example.test`, `Ana Quill ${tag}`);
    const ben = await register(`ben-${tag}@example.test`, `Ben 100%_ ${tag}`);
    await exec("UPDATE users SET email_public = 0 WHERE uuid = ?", ana.uuid);
    const project = await start(dana);
    const people = `/api/projects/${project.uuid}/people`;

    const byName = await ok("GET", `${people}?q=${encodeURIComponent(`quill ${tag}`)}`, { headers: dana.headers });
    expect(byName.map((u: any) => u.uuid)).toEqual([ana.uuid]);
    // Part of a hidden address finds no one; the whole of it does.
    expect(await ok("GET", `${people}?q=ana-${tag}`, { headers: dana.headers })).toEqual([]);
    const byEmail = await ok("GET", `${people}?q=${encodeURIComponent(`ANA-${tag}@example.test`)}`, { headers: dana.headers });
    expect(byEmail).toEqual([expect.objectContaining({ uuid: ana.uuid, email: null })]);
    // Wildcards are only letters.
    expect((await ok("GET", `${people}?q=${encodeURIComponent(`100%_ ${tag}`)}`, { headers: dana.headers })).map((u: any) => u.uuid)).toEqual([ben.uuid]);
    expect((await ok("GET", `${people}?q=${encodeURIComponent(`%${tag}`)}`, { headers: dana.headers }))).toEqual([]);
    expect(await ok("GET", `${people}?q=`, { headers: dana.headers })).toEqual([]);

    // Picked, they are invited, not put in; and the invited are not offered again.
    const invited = await ok("POST", `/api/projects/${project.uuid}/invitations`, { headers: dana.headers, json: { user_uuid: ana.uuid } });
    expect(invited.members.map((m: any) => m.user.uuid)).toEqual([dana.uuid]);
    expect(invited.invitations.map((i: any) => i.user.uuid)).toEqual([ana.uuid]);
    expect(await ok("GET", `${people}?q=${encodeURIComponent(`quill ${tag}`)}`, { headers: dana.headers })).toEqual([]);
  });

  it("is a keeper's alone", async () => {
    const dana = await register(), ana = await register(), ben = await register();
    const project = await start(dana);
    await invite(dana, project, ana);
    expect((await call("GET", `/api/projects/${project.uuid}/people?q=test`, { headers: ana.headers })).status).toBe(403);
    expect((await call("POST", `/api/projects/${project.uuid}/invitations`, { headers: ana.headers, json: { user_uuid: ben.uuid } })).status).toBe(403);
    expect((await call("POST", `/api/projects/${project.uuid}/invitations`, { headers: dana.headers, json: { user_uuid: crypto.randomUUID() } })).status).toBe(404);
  });
});

describe("a keeper's invitation", () => {
  const inbox = async (who: Account) => (await ok("GET", "/api/notifications", { headers: who.headers })).notifications;
  const mail = async () => (await rows("SELECT payload FROM jobs WHERE kind = 'send_email' ORDER BY created_at, uuid")).map((j: any) => JSON.parse(j.payload));
  const send = (keeper: Account, project: { uuid: string }, to: Account, path = "invitations") =>
    ok("POST", `/api/projects/${project.uuid}/${path}`, { headers: keeper.headers, json: { user_uuid: to.uuid } });
  const nookOf = (who: Account) => ok("GET", `/api/users/${who.uuid}/nook`, { headers: who.headers });
  const invitedTo = async (who: Account) => (await ok("GET", "/api/room", { headers: who.headers })).project_invitations;

  it("is told in the inbox and by email at once, and makes nobody a member until they accept", async () => {
    const tag = crypto.randomUUID().slice(0, 8);
    const dana = await register(`dana-${tag}@example.test`, "Dana"), ana = await register(`ana-${tag}@example.test`, "Ana");
    const project = await start(dana);
    await ok("PUT", `/api/projects/${project.uuid}`, { headers: dana.headers, json: { description: "How errors grow." } });
    const before = (await mail()).length;

    const invited = await send(dana, project, ana);
    expect(invited.members).toHaveLength(1);
    expect(invited.invitations).toMatchObject([{ user: { uuid: ana.uuid } }]);
    // Not a member: the door, which says who invited them.
    const door = await ok("GET", `/api/projects/${project.uuid}`, { headers: ana.headers });
    expect(door).toMatchObject({ is_member: false, invitation: { by: { uuid: dana.uuid } } });
    expect(door).not.toHaveProperty("papers");
    expect((await ok("GET", "/api/projects", { headers: ana.headers })).find((p: any) => p.uuid === project.uuid).invited).toBe(true);
    expect((await inbox(ana))[0]).toMatchObject({ content: "Dana invites you to join Error dynamics.", kind: "project_invitation", waiting: true, actor: { uuid: dana.uuid }, link: `/project/${project.uuid}` });
    const sent = (await mail()).slice(before);
    expect(sent).toMatchObject([{ to: ana.email, subject: "Dana invites you to Error dynamics on Papol" }]);
    expect(sent[0].body).toContain("How errors grow.");
    expect(sent[0].body).toContain("/inbox");
    // Their Lounge shows it waiting, to them alone; their nook does not.
    expect(await invitedTo(ana)).toMatchObject([{ project: { uuid: project.uuid, name: "Error dynamics" }, invited_by: { uuid: dana.uuid } }]);
    expect((await nookOf(ana)).projects).toEqual([]);
    expect(await nookOf(ana)).not.toHaveProperty("project_invitations");
    expect(await invitedTo(dana)).toEqual([]);

    // Inviting again says nothing new, and the route that once added a member is gone.
    await send(dana, project, ana);
    expect((await call("POST", `/api/projects/${project.uuid}/members`, { headers: dana.headers, json: { user_uuid: ana.uuid } })).status).toBe(404);
    // The line names its project, not only where it leads.
    expect(await row("SELECT project_uuid FROM notifications WHERE kind = 'project_invitation' AND user_uuid = ?", ana.uuid)).toEqual({ project_uuid: project.uuid });
    expect((await inbox(ana)).filter((n: any) => n.kind === "project_invitation")).toHaveLength(1);
    expect((await mail()).length).toBe(before + 1);

    // Accepted: a member at once, the invitation spent, and the keeper told.
    const joined = await ok("POST", `/api/projects/${project.uuid}/invitation/accept`, { headers: ana.headers });
    expect(joined.members.map((m: any) => [m.user.uuid, m.is_keeper])).toEqual([[dana.uuid, true], [ana.uuid, false]]);
    expect(await count("project_invitations", "project_uuid = ?", project.uuid)).toBe(0);
    expect((await inbox(ana)).some((n: any) => n.kind === "project_invitation")).toBe(false);
    expect(await invitedTo(ana)).toEqual([]);
    expect((await inbox(dana))[0]).toMatchObject({ content: "Ana joined Error dynamics.", kind: "project_joined", actor: { uuid: ana.uuid }, link: `/project/${project.uuid}` });
    expect((await ok("GET", `/api/projects/${project.uuid}`, { headers: dana.headers })).invitations).toEqual([]);
    expect((await call("POST", `/api/projects/${project.uuid}/invitation/accept`, { headers: ana.headers })).status).toBe(404);
  });

  it("is emailed as often as the invited one chose", async () => {
    const dana = await register(undefined, "Dana"), never = await register(), daily = await register();
    expect((await ok("GET", "/api/auth/me", { headers: never.headers })).emails.project_invitation).toBe("now");
    await ok("PUT", "/api/auth/profile", { headers: never.headers, json: { emails: { project_invitation: "never" } } });
    await ok("PUT", "/api/auth/profile", { headers: daily.headers, json: { emails: { project_invitation: "daily" } } });
    const project = await start(dana);
    const before = (await mail()).length;
    await send(dana, project, never);
    await send(dana, project, daily);
    expect((await mail()).length).toBe(before);
    expect((await inbox(never))[0]).toMatchObject({ kind: "project_invitation", waiting: true });
    expect(await rows("SELECT kind, subject FROM email_held WHERE user_uuid = ?", daily.uuid)).toEqual([{ kind: "project_invitation", subject: "Dana invites you to Error dynamics on Papol" }]);
    expect(await count("email_held", "user_uuid = ?", never.uuid)).toBe(0);
  });

  it("is declined quietly, and taken back by the keeper", async () => {
    const dana = await register(undefined, "Dana"), ana = await register(), ben = await register(), cy = await register();
    const project = await start(dana);
    const invitedNow = async () => (await ok("GET", `/api/projects/${project.uuid}`, { headers: dana.headers })).invitations.map((i: any) => i.user.uuid);
    await send(dana, project, ana);
    await send(dana, project, ben);
    // Only the invited answer, and only the keeper takes one back.
    expect((await call("POST", `/api/projects/${project.uuid}/invitation/accept`, { headers: cy.headers })).status).toBe(404);
    expect((await call("POST", `/api/projects/${project.uuid}/invitation/decline`, { headers: cy.headers })).status).toBe(404);
    expect((await call("DELETE", `/api/projects/${project.uuid}/invitations/${ben.uuid}`, { headers: ana.headers })).status).toBe(403);

    // Not now: the keeper is not told and still reads Invited; the line and the nook's card are gone.
    const told = (await inbox(dana)).length;
    await ok("POST", `/api/projects/${project.uuid}/invitation/decline`, { headers: ana.headers });
    expect((await inbox(dana)).length).toBe(told);
    expect(await invitedNow()).toEqual([ana.uuid, ben.uuid]);
    expect((await inbox(ana)).some((n: any) => n.kind === "project_invitation")).toBe(false);
    expect(await invitedTo(ana)).toEqual([]);
    expect((await ok("GET", `/api/projects/${project.uuid}`, { headers: ana.headers })).invitation).toBeNull();
    expect((await call("POST", `/api/projects/${project.uuid}/invitation/decline`, { headers: ana.headers })).status).toBe(404);
    // Taken back and sent again, a declined invitation is not a second one.
    await ok("DELETE", `/api/projects/${project.uuid}/invitations/${ana.uuid}`, { headers: dana.headers });
    expect(await invitedNow()).toEqual([ben.uuid]);
    expect((await call("POST", `/api/projects/${project.uuid}/invitation/accept`, { headers: ana.headers })).status).toBe(404);
    await send(dana, project, ana);
    expect(await invitedNow()).toEqual([ana.uuid, ben.uuid]);
    expect((await inbox(ana)).some((n: any) => n.kind === "project_invitation")).toBe(false);
    // Having said Not now, they can still accept while it stands.
    expect((await ok("POST", `/api/projects/${project.uuid}/invitation/accept`, { headers: ana.headers })).is_member).toBe(true);

    // One still waiting that is taken back is gone, from their inbox too, and can be sent afresh.
    await ok("DELETE", `/api/projects/${project.uuid}/invitations/${ben.uuid}`, { headers: dana.headers });
    expect(await invitedNow()).toEqual([]);
    expect((await inbox(ben)).some((n: any) => n.kind === "project_invitation")).toBe(false);
    expect((await call("DELETE", `/api/projects/${project.uuid}/invitations/${ben.uuid}`, { headers: dana.headers })).status).toBe(404);
    await send(dana, project, ben);
    expect((await inbox(ben))[0]).toMatchObject({ kind: "project_invitation", waiting: true });
  });

  it("is spent by the link, and the link still lets anyone with it in", async () => {
    const dana = await register(), ana = await register(), ben = await register();
    const project = await start(dana);
    await send(dana, project, ana);
    await invite(dana, project, ana, ben);
    expect((await ok("GET", `/api/projects/${project.uuid}`, { headers: dana.headers })).members).toHaveLength(3);
    expect(await count("project_invitations", "project_uuid = ?", project.uuid)).toBe(0);
    expect((await inbox(ana)).some((n: any) => n.kind === "project_invitation")).toBe(false);
  });
});

describe("what members see of each other", () => {
  it("shows every member's copy of a project paper, on any shelf, with only its public fields", async () => {
    const dana = await register(), ana = await register();
    const project = await start(dana);
    await invite(dana, project, ana);
    await copyOf(dana, A_PAPER, "Loss Curves");
    const anasCopy = await copyOf(ana, A_PAPER, "Loss Curves");
    // Ana keeps it on a private shelf, with a thought and a summary, which a replica once marked as shown.
    await exec("UPDATE shelves SET is_public = 0 WHERE user_uuid = ?", ana.uuid);
    await exec("UPDATE copies SET thought = ?, summary = ?, thought_public = 1, summary_public = 1 WHERE uuid = ?", "The dip is the schedule", "My private summary", anasCopy);
    const outsider = await register();
    await copyOf(outsider, A_PAPER, "Loss Curves");

    const opened = await ok("POST", `/api/projects/${project.uuid}/papers`, { headers: dana.headers, json: { paper_sha256: A_PAPER } });
    const users = opened.papers[0].users;
    expect(users.map((u: any) => u.user.uuid).sort()).toEqual([dana.uuid, ana.uuid].sort());
    const anas = users.find((u: any) => u.user.uuid === ana.uuid);
    expect(anas).toMatchObject({ thought: "The dip is the schedule" });
    // Her summary is hers alone, even among the members.
    expect(anas).not.toHaveProperty("summary");

    // The list of every paper still names nobody for a copy on a private shelf.
    const library = await ok("GET", `/api/papers/${A_PAPER.slice(0, 32)}`, { headers: outsider.headers });
    expect(JSON.stringify(library)).not.toContain("The dip is the schedule");
  });
});

describe("what is new", () => {
  it("keeps what others added new until that item is explicitly seen", async () => {
    const dana = await register(), ana = await register();
    const project = await start(dana);
    await invite(dana, project, ana);
    await copyOf(ana, A_PAPER, "Loss Curves");
    await copyOf(dana, B_PAPER, "Warmup");
    await ok("POST", `/api/projects/${project.uuid}/papers`, { headers: ana.headers, json: { paper_sha256: A_PAPER } });
    await ok("POST", `/api/projects/${project.uuid}/papers`, { headers: dana.headers, json: { paper_sha256: B_PAPER } });

    const mine = (await ok("GET", "/api/projects", { headers: dana.headers })).find((p: any) => p.uuid === project.uuid);
    expect(mine.new_count).toBe(1);
    const opened = await ok("GET", `/api/projects/${project.uuid}`, { headers: dana.headers });
    expect(opened.papers.map((p: any) => [p.sha256, p.is_new])).toEqual(expect.arrayContaining([[A_PAPER, true], [B_PAPER, false]]));
    // Passive fetches, including focus refreshes, do not consume the news.
    expect((await ok("GET", "/api/projects", { headers: dana.headers })).find((p: any) => p.uuid === project.uuid).new_count).toBe(1);
    const paper = opened.papers.find((p: any) => p.sha256 === A_PAPER);
    await ok("POST", `/api/projects/${project.uuid}/reads`, { headers: dana.headers,
      json: { kind: "paper", item: A_PAPER, through: paper.news_through } });
    expect((await ok("GET", "/api/projects", { headers: dana.headers })).find((p: any) => p.uuid === project.uuid).new_count).toBe(0);
  });

  it("reads a dig in one place for every place: the viewer's pins take the mark the lounge takes", async () => {
    const dana = await register(), ana = await register();
    const project = await start(dana);
    await invite(dana, project, ana);
    await copyOf(dana, A_PAPER, "Loss Curves");
    await ok("POST", `/api/projects/${project.uuid}/papers`, { headers: dana.headers, json: { paper_sha256: A_PAPER } });
    const dig = await ok("POST", `/api/projects/${project.uuid}/digs`, { headers: ana.headers, json: { subject: `paper:${A_PAPER}`, text: "Worth a second read" } });
    const pin = async () => (await ok("GET", `/api/projects/${project.uuid}/papers/${A_PAPER}/annotations`, { headers: dana.headers })).paper_digs;
    const inLounge = async () => (await ok("GET", `/api/projects/${project.uuid}`, { headers: dana.headers })).digs.find((d: any) => d.uuid === dig.uuid);

    expect(await pin()).toMatchObject({ is_new: true, unread: 1, digs: [{ uuid: dig.uuid, is_new: true }] });
    const listed = await inLounge();
    expect(listed.is_new).toBe(true);
    await ok("POST", `/api/projects/${project.uuid}/reads`, { headers: dana.headers, json: { kind: "dig", item: dig.uuid, through: listed.news_through } });
    expect(await pin()).toMatchObject({ is_new: false, unread: 0, digs: [{ uuid: dig.uuid, is_new: false }] });
    expect((await inLounge()).is_new).toBe(false);

    // What is said after the mark is new again, in both.
    await ok("POST", `/api/digs/${dig.uuid}/posts`, { headers: ana.headers, json: { body: "Page four" } });
    expect(await pin()).toMatchObject({ is_new: true, unread: 1, digs: [{ uuid: dig.uuid, is_new: true }] });
    expect((await inLounge()).is_new).toBe(true);
    // The writer's own dig is never news to them.
    expect((await ok("GET", `/api/projects/${project.uuid}/papers/${A_PAPER}/annotations`, { headers: ana.headers })).paper_digs).toMatchObject({ is_new: false, unread: 0 });
  });

  it("says, for a paper, which of my projects hold it", async () => {
    const dana = await register();
    const one = await start(dana, "One"), two = await start(dana, "Two");
    await copyOf(dana, A_PAPER, "Loss Curves");
    await ok("POST", `/api/projects/${one.uuid}/papers`, { headers: dana.headers, json: { paper_sha256: A_PAPER } });
    const listed = await ok("GET", `/api/projects?paper=${A_PAPER}`, { headers: dana.headers });
    expect(listed.filter((p: any) => [one.uuid, two.uuid].includes(p.uuid)).map((p: any) => [p.name, p.has_paper])).toEqual([["One", true], ["Two", false]]);
  });
});

describe("people going", () => {
  it("keeps a keeper while anyone is in it, and ends a project nobody is in", async () => {
    const dana = await register(), ana = await register();
    const project = await start(dana);
    await invite(dana, project, ana);
    const refused = await call("DELETE", `/api/projects/${project.uuid}/members/${dana.uuid}`, { headers: dana.headers });
    expect(refused.status).toBe(400);
    await ok("PUT", `/api/projects/${project.uuid}/members/${ana.uuid}`, { headers: dana.headers, json: { is_keeper: true } });
    await ok("DELETE", `/api/projects/${project.uuid}/members/${dana.uuid}`, { headers: dana.headers });
    expect((await ok("GET", `/api/projects/${project.uuid}`, { headers: dana.headers })).is_member).toBe(false);
    await ok("DELETE", `/api/projects/${project.uuid}/members/${ana.uuid}`, { headers: ana.headers });
    expect((await call("GET", `/api/projects/${project.uuid}`, { headers: ana.headers })).status).toBe(404);
  });

  it("has one keeper: making someone keeper hands it on, and a keeper cannot just stop", async () => {
    const dana = await register(), ana = await register(), ben = await register();
    const project = await start(dana);
    await invite(dana, project, ana, ben);
    expect((await call("PUT", `/api/projects/${project.uuid}/members/${dana.uuid}`, { headers: dana.headers, json: { is_keeper: false } })).status).toBe(400);
    const handed = await ok("PUT", `/api/projects/${project.uuid}/members/${ana.uuid}`, { headers: dana.headers, json: { is_keeper: true } });
    expect(handed.is_keeper).toBe(false);
    expect(handed.members.filter((m: any) => m.is_keeper).map((m: any) => m.user.uuid)).toEqual([ana.uuid]);
    // The old keeper is a member now, and cannot hand it on again.
    expect((await call("PUT", `/api/projects/${project.uuid}/members/${ben.uuid}`, { headers: dana.headers, json: { is_keeper: true } })).status).toBe(403);
    expect(await row("SELECT count(*) AS n FROM project_members WHERE project_uuid = ? AND is_keeper = 1", project.uuid)).toEqual({ n: 1 });
    // The database holds it too.
    await expect(env.DB.prepare("UPDATE project_members SET is_keeper = 1 WHERE project_uuid = ? AND user_uuid = ?").bind(project.uuid, ben.uuid).run()).rejects.toThrow();
  });

  it("leaves the papers someone added, and only the adder or a keeper takes one out", async () => {
    const dana = await register(), ana = await register(), ben = await register();
    const project = await start(dana);
    await invite(dana, project, ana, ben);
    await copyOf(ana, A_PAPER, "Loss Curves");
    await ok("POST", `/api/projects/${project.uuid}/papers`, { headers: ana.headers, json: { paper_sha256: A_PAPER } });
    expect((await call("DELETE", `/api/projects/${project.uuid}/papers/${A_PAPER}`, { headers: ben.headers })).status).toBe(403);
    await ok("DELETE", `/api/projects/${project.uuid}/members/${ana.uuid}`, { headers: ana.headers });
    const after = await ok("GET", `/api/projects/${project.uuid}`, { headers: dana.headers });
    expect(after.papers.map((p: any) => p.sha256)).toEqual([A_PAPER]);
    expect(after.papers[0].users).toEqual([]);
    await ok("DELETE", `/api/projects/${project.uuid}/papers/${A_PAPER}`, { headers: dana.headers });
    expect((await ok("GET", `/api/projects/${project.uuid}`, { headers: dana.headers })).papers).toEqual([]);
  });

  it("hands a closing keeper's project to the earliest member left", async () => {
    const dana = await register(), ana = await register(), ben = await register();
    const project = await start(dana);
    await invite(dana, project, ana, ben);
    await ok("DELETE", "/api/auth/account", { headers: dana.headers, json: { confirm_email: dana.email } });
    const seen = await ok("GET", `/api/projects/${project.uuid}`, { headers: ben.headers });
    expect(seen.members.map((m: any) => [m.user.uuid, m.is_keeper])).toEqual([[ana.uuid, true], [ben.uuid, false]]);
    const solo = await start(ben, "Alone");
    await ok("DELETE", "/api/auth/account", { headers: ben.headers, json: { confirm_email: ben.email } });
    expect(await row("SELECT deleted_at FROM projects WHERE uuid = ?", solo.uuid)).toEqual({ deleted_at: expect.any(String) });
  });
});

describe("a paper with the project on", () => {
  it("reads every dig on the paper and at the places in it in one answer, each as it is read by itself", async () => {
    const dana = await register(), ana = await register(), ben = await register();
    const project = await start(dana);
    await invite(dana, project, ana);
    await copyOf(dana, A_PAPER, "Loss Curves");
    await ok("POST", `/api/projects/${project.uuid}/papers`, { headers: dana.headers, json: { paper_sha256: A_PAPER } });
    const mark = await ok("POST", `/api/papers/${A_PAPER.slice(0, 32)}/annotations`, { headers: dana.headers, json: { kind: "anchor", page: 2, body: { anchor: { type: "point", x: 0.5, y: 0.5 } } } });
    const atMark = await ok("POST", `/api/projects/${project.uuid}/digs`, { headers: dana.headers, json: { subject: `annotation:${mark.uuid}`, text: "Which panel?" } });
    const onPaper = await ok("POST", `/api/projects/${project.uuid}/digs`, { headers: ana.headers, json: { subject: `paper:${A_PAPER}`, text: "Worth a second read" } });
    await ok("POST", `/api/digs/${atMark.uuid}/posts`, { headers: ana.headers, json: { body: "The left one" } });
    await ok("POST", `/api/digs/${atMark.uuid}/posts`, { headers: dana.headers, json: { body: "Yes" } });

    const whole = await ok("GET", `/api/projects/${project.uuid}/papers/${A_PAPER}/digs`, { headers: ana.headers });
    expect(whole.digs.map((d: any) => [d.uuid, d.is_mine, d.subject.key, d.posts.map((p: any) => p.body)]).sort()).toEqual([
      [atMark.uuid, false, `annotation:${mark.uuid}`, ["The left one", "Yes"]],
      [onPaper.uuid, true, `paper:${A_PAPER}`, []],
    ].sort());
    for (const read of whole.digs) expect(read).toEqual(await ok("GET", `/api/digs/${read.uuid}`, { headers: ana.headers }));

    // A card with no dig named asks for the list whole: the reader's own, else the latest.
    expect((await ok("GET", `/api/projects/${project.uuid}/digs?subject=paper:${A_PAPER}&whole=1`, { headers: ana.headers })).whole).toEqual(await ok("GET", `/api/digs/${onPaper.uuid}`, { headers: ana.headers }));
    expect((await ok("GET", `/api/projects/${project.uuid}/digs?subject=annotation:${mark.uuid}&whole=1`, { headers: ana.headers })).whole).toEqual(await ok("GET", `/api/digs/${atMark.uuid}`, { headers: ana.headers }));

    // Nobody outside the project is answered, and no paper it does not hold.
    expect((await call("GET", `/api/projects/${project.uuid}/papers/${A_PAPER}/digs`, { headers: ben.headers })).status).toBe(403);
    expect((await call("GET", `/api/projects/${project.uuid}/papers/${B_PAPER}/digs`, { headers: ana.headers })).status).toBe(404);
  });

  it("shows every member's annotations on it, whose each is, and takes a dig on one", async () => {
    const dana = await register(), ana = await register(), ben = await register();
    const project = await start(dana);
    await invite(dana, project, ana);
    await copyOf(dana, A_PAPER, "Loss Curves");
    await copyOf(ana, A_PAPER, "Loss Curves");
    await copyOf(ben, A_PAPER, "Loss Curves");
    await ok("POST", `/api/projects/${project.uuid}/papers`, { headers: dana.headers, json: { paper_sha256: A_PAPER } });
    const name = A_PAPER.slice(0, 32);
    const danas = await ok("POST", `/api/papers/${name}/annotations`, { headers: dana.headers, json: { kind: "anchor", page: 2, body: { anchor: { type: "point", x: 0.5, y: 0.5 } } } });
    const anas = await ok("POST", `/api/papers/${name}/annotations`, { headers: ana.headers, json: { kind: "ink", page: 1, body: { points: [{ x: 0.1, y: 0.2 }] } } });
    // Ben is not a member: what he leaves stays his.
    await ok("POST", `/api/papers/${name}/annotations`, { headers: ben.headers, json: { kind: "ink", page: 1, body: { points: [{ x: 0.3, y: 0.3 }] } } });

    const seen = await ok("GET", `/api/projects/${project.uuid}/papers/${A_PAPER}/annotations`, { headers: ana.headers });
    expect(seen.me).toBe(ana.uuid);
    expect(seen.project).toMatchObject({ uuid: project.uuid, name: "Error dynamics" });
    expect(seen.project.members.map((m: any) => m.user.uuid)).toEqual([dana.uuid, ana.uuid]);
    // Dana's anchors are not shown to Ana until one is dug; Ana's ink is.
    expect(seen.annotations.map((a: any) => [a.uuid, a.user.uuid])).toEqual([[anas.uuid, ana.uuid]]);
    expect(seen.digs).toEqual({});
    expect((await call("GET", `/api/projects/${project.uuid}/papers/${A_PAPER}/annotations`, { headers: ben.headers })).status).toBe(403);
    expect((await call("GET", `/api/projects/${project.uuid}/papers/${B_PAPER}/annotations`, { headers: ana.headers })).status).toBe(404);

    // A dig at Dana's anchor, the place; the dig is Dana's, seen by the project.
    const dig = await ok("POST", `/api/projects/${project.uuid}/digs`, { headers: dana.headers, json: { subject: `annotation:${danas.uuid}`, text: "Which panel?" } });
    expect(dig.subject).toMatchObject({ kind: "annotation", key: `annotation:${danas.uuid}`, paper_sha256: A_PAPER, page: 2, down: 0.5, annotation_kind: "anchor", by: "Desktop Test", label: "On page 2" });
    // Anchors are never shared: Ana gets Dana's only as the place of the dig.
    const withDig = await ok("GET", `/api/projects/${project.uuid}/papers/${A_PAPER}/annotations`, { headers: ana.headers });
    expect(withDig.annotations.map((a: any) => a.uuid)).toEqual([anas.uuid]);
    expect(withDig.places.map((a: any) => [a.uuid, a.kind, a.page])).toEqual([[danas.uuid, "anchor", 2]]);
    // The dig at it is Ana's to read by its place, as a paper's brief asks
    // for it; the anchor is still not hers to dig.
    const atPlace = await ok("GET", `/api/projects/${project.uuid}/digs?subject=annotation:${danas.uuid}`, { headers: ana.headers });
    expect(atPlace).toMatchObject({ mine: null, digs: [{ uuid: dig.uuid, is_mine: false }], subject: { key: `annotation:${danas.uuid}`, page: 2 } });
    expect((await call("POST", `/api/projects/${project.uuid}/digs`, { headers: ana.headers, json: { subject: `annotation:${danas.uuid}`, text: "Mine too" } })).status).toBe(404);
    // Ana's ink sits by its highest point, measured from the top of the page.
    const onInk = await ok("POST", `/api/projects/${project.uuid}/digs`, { headers: dana.headers, json: { subject: `annotation:${anas.uuid}`, text: "Same as eq. 3" } });
    expect(onInk.subject).toMatchObject({ annotation_kind: "ink", page: 1, down: 0.8, paper_sha256: A_PAPER, label: "On page 1" });
    const again = await ok("GET", `/api/projects/${project.uuid}/papers/${A_PAPER}/annotations`, { headers: dana.headers });
    expect((await ok("GET", `/api/projects/${project.uuid}/papers/${A_PAPER}/annotations`, { headers: ana.headers })).digs[danas.uuid])
      .toMatchObject({ uuid: dig.uuid, dig_count: 1, post_count: 0, is_new: true, lead: { owner: { uuid: dana.uuid }, excerpt: "Which panel?" } });
    expect(again.paper_digs).toBeNull();
    // A dig on the paper itself heads the paper's margin.
    await ok("POST", `/api/projects/${project.uuid}/digs`, { headers: ana.headers, json: { subject: `paper:${A_PAPER}`, text: "The loss curves are the point." } });
    expect((await ok("GET", `/api/projects/${project.uuid}/papers/${A_PAPER}/annotations`, { headers: dana.headers })).paper_digs)
      .toMatchObject({ dig_count: 1, lead: { owner: { uuid: ana.uuid }, excerpt: "The loss curves are the point." } });
    // Nothing outside the project can be dug: Ben's ink, or a mark the project's paper does not carry.
    const bens = (await ok("GET", `/api/papers/${name}/annotations`, { headers: ben.headers }))[0];
    expect((await call("POST", `/api/projects/${project.uuid}/digs`, { headers: ana.headers, json: { subject: `annotation:${bens.uuid}`, text: "?" } })).status).toBe(404);
    const listed = (await ok("GET", `/api/projects/${project.uuid}`, { headers: ana.headers })).digs;
    expect(listed.map((d: any) => d.subject.label).sort()).toEqual(["Loss Curves", "On page 1", "On page 2"]);
  });

  it("shows a member's digs and ink to the project while they keep the paper on a public shelf, or chose that it reads their private shelves", async () => {
    const dana = await register(), ana = await register();
    const project = await start(dana);
    await invite(dana, project, ana);
    await copyOf(dana, A_PAPER, "Loss Curves");
    await copyOf(ana, A_PAPER, "Loss Curves");
    await ok("POST", `/api/projects/${project.uuid}/papers`, { headers: dana.headers, json: { paper_sha256: A_PAPER } });
    const name = A_PAPER.slice(0, 32);
    // Ana's digs written alone, before the project held anything of hers.
    const ink = await ok("POST", `/api/papers/${name}/annotations`, { headers: ana.headers, json: { kind: "ink", page: 1, body: { points: [{ x: 0.1, y: 0.2 }] } } });
    const clip = await ok("POST", `/api/papers/${name}/annotations`, { headers: ana.headers, json: { kind: "clip", page: 3, body: { source: { x: 0.1, y: 0.4, w: 0.2, h: 0.1 }, frame: { x: 0.1, y: 0.4, w: 0.2, h: 0.1 }, floating: false } } });
    const onPaper = await ok("POST", "/api/digs", { headers: ana.headers, json: { subject: `paper:${A_PAPER}`, text: "Read for the curves." } });
    const onClip = await ok("POST", "/api/digs", { headers: ana.headers, json: { subject: `annotation:${clip.uuid}`, text: "This table." } });
    const seen = () => ok("GET", `/api/projects/${project.uuid}/papers/${A_PAPER}/annotations`, { headers: dana.headers });
    const listed = async () => (await ok("GET", `/api/projects/${project.uuid}`, { headers: dana.headers })).digs.map((d: any) => d.uuid).sort();

    // On her public default shelf: Dana sees both digs and the ink, and the
    // clip only as the place of its dig. She can reply.
    let view = await seen();
    expect(view.annotations.map((a: any) => a.uuid)).toEqual([ink.uuid]);
    expect(view.places.map((a: any) => a.uuid)).toEqual([clip.uuid]);
    expect(view.paper_digs).toMatchObject({ uuid: onPaper.uuid, lead: { owner: { uuid: ana.uuid } } });
    expect(Object.keys(view.digs)).toEqual([clip.uuid]);
    expect(await listed()).toEqual([onPaper.uuid, onClip.uuid].sort());
    await ok("POST", `/api/digs/${onPaper.uuid}/posts`, { headers: dana.headers, json: { body: "Agreed." } });
    const herShelf = async () => (await ok("GET", `/api/projects/${project.uuid}/papers/${A_PAPER}/annotations`, { headers: ana.headers })).my_shelf;
    expect(await herShelf()).toBe("public");

    // Moved to a private shelf, all of it goes from the project at once.
    const shelf = await ok("POST", "/api/shelves", { headers: ana.headers, json: { name: "Mine", color: "#123456", is_public: false } });
    await ok("PUT", `/api/papers/${name}`, { headers: ana.headers, json: { shelf_uuid: shelf.uuid } });
    expect(await herShelf()).toBe("private");
    view = await seen();
    expect(view.annotations).toEqual([]);
    expect(view.places).toEqual([]);
    expect(view.digs).toEqual({});
    expect(view.paper_digs).toBeNull();
    expect(await listed()).toEqual([]);
    expect((await call("GET", `/api/digs/${onPaper.uuid}`, { headers: dana.headers })).status).toBe(404);
    // Ana still has them, with Dana's reply kept.
    expect((await ok("GET", `/api/digs/${onPaper.uuid}`, { headers: ana.headers })).posts.map((p: any) => p.body)).toEqual(["Agreed."]);

    // Still on the private shelf, she chooses that this project reads what
    // is there: all of it is back in the project, replies and all.
    const chosen = await ok("PUT", `/api/projects/${project.uuid}/membership`, { headers: ana.headers, json: { shows_private_shelf: true } });
    expect(chosen.shows_private_shelf).toBe(true);
    expect(await herShelf()).toBe("private");
    view = await seen();
    expect(view.annotations.map((a: any) => a.uuid)).toEqual([ink.uuid]);
    expect(view.places.map((a: any) => a.uuid)).toEqual([clip.uuid]);
    expect(view.paper_digs).toMatchObject({ uuid: onPaper.uuid });
    expect(await listed()).toEqual([onPaper.uuid, onClip.uuid].sort());
    expect((await ok("GET", `/api/digs/${onPaper.uuid}`, { headers: dana.headers })).posts.map((p: any) => p.body)).toEqual(["Agreed."]);
    await ok("POST", `/api/digs/${onPaper.uuid}/posts`, { headers: dana.headers, json: { body: "Still agreed." } });
    expect((await ok("GET", `/api/papers/${name}`, { headers: ana.headers }))).toMatchObject({ digs_shown: false, digs_in_projects: true });
    // The choice is hers and for this project alone: another project that
    // holds the paper reads nothing, and Dana's own choice is untouched.
    const other = await start(dana);
    await invite(dana, other, ana);
    await ok("POST", `/api/projects/${other.uuid}/papers`, { headers: dana.headers, json: { paper_sha256: A_PAPER } });
    expect((await ok("GET", `/api/projects/${other.uuid}`, { headers: dana.headers })).digs).toEqual([]);
    expect((await ok("GET", `/api/projects/${project.uuid}`, { headers: dana.headers })).shows_private_shelf).toBe(false);
    expect((await call("PUT", `/api/projects/${project.uuid}/membership`, { headers: (await register()).headers, json: { shows_private_shelf: true } })).status).toBe(403);
    // Taken back, it is hers alone again.
    expect((await ok("PUT", `/api/projects/${project.uuid}/membership`, { headers: ana.headers, json: { shows_private_shelf: false } })).shows_private_shelf).toBe(false);
    expect(await listed()).toEqual([]);
    expect((await ok("GET", `/api/papers/${name}`, { headers: ana.headers })).digs_in_projects).toBe(false);

    // Back on a public shelf, everything is back.
    // The viewer's tip moves it by saying which kind of shelf.
    await ok("PUT", `/api/papers/${name}`, { headers: ana.headers, json: { is_public: true } });
    expect(await herShelf()).toBe("public");
    expect(await listed()).toEqual([onPaper.uuid, onClip.uuid].sort());
  });

  it("lets a post in a dig name whoever is in the project with its writer, and nobody outside it", async () => {
    const dana = await register("dana@example.test", "Dana"), ana = await register("ana@example.test", "Ana"), ben = await register("ben@example.test", "Ben");
    const project = await start(dana);
    await invite(dana, project, ana);
    await copyOf(dana, A_PAPER, "Error dynamics");
    await ok("POST", `/api/projects/${project.uuid}/papers`, { headers: dana.headers, json: { paper_sha256: A_PAPER } });
    const dig = await ok("POST", `/api/projects/${project.uuid}/digs`, { headers: dana.headers, json: { subject: `paper:${A_PAPER}`, text: "Read it for the curves." } });
    // Ben is Ana's friend, but is not in the project and no friend of Dana's: he does not see the dig.
    await ok("POST", `/api/friends/${ben.uuid}`, { headers: ana.headers });
    await ok("POST", `/api/friends/${ana.uuid}/accept`, { headers: ben.headers });
    expect((await ok("GET", `/api/digs/${dig.uuid}`, { headers: ana.headers })).mentionable.map((u: any) => u.display_name)).toEqual(["Dana"]);
    const posted = await ok("POST", `/api/digs/${dig.uuid}/posts`, { headers: ana.headers, json: { body: "@Dana @Ben which panel?", mentions: [dana.uuid, ben.uuid] } });
    expect(posted.posts[0].mentions).toEqual([{ uuid: dana.uuid, name: "Dana" }]);
    // The dig is Dana's own on a paper, so the post is a line of her Lounge, marked there and not in her inbox too; the email leads to the project.
    const told = (await ok("GET", "/api/notifications", { headers: dana.headers })).notifications.filter((n: any) => n.kind === "mention");
    expect(told).toEqual([]);
    expect(((await ok("GET", "/api/room", { headers: dana.headers })).rows as any[]).filter((r) => r.is_new).map((r) => r.kind)).toEqual(["paper"]);
    // Its row says where the paper's file is: a dig on a clip or on ink shows that piece of the page under the row.
    const listed = ((await ok("GET", "/api/room", { headers: dana.headers })).rows as any[]).find((r) => r.kind === "paper");
    expect(listed.paper.file_url).toBe(`/uploads/${listed.paper.file_path}`);
    const mail = (await env.DB.prepare("SELECT payload FROM jobs WHERE kind = 'send_email'").all()).results.map((j) => JSON.parse(j.payload as string)).filter((m) => m.to === dana.email && m.subject === "Ana mentioned you on Papol");
    expect(mail).toHaveLength(1);
    expect(mail[0].body).toContain(`Ana mentioned you in a dig on Error dynamics.`);
    expect(mail[0].body).toContain(`/project/${project.uuid}`);
    expect((await ok("GET", "/api/notifications", { headers: ben.headers })).notifications.filter((n: any) => n.kind === "mention")).toEqual([]);
  });

  it("has no phases: a dig that was stashed is shown again, and what was written in it then is not news", async () => {
    const dana = await register(), ana = await register();
    const project = await start(dana);
    await invite(dana, project, ana);
    await copyOf(dana, A_PAPER, "Loss Curves");
    await ok("POST", `/api/projects/${project.uuid}/papers`, { headers: dana.headers, json: { paper_sha256: A_PAPER } });
    const name = A_PAPER.slice(0, 32);
    const anchor = await ok("POST", `/api/papers/${name}/annotations`, { headers: dana.headers, json: { kind: "anchor", page: 2, body: { anchor: { type: "point", x: 0.5, y: 0.5 } } } });
    const onAnchor = await ok("POST", `/api/projects/${project.uuid}/digs`, { headers: dana.headers, json: { subject: `annotation:${anchor.uuid}`, text: "Which panel?" } });
    const onPaper = await ok("POST", `/api/projects/${project.uuid}/digs`, { headers: dana.headers, json: { subject: `paper:${A_PAPER}`, text: "Read it for the curves." } });
    expect(onAnchor).not.toHaveProperty("phase");
    expect((await call("PUT", `/api/digs/${onAnchor.uuid}/phase`, { headers: ana.headers, json: { phase: "stashed" } })).status).toBe(404);

    // The database as it stood before 0061: the dig on the anchor stashed,
    // the one on the paper still digging, and Ana told of neither.
    await exec("ALTER TABLE digs ADD COLUMN phase VARCHAR(16) NOT NULL DEFAULT 'digging'");
    await exec("UPDATE digs SET phase = 'stashed' WHERE uuid = ?", onAnchor.uuid);
    const migration = env.TEST_MIGRATIONS.find((m) => m.name.startsWith("0061_"))!;
    await env.DB.batch(migration.queries.map((query) => env.DB.prepare(query)));

    // Both are in the margin and in the Digs tab, with their words.
    const margin = await ok("GET", `/api/projects/${project.uuid}/papers/${A_PAPER}/annotations`, { headers: ana.headers });
    expect(Object.keys(margin.digs)).toEqual([anchor.uuid]);
    expect(margin.paper_digs).toMatchObject({ uuid: onPaper.uuid });
    const listed = (await ok("GET", `/api/projects/${project.uuid}`, { headers: ana.headers })).digs;
    const found = (dig: any) => listed.find((d: any) => d.uuid === dig.uuid);
    expect(found(onAnchor)).toMatchObject({ excerpt: "Which panel?", unread: 0, is_new: false });
    expect(found(onAnchor)).not.toHaveProperty("phase");
    // The one that was digging is news as it was; so is what is written from now on in the other.
    expect(found(onPaper)).toMatchObject({ unread: 1, is_new: true });
    await new Promise((done) => setTimeout(done, 5));
    await ok("POST", `/api/digs/${onAnchor.uuid}/posts`, { headers: dana.headers, json: { body: "The second." } });
    expect((await ok("GET", `/api/projects/${project.uuid}`, { headers: ana.headers })).digs.find((d: any) => d.uuid === onAnchor.uuid)).toMatchObject({ unread: 1, is_new: true });
  });

  it("lists only the digs whose subject is still the project's", async () => {
    const dana = await register(), ana = await register();
    const project = await start(dana);
    await invite(dana, project, ana);
    await copyOf(dana, A_PAPER, "Loss Curves");
    await ok("POST", `/api/projects/${project.uuid}/papers`, { headers: dana.headers, json: { paper_sha256: A_PAPER } });
    const name = A_PAPER.slice(0, 32);
    const anchor = await ok("POST", `/api/papers/${name}/annotations`, { headers: dana.headers, json: { kind: "anchor", page: 2, body: { anchor: { type: "point", x: 0.5, y: 0.5 } } } });
    const dig = await ok("POST", `/api/projects/${project.uuid}/digs`, { headers: dana.headers, json: { subject: `annotation:${anchor.uuid}`, text: "Which panel?" } });
    await ok("POST", `/api/digs/${dig.uuid}/posts`, { headers: ana.headers, json: { body: "The left one." } });
    const labels = async () => (await ok("GET", `/api/projects/${project.uuid}`, { headers: dana.headers })).digs.map((d: any) => d.subject.label);
    expect(await labels()).toEqual(["On page 2"]);
    // A deleted anchor takes its digs out of sight, and out of the news;
    // undoing the delete brings them back.
    await ok("DELETE", `/api/annotations/${anchor.uuid}`, { headers: dana.headers });
    expect(await labels()).toEqual([]);
    expect((await ok("GET", "/api/projects", { headers: dana.headers })).find((p: any) => p.uuid === project.uuid).new_count).toBe(0);
    await ok("POST", `/api/annotations/${anchor.uuid}/restore`, { headers: dana.headers });
    expect(await labels()).toEqual(["On page 2"]);
    // So does a paper taken out of the project.
    await ok("POST", `/api/projects/${project.uuid}/digs`, { headers: dana.headers, json: { subject: `paper:${A_PAPER}`, text: "Read it for the curves." } });
    expect((await labels()).sort()).toEqual(["Loss Curves", "On page 2"]);
    await ok("DELETE", `/api/projects/${project.uuid}/papers/${A_PAPER}`, { headers: dana.headers });
    expect(await labels()).toEqual([]);
  });

  it("turns the digs on notes placed nowhere into digs on the paper", async () => {
    const dana = await register(), ana = await register();
    const project = await start(dana);
    await invite(dana, project, ana);
    await copyOf(dana, A_PAPER, "Loss Curves");
    await copyOf(ana, A_PAPER, "Loss Curves");
    await ok("POST", `/api/projects/${project.uuid}/papers`, { headers: dana.headers, json: { paper_sha256: A_PAPER } });
    // What 0023 left: each note made its writer's dig on the note, in the
    // project and, for Ana, in none too; Ana had dug the paper there already.
    const at = new Date().toISOString();
    const note = async (who: typeof dana) => {
      const uuid = crypto.randomUUID();
      await exec("INSERT INTO annotations (uuid, kind, user_uuid, paper_sha256, page, content, body, created_at, updated_at, revision) VALUES (?, 'note', ?, ?, NULL, 'Old words', '{}', ?, ?, 0)", uuid, who.uuid, A_PAPER, at, at);
      return uuid;
    };
    const dig = (who: typeof dana, projectUuid: string | null, subject: string, annotation: string | null, text: string) => exec(
      "INSERT INTO digs (uuid, user_uuid, project_uuid, subject, paper_sha256, annotation_uuid, text, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      crypto.randomUUID(), who.uuid, projectUuid, subject, A_PAPER, annotation, text, at, at);
    const danas = await note(dana), anas = await note(ana);
    await dig(dana, project.uuid, `annotation:${danas}`, danas, "Language design for partial inverses.");
    await dig(ana, project.uuid, `paper:${A_PAPER}`, null, "Mine already.");
    await dig(ana, project.uuid, `annotation:${anas}`, anas, "Old words");
    await dig(ana, null, `annotation:${anas}`, anas, "Old words");
    const migration = env.TEST_MIGRATIONS.find((m) => m.name.startsWith("0025_"))!;
    for (const query of migration.queries) await exec(query);
    // Ana's own, outside any project, is on the paper too; nothing is removed.
    expect(await row("SELECT subject FROM digs WHERE user_uuid = ? AND project_uuid IS NULL", ana.uuid)).toEqual({ subject: `paper:${A_PAPER}` });
    expect(await row("SELECT count(*) AS n FROM digs WHERE user_uuid = ?", ana.uuid)).toEqual({ n: 3 });

    // 0035 then makes every dig on a paper its writer's own: Ana's two on
    // the paper become one, her own first, with every word kept. The one
    // 0025 left on her note stays, unshown, as before.
    const shelfRule = env.TEST_MIGRATIONS.find((m) => m.name.startsWith("0035_"))!;
    for (const query of shelfRule.queries) await exec(query);
    const listed = (await ok("GET", `/api/projects/${project.uuid}`, { headers: dana.headers })).digs;
    expect(listed.map((d: any) => [d.owner.uuid, d.subject.key]).sort()).toEqual([[ana.uuid, `paper:${A_PAPER}`], [dana.uuid, `paper:${A_PAPER}`]].sort());
    expect(listed.find((d: any) => d.owner.uuid === dana.uuid).text).toBe("Language design for partial inverses.");
    expect(listed.every((d: any) => d.project_uuid === null)).toBe(true);
    expect(await row("SELECT count(*) AS n FROM digs WHERE user_uuid = ? AND subject = ?", ana.uuid, `paper:${A_PAPER}`)).toEqual({ n: 1 });
    expect(await row("SELECT count(*) AS n FROM digs WHERE user_uuid = ?", ana.uuid)).toEqual({ n: 2 });
    expect(listed.find((d: any) => d.owner.uuid === ana.uuid).text).toContain("Mine already.");
  });
});

describe("0035: digs follow the shelf", () => {
  it("makes project digs on papers their writers' own, folds doubles, keeps posts, and gives back the paper", async () => {
    const dana = await register(), ana = await register();
    const project = await start(dana);
    const other = await start(dana, "Other");
    await invite(dana, project, ana);
    await invite(dana, other, ana);
    await copyOf(dana, A_PAPER, "Loss Curves");
    for (const p of [project, other]) await ok("POST", `/api/projects/${p.uuid}/papers`, { headers: dana.headers, json: { paper_sha256: A_PAPER } });
    const at = (n: number) => new Date(Date.UTC(2026, 0, n)).toISOString();
    const dig = async (who: Account, projectUuid: string | null, text: string, day: number) => {
      const uuid = crypto.randomUUID();
      await exec("INSERT INTO digs (uuid, user_uuid, project_uuid, subject, paper_sha256, text, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
        uuid, who.uuid, projectUuid, `paper:${A_PAPER}`, A_PAPER, text, at(day), at(day));
      return uuid;
    };
    // Ana dug the paper in both projects, but never kept it.
    const first = await dig(ana, project.uuid, "First thoughts.", 1);
    const second = await dig(ana, other.uuid, "Second thoughts.", 2);
    await exec("INSERT INTO dig_posts (uuid, dig_uuid, user_uuid, body, created_at) VALUES (?, ?, ?, 'A reply.', ?)", crypto.randomUUID(), second, dana.uuid, at(3));
    // A dig on a card stays its project's.
    const board = await ok("POST", `/api/projects/${project.uuid}/boards`, { headers: dana.headers, json: { name: "Plan" } });
    const card = await ok("POST", `/api/boards/${board.uuid}/comments`, { headers: dana.headers, json: { content: "Bench" } });
    const onCard = await ok("POST", `/api/projects/${project.uuid}/digs`, { headers: dana.headers, json: { subject: `card:${card.uuid}`, text: "Thursday?" } });

    const migration = env.TEST_MIGRATIONS.find((m) => m.name.startsWith("0035_"))!;
    for (const query of migration.queries) await exec(query);

    expect(await row("SELECT uuid, project_uuid, text FROM digs WHERE user_uuid = ? AND board_item_uuid IS NULL", ana.uuid))
      .toEqual({ uuid: first, project_uuid: null, text: "First thoughts.\n\nSecond thoughts." });
    expect(await row("SELECT count(*) AS n FROM digs WHERE uuid = ?", second)).toEqual({ n: 0 });
    expect(await row("SELECT dig_uuid FROM dig_posts WHERE user_uuid = ?", dana.uuid)).toEqual({ dig_uuid: first });
    expect(await row("SELECT project_uuid FROM digs WHERE uuid = ?", onCard.uuid)).toEqual({ project_uuid: project.uuid });
    // Ana keeps the paper now, on her default shelf, so both projects still see her words.
    expect(await row("SELECT shelf_uuid FROM copies WHERE user_uuid = ? AND paper_sha256 = ? AND deleted_at IS NULL", ana.uuid, A_PAPER))
      .toEqual({ shelf_uuid: await defaultShelf(ana) });
    for (const p of [project, other]) {
      expect((await ok("GET", `/api/projects/${p.uuid}`, { headers: dana.headers })).digs.map((d: any) => d.uuid)).toContain(first);
    }
  });
});

describe("a project in its members' nooks", () => {
  const nookOf = (who: Account) => ok("GET", `/api/users/${who.uuid}/nook`, { headers: who.headers });

  it("gives each member a colour of their own for each project, apart from their others, theirs to change", async () => {
    const dana = await register(), ana = await register();
    const first = await start(dana, "Error dynamics"), second = await start(dana, "Reading group");
    expect(first.color).toBe(PROJECT_COLORS[0]);
    expect(second.color).toBe(PROJECT_COLORS[1]);
    // Ana joins the second as her first project: her colour for it is hers.
    await invite(dana, second, ana);
    expect((await nookOf(ana)).projects.map((p: any) => [p.name, p.color])).toEqual([["Reading group", PROJECT_COLORS[0]]]);
    expect((await nookOf(dana)).projects.map((p: any) => [p.name, p.color])).toEqual([["Error dynamics", PROJECT_COLORS[0]], ["Reading group", PROJECT_COLORS[1]]]);

    // Dana recolours one; Ana's is untouched, and a colour must be one.
    const changed = await ok("PUT", `/api/projects/${second.uuid}/membership`, { headers: dana.headers, json: { color: "#12ABef" } });
    expect(changed).toMatchObject({ color: "#12abef", shows_private_shelf: false });
    expect((await ok("GET", `/api/projects/${second.uuid}`, { headers: ana.headers })).color).toBe(PROJECT_COLORS[0]);
    expect((await call("PUT", `/api/projects/${second.uuid}/membership`, { headers: dana.headers, json: { color: "red" } })).status).toBe(422);
    expect((await call("PUT", `/api/projects/${second.uuid}/membership`, { headers: dana.headers, json: {} })).status).toBe(422);
    // Choosing the other thing leaves the colour.
    expect(await ok("PUT", `/api/projects/${second.uuid}/membership`, { headers: dana.headers, json: { shows_private_shelf: true } })).toMatchObject({ color: "#12abef", shows_private_shelf: true });

    // A project left or deleted frees its colour for the next.
    await ok("DELETE", `/api/projects/${first.uuid}`, { headers: dana.headers });
    expect((await start(dana, "Third")).color).toBe(PROJECT_COLORS[0]);
    // To someone outside, a project has no colour.
    const stranger = await register();
    expect((await ok("GET", `/api/projects/${second.uuid}`, { headers: stranger.headers })).color).toBeNull();
  });

  it("draws the next colour in turn once all are worn", () => {
    expect(freeColor([])).toBe(PROJECT_COLORS[0]);
    expect(freeColor([PROJECT_COLORS[0], PROJECT_COLORS[2]])).toBe(PROJECT_COLORS[1]);
    expect(freeColor([...PROJECT_COLORS])).toBe(PROJECT_COLORS[0]);
    expect(freeColor([...PROJECT_COLORS, PROJECT_COLORS[0]])).toBe(PROJECT_COLORS[1]);
  });

  it("marks the papers a member keeps with the projects that hold them, and lists a project's other papers and boards only when they chose so", async () => {
    const dana = await register(), ana = await register();
    const first = await start(dana, "Error dynamics"), second = await start(dana, "Reading group");
    await invite(dana, first, ana);
    await copyOf(dana, A_PAPER, "Loss Curves");
    await copyOf(dana, B_PAPER, "Second Paper");
    await ok("POST", `/api/projects/${first.uuid}/papers`, { headers: dana.headers, json: { paper_sha256: A_PAPER } });
    await ok("POST", `/api/projects/${second.uuid}/papers`, { headers: dana.headers, json: { paper_sha256: A_PAPER } });
    await ok("POST", `/api/projects/${second.uuid}/papers`, { headers: dana.headers, json: { paper_sha256: B_PAPER } });
    const board = await ok("POST", `/api/projects/${first.uuid}/boards`, { headers: dana.headers, json: { name: "Open questions" } });
    const show = (who: Account, project: { uuid: string }, shows: boolean) =>
      ok("PUT", `/api/projects/${project.uuid}/membership`, { headers: who.headers, json: { shows_in_nook: shows } });

    // Dana keeps both: each of her papers names its projects, chosen or not.
    const danas = await nookOf(dana);
    expect(Object.fromEntries(danas.papers.map((p: any) => [p.title, [...p.project_uuids].sort()]))).toEqual({
      "Loss Curves": [first.uuid, second.uuid].sort(), "Second Paper": [second.uuid],
    });
    // A project's board is none of her own, and nothing is listed she did not ask for.
    expect(danas.boards).toEqual([]);
    expect(danas.project_boards).toEqual([]);
    expect(danas.project_papers).toEqual([]);
    expect(danas.projects.map((p: any) => p.shows_in_nook)).toEqual([false, false]);

    // Ana is in the first project and keeps none of its papers: her nook has none.
    expect(await nookOf(ana)).toMatchObject({ papers: [], project_papers: [], project_boards: [], stats: { papers: 0, displayed: 0 } });

    // She chooses to have it listed: its paper and its board come, as the project's.
    expect(await show(ana, first, true)).toMatchObject({ shows_in_nook: true, shows_private_shelf: false });
    const anas = await nookOf(ana);
    expect(anas.papers).toEqual([]);
    expect(anas.project_papers).toMatchObject([{ sha256: A_PAPER, title: "Loss Curves", project_uuids: [first.uuid], effort: null }]);
    expect(anas.project_boards).toMatchObject([{ uuid: board.uuid, name: "Open questions", item_count: 0, project_uuid: first.uuid }]);
    expect(anas.projects.map((p: any) => p.shows_in_nook)).toEqual([true]);
    expect(anas.stats).toEqual({ papers: 0, displayed: 0 });
    // Her choice is hers: Dana's nook is as it was.
    expect((await nookOf(dana)).project_boards).toEqual([]);
    expect((await ok("GET", `/api/projects/${first.uuid}`, { headers: dana.headers })).shows_in_nook).toBe(false);

    // Once she keeps the paper it is hers, not listed twice, and says its project.
    await copyOf(ana, A_PAPER, "Loss Curves");
    const hers = await nookOf(ana);
    expect(hers.project_papers).toEqual([]);
    expect(hers.papers.map((p: any) => [p.sha256, p.project_uuids])).toEqual([[A_PAPER, [first.uuid]]]);

    // Nobody else is told any of it.
    const seen = await ok("GET", `/api/users/${ana.uuid}/nook`, { headers: dana.headers });
    expect(seen).not.toHaveProperty("project_papers");
    expect(seen).not.toHaveProperty("project_boards");
    expect(seen.papers[0]).not.toHaveProperty("project_uuids");

    // Chosen off again, the board goes; a boolean is asked for.
    await show(ana, first, false);
    expect((await nookOf(ana)).project_boards).toEqual([]);
    expect((await call("PUT", `/api/projects/${first.uuid}/membership`, { headers: ana.headers, json: { shows_in_nook: "yes" } })).status).toBe(422);

    // A project that is gone no longer marks a paper.
    await ok("DELETE", `/api/projects/${first.uuid}`, { headers: dana.headers });
    expect((await nookOf(dana)).papers.find((p: any) => p.sha256 === A_PAPER).project_uuids).toEqual([second.uuid]);
  });

  it("says on each project in the nook how much is new to its reader, until they have seen it", async () => {
    const dana = await register(), ana = await register();
    const project = await start(dana);
    await invite(dana, project, ana);
    const newIn = async (who: Account, whose: Account = who) =>
      (await ok("GET", `/api/users/${whose.uuid}/nook`, { headers: who.headers })).projects.find((p: any) => p.uuid === project.uuid).new_count;
    expect(await newIn(dana)).toBe(0);

    // Ana adds a paper: new to Dana in her nook, and not to Ana, who added it.
    await copyOf(ana, A_PAPER, "Loss Curves");
    await ok("POST", `/api/projects/${project.uuid}/papers`, { headers: ana.headers, json: { paper_sha256: A_PAPER } });
    expect(await newIn(dana)).toBe(1);
    expect(await newIn(ana)).toBe(0);
    // Reading Ana's nook, Dana is told what is new to Dana; a stranger nothing.
    expect(await newIn(dana, ana)).toBe(1);
    expect(await newIn(await register(), ana)).toBe(0);
    // The paper is still none of Dana's own.
    expect((await ok("GET", `/api/users/${dana.uuid}/nook`, { headers: dana.headers })).papers).toEqual([]);

    // Seen in the project, it is no longer new.
    const opened = await ok("GET", `/api/projects/${project.uuid}`, { headers: dana.headers });
    await ok("POST", `/api/projects/${project.uuid}/reads`, { headers: dana.headers,
      json: { kind: "paper", item: A_PAPER, through: opened.papers[0].news_through } });
    expect(await newIn(dana)).toBe(0);
  });
});

describe("fondness in a project", () => {
  it("is each member's beside the paper, and never tells of a private shelf they did not open", async () => {
    const dana = await register("dana@example.test", "Dana"), ana = await register("ana@example.test", "Ana");
    const name = A_PAPER.slice(0, 32);
    await copyOf(dana, A_PAPER, "Liked by the group");
    await copyOf(ana, A_PAPER, "Liked by the group");
    const project = await start(dana);
    await invite(dana, project, ana);
    await ok("POST", `/api/projects/${project.uuid}/papers`, { headers: dana.headers, json: { paper_sha256: A_PAPER } });
    const said = async () => ((await ok("GET", `/api/projects/${project.uuid}`, { headers: dana.headers })).papers[0].users as any[])
      .map((u) => `${u.user.display_name} ${u.fondness}`).sort();
    expect(await said()).toEqual(["Ana null", "Dana null"]);
    await ok("PUT", `/api/papers/${name}`, { headers: dana.headers, json: { fondness: 5 } });
    await ok("PUT", `/api/papers/${name}`, { headers: ana.headers, json: { fondness: 3 } });
    // A project always says its members': it is nobody's to turn on or off.
    expect(await said()).toEqual(["Ana 3", "Dana 5"]);
    expect(await ok("GET", `/api/projects/${project.uuid}`, { headers: dana.headers })).not.toHaveProperty("shows_fondness");
    // Moved to a private shelf, hers is not said.
    const shelf = await ok("POST", "/api/shelves", { headers: ana.headers, json: { name: "Mine", color: "#123456", is_public: false } });
    await ok("PUT", `/api/papers/${name}`, { headers: ana.headers, json: { shelf_uuid: shelf.uuid } });
    expect(await said()).toEqual(["Ana null", "Dana 5"]);
    // Until she chooses that this project reads what is there.
    await ok("PUT", `/api/projects/${project.uuid}/membership`, { headers: ana.headers, json: { shows_private_shelf: true } });
    expect(await said()).toEqual(["Ana 3", "Dana 5"]);
  });

  it("asks someone who joined for their preferences until they say them", async () => {
    const dana = await register(), ana = await register(), ben = await register();
    // Whoever starts a project is not joining it: nothing is asked.
    const project = await start(dana);
    expect(project.asks_preferences).toBe(false);
    // By the link, the newcomer is asked, and nothing is chosen for them.
    await invite(dana, project, ana);
    const mine = () => ok("GET", `/api/projects/${project.uuid}`, { headers: ana.headers });
    expect(await mine()).toMatchObject({ asks_preferences: true, shows_in_nook: false, shows_in_lounge: false, shows_private_shelf: false });
    // A colour is not an answer.
    expect((await ok("PUT", `/api/projects/${project.uuid}/membership`, { headers: ana.headers, json: { color: "#12abef" } })).asks_preferences).toBe(true);
    // The three said together are, and are kept as said.
    const said = await ok("PUT", `/api/projects/${project.uuid}/membership`, { headers: ana.headers, json: { shows_in_nook: true, shows_in_lounge: true, shows_private_shelf: false } });
    expect(said).toMatchObject({ asks_preferences: false, shows_in_nook: true, shows_in_lounge: true, shows_private_shelf: false });
    expect((await mine()).asks_preferences).toBe(false);
    // Invited by name and accepting, the same question waits.
    await ok("POST", `/api/projects/${project.uuid}/invitations`, { headers: dana.headers, json: { user_uuid: ben.uuid } });
    expect((await ok("POST", `/api/projects/${project.uuid}/invitation/accept`, { headers: ben.headers })).asks_preferences).toBe(true);
    // Nobody else is asked on their account.
    expect((await ok("GET", `/api/projects/${project.uuid}`, { headers: dana.headers })).asks_preferences).toBe(false);
  });

});

describe("a project of more papers than D1 binds values", () => {
  it("shows every one of them with its members' copies", async () => {
    const dana = await register("many-papers@example.test", "Dana");
    const project = await start(dana, "A long shelf");
    const shelf = await defaultShelf(dana);
    const digests = Array.from({ length: 105 }, (_, i) => `c${i.toString(16).padStart(63, "0")}`);
    for (const digest of digests) {
      await paperWithCopy(dana, digest, `Paper ${digest.slice(-3)}`, { shelfUuid: shelf });
      await ok("POST", `/api/projects/${project.uuid}/papers`, { headers: dana.headers, json: { paper_sha256: digest } });
    }
    const shown = await ok("GET", `/api/projects/${project.uuid}`, { headers: dana.headers });
    expect(shown.papers.map((p: any) => p.sha256).sort()).toEqual(digests);
    for (const paper of shown.papers) expect(paper.users.map((c: any) => c.user.uuid)).toEqual([dana.uuid]);
  }, 30_000);
});
