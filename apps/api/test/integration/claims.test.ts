import { randomUUID } from "node:crypto";
import { giftSchema, itemSchema, wishlistSchema, type ReaderWishlist } from "@present/contracts";
import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { startApi, type Person } from "./api-app.js";

// cspell:ignore datname

let api: Awaited<ReturnType<typeof startApi>>;
let servers: Awaited<ReturnType<typeof api.instances>>;

beforeAll(async () => {
  api = await startApi();
  servers = await api.instances(5);
}, 60_000);
afterAll(() => api?.stop());

const everyone = { visibility: "connections" };
const onlyMe = { visibility: "private" };
const byLink = { visibility: "link" };
const reserved = { quantity: 1, showName: false, status: "reserved" };
const bought = { ...reserved, status: "bought" };

const join = (groupId: string, { id }: Person) => api.sql`
  insert into group_members (group_id, user_id, role) values (${groupId}, ${id}, 'member')`;

async function group(owner: Person, ...members: Person[]) {
  const { body } = await api.call("POST", "groups", owner, { name: "Сім’я", emoji: "🏠" });
  for (const member of members) await join(body.id, member);
  return body.id as string;
}

async function list(owner: Person, audience: object = everyone) {
  const { body } = await api.call("POST", "wishlists", owner, { title: "Мої бажання", audience });
  return wishlistSchema.parse(body).id;
}

async function item(owner: Person, listId: string, values: object = {}) {
  const wish = { title: "Чашка", ...values };
  const { body } = await api.call("POST", `wishlists/${listId}/items`, owner, wish);
  return itemSchema.parse(body).id;
}

/** An owner, two friends and a list with one item, all in one group. */
async function family(values: object = {}, audience: object = everyone) {
  const owner = await api.person("Оля");
  const [andrii, ira] = [await api.person("Андрій"), await api.person("Ірина")];
  const groupId = await group(owner, andrii, ira);
  const listId = await list(owner, audience);
  return { owner, andrii, ira, groupId, listId, itemId: await item(owner, listId, values) };
}

const claim = (who: Person, itemId: string, values: object = reserved, on = 0) =>
  (servers[on] ?? api.call)("PUT", `items/${itemId}/claim`, who, values);
const cancel = (who: Person, itemId: string) => api.call("DELETE", `items/${itemId}/claim`, who);
const claimed = async (who: Person, itemId: string, values: object = reserved) =>
  expect((await claim(who, itemId, values)).status).toBe(204);

async function read(who: Person, listId: string) {
  const { status, body } = await api.call("GET", `wishlists/${listId}`, who);
  expect(status).toBe(200);
  return wishlistSchema.parse(body) as ReaderWishlist;
}
const seen = async (who: Person, listId: string) => (await read(who, listId)).items[0];
const gifts = async (who: Person) => {
  const { status, body } = await api.call("GET", "me/gifts", who);
  expect(status).toBe(200);
  return giftSchema.array().parse(body);
};
const claimsOn = async (itemId: string) =>
  (await api.sql`select user_id, status from claims where item_id = ${itemId}`).map((row) => row);

type Holder = Parameters<Parameters<typeof api.sql.begin>[1]>[0];

/**
 * Runs `work` while a lock is held, until `waiting` connections stand in line for it, then
 * does `meanwhile` and lets go a little later.
 */
async function whileHeld<Result>(
  lock: (hold: Holder) => Promise<unknown>,
  waiting: number,
  work: () => Promise<Result>,
  meanwhile?: () => void,
): Promise<Result> {
  let result: Promise<Result> | undefined;
  await api.sql.begin(async (hold) => {
    await lock(hold);
    result = work();
    await vi.waitFor(async () => {
      // the view is otherwise remembered for the whole transaction
      await hold`select pg_stat_clear_snapshot()`;
      const [row] = await hold`select count(*)::int as waiting from pg_stat_activity
        where datname = current_database() and wait_event_type = 'Lock'`;
      expect(row?.waiting).toBeGreaterThanOrEqual(waiting);
    }, 5000);
    meanwhile?.();
    if (meanwhile) await new Promise((resolve) => setTimeout(resolve, 150));
  });
  return result as Promise<Result>;
}

describe("claiming", () => {
  it("tells other readers only that it is taken, and the owner nothing", async () => {
    const { owner, andrii, ira, listId, itemId } = await family();
    const before = await api.call("GET", `wishlists/${listId}`, owner);
    expect(await seen(ira, listId)).toMatchObject({ left: 1, mine: null, givers: [] });

    await claimed(andrii, itemId);

    expect(await seen(andrii, listId)).toMatchObject({
      left: 0,
      mine: { ...reserved, overbooked: false },
      givers: [],
    });
    expect(await seen(ira, listId)).toMatchObject({ left: 0, mine: null, givers: [] });
    expect((await api.call("GET", `wishlists/${listId}`, owner)).body).toEqual(before.body);
  });

  it("shows a name only when the giver chose it, and only to people they share a group with", async () => {
    const { owner, andrii, ira, listId, itemId } = await family({ quantity: 2 }, byLink);
    const stranger = await api.person("Хтось");
    const { token } = (await api.call("GET", `wishlists/${listId}/share-link`, owner)).body;
    for (const who of [andrii, ira, stranger]) await api.call("POST", "shared", who, { token });

    await claimed(andrii, itemId, { ...reserved, showName: true });
    const names = async (who: Person) =>
      (await seen(who, listId))?.givers.map((giver) => giver.displayName);

    expect(await names(ira)).toEqual(["Андрій"]);
    expect(await names(stranger)).toEqual([]);
    expect(await names(andrii)).toEqual([]);
    expect((await seen(stranger, listId))?.left).toBe(1);

    await claimed(andrii, itemId, reserved);
    expect(await names(ira)).toEqual([]);
  });

  it("gives a signed-out visitor no gifting state at all", async () => {
    const { owner, andrii, listId, itemId } = await family({}, byLink);
    const { token } = (await api.call("GET", `wishlists/${listId}/share-link`, owner)).body;
    await api.call("POST", "shared", andrii, { token });
    const before = await api.call("POST", "shared", undefined, { token });

    await claimed(andrii, itemId, { ...bought, showName: true });

    expect((await api.call("POST", "shared", undefined, { token })).body).toEqual(before.body);
    expect(before.body.items[0]).not.toHaveProperty("left");
  });

  it("refuses the owner in one constant way", async () => {
    const { owner, andrii, itemId } = await family();
    const answers = async () =>
      [await claim(owner, itemId), await cancel(owner, itemId)].map(({ status, body }) => ({
        status,
        body,
      }));
    const before = await answers();
    expect(before.map((answer) => answer.status)).toEqual([403, 403]);

    await claimed(andrii, itemId);
    expect(await answers()).toEqual(before);
  });

  it("answers 404 to someone who cannot read the list, for a claim and for a cancel", async () => {
    const { itemId } = await family();
    const stranger = await api.person("Хтось");

    for (const id of [itemId, randomUUID(), "nonsense"]) {
      expect((await claim(stranger, id)).status).toBe(404);
      expect((await cancel(stranger, id)).status).toBe(404);
    }
  });

  it.each([
    { ...reserved, quantity: 0 },
    { ...reserved, quantity: 1.5 },
    { ...reserved, quantity: 1000 },
    { ...reserved, status: "given" },
    { ...reserved, showName: "yes" },
    { ...reserved, userId: randomUUID() },
    { quantity: 1 },
    {},
  ])("refuses a claim like %j", async (values) => {
    const { andrii, itemId } = await family();
    expect((await claim(andrii, itemId, values)).status).toBe(400);
  });

  it("lets two people share a quantity, and never more than that", async () => {
    const { andrii, ira, listId, itemId } = await family({ quantity: 3 });
    await claimed(andrii, itemId, { ...reserved, quantity: 2 });

    const tooMany = await claim(ira, itemId, { ...reserved, quantity: 2 });
    expect(tooMany).toMatchObject({ status: 409, body: { code: "NOT_ENOUGH_LEFT" } });
    await claimed(ira, itemId);
    expect((await seen(ira, listId))?.left).toBe(0);

    const more = await claim(andrii, itemId, { ...reserved, quantity: 3 });
    expect(more).toMatchObject({ status: 409, body: { code: "NOT_ENOUGH_LEFT" } });
    const other = await api.person("Мама");
    await join(
      (await api.sql`select group_id from group_members where user_id = ${ira.id}`)[0]?.group_id,
      other,
    );
    expect(await claim(other, itemId)).toMatchObject({
      status: 409,
      body: { code: "ITEM_ALREADY_CLAIMED" },
    });
  });

  it("frees the item on cancel, which can be repeated", async () => {
    const { andrii, ira, listId, itemId } = await family();
    await claimed(andrii, itemId);
    expect((await claim(ira, itemId)).status).toBe(409);

    expect((await cancel(andrii, itemId)).status).toBe(204);
    expect((await cancel(andrii, itemId)).status).toBe(204);
    expect((await seen(ira, listId))?.left).toBe(1);
    await claimed(ira, itemId);
  });

  it("lets a guest of the group claim, and not one who shares no group with the owner", async () => {
    const { owner, groupId, listId, itemId } = await family({ quantity: 2 }, byLink);
    const [inside, outside] = [
      await api.person("Дід", { guest: true }),
      await api.person("Гість", { guest: true }),
    ];
    await join(groupId, inside);
    await group(await api.person("Інша"), outside);
    const { token } = (await api.call("GET", `wishlists/${listId}/share-link`, owner)).body;

    expect((await api.call("POST", "shared", inside, { token })).body.role).toBe("reader");
    expect((await api.call("POST", "shared", outside, { token })).body.role).toBe("visitor");
    await claimed(inside, itemId);
    expect((await claim(outside, itemId)).status).toBe(404);
  });

  it("lets exactly one of 50 people at once have a single item (SC-004)", async () => {
    const { groupId, itemId } = await family();
    const people = await Promise.all(Array.from({ length: 50 }, () => api.person("Хтось")));
    for (const person of people) await join(groupId, person);

    // held until every server is in the middle of a claim, so they really meet
    const answers = await whileHeld(
      (hold) => hold`select 1 from items where id = ${itemId} for update`,
      servers.length,
      () =>
        Promise.all(
          people.map((person, index) => claim(person, itemId, reserved, index % servers.length)),
        ),
    );

    const statuses = answers.map((answer) => answer.status);
    expect(statuses.filter((status) => status === 204)).toHaveLength(1);
    expect(statuses.filter((status) => status === 409)).toHaveLength(49);
    expect(await claimsOn(itemId)).toHaveLength(1);
  }, 30_000);
});

describe("my gifts", () => {
  it("lists what the caller is getting, with what the shop needs, and nobody else’s", async () => {
    const wish = {
      title: "Плед",
      url: "https://shop.example.test/plaid",
      imageUrl: "https://shop.example.test/plaid.jpg",
      price: { minor: 240000, currency: "UAH" },
      quantity: 2,
    };
    const { owner, andrii, ira, listId, itemId } = await family(wish);
    await claimed(andrii, itemId);
    await claimed(andrii, itemId, bought);

    expect(await gifts(andrii)).toEqual([
      {
        state: "listed",
        itemId,
        title: "Плед",
        claim: { ...bought, overbooked: false },
        wanted: 2,
        left: 1,
        url: wish.url,
        imageUrl: wish.imageUrl,
        price: wish.price,
        list: { id: listId, title: "Мої бажання" },
        owner: { userId: owner.id, displayName: "Оля", avatarUrl: null },
      },
    ]);
    expect(await gifts(ira)).toEqual([]);
    expect(await gifts(owner)).toEqual([]);
  });

  it("warns claimers, and only them, when the owner lowers the quantity (FR-023)", async () => {
    const { owner, andrii, ira, listId, itemId } = await family({ quantity: 2 });
    const quiet = await family({ quantity: 2 });
    await claimed(andrii, itemId, { ...reserved, quantity: 2 });

    const saved = await api.call("PATCH", `items/${itemId}`, owner, { quantity: 1 });
    const unclaimed = await api.call("PATCH", `items/${quiet.itemId}`, quiet.owner, {
      quantity: 1,
    });

    expect({ ...saved.body, id: "" }).toEqual({ ...unclaimed.body, id: "" });
    expect((await gifts(andrii))[0]?.claim).toMatchObject({ quantity: 2, overbooked: true });
    expect((await seen(andrii, listId))?.mine?.overbooked).toBe(true);
    expect(await seen(ira, listId)).toMatchObject({ left: 0, mine: null });

    // what they have can still be marked bought, and lowered
    await claimed(andrii, itemId, { ...bought, quantity: 2 });
    await claimed(andrii, itemId, bought);
    expect((await gifts(andrii))[0]?.claim.overbooked).toBe(false);
  });

  it.each(["item", "list"])("keeps a claim when the owner removes the %s (US4.4)", async (what) => {
    const { owner, andrii, ira, listId, itemId } = await family({ note: "Синя" });
    await claimed(andrii, itemId);

    const path = what === "item" ? `items/${itemId}` : `wishlists/${listId}`;
    expect((await api.call("DELETE", path, owner)).status).toBe(204);

    const gone = {
      state: "removed",
      itemId,
      title: "Чашка",
      claim: { ...reserved, overbooked: false },
      owner: { userId: owner.id, displayName: "Оля", avatarUrl: null },
    };
    expect(await gifts(andrii)).toEqual([gone]);
    expect((await claim(ira, itemId)).status).toBe(404);
    expect((await claim(andrii, itemId, { ...reserved, quantity: 2 })).status).toBe(409);
    await claimed(andrii, itemId, bought);
    expect((await gifts(andrii))[0]?.claim.status).toBe("bought");
    expect((await cancel(andrii, itemId)).status).toBe(204);
    expect(await gifts(andrii)).toEqual([]);
  });
});

/** Ways to lose a list; each is run against a reserved and a bought claim. */
const endings: Record<string, (world: Awaited<ReturnType<typeof family>>) => Promise<unknown>> = {
  "the owner makes the list private": ({ owner, listId }) =>
    api.call("PATCH", `wishlists/${listId}`, owner, { audience: onlyMe }),
  "the owner picks someone else": ({ owner, listId, ira }) =>
    api.call("PATCH", `wishlists/${listId}`, owner, {
      audience: { visibility: "selected", people: [ira.id], groups: [] },
    }),
  "the owner opens it by link instead": ({ owner, listId }) =>
    api.call("PATCH", `wishlists/${listId}`, owner, { audience: byLink }),
  "the item moves to a closed list": async ({ owner, itemId }) =>
    api.call("PATCH", `items/${itemId}`, owner, { wishlistId: await list(owner, onlyMe) }),
  "the giver leaves the group": ({ andrii, groupId }) =>
    api.call("DELETE", `groups/${groupId}/members/${andrii.id}`, andrii),
  "the giver is removed from the group": ({ owner, andrii, groupId }) =>
    api.call("DELETE", `groups/${groupId}/members/${andrii.id}`, owner),
  "the group is deleted": ({ owner, groupId }) => api.call("DELETE", `groups/${groupId}`, owner),
  "the owner leaves the group": async ({ owner, ira, groupId }) => {
    await api.call("POST", `groups/${groupId}/transfer`, owner, { userId: ira.id });
    return api.call("DELETE", `groups/${groupId}/members/${owner.id}`, owner);
  },
};

describe("losing access (FR-005)", () => {
  it.each(Object.keys(endings))("releases what was reserved when %s", async (name) => {
    const world = await family();
    const { andrii, itemId, listId } = world;
    await claimed(andrii, itemId);

    const { status } = (await endings[name]?.(world)) as { status: number };

    expect(status).toBeLessThan(300);
    const readable = name === "the item moves to a closed list" ? 200 : 404;
    expect((await api.call("GET", `wishlists/${listId}`, andrii)).status).toBe(readable);
    expect(await gifts(andrii)).toEqual([]);
    expect(await claimsOn(itemId)).toEqual([]);
  });

  it.each(Object.keys(endings))("keeps only the title of what was bought when %s", async (name) => {
    const world = await family({ note: "Синя", url: "https://shop.example.test/cup" });
    const { andrii, itemId } = world;
    await claimed(andrii, itemId, bought);

    await endings[name]?.(world);

    const claimNow = { ...bought, overbooked: false };
    expect(await gifts(andrii)).toEqual([
      { state: "closed", itemId, title: "Чашка", claim: claimNow },
    ]);
    expect((await claim(andrii, itemId)).status).toBe(404);
    expect((await cancel(andrii, itemId)).status).toBe(204);
    expect(await gifts(andrii)).toEqual([]);
  });

  it("releases link readers when the link is reset, and keeps an unrelated reader’s claim", async () => {
    const { owner, andrii, ira, listId, itemId } = await family({ quantity: 2 }, byLink);
    const other = await family();
    await claimed(other.andrii, other.itemId);
    const { token } = (await api.call("GET", `wishlists/${listId}/share-link`, owner)).body;
    for (const who of [andrii, ira]) await api.call("POST", "shared", who, { token });
    await claimed(andrii, itemId);
    await claimed(ira, itemId, bought);

    await api.call("POST", `wishlists/${listId}/share-link/reset`, owner);

    expect(await claimsOn(itemId)).toEqual([{ user_id: ira.id, status: "bought" }]);
    expect(await claimsOn(other.itemId)).toHaveLength(1);
  });

  it("keeps a claim while another group still connects the two", async () => {
    const { owner, andrii, groupId, itemId } = await family();
    const second = await group(owner, andrii);
    await claimed(andrii, itemId);

    await api.call("DELETE", `groups/${groupId}/members/${andrii.id}`, andrii);
    expect(await claimsOn(itemId)).toHaveLength(1);
    await api.call("DELETE", `groups/${second}/members/${andrii.id}`, andrii);
    expect(await claimsOn(itemId)).toEqual([]);
  });

  it("does not bring a released claim back with the access", async () => {
    const { owner, andrii, groupId, listId, itemId } = await family();
    await claimed(andrii, itemId);
    await api.call("DELETE", `groups/${groupId}/members/${andrii.id}`, owner);
    await join(groupId, andrii);

    expect(await seen(andrii, listId)).toMatchObject({ left: 1, mine: null });
  });

  it("follows a bought gift again once the list is open again", async () => {
    const { owner, andrii, groupId, itemId } = await family();
    await claimed(andrii, itemId, bought);
    await api.call("DELETE", `groups/${groupId}/members/${andrii.id}`, owner);
    await api.call("PATCH", `items/${itemId}`, owner, { title: "Велика чашка" });
    expect(await gifts(andrii)).toMatchObject([{ state: "closed", title: "Чашка" }]);

    const invite = await api.call("POST", `groups/${groupId}/invites`, owner, {});
    await api.call("POST", "invites/accept", andrii, { token: invite.body.token });
    expect(await gifts(andrii)).toMatchObject([{ state: "listed", title: "Велика чашка" }]);
    // so when the owner removes it now, it is "no longer on the list"
    await api.call("DELETE", `items/${itemId}`, owner);
    expect(await gifts(andrii)).toMatchObject([{ state: "removed", title: "Велика чашка" }]);
  });

  it("shows the title from before a move to a closed list, not the one saved with it", async () => {
    const { owner, andrii, itemId } = await family();
    await claimed(andrii, itemId, bought);
    const secret = await list(owner, onlyMe);
    await api.call("PATCH", `items/${itemId}`, owner, { title: "Таємне", wishlistId: secret });
    expect(await gifts(andrii)).toMatchObject([{ state: "closed", title: "Чашка" }]);
  });

  it.each(["merged", "upgraded"])(
    "follows a closed gift again once its guest is %s into an account that can read the list",
    async (how) => {
      const { owner, andrii, groupId, itemId } = await family({}, byLink);
      const guest = await api.person("Гість", { guest: true });
      await join(groupId, guest);
      const { listId, token } = await (async () => {
        const [row] = await api.sql`select wishlist_id from items where id = ${itemId}`;
        const id = row?.wishlist_id as string;
        const link = await api.call("GET", `wishlists/${id}/share-link`, owner);
        return { listId: id, token: link.body.token as string };
      })();
      for (const who of [guest, andrii]) await api.call("POST", "shared", who, { token });
      await claimed(guest, itemId, bought);
      // another group keeps the guest signed in after leaving this one
      await group(await api.person("Інша"), guest);
      await api.call("DELETE", `groups/${groupId}/members/${guest.id}`, guest);
      expect(await gifts(guest)).toMatchObject([{ state: "closed" }]);

      let who = guest;
      if (how === "merged") {
        await api.call("POST", "me/merge-guest", andrii, { guestToken: guest.token });
        who = andrii;
      } else {
        who = await api.upgraded(guest);
      }
      expect(await gifts(who)).toMatchObject([{ state: "listed" }]);
      await api.call("DELETE", `wishlists/${listId}`, owner);
      expect(await gifts(who)).toMatchObject([{ state: "removed" }]);
    },
  );

  it("keeps the title of that moment when its guest becomes part of an account", async () => {
    const { owner, andrii, groupId, listId, itemId } = await family();
    const guest = await api.person("Гість", { guest: true });
    await join(groupId, guest);
    await claimed(guest, itemId, bought);
    await api.call("PATCH", `wishlists/${listId}`, owner, { audience: onlyMe });
    await api.call("PATCH", `items/${itemId}`, owner, { title: "Таємне" });

    const merged = await api.call("POST", "me/merge-guest", andrii, { guestToken: guest.token });

    expect(merged.status).toBe(204);
    expect(await gifts(andrii)).toMatchObject([{ state: "closed", title: "Чашка" }]);
  });

  it("still names the owner of a removed gift to someone who reads the list by link", async () => {
    const { owner, listId, itemId } = await family({}, byLink);
    const stranger = await api.person("Хтось");
    const { token } = (await api.call("GET", `wishlists/${listId}/share-link`, owner)).body;
    await api.call("POST", "shared", stranger, { token });
    await claimed(stranger, itemId);

    await api.call("DELETE", `items/${itemId}`, owner);
    expect(await gifts(stranger)).toMatchObject([
      { state: "removed", owner: { displayName: "Оля" } },
    ]);
    await api.call("DELETE", `wishlists/${listId}`, owner);
    expect(await gifts(stranger)).toMatchObject([{ state: "removed", owner: null }]);
  });

  it("leaves no reserved claim behind when two ways in close at the same moment", async () => {
    for (let round = 0; round < 8; round += 1) {
      const { owner, andrii, groupId, itemId } = await family();
      const second = await group(owner, andrii);
      await claimed(andrii, itemId);
      const [one, two] = servers.slice(1);

      await Promise.all([
        one?.("DELETE", `groups/${groupId}/members/${andrii.id}`, owner),
        two?.("DELETE", `groups/${second}/members/${andrii.id}`, owner),
      ]);
      expect(await claimsOn(itemId)).toEqual([]);
    }
  }, 30_000);

  it.each(Object.keys(endings))(
    "leaves nothing reserved when a claim is halfway and %s",
    async (name) => {
      const world = await family();
      const { andrii, itemId } = world;
      let closing: unknown;

      // the claim has passed every check and waits to be written
      const answer = await whileHeld(
        (hold) => hold`select 1 from profiles where id = ${andrii.id} for update`,
        1,
        () => claim(andrii, itemId, reserved, 1),
        () => {
          closing = endings[name]?.(world);
        },
      );
      await closing;

      expect(answer.status).toBe(204);
      expect(await claimsOn(itemId)).toEqual([]);
    },
  );
});

describe("accounts and claims", () => {
  it("removes the claims of a deleted account, bought ones too, and keeps claims on its items", async () => {
    const { owner, andrii, ira, listId, itemId } = await family({ quantity: 3 });
    const theirs = await item(andrii, await list(andrii));
    await claimed(andrii, itemId, { ...bought, quantity: 2 });
    await claimed(ira, theirs);

    expect((await api.call("DELETE", "me", andrii)).status).toBe(204);

    expect((await seen(ira, listId))?.left).toBe(3);
    expect(await gifts(ira)).toEqual([
      {
        state: "removed",
        itemId: theirs,
        title: "Чашка",
        claim: { ...reserved, overbooked: false },
        owner: null,
      },
    ]);
    expect((await read(owner, listId)).items).toHaveLength(1);
  });

  it("releases claims between guests whose group ends with its owner’s account", async () => {
    const owner = await api.person("Власник");
    const [first, second] = [
      await api.person("Перший", { guest: true }),
      await api.person("Другий", { guest: true }),
    ];
    await group(owner, first, second);
    const wish = await item(first, await list(first));
    await claimed(second, wish);

    expect((await api.call("DELETE", "me", owner)).status).toBe(204);
    expect(await claimsOn(wish)).toEqual([]);
  });

  it("moves a guest’s claims to the account; the account’s own claim and its own items win", async () => {
    const { owner, andrii, groupId, listId, itemId } = await family({ quantity: 5 });
    const second = await item(owner, listId, { quantity: 5 });
    const guest = await api.person("Гість", { guest: true });
    await join(groupId, guest);
    const own = await item(andrii, await list(andrii));
    const guestOwn = await item(guest, await list(guest));
    await claimed(guest, itemId, { ...bought, quantity: 3 });
    await claimed(guest, second, { ...bought, quantity: 2 });
    await claimed(guest, own);
    await claimed(andrii, guestOwn);
    await claimed(andrii, itemId);

    const merged = await api.call("POST", "me/merge-guest", andrii, { guestToken: guest.token });

    expect(merged.status).toBe(204);
    const claims = (await gifts(andrii)).map((gift) => [gift.itemId, gift.claim.quantity]);
    expect(claims.toSorted()).toEqual(
      [
        [itemId, 1],
        [second, 2],
      ].toSorted(),
    );
    expect(await claimsOn(own)).toEqual([]);
    expect(await claimsOn(guestOwn)).toEqual([]);
  });
});

describe("the audience a reader sees (US3.3)", () => {
  it("names only the groups the reader is in", async () => {
    const { owner, andrii, ira, groupId } = await family();
    const secret = await group(owner, await api.person("Таємний"));
    const audienceOf = async (who: Person, audience: object) =>
      (await read(who, await list(owner, audience))).audience;
    const selected = (people: Person[], groups: string[]) => ({
      visibility: "selected",
      people: people.map((person) => person.id),
      groups,
    });
    const family_ = [{ id: groupId, name: "Сім’я", emoji: "🏠" }];

    expect(await audienceOf(andrii, everyone)).toEqual(everyone);
    expect(await audienceOf(andrii, selected([], [groupId]))).toEqual({
      visibility: "selected",
      groups: family_,
      others: false,
    });
    expect(await audienceOf(andrii, selected([ira], [groupId, secret]))).toEqual({
      visibility: "selected",
      groups: family_,
      others: true,
    });
    expect(await audienceOf(andrii, selected([andrii], []))).toEqual({
      visibility: "selected",
      groups: [],
      others: false,
    });
  });
});
