import { giftSchema, wishlistSchema, type ReaderWishlist } from "@present/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { startApi, type Person } from "./api-app.js";

// US4 and FR-005, FR-012 to FR-015, FR-023, where claims.test only looks at one of the cases.

let api: Awaited<ReturnType<typeof startApi>>;

beforeAll(async () => {
  api = await startApi();
}, 60_000);
afterAll(() => api?.stop());

const everyone = { visibility: "connections" };
const byLink = { visibility: "link" };
const chosen = (people: Person[], groups: string[] = []) => ({
  visibility: "selected",
  people: people.map((person) => person.id),
  groups,
});
const reserved = { quantity: 1, showName: false, status: "reserved" };
const bought = { ...reserved, status: "bought" };

const join = (groupId: string, { id }: Person) => api.sql`
  insert into group_members (group_id, user_id, role) values (${groupId}, ${id}, 'member')`;

async function made(who: Person, path: string, body: object) {
  const answer = await api.call("POST", path, who, body);
  expect(answer.status).toBe(201);
  return answer.body.id as string;
}
async function group(owner: Person, ...members: Person[]) {
  const id = await made(owner, "groups", { name: "Сім’я", emoji: "🏠" });
  for (const member of members) await join(id, member);
  return id;
}
const list = (owner: Person, audience: object, title = "Мої бажання") =>
  made(owner, "wishlists", { title, audience });
const wish = (owner: Person, listId: string, values: object = {}) =>
  made(owner, `wishlists/${listId}/items`, { title: "Чашка", ...values });
async function change(who: Person, method: string, path: string, body?: object) {
  expect((await api.call(method, path, who, body)).status).toBeLessThan(300);
}
/** Opens a list by its link, as everyone who got it would. */
async function open(owner: Person, listId: string, ...readers: Person[]) {
  const { token } = (await api.call("GET", `wishlists/${listId}/share-link`, owner)).body;
  for (const who of readers) await api.call("POST", "shared", who, { token });
}

const claim = (who: Person, itemId: string, values: object = reserved) =>
  api.call("PUT", `items/${itemId}/claim`, who, values);
const claimed = async (who: Person, itemId: string, values: object = reserved) =>
  expect((await claim(who, itemId, values)).status).toBe(204);
const seen = async (who: Person, listId: string) =>
  (wishlistSchema.parse((await api.call("GET", `wishlists/${listId}`, who)).body) as ReaderWishlist)
    .items[0];
const gifts = async (who: Person) =>
  giftSchema.array().parse((await api.call("GET", "me/gifts", who)).body);

async function people<Name extends string>(...names: Name[]) {
  const all: Partial<Record<Name, Person>> = {};
  for (const name of names) all[name] = await api.person(name, { guest: name.startsWith("guest") });
  return all as Record<Name, Person>;
}

describe("who can claim (US3, US4, FR-001, FR-015)", () => {
  const readers = {
    named: ["selected", "connections"],
    member: ["selected", "connections"],
    outside: ["connections"],
    former: [],
    guestOfGroup: ["selected", "connections", "link"],
    guestOfAnother: [],
    holder: ["link"],
    stranger: [],
  };

  it("is exactly who can read the list, for every audience", async () => {
    const { owner, host } = await people("owner", "host");
    const everybody: Record<string, Person> = await people(...Object.keys(readers));
    const of = (...names: string[]) => names.flatMap((name) => everybody[name] ?? []);
    const chosenGroup = await group(owner, ...of("member", "former", "guestOfGroup"));
    await group(owner, ...of("named", "outside"));
    await group(host, ...of("guestOfAnother", "stranger"));
    for (const former of of("former")) {
      await change(owner, "DELETE", `groups/${chosenGroup}/members/${former.id}`);
    }

    const audiences = {
      private: { visibility: "private" },
      selected: chosen(of("named"), [chosenGroup]),
      connections: everyone,
      link: byLink,
    };
    for (const [visibility, audience] of Object.entries(audiences)) {
      const listId = await list(owner, audience);
      const itemId = await wish(owner, listId, { quantity: 9 });
      if (visibility === "link") {
        await open(owner, listId, ...of("holder", "guestOfGroup", "guestOfAnother"));
      }
      for (const [name, may] of Object.entries(readers)) {
        const [reader] = of(name) as [Person];
        const allowed = (may as string[]).includes(visibility);
        const said = {
          read: (await api.call("GET", `wishlists/${listId}`, reader)).status,
          claim: (await claim(reader, itemId)).status,
          mine: (await gifts(reader)).some((gift) => gift.itemId === itemId),
          cancel: (await api.call("DELETE", `items/${itemId}/claim`, reader)).status,
        };
        expect(said, `${name}, ${visibility}`).toEqual(
          allowed
            ? { read: 200, claim: 204, mine: true, cancel: 204 }
            : { read: 404, claim: 404, mine: false, cancel: 404 },
        );
      }
    }
  });
});

describe("a claim that stays, because its holder can still read the list (FR-005)", () => {
  it("through each of the ways that is left, and ends with the last one", async () => {
    const { owner, andrii } = await people("owner", "andrii");
    const [first, second] = [await group(owner, andrii), await group(owner, andrii)];
    const listId = await list(owner, chosen([andrii], [first, second]));
    const itemId = await wish(owner, listId, { quantity: 2 });
    await claimed(andrii, itemId, { ...reserved, quantity: 2 });
    const kept = async () => (await seen(andrii, listId))?.mine?.quantity;

    await change(owner, "PATCH", `wishlists/${listId}`, { audience: chosen([], [first, second]) });
    expect(await kept()).toBe(2);
    await change(owner, "PATCH", `wishlists/${listId}`, { audience: chosen([], [second]) });
    expect(await kept()).toBe(2);
    await change(owner, "PATCH", `wishlists/${listId}`, { audience: everyone });
    expect(await kept()).toBe(2);
    await change(owner, "PATCH", `wishlists/${listId}`, { audience: chosen([andrii]) });
    await change(owner, "DELETE", `groups/${second}`);
    expect(await kept()).toBe(2);

    await change(owner, "DELETE", `groups/${first}`);
    expect(await gifts(andrii)).toEqual([]);
  });

  it("after the wish moves to another list they can read, which “My gifts” then names", async () => {
    const { owner, andrii } = await people("owner", "andrii");
    await group(owner, andrii);
    const itemId = await wish(owner, await list(owner, everyone));
    const target = await list(owner, chosen([andrii]), "Для дому");
    await claimed(andrii, itemId);

    await change(owner, "PATCH", `items/${itemId}`, { wishlistId: target });

    expect(await gifts(andrii)).toMatchObject([
      { state: "listed", claim: reserved, list: { id: target, title: "Для дому" } },
    ]);
  });

  it("of an account that came by link, but not of a guest, when their shared group ends (FR-015)", async () => {
    const { owner, host, account, guest } = await people("owner", "host", "account", "guest");
    const shared = await group(owner, account, guest);
    await group(host, guest);
    const listId = await list(owner, byLink);
    const itemId = await wish(owner, listId, { quantity: 2 });
    await open(owner, listId, account, guest);
    await claimed(account, itemId);
    await claimed(guest, itemId);

    await change(owner, "DELETE", `groups/${shared}`);

    expect(await gifts(account)).toMatchObject([{ state: "listed", left: 1 }]);
    // the guest is still in another group, so they can use the app and see that it is gone
    expect(await gifts(guest)).toEqual([]);
    expect((await claim(guest, itemId)).status).toBe(404);
  });
});

describe("what the giver sees and can change (US4.3, FR-023)", () => {
  it("buys, takes it back, shows and hides the name, and gives some pieces back", async () => {
    const { owner, andrii, ira } = await people("owner", "andrii", "ira");
    await group(owner, andrii, ira);
    const listId = await list(owner, everyone);
    const itemId = await wish(owner, listId, { quantity: 3 });
    const forIra = async () => {
      const item = await seen(ira, listId);
      return [item?.left, item?.givers.map((giver) => giver.userId)];
    };

    await claimed(andrii, itemId, { ...reserved, quantity: 3 });
    expect(await forIra()).toEqual([0, []]);
    await claimed(andrii, itemId, { quantity: 3, showName: true, status: "bought" });
    expect(await forIra()).toEqual([0, [andrii.id]]);
    await claimed(andrii, itemId, { ...reserved, quantity: 1 });
    expect(await forIra()).toEqual([2, []]);
    expect(await gifts(andrii)).toMatchObject([{ wanted: 3, left: 2, claim: reserved }]);
  });

  it("warns each of several givers of too many pieces, until enough are given back", async () => {
    const { owner, andrii, ira } = await people("owner", "andrii", "ira");
    await group(owner, andrii, ira);
    const listId = await list(owner, everyone);
    const itemId = await wish(owner, listId, { quantity: 4 });
    await claimed(andrii, itemId, { ...reserved, quantity: 2 });
    await claimed(ira, itemId, { ...bought, quantity: 2 });
    const warned = async () => [
      (await gifts(andrii))[0]?.claim.overbooked,
      (await gifts(ira))[0]?.claim.overbooked,
    ];
    expect(await warned()).toEqual([false, false]);

    await change(owner, "PATCH", `items/${itemId}`, { quantity: 3 });
    expect(await warned()).toEqual([true, true]);
    expect((await claim(ira, itemId, { ...bought, quantity: 3 })).status).toBe(409);

    await claimed(andrii, itemId);
    expect(await warned()).toEqual([false, false]);
  });

  it("gets a bought gift back whole when the list opens again", async () => {
    const { owner, andrii } = await people("owner", "andrii");
    await group(owner, andrii);
    const listId = await list(owner, everyone);
    const itemId = await wish(owner, listId, { url: "https://shop.example.test/cup" });
    await claimed(andrii, itemId, bought);

    await change(owner, "PATCH", `wishlists/${listId}`, { audience: { visibility: "private" } });
    expect(await gifts(andrii)).toMatchObject([{ state: "closed" }]);
    await change(owner, "PATCH", `wishlists/${listId}`, { audience: everyone });

    const url = "https://shop.example.test/cup";
    expect(await gifts(andrii)).toMatchObject([{ state: "listed", url, claim: bought }]);
  });

  it("shows a name to whoever shares a group with the giver, also outside the owner’s groups", async () => {
    const { owner, andrii, ira, taras } = await people("owner", "andrii", "ira", "taras");
    await group(andrii, ira);
    const listId = await list(owner, byLink);
    const itemId = await wish(owner, listId);
    await open(owner, listId, andrii, ira, taras);
    await claimed(andrii, itemId, { ...reserved, showName: true });

    const card = { userId: andrii.id, displayName: "andrii", avatarUrl: null };
    expect((await seen(ira, listId))?.givers).toEqual([card]);
    expect((await seen(taras, listId))?.givers).toEqual([]);
  });
});

describe("accounts that end or grow (FR-012, FR-014, US8.5, US8.6)", () => {
  it("keeps only the title for the givers of a deleted owner, reserved or bought", async () => {
    const { owner, andrii, ira } = await people("owner", "andrii", "ira");
    await group(andrii, owner, ira);
    const facts = {
      note: "Синя",
      url: "https://shop.example.test/cup",
      imageUrl: "https://shop.example.test/cup.jpg",
      price: { minor: 100, currency: "UAH" },
    };
    const itemId = await wish(owner, await list(owner, everyone), { quantity: 2, ...facts });
    await claimed(andrii, itemId);
    await claimed(ira, itemId, bought);

    await change(owner, "DELETE", "me");

    const gone = { state: "removed", itemId, title: "Чашка", owner: null };
    expect(await gifts(andrii)).toEqual([{ ...gone, claim: { ...reserved, overbooked: false } }]);
    expect(await gifts(ira)).toEqual([{ ...gone, claim: { ...bought, overbooked: false } }]);
  });

  it("frees what an abandoned guest was getting, bought or not (FR-014)", async () => {
    const { owner, andrii, guest } = await people("owner", "andrii", "guest");
    await group(owner, andrii, guest);
    const listId = await list(owner, everyone);
    const itemId = await wish(owner, listId, { quantity: 2 });
    await claimed(guest, itemId, { ...bought, quantity: 2 });
    await api.sql`update profiles set last_seen_at = now() - interval '91 days'
      where id = ${guest.id}`;

    const secret = { authorization: `Bearer ${process.env.CRON_SECRET}` };
    const cleaned = await fetch(`${await api.app.getUrl()}/api/maintenance/cleanup`, {
      headers: secret,
    });

    expect(await cleaned.json()).toMatchObject({ guests: 1 });
    expect((await seen(andrii, listId))?.left).toBe(2);
  });

  it("moves a guest’s gift with its name and state, on a list shared with the guest alone", async () => {
    const { owner, account, guest, ira } = await people("owner", "account", "guest", "ira");
    const groupId = await group(owner, guest, ira);
    const listId = await list(owner, chosen([guest, ira]));
    const itemId = await wish(owner, listId);
    const linkList = await list(owner, byLink);
    const linked = await wish(owner, linkList);
    await open(owner, linkList, guest);
    await claimed(guest, itemId, { ...bought, showName: true });
    await claimed(guest, linked);

    await change(account, "POST", "me/merge-guest", { guestToken: guest.token });

    expect(await gifts(account)).toMatchObject([
      { state: "listed", itemId: linked, claim: reserved },
      { state: "listed", itemId, claim: { ...bought, showName: true } },
    ]);
    expect((await seen(ira, listId))?.givers).toMatchObject([{ userId: account.id }]);
    // and from now on they follow the account's access
    await change(owner, "DELETE", `groups/${groupId}/members/${account.id}`);
    expect((await gifts(account)).map((gift) => [gift.itemId, gift.state])).toEqual([
      [linked, "listed"],
      [itemId, "closed"],
    ]);
  });
});
