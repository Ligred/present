import { createdInviteSchema, groupSchema, groupSummarySchema } from "@present/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { startApi, type Person } from "./api-app.js";

// T011 acceptance: creating, renaming and deleting a group, role changes and ownership
// transfer with exactly one owner at all times (FR-011), and removal revoking the group's
// active invites (FR-006).

let api: Awaited<ReturnType<typeof startApi>>;

beforeAll(async () => {
  api = await startApi();
});

afterAll(async () => {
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

const rolesIn = async (groupId: string, viewer: Person) => {
  const { body } = await api.call("GET", `groups/${groupId}`, viewer);
  return Object.fromEntries(
    groupSchema.parse(body).members.map((member) => [member.displayName, member.role]),
  );
};

const owners = async (groupId: string) =>
  (
    await api.sql`select user_id from group_members where group_id = ${groupId} and role = 'owner'`
  ).map((row) => row.user_id);

async function invite(groupId: string, who: Person) {
  const { status, body } = await api.call("POST", `groups/${groupId}/invites`, who, {});
  expect(status).toBe(201);
  return createdInviteSchema.parse(body);
}

const accept = (who: Person, token: string) => api.call("POST", "invites/accept", who, { token });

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

describe("creating (US2.1)", () => {
  it("returns the group, with its creator as the owner and only member", async () => {
    const owner = await api.person("Ann");

    const created = await api.call("POST", "groups", owner, { name: " Друзі ", emoji: "🎄" });
    const { id } = groupSummarySchema.parse(created.body);

    expect(created.body).toEqual({
      id,
      name: "Друзі",
      emoji: "🎄",
      role: "owner",
      memberCount: 1,
      faces: [],
      covers: [],
    });
    expect(groupSchema.parse((await api.call("GET", `groups/${id}`, owner)).body)).toEqual({
      id,
      name: "Друзі",
      emoji: "🎄",
      role: "owner",
      members: [
        {
          userId: owner.id,
          displayName: "Ann",
          avatarUrl: null,
          isGuest: false,
          birthday: null,
          role: "owner",
        },
      ],
    });
    expect(await owners(id)).toEqual([owner.id]);
  });
});

describe("renaming and deleting", () => {
  it("lets the owner change name and emoji, seen by every member on the next request", async () => {
    const { id, owner, member } = await staffed();

    const renamed = await api.call("PATCH", `groups/${id}`, owner, { name: "Нова", emoji: "🎁" });

    expect(renamed.status).toBe(200);
    expect(groupSchema.parse(renamed.body)).toMatchObject({ name: "Нова", emoji: "🎁" });
    expect((await api.call("GET", "groups", member)).body).toMatchObject([
      { id, name: "Нова", emoji: "🎁", role: "member", memberCount: 4 },
    ]);
  });

  it("refuses an empty change, and a member's change leaves the group as it was", async () => {
    const { id, owner, member } = await staffed();

    expect((await api.call("PATCH", `groups/${id}`, owner, {})).status).toBe(400);
    expect((await api.call("PATCH", `groups/${id}`, member, { name: "X" })).status).toBe(403);
    expect((await api.call("GET", `groups/${id}`, owner)).body).toMatchObject({ name: "Сім’я" });
  });

  it("lets only the owner delete, which ends it for every member, invites included", async () => {
    const { id, owner, admin, other, member } = await staffed();
    const { token } = await invite(id, member);

    expect((await api.call("DELETE", `groups/${id}`, member)).status).toBe(403);
    expect((await api.call("DELETE", `groups/${id}`, admin)).status).toBe(403);
    expect((await api.call("DELETE", `groups/${id}`, owner)).status).toBe(204);

    for (const who of [owner, admin, other, member]) {
      expect((await api.call("GET", `groups/${id}`, who)).status).toBe(404);
      expect((await api.call("GET", "groups", who)).body).toEqual([]);
      expect((await api.call("GET", "people", who)).body).toEqual([]);
    }
    const late = await accept(await api.person("Late"), token);
    expect(late.status).toBe(404);
    expect(late.body.code).toBe("INVITE_INVALID");
    expect(await api.sql`select id from group_invites where group_id = ${id}`).toHaveLength(0);
  });
});

describe("roles (FR-011)", () => {
  it("lets the owner promote and demote, effective on the next request (US2.3)", async () => {
    const { id, owner, admin, member } = await staffed();
    const setRole = (target: Person, role: string) =>
      api.call("PATCH", `groups/${id}/members/${target.id}`, owner, { role });
    const rename = (who: Person) => api.call("PATCH", `groups/${id}`, who, { emoji: "🎄" });

    const promoted = await setRole(member, "admin");
    expect(groupSchema.parse(promoted.body).members).toContainEqual(
      expect.objectContaining({ userId: member.id, role: "admin" }),
    );
    expect((await rename(member)).status).toBe(200);

    expect((await setRole(admin, "member")).status).toBe(200);
    expect((await rename(admin)).status).toBe(403);
    expect((await api.call("DELETE", `groups/${id}/members/${member.id}`, admin)).status).toBe(403);
    expect(await rolesIn(id, owner)).toEqual({
      Owner: "owner",
      Admin: "member",
      Other: "admin",
      Member: "admin",
    });
  });

  it("never makes a second owner through a role change", async () => {
    const { id, owner, admin } = await staffed();

    const response = await api.call("PATCH", `groups/${id}/members/${admin.id}`, owner, {
      role: "owner",
    });

    expect(response.status).toBe(400);
    expect(await owners(id)).toEqual([owner.id]);
  });

  it("lets no admin or member change a role, their own included", async () => {
    const { id, owner, admin, member } = await staffed();
    const setRole = (who: Person, target: Person, role: string) =>
      api.call("PATCH", `groups/${id}/members/${target.id}`, who, { role });

    expect((await setRole(admin, admin, "member")).status).toBe(403);
    expect((await setRole(member, member, "admin")).status).toBe(403);
    expect((await setRole(member, admin, "member")).status).toBe(403);
    expect(await rolesIn(id, owner)).toEqual({
      Owner: "owner",
      Admin: "admin",
      Other: "admin",
      Member: "member",
    });
  });

  it("hands ownership over with one owner throughout, the old owner becoming an admin", async () => {
    const { id, owner, other, member } = await staffed();

    const handed = await api.call("POST", `groups/${id}/transfer`, owner, { userId: member.id });

    expect(groupSchema.parse(handed.body).role).toBe("admin");
    expect(await owners(id)).toEqual([member.id]);
    const setRole = (who: Person, target: Person) =>
      api.call("PATCH", `groups/${id}/members/${target.id}`, who, { role: "member" });
    expect((await setRole(owner, other)).status).toBe(403);
    expect((await api.call("DELETE", `groups/${id}`, owner)).status).toBe(403);
    expect((await setRole(member, owner)).status).toBe(200);
    expect((await api.call("DELETE", `groups/${id}`, member)).status).toBe(204);
  });

  it("changes nothing when the owner transfers to themselves or to someone outside", async () => {
    const { id, owner } = await staffed();
    const outsider = await api.person("Outsider");
    const transfer = (userId: string) =>
      api.call("POST", `groups/${id}/transfer`, owner, { userId });

    expect((await transfer(owner.id)).status).toBe(200);
    expect((await transfer(outsider.id)).status).toBe(404);
    expect(await owners(id)).toEqual([owner.id]);
  });

  it("keeps the last owner: they cannot leave or be removed, and may delete instead", async () => {
    const owner = await api.person("Ann");
    const admin = await api.person("Bo");
    const id = await newGroup(owner);
    await join(id, admin, "admin");
    await api.call("DELETE", `groups/${id}/members/${admin.id}`, admin);

    const leaving = await api.call("DELETE", `groups/${id}/members/${owner.id}`, owner);
    expect(leaving.status).toBe(409);
    expect(leaving.body.code).toBe("OWNER_MUST_TRANSFER");
    expect(await rolesIn(id, owner)).toEqual({ Ann: "owner" });
    expect((await api.call("DELETE", `groups/${id}`, owner)).status).toBe(204);
    expect((await api.call("GET", "groups", owner)).body).toEqual([]);
  });

  it("lets admins and members leave on their own", async () => {
    const { id, owner, admin, member } = await staffed();
    const leave = (who: Person) => api.call("DELETE", `groups/${id}/members/${who.id}`, who);

    expect([(await leave(admin)).status, (await leave(member)).status]).toEqual([204, 204]);
    expect(await rolesIn(id, owner)).toEqual({ Owner: "owner", Other: "admin" });
  });
});

describe("removal revokes invites (FR-006)", () => {
  it("revokes every active invite of the group, whoever made it, and no other group's", async () => {
    const { id, owner, admin, other, member } = await staffed();
    const elsewhere = await newGroup(owner, "Інша");
    const tokens = [(await invite(id, owner)).token, (await invite(id, member)).token];
    const kept = await invite(elsewhere, owner);

    expect((await api.call("DELETE", `groups/${id}/members/${member.id}`, admin)).status).toBe(204);

    expect((await api.call("GET", `groups/${id}/invites`, other)).body).toEqual([]);
    for (const token of tokens) {
      expect((await accept(await api.person("Late"), token)).body.code).toBe("INVITE_INVALID");
    }
    expect((await api.call("GET", `groups/${elsewhere}/invites`, owner)).body).toHaveLength(1);
    expect((await accept(await api.person("Welcome"), kept.token)).status).toBe(200);
  });

  it("keeps the time of an invite revoked earlier", async () => {
    const { id, owner, member } = await staffed();
    const earlier = await invite(id, owner);
    await api.call("DELETE", `invites/${earlier.id}`, owner);
    await api.sql`update group_invites set revoked_at = '2020-01-01T00:00:00Z'
      where id = ${earlier.id}`;

    await api.call("DELETE", `groups/${id}/members/${member.id}`, owner);

    const [row] = await api.sql`select revoked_at = '2020-01-01T00:00:00Z' as kept
      from group_invites where id = ${earlier.id}`;
    expect(row?.kept).toBe(true);
  });
});
