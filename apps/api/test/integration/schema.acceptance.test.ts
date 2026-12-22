import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { databaseUrl } from "./database-url.js";

// T004 acceptance: migrating an empty database, the rules of data-model.md and
// row level security, each proven against a throwaway database of its own.

type Row = Record<string, unknown>;

const suffix = randomUUID().replaceAll("-", "");
const databaseName = `acceptance_${suffix}`;
const readerRole = `acceptance_reader_${suffix}`;
const migrationsFolder = fileURLToPath(new URL("../../drizzle", import.meta.url));
const journal = JSON.parse(readFileSync(`${migrationsFolder}/meta/_journal.json`, "utf8")) as {
  entries: { tag: string }[];
};

const server = postgres(databaseUrl, { max: 1 });
const target = new URL(databaseUrl);
target.pathname = `/${databaseName}`;
let sql: postgres.Sql;

const applyMigrations = () => migrate(drizzle(sql), { migrationsFolder });

beforeAll(async () => {
  await server.unsafe(`create database ${databaseName}`);
  sql = postgres(target.href, { max: 1, onnotice: () => {} });
  await applyMigrations();
});

afterAll(async () => {
  await sql?.end();
  await server.unsafe(`drop database if exists ${databaseName} with (force)`);
  await server.unsafe(`drop role if exists ${readerRole}`);
  await server.end();
});

const insert = (table: string, row: Row) => sql`insert into ${sql(table)} ${sql(row)}`;

async function create(table: string, values: Row = {}) {
  const id = randomUUID();
  await insert(table, { id, ...values });
  return id;
}

const person = (values: Row = {}) =>
  create("profiles", { display_name: "Acceptance", locale: "en", ...values });
const family = () => create("groups", { name: "Acceptance", emoji: "x" });
const gift = async (ownerId: string) => {
  const wishlistId = await create("wishlists", {
    owner_id: ownerId,
    title: "List",
    visibility: "private",
  });
  return create("items", { wishlist_id: wishlistId, title: "Gift" });
};
const fund = (recipientId: string, organizerId: string, values: Row = {}) =>
  create("gift_pools", {
    recipient_id: recipientId,
    organizer_id: organizerId,
    title: "Pool",
    target_minor: 500,
    currency: "EUR",
    ...values,
  });
const occasion = async () =>
  create("events", {
    type: "occasion",
    title: "Party",
    date: "2027-06-01",
    organizer_id: await person(),
  });

const refuses = (query: PromiseLike<unknown>, constraint: string) =>
  expect(query).rejects.toMatchObject({ constraint_name: constraint });

// the name is always a qualified table name from this file or the catalog
const countRows = async (client: postgres.Sql, table: string) => {
  const [row] = await client.unsafe<{ count: number }[]>(
    `select count(*)::int as count from ${table}`,
  );
  return row?.count;
};

describe("migrating an empty database", () => {
  it("records every migration file of the journal as applied", async () => {
    const files = readdirSync(migrationsFolder)
      .filter((file) => file.endsWith(".sql"))
      .map((file) => file.slice(0, -".sql".length))
      .toSorted();
    const tags = journal.entries.map((entry) => entry.tag);
    expect(tags).toEqual(files);
    await expect(countRows(sql, "drizzle.__drizzle_migrations")).resolves.toBe(tags.length);
  });

  it("changes nothing when the migrations run again", async () => {
    const before = await sql`select tablename from pg_tables where schemaname = 'public'`;
    await expect(applyMigrations()).resolves.toBeUndefined();
    const after = await sql`select tablename from pg_tables where schemaname = 'public'`;
    expect(after).toHaveLength(before.length);
  });
});

describe("column types of the data model", () => {
  it("uses uuid for every id and reference", async () => {
    const rows = await sql`
      select table_name, column_name, data_type from information_schema.columns
      where table_schema = 'public' and (column_name = 'id' or right(column_name, 3) = '_id')
        and data_type <> 'uuid'`;
    expect([...rows]).toEqual([]);
  });

  it("uses timestamps with time zone only", async () => {
    const rows = await sql`
      select table_name, column_name from information_schema.columns
      where table_schema = 'public' and data_type = 'timestamp without time zone'`;
    expect([...rows]).toEqual([]);
  });
});

describe("relationships of the data model", () => {
  it("has a foreign key for every line of the diagram", async () => {
    const rows = await sql<{ source: string; target: string }[]>`
      select k.table_name || '.' || k.column_name as source, u.table_name as target
      from information_schema.referential_constraints r
      join information_schema.key_column_usage k
        on k.constraint_schema = r.constraint_schema and k.constraint_name = r.constraint_name
      join information_schema.constraint_column_usage u
        on u.constraint_schema = r.constraint_schema and u.constraint_name = r.constraint_name
      where r.constraint_schema = 'public'`;
    expect(rows.map((row) => `${row.source} -> ${row.target}`)).toEqual(
      expect.arrayContaining([
        "group_members.user_id -> profiles",
        "group_members.group_id -> groups",
        "group_invites.group_id -> groups",
        "wishlists.owner_id -> profiles",
        "items.wishlist_id -> wishlists",
        "wishlist_people.wishlist_id -> wishlists",
        "wishlist_groups.wishlist_id -> wishlists",
        "link_grants.wishlist_id -> wishlists",
        "claims.item_id -> items",
        "gift_pools.item_id -> items",
        "pool_members.pool_id -> gift_pools",
        "event_participants.event_id -> events",
        "santa_exclusions.event_id -> events",
        "santa_assignments.event_id -> events",
        "gift_pools.event_id -> events",
      ]),
    );
  });
});

describe("allowed values of the data model", () => {
  const columns: {
    column: string;
    values: string[];
    invalid: string;
    constraint: string;
    attempt: (value: string) => Promise<unknown>;
  }[] = [
    {
      column: "group role",
      values: ["owner", "admin", "member"],
      invalid: "guest",
      constraint: "group_members_role",
      attempt: async (role) =>
        insert("group_members", { group_id: await family(), user_id: await person(), role }),
    },
    {
      column: "list visibility",
      values: ["private", "selected", "connections", "link"],
      invalid: "public",
      constraint: "wishlists_visibility",
      attempt: async (visibility) =>
        create("wishlists", { owner_id: await person(), title: "List", visibility }),
    },
    {
      column: "claim status",
      values: ["reserved", "bought"],
      invalid: "given",
      constraint: "claims_status",
      attempt: async (status) =>
        create("claims", { item_id: await gift(await person()), user_id: await person(), status }),
    },
    {
      column: "pool status",
      values: ["open", "bought", "cancelled"],
      invalid: "done",
      constraint: "gift_pools_status",
      attempt: async (status) => fund(await person(), await person(), { status }),
    },
    {
      column: "event type",
      values: ["occasion", "secret_santa"],
      invalid: "birthday",
      constraint: "events_type",
      attempt: async (type) =>
        create("events", {
          type,
          title: "Party",
          date: "2027-06-01",
          organizer_id: await person(),
        }),
    },
    {
      column: "rsvp",
      values: ["invited", "yes", "no"],
      invalid: "maybe",
      constraint: "event_participants_rsvp",
      attempt: async (rsvp) =>
        insert("event_participants", { event_id: await occasion(), user_id: await person(), rsvp }),
    },
  ];

  it.each(
    columns.flatMap(({ column, values, attempt }) =>
      values.map((value) => ({ column, value, attempt })),
    ),
  )("accepts $column $value", async ({ value, attempt }) => {
    await expect(attempt(value)).resolves.toBeDefined();
  });

  it.each(columns)("refuses an unknown $column", async ({ invalid, constraint, attempt }) => {
    await refuses(attempt(invalid), constraint);
  });
});

describe("gift pool rules after an update", () => {
  it("keeps the recipient out of the pool when the recipient changes", async () => {
    const [organizer, contributor] = [await person(), await person()];
    const poolId = await fund(await person(), organizer);
    await insert("pool_members", { pool_id: poolId, user_id: contributor });
    await refuses(
      sql`update gift_pools set recipient_id = ${contributor} where id = ${poolId}`,
      "pool_members_not_recipient",
    );
  });

  it("keeps the recipient the owner of the item when the item changes", async () => {
    const owner = await person();
    const poolId = await fund(owner, await person(), { item_id: await gift(owner) });
    const otherItem = await gift(await person());
    await refuses(
      sql`update gift_pools set item_id = ${otherItem} where id = ${poolId}`,
      "gift_pools_recipient_owns_item",
    );
  });

  it("refuses to reopen a cancelled pool while another pool for the item is open", async () => {
    const [owner, organizer] = [await person(), await person()];
    const itemId = await gift(owner);
    const cancelled = await fund(owner, organizer, { item_id: itemId, status: "cancelled" });
    await fund(owner, organizer, { item_id: itemId });
    await refuses(
      sql`update gift_pools set status = 'open' where id = ${cancelled}`,
      "gift_pools_one_active_per_item",
    );
  });
});

describe("row level security without policies", () => {
  let reader: postgres.Sql;

  beforeAll(async () => {
    await sql.unsafe(`create role ${readerRole}`);
    await sql.unsafe(`grant usage on schema public to ${readerRole}`);
    await sql.unsafe(`grant select, insert on all tables in schema public to ${readerRole}`);
    await sql.unsafe(`grant ${readerRole} to current_user`);
    await person();
    await family();
    reader = postgres(target.href, { max: 1, onnotice: () => {} });
    await reader.unsafe(`set role ${readerRole}`);
  });

  afterAll(async () => {
    await reader?.end();
  });

  it("hides every row of every table from a role that may select", async () => {
    const tables = await sql<{ tablename: string }[]>`
      select tablename from pg_tables where schemaname = 'public' order by 1`;
    await expect(countRows(sql, "public.profiles")).resolves.toBeGreaterThan(0);
    const visible = await Promise.all(
      tables.map(async ({ tablename }) => ({
        tablename,
        count: await countRows(reader, `public.${tablename}`),
      })),
    );
    expect(visible.length).toBeGreaterThan(0);
    expect(visible.filter(({ count }) => count !== 0)).toEqual([]);
  });

  it("refuses a write from a role that may insert", async () => {
    await expect(
      reader`insert into groups (name, emoji) values ('Hidden', 'x')`,
    ).rejects.toMatchObject({
      code: "42501",
      message: expect.stringContaining("row-level security"),
    });
  });
});
