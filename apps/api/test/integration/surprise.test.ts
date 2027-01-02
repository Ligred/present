import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { startApi, type Person } from "./api-app.js";

// SC-002: no route, read or written by a list's owner, answers differently because of claims
// or pools for them. A route added to the API fails here until it has a call.

let api: Awaited<ReturnType<typeof startApi>>;

beforeAll(async () => {
  api = await startApi();
}, 60_000);
afterAll(() => api?.stop());

type Answer = Awaited<ReturnType<typeof api.call>>;
type Values = Record<string, unknown>;

const everyone = { visibility: "connections" };
const byLink = { visibility: "link" };
const photo = (name: string) => `https://img.example.test/${name}.jpg`;
const wish = {
  title: "Чашка",
  quantity: 2,
  price: { minor: 65000, currency: "UAH" },
  imageUrl: photo("cup"),
};

const join = (groupId: string, { id }: Person) => api.sql`
  insert into group_members (group_id, user_id, role) values (${groupId}, ${id}, 'member')`;

const made = async (who: Person, path: string, body: object) =>
  (await api.call("POST", path, who, body)).body.id as string;

/** An owner whose friends can read two lists: one through the group, one through its link. */
async function build() {
  const owner = await api.person("Оля");
  const friend = await api.person("Андрій");
  const other = await api.person("Ірина");
  const guest = await api.person("Дід", { guest: true });
  const extraGuest = await api.person("Гість", { guest: true });
  const groupId = await made(owner, "groups", { name: "Сім’я", emoji: "🏠" });
  const spareGroup = await made(owner, "groups", { name: "Друзі", emoji: "🎈" });
  for (const member of [friend, other, guest]) await join(groupId, member);
  for (const member of [friend, other]) await join(spareGroup, member);
  await join(spareGroup, extraGuest);

  const listId = await made(owner, "wishlists", { title: "Мої бажання", audience: everyone });
  const linkList = await made(owner, "wishlists", { title: "Для дому", audience: byLink });
  const spareList = await made(owner, "wishlists", { title: "Старий", audience: everyone });
  const guestList = await made(extraGuest, "wishlists", { title: "Гостя", audience: everyone });
  const { token } = (await api.call("GET", `wishlists/${linkList}/share-link`, owner)).body;
  for (const who of [friend, other]) await api.call("POST", "shared", who, { token });
  const invite = await api.call("POST", `groups/${groupId}/invites`, owner, {});

  const inList: string[] = [];
  for (const title of ["Перше", "Друге", "Третє", "Четверте", "П’яте", "Шосте"]) {
    const values = { ...wish, title, imageUrl: photo(encodeURIComponent(title)) };
    inList.push(await made(owner, `wishlists/${listId}/items`, values));
  }
  // what the group is shown with to its owner
  const friendsList = await made(friend, "wishlists", { title: "Їхній", audience: everyone });
  await made(friend, `wishlists/${friendsList}/items`, wish);
  const [first, second, third, removed, pooled, moved] = inList as [
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  const linked = await made(owner, `wishlists/${linkList}/items`, wish);
  const spare = await made(owner, `wishlists/${spareList}/items`, wish);
  const guests = await made(extraGuest, `wishlists/${guestList}/items`, wish);
  const linkedPool = await made(owner, `wishlists/${linkList}/items`, wish);

  const nextMonth = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
  const event = { type: "occasion", title: "Свято", date: nextMonth, budget: wish.price, groupId };
  // one that a friend organizes for the owner, and the owner's own, a Secret Santa too
  const party = await made(friend, "events", {
    ...event,
    honoreeId: owner.id,
    people: [other.id, guest.id],
  });
  const ownParty = await made(owner, "events", {
    ...event,
    honoreeId: owner.id,
    people: [friend.id, other.id],
  });
  const people = [friend.id, other.id, guest.id];
  const santa = await made(owner, "events", {
    title: "Санта",
    date: nextMonth,
    budget: null,
    groupId,
    type: "secret_santa",
    people,
  });
  for (const who of [friend, other, guest]) {
    await api.call("PUT", `events/${santa}/rsvp`, who, { answer: "yes" });
  }
  const items = { first, second, third, removed, linked, spare, guests };
  const together = { pooled, moved, linked: linkedPool };
  return {
    owner,
    friend,
    other,
    guest,
    extraGuest,
    groupId,
    spareGroup,
    listId,
    linkList,
    spareList,
    items,
    together,
    party,
    ownParty,
    santa,
    // of a pool that exists only where the owner gets one
    poolId: randomUUID() as string,
    token,
    inviteId: invite.body.id,
    inviteToken: invite.body.token,
  };
}
type World = Awaited<ReturnType<typeof build>>;

/** Every kind of claim there is, on every item. */
async function claimEverything({ friend, other, guest, items }: World) {
  const claim = async (who: Person, itemId: string, values: Values = {}) => {
    const whole = { quantity: 1, showName: false, status: "reserved", ...values };
    const { status } = await api.call("PUT", `items/${itemId}/claim`, who, whole);
    expect(status).toBe(204);
  };
  await claim(friend, items.first, { showName: true });
  await claim(guest, items.first, { status: "bought" });
  await claim(other, items.second, { quantity: 2, status: "bought", showName: true });
  await claim(friend, items.third, { quantity: 2 });
  await claim(friend, items.removed);
  await claim(other, items.linked);
  await claim(friend, items.spare, { quantity: 2 });
  await claim(friend, items.guests);
}

/** Pools for the owner on wishes and for other things, in every group and state they can be. */
async function poolEverything(world: World) {
  const { owner, friend, other, guest, extraGuest, groupId, spareGroup, together } = world;
  const target = { minor: 100000, currency: "UAH" };
  const start = async (who: Person, values: Values) => {
    const { status, body } = await api.call("POST", "pools", who, {
      target,
      groupId: null,
      people: [who === friend ? other.id : friend.id],
      ...values,
    });
    expect(status).toBe(201);
    return body.id as string;
  };
  const inGroup = { groupId, people: [other.id, guest.id] };
  const forSomething = { recipientId: owner.id, title: "Квиток" };
  world.poolId = await start(friend, { itemId: together.pooled, ...inGroup });
  for (const who of [friend, other, guest]) {
    const pledge = await api.call("PUT", `pools/${world.poolId}/pledge`, who, {
      amountMinor: 20000,
    });
    expect(pledge.status).toBe(204);
  }
  await api.call("PUT", `pools/${world.poolId}/members/${other.id}/received`, friend, {
    received: true,
  });
  await start(other, { itemId: together.moved });
  await start(friend, { itemId: together.linked });
  await start(friend, { ...forSomething, ...inGroup });
  // the owner deletes this group later, and takes over the guest in this pool
  await start(friend, {
    ...forSomething,
    groupId: spareGroup,
    people: [other.id, extraGuest.id],
  });
  const bought = await start(other, { ...forSomething, groupId: spareGroup });
  await api.call("PATCH", `pools/${bought}`, other, { status: "bought" });
  const cancelled = await start(friend, forSomething);
  await api.call("PATCH", `pools/${cancelled}`, friend, { status: "cancelled" });
  for (const eventId of [world.party, world.ownParty]) {
    await start(friend, { ...forSomething, groupId, eventId });
  }
}

type Call = (world: World) => [path: string, body?: object];

/** What the owner asks, by route, in an order in which later calls still find their object. */
const routes: Record<string, Call[]> = {
  "GET /api/health": [() => ["health"]],
  "GET /api/health/db": [() => ["health/db"]],
  "GET /api/maintenance/cleanup": [() => ["maintenance/cleanup"]],
  "GET /api/me": [() => ["me"]],
  "PATCH /api/me": [() => ["me", { birthday: { day: 3, month: 1 } }]],
  "GET /api/me/gifts": [() => ["me/gifts"]],
  "GET /api/people": [() => ["people"]],
  "GET /api/people/:userId/wishlists": [
    ({ owner }) => [`people/${owner.id}/wishlists`],
    ({ friend }) => [`people/${friend.id}/wishlists`],
  ],
  "GET /api/groups": [() => ["groups"]],
  "POST /api/groups": [() => ["groups", { name: "Нова", emoji: "🌿" }]],
  "GET /api/groups/:id": [({ groupId }) => [`groups/${groupId}`]],
  "PATCH /api/groups/:id": [({ groupId }) => [`groups/${groupId}`, { name: "Родина" }]],
  "GET /api/groups/:id/invites": [({ groupId }) => [`groups/${groupId}/invites`]],
  "POST /api/groups/:id/invites": [({ groupId }) => [`groups/${groupId}/invites`, {}]],
  "POST /api/invites/preview": [({ inviteToken }) => ["invites/preview", { token: inviteToken }]],
  "POST /api/invites/accept": [({ inviteToken }) => ["invites/accept", { token: inviteToken }]],
  "DELETE /api/invites/:id": [({ inviteId }) => [`invites/${inviteId}`]],
  // refused before anything is sent, so the test stays on this machine
  "POST /api/link-preview": [() => ["link-preview", { url: "http://127.0.0.1/" }]],
  "GET /api/wishlists": [() => ["wishlists"]],
  "POST /api/wishlists": [() => ["wishlists", { title: "Новий", audience: everyone }]],
  "GET /api/wishlists/:id": [
    ({ listId }) => [`wishlists/${listId}`],
    ({ linkList }) => [`wishlists/${linkList}`],
  ],
  "POST /api/shared": [({ token }) => ["shared", { token }]],
  "PUT /api/items/:id/claim": [
    ...(["first", "second", "third", "removed", "linked"] as const).map(
      (name): Call =>
        ({ items }) => [
          `items/${items[name]}/claim`,
          { quantity: 1, showName: false, status: "reserved" },
        ],
    ),
    ({ items }) => [`items/${items.first}/claim`, { quantity: 0 }],
  ],
  "DELETE /api/items/:id/claim": [
    ({ items }) => [`items/${items.first}/claim`],
    ({ items }) => [`items/${items.removed}/claim`],
  ],
  "GET /api/items/:id/pool-invitees": [
    ({ together }) => [`items/${together.pooled}/pool-invitees`],
    ({ items }) => [`items/${items.first}/pool-invitees`],
  ],
  "GET /api/pools": [() => ["pools"]],
  "POST /api/pools": [
    ({ friend, other, groupId }) => [
      "pools",
      { recipientId: friend.id, title: "Їм", target: wish.price, groupId, people: [other.id] },
    ],
    ({ friend, together }) => [
      "pools",
      { itemId: together.pooled, target: wish.price, groupId: null, people: [friend.id] },
    ],
    ({ friend, items }) => [
      "pools",
      { itemId: items.first, target: wish.price, groupId: null, people: [friend.id] },
    ],
  ],
  "GET /api/pools/:id": [({ poolId }) => [`pools/${poolId}`]],
  "PATCH /api/pools/:id": [
    ({ poolId }) => [`pools/${poolId}`, { status: "cancelled" }],
    ({ poolId }) => [`pools/${poolId}`, { status: "gone" }],
  ],
  "POST /api/pools/:id/members": [
    ({ poolId, extraGuest }) => [`pools/${poolId}/members`, { people: [extraGuest.id] }],
  ],
  "PUT /api/pools/:id/pledge": [({ poolId }) => [`pools/${poolId}/pledge`, { amountMinor: 1 }]],
  "PUT /api/pools/:id/members/:userId/received": [
    ({ poolId, friend }) => [`pools/${poolId}/members/${friend.id}/received`, { received: true }],
  ],
  "DELETE /api/pools/:id/members/:userId": [
    ({ poolId, friend }) => [`pools/${poolId}/members/${friend.id}`],
    ({ poolId, owner }) => [`pools/${poolId}/members/${owner.id}`],
  ],
  "GET /api/events": [() => ["events"]],
  "POST /api/events": [
    ({ friend, groupId }) => [
      "events",
      {
        type: "occasion",
        title: "Їхнє свято",
        date: "2090-01-01",
        budget: null,
        groupId,
        honoreeId: friend.id,
        people: [],
      },
    ],
  ],
  "GET /api/events/:id": [
    ({ party }) => [`events/${party}`],
    ({ ownParty }) => [`events/${ownParty}`],
    ({ santa }) => [`events/${santa}`],
  ],
  "GET /api/events/:id/my-giftee": [({ party }) => [`events/${party}/my-giftee`]],
  "PATCH /api/events/:id": [
    ({ ownParty }) => [`events/${ownParty}`, { title: "Моє свято" }],
    ({ party }) => [`events/${party}`, { title: "Чуже" }],
  ],
  "PUT /api/events/:id/rsvp": [
    ({ santa }) => [`events/${santa}/rsvp`, { answer: "no" }],
    ({ party }) => [`events/${party}/rsvp`, { answer: "yes" }],
  ],
  "POST /api/events/:id/participants": [
    ({ ownParty, guest }) => [`events/${ownParty}/participants`, { people: [guest.id] }],
  ],
  "DELETE /api/events/:id/participants/:userId": [
    ({ ownParty, other }) => [`events/${ownParty}/participants/${other.id}`],
  ],
  "PUT /api/events/:id/exclusions": [
    ({ santa, owner }) => [
      `events/${santa}/exclusions`,
      { exclusions: [{ giverId: owner.id, receiverId: owner.id }] },
    ],
    ({ santa }) => [`events/${santa}/exclusions`, { exclusions: [] }],
  ],
  "POST /api/events/:id/draw": [({ santa }) => [`events/${santa}/draw`, { again: false }]],
  "DELETE /api/events/:id": [({ ownParty }) => [`events/${ownParty}`]],
  "PUT /api/wishlists/:id/item-order": [
    ({ listId, items, together }) => [
      `wishlists/${listId}/item-order`,
      {
        itemIds: [items.third, together.moved, items.second, together.pooled, items.first],
      },
    ],
  ],
  "POST /api/wishlists/:id/items": [({ listId }) => [`wishlists/${listId}/items`, wish]],
  "PATCH /api/items/:id": [
    ({ items }) => [`items/${items.third}`, { quantity: 1 }],
    ({ items }) => [`items/${items.first}`, { title: "Інша назва", note: "Синя" }],
    // a list that only link readers can open, so claims end; and a removed item
    ({ items, linkList }) => [`items/${items.second}`, { wishlistId: linkList }],
    ({ items }) => [`items/${items.removed}`, { quantity: 1 }],
    ({ together }) => [`items/${together.pooled}`, { title: "Нова назва", quantity: 3 }],
    ({ together, linkList }) => [`items/${together.moved}`, { wishlistId: linkList }],
  ],
  "DELETE /api/items/:id": [
    ({ items }) => [`items/${items.first}`],
    ({ items }) => [`items/${items.first}`],
    ({ together }) => [`items/${together.pooled}`],
  ],
  "GET /api/wishlists/:id/share-link": [
    ({ linkList }) => [`wishlists/${linkList}/share-link`],
    ({ listId }) => [`wishlists/${listId}/share-link`],
  ],
  "POST /api/wishlists/:id/share-link/reset": [
    ({ linkList }) => [`wishlists/${linkList}/share-link/reset`],
  ],
  "PATCH /api/wishlists/:id": [
    ({ listId }) => [`wishlists/${listId}`, { audience: { visibility: "private" } }],
    ({ listId, friend }) => [
      `wishlists/${listId}`,
      { audience: { visibility: "selected", people: [friend.id], groups: [] } },
    ],
  ],
  "DELETE /api/wishlists/:id": [({ spareList }) => [`wishlists/${spareList}`]],
  "PATCH /api/groups/:id/members/:userId": [
    ({ groupId, other }) => [`groups/${groupId}/members/${other.id}`, { role: "admin" }],
  ],
  "DELETE /api/groups/:id/members/:userId": [
    ({ groupId, friend }) => [`groups/${groupId}/members/${friend.id}`],
  ],
  "POST /api/groups/:id/transfer": [
    ({ groupId, other }) => [`groups/${groupId}/transfer`, { userId: other.id }],
  ],
  "POST /api/me/merge-guest": [
    ({ extraGuest }) => ["me/merge-guest", { guestToken: extraGuest.token }],
  ],
  "DELETE /api/groups/:id": [({ spareGroup }) => [`groups/${spareGroup}`]],
  "DELETE /api/me": [() => ["me"]],
};

/** Calls the owner is refused: an address of this machine, giving to themselves, a removed item, no link, a deleted account. */
const meantToFail =
  /maintenance|link-preview|items\/:id\/claim #|pool-invitees|POST .+pools #[12]$|pools\/:id|PATCH .+items\/:id #3$|DELETE .+items\/:id #1$|(PATCH|PUT) .+events\/:id(\/rsvp)? #1$|exclusions #0$|GET .+share-link #1|\/me #0, then/;

/** Runs every call as the owner. Reads are repeated after each change, so a trace it leaves shows. */
async function walk(world: World) {
  const { owner } = world;
  const said: Record<string, unknown> = {};
  const note = (name: string, answer: Answer) => {
    const { date: _date, etag: _etag, ...headers } = answer.headers;
    said[name] = { ...answer, headers };
  };
  for (const [route, calls] of Object.entries(routes)) {
    const [method = "", path = ""] = route.split(" ");
    for (const [index, call] of calls.entries()) {
      const [address, body] = call(world);
      const name = `${method} ${path} #${index}`;
      note(name, await api.call(method, address, owner, body));
      if (method === "GET") continue;
      for (const read of [
        "groups",
        "wishlists",
        `wishlists/${world.listId}`,
        "me/gifts",
        "people",
        "pools",
        "events",
        `events/${world.party}`,
        `events/${world.ownParty}`,
      ]) {
        note(`${name}, then ${read}`, await api.call("GET", read, owner));
      }
    }
  }
  return anonymous(said);
}

/** Ids, tokens and times differ between two worlds: each becomes the order it first appears in. */
function anonymous(said: unknown): Record<string, unknown> {
  const names = new Map<string, string>();
  const text = JSON.stringify(said).replace(
    /[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}|(?<=")[\w-]{43}(?=")|\d{4}-\d\d-\d\dT[\d:.]+Z/g,
    (value) => {
      if (!names.has(value)) names.set(value, `<${names.size}>`);
      return names.get(value) ?? "";
    },
  );
  return JSON.parse(text) as Record<string, unknown>;
}

describe("the surprise (FR-002, SC-002)", () => {
  it("has a call for every route of the API", () => {
    const { router } = api.app.getHttpAdapter().getInstance() as {
      router: { stack: { route?: { path: string; methods: Record<string, boolean> } }[] };
    };
    // the middleware for every address is a route of its own there
    const named = router.stack.flatMap(({ route }) =>
      route && route.path !== "/api" ? route : [],
    );
    const existing = named.flatMap(({ path, methods }) =>
      Object.keys(methods).map((method) => `${method.toUpperCase()} ${path}`),
    );

    expect(existing.length).toBeGreaterThan(30);
    expect(Object.keys(routes).toSorted()).toEqual([...new Set(existing)].toSorted());
  });

  it("answers the owner of claimed and pooled wishes exactly as the owner of free ones", async () => {
    const [free, claimed] = [await build(), await build()];
    await claimEverything(claimed);
    await poolEverything(claimed);
    for (const { owner, items } of [free, claimed]) {
      await api.call("DELETE", `items/${items.removed}`, owner);
    }

    const expected = await walk(free);
    const answers = await walk(claimed);

    const { count } = (await api.sql`select count(*)::int as count from claims`)[0] ?? {};
    expect(count).toBeGreaterThan(0);
    // whatever was for the owner ended with their account, and nobody is left in it by mistake
    const pools = await api.sql`select status from gift_pools
      where recipient_id = ${claimed.owner.id}`;
    expect(pools.length).toBeGreaterThan(3);
    expect(pools.filter(({ status }) => status === "open")).toEqual([]);
    for (const [name, answer] of Object.entries(answers)) {
      expect(answer, name).toEqual(expected[name]);
    }
    // the calls themselves worked, so equal answers are not two equal refusals
    const refused = Object.entries(expected)
      .filter(([name, answer]) => (answer as Answer).status >= 400 && !meantToFail.test(name))
      .map(([name]) => name);
    expect(refused).toEqual([]);
  }, 60_000);

  it("shows a group to everyone in it with the same photos, whatever is taken (#22)", async () => {
    const covers = async ({ owner, friend, other, guest, groupId }: World) => {
      const seen = [];
      for (const who of [owner, friend, other, guest]) {
        const { body } = await api.call("GET", "groups", who);
        seen.push(body.find(({ id }: { id: string }) => id === groupId).covers);
      }
      return seen;
    };
    const [free, claimed] = [await build(), await build()];
    const before = await covers(claimed);
    // the owner's are not shown to themselves, only a friend's
    expect(before.map((urls) => urls.length)).toEqual([1, 3, 3, 3]);

    await claimEverything(claimed);
    await poolEverything(claimed);
    expect(await covers(claimed)).toEqual(before);

    // a given wish stays for its givers when its owner takes it off the list, its photo does not
    for (const { owner, items, together } of [free, claimed]) {
      for (const itemId of [items.linked, together.linked, together.moved]) {
        expect((await api.call("DELETE", `items/${itemId}`, owner)).status).toBe(204);
      }
    }
    const after = await covers(claimed);
    expect(after).toEqual(await covers(free));
    expect(after).not.toEqual(before);
  });

  it("answers a reader outside a pool alike, whoever joins, pledges or leaves (US5.4, #23)", async () => {
    const world = await build();
    const { owner, friend, other, guest, groupId, listId, party, together } = world;
    const aunt = await api.person("Тітка");
    await join(groupId, aunt);
    const start = await api.call("POST", "pools", friend, {
      itemId: together.pooled,
      target: wish.price,
      groupId,
      eventId: party,
      people: [other.id],
    });
    expect(start.status).toBe(201);
    const pool = `pools/${start.body.id}`;
    const outside = async () => {
      const answers = [];
      for (const who of [aunt, guest, owner]) {
        for (const path of [`wishlists/${listId}`, "pools", "groups", "me/gifts", pool]) {
          const { status, headers, body } = await api.call("GET", path, who);
          answers.push({ status, headers: { ...headers, date: "" }, body });
        }
      }
      return answers;
    };
    expect(JSON.stringify(await outside())).toContain('"pool":{"mine":null}');

    const extra = await api.person("Сусід");
    await join(groupId, extra);
    const steps: [string, string, Person, object?][] = [
      ["POST", `${pool}/members`, friend, { people: [extra.id] }],
      ["PUT", `${pool}/pledge`, extra, { amountMinor: 20000 }],
      ["PUT", `${pool}/members/${extra.id}/received`, friend, { received: true }],
      ["DELETE", `${pool}/members/${friend.id}`, friend],
    ];
    const before = await outside();
    for (const [method, path, who, body] of steps) {
      const { status } = await api.call(method, path, who, body);
      expect(status, path).toBeLessThan(300);
      expect(await outside(), path).toEqual(before);
    }
  });

  it("keeps every byte of the owner’s reads, the ETag too, before and after claims and pools", async () => {
    const world = await build();
    const reads = Object.entries(routes).flatMap(([route, calls]) =>
      route.startsWith("GET ") ? calls : [],
    );
    const all = async () => {
      const answers = [];
      for (const call of reads) {
        const { status, headers, body } = await api.call("GET", call(world)[0], world.owner);
        answers.push({ status, headers: { ...headers, date: "" }, body });
      }
      return answers;
    };
    const before = await all();

    await claimEverything(world);
    await poolEverything(world);
    expect(await all()).toEqual(before);
    for (const who of [world.friend, world.other, world.guest]) {
      for (const itemId of Object.values(world.items)) {
        await api.call("DELETE", `items/${itemId}/claim`, who);
      }
    }
    expect(await all()).toEqual(before);
  });
});
