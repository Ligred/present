import { randomUUID } from "node:crypto";
import { HttpException } from "@nestjs/common";
import { groupSchema, groupSummarySchema, personSchema } from "@present/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { Database } from "../../src/database/database.js";
import { ClaimEndings } from "../../src/modules/gifting/claim-endings.js";
import { GroupsService } from "../../src/modules/groups/groups.service.js";
import { startApi, type Person } from "./api-app.js";

let api: Awaited<ReturnType<typeof startApi>>;
// serverless instances each hold their own connection, so a race needs several
let racers: Database[] = [];

beforeAll(async () => {
  api = await startApi();
  racers = Array.from({ length: 8 }, () => new Database());
});

afterAll(async () => {
  await Promise.all(racers.map((each) => each.onModuleDestroy()));
  await api?.stop();
});

async function newGroup(owner: Person, name = "Сім’я") {
  const { status, body } = await api.call("POST", "groups", owner, { name, emoji: "🏠" });
  expect(status).toBe(201);
  return groupSummarySchema.parse(body).id;
}

const join = (groupId: string, who: Person, role = "member") =>
  api.sql`insert into group_members (group_id, user_id, role)
    values (${groupId}, ${who.id}, ${role})`;

/** A group with an owner, two admins and a member. */
async function staffed() {
  const owner = await api.person("Owner");
  const admin = await api.person("Admin");
  const other = await api.person("Other");
  const member = await api.person("Member");
  const id = await newGroup(owner);
  await join(id, admin, "admin");
  await join(id, other, "admin");
  await join(id, member);
  return { id, owner, admin, other, member };
}

/** Everything a request could change about a group. */
const snapshot = async (groupId: string) => ({
  group: [...(await api.sql`select name, emoji from groups where id = ${groupId}`)],
  members: [
    ...(await api.sql`select user_id, role from group_members
      where group_id = ${groupId} order by user_id`),
  ],
  invites: [
    ...(await api.sql`select id, revoked_at from group_invites
      where group_id = ${groupId} order by id`),
  ],
});

const ownersOf = async (groupId: string) =>
  (
    await api.sql`select user_id from group_members where group_id = ${groupId} and role = 'owner'`
  ).map((row) => row.user_id);

const leave = (groupId: string, who: Person) =>
  api.call("DELETE", `groups/${groupId}/members/${who.id}`, who);

/** Runs each call on its own connection, all at once; a refusal is never a server error. */
async function race(calls: ((groups: GroupsService) => Promise<unknown>)[]) {
  const results = await Promise.allSettled(
    calls.map((call, index) =>
      call(new GroupsService(racers[index % racers.length] as Database, new ClaimEndings())),
    ),
  );
  const failures = results.flatMap((each) => (each.status === "rejected" ? [each.reason] : []));
  expect(failures.every((reason) => reason instanceof HttpException)).toBe(true);
  return failures;
}

describe("someone outside the group (FR-001: 404, nothing changes)", () => {
  it("answers 404 to a stranger, a member who left and a removed member", async () => {
    const { id, owner, admin, member } = await staffed();
    const [left, removed, stranger] = [
      await api.person("Left"),
      await api.person("Removed"),
      await api.person("Stranger"),
    ];
    await join(id, left);
    await join(id, removed);
    expect((await leave(id, left)).status).toBe(204);
    expect((await api.call("DELETE", `groups/${id}/members/${removed.id}`, owner)).status).toBe(
      204,
    );
    const before = await snapshot(id);

    for (const who of [stranger, left, removed]) {
      const attempts = [
        ["GET", `groups/${id}`, undefined],
        ["PATCH", `groups/${id}`, { name: "Taken" }],
        ["DELETE", `groups/${id}`, undefined],
        ["PATCH", `groups/${id}/members/${member.id}`, { role: "admin" }],
        ["PATCH", `groups/${id}/members/${admin.id}`, { role: "member" }],
        ["PATCH", `groups/${id}/members/${who.id}`, { role: "admin" }],
        ["DELETE", `groups/${id}/members/${member.id}`, undefined],
        ["DELETE", `groups/${id}/members/${owner.id}`, undefined],
        ["POST", `groups/${id}/transfer`, { userId: who.id }],
        ["GET", `groups/${id}/invites`, undefined],
        ["POST", `groups/${id}/invites`, {}],
      ] as const;
      for (const [method, path, body] of attempts) {
        const response = await api.call(method, path, who, body);
        expect(response.status, `${method} ${path}`).toBe(404);
      }
      expect((await api.call("GET", "groups", who)).body).toEqual([]);
    }
    expect(await snapshot(id)).toEqual(before);
  });

  it("closes a deleted group to everyone who was in it", async () => {
    const { id, owner, member } = await staffed();

    expect((await api.call("DELETE", `groups/${id}`, owner)).status).toBe(204);

    for (const who of [owner, member]) {
      expect((await api.call("GET", `groups/${id}`, who)).status).toBe(404);
      expect((await api.call("GET", "groups", who)).body).toEqual([]);
      expect((await api.call("GET", "people", who)).body).toEqual([]);
    }
  });
});

describe("roles cannot be raised from below (FR-011, US8.4)", () => {
  it("keeps a guest member out of every admin and owner action", async () => {
    const { id, member } = await staffed();
    const guest = await api.person("Guest", { guest: true });
    await join(id, guest);
    const before = await snapshot(id);
    const attempts = [
      ["PATCH", `groups/${id}`, { name: "Taken" }],
      ["DELETE", `groups/${id}`, undefined],
      ["PATCH", `groups/${id}/members/${guest.id}`, { role: "admin" }],
      ["PATCH", `groups/${id}/members/${member.id}`, { role: "admin" }],
      ["DELETE", `groups/${id}/members/${member.id}`, undefined],
      ["POST", `groups/${id}/transfer`, { userId: guest.id }],
      ["GET", `groups/${id}/invites`, undefined],
      ["POST", `groups/${id}/invites`, {}],
    ] as const;

    for (const [method, path, body] of attempts) {
      expect((await api.call(method, path, guest, body)).status, `${method} ${path}`).toBe(403);
    }
    expect(await snapshot(id)).toEqual(before);
  });

  it("keeps admins and members from raising themselves or touching the owner", async () => {
    const { id, owner, admin, other, member } = await staffed();
    const before = await snapshot(id);
    const attempts = [
      [admin, "PATCH", `groups/${id}/members/${admin.id}`, { role: "member" }],
      [admin, "PATCH", `groups/${id}/members/${owner.id}`, { role: "member" }],
      [admin, "PATCH", `groups/${id}/members/${other.id}`, { role: "member" }],
      [admin, "PATCH", `groups/${id}/members/${member.id}`, { role: "admin" }],
      [admin, "POST", `groups/${id}/transfer`, { userId: admin.id }],
      [admin, "DELETE", `groups/${id}`, undefined],
      [admin, "DELETE", `groups/${id}/members/${owner.id}`, undefined],
      [member, "PATCH", `groups/${id}/members/${member.id}`, { role: "admin" }],
      [member, "POST", `groups/${id}/transfer`, { userId: member.id }],
      [member, "PATCH", `groups/${id}`, { name: "Taken" }],
    ] as const;

    for (const [who, method, path, body] of attempts) {
      expect((await api.call(method, path, who, body)).status, `${method} ${path}`).toBe(403);
    }
    expect(await snapshot(id)).toEqual(before);
  });

  it("refuses an owner role, or anything else, through a role change", async () => {
    const { id, owner, member } = await staffed();
    const path = `groups/${id}/members/${member.id}`;

    for (const body of [
      { role: "owner" },
      { role: "ADMIN" },
      { role: "admin", userId: owner.id },
      { role: null },
      {},
    ]) {
      expect((await api.call("PATCH", path, owner, body)).status).toBe(400);
    }
    expect(await ownersOf(id)).toEqual([owner.id]);
  });

  it("keeps the owner when they transfer to themselves, a stranger or a former member", async () => {
    const { id, owner, member } = await staffed();
    const stranger = await api.person("Stranger");
    await leave(id, member);
    const transfer = (userId: unknown) =>
      api.call("POST", `groups/${id}/transfer`, owner, { userId });

    expect((await transfer(owner.id)).status).toBe(200);
    expect((await transfer(stranger.id)).status).toBe(404);
    expect((await transfer(member.id)).status).toBe(404);
    expect((await transfer("not-an-id")).status).toBe(400);
    expect(await ownersOf(id)).toEqual([owner.id]);
    expect((await api.call("GET", `groups/${id}`, stranger)).status).toBe(404);
  });

  it("takes powers away on the next request after a transfer or a demotion (US2.3)", async () => {
    const { id, owner, admin, member } = await staffed();
    await api.call("PATCH", `groups/${id}/members/${admin.id}`, owner, { role: "member" });
    await api.call("POST", `groups/${id}/transfer`, owner, { userId: member.id });

    expect((await api.call("PATCH", `groups/${id}`, admin, { name: "Taken" })).status).toBe(403);
    expect((await api.call("DELETE", `groups/${id}`, owner)).status).toBe(403);
    expect(
      (await api.call("POST", `groups/${id}/transfer`, owner, { userId: owner.id })).status,
    ).toBe(403);
    expect(
      (await api.call("PATCH", `groups/${id}/members/${admin.id}`, owner, { role: "admin" }))
        .status,
    ).toBe(403);
    expect(await ownersOf(id)).toEqual([member.id]);
  });
});

describe("exactly one owner, also under races (FR-011)", () => {
  it("survives the owner handing the group to several people and changing roles at once", async () => {
    const { id, owner, admin, other, member } = await staffed();

    const failures = await race([
      (groups) => groups.transfer(owner.id, id, admin.id),
      (groups) => groups.transfer(owner.id, id, other.id),
      (groups) => groups.transfer(owner.id, id, member.id),
      (groups) => groups.changeRole(owner.id, id, admin.id, "member"),
      (groups) => groups.changeRole(owner.id, id, member.id, "admin"),
      (groups) => groups.transfer(owner.id, id, admin.id),
    ]);

    expect(failures.length).toBeGreaterThan(0);
    const owners = await ownersOf(id);
    expect(owners).toHaveLength(1);
    expect([admin.id, other.id, member.id]).toContain(owners[0]);
  });

  it("survives a transfer racing the new owner's leaving and their removal", async () => {
    const { id, owner, admin, member } = await staffed();

    await race([
      (groups) => groups.transfer(owner.id, id, member.id),
      (groups) => groups.removeMember(member.id, id, member.id),
      (groups) => groups.removeMember(admin.id, id, member.id),
      (groups) => groups.removeMember(owner.id, id, owner.id),
    ]);

    expect(await ownersOf(id)).toHaveLength(1);
  });
});

describe("group names (FR-021)", () => {
  it("refuses a bad rename and keeps the old name", async () => {
    const owner = await api.person("Owner");
    const id = await newGroup(owner);
    const before = await snapshot(id);

    for (const body of [
      { name: "a".repeat(121) },
      { name: "" },
      { name: "   " },
      { name: "\u200b\u202e\u2066" },
      { name: "\u200d \u200c" },
      { name: "a\nb" },
      { name: "a\tb" },
      { name: "a\u007f" },
      { name: "a\u0085" },
      { name: null },
      { name: 5 },
      { name: ["a"] },
      { emoji: "" },
      { emoji: "x".repeat(17) },
      { name: "ok", id: randomUUID() },
      {},
    ]) {
      expect((await api.call("PATCH", `groups/${id}`, owner, body)).status).toBe(400);
    }
    expect(await snapshot(id)).toEqual(before);
  });

  it("keeps 120 characters and strips direction overrides and zero-width characters", async () => {
    const owner = await api.person("Owner");
    const id = await newGroup(owner, "я".repeat(120));

    const renamed = await api.call("PATCH", `groups/${id}`, owner, {
      name: "\u202eНова\u200b група\u2069",
      emoji: "👨‍👩‍👧",
    });

    expect(renamed.status).toBe(200);
    expect(groupSchema.parse(renamed.body)).toMatchObject({ name: "Нова група", emoji: "👨‍👩‍👧" });
    expect(await snapshot(id)).toMatchObject({ group: [{ name: "Нова група" }] });
  });

  it("refuses a huge name without a server error and creates nothing", async () => {
    const owner = await api.person("Owner");

    const response = await api.call("POST", "groups", owner, {
      name: "a".repeat(200_000),
      emoji: "x",
    });

    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(response.status).toBeLessThan(500);
    expect((await api.call("GET", "groups", owner)).body).toEqual([]);
  });
});

describe("people (US2.4)", () => {
  it("never shows a stranger, a former member, or a group the caller is not in", async () => {
    const [me, friend, stranger, left, removed] = [
      await api.person("Me"),
      await api.person("Friend"),
      await api.person("Stranger"),
      await api.person("Left"),
      await api.person("Removed"),
    ];
    const ours = await newGroup(me, "Наша");
    const theirs = await newGroup(friend, "Чужа");
    for (const who of [friend, left, removed]) await join(ours, who);
    await join(theirs, stranger);
    await leave(ours, left);
    await api.call("DELETE", `groups/${ours}/members/${removed.id}`, me);
    const peopleOf = async (who: Person) =>
      (await api.call("GET", "people", who)).body.map((each: unknown) => personSchema.parse(each));

    expect(await peopleOf(me)).toEqual([
      expect.objectContaining({
        userId: friend.id,
        groups: [{ id: ours, name: "Наша", emoji: "🏠" }],
      }),
    ]);
    expect(await peopleOf(left)).toEqual([]);
    expect(await peopleOf(removed)).toEqual([]);
    const seenByFriend = await peopleOf(friend);
    expect(seenByFriend.map((person: { userId: string }) => person.userId).sort()).toEqual(
      [me.id, stranger.id].sort(),
    );
    const members = groupSchema.parse((await api.call("GET", `groups/${ours}`, me)).body).members;
    expect(members.map((member) => member.userId).sort()).toEqual([me.id, friend.id].sort());
  });
});
