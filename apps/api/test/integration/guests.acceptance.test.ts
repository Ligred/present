import { createdInviteSchema, groupSchema, groupSummarySchema } from "@present/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { startApi, type Person } from "./api-app.js";

// T014 acceptance: guest restrictions on every administration route (US8.4, FR-013), merging
// with no live invite (US8.6), account deletion (FR-012) and cleanup that removes exactly what
// FR-014 names. T015 acceptance: names that show nothing are refused wherever they are typed.

let api: Awaited<ReturnType<typeof startApi>>;

beforeAll(async () => {
  api = await startApi();
}, 60_000);

afterAll(async () => {
  await api?.stop();
});

async function newGroup(owner: Person, name = "Сім’я") {
  const { status, body } = await api.call("POST", "groups", owner, { name, emoji: "🏠" });
  expect(status).toBe(201);
  return groupSummarySchema.parse(body).id;
}

async function invite(groupId: string, who: Person) {
  const { status, body } = await api.call("POST", `groups/${groupId}/invites`, who, {});
  expect(status).toBe(201);
  return createdInviteSchema.parse(body);
}

async function join(who: Person, groupId: string, inviter: Person, name?: string) {
  const { token } = await invite(groupId, inviter);
  const response = await api.call("POST", "invites/accept", who, { token, name });
  expect(response.status).toBe(200);
}

/** Someone's role in each of their groups, by group id. */
async function memberships(who: Person) {
  const { body } = await api.call("GET", "groups", who);
  return Object.fromEntries(
    groupSummarySchema
      .array()
      .parse(body)
      .map((group) => [group.id, group.role]),
  );
}

/** Each member's role, by user id, as a member sees the group. */
async function rolesIn(groupId: string, viewer: Person) {
  const { body } = await api.call("GET", `groups/${groupId}`, viewer);
  return Object.fromEntries(
    groupSchema.parse(body).members.map((member) => [member.userId, member.role]),
  );
}

const isLive = async (who: Person) =>
  (await api.sql`select deleted_at from profiles where id = ${who.id}`)[0]?.deleted_at === null;

const preview = (token: string) => api.call("POST", "invites/preview", undefined, { token });

/** An owner and a guest who joined the owner's group under a name. */
async function withGuest() {
  const owner = await api.person("Owner");
  const guest = await api.person("", { guest: true });
  const id = await newGroup(owner);
  await join(guest, id, owner, "Гість");
  return { owner, guest, id };
}

describe("T014: a guest and group administration (US8.4)", () => {
  it("refuses a guest every administration route and changes nothing", async () => {
    const { owner, guest, id } = await withGuest();
    const member = await api.person("Member");
    await join(member, id, owner);
    const kept = await invite(id, owner);
    const before = await rolesIn(id, owner);

    const statuses = [
      await api.call("DELETE", `groups/${id}`, guest),
      await api.call("PATCH", `groups/${id}`, guest, { emoji: "🎁" }),
      await api.call("PATCH", `groups/${id}/members/${member.id}`, guest, { role: "admin" }),
      await api.call("PATCH", `groups/${id}/members/${owner.id}`, guest, { role: "member" }),
      await api.call("DELETE", `groups/${id}/members/${member.id}`, guest),
      await api.call("DELETE", `groups/${id}/members/${owner.id}`, guest),
      await api.call("POST", `groups/${id}/transfer`, guest, { userId: member.id }),
      await api.call("DELETE", `invites/${kept.id}`, guest),
    ].map((response) => response.status);

    expect(statuses).toEqual([403, 403, 403, 403, 403, 403, 403, 403]);
    expect(await rolesIn(id, owner)).toEqual(before);
    const { body } = await api.call("GET", `groups/${id}`, owner);
    expect(groupSchema.parse(body).emoji).toBe("🏠");
    expect((await preview(kept.token)).status).toBe(200);
  });

  it("refuses making a guest admin or owner, and the guest stays a member", async () => {
    const { owner, guest, id } = await withGuest();
    const admin = await api.person("Admin");
    await join(admin, id, owner);
    await api.call("PATCH", `groups/${id}/members/${admin.id}`, owner, { role: "admin" });

    const toAdmin = await api.call("PATCH", `groups/${id}/members/${guest.id}`, owner, {
      role: "admin",
    });
    const toOwner = await api.call("POST", `groups/${id}/transfer`, owner, { userId: guest.id });
    const byAdmin = await api.call("PATCH", `groups/${id}/members/${guest.id}`, admin, {
      role: "admin",
    });

    expect([toAdmin.body.code, toOwner.body.code]).toEqual(["GUEST_ROLE", "GUEST_ROLE"]);
    expect([toAdmin.status, toOwner.status, byAdmin.status]).toEqual([403, 403, 403]);
    expect(await rolesIn(id, owner)).toEqual({
      [owner.id]: "owner",
      [guest.id]: "member",
      [admin.id]: "admin",
    });
  });

  it("lets a guest outside any group only join or delete itself (FR-013)", async () => {
    const owner = await api.person("Owner");
    const id = await newGroup(owner);
    const guest = await api.person("Ніхто", { guest: true });

    const statuses = [
      await api.call("GET", "groups", guest),
      await api.call("GET", "people", guest),
      await api.call("GET", `groups/${id}`, guest),
      await api.call("POST", "groups", guest, { name: "Моя", emoji: "🎁" }),
      await api.call("POST", `groups/${id}/invites`, guest, {}),
    ].map((response) => response.status);

    expect(statuses).toEqual([403, 403, 403, 403, 403]);
    expect((await api.call("GET", "me", guest)).body.isGuest).toBe(true);
    expect((await api.call("DELETE", "me", guest)).status).toBe(204);
    expect(await isLive(guest)).toBe(false);
  });
});

describe("T014: merging a guest into an account (US8.6)", () => {
  const merge = (account: Person, guest: Person) =>
    api.call("POST", "me/merge-guest", account, { guestToken: guest.token });

  it("needs no live invite, and the account was never invited", async () => {
    const { owner, guest, id } = await withGuest();
    const account = await api.person("Андрій");
    await api.sql`update group_invites set expires_at = now() - interval '1 second'
      where group_id = ${id}`;
    await api.sql`update group_invites set revoked_at = now() where group_id = ${id}`;

    expect((await merge(account, guest)).status).toBe(204);

    expect(await memberships(account)).toEqual({ [id]: "member" });
    const { body } = await api.call("GET", `groups/${id}`, owner);
    expect(
      groupSchema.parse(body).members.map(({ displayName, isGuest }) => ({ displayName, isGuest })),
    ).toEqual([
      { displayName: "Owner", isGuest: false },
      { displayName: "Андрій", isGuest: false },
    ]);
    expect(await isLive(guest)).toBe(false);
    expect(api.auth.deleted).toContain(guest.id);
  });

  it("keeps the account's own role where both are members", async () => {
    const { owner, guest, id } = await withGuest();
    const account = await api.person("Admin");
    await join(account, id, owner);
    await api.call("PATCH", `groups/${id}/members/${account.id}`, owner, { role: "admin" });

    expect((await merge(account, guest)).status).toBe(204);

    expect(await rolesIn(id, owner)).toEqual({ [owner.id]: "owner", [account.id]: "admin" });
    const { body } = await api.call("GET", "groups", owner);
    expect(groupSummarySchema.array().parse(body)[0]?.memberCount).toBe(2);
  });

  it("changes nothing for the token of a guest that is already deleted", async () => {
    const { guest } = await withGuest();
    const account = await api.person("Account");
    await api.call("DELETE", "me", guest);

    expect((await merge(account, guest)).status).toBe(400);

    expect(await memberships(account)).toEqual({});
    expect(await isLive(account)).toBe(true);
  });
});

describe("T014: deleting an account (FR-012)", () => {
  it("leaves every group, revokes their invites and refuses the old token", async () => {
    const owner = await api.person("Owner");
    const leaver = await api.person("Leaver");
    const [first, second] = [await newGroup(owner, "Перша"), await newGroup(owner, "Друга")];
    await join(leaver, first, owner);
    await join(leaver, second, owner);
    const theirs = await invite(first, leaver);

    expect((await api.call("DELETE", "me", leaver)).status).toBe(204);

    expect(await rolesIn(first, owner)).toEqual({ [owner.id]: "owner" });
    expect(await rolesIn(second, owner)).toEqual({ [owner.id]: "owner" });
    expect((await api.call("GET", "people", owner)).body).toEqual([]);
    expect((await preview(theirs.token)).status).toBe(404);
    expect((await api.call("DELETE", "me", leaver)).status).toBe(401);
    expect((await api.call("GET", "groups", leaver)).status).toBe(401);
    expect(api.auth.deleted).toContain(leaver.id);
  });

  it("passes a group to the oldest registered member, not to an older guest", async () => {
    const { owner, guest, id } = await withGuest();
    const [older, newer] = [await api.person("Older"), await api.person("Newer")];
    await join(older, id, owner);
    await join(newer, id, owner);

    await api.call("DELETE", "me", owner);

    expect(await rolesIn(id, guest)).toEqual({
      [guest.id]: "member",
      [older.id]: "owner",
      [newer.id]: "member",
    });
  });
});

describe("T015: names that show nothing", () => {
  it.each(["\u3164", "\u2800", "\u115f\u1160", "\u034f", "\u2028\u2029", "\u{e0041}\u{e007f}"])(
    "refuses %j as a profile, group or guest name",
    async (blank) => {
      const owner = await api.person("Owner");
      const id = await newGroup(owner);
      const { token } = await invite(id, owner);
      const guest = await api.person("", { guest: true });

      const statuses = [
        await api.call("PATCH", "me", owner, { displayName: blank }),
        await api.call("POST", "groups", owner, { name: blank, emoji: "🏠" }),
        await api.call("PATCH", `groups/${id}`, owner, { name: blank }),
        await api.call("POST", "groups", owner, { name: "Друзі", emoji: blank }),
        await api.call("POST", "invites/accept", guest, { token, name: blank }),
      ].map((response) => response.status);

      expect(statuses).toEqual([400, 400, 400, 400, 400]);
      expect((await api.call("GET", "me", owner)).body.displayName).toBe("Owner");
      expect(await memberships(owner)).toEqual({ [id]: "owner" });
      expect((await api.call("GET", "groups", guest)).status).toBe(403);
    },
  );

  it("counts a name's length in characters, so an emoji counts once", async () => {
    const owner = await api.person("Owner");

    const rename = (length: number) =>
      api.call("PATCH", "me", owner, { displayName: "🎁".repeat(length) });
    const create = (length: number) =>
      api.call("POST", "groups", owner, { name: "🎄".repeat(length), emoji: "🏠" });

    const [name, group] = [await rename(80), await create(120)];

    expect([name.status, group.status]).toEqual([200, 201]);
    expect([...name.body.displayName]).toHaveLength(80);
    expect([(await rename(81)).status, (await create(121)).status]).toEqual([400, 400]);
  });
});

// Cleanup runs over the whole database, so these come last: everything above is either
// deleted already or a guest who is in a group and active today.
describe("T014: cleanup (FR-014)", () => {
  const run = () => api.call("GET", "maintenance/cleanup", { id: "", token: "cron-test-secret" });
  const setAge = (who: Person, created: number, seen: number) => api.sql`
    update profiles set created_at = now() - ${created} * interval '1 day',
      last_seen_at = now() - ${seen} * interval '1 day' where id = ${who.id}`;
  const orphan = "00000000-0000-4000-8000-0000000000cc";

  it("removes exactly abandoned guests, orphaned anonymous users and old limits", async () => {
    const { owner, guest: inactive, id } = await withGuest();
    const { guest: nearly } = await withGuest();
    const { guest: veteran } = await withGuest();
    const { owner: remover, guest: removed, id: left } = await withGuest();
    const arriving = await api.person("Arriving", { guest: true });
    const registered = await api.person("Registered");
    const kept = await invite(id, owner);
    await api.call("DELETE", `groups/${left}/members/${removed.id}`, remover);
    await setAge(inactive, 120, 91);
    await setAge(nearly, 120, 89);
    await setAge(veteran, 400, 0);
    await setAge(removed, 2, 0);
    await setAge(registered, 400, 400);
    api.auth.anonymous = [
      { id: orphan, createdAt: new Date(Date.now() - 2 * 86_400_000) },
      { id: arriving.id, createdAt: new Date() },
    ];
    await api.sql`insert into rate_limits (key, window_start, count) values
      ('acceptance-expired', now() - interval '25 hours', 1),
      ('acceptance-current', now() - interval '23 hours', 1)`;
    api.auth.deleted.length = 0;

    const first = await run();

    expect(first.status).toBe(200);
    expect(first.body).toEqual({ guests: 2, authUsers: 1 });
    expect(api.auth.deleted).toEqual(expect.arrayContaining([inactive.id, removed.id, orphan]));
    for (const who of [inactive, removed]) expect(await isLive(who)).toBe(false);
    for (const who of [nearly, veteran, arriving, registered, owner, remover]) {
      expect(api.auth.deleted).not.toContain(who.id);
      expect(await isLive(who)).toBe(true);
    }
    expect(await rolesIn(id, owner)).toEqual({ [owner.id]: "owner" });
    expect(await rolesIn(left, remover)).toEqual({ [remover.id]: "owner" });
    expect((await preview(kept.token)).status).toBe(200);
    const keys = await api.sql`select key from rate_limits where key like 'acceptance-%'`;
    expect(keys.map((row) => row.key)).toEqual(["acceptance-current"]);

    api.auth.anonymous = [];
    expect((await run()).body).toEqual({ guests: 0, authUsers: 0 });
  });
});
