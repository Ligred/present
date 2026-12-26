import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { Database } from "../../src/database/database.js";
import { AccountService } from "../../src/modules/account/account.service.js";
import { CleanupService } from "../../src/modules/account/cleanup.service.js";
import { UsersService } from "../../src/modules/users/users.service.js";
import { startApi, type Person } from "./api-app.js";

let api: Awaited<ReturnType<typeof startApi>>;

beforeAll(async () => {
  api = await startApi();
}, 60_000);
afterAll(() => api.stop());

async function group(owner: Person, name = "Сім’я") {
  return (await api.call("POST", "groups", owner, { name, emoji: "🏠" })).body.id as string;
}

async function join(who: Person, id: string, inviter: Person, name?: string) {
  const { body } = await api.call("POST", `groups/${id}/invites`, inviter, {});
  const response = await api.call("POST", "invites/accept", who, { token: body.token, name });
  expect(response.status).toBe(200);
}

/** Someone's role in each of their groups, by group id. */
async function memberships(who: Person) {
  const { body } = await api.call("GET", "groups", who);
  return Object.fromEntries(body.map((row: any) => [row.id, row.role]));
}

async function profile(who: Person) {
  const [row] = await api.sql`select display_name, deleted_at from profiles where id = ${who.id}`;
  return row;
}

const age = (who: Person, days: number) => api.sql`
  update profiles set last_seen_at = now() - ${days} * interval '1 day',
    created_at = now() - ${days} * interval '1 day' where id = ${who.id}`;

async function family() {
  const owner = await api.person("Owner");
  const guest = await api.person("", { guest: true });
  const id = await group(owner);
  await join(guest, id, owner, "Гість");
  return { owner, guest, id };
}

describe("what a guest may not do (US8.4)", () => {
  it("refuses creating groups, inviting, editing and higher roles", async () => {
    const { owner, guest, id } = await family();

    const statuses = [
      await api.call("POST", "groups", guest, { name: "Моя", emoji: "🎁" }),
      await api.call("POST", `groups/${id}/invites`, guest, {}),
      await api.call("GET", `groups/${id}/invites`, guest),
      await api.call("PATCH", `groups/${id}`, guest, { name: "Інша" }),
      await api.call("PATCH", `groups/${id}/members/${guest.id}`, owner, { role: "admin" }),
      await api.call("POST", `groups/${id}/transfer`, owner, { userId: guest.id }),
    ].map((response) => response.status);

    expect(statuses).toEqual([403, 403, 403, 403, 403, 403]);
  });
});

describe("merging a guest into an account (US8.6)", () => {
  const merge = (account: Person, guest: Person) =>
    api.call("POST", "me/merge-guest", account, { guestToken: guest.token });

  it("moves memberships, needs no invite and deletes the guest", async () => {
    const { owner, guest, id } = await family();
    const account = await api.person("Account");
    const other = await group(owner, "Друзі");
    await join(account, other, owner);
    await join(guest, other, owner, "Гість");
    await api.sql`update group_invites set expires_at = now() - interval '1 day'`;

    expect((await merge(account, guest)).status).toBe(204);

    expect(await memberships(account)).toEqual({ [id]: "member", [other]: "member" });
    const { body } = await api.call("GET", `groups/${other}`, owner);
    expect(body.members.map((member: any) => member.userId)).toEqual([owner.id, account.id]);
    expect((await api.call("GET", "me", guest)).status).toBe(401);
    expect((await profile(guest))?.display_name).toBeNull();
    expect(api.auth.deleted).toContain(guest.id);
  });

  it("refuses anything that is not a live guest, and changes nothing", async () => {
    const { owner, guest, id } = await family();
    const account = await api.person("Account");
    const stranger = await api.person("Stranger");

    expect((await merge(account, stranger)).status).toBe(400);
    expect((await merge(account, account)).status).toBe(400);
    expect(
      (await api.call("POST", "me/merge-guest", account, { guestToken: "nonsense" })).status,
    ).toBe(400);
    expect((await merge(guest, guest)).status).toBe(403);
    expect(await memberships(account)).toEqual({});
    expect(await memberships(guest)).toEqual({ [id]: "member" });
    expect((await merge(account, guest)).status).toBe(204);
    expect((await merge(owner, guest)).status).toBe(400);
  });

  it("moves nothing when the account would pass the group limit", async () => {
    const { guest, id } = await family();
    const account = await api.person("Busy");
    for (let n = 0; n < 30; n += 1) await group(account, `g${n}`);

    expect((await merge(account, guest)).status).toBe(409);
    expect(await memberships(guest)).toEqual({ [id]: "member" });
    expect((await profile(guest))?.deleted_at).toBeNull();
  });
});

describe("deleting an account (FR-012)", () => {
  it("leaves a tombstone without personal data and deletes the auth user", async () => {
    const who = await api.person("Оля");
    await api.call("PATCH", "me", who, { birthday: { day: 1, month: 2 } });

    expect((await api.call("DELETE", "me", who)).status).toBe(204);

    const [row] = await api.sql`select display_name, avatar_url, birth_day, birth_month
      from profiles where id = ${who.id}`;
    expect(Object.values(row ?? {})).toEqual([null, null, null, null]);
    expect((await api.call("GET", "me", who)).status).toBe(401);
    expect(api.auth.deleted).toContain(who.id);
  });

  it("passes owned groups to the longest-standing admin, never to a guest", async () => {
    const { owner, guest, id } = await family();
    const [member, admin] = [await api.person("Member"), await api.person("Admin")];
    await join(member, id, owner);
    await join(admin, id, owner);
    await api.call("PATCH", `groups/${id}/members/${admin.id}`, owner, { role: "admin" });
    const alone = await group(owner, "Сама");
    const withGuest = await group(owner, "З гостем");
    await join(guest, withGuest, owner, "Гість");
    const invite = (await api.call("POST", `groups/${id}/invites`, owner, {})).body;

    await api.call("DELETE", "me", owner);

    expect(await memberships(admin)).toEqual({ [id]: "owner" });
    expect(await memberships(guest)).toEqual({ [id]: "member" });
    expect(
      await api.sql`select id from groups where id in ${api.sql([alone, withGuest])}`,
    ).toHaveLength(0);
    expect(
      (await api.call("POST", "invites/preview", undefined, { token: invite.token })).status,
    ).toBe(404);
  });

  it("lets a guest without a group delete itself", async () => {
    const guest = await api.person("Ніхто", { guest: true });

    expect((await api.call("DELETE", "me", guest)).status).toBe(204);
    expect((await profile(guest))?.deleted_at).not.toBeNull();
  });
});

describe("cleanup (FR-014)", () => {
  const run = (secret = "cron-test-secret") =>
    api.call("GET", "maintenance/cleanup", { id: "", token: secret });

  it("is not there without the secret", async () => {
    expect((await run("wrong")).status).toBe(404);
    expect((await api.call("GET", "maintenance/cleanup")).status).toBe(404);
  });

  it("deletes inactive and group-less guests, orphaned auth users and old limits", async () => {
    const { guest: inactive } = await family();
    const { guest: active, id } = await family();
    const lonely = await api.person("Lonely", { guest: true });
    const arriving = await api.person("Arriving", { guest: true });
    const registered = await api.person("Registered");
    await age(inactive, 91);
    await age(lonely, 2);
    await age(registered, 400);
    api.auth.anonymous = [
      { id: "00000000-0000-4000-8000-0000000000aa", createdAt: new Date(0) },
      { id: "00000000-0000-4000-8000-0000000000bb", createdAt: new Date() },
      { id: active.id, createdAt: new Date(0) },
    ];
    await api.sql`insert into rate_limits (key, window_start, count)
      values ('old', now() - interval '2 days', 1), ('new', now(), 1)`;
    api.auth.deleted.length = 0;

    expect((await run()).status).toBe(200);

    expect(api.auth.deleted).toEqual(
      expect.arrayContaining([inactive.id, lonely.id, "00000000-0000-4000-8000-0000000000aa"]),
    );
    for (const kept of [active.id, arriving.id, registered.id]) {
      expect(api.auth.deleted).not.toContain(kept);
    }
    expect(api.auth.deleted).not.toContain("00000000-0000-4000-8000-0000000000bb");
    expect(await memberships(active)).toEqual({ [id]: "member" });
    const keys = await api.sql`select key from rate_limits where key in ('old', 'new')`;
    expect(keys.map((row) => row.key)).toEqual(["new"]);
  });
});

describe("review follow-ups", () => {
  it("lets a guest without a group neither rename itself nor do anything else (FR-013)", async () => {
    const guest = await api.person("Ніхто", { guest: true });

    expect((await api.call("GET", "me", guest)).status).toBe(200);
    expect((await api.call("PATCH", "me", guest, { displayName: "Інше" })).status).toBe(403);
  });

  it("answers a change that lands after deletion with 401, and leaves the tombstone", async () => {
    const who = await api.person("Оля");
    await api.call("DELETE", "me", who);
    const users = new UsersService(new Database());

    await expect(users.update(who.id, { displayName: "Знову" })).rejects.toMatchObject({
      status: 401,
    });
    expect((await profile(who))?.display_name).toBeNull();
  });

  it("keeps a guest that came back after cleanup had listed them", async () => {
    const { guest, id } = await family();
    await age(guest, 91);
    const users = api.app.get(UsersService);
    const read = users.liveGuests.bind(users);
    // the list still says "abandoned" while the row no longer does
    const listing = vi.spyOn(users, "liveGuests").mockImplementationOnce((async () => {
      const stale = await read();
      await age(guest, 0);
      return stale;
    }) as unknown as typeof read);

    await api.app.get(CleanupService).run();

    expect(listing).toHaveBeenCalledOnce();
    expect(await memberships(guest)).toEqual({ [id]: "member" });
    expect((await profile(guest))?.deleted_at).toBeNull();
  });

  it("erases a person once, however many deletions wait for them", async () => {
    const who = await api.person("Оля");
    const account = api.app.get(AccountService);

    expect(await account.erase(who.id)).toBe(true);
    expect(await account.erase(who.id)).toBe(false);
  });

  it("answers a refused cleanup call like a route that is not there", async () => {
    const refused = await api.call("GET", "maintenance/cleanup");
    const unknown = await api.call("GET", "no-such-route");

    expect(refused).toEqual(unknown);
  });
});
