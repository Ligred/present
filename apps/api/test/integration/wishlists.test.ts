import {
  itemSchema,
  ownWishlistSummarySchema,
  sharedWishlistSchema,
  wishlistSchema,
  wishlistSummarySchema,
} from "@present/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { startApi, type Person } from "./api-app.js";

let api: Awaited<ReturnType<typeof startApi>>;

beforeAll(async () => {
  api = await startApi();
}, 60_000);
afterAll(() => api?.stop());

const everyone = { visibility: "connections" };
const byLink = { visibility: "link" };

async function group(owner: Person, ...members: Person[]) {
  const { body } = await api.call("POST", "groups", owner, { name: "Сім’я", emoji: "🏠" });
  for (const { id } of members) {
    await api.sql`insert into group_members (group_id, user_id, role)
      values (${body.id}, ${id}, 'member')`;
  }
  return body.id as string;
}

async function list(owner: Person, audience: object = everyone, title = "Мої бажання") {
  const { status, body } = await api.call("POST", "wishlists", owner, { title, audience });
  expect(status).toBe(201);
  return wishlistSchema.parse(body).id;
}

async function item(owner: Person, listId: string, values: object = {}) {
  const { status, body } = await api.call("POST", `wishlists/${listId}/items`, owner, {
    title: "Чашка",
    ...values,
  });
  expect(status).toBe(201);
  return itemSchema.parse(body).id;
}

async function token(owner: Person, listId: string) {
  const { status, body } = await api.call("GET", `wishlists/${listId}/share-link`, owner);
  expect(status).toBe(200);
  return body.token as string;
}

const status = async (method: string, path: string, who?: Person, body?: object) =>
  (await api.call(method, path, who, body)).status;
const titles = async (who: Person, listId: string) =>
  (await api.call("GET", `wishlists/${listId}`, who)).body.items.map((each: any) => each.title);

async function family() {
  const [owner, reader] = [await api.person("Оля"), await api.person("Андрій")];
  const groupId = await group(owner, reader);
  return { owner, reader, groupId };
}

describe("wishlists", () => {
  it("gives the owner and a reader each their own view", async () => {
    const { owner, reader } = await family();
    const id = await list(owner);
    const wish = {
      title: "Плед",
      url: "https://shop.example.test/plaid",
      imageUrl: "https://shop.example.test/plaid.jpg",
      price: { minor: 240000, currency: "UAH" },
      note: "сірий\nвеликий",
      priority: 1,
      quantity: 2,
    };
    await item(owner, id, wish);

    const own = await api.call("GET", `wishlists/${id}`, owner);
    const read = await api.call("GET", `wishlists/${id}`, reader);

    expect(wishlistSchema.parse(own.body)).toMatchObject({ role: "owner", audience: everyone });
    expect(own.body.items).toEqual([{ id: expect.any(String), ...wish }]);
    expect(wishlistSchema.parse(read.body)).toMatchObject({
      role: "reader",
      owner: { userId: owner.id, displayName: "Оля", avatarUrl: null },
      items: [wish],
    });
    expect(read.body).not.toHaveProperty("audience");
  });

  it("names whom a selected list reaches today, and drops who left", async () => {
    const { owner, reader, groupId } = await family();
    const friend = await api.person("Ірина");
    const friends = await group(owner, friend);
    const id = await list(owner, {
      visibility: "selected",
      people: [friend.id],
      groups: [groupId],
    });
    const audience = async () => (await api.call("GET", `wishlists/${id}`, owner)).body.audience;

    expect(await audience()).toEqual({
      visibility: "selected",
      people: [{ userId: friend.id, displayName: "Ірина", avatarUrl: null }],
      groups: [{ id: groupId, name: "Сім’я", emoji: "🏠" }],
    });
    expect(await status("GET", `wishlists/${id}`, friend)).toBe(200);
    expect(await status("GET", `wishlists/${id}`, reader)).toBe(200);

    await api.call("DELETE", `groups/${friends}/members/${friend.id}`, owner);

    expect((await audience()).people).toEqual([]);
    expect(await status("GET", `wishlists/${id}`, friend)).toBe(404);
  });

  it("refuses an audience of people and groups that are not the owner's", async () => {
    const { owner } = await family();
    const stranger = await api.person("Stranger");
    const theirs = await group(stranger);
    for (const audience of [
      { visibility: "selected", people: [stranger.id], groups: [] },
      { visibility: "selected", people: [owner.id], groups: [] },
      { visibility: "selected", people: [], groups: [theirs] },
    ]) {
      expect(await status("POST", "wishlists", owner, { title: "L", audience })).toBe(400);
    }
    const { body } = await api.call("GET", "wishlists", owner);
    expect(body).toEqual([]);
  });

  it("answers 400, not 500, when a named group is deleted at the same moment", async () => {
    const { owner, groupId } = await family();
    const audience = { visibility: "selected", people: [], groups: [groupId] };
    const id = await list(owner, audience);
    let changed: Promise<number> | undefined;
    await api.sql.begin(async (tx) => {
      await tx`select 1 from groups where id = ${groupId} for update`;
      changed = status("PATCH", `wishlists/${id}`, owner, { audience });
      await new Promise((resolve) => setTimeout(resolve, 300));
      await tx`delete from groups where id = ${groupId}`;
    });

    expect(await changed).toBe(400);
    expect((await api.call("GET", `wishlists/${id}`, owner)).body.audience).toEqual({
      visibility: "selected",
      people: [],
      groups: [],
    });
  });

  it("closes a narrowed list from the next request (US3.4)", async () => {
    const { owner, reader } = await family();
    const id = await list(owner);
    expect(await status("GET", `wishlists/${id}`, reader)).toBe(200);

    const changed = await api.call("PATCH", `wishlists/${id}`, owner, {
      audience: { visibility: "private" },
    });

    expect(changed.body).toMatchObject({
      title: "Мої бажання",
      audience: { visibility: "private" },
    });
    expect(await status("GET", `wishlists/${id}`, reader)).toBe(404);
  });

  it("answers 403 to a reader and 404 to a stranger who tries to change it", async () => {
    const { owner, reader } = await family();
    const stranger = await api.person("Stranger");
    const id = await list(owner);
    const itemId = await item(owner, id);
    const changes: [string, string, object?][] = [
      ["PATCH", `wishlists/${id}`, { title: "Інша" }],
      ["DELETE", `wishlists/${id}`],
      ["POST", `wishlists/${id}/items`, { title: "Ще" }],
      ["PUT", `wishlists/${id}/item-order`, { itemIds: [itemId] }],
      ["PATCH", `items/${itemId}`, { title: "Інша" }],
      ["DELETE", `items/${itemId}`],
      ["GET", `wishlists/${id}/share-link`],
      ["POST", `wishlists/${id}/share-link/reset`],
    ];
    for (const [method, path, body] of changes) {
      expect([path, await status(method, path, reader, body)]).toEqual([path, 403]);
      expect([path, await status(method, path, stranger, body)]).toEqual([path, 404]);
    }
    expect(await titles(owner, id)).toEqual(["Чашка"]);
  });

  it("sums up own lists, and of another person only the readable ones", async () => {
    const { owner, reader } = await family();
    const id = await list(owner);
    await list(owner, { visibility: "private" }, "Секретне");
    await item(owner, id, { imageUrl: "https://img.example.test/1.jpg" });
    const gone = await item(owner, id, { imageUrl: "https://img.example.test/2.jpg" });
    await api.call("DELETE", `items/${gone}`, owner);
    const summary = {
      id,
      title: "Мої бажання",
      itemCount: 1,
      covers: ["https://img.example.test/1.jpg"],
    };

    const own = (await api.call("GET", "wishlists", owner)).body;
    const seen = (await api.call("GET", `people/${owner.id}/wishlists`, reader)).body;

    expect(ownWishlistSummarySchema.array().parse(own)).toEqual([
      { ...summary, audience: everyone },
      expect.objectContaining({ title: "Секретне", itemCount: 0, covers: [] }),
    ]);
    expect(wishlistSummarySchema.array().parse(seen)).toEqual([summary]);
    const stranger = await api.person("Stranger");
    expect((await api.call("GET", `people/${owner.id}/wishlists`, stranger)).body).toEqual([]);
  });

  it("hides a deleted list and frees its place among the 50 (FR-021)", async () => {
    const { owner, reader } = await family();
    const first = await list(owner);
    const itemId = await item(owner, first);
    await api.sql`insert into wishlists (owner_id, title, visibility)
      select ${owner.id}, 'L', 'private' from generate_series(1, 48)`;
    const body = { title: "L", audience: everyone };
    const both = await Promise.all([
      status("POST", "wishlists", owner, body),
      status("POST", "wishlists", owner, body),
    ]);
    expect(both.toSorted((a, b) => a - b)).toEqual([201, 409]);

    expect(await status("DELETE", `wishlists/${first}`, owner)).toBe(204);

    for (const who of [owner, reader]) {
      expect(await status("GET", `wishlists/${first}`, who)).toBe(404);
      expect(await status("PATCH", `items/${itemId}`, who, { title: "x" })).toBe(404);
    }
    expect(await status("POST", "wishlists", owner, body)).toBe(201);
  });
});

describe("items", () => {
  it("changes only what is sent, clears with null, hides what is deleted (FR-022)", async () => {
    const { owner } = await family();
    const id = await list(owner);
    const itemId = await item(owner, id, {
      price: { minor: 100, currency: "UAH" },
      note: "синя",
    });

    const changed = await api.call("PATCH", `items/${itemId}`, owner, { price: null });
    expect(changed.body).toMatchObject({ title: "Чашка", price: null, note: "синя", quantity: 1 });

    expect(await status("DELETE", `items/${itemId}`, owner)).toBe(204);
    expect(await status("DELETE", `items/${itemId}`, owner)).toBe(404);
    expect(await titles(owner, id)).toEqual([]);
    const [kept] = await api.sql`select removed_at from items where id = ${itemId}`;
    expect(kept?.removed_at).not.toBeNull();
  });

  it("keeps the order the owner sets, and refuses one that misses an item", async () => {
    const { owner } = await family();
    const id = await list(owner);
    const [a, b, c] = [
      await item(owner, id, { title: "a" }),
      await item(owner, id, { title: "b" }),
      await item(owner, id, { title: "c" }),
    ];
    const order = (itemIds: string[]) =>
      status("PUT", `wishlists/${id}/item-order`, owner, { itemIds });

    expect(await titles(owner, id)).toEqual(["a", "b", "c"]);
    expect(await order([c, a, b])).toBe(204);
    expect(await titles(owner, id)).toEqual(["c", "a", "b"]);
    for (const wrong of [[a, b], [a, b, b], [a, b, id], []]) expect(await order(wrong)).toBe(409);
    await item(owner, id, { title: "d" });
    expect(await titles(owner, id)).toEqual(["c", "a", "b", "d"]);
  });

  it("moves to another of the owner's lists, never to someone else's", async () => {
    const { owner, reader } = await family();
    const [from, to] = [await list(owner), await list(owner)];
    const theirs = await list(reader);
    const itemId = await item(owner, from);

    expect(await status("PATCH", `items/${itemId}`, owner, { wishlistId: theirs })).toBe(403);
    expect(await status("PATCH", `items/${itemId}`, owner, { wishlistId: to })).toBe(200);

    expect(await titles(owner, from)).toEqual([]);
    expect(await titles(owner, to)).toEqual(["Чашка"]);
  });

  it("stops at 200 items, also for a move and for simultaneous requests (FR-021)", async () => {
    const { owner } = await family();
    const [full, other] = [await list(owner), await list(owner)];
    await api.sql`insert into items (wishlist_id, title)
      select ${full}, 'i' from generate_series(1, 199)`;
    const add = () => status("POST", `wishlists/${full}/items`, owner, { title: "x" });

    expect((await Promise.all([add(), add(), add()])).toSorted((a, b) => a - b)).toEqual([
      201, 409, 409,
    ]);
    const itemId = await item(owner, other);
    expect(await status("PATCH", `items/${itemId}`, owner, { wishlistId: full })).toBe(409);
  });
});

describe("share links (FR-004, FR-006)", () => {
  const open = (value: string, who?: Person) => api.call("POST", "shared", who, { token: value });

  it("opens to a signed-out visitor without ids of people or the list", async () => {
    const { owner } = await family();
    const id = await list(owner, byLink);
    await item(owner, id);

    const { status: code, body } = await open(await token(owner, id));

    expect(code).toBe(200);
    expect(sharedWishlistSchema.parse(body)).toMatchObject({
      role: "visitor",
      owner: { displayName: "Оля", avatarUrl: null },
      items: [{ title: "Чашка" }],
    });
    expect(JSON.stringify(body)).not.toContain(owner.id);
    expect(JSON.stringify(body)).not.toContain(id);
  });

  it("gives a signed-in reader a grant, which a reset takes away with the old link", async () => {
    const { owner } = await family();
    const stranger = await api.person("Stranger");
    const id = await list(owner, byLink);
    const old = await token(owner, id);
    expect(await status("GET", `wishlists/${id}`, stranger)).toBe(404);

    expect((await open(old, stranger)).body).toMatchObject({ role: "reader", id });
    expect((await open(old, stranger)).status).toBe(200);
    expect(await status("GET", `wishlists/${id}`, stranger)).toBe(200);
    expect(await token(owner, id)).toBe(old);

    const reset = await api.call("POST", `wishlists/${id}/share-link/reset`, owner);

    expect(reset.body.token).not.toBe(old);
    expect(await status("GET", `wishlists/${id}`, stranger)).toBe(404);
    expect((await open(old)).body.code).toBe("LINK_INVALID");
    expect((await open(old, stranger)).status).toBe(404);
    expect((await open(reset.body.token)).status).toBe(200);
  });

  it("is the same link however the list's id is spelled", async () => {
    const { owner } = await family();
    const id = await list(owner, byLink);
    const { body } = await api.call(
      "POST",
      `wishlists/${id.toUpperCase()}/share-link/reset`,
      owner,
    );
    expect(await token(owner, id)).toBe(body.token);
  });

  it("stops working when the list is no longer shared by link, also after it is again", async () => {
    const { owner, reader } = await family();
    const id = await list(owner, byLink);
    const old = await token(owner, id);
    await open(old, reader);
    const share = (audience: object) => api.call("PATCH", `wishlists/${id}`, owner, { audience });

    await share({ visibility: "private" });
    expect((await open(old)).status).toBe(404);
    expect(await status("GET", `wishlists/${id}/share-link`, owner)).toBe(409);
    expect(await status("POST", `wishlists/${id}/share-link/reset`, owner)).toBe(409);

    await share(byLink);
    expect((await open(old)).status).toBe(404);
    expect(await status("GET", `wishlists/${id}`, reader)).toBe(404);
    const current = await token(owner, id);
    await share(byLink);
    expect(await token(owner, id)).toBe(current);
  });

  it("shows the owner their own view and records no grant for them", async () => {
    const { owner } = await family();
    const id = await list(owner, byLink);

    expect((await open(await token(owner, id), owner)).body).toMatchObject({ role: "owner", id });
    expect(await api.sql`select 1 from link_grants where user_id = ${owner.id}`).toHaveLength(0);
  });

  it("refuses a bad session instead of treating it as no session", async () => {
    const { owner } = await family();
    const id = await list(owner, byLink);
    const answer = await open(await token(owner, id), { id: "", token: "nonsense" });
    expect(answer.status).toBe(401);
  });
});

describe("guests (US8.3, US8.4, FR-015)", () => {
  it("keep lists of their own, but none shared by link", async () => {
    const { owner, groupId } = await family();
    const guest = await api.person("Гість", { guest: true });
    await api.sql`insert into group_members (group_id, user_id, role)
      values (${groupId}, ${guest.id}, 'member')`;
    const id = await list(guest, { visibility: "selected", people: [], groups: [groupId] });
    await item(guest, id);

    expect(await status("GET", `wishlists/${id}`, owner)).toBe(200);
    expect(await status("POST", "wishlists", guest, { title: "L", audience: byLink })).toBe(403);
    expect(await status("PATCH", `wishlists/${id}`, guest, { audience: byLink })).toBe(403);
    expect(await status("GET", `wishlists/${id}/share-link`, guest)).toBe(403);
    expect(await status("POST", `wishlists/${id}/share-link/reset`, guest)).toBe(403);
  });

  it("read a link like a visitor unless they share a group with the owner", async () => {
    const { owner, groupId } = await family();
    const [groupless, elsewhere, connected] = [
      await api.person("", { guest: true }),
      await api.person("G", { guest: true }),
      await api.person("G", { guest: true }),
    ];
    await group(await api.person("Other"), elsewhere);
    await api.sql`insert into group_members (group_id, user_id, role)
      values (${groupId}, ${connected.id}, 'member')`;
    const id = await list(owner, byLink);
    const value = await token(owner, id);
    const role = async (who: Person) =>
      (await api.call("POST", "shared", who, { token: value })).body.role;

    expect(await role(groupless)).toBe("visitor");
    expect(await role(elsewhere)).toBe("visitor");
    expect(await role(connected)).toBe("reader");
    const grants = await api.sql`select user_id from link_grants where wishlist_id = ${id}`;
    expect(grants.map((row) => row.user_id)).toEqual([connected.id]);
  });
});

describe("lists when an account ends", () => {
  const merge = (account: Person, guest: Person) =>
    status("POST", "me/merge-guest", account, { guestToken: guest.token });

  async function withGuest() {
    const { owner, groupId } = await family();
    const guest = await api.person("Гість", { guest: true });
    await api.sql`insert into group_members (group_id, user_id, role)
      values (${groupId}, ${guest.id}, 'member')`;
    return { owner, groupId, guest, account: await api.person("Account") };
  }

  it("removes a deleted person's lists and closes their links (FR-012)", async () => {
    const { owner, reader } = await family();
    const id = await list(owner, byLink);
    const value = await token(owner, id);
    await api.call("POST", "shared", reader, { token: value });

    expect(await status("DELETE", "me", owner)).toBe(204);

    expect(await status("GET", `wishlists/${id}`, reader)).toBe(404);
    expect(await status("POST", "shared", undefined, { token: value })).toBe(404);
  });

  it("moves a guest's lists and what was shared with them to the account (US8.6)", async () => {
    const { owner, guest, account } = await withGuest();
    const own = await list(guest, everyone, "Гостьовий");
    const shared = await list(owner, { visibility: "selected", people: [guest.id], groups: [] });

    expect(await merge(account, guest)).toBe(204);

    expect((await api.call("GET", `wishlists/${own}`, account)).body.role).toBe("owner");
    expect(await status("GET", `wishlists/${own}`, owner)).toBe(200);
    expect((await api.call("GET", `wishlists/${shared}`, account)).body.role).toBe("reader");
  });

  it("copes with lists that name both, or the account itself", async () => {
    const { owner, guest, account, groupId } = await withGuest();
    await api.sql`insert into group_members (group_id, user_id, role)
      values (${groupId}, ${account.id}, 'member')`;
    const both = await list(owner, {
      visibility: "selected",
      people: [guest.id, account.id],
      groups: [],
    });
    const toAccount = await list(guest, {
      visibility: "selected",
      people: [account.id, owner.id],
      groups: [],
    });
    const toGuest = await list(account, {
      visibility: "selected",
      people: [guest.id],
      groups: [],
    });

    expect(await merge(account, guest)).toBe(204);

    const audience = async (who: Person, id: string) =>
      (await api.call("GET", `wishlists/${id}`, who)).body.audience.people.map(
        (each: any) => each.userId,
      );
    expect(await audience(owner, both)).toEqual([account.id]);
    expect(await audience(account, toAccount)).toEqual([owner.id]);
    expect(await audience(account, toGuest)).toEqual([]);
  });

  it("moves nothing when the account would pass 50 lists", async () => {
    const { guest, account } = await withGuest();
    const id = await list(guest);
    await api.sql`insert into wishlists (owner_id, title, visibility)
      select ${account.id}, 'L', 'private' from generate_series(1, 50)`;

    expect(await merge(account, guest)).toBe(409);
    expect((await api.call("GET", `wishlists/${id}`, guest)).body.role).toBe("owner");
  });
});
