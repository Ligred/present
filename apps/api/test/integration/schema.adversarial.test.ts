import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { databaseUrl } from "./database-url.js";

// Tries to get rows past the rules of data-model.md and the spec. Every test runs in
// its own throwaway database, so nothing needs cleaning up row by row.

const name = `schema_adversarial_${randomUUID().replaceAll("-", "")}`;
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

const missing = () => randomUUID();
const now = () => new Date().toISOString();

// Unicode built from code points, so the source holds only ASCII.
const letter = (code: number) => String.fromCodePoint(code);
const zeroWidthSpace = String.fromCodePoint(0x200b);
const combiningAcute = String.fromCodePoint(0x0301);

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

async function wishlist(ownerId: string, values: Record<string, unknown> = {}) {
  const row = {
    id: randomUUID(),
    owner_id: ownerId,
    title: "List",
    visibility: "private",
    ...values,
  };
  await sql`insert into wishlists ${sql(row)}`;
  return row.id;
}

async function item(wishlistId: string, values: Record<string, unknown> = {}) {
  const row = { id: randomUUID(), wishlist_id: wishlistId, title: "Item", ...values };
  await sql`insert into items ${sql(row)}`;
  return row.id;
}

async function claim(itemId: string, userId: string, values: Record<string, unknown> = {}) {
  const row = { item_id: itemId, user_id: userId, ...values };
  await sql`insert into claims ${sql(row)}`;
}

async function pool(
  recipientId: string,
  organizerId: string,
  values: Record<string, unknown> = {},
) {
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

async function poolMember(poolId: string, userId: string, values: Record<string, unknown> = {}) {
  const row = { pool_id: poolId, user_id: userId, ...values };
  await sql`insert into pool_members ${sql(row)}`;
}

async function event(organizerId: string, values: Record<string, unknown> = {}) {
  const row = {
    id: randomUUID(),
    type: "secret_santa",
    title: "Santa",
    date: "2027-01-01",
    organizer_id: organizerId,
    ...values,
  };
  await sql`insert into events ${sql(row)}`;
  return row.id;
}

async function invite(groupId: string, createdBy: string, values: Record<string, unknown> = {}) {
  const row = {
    group_id: groupId,
    token_hash: randomUUID(),
    expires_at: "2030-01-01T00:00:00Z",
    created_by: createdBy,
    ...values,
  };
  await sql`insert into group_invites ${sql(row)}`;
}

describe("profiles under attack", () => {
  it.each([
    [-1, 1],
    [32, 1],
    [31, 6],
    [31, 9],
    [31, 11],
    [0, 0],
  ])("refuses birthday day %s month %s", async (birth_day, birth_month) => {
    await rejects(profile({ birth_day, birth_month }), "profiles_birthday_real");
  });

  it.each([
    ["avatar", { avatar_url: "https://example.com/a.png" }],
    ["birthday", { birth_day: 1, birth_month: 1 }],
    ["last seen time", { last_seen_at: "2026-01-01T00:00:00Z" }],
  ])("keeps a tombstone free of its %s", async (_label, values) => {
    await rejects(
      profile({ deleted_at: now(), display_name: null, ...values }),
      "profiles_tombstone",
    );
  });

  it("refuses to tombstone a profile that still has a name, or to name a tombstone", async () => {
    const living = await profile();
    await rejects(
      sql`update profiles set deleted_at = now() where id = ${living}`,
      "profiles_tombstone",
    );
    const dead = await profile({ deleted_at: now(), display_name: null });
    await rejects(
      sql`update profiles set display_name = 'Back' where id = ${dead}`,
      "profiles_tombstone",
    );
  });

  it("never turns a full account into a guest through insert on conflict", async () => {
    const id = await profile();
    await rejects(
      sql`insert into profiles (id, display_name, locale, is_guest)
        values (${id}, 'Test', 'uk', true)
        on conflict (id) do update set is_guest = excluded.is_guest`,
      "profiles_guest_one_way",
    );
  });

  it("cannot be hard deleted while it owns a list", async () => {
    const owner = await profile();
    await wishlist(owner);
    await rejects(
      sql`delete from profiles where id = ${owner}`,
      "wishlists_owner_id_profiles_id_fk",
    );
  });
});

describe("groups under attack", () => {
  it.each([
    ["capitalized", "Owner"],
    ["padded", "admin "],
    ["empty", ""],
    ["look-alike", "owner".replace("o", letter(0x043e))],
  ])("refuses a %s role", async (_label, role) => {
    const [id, user] = [await group(), await profile()];
    await rejects(member(id, user, role), "group_members_role");
  });

  it("refuses a second owner by promotion", async () => {
    const [id, first, second] = [await group(), await profile(), await profile()];
    await member(id, first, "owner");
    await member(id, second);
    await rejects(
      sql`update group_members set role = 'owner' where group_id = ${id} and user_id = ${second}`,
      "group_members_one_owner",
    );
  });

  it("lets one person own two different groups", async () => {
    const user = await profile();
    await member(await group(), user, "owner");
    await expect(member(await group(), user, "owner")).resolves.toBeDefined();
  });

  it("keeps a guest a plain member through insert on conflict", async () => {
    const [id, guest] = [await group(), await profile({ is_guest: true })];
    await member(id, guest);
    await rejects(
      sql`insert into group_members (group_id, user_id, role) values (${id}, ${guest}, 'member')
        on conflict (group_id, user_id) do update set role = 'admin'`,
      "group_members_guest_is_member",
    );
  });

  it("refuses a membership in a group or of a person that does not exist", async () => {
    const [id, user] = [await group(), await profile()];
    await rejects(member(missing(), user), "group_members_group_id_groups_id_fk");
    await rejects(member(id, missing()), "group_members_user_id_profiles_id_fk");
  });

  it("refuses an invite used past its limit or with negative uses", async () => {
    const [id, creator] = [await group(), await profile()];
    await rejects(invite(id, creator, { max_uses: 2, uses: 3 }), "group_invites_uses");
    await rejects(invite(id, creator, { uses: -1 }), "group_invites_uses");
    const token_hash = randomUUID();
    await invite(id, creator, { max_uses: 1, token_hash });
    await sql`update group_invites set uses = 1 where token_hash = ${token_hash}`;
    await rejects(
      sql`update group_invites set uses = uses + 1 where token_hash = ${token_hash}`,
      "group_invites_uses",
    );
  });

  it("looks invite tokens up by a unique hash (FR-006)", async () => {
    const [id, creator] = [await group(), await profile()];
    const token_hash = randomUUID();
    await invite(id, creator, { token_hash });
    await rejects(invite(id, creator, { token_hash }), "group_invites_token_hash_unique");
  });
});

describe("wishlists under attack", () => {
  it.each([
    ["unknown", "public"],
    ["empty", ""],
    ["upper case", "PRIVATE"],
    ["padded", "private "],
    ["look-alike", "private".replace("a", letter(0x0430))],
  ])("refuses an %s visibility", async (_label, visibility) => {
    await rejects(wishlist(await profile(), { visibility }), "wishlists_visibility");
  });

  it("stores a share token both hashed and encrypted, and the hash once (FR-006)", async () => {
    const owner = await profile();
    await rejects(wishlist(owner, { share_token_hash: "hash" }), "wishlists_share_token");
    await rejects(wishlist(owner, { share_token_encrypted: "secret" }), "wishlists_share_token");
    await wishlist(owner, { share_token_hash: "same", share_token_encrypted: "one" });
    await rejects(
      wishlist(owner, { share_token_hash: "same", share_token_encrypted: "two" }),
      "wishlists_share_token_hash_unique",
    );
  });

  it("shares a list once per person, group and link grant", async () => {
    const [owner, reader, groupId] = [await profile(), await profile(), await group()];
    const id = await wishlist(owner, { visibility: "selected" });
    const person = () =>
      sql`insert into wishlist_people (wishlist_id, user_id) values (${id}, ${reader})`;
    const audience = () =>
      sql`insert into wishlist_groups (wishlist_id, group_id) values (${id}, ${groupId})`;
    const grant = () =>
      sql`insert into link_grants (wishlist_id, user_id) values (${id}, ${reader})`;
    await person();
    await audience();
    await grant();
    await rejects(person(), "wishlist_people_wishlist_id_user_id_pk");
    await rejects(audience(), "wishlist_groups_wishlist_id_group_id_pk");
    await rejects(grant(), "link_grants_wishlist_id_user_id_pk");
  });

  it("keeps the items of a deleted list (FR-022)", async () => {
    const id = await wishlist(await profile());
    await item(id);
    await rejects(sql`delete from wishlists where id = ${id}`, "items_wishlist_id_wishlists_id_fk");
  });
});

describe("items under attack", () => {
  it.each([
    ["lower case", "uah"],
    ["two letters", "UA"],
    ["four letters", "EURO"],
    ["a digit", "U1H"],
    ["a leading space", " UAH"],
    ["a trailing newline", "UAH\n"],
    ["empty", ""],
    ["look-alike letters", letter(0x0410) + letter(0x0412) + letter(0x0421)],
    ["full-width", String.fromCodePoint(0xff35, 0xff21, 0xff28)],
    ["a combining accent", `U${combiningAcute}AH`],
    ["a zero-width space", `UAH${zeroWidthSpace}`],
  ])("refuses a currency with %s (FR-020)", async (_label, currency) => {
    const id = await wishlist(await profile());
    await rejects(item(id, { price_minor: 100, currency }), "items_currency_code");
  });

  it("refuses a negative price, quantity or priority", async () => {
    const id = await wishlist(await profile());
    await rejects(item(id, { price_minor: -1, currency: "UAH" }), "items_price_not_negative");
    await rejects(item(id, { quantity: -1 }), "items_quantity_positive");
    await rejects(item(id, { priority: 0 }), "items_priority_range");
    await rejects(item(id, { priority: -1 }), "items_priority_range");
  });

  it("refuses an item on a list that does not exist", async () => {
    await rejects(item(missing()), "items_wishlist_id_wishlists_id_fk");
  });

  it("stores Unicode titles exactly as given", async () => {
    const title = [
      String.fromCodePoint(0x1f468, 0x200d, 0x1f469, 0x200d, 0x1f467),
      String.fromCodePoint(0x041f, 0x043e, 0x0434, 0x0430, 0x0440, 0x0443, 0x043d, 0x043e, 0x043a),
      String.fromCodePoint(0x200f, 0x05de, 0x05ea, 0x05e0, 0x05d4),
      `e${combiningAcute}`,
    ].join(" ");
    const id = await item(await wishlist(await profile()), { title });
    const [row] = await sql<{ title: string }[]>`select title from items where id = ${id}`;
    expect(row?.title).toBe(title);
  });
});

describe("claims under attack", () => {
  it("refuses a second claim on the same item with another status and quantity", async () => {
    const [itemId, reader] = [await item(await wishlist(await profile())), await profile()];
    await claim(itemId, reader);
    await rejects(claim(itemId, reader, { status: "bought", quantity: 2 }), "claims_item_user");
  });

  it.each([0, -1])("refuses a claim of quantity %s", async (quantity) => {
    const [itemId, reader] = [await item(await wishlist(await profile())), await profile()];
    await rejects(claim(itemId, reader, { quantity }), "claims_quantity_positive");
  });

  it.each([
    ["capitalized", "Reserved"],
    ["unknown", "cancelled"],
    ["zero-width", `bought${zeroWidthSpace}`],
  ])("refuses a %s status", async (_label, status) => {
    const [itemId, reader] = [await item(await wishlist(await profile())), await profile()];
    await rejects(claim(itemId, reader, { status }), "claims_status");
  });

  it("refuses a claim on an item or by a person that does not exist", async () => {
    const [itemId, reader] = [await item(await wishlist(await profile())), await profile()];
    await rejects(claim(missing(), reader), "claims_item_id_items_id_fk");
    await rejects(claim(itemId, missing()), "claims_user_id_profiles_id_fk");
  });

  it("keeps a claimed item instead of dropping it (FR-022)", async () => {
    const [itemId, reader] = [await item(await wishlist(await profile())), await profile()];
    await claim(itemId, reader);
    await rejects(sql`delete from items where id = ${itemId}`, "claims_item_id_items_id_fk");
  });
});

describe("gift pools under attack", () => {
  it.each([0, -1])("refuses a target of %s", async (target_minor) => {
    await rejects(
      pool(await profile(), await profile(), { target_minor }),
      "gift_pools_target_positive",
    );
  });

  it("refuses a lower case currency and an unknown status", async () => {
    const [recipient, organizer] = [await profile(), await profile()];
    await rejects(pool(recipient, organizer, { currency: "usd" }), "gift_pools_currency_code");
    await rejects(pool(recipient, organizer, { status: "closed" }), "gift_pools_status");
  });

  it.each([0, -1])("refuses a pledge of %s", async (pledge_minor) => {
    const id = await pool(await profile(), await profile());
    await rejects(
      poolMember(id, await profile(), { pledge_minor }),
      "pool_members_pledge_positive",
    );
  });

  it("refuses a second membership and a member of a pool that does not exist", async () => {
    const [id, giver] = [await pool(await profile(), await profile()), await profile()];
    await poolMember(id, giver);
    await rejects(poolMember(id, giver), "pool_members_pool_id_user_id_pk");
    await rejects(poolMember(missing(), giver), "pool_members_pool_id_gift_pools_id_fk");
  });

  it("refuses to reopen a cancelled pool while another is open on the item", async () => {
    const [owner, organizer] = [await profile(), await profile()];
    const item_id = await item(await wishlist(owner));
    const cancelled = await pool(owner, organizer, { item_id, status: "cancelled" });
    await pool(owner, organizer, { item_id, status: "cancelled" });
    await pool(owner, organizer, { item_id });
    await rejects(
      sql`update gift_pools set status = 'open' where id = ${cancelled}`,
      "gift_pools_one_active_per_item",
    );
  });

  it("refuses to move a pool onto an item of someone else", async () => {
    const [owner, other, organizer] = [await profile(), await profile(), await profile()];
    const id = await pool(owner, organizer, { item_id: await item(await wishlist(owner)) });
    const foreign = await item(await wishlist(other));
    await rejects(
      sql`update gift_pools set item_id = ${foreign} where id = ${id}`,
      "gift_pools_recipient_owns_item",
    );
  });

  it("refuses to make a pool member the recipient, from either side", async () => {
    const [recipient, organizer, giver] = [await profile(), await profile(), await profile()];
    const id = await pool(recipient, organizer);
    await poolMember(id, giver);
    await rejects(
      sql`update gift_pools set recipient_id = ${giver} where id = ${id}`,
      "pool_members_not_recipient",
    );
    await rejects(
      sql`update pool_members set user_id = ${recipient} where pool_id = ${id}`,
      "pool_members_not_recipient",
    );
  });

  it("keeps an item that a pool funds (FR-022)", async () => {
    const [owner, organizer] = [await profile(), await profile()];
    const item_id = await item(await wishlist(owner));
    await pool(owner, organizer, { item_id });
    await rejects(sql`delete from items where id = ${item_id}`, "gift_pools_item_id_items_id_fk");
  });
});

describe("events under attack", () => {
  it("refuses an unknown type, a negative budget and a lower case currency", async () => {
    const organizer = await profile();
    await rejects(event(organizer, { type: "birthday" }), "events_type");
    await rejects(
      event(organizer, { budget_minor: -1, currency: "UAH" }),
      "events_budget_not_negative",
    );
    await rejects(event(organizer, { budget_minor: 500, currency: "uah" }), "events_currency_code");
  });

  it("refuses an unknown answer and a second place for one person", async () => {
    const [organizer, guest] = [await profile(), await profile()];
    const id = await event(organizer);
    await rejects(
      sql`insert into event_participants (event_id, user_id, rsvp) values (${id}, ${guest}, 'maybe')`,
      "event_participants_rsvp",
    );
    const join = () =>
      sql`insert into event_participants (event_id, user_id) values (${id}, ${guest})`;
    await join();
    await rejects(join(), "event_participants_event_id_user_id_pk");
  });

  it("refuses a duplicate exclusion", async () => {
    const [organizer, a, b] = [await profile(), await profile(), await profile()];
    const id = await event(organizer);
    const exclude = () =>
      sql`insert into santa_exclusions (event_id, giver_id, receiver_id) values (${id}, ${a}, ${b})`;
    await exclude();
    await rejects(exclude(), "santa_exclusions_event_id_giver_id_receiver_id_pk");
  });

  it("refuses a self assignment made by update and an assignment for no event", async () => {
    const [organizer, a, b] = [await profile(), await profile(), await profile()];
    const id = await event(organizer);
    await sql`insert into santa_assignments (event_id, giver_id, receiver_id) values (${id}, ${a}, ${b})`;
    await rejects(
      sql`update santa_assignments set receiver_id = giver_id where event_id = ${id}`,
      "santa_assignments_not_self",
    );
    await rejects(
      sql`insert into santa_assignments (event_id, giver_id, receiver_id)
        values (${missing()}, ${a}, ${b})`,
      "santa_assignments_event_id_events_id_fk",
    );
  });

  it("scopes the one-giftee rule to a single event", async () => {
    const [organizer, a, b] = [await profile(), await profile(), await profile()];
    const [first, second] = [await event(organizer), await event(organizer)];
    await sql`insert into santa_assignments (event_id, giver_id, receiver_id) values (${first}, ${a}, ${b})`;
    await expect(
      sql`insert into santa_assignments (event_id, giver_id, receiver_id) values (${second}, ${a}, ${b})`,
    ).resolves.toBeDefined();
  });
});
