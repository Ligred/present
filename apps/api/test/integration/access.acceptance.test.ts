import { randomUUID } from "node:crypto";
import { createdInviteSchema, groupSummarySchema, personSchema } from "@present/contracts";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { Database } from "../../src/database/database.js";
import { connectedTo, memberOf } from "../../src/modules/access/predicates.js";
import { RateLimiter } from "../../src/modules/access/rate-limiter.js";
import { groups } from "../../src/modules/groups/groups.schema.js";
import { profiles } from "../../src/modules/users/users.schema.js";
import { startApi, type Person } from "./api-app.js";

// T010 acceptance: membership and connection for a member, a former member and a stranger,
// read straight from the predicates and through the API that uses them, and the rate limiter
// allowing calls up to its limit and refusing the ones after.

let api: Awaited<ReturnType<typeof startApi>>;
let database: Database;

beforeAll(async () => {
  api = await startApi();
  // startApi points DATABASE_URL at its own database, so the predicates read the same rows
  database = new Database();
});

afterAll(async () => {
  await database?.onModuleDestroy();
  await api?.stop();
});

async function newGroup(owner: Person) {
  const { status, body } = await api.call("POST", "groups", owner, { name: "Сім’я", emoji: "🏠" });
  expect(status).toBe(201);
  return groupSummarySchema.parse(body).id;
}

const join = (groupId: string, who: Person) =>
  api.sql`insert into group_members (group_id, user_id, role)
    values (${groupId}, ${who.id}, 'member')`;

const readsGroup = async (userId: string, groupId: string) => {
  const rows = await database.db
    .select({ id: groups.id })
    .from(groups)
    .where(and(eq(groups.id, groupId), memberOf(userId, groups.id)));
  return rows.length === 1;
};

const connected = async (userId: string, otherId: string) => {
  const rows = await database.db
    .select({ id: profiles.id })
    .from(profiles)
    .where(and(eq(profiles.id, otherId), connectedTo(userId, profiles.id)));
  return rows.length === 1;
};

/** The people the API lists for someone, as [person, ids of the groups shared]. */
const peopleOf = async (who: Person) => {
  const { status, body } = await api.call("GET", "people", who);
  expect(status).toBe(200);
  return body.map((each: unknown) => {
    const person = personSchema.parse(each);
    return [person.userId, person.groups.map((group) => group.id)];
  });
};

describe("a member", () => {
  it("reads the group and is connected to every other member, in the API too", async () => {
    const [ann, bo, cy] = [await api.person("Ann"), await api.person("Bo"), await api.person("Cy")];
    const family = await newGroup(ann);
    await join(family, bo);
    await join(family, cy);

    expect(await readsGroup(bo.id, family)).toBe(true);
    expect([await connected(bo.id, ann.id), await connected(bo.id, cy.id)]).toEqual([true, true]);
    expect((await api.call("GET", `groups/${family}`, bo)).status).toBe(200);
    expect(await peopleOf(bo)).toEqual([
      [ann.id, [family]],
      [cy.id, [family]],
    ]);
  });
});

describe("a former member", () => {
  it("loses the group and its people on the next request, after leaving or removal", async () => {
    const [ann, bo, cy] = [await api.person("Ann"), await api.person("Bo"), await api.person("Cy")];
    const family = await newGroup(ann);
    await join(family, bo);
    await join(family, cy);

    expect((await api.call("DELETE", `groups/${family}/members/${bo.id}`, bo)).status).toBe(204);
    expect((await api.call("DELETE", `groups/${family}/members/${cy.id}`, ann)).status).toBe(204);

    for (const former of [bo, cy]) {
      expect(await readsGroup(former.id, family)).toBe(false);
      expect(await connected(former.id, ann.id)).toBe(false);
      expect(await connected(ann.id, former.id)).toBe(false);
      expect((await api.call("GET", `groups/${family}`, former)).status).toBe(404);
      expect((await api.call("GET", "groups", former)).body).toEqual([]);
      expect(await peopleOf(former)).toEqual([]);
    }
    expect(await peopleOf(ann)).toEqual([]);
  });

  it("stays connected through a group still shared, and only to its members", async () => {
    const [ann, bo, cy] = [await api.person("Ann"), await api.person("Bo"), await api.person("Cy")];
    const [first, second] = [await newGroup(ann), await newGroup(ann)];
    await join(first, bo);
    await join(first, cy);
    await join(second, bo);

    await api.call("DELETE", `groups/${first}/members/${bo.id}`, bo);

    expect(await connected(bo.id, ann.id)).toBe(true);
    expect(await connected(bo.id, cy.id)).toBe(false);
    expect(await peopleOf(bo)).toEqual([[ann.id, [second]]]);
    expect(await peopleOf(cy)).toEqual([[ann.id, [first]]]);
  });

  it("as a guest without another group, reaches only their profile again (FR-013)", async () => {
    const [ann, guest] = [await api.person("Ann"), await api.person("Gus", { guest: true })];
    const family = await newGroup(ann);
    await join(family, guest);
    expect(await peopleOf(guest)).toEqual([[ann.id, [family]]]);

    await api.call("DELETE", `groups/${family}/members/${guest.id}`, ann);

    expect((await api.call("GET", "people", guest)).status).toBe(403);
    expect((await api.call("GET", "groups", guest)).status).toBe(403);
    expect((await api.call("GET", `groups/${family}`, guest)).status).toBe(403);
    expect((await api.call("GET", "me", guest)).status).toBe(200);
  });
});

describe("a stranger", () => {
  it("reads no group of others and is connected to no one, a friend's friend included", async () => {
    const [ann, bo, cy] = [await api.person("Ann"), await api.person("Bo"), await api.person("Cy")];
    const family = await newGroup(ann);
    const theirs = await newGroup(bo);
    await join(family, bo);
    await join(theirs, cy);

    expect(await readsGroup(cy.id, family)).toBe(false);
    expect(await connected(cy.id, ann.id)).toBe(false);
    expect(await connected(ann.id, cy.id)).toBe(false);
    expect((await api.call("GET", `groups/${family}`, cy)).status).toBe(404);
    expect(await peopleOf(cy)).toEqual([[bo.id, [theirs]]]);
    expect(await peopleOf(ann)).toEqual([[bo.id, [family]]]);
  });

  it("in no group at all sees no group and no people", async () => {
    const [ann, loner] = [await api.person("Ann"), await api.person("Lone")];
    const family = await newGroup(ann);

    expect(await readsGroup(loner.id, family)).toBe(false);
    expect(await readsGroup(loner.id, randomUUID())).toBe(false);
    expect(await connected(loner.id, ann.id)).toBe(false);
    expect((await api.call("GET", "groups", loner)).body).toEqual([]);
    expect(await peopleOf(loner)).toEqual([]);
  });
});

describe("rate limiter", () => {
  const at = Date.parse("2030-01-01T00:00:00Z");

  it.each([1, 2, 5])("allows %i calls in a window and refuses every call after", async (limit) => {
    const limiter = new RateLimiter(database);
    const results: boolean[] = [];
    for (let call = 0; call < limit + 3; call++) {
      results.push(await limiter.hit(`limit-${limit}`, limit, 60_000, at + call));
    }

    expect(results).toEqual([...Array.from({ length: limit }, () => true), false, false, false]);
  });

  it("refuses until the window's last moment and allows again in the next", async () => {
    const limiter = new RateLimiter(database);
    const hit = (key: string, offset: number) => limiter.hit(key, 2, 60_000, at + offset);

    const first = [await hit("edge", 0), await hit("edge", 1), await hit("edge", 59_999)];

    expect(first).toEqual([true, true, false]);
    expect(await hit("other", 59_999)).toBe(true);
    expect([await hit("edge", 60_000), await hit("edge", 60_001)]).toEqual([true, true]);
    expect(await hit("edge", 119_999)).toBe(false);
  });

  it("refuses a limited person's accept even with a working invite, and no one else's", async () => {
    const ann = await api.person("Ann");
    const family = await newGroup(ann);
    const created = await api.call("POST", `groups/${family}/invites`, ann, {});
    const { token } = createdInviteSchema.parse(created.body);
    const [guesser, other] = [await api.person("Guesser"), await api.person("Other")];
    const accept = (who: Person, value: string) =>
      api.call("POST", "invites/accept", who, { token: value });

    for (let attempt = 0; attempt < 20; attempt++) {
      expect((await accept(guesser, randomUUID())).status).toBe(404);
    }

    const refused = await accept(guesser, token);
    expect(refused.status).toBe(429);
    expect(refused.body.code).toBe("RATE_LIMITED");
    expect((await api.call("GET", "groups", guesser)).body).toEqual([]);
    expect((await accept(other, token)).status).toBe(200);
  });
});
