import { randomUUID } from "node:crypto";
import { HttpException } from "@nestjs/common";
import { createdInviteSchema, groupSummarySchema, meSchema, type Me } from "@present/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vite-plus/test";
import { Database } from "../../src/database/database.js";
import { RateLimiter } from "../../src/modules/access/rate-limiter.js";
import { ClaimEndings } from "../../src/modules/gifting/claim-endings.js";
import { GroupsService } from "../../src/modules/groups/groups.service.js";
import { InvitesService } from "../../src/modules/groups/invites.service.js";
import { UsersService } from "../../src/modules/users/users.service.js";
import { startApi, type Person } from "./api-app.js";

let api: Awaited<ReturnType<typeof startApi>>;
// serverless instances each hold their own connection, so a race needs several
let racers: Database[] = [];

beforeAll(async () => {
  api = await startApi();
  racers = Array.from({ length: 8 }, () => new Database());
});

// every request here comes from one address, so each test starts with fresh counters
beforeEach(async () => {
  await api.sql`delete from rate_limits`;
});

afterAll(async () => {
  await Promise.all(racers.map((each) => each.onModuleDestroy()));
  await api?.stop();
});

async function family(name = "Сім’я") {
  const owner = await api.person("Owner");
  const { body } = await api.call("POST", "groups", owner, { name, emoji: "🏠" });
  return { id: groupSummarySchema.parse(body).id, owner };
}

async function invite(groupId: string, who: Person, options: object = {}) {
  const { status, body } = await api.call("POST", `groups/${groupId}/invites`, who, options);
  expect(status).toBe(201);
  return createdInviteSchema.parse(body);
}

const accept = (who: Person, token: string, name?: string) =>
  api.call("POST", "invites/accept", who, { token, ...(name !== undefined && { name }) });

const preview = (token: unknown) => api.call("POST", "invites/preview", undefined, { token });

const uses = async (id: string) =>
  (await api.sql`select uses from group_invites where id = ${id}`)[0]?.uses;

const memberCount = async (groupId: string) =>
  (await api.sql`select count(*)::int as n from group_members where group_id = ${groupId}`)[0]?.n;

const inviteCount = async (groupId: string) =>
  (await api.sql`select count(*)::int as n from group_invites where group_id = ${groupId}`)[0]?.n;

const join = (groupId: string, who: Person, role = "member") =>
  api.sql`insert into group_members (group_id, user_id, role)
    values (${groupId}, ${who.id}, ${role})`;

const meOf = async (who: Person): Promise<Me> =>
  meSchema.parse((await api.call("GET", "me", who)).body);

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

/** People who each call from their own connection. */
const entrants = () =>
  Promise.all(
    racers.map(async (database, index) => ({
      database,
      me: await meOf(await api.person(`P${index}`)),
    })),
  );

/** Waits out the last seconds of a ten-minute window, so a burst falls in one window. */
async function awayFromWindowEdge() {
  const left = 600_000 - (Date.now() % 600_000);
  if (left < 5_000) await new Promise((resolve) => setTimeout(resolve, left + 50));
}

describe("someone else's invites (FR-011)", () => {
  it("keeps an admin of another group away, with one answer for real and made-up ids", async () => {
    const mine = await family();
    const theirs = await family();
    const created = await invite(mine.id, mine.owner);
    const intruder = theirs.owner;

    expect((await api.call("GET", `groups/${mine.id}/invites`, intruder)).status).toBe(404);
    expect((await api.call("POST", `groups/${mine.id}/invites`, intruder, {})).status).toBe(404);
    const real = await api.call("DELETE", `invites/${created.id}`, intruder);
    const madeUp = await api.call("DELETE", `invites/${randomUUID()}`, intruder);
    expect(real.status).toBe(404);
    expect(real.body).toEqual(madeUp.body);
    expect(await inviteCount(mine.id)).toBe(1);
    expect((await accept(await api.person("New"), created.token)).status).toBe(200);
  });

  it("closes invites to a member who left and to one who was removed", async () => {
    const { id, owner } = await family();
    const [left, removed] = [await api.person("Left"), await api.person("Removed")];
    await join(id, left);
    await join(id, removed);
    const kept = await invite(id, owner);
    await api.call("DELETE", `groups/${id}/members/${left.id}`, left);
    await api.call("DELETE", `groups/${id}/members/${removed.id}`, owner);
    const fresh = await invite(id, owner);

    for (const who of [left, removed]) {
      expect((await api.call("GET", `groups/${id}/invites`, who)).status).toBe(404);
      expect((await api.call("POST", `groups/${id}/invites`, who, {})).status).toBe(404);
      expect((await api.call("DELETE", `invites/${fresh.id}`, who)).status).toBe(404);
    }
    // removal revoked every active invite, so the removed member cannot come back with one (FR-006)
    expect((await accept(removed, kept.token)).body.code).toBe("INVITE_INVALID");
    expect((await api.call("GET", `groups/${id}`, removed)).status).toBe(404);
    expect(await inviteCount(id)).toBe(2);
    expect((await preview(fresh.token)).status).toBe(200);
  });

  it("lets a demoted admin revoke only the invites they created", async () => {
    const { id, owner } = await family();
    const admin = await api.person("Admin");
    await join(id, admin, "admin");
    const [byAdmin, byOwner] = [await invite(id, admin), await invite(id, owner)];
    await api.call("PATCH", `groups/${id}/members/${admin.id}`, owner, { role: "member" });

    expect((await api.call("DELETE", `invites/${byOwner.id}`, admin)).status).toBe(403);
    expect((await api.call("DELETE", `invites/${byAdmin.id}`, admin)).status).toBe(204);
    expect((await preview(byOwner.token)).status).toBe(200);
    expect((await preview(byAdmin.token)).body.code).toBe("INVITE_INVALID");
  });

  it("lets a guest member neither create, list nor revoke invites (US8.4)", async () => {
    const { id, owner } = await family();
    const guest = await api.person("Guest", { guest: true });
    await join(id, guest);
    const created = await invite(id, owner);

    expect((await api.call("POST", `groups/${id}/invites`, guest, {})).status).toBe(403);
    expect((await api.call("GET", `groups/${id}/invites`, guest)).status).toBe(403);
    expect((await api.call("DELETE", `invites/${created.id}`, guest)).status).toBe(403);
    expect(await inviteCount(id)).toBe(1);
    expect((await preview(created.token)).status).toBe(200);
  });

  it("lets any registered member list their own invites and no others (#22)", async () => {
    const { id, owner } = await family();
    const member = await api.person("Member");
    await join(id, member);
    await invite(id, owner);
    const created = await invite(id, member);

    const { status, body } = await api.call("GET", `groups/${id}/invites`, member);

    expect(status).toBe(200);
    expect(body.map((each: { id: string }) => each.id)).toEqual([created.id]);
  });
});

describe("tokens that do not work (FR-006)", () => {
  it("refuses malformed tokens with 400", async () => {
    const someone = await api.person("Someone");
    for (const body of [
      {},
      { token: "" },
      { token: "a".repeat(201) },
      { token: 5 },
      { token: null },
      { token: ["x"] },
      { token: {} },
      { token: "x", extra: 1 },
    ]) {
      const label = JSON.stringify(body);
      expect((await api.call("POST", "invites/accept", someone, body)).status, label).toBe(400);
      expect((await api.call("POST", "invites/preview", undefined, body)).status, label).toBe(400);
    }
  });

  it("answers odd and look-alike tokens exactly like an unknown one", async () => {
    const { id, owner } = await family();
    const created = await invite(id, owner);
    const [stored] = await api.sql`select token_hash from group_invites where id = ${created.id}`;
    const newcomer = await api.person("New");
    const unknown = await accept(newcomer, "no-such-token");
    const unknownPreview = await preview("no-such-token");

    for (const token of [
      "a".repeat(200),
      " ",
      "\u0000",
      "🎁".repeat(50),
      "' or '1'='1",
      "%00",
      // the database keeps only the hash, which must not open the group
      String(stored?.token_hash),
    ]) {
      const label = JSON.stringify(token);
      const refused = await accept(newcomer, token);
      expect(refused.status, label).toBe(404);
      expect(refused.body, label).toEqual(unknown.body);
      const shown = await preview(token);
      expect(shown.status, label).toBe(404);
      expect(shown.body, label).toEqual(unknownPreview.body);
    }
    expect(await uses(created.id)).toBe(0);
    expect((await api.call("GET", "groups", newcomer)).body).toEqual([]);
  });

  it("previews expired, revoked, used-up and deleted-group invites like unknown ones", async () => {
    const { id, owner } = await family();
    const [expired, revoked, usedUp] = [
      await invite(id, owner),
      await invite(id, owner),
      await invite(id, owner, { maxUses: 1 }),
    ];
    await api.sql`update group_invites set expires_at = now() - interval '1 second'
      where id = ${expired.id}`;
    await api.call("DELETE", `invites/${revoked.id}`, owner);
    await accept(await api.person("First"), usedUp.token);
    const gone = await family();
    const orphan = await invite(gone.id, gone.owner);
    await api.call("DELETE", `groups/${gone.id}`, gone.owner);
    const unknown = await preview("no-such-token");
    const newcomer = await api.person("New");
    const unknownAccept = await accept(newcomer, "no-such-token");

    expect(unknown.body.code).toBe("INVITE_INVALID");
    for (const { token } of [expired, revoked, usedUp, orphan]) {
      const shown = await preview(token);
      expect(shown.status).toBe(404);
      expect(shown.body).toEqual(unknown.body);
    }
    const refused = await accept(newcomer, orphan.token);
    expect(refused.status).toBe(404);
    expect(refused.body).toEqual(unknownAccept.body);
  });

  it("does not count a preview or a signed-out accept as a use", async () => {
    const { id, owner } = await family();
    const created = await invite(id, owner, { maxUses: 1 });

    expect((await preview(created.token)).body).toEqual({
      groupName: "Сім’я",
      inviter: { displayName: "Owner", avatarUrl: null },
    });
    expect((await preview(created.token)).status).toBe(200);
    expect(
      (await api.call("POST", "invites/accept", undefined, { token: created.token })).status,
    ).toBe(401);

    expect(await uses(created.id)).toBe(0);
    expect((await accept(await api.person("New"), created.token)).status).toBe(200);
  });
});

describe("races (FR-006, FR-021)", () => {
  it("lets exactly one of many people in through a single-use invite", async () => {
    const { id, owner } = await family();
    const { id: inviteId, token } = await invite(id, owner, { maxUses: 1 });
    const people = await entrants();

    const statuses = await Promise.all(
      people.map(({ database, me }) => statusOf(invitesOn(database).accept(me, { token }))),
    );

    expect(statuses.filter((status) => status === 200)).toHaveLength(1);
    expect(statuses.filter((status) => status === 404)).toHaveLength(people.length - 1);
    expect(await uses(inviteId)).toBe(1);
    expect(await memberCount(id)).toBe(2);
  });

  it("counts one person opening a single-use link many times at once as one use", async () => {
    const { id, owner } = await family();
    const { id: inviteId, token } = await invite(id, owner, { maxUses: 1 });
    const me = await meOf(await api.person("Eager"));

    const statuses = await Promise.all(
      racers.map((database) => statusOf(invitesOn(database).accept(me, { token }))),
    );

    expect(statuses.every((status) => status < 500)).toBe(true);
    expect(await uses(inviteId)).toBe(1);
    expect(await memberCount(id)).toBe(2);
  });

  it("never passes 100 members when the last places are taken at once", async () => {
    const { id, owner } = await family();
    await api.sql`with added as (
        insert into profiles (id, display_name, locale)
        select gen_random_uuid(), 'x', 'uk' from generate_series(1, 97) returning id)
      insert into group_members (group_id, user_id, role)
      select ${id}, id, 'member' from added`;
    const { token } = await invite(id, owner);
    const people = await entrants();

    const statuses = await Promise.all(
      people.map(({ database, me }) => statusOf(invitesOn(database).accept(me, { token }))),
    );

    expect(statuses.filter((status) => status === 200)).toHaveLength(2);
    expect(statuses.filter((status) => status === 409)).toHaveLength(people.length - 2);
    expect(await memberCount(id)).toBe(100);
  });

  it("never passes 30 groups for one person joining several groups at once", async () => {
    const joiner = await api.person("Joiner");
    await api.sql`with added as (
        insert into groups (name, emoji) select 'G', 'x' from generate_series(1, 28) returning id)
      insert into group_members (group_id, user_id, role)
      select id, ${joiner.id}, 'member' from added`;
    const tokens = [];
    for (let number = 0; number < 4; number++) {
      const { id, owner } = await family(`Ще ${number}`);
      tokens.push((await invite(id, owner)).token);
    }
    const me = await meOf(joiner);

    const statuses = await Promise.all(
      tokens.map((token, index) =>
        statusOf(invitesOn(racers[index] as Database).accept(me, { token })),
      ),
    );

    expect(statuses.filter((status) => status === 200)).toHaveLength(2);
    expect(statuses.filter((status) => status === 409)).toHaveLength(2);
    const [held] = await api.sql`select count(*)::int as n from group_members
      where user_id = ${joiner.id}`;
    expect(held?.n).toBe(30);
  });

  it("lets no more than the limit of one person's attempts through, also at once", async () => {
    const me = await meOf(await api.person("Guesser"));
    await awayFromWindowEdge();

    const statuses = await Promise.all(
      racers.flatMap((database) =>
        [1, 2, 3].map(() => statusOf(invitesOn(database).accept(me, { token: randomUUID() }))),
      ),
    );

    expect(statuses.filter((status) => status === 404)).toHaveLength(20);
    expect(statuses.filter((status) => status === 429)).toHaveLength(4);
  });

  it("leaves the invites revoked when a removal races people joining", async () => {
    const { id, owner } = await family();
    const member = await api.person("Member");
    await join(id, member);
    const created = await invite(id, owner);
    const people = await entrants();

    const statuses = await Promise.all([
      statusOf(
        new GroupsService(racers[0] as Database, new ClaimEndings()).removeMember(
          owner.id,
          id,
          member.id,
        ),
      ),
      ...people.map(({ database, me }) =>
        statusOf(invitesOn(database).accept(me, { token: created.token })),
      ),
    ]);

    expect(statuses.every((status) => status < 500)).toBe(true);
    expect((await accept(await api.person("Late"), created.token)).body.code).toBe(
      "INVITE_INVALID",
    );
    const [row] = await api.sql`select revoked_at from group_invites where id = ${created.id}`;
    expect(row?.revoked_at).not.toBeNull();
  });
});

describe("names and options", () => {
  it("refuses a guest's empty-looking, control-character or long name and keeps the invite", async () => {
    const { id, owner } = await family();
    const created = await invite(id, owner);
    const guest = await api.person("", { guest: true });

    for (const name of ["\u200b\u202e", "\u200d", "a\u0000", "a\nb", "я".repeat(81), 5, null]) {
      const response = await api.call("POST", "invites/accept", guest, {
        token: created.token,
        name,
      });
      expect(response.status, JSON.stringify(name)).toBe(400);
    }
    expect(await uses(created.id)).toBe(0);
    expect((await api.call("GET", "groups", guest)).status).toBe(403);
  });

  it("refuses invite options outside the contract and creates nothing", async () => {
    const { id, owner } = await family();
    const path = `groups/${id}/invites`;

    for (const body of [
      { expiresInDays: 1.5 },
      { expiresInDays: "7" },
      { expiresInDays: -1 },
      { maxUses: 101 },
      { maxUses: -1 },
      { maxUses: 1.5 },
      { maxUses: "1" },
      [],
    ]) {
      expect((await api.call("POST", path, owner, body)).status, JSON.stringify(body)).toBe(400);
    }
    expect(await inviteCount(id)).toBe(0);
  });
});
