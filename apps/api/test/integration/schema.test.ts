import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { databaseUrl } from "./database-url.js";

const tables = [
  "claims",
  "event_participants",
  "events",
  "gift_pools",
  "group_invites",
  "group_members",
  "groups",
  "items",
  "link_grants",
  "pool_members",
  "profiles",
  "rate_limits",
  "santa_assignments",
  "santa_exclusions",
  "wishlist_groups",
  "wishlist_people",
  "wishlists",
];

const name = `schema_test_${randomUUID().replaceAll("-", "")}`;
const admin = postgres(databaseUrl, { max: 1 });
const url = new URL(databaseUrl);
url.pathname = `/${name}`;
let sql: postgres.Sql;

beforeAll(async () => {
  await admin.unsafe(`create database ${name}`);
  sql = postgres(url.href, { max: 1, onnotice: () => {} });
  const migrationsFolder = fileURLToPath(new URL("../../drizzle", import.meta.url));
  await migrate(drizzle(sql), { migrationsFolder });
});

afterAll(async () => {
  await sql?.end();
  await admin.unsafe(`drop database if exists ${name} with (force)`);
  await admin.end();
});

const rejects = (query: PromiseLike<unknown>, constraint: string) =>
  expect(query).rejects.toMatchObject({ constraint_name: constraint });

async function profile(values: Record<string, unknown> = {}) {
  const row = { id: randomUUID(), display_name: "Test", locale: "uk", ...values };
  await sql`insert into profiles ${sql(row)}`;
  return row.id;
}

async function group() {
  const id = randomUUID();
  await sql`insert into groups (id, name, emoji) values (${id}, 'Family', 'x')`;
  return id;
}

const member = (groupId: string, userId: string, role = "member") =>
  sql`insert into group_members (group_id, user_id, role) values (${groupId}, ${userId}, ${role})`;

async function item(ownerId: string, values: Record<string, unknown> = {}) {
  const wishlistId = randomUUID();
  await sql`insert into wishlists (id, owner_id, title, visibility)
    values (${wishlistId}, ${ownerId}, 'List', 'private')`;
  const row = { id: randomUUID(), wishlist_id: wishlistId, title: "Item", ...values };
  await sql`insert into items ${sql(row)}`;
  return row.id;
}

async function pool(recipientId: string, organizerId: string, values: object = {}) {
  const row = {
    id: randomUUID(),
    recipient_id: recipientId,
    organizer_id: organizerId,
    title: "Pool",
    target_minor: 1000,
    currency: "UAH",
    ...values,
  };
  await sql`insert into gift_pools ${sql(row)}`;
  return row.id;
}

const poolMember = (poolId: string, userId: string) =>
  sql`insert into pool_members (pool_id, user_id) values (${poolId}, ${userId})`;

describe("schema after migrating an empty database", () => {
  it("has every table of the data model", async () => {
    const rows = await sql<{ name: string }[]>`
      select tablename as name from pg_tables where schemaname = 'public' order by 1`;
    expect(rows.map((row) => row.name)).toEqual(tables);
  });

  it("has row level security on every table and no policies", async () => {
    const unprotected = await sql`
      select relname from pg_class
      where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity`;
    const policies = await sql`select policyname from pg_policies`;
    expect([...unprotected]).toEqual([]);
    expect([...policies]).toEqual([]);
  });

  it("has created_at with time zone on every table", async () => {
    const rows = await sql`
      select table_name from information_schema.columns
      where table_schema = 'public' and column_name = 'created_at'
        and data_type = 'timestamp with time zone' and is_nullable = 'NO'`;
    expect(rows).toHaveLength(tables.length);
  });
});

describe("profiles", () => {
  it.each([
    [null, null],
    [31, 1],
    [29, 2],
    [30, 4],
  ])("accepts birthday day %s month %s", async (birth_day, birth_month) => {
    await expect(profile({ birth_day, birth_month })).resolves.toBeDefined();
  });

  it.each([
    [1, null],
    [null, 1],
    [30, 2],
    [31, 4],
    [0, 1],
    [1, 0],
    [1, 13],
  ])("rejects birthday day %s month %s", async (birth_day, birth_month) => {
    await rejects(profile({ birth_day, birth_month }), "profiles_birthday_real");
  });

  it("keeps no personal data on a deleted profile", async () => {
    await expect(
      profile({ deleted_at: new Date().toISOString(), display_name: null }),
    ).resolves.toBeDefined();
    await rejects(profile({ deleted_at: new Date().toISOString() }), "profiles_tombstone");
    await rejects(profile({ display_name: null }), "profiles_name_present");
  });

  it("never turns a full account back into a guest", async () => {
    const id = await profile({ is_guest: true });
    await sql`update profiles set is_guest = false where id = ${id}`;
    await rejects(
      sql`update profiles set is_guest = true where id = ${id}`,
      "profiles_guest_one_way",
    );
  });
});

describe("groups", () => {
  it("has one owner per group and one membership per person", async () => {
    const [id, first, second] = [await group(), await profile(), await profile()];
    await member(id, first, "owner");
    await rejects(member(id, second, "owner"), "group_members_one_owner");
    await rejects(member(id, first), "group_members_group_id_user_id_pk");
  });

  it("keeps a guest a plain member", async () => {
    const [id, guest] = [await group(), await profile({ is_guest: true })];
    await rejects(member(id, guest, "admin"), "group_members_guest_is_member");
    await member(id, guest);
    await rejects(
      sql`update group_members set role = 'owner' where user_id = ${guest}`,
      "group_members_guest_is_member",
    );
  });
});

describe("items and claims", () => {
  it("needs price and currency together and a quantity of at least one", async () => {
    const owner = await profile();
    await expect(item(owner, { price_minor: 100, currency: "UAH" })).resolves.toBeDefined();
    await rejects(item(owner, { price_minor: 100 }), "items_price_currency");
    await rejects(item(owner, { currency: "UAH" }), "items_price_currency");
    await rejects(item(owner, { quantity: 0 }), "items_quantity_positive");
    await rejects(item(owner, { priority: 4 }), "items_priority_range");
  });

  it("allows one claim per person and item", async () => {
    const [itemId, reader] = [await item(await profile()), await profile()];
    const claim = () => sql`insert into claims (item_id, user_id) values (${itemId}, ${reader})`;
    await claim();
    await rejects(claim(), "claims_item_user");
  });
});

describe("gift pools", () => {
  it("keeps the recipient out of the pool", async () => {
    const [recipient, organizer] = [await profile(), await profile()];
    await rejects(pool(recipient, recipient), "gift_pools_recipient_not_organizer");
    const id = await pool(recipient, organizer);
    await rejects(poolMember(id, recipient), "pool_members_not_recipient");
  });

  it("takes the recipient from the item owner", async () => {
    const [owner, other, organizer] = [await profile(), await profile(), await profile()];
    const item_id = await item(owner);
    await rejects(pool(other, organizer, { item_id }), "gift_pools_recipient_owns_item");
  });

  it("allows one pool per item that is not cancelled", async () => {
    const [owner, organizer] = [await profile(), await profile()];
    const item_id = await item(owner);
    await pool(owner, organizer, { item_id, status: "cancelled" });
    await pool(owner, organizer, { item_id });
    await rejects(pool(owner, organizer, { item_id }), "gift_pools_one_active_per_item");
  });
});

describe("secret santa", () => {
  it("gives everyone one giftee that is not themselves", async () => {
    const [organizer, a, b] = [await profile(), await profile(), await profile()];
    const event = randomUUID();
    await sql`insert into events (id, type, title, date, organizer_id)
      values (${event}, 'secret_santa', 'Santa', '2027-01-01', ${organizer})`;
    const assign = (giver: string, receiver: string) =>
      sql`insert into santa_assignments (event_id, giver_id, receiver_id)
        values (${event}, ${giver}, ${receiver})`;

    await rejects(assign(a, a), "santa_assignments_not_self");
    await assign(a, b);
    await rejects(assign(a, organizer), "santa_assignments_event_id_giver_id_pk");
    await rejects(assign(organizer, b), "santa_assignments_receiver");
  });
});

describe("phase 1 review follow-ups", () => {
  const invite = async (values: object) => {
    const row = {
      group_id: await group(),
      token_hash: randomUUID(),
      expires_at: "2030-01-01T00:00:00Z",
      created_by: await profile(),
      ...values,
    };
    return sql`insert into group_invites ${sql(row)}`;
  };

  it("needs an invite's use limit to be absent or at least one", async () => {
    await expect(invite({ max_uses: null })).resolves.toBeDefined();
    await expect(invite({ max_uses: 1 })).resolves.toBeDefined();
    await rejects(invite({ max_uses: 0 }), "group_invites_max_uses");
  });

  it("names the unique token hashes like every other constraint", async () => {
    const rows = await sql<{ name: string }[]>`
      select conname as name from pg_constraint
      where contype = 'u' and conname like '%token%' order by 1`;
    expect(rows.map((row) => row.name)).toEqual([
      "group_invites_token_hash_unique",
      "wishlists_share_token_hash_unique",
    ]);
  });

  it("does not silently unbind a pool or an event from a deleted group", async () => {
    const [recipient, organizer] = [await profile(), await profile()];
    const forPool = await group();
    await pool(recipient, organizer, { group_id: forPool });
    await rejects(
      sql`delete from groups where id = ${forPool}`,
      "gift_pools_group_id_groups_id_fk",
    );

    const forEvent = await group();
    await sql`insert into events (type, title, date, organizer_id, group_id)
      values ('occasion', 'Party', '2027-01-01', ${organizer}, ${forEvent})`;
    await rejects(sql`delete from groups where id = ${forEvent}`, "events_group_id_groups_id_fk");
  });
});
