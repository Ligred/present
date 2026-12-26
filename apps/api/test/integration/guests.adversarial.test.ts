import { randomUUID } from "node:crypto";
import { HttpException } from "@nestjs/common";
import { createdInviteSchema, groupSummarySchema, meSchema, type Me } from "@present/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { Database } from "../../src/database/database.js";
import { RateLimiter } from "../../src/modules/access/rate-limiter.js";
import { ClaimEndings } from "../../src/modules/gifting/claim-endings.js";
import { GroupsService } from "../../src/modules/groups/groups.service.js";
import { InvitesService } from "../../src/modules/groups/invites.service.js";
import { UsersService } from "../../src/modules/users/users.service.js";
import { startApi, type Person } from "./api-app.js";

let api: Awaited<ReturnType<typeof startApi>>;
// another serverless instance, with its own connection
let racer: Database;

beforeAll(async () => {
  api = await startApi();
  racer = new Database();
}, 60_000);

afterAll(async () => {
  await racer?.onModuleDestroy();
  await api?.stop();
});

async function group(owner: Person, name = "Сім’я") {
  const { body } = await api.call("POST", "groups", owner, { name, emoji: "🏠" });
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
  return Object.fromEntries(body.map((row: any) => [row.id, row.role]));
}

/** Membership rows, those of a deleted profile included. */
const rowsOf = async (who: Person) =>
  (await api.sql`select group_id, role from group_members where user_id = ${who.id}`).map(
    (row) => `${row.group_id}:${row.role}`,
  );

const deletedAt = async (who: Person) =>
  (await api.sql`select deleted_at from profiles where id = ${who.id}`)[0]?.deleted_at;

const meOf = async (who: Person): Promise<Me> =>
  meSchema.parse((await api.call("GET", "me", who)).body);

const merge = (account: Person, guestToken: string, extra: object = {}) =>
  api.call("POST", "me/merge-guest", account, { guestToken, ...extra });

const preview = (token: string) => api.call("POST", "invites/preview", undefined, { token });

const invitesOn = (database: Database) =>
  new InvitesService(
    database,
    new GroupsService(database, new ClaimEndings()),
    new UsersService(database),
    new RateLimiter(database),
  );

/** The HTTP status a service call ends with. */
const statusOf = (call: Promise<unknown>) =>
  call.then(
    () => 200,
    (error: unknown) => (error instanceof HttpException ? error.getStatus() : 500),
  );

/** An owner's group with a guest in it. */
async function family() {
  const owner = await api.person("Owner");
  const guest = await api.person("", { guest: true });
  const id = await group(owner);
  await join(guest, id, owner, "Гість");
  return { owner, guest, id };
}

/**
 * Holds a person's lock, and starts each call only once the one before waits for it,
 * so the calls take the lock in this order when it is let go.
 */
async function inTurn(personId: string, calls: (() => Promise<number>)[]): Promise<number[]> {
  const started: Promise<number>[] = [];
  await api.sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${personId}, 0))`;
    for (const call of calls) {
      started.push(call());
      for (let tries = 0; ; tries += 1) {
        const [row] = await tx`select count(*)::int as n from pg_locks where not granted
          and database = (select database from pg_locks
            where pid = pg_backend_pid() and database is not null limit 1)`;
        if (row?.n === started.length) break;
        if (tries > 400) throw new Error("a call never waited for the lock");
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
    }
  });
  return Promise.all(started);
}

const base64url = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

/** Waits out the last seconds of a ten-minute window, so a burst falls in one window. */
async function awayFromWindowEdge() {
  const left = 600_000 - (Date.now() % 600_000);
  if (left < 5_000) await new Promise((resolve) => setTimeout(resolve, left + 50));
}

describe("merging into someone else's account (US8.6)", () => {
  it("moves the guest only to the caller, whatever person the body names", async () => {
    const { guest, id } = await family();
    const [account, bystander] = [await api.person("Account"), await api.person("Bystander")];

    const response = await merge(account, guest.token, {
      userId: bystander.id,
      accountId: bystander.id,
      email: "bystander@example.com",
    });

    expect(response.status).toBeLessThan(500);
    expect(await memberships(bystander)).toEqual({});
    expect(await rowsOf(bystander)).toEqual([]);
    if (response.status === 204) expect(await memberships(account)).toEqual({ [id]: "member" });
  });

  it("refuses forged, spliced and unsigned guest tokens, and changes nothing", async () => {
    const { guest, id } = await family();
    const { guest: other } = await family();
    const account = await api.person("Account");
    const [header, payload] = guest.token.split(".");
    const claims = JSON.parse(Buffer.from(payload ?? "", "base64url").toString());
    const accountSignature = account.token.split(".")[2];
    const forged = [
      `${header}.${base64url({ ...claims, sub: other.id })}.${guest.token.split(".")[2]}`,
      `${header}.${payload}.${accountSignature}`,
      `${base64url({ alg: "none", typ: "JWT" })}.${payload}.`,
      `${guest.token}x`,
    ];

    for (const token of forged) {
      expect((await merge(account, token)).status, token.slice(-12)).toBe(400);
    }
    expect(await memberships(account)).toEqual({});
    expect(await memberships(guest)).toEqual({ [id]: "member" });
    expect(await deletedAt(other)).toBeNull();
  });

  it("lets a guest pull no account into itself with that account's token", async () => {
    const { guest, id } = await family();
    const account = await api.person("Account");
    const own = await group(account, "Моя");

    const response = await merge(guest, account.token);

    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(response.status).toBeLessThan(500);
    expect(await memberships(account)).toEqual({ [own]: "owner" });
    expect(await memberships(guest)).toEqual({ [id]: "member" });
    expect(await deletedAt(account)).toBeNull();
  });

  it("moves a guest once when two accounts merge it at the same moment", async () => {
    const { owner, guest, id } = await family();
    const [first, second] = [await api.person("First"), await api.person("Second")];

    const statuses = await Promise.all([
      merge(first, guest.token).then((response) => response.status),
      merge(second, guest.token).then((response) => response.status),
    ]);

    expect(statuses.toSorted()).toEqual([204, 400]);
    const winner = statuses[0] === 204 ? first : second;
    expect(await memberships(winner)).toEqual({ [id]: "member" });
    const { body } = await api.call("GET", `groups/${id}`, owner);
    expect(body.members).toHaveLength(2);
    expect((await merge(first, guest.token)).status).toBe(400);
  });

  it("counts a group both are in once against the limit of 30", async () => {
    const owner = await api.person("Owner");
    const [shared, extra] = [await group(owner, "Спільна"), await group(owner, "Ще одна")];
    const account = await api.person("Busy");
    await join(account, shared, owner);
    for (let n = 0; n < 28; n += 1) await group(account, `g${n}`);
    const guest = await api.person("", { guest: true });
    await join(guest, shared, owner, "Гість");
    await join(guest, extra, owner);

    expect((await merge(account, guest.token)).status).toBe(204);

    expect(Object.keys(await memberships(account))).toHaveLength(30);
    expect((await memberships(account))[shared]).toBe("member");
    expect(await rowsOf(guest)).toEqual([]);
  });

  it("keeps the account's own role where both are members, with one owner", async () => {
    const account = await api.person("Account");
    const id = await group(account, "Моя");
    const guest = await api.person("", { guest: true });
    await join(guest, id, account, "Гість");

    expect((await merge(account, guest.token)).status).toBe(204);

    const { body } = await api.call("GET", `groups/${id}`, account);
    expect(body.members.map((member: any) => [member.userId, member.role])).toEqual([
      [account.id, "owner"],
    ]);
    expect(await rowsOf(guest)).toEqual([]);
  });

  it("refuses an old guest token once that guest has become a full account", async () => {
    const { guest, id } = await family();
    // what the first request with the upgraded token records
    await api.sql`update profiles set is_guest = false where id = ${guest.id}`;
    const account = await api.person("Account");
    api.auth.deleted.length = 0;

    expect((await merge(account, guest.token)).status).toBe(400);

    expect(await memberships(account)).toEqual({});
    expect(await rowsOf(guest)).toEqual([`${id}:member`]);
    expect(await deletedAt(guest)).toBeNull();
    expect(api.auth.deleted).not.toContain(guest.id);
  });
});

describe("a merge or a deletion racing a join", () => {
  it("leaves a guest merged while it joins another group in no group", async () => {
    const { owner, guest, id } = await family();
    const other = await group(owner, "Друзі");
    const { token } = await invite(other, owner);
    const account = await api.person("Account");
    const before = await meOf(guest);

    const [merged] = await inTurn(guest.id, [
      () => merge(account, guest.token).then((response) => response.status),
      () => statusOf(invitesOn(racer).accept(before, { token })),
    ]);

    expect(merged).toBe(204);
    expect(await deletedAt(guest)).not.toBeNull();
    expect(await rowsOf(guest)).toEqual([]);
    expect((await memberships(account))[id]).toBe("member");
  });

  it("leaves an account deleted while it joins a group in no group", async () => {
    const owner = await api.person("Owner");
    const id = await group(owner);
    const { token } = await invite(id, owner);
    const leaving = await api.person("Leaving");
    const before = await meOf(leaving);

    const [deleted] = await inTurn(leaving.id, [
      () => api.call("DELETE", "me", leaving).then((response) => response.status),
      () => statusOf(invitesOn(racer).accept(before, { token })),
    ]);

    expect(deleted).toBe(204);
    expect(await rowsOf(leaving)).toEqual([]);
    const { body } = await api.call("GET", "groups", owner);
    expect(body.find((row: any) => row.id === id)?.memberCount).toBe(1);
  });

  it("gives an account joining the guest's group mid-merge one place, and no 500", async () => {
    const { owner, guest, id } = await family();
    const { token } = await invite(id, owner);
    const account = await api.person("Account");
    const before = await meOf(account);

    const statuses = await inTurn(account.id, [
      () => merge(account, guest.token).then((response) => response.status),
      () => statusOf(invitesOn(racer).accept(before, { token })),
    ]);

    expect(statuses[0]).toBe(204);
    expect(statuses.every((status) => status < 500)).toBe(true);
    expect(await rowsOf(account)).toEqual([`${id}:member`]);
  });
});

describe("deleting an account (FR-012)", () => {
  it("deletes only the caller, whatever id the path or the body names", async () => {
    const [caller, other] = [await api.person("Caller"), await api.person("Other")];

    expect((await api.call("DELETE", `me/${other.id}`, caller)).status).toBe(404);
    expect(await deletedAt(caller)).toBeNull();
    const response = await api.call("DELETE", "me", caller, { id: other.id, userId: other.id });

    expect(response.status).toBe(204);
    expect(await deletedAt(caller)).not.toBeNull();
    expect(await deletedAt(other)).toBeNull();
    expect((await api.call("GET", "me", other)).status).toBe(200);
    expect(api.auth.deleted).not.toContain(other.id);
  });

  it("refuses the deleted account's token on every route, a second deletion included", async () => {
    const owner = await api.person("Owner");
    const id = await group(owner);
    const { token } = await invite(id, owner);
    const { guest } = await family();
    const gone = await api.person("Gone");
    await api.call("DELETE", "me", gone);

    const statuses = [
      await api.call("GET", "me", gone),
      await api.call("DELETE", "me", gone),
      await api.call("PATCH", "me", gone, { displayName: "Знову" }),
      await api.call("POST", "groups", gone, { name: "Нова", emoji: "🎁" }),
      await api.call("POST", "invites/accept", gone, { token }),
      await merge(gone, guest.token),
    ].map((response) => response.status);

    expect(statuses).toEqual([401, 401, 401, 401, 401, 401]);
    expect(await rowsOf(gone)).toEqual([]);
    expect(await rowsOf(guest)).toHaveLength(1);
  });

  it("ends in one tombstone when the same account is deleted twice at once", async () => {
    const { guest } = await family();

    const statuses = await Promise.all([
      api.call("DELETE", "me", guest).then((response) => response.status),
      api.call("DELETE", "me", guest).then((response) => response.status),
    ]);

    expect(statuses).toContain(204);
    expect(statuses.every((status) => status === 204 || status === 401)).toBe(true);
    expect(await deletedAt(guest)).not.toBeNull();
    expect(await rowsOf(guest)).toEqual([]);
  });
});

describe("what a guest may not do (US8.4, FR-013)", () => {
  it("refuses a guest member every administration route and every higher role", async () => {
    const { owner, guest, id } = await family();
    const member = await api.person("Member");
    await join(member, id, owner);
    const created = await invite(id, owner);

    const statuses = [
      await api.call("DELETE", `groups/${id}`, guest),
      await api.call("DELETE", `groups/${id}/members/${member.id}`, guest),
      await api.call("PATCH", `groups/${id}/members/${member.id}`, guest, { role: "admin" }),
      await api.call("PATCH", `groups/${id}/members/${guest.id}`, guest, { role: "admin" }),
      await api.call("POST", `groups/${id}/transfer`, guest, { userId: member.id }),
      await api.call("DELETE", `invites/${created.id}`, guest),
      await api.call("PATCH", `groups/${id}/members/${guest.id}`, owner, { role: "admin" }),
    ].map((response) => response.status);
    const asOwner = await api.call("PATCH", `groups/${id}/members/${guest.id}`, owner, {
      role: "owner",
    });

    expect(statuses).toEqual([403, 403, 403, 403, 403, 403, 403]);
    expect([400, 403]).toContain(asOwner.status);
    expect(await memberships(guest)).toEqual({ [id]: "member" });
    expect(await memberships(member)).toEqual({ [id]: "member" });
    expect(await memberships(owner)).toEqual({ [id]: "owner" });
    expect((await preview(created.token)).status).toBe(200);
  });

  it("leaves a guest without groups only joining or deleting itself", async () => {
    const { owner, guest, id } = await family();
    await api.call("DELETE", `groups/${id}/members/${guest.id}`, owner);
    const account = await api.person("Account");

    const statuses = [
      await api.call("GET", "groups", guest),
      await api.call("GET", "people", guest),
      await api.call("GET", `groups/${id}`, guest),
      await api.call("POST", "groups", guest, { name: "Моя", emoji: "🎁" }),
      await merge(guest, account.token),
    ].map((response) => response.status);

    expect(statuses).toEqual([403, 403, 403, 403, 403]);
    const again = await invite(id, owner);
    expect((await api.call("POST", "invites/accept", guest, { token: again.token })).status).toBe(
      200,
    );
    expect(await memberships(guest)).toEqual({ [id]: "member" });
  });
});

describe("cleanup (FR-014)", () => {
  const secret = "cron-test-secret";
  const run = (value = secret) => api.call("GET", "maintenance/cleanup", { id: "", token: value });

  const age = (who: Person, created: number, seen: number) => api.sql`
    update profiles set created_at = now() - ${created} * interval '1 day',
      last_seen_at = now() - ${seen} * interval '1 day' where id = ${who.id}`;

  it("is not there for any caller without the exact secret, and deletes nothing then", async () => {
    const lonely = await api.person("Lonely", { guest: true });
    await age(lonely, 2, 2);
    const person = await api.person("Person");
    const bearer = encodeURIComponent(`Bearer ${secret}`);

    const statuses = [
      await api.call("GET", `maintenance/cleanup?secret=${secret}`),
      await api.call("GET", `maintenance/cleanup?authorization=${bearer}`),
      await run(secret.toUpperCase()),
      await run(`${secret}x`),
      await run(secret.slice(0, -1)),
      await run(`Bearer ${secret}`),
      await api.call("GET", "maintenance/cleanup", person),
      await api.call("POST", "maintenance/cleanup", { id: "", token: secret }),
    ].map((response) => response.status);

    expect(statuses).toEqual([404, 404, 404, 404, 404, 404, 404, 404]);
    expect(await deletedAt(lonely)).toBeNull();
  });

  it("keeps active guests, full accounts and current limits, run twice at once", async () => {
    const { guest: longStanding } = await family();
    const { guest: quiet } = await family();
    const { guest: newcomer } = await family();
    const upgraded = await api.person("Upgraded", { guest: true });
    await age(longStanding, 400, 1);
    await age(quiet, 100, 89);
    await api.sql`update profiles set is_guest = false where id = ${upgraded.id}`;
    await age(upgraded, 100, 100);
    const guesser = await api.person("Guesser");
    await awayFromWindowEdge();
    for (let n = 0; n < 20; n += 1) {
      await api.call("POST", "invites/accept", guesser, { token: randomUUID() });
    }
    api.auth.deleted.length = 0;

    const [first, second] = await Promise.all([run(), run()]);

    expect([first.status, second.status]).toEqual([200, 200]);
    for (const kept of [longStanding, quiet, newcomer, upgraded]) {
      expect(await deletedAt(kept)).toBeNull();
      expect(api.auth.deleted).not.toContain(kept.id);
    }
    expect(await rowsOf(quiet)).toHaveLength(1);
    const limited = await api.call("POST", "invites/accept", guesser, { token: randomUUID() });
    expect(limited.status).toBe(429);
    expect((await run()).body.guests).toBe(0);
  });
});

describe("names and leaving after the review follow-ups (T015)", () => {
  const invisible = [
    "\u180e",
    "\u2063\u2062",
    "\ufeff\u00ad",
    "\u{1d173}\u{1d17a}",
    "\u17b4\u17b5",
    "\u3164\u0301",
    "\u200d\u3164\u200d",
    "\u3000\u2800",
    "\u{e0100}",
  ];

  it("refuses names that only look like nothing wherever a name is typed", async () => {
    const owner = await api.person("Owner");
    const id = await group(owner);
    const { token } = await invite(id, owner);
    const guest = await api.person("", { guest: true });

    for (const value of invisible) {
      const statuses = [
        await api.call("PATCH", "me", owner, { displayName: value }),
        await api.call("POST", "groups", owner, { name: value, emoji: "🎁" }),
        await api.call("POST", "groups", owner, { name: "Нова", emoji: value }),
        await api.call("POST", "invites/accept", guest, { token, name: value }),
      ].map((response) => response.status);
      expect(statuses, JSON.stringify(value)).toEqual([400, 400, 400, 400]);
    }
    expect(await memberships(owner)).toEqual({ [id]: "owner" });
    expect(await rowsOf(guest)).toEqual([]);
  });

  it("drops line separators but refuses other control characters in a name", async () => {
    const who = await api.person("Оля");

    const kept = await api.call("PATCH", "me", who, { displayName: "Оля\u2028\u2029" });
    const refused = await api.call("PATCH", "me", who, { displayName: "Оля\u0085Петрівна" });

    expect(kept.body.displayName).toBe("Оля");
    expect(refused.status).toBe(400);
  });

  it("makes a guest whose sign-in name is invisible type one before joining", async () => {
    const owner = await api.person("Owner");
    const id = await group(owner);
    const { token } = await invite(id, owner);
    const guest = await api.person("\u3164\u2800\u115f", { guest: true });

    expect((await meOf(guest)).displayName).toBe("");
    expect((await api.call("POST", "invites/accept", guest, { token })).status).toBe(400);
    expect(await rowsOf(guest)).toEqual([]);
    expect((await api.call("POST", "invites/accept", guest, { token, name: "Петро" })).status).toBe(
      200,
    );
    expect((await meOf(guest)).displayName).toBe("Петро");
  });

  it("counts 80 emoji as 80 characters all the way to the database", async () => {
    const who = await api.person("🎁".repeat(100));

    expect([...(await meOf(who)).displayName]).toHaveLength(80);
    const saved = await api.call("PATCH", "me", who, { displayName: "🎈".repeat(80) });
    expect(saved.status).toBe(200);
    expect((await api.call("PATCH", "me", who, { displayName: "🎈".repeat(81) })).status).toBe(400);
  });

  it("revokes, on leaving, only the leaver's own invites to that group", async () => {
    const owner = await api.person("Owner");
    const [left, stayed] = [await group(owner, "Перша"), await group(owner, "Друга")];
    const member = await api.person("Member");
    await join(member, left, owner);
    await join(member, stayed, owner);
    const [mine, elsewhere, owners] = [
      await invite(left, member),
      await invite(stayed, member),
      await invite(left, owner),
    ];

    expect((await api.call("DELETE", `groups/${left}/members/${member.id}`, member)).status).toBe(
      204,
    );

    expect((await preview(mine.token)).status).toBe(404);
    expect((await preview(elsewhere.token)).status).toBe(200);
    expect((await preview(owners.token)).status).toBe(200);
  });
});
