import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { Database } from "../../src/database/database.js";
import { connectedTo, memberOf } from "../../src/modules/access/predicates.js";
import { RateLimiter } from "../../src/modules/access/rate-limiter.js";
import { groups } from "../../src/modules/groups/groups.schema.js";
import { profiles } from "../../src/modules/users/users.schema.js";
import { createTestDatabase } from "./test-database.js";

let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
let database: Database;

beforeAll(async () => {
  testDatabase = await createTestDatabase();
  process.env.DATABASE_URL = testDatabase.url;
  database = new Database();
});

afterAll(async () => {
  await database?.onModuleDestroy();
  await testDatabase?.drop();
});

async function person() {
  const id = randomUUID();
  await testDatabase.sql`insert into profiles (id, display_name, locale) values (${id}, 'P', 'uk')`;
  return id;
}

async function group(...members: string[]) {
  const id = randomUUID();
  await testDatabase.sql`insert into groups (id, name, emoji) values (${id}, 'G', 'x')`;
  for (const member of members) {
    await testDatabase.sql`insert into group_members (group_id, user_id, role)
      values (${id}, ${member}, 'member')`;
  }
  return id;
}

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

describe("access predicates", () => {
  it("lets a member read the group and be connected to the others", async () => {
    const [me, friend] = [await person(), await person()];
    const family = await group(me, friend);

    expect(await readsGroup(me, family)).toBe(true);
    expect(await connected(me, friend)).toBe(true);
    expect(await connected(friend, me)).toBe(true);
    expect(await connected(me, me)).toBe(false);
  });

  it("closes both to a former member from the next query", async () => {
    const [me, friend] = [await person(), await person()];
    const family = await group(me, friend);
    await testDatabase.sql`delete from group_members where user_id = ${me}`;

    expect(await readsGroup(me, family)).toBe(false);
    expect(await connected(me, friend)).toBe(false);
    expect(await connected(friend, me)).toBe(false);
  });

  it("closes both to a stranger, also one who shares a group with a shared friend", async () => {
    const [me, friend, stranger] = [await person(), await person(), await person()];
    const family = await group(me, friend);
    await group(friend, stranger);

    expect(await readsGroup(stranger, family)).toBe(false);
    expect(await connected(stranger, me)).toBe(false);
    expect(await connected(me, stranger)).toBe(false);
  });
});

describe("rate limiter", () => {
  it("allows the limit and refuses the next call, per key", async () => {
    const limiter = new RateLimiter(database);
    const results = [];
    for (let call = 0; call < 4; call++) results.push(await limiter.hit("a", 3, 60_000));

    expect(results).toEqual([true, true, true, false]);
    expect(await limiter.hit("b", 3, 60_000)).toBe(true);
  });

  it("starts again in the next window", async () => {
    const limiter = new RateLimiter(database);
    const at = Date.parse("2030-01-01T00:00:00Z");

    expect(await limiter.hit("c", 1, 1000, at)).toBe(true);
    expect(await limiter.hit("c", 1, 1000, at + 999)).toBe(false);
    expect(await limiter.hit("c", 1, 1000, at + 1000)).toBe(true);
  });

  it("counts every one of simultaneous calls", async () => {
    const limiter = new RateLimiter(database);
    const results = await Promise.all(Array.from({ length: 8 }, () => limiter.hit("d", 5, 60_000)));

    expect(results.filter(Boolean)).toHaveLength(5);
  });
});
