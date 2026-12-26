import {
  itemSchema,
  ownWishlistSummarySchema,
  sharedWishlistSchema,
  shareTokenSchema,
  wishlistSchema,
  wishlistSummarySchema,
  type OwnWishlist,
} from "@present/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { startApi, type Person } from "./api-app.js";

let api: Awaited<ReturnType<typeof startApi>>;

beforeAll(async () => {
  api = await startApi();
}, 60_000);
afterAll(() => api?.stop());

const onlyMe = { visibility: "private" };
const everyone = { visibility: "connections" };
const byLink = { visibility: "link" };
const chosen = (people: Person[], groups: string[] = []) => ({
  visibility: "selected",
  people: people.map((person) => person.id),
  groups,
});

const join = (groupId: string, { id }: Person) => api.sql`
  insert into group_members (group_id, user_id, role) values (${groupId}, ${id}, 'member')`;

async function group(owner: Person, ...members: Person[]) {
  const { body } = await api.call("POST", "groups", owner, { name: "Сім’я", emoji: "🏠" });
  for (const member of members) await join(body.id, member);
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

const statusOf = async (method: string, path: string, who?: Person, body?: object) =>
  (await api.call(method, path, who, body)).status;

async function own(owner: Person, listId: string): Promise<OwnWishlist> {
  const list = wishlistSchema.parse((await api.call("GET", `wishlists/${listId}`, owner)).body);
  if (list.role !== "owner") throw new Error("not the owner");
  return list;
}

async function linkOf(owner: Person, listId: string) {
  const { status, body } = await api.call("GET", `wishlists/${listId}/share-link`, owner);
  expect(status).toBe(200);
  return shareTokenSchema.parse(body).token;
}

/** What a link shows someone, or null when it opens nothing. */
async function opened(token: string, who?: Person) {
  const { status, body } = await api.call("POST", "shared", who, { token });
  if (status === 404) return null;
  expect(status).toBe(200);
  return sharedWishlistSchema.parse(body);
}

/** Whether someone reads a list, asked by its address and by its owner's overview. */
async function reads(who: Person, owner: Person, listId: string): Promise<boolean> {
  const { status, body } = await api.call("GET", `wishlists/${listId}`, who);
  const overview = await api.call("GET", `people/${owner.id}/wishlists`, who);
  // a guest outside every group is stopped before any list is looked up (FR-013)
  if (status === 403) {
    expect(overview.status).toBe(403);
    return false;
  }
  const listed = wishlistSummarySchema.array().parse(overview.body);
  expect(listed.some((each) => each.id === listId)).toBe(status === 200);
  if (status === 200) expect(wishlistSchema.parse(body).id).toBe(listId);
  else expect([status, body.code]).toEqual([404, "NOT_FOUND"]);
  return status === 200;
}

describe("the four visibilities, end to end (US3.1, SC-003)", () => {
  it("open each list to exactly the people the spec names", async () => {
    const person = (name: string) => api.person(name);
    const guest = (name: string) => api.person(name, { guest: true });
    const people = {
      owner: await person("Owner"),
      listed: await person("Listed"),
      inListedGroup: await person("In the group"),
      formerMember: await person("Former"),
      outsideAudience: await person("Outside"),
      guestOfListedGroup: await guest("Guest"),
      guestOfOtherGroup: await guest("Guest"),
      guestElsewhere: await guest("Guest"),
      guestOfNoGroup: await guest("Guest"),
      stranger: await person("Stranger"),
      linkHolder: await person("Link"),
      connectedGuestLinkHolder: await guest("Guest"),
    };
    const { owner } = people;
    const family = await group(
      owner,
      people.inListedGroup,
      people.formerMember,
      people.guestOfListedGroup,
    );
    await group(
      owner,
      people.listed,
      people.formerMember,
      people.outsideAudience,
      people.guestOfOtherGroup,
      people.connectedGuestLinkHolder,
    );
    await group(people.stranger, people.guestElsewhere);
    const lists = {
      private: await list(owner, onlyMe),
      selected: await list(owner, chosen([people.listed, people.formerMember], [family])),
      connections: await list(owner, everyone),
      link: await list(owner, byLink),
    };
    const link = await linkOf(owner, lists.link);
    // guests who share no group with the owner hold the link too, and get nothing from it
    for (const holder of [
      people.formerMember,
      people.guestElsewhere,
      people.guestOfNoGroup,
      people.linkHolder,
      people.connectedGuestLinkHolder,
    ]) {
      expect(await opened(link, holder)).not.toBeNull();
    }
    for (const { id } of (await api.call("GET", "groups", owner)).body) {
      expect(
        await statusOf("DELETE", `groups/${id}/members/${people.formerMember.id}`, owner),
      ).toBe(204);
    }

    const answers: Record<string, boolean[]> = {};
    for (const [name, who] of Object.entries(people)) {
      answers[name] = [];
      for (const id of Object.values(lists)) answers[name].push(await reads(who, owner, id));
    }

    expect(answers).toEqual({
      // private, selected, connections, link
      owner: [true, true, true, true],
      listed: [false, true, true, false],
      inListedGroup: [false, true, true, false],
      // out of every group, but a full account keeps what the link gave it
      formerMember: [false, false, false, true],
      outsideAudience: [false, false, true, false],
      guestOfListedGroup: [false, true, true, false],
      guestOfOtherGroup: [false, false, true, false],
      guestElsewhere: [false, false, false, false],
      guestOfNoGroup: [false, false, false, false],
      stranger: [false, false, false, false],
      linkHolder: [false, false, false, true],
      connectedGuestLinkHolder: [false, false, true, true],
    });
    // signed out there is only the link
    for (const id of Object.values(lists))
      expect(await statusOf("GET", `wishlists/${id}`)).toBe(401);
    expect(await statusOf("GET", `people/${owner.id}/wishlists`)).toBe(401);
    expect(await opened(link)).toMatchObject({ role: "visitor" });
  });

  it("opens to someone who joins by invite later", async () => {
    const [owner, newcomer] = [await api.person("Owner"), await api.person("New")];
    const family = await group(owner);
    const lists = [await list(owner, everyone), await list(owner, chosen([], [family]))];
    for (const id of lists) expect(await reads(newcomer, owner, id)).toBe(false);

    const { body } = await api.call("POST", `groups/${family}/invites`, owner, {});
    expect(await statusOf("POST", "invites/accept", newcomer, { token: body.token })).toBe(200);

    for (const id of lists) expect(await reads(newcomer, owner, id)).toBe(true);
  });

  it("shows a list once to someone it reaches in several ways", async () => {
    const [owner, reader] = [await api.person("Owner"), await api.person("Reader")];
    const groups = [await group(owner, reader), await group(owner, reader)];
    const id = await list(owner, chosen([reader, reader], [...groups, ...groups]));

    const { body } = await api.call("GET", `people/${owner.id}/wishlists`, reader);

    expect(body.map((each: { id: string }) => each.id)).toEqual([id]);
    expect((await own(owner, id)).audience).toMatchObject({
      people: [{ userId: reader.id }],
      groups: expect.toSatisfy((named: unknown[]) => named.length === 2),
    });
  });
});

describe("losing a group closes lists from the next request (US3.4, FR-001)", () => {
  /** A list for the group, one for the person and one for all connections. */
  async function shared() {
    const [owner, reader] = [await api.person("Owner"), await api.person("Reader")];
    const admin = await api.person("Admin");
    const family = await group(admin, owner, reader);
    const lists = [
      await list(owner, chosen([], [family])),
      await list(owner, chosen([reader])),
      await list(owner, everyone),
    ];
    const itemId = await item(owner, lists[0] ?? "");
    for (const id of lists) expect(await reads(reader, owner, id)).toBe(true);
    const closed = async () => {
      for (const id of lists) expect(await reads(reader, owner, id)).toBe(false);
      expect(await statusOf("PATCH", `items/${itemId}`, reader, { title: "x" })).toBe(404);
      for (const id of lists) expect((await own(owner, id)).role).toBe("owner");
    };
    return { owner, reader, admin, family, lists, closed };
  }

  it("when the reader is removed", async () => {
    const { reader, admin, family, closed } = await shared();
    expect(await statusOf("DELETE", `groups/${family}/members/${reader.id}`, admin)).toBe(204);
    await closed();
  });

  it("when the reader leaves", async () => {
    const { reader, family, closed } = await shared();
    expect(await statusOf("DELETE", `groups/${family}/members/${reader.id}`, reader)).toBe(204);
    await closed();
  });

  it("when the list's owner leaves, who then sees that nobody reads it", async () => {
    const { owner, family, lists, closed } = await shared();
    expect(await statusOf("DELETE", `groups/${family}/members/${owner.id}`, owner)).toBe(204);
    await closed();
    for (const id of lists.slice(0, 2)) {
      expect((await own(owner, id)).audience).toEqual({
        visibility: "selected",
        people: [],
        groups: [],
      });
    }
  });

  it("when the group is deleted", async () => {
    const { admin, family, closed } = await shared();
    expect(await statusOf("DELETE", `groups/${family}`, admin)).toBe(204);
    await closed();
  });

  it("when the audience drops one group and keeps another", async () => {
    const [owner, a, b] = [await api.person("O"), await api.person("A"), await api.person("B")];
    const [first, second] = [await group(owner, a), await group(owner, b)];
    const id = await list(owner, chosen([], [first, second]));

    const audience = chosen([], [second]);
    expect(await statusOf("PATCH", `wishlists/${id}`, owner, { audience })).toBe(200);

    expect(await reads(a, owner, id)).toBe(false);
    expect(await reads(b, owner, id)).toBe(true);
  });
});

describe("items (US3.2, FR-020, FR-021, FR-025)", () => {
  it("appear with every field for everyone who can read the list, in one order", async () => {
    const [owner, reader] = [await api.person("Owner"), await api.person("Reader")];
    await group(owner, reader);
    const id = await list(owner, byLink);
    const link = await linkOf(owner, id);
    await opened(link, reader);
    await item(owner, id);
    await item(owner, id, {
      title: "Плед",
      url: "http://shop.example.test/a?b=c#d",
      imageUrl: "https://img.example.test/1.png",
      price: { minor: 1, currency: "JPY" },
      note: "рядок\nрядок",
      priority: 3,
      quantity: 999,
    });
    const { items } = await own(owner, id);

    expect(items).toMatchObject([
      { title: "Чашка", url: null, imageUrl: null, price: null, note: null, quantity: 1 },
      { title: "Плед", price: { minor: 1, currency: "JPY" }, note: "рядок\nрядок", quantity: 999 },
    ]);
    // a signed-in reader also gets the gifting state (US4), a visitor never does (FR-004)
    const free = items.map((each) => ({
      ...each,
      left: each.quantity,
      mine: null,
      givers: [],
      pool: null,
    }));
    expect((await opened(link, reader))?.items).toEqual(free);
    expect((await opened(link))?.items).toEqual(items);
    const seen = wishlistSchema.parse((await api.call("GET", `wishlists/${id}`, reader)).body);
    expect(seen.items).toEqual(free);
  });

  it("refuse what is over a limit or no web address, and change nothing", async () => {
    const owner = await api.person("Owner");
    const id = await list(owner);
    const good = { title: "я".repeat(120), note: "я".repeat(1000), price: null };
    const itemId = await item(owner, id, good);
    const wrong = [
      { title: "я".repeat(121) },
      { title: "  " },
      { note: "я".repeat(1001) },
      { quantity: 0 },
      { quantity: 1000 },
      { priority: 0 },
      { priority: 4 },
      { price: { minor: 12.5, currency: "UAH" } },
      { price: { minor: -1, currency: "UAH" } },
      { price: { minor: 1, currency: "ZZZ" } },
      { price: { minor: 1 } },
      { url: "javascript:alert(1)" },
      { url: "ftp://shop.example.test" },
      { imageUrl: "data:image/png;base64,AAAA" },
      { url: "shop" },
    ];
    for (const values of wrong) {
      const add = { title: "Чашка", ...values };
      expect([values, await statusOf("POST", `wishlists/${id}/items`, owner, add)]).toEqual([
        values,
        400,
      ]);
      expect([values, await statusOf("PATCH", `items/${itemId}`, owner, values)]).toEqual([
        values,
        400,
      ]);
    }
    expect((await own(owner, id)).items).toMatchObject([good]);
    for (const title of ["", "я".repeat(121)]) {
      expect(await statusOf("POST", "wishlists", owner, { title, audience: onlyMe })).toBe(400);
      expect(await statusOf("PATCH", `wishlists/${id}`, owner, { title })).toBe(400);
    }
    const description = "я".repeat(1001);
    expect(await statusOf("PATCH", `wishlists/${id}`, owner, { description })).toBe(400);
  });

  it("count towards 200 only while they are on the list", async () => {
    const owner = await api.person("Owner");
    const id = await list(owner);
    await api.sql`insert into items (wishlist_id, title)
      select ${id}, 'i' from generate_series(1, 200)`;
    const add = () => api.call("POST", `wishlists/${id}/items`, owner, { title: "x" });
    expect((await add()).body.code).toBe("ITEM_LIMIT");

    const [first] = (await own(owner, id)).items;
    expect(await statusOf("DELETE", `items/${first?.id}`, owner)).toBe(204);

    expect((await add()).status).toBe(201);
    expect((await own(owner, id)).items).toHaveLength(200);
  });

  it("say why the 51st list is refused", async () => {
    const owner = await api.person("Owner");
    await api.sql`insert into wishlists (owner_id, title, visibility)
      select ${owner.id}, 'L', 'private' from generate_series(1, 50)`;
    const { status, body } = await api.call("POST", "wishlists", owner, {
      title: "L",
      audience: onlyMe,
    });
    expect([status, body.code]).toEqual([409, "LIST_LIMIT"]);
    expect((await api.call("GET", "wishlists", owner)).body).toHaveLength(50);
  });
});

describe("a share link's life (FR-004, FR-006)", () => {
  it("is secret at rest, lives until reset, and ends with the list", async () => {
    const [owner, reader] = [await api.person("Owner"), await api.person("Reader")];
    const id = await list(owner, byLink);
    const first = await linkOf(owner, id);
    // 128 bits need 22 characters of base64url
    expect(first).toMatch(/^[\w-]{22,}$/);
    const [row] = await api.sql`select * from wishlists where id = ${id}`;
    expect(JSON.stringify(row)).not.toContain(first);
    expect(await linkOf(owner, id)).toBe(first);
    expect(await opened(first, reader)).toMatchObject({ role: "reader", id });

    const { body } = await api.call("POST", `wishlists/${id}/share-link/reset`, owner);
    const second = shareTokenSchema.parse(body).token;
    expect(await opened(first)).toBeNull();
    expect(await reads(reader, owner, id)).toBe(false);
    expect(await opened(second, reader)).toMatchObject({ role: "reader", id });
    expect(await reads(reader, owner, id)).toBe(true);

    expect(await statusOf("DELETE", `wishlists/${id}`, owner)).toBe(204);
    for (const who of [undefined, reader, owner]) expect(await opened(second, who)).toBeNull();
    expect(await reads(reader, owner, id)).toBe(false);
    expect(await statusOf("GET", `wishlists/${id}/share-link`, owner)).toBe(404);
  });

  it("replaces the earlier audience: people who read the list before need the link", async () => {
    const [owner, reader] = [await api.person("Owner"), await api.person("Reader")];
    await group(owner, reader);
    const id = await list(owner, chosen([reader]));
    expect(await reads(reader, owner, id)).toBe(true);

    await api.call("PATCH", `wishlists/${id}`, owner, { audience: byLink });

    expect(await reads(reader, owner, id)).toBe(false);
    expect(await opened(await linkOf(owner, id), reader)).toMatchObject({ role: "reader" });
    expect(await reads(reader, owner, id)).toBe(true);
    // and closing the link does not bring the old names back
    await api.call("PATCH", `wishlists/${id}`, owner, { audience: onlyMe });
    expect(await reads(reader, owner, id)).toBe(false);
  });

  it("keeps its readers when only the texts or the items change", async () => {
    const [owner, reader] = [await api.person("Owner"), await api.person("Reader")];
    const id = await list(owner, byLink);
    const link = await linkOf(owner, id);
    await opened(link, reader);

    await api.call("PATCH", `wishlists/${id}`, owner, { title: "Нова", description: "опис" });
    await item(owner, id);

    expect(await linkOf(owner, id)).toBe(link);
    expect(await reads(reader, owner, id)).toBe(true);
    expect(await opened(link)).toMatchObject({
      role: "visitor",
      title: "Нова",
      description: "опис",
      items: [{ title: "Чашка" }],
    });
  });
});

describe("guests (US8.2 to US8.4, FR-013, FR-015)", () => {
  async function withGuest() {
    const [owner, friend] = [await api.person("Owner"), await api.person("Friend")];
    const guest = await api.person("Гість", { guest: true });
    const family = await group(owner, friend, guest);
    return { owner, friend, guest, family };
  }

  it("share their lists with chosen members, their groups or nobody", async () => {
    const { owner, friend, guest, family } = await withGuest();
    const lists = {
      mine: await list(guest, onlyMe),
      member: await list(guest, chosen([friend])),
      group: await list(guest, chosen([], [family])),
      all: await list(guest, everyone),
    };
    await item(guest, lists.member);

    const seen = async (who: Person) =>
      Promise.all(Object.values(lists).map((id) => reads(who, guest, id)));
    expect(await seen(guest)).toEqual([true, true, true, true]);
    expect(await seen(owner)).toEqual([false, false, true, true]);
    expect(await seen(friend)).toEqual([false, true, true, true]);
    const outsider = await api.person("Outsider");
    await group(owner, outsider);
    expect(await seen(outsider)).toEqual([false, false, false, false]);
    const audience = chosen([outsider]);
    expect(await statusOf("PATCH", `wishlists/${lists.mine}`, guest, { audience })).toBe(400);
  });

  it("read a link in the app only while they share a group with its owner", async () => {
    const { owner, guest, family } = await withGuest();
    await group(await api.person("Other"), guest);
    const id = await list(owner, byLink);
    const link = await linkOf(owner, id);
    expect(await opened(link, guest)).toMatchObject({ role: "reader" });
    expect(await reads(guest, owner, id)).toBe(true);

    await api.call("DELETE", `groups/${family}/members/${guest.id}`, owner);

    expect(await reads(guest, owner, id)).toBe(false);
    expect(await opened(link, guest)).toMatchObject({ role: "visitor" });
    expect(await reads(guest, owner, id)).toBe(false);
  });

  it("can do nothing with lists once they are in no group", async () => {
    const { owner, guest, family } = await withGuest();
    const id = await list(guest, everyone);
    const itemId = await item(guest, id);
    await api.call("DELETE", `groups/${family}/members/${guest.id}`, owner);

    const calls: [string, string, object?][] = [
      ["GET", "wishlists"],
      ["POST", "wishlists", { title: "L", audience: onlyMe }],
      ["GET", `wishlists/${id}`],
      ["PATCH", `wishlists/${id}`, { title: "x" }],
      ["DELETE", `wishlists/${id}`],
      ["POST", `wishlists/${id}/items`, { title: "x" }],
      ["PUT", `wishlists/${id}/item-order`, { itemIds: [itemId] }],
      ["PATCH", `items/${itemId}`, { title: "x" }],
      ["DELETE", `items/${itemId}`],
      ["GET", `wishlists/${id}/share-link`],
      ["POST", `wishlists/${id}/share-link/reset`],
      ["GET", `people/${owner.id}/wishlists`],
    ];
    for (const [method, path, body] of calls) {
      expect([method, path, await statusOf(method, path, guest, body)]).toEqual([
        method,
        path,
        403,
      ]);
    }
  });

  it("may share by link once they are full accounts, with the same lists (US8.5)", async () => {
    const { guest } = await withGuest();
    const id = await list(guest, everyone);
    expect(await statusOf("PATCH", `wishlists/${id}`, guest, { audience: byLink })).toBe(403);
    // what adding an email does to the profile; the token is still the guest's
    await api.sql`update profiles set is_guest = false where id = ${guest.id}`;

    expect(await statusOf("PATCH", `wishlists/${id}`, guest, { audience: byLink })).toBe(200);
    expect(await opened(await linkOf(guest, id))).toMatchObject({ role: "visitor" });
  });
});

describe("deleting what someone is getting (FR-002, FR-022)", () => {
  it("hides the item or its list from everyone and keeps the row and the claim", async () => {
    const [owner, reader] = [await api.person("Owner"), await api.person("Reader")];
    await group(owner, reader);
    const id = await list(owner);
    const [first, second] = [await item(owner, id), await item(owner, id)];
    for (const itemId of [first, second]) {
      await api.sql`insert into claims (item_id, user_id) values (${itemId}, ${reader.id})`;
    }

    expect(await statusOf("DELETE", `items/${first}`, owner)).toBe(204);
    for (const who of [owner, reader]) {
      const { body } = await api.call("GET", `wishlists/${id}`, who);
      expect(wishlistSchema.parse(body).items.map((each) => each.id)).toEqual([second]);
    }
    expect(await statusOf("DELETE", `wishlists/${id}`, owner)).toBe(204);
    for (const who of [owner, reader]) expect(await reads(who, owner, id)).toBe(false);

    const kept = await api.sql`select items.title from claims
      join items on items.id = claims.item_id where claims.user_id = ${reader.id}`;
    expect(kept.map((row) => row.title)).toEqual(["Чашка", "Чашка"]);
  });
});

describe("when an account ends", () => {
  it("removes its lists everywhere and keeps only titles for claimers (FR-012)", async () => {
    const [owner, reader] = [await api.person("Owner"), await api.person("Reader")];
    await group(reader, owner);
    const lists = [await list(owner), await list(owner, byLink), await list(owner, onlyMe)];
    const link = await linkOf(owner, lists[1] ?? "");
    await opened(link, reader);
    await api.call("PATCH", `wishlists/${lists[0]}`, owner, { description: "особисте" });
    const itemId = await item(owner, lists[0] ?? "", {
      url: "https://shop.example.test/1",
      imageUrl: "https://shop.example.test/1.jpg",
      price: { minor: 5, currency: "UAH" },
      note: "розмір S",
    });
    await api.sql`insert into claims (item_id, user_id, status)
      values (${itemId}, ${reader.id}, 'bought')`;

    expect(await statusOf("DELETE", "me", owner)).toBe(204);

    for (const id of lists) expect(await reads(reader, owner, id)).toBe(false);
    expect(await opened(link)).toBeNull();
    expect(await opened(link, reader)).toBeNull();
    expect(await statusOf("GET", "wishlists", owner)).toBe(401);
    const [kept] = await api.sql`select title, url, image_url, price_minor, currency, note
      from items where id = ${itemId}`;
    expect(kept).toEqual({
      title: "Чашка",
      url: null,
      image_url: null,
      price_minor: null,
      currency: null,
      note: null,
    });
    const left = await api.sql`select description, share_token_hash, share_token_encrypted
      from wishlists where owner_id = ${owner.id}`;
    for (const row of left) expect(Object.values(row)).toEqual([null, null, null]);
  });

  it("takes a deleted reader out of audiences and links", async () => {
    const [owner, reader] = [await api.person("Owner"), await api.person("Reader")];
    await group(owner, reader);
    const id = await list(owner, chosen([reader]));
    await opened(await linkOf(owner, await list(owner, byLink)), reader);

    expect(await statusOf("DELETE", "me", reader)).toBe(204);

    expect((await own(owner, id)).audience).toMatchObject({ people: [] });
    expect(
      await api.sql`select 1 from wishlist_people where user_id = ${reader.id}
        union all select 1 from link_grants where user_id = ${reader.id}`,
    ).toHaveLength(0);
    expect(await statusOf("PATCH", `wishlists/${id}`, owner, { audience: chosen([reader]) })).toBe(
      400,
    );
  });

  it("gives an account everything its guest had: lists, names and links (US8.6)", async () => {
    const [owner, account] = [await api.person("Owner"), await api.person("Account")];
    const guest = await api.person("Гість", { guest: true });
    await group(owner, guest);
    const mine = await list(guest, chosen([owner]), "Гостьовий");
    const itemId = await item(guest, mine);
    const named = await list(owner, chosen([guest]));
    const linked = await list(owner, byLink);
    const both = await list(owner, byLink);
    const toMe = await list(account, byLink);
    await opened(await linkOf(owner, linked), guest);
    for (const who of [guest, account]) await opened(await linkOf(owner, both), who);
    expect(await reads(account, owner, named)).toBe(false);

    expect(await statusOf("POST", "me/merge-guest", account, { guestToken: guest.token })).toBe(
      204,
    );

    expect(await own(account, mine)).toMatchObject({
      title: "Гостьовий",
      items: [{ id: itemId }],
      audience: { visibility: "selected", people: [{ userId: owner.id }], groups: [] },
    });
    const { body } = await api.call("GET", "wishlists", account);
    expect(ownWishlistSummarySchema.array().parse(body)).toHaveLength(2);
    expect((await own(account, toMe)).role).toBe("owner");
    for (const id of [named, linked, both]) expect(await reads(account, owner, id)).toBe(true);
    expect(await reads(owner, account, mine)).toBe(true);
    expect(await statusOf("GET", `wishlists/${mine}`, guest)).toBe(401);
    expect((await own(owner, named)).audience).toMatchObject({ people: [{ userId: account.id }] });
  });
});
