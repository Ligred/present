import { randomUUID } from "node:crypto";
import {
  giftSchema,
  poolInviteeSchema,
  poolSchema,
  poolSummarySchema,
  wishlistSchema,
  type ReaderWishlist,
} from "@present/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { startApi, type Person } from "./api-app.js";

// US5, FR-003, FR-008, FR-015, FR-022, FR-024 and T040, one test for each criterion, on the
// cases that pools.test does not have.

let api: Awaited<ReturnType<typeof startApi>>;

beforeAll(async () => {
  api = await startApi();
}, 60_000);
afterAll(() => api?.stop());

const everyone = { visibility: "connections" };
const byLink = { visibility: "link" };
const onlyMe = { visibility: "private" };
const chosen = (people: Person[], groups: string[] = []) => ({
  visibility: "selected",
  people: ids(...people),
  groups,
});
const target = { minor: 300000, currency: "UAH" };
const ids = (...people: Person[]) => people.map((person) => person.id);

const join = (groupId: string, { id }: Person) => api.sql`
  insert into group_members (group_id, user_id, role) values (${groupId}, ${id}, 'member')`;

/** Any call, which must be answered with this status. */
async function ask(status: number, method: string, path: string, who?: Person, body?: unknown) {
  const answer = await api.call(method, path, who, body);
  expect(answer.status, `${method} ${path}: ${JSON.stringify(answer.body)}`).toBe(status);
  return answer.body;
}
const made = async (who: Person, path: string, body: object) =>
  (await ask(201, "POST", path, who, body)).id as string;

async function group(owner: Person, ...members: Person[]) {
  const id = await made(owner, "groups", { name: "Сім’я", emoji: "🏠" });
  for (const member of members) await join(id, member);
  return id;
}
const list = (owner: Person, audience: object = everyone) =>
  made(owner, "wishlists", { title: "Мої бажання", audience });
const wish = (owner: Person, listId: string, values: object = {}) =>
  made(owner, `wishlists/${listId}/items`, { title: "Камера", ...values });
/** Opens a list by its link, as everyone who got it would. */
async function open(owner: Person, listId: string, ...readers: Person[]) {
  const { token } = await ask(200, "GET", `wishlists/${listId}/share-link`, owner);
  for (const who of readers) await api.call("POST", "shared", who, { token });
}

async function people<Name extends string>(...names: Name[]) {
  const all: Partial<Record<Name, Person>> = {};
  for (const name of names) all[name] = await api.person(name, { guest: name.startsWith("guest") });
  return all as Record<Name, Person>;
}

const start = (who: Person, values: object) =>
  api.call("POST", "pools", who, { target, groupId: null, ...values });
async function started(who: Person, values: object) {
  const { status, body } = await start(who, values);
  expect(status, JSON.stringify(body)).toBe(201);
  return poolSchema.parse(body).id;
}
const read = async (who: Person, poolId: string) =>
  poolSchema.parse(await ask(200, "GET", `pools/${poolId}`, who));
const hidden = (who: Person, poolId: string) => ask(404, "GET", `pools/${poolId}`, who);
const mine = async (who: Person) =>
  poolSummarySchema.array().parse(await ask(200, "GET", "pools", who));
const pledged = (who: Person, poolId: string, amountMinor: number | null) =>
  ask(204, "PUT", `pools/${poolId}/pledge`, who, { amountMinor });
const received = (who: Person, poolId: string, from: Person, value = true) =>
  ask(204, "PUT", `pools/${poolId}/members/${from.id}/received`, who, { received: value });
const invited = (who: Person, poolId: string, ...guests: Person[]) =>
  ask(201, "POST", `pools/${poolId}/members`, who, { people: ids(...guests) });
const become = (who: Person, poolId: string, status: string) =>
  ask(200, "PATCH", `pools/${poolId}`, who, { status });
const out = (by: Person, poolId: string, who = by) =>
  ask(204, "DELETE", `pools/${poolId}/members/${who.id}`, by);
const expel = (by: Person, groupId: string, who = by) =>
  ask(204, "DELETE", `groups/${groupId}/members/${who.id}`, by);
const merge = (into: Person, guest: Person) =>
  ask(204, "POST", "me/merge-guest", into, { guestToken: guest.token });
const claim = (who: Person, itemId: string, status = "reserved") =>
  api.call("PUT", `items/${itemId}/claim`, who, { quantity: 1, showName: false, status });
const seen = async (who: Person, listId: string) =>
  (wishlistSchema.parse(await ask(200, "GET", `wishlists/${listId}`, who)) as ReaderWishlist)
    .items[0];
const statusOf = async (poolId: string) =>
  (await api.sql`select status from gift_pools where id = ${poolId}`)[0]?.status as string;

/** Everyone in the pool as one of them sees it, by name. */
async function shares(who: Person, poolId: string): Promise<Record<string, unknown>> {
  const { members, pledgedMinor } = await read(who, poolId);
  return {
    total: pledgedMinor,
    ...Object.fromEntries(
      members.map(({ displayName, pledgeMinor, received: got, left }) => [
        displayName,
        [pledgeMinor, ...(got ? ["received"] : []), ...(left ? ["left"] : [])],
      ]),
    ),
  };
}

/** A recipient with a wish, and three friends of one group who can read it. */
async function family(audience: object = everyone, values: object = {}) {
  const all = await people("host", "olya", "taras", "andrii", "ira");
  const { host, olya, taras, andrii, ira } = all;
  const groupId = await group(host, olya, taras, andrii, ira);
  const listId = await list(olya, audience);
  return { ...all, groupId, listId, itemId: await wish(olya, listId, values) };
}

describe("US5.1: who starts a pool, and with whom", () => {
  it("only a connection of the recipient starts one: reading the wish by its link is not enough", async () => {
    const { olya, taras, listId, itemId } = await family(byLink);
    const { stranger, friend } = await people("stranger", "friend");
    await group(stranger, friend, taras);
    await open(olya, listId, stranger, friend, taras);
    expect((await seen(stranger, listId))?.pool).toBeNull();

    expect((await start(stranger, { itemId, people: ids(friend) })).status).toBe(400);
    // while the friend of the recipient may ask someone who only has the link
    const poolId = await started(taras, { itemId, people: ids(friend) });
    expect((await read(friend, poolId)).wish).toMatchObject({ state: "listed", itemId });
  });

  it.each(["chosen people", "a chosen group", "everyone", "the link"] as const)(
    "tells the organizer whom they can ask, and takes exactly those: %s",
    async (audience) => {
      const { host, olya, taras, andrii, ira, groupId, listId, itemId } = await family();
      const { workmate, guest1 } = await people("workmate", "guest1");
      await join(groupId, guest1);
      await group(taras, workmate);
      const small = await group(host, olya, ira, taras);
      const audiences = {
        "chosen people": chosen([taras, andrii, guest1]),
        "a chosen group": chosen([], [small]),
        everyone,
        "the link": byLink,
      };
      await ask(200, "PATCH", `wishlists/${listId}`, olya, { audience: audiences[audience] });
      if (audience === "the link") await open(olya, listId, taras, workmate, guest1);

      const offered = poolInviteeSchema
        .array()
        .parse(await ask(200, "GET", `items/${itemId}/pool-invitees`, taras));
      const names = offered.map((each) => each.displayName).toSorted();
      expect(names).toEqual(
        {
          "chosen people": ["andrii", "guest1"],
          "a chosen group": ["host", "ira"],
          everyone: ["andrii", "guest1", "host", "ira"],
          "the link": ["guest1", "workmate"],
        }[audience],
      );

      const everybody = [host, andrii, ira, workmate, guest1];
      const pairs = everybody.flatMap((who) => [
        { who, bound: null, fits: who !== guest1 },
        { who, bound: groupId, fits: who !== workmate },
      ]);
      for (const { who, bound, fits } of pairs) {
        const readable = offered.some((each) => each.userId === who.id);
        const answer = await start(taras, { itemId, groupId: bound, people: ids(who) });
        expect(answer.status, `${audience}, ${bound}`).toBe(readable && fits ? 201 : 400);
        if (answer.status === 201) await become(taras, answer.body.id, "cancelled");
      }
    },
  );

  it("names a recipient who is a connection for something else, and only connections for it", async () => {
    const { olya, taras, andrii } = await family();
    const { stranger, workmate } = await people("stranger", "workmate");
    await group(taras, workmate);
    const free = { title: "Квиток", people: ids(andrii) };
    expect((await start(taras, { ...free, recipientId: stranger.id })).status).toBe(400);
    // whom the organizer knows does not have to know the recipient
    const poolId = await started(taras, {
      ...free,
      recipientId: olya.id,
      people: ids(andrii, workmate),
    });
    expect(await read(workmate, poolId)).toMatchObject({
      title: "Квиток",
      wish: null,
      recipient: { userId: olya.id },
    });
  });
});

describe("US5.2: pledges, for participants only", () => {
  it("shows each participant the same pledges, total and target, past the target too", async () => {
    const { olya, taras, andrii, ira, groupId } = await family();
    const { guest1 } = await people("guest1");
    await join(groupId, guest1);
    const poolId = await started(taras, {
      recipientId: olya.id,
      title: "Квиток",
      groupId,
      people: ids(andrii, ira, guest1),
    });
    await pledged(andrii, poolId, 200000);
    await pledged(guest1, poolId, 150000);

    for (const who of [taras, andrii, ira, guest1]) {
      expect(await shares(who, poolId)).toEqual({
        total: 350000,
        taras: [null],
        andrii: [200000],
        ira: [null],
        guest1: [150000],
      });
      expect((await read(who, poolId)).target).toEqual(target);
    }
  });

  it("keeps an amount that the organizer has until they take the mark back", async () => {
    const { taras, andrii, itemId } = await family();
    const poolId = await started(taras, { itemId, people: ids(andrii) });
    await pledged(andrii, poolId, 500);
    await received(taras, poolId, andrii);
    // also twice, and also once the pool was bought and opened again
    await received(taras, poolId, andrii);
    await become(taras, poolId, "bought");
    await become(taras, poolId, "open");
    for (const amountMinor of [1, 501, null]) {
      const path = `pools/${poolId}/pledge`;
      expect((await ask(409, "PUT", path, andrii, { amountMinor })).code).toBe("PLEDGE_RECEIVED");
    }
    expect((await shares(andrii, poolId)).andrii).toEqual([500, "received"]);
    await received(taras, poolId, andrii, false);
    await pledged(andrii, poolId, 501);
  });
});

describe("FR-003: the recipient", () => {
  /** A guest, who may later become a full account, reads and searches everywhere they can. */
  it("finds nothing about it anywhere, also as a guest and after they get an account", async () => {
    const { host, taras, andrii } = await people("host", "taras", "andrii");
    const { guest1: recipient } = await people("guest1");
    const groupId = await group(host, recipient, taras, andrii);
    const listId = await list(recipient);
    const itemId = await wish(recipient, listId);
    const everywhere = async (who: Person) => {
      const answers = [];
      for (const path of [
        "me",
        "me/gifts",
        "people",
        "pools",
        "groups",
        `groups/${groupId}`,
        "wishlists",
        `wishlists/${listId}`,
        `people/${who.id}/wishlists`,
        `people/${taras.id}/wishlists`,
      ]) {
        answers.push(await ask(200, "GET", path, who));
      }
      return JSON.stringify(answers);
    };
    const before = await everywhere(recipient);

    const pools = [
      await started(taras, { itemId, groupId, people: ids(andrii) }),
      await started(andrii, { recipientId: recipient.id, title: "Квиток", people: ids(host) }),
    ];
    await pledged(andrii, pools[0] ?? "", 500);
    await become(andrii, pools[1] ?? "", "bought");

    expect(await everywhere(recipient)).toBe(before);
    for (const poolId of pools) await hidden(recipient, poolId);
    const full = await api.upgraded(recipient);
    expect(await everywhere(full)).toBe(before.replaceAll('"isGuest":true', '"isGuest":false'));
    for (const poolId of pools) await hidden(full, poolId);
    // while those who give still have both
    expect(await mine(andrii)).toHaveLength(2);
  });
});

describe("US5.3: what the organizer sets, and who is out", () => {
  it("shows received, bought and cancelled to every participant", async () => {
    const { taras, andrii, ira, itemId } = await family();
    const poolId = await started(taras, { itemId, people: ids(andrii, ira) });
    await pledged(andrii, poolId, 500);
    await received(taras, poolId, andrii);
    for (const status of ["bought", "open", "bought", "cancelled"]) {
      await become(taras, poolId, status);
      for (const who of [taras, andrii, ira]) {
        expect((await read(who, poolId)).status).toBe(status);
        expect((await mine(who))[0]?.status).toBe(status);
        expect((await shares(who, poolId)).andrii).toEqual([500, "received"]);
      }
    }
    await ask(409, "PATCH", `pools/${poolId}`, taras, { status: "open" });
  });

  it("marks a removed member as left: the pledge leaves the total and only the organizer sees it", async () => {
    const { host, taras, andrii, ira, groupId, itemId } = await family();
    const poolId = await started(taras, { itemId, groupId, people: ids(andrii, ira) });
    await pledged(andrii, poolId, 500);
    await pledged(ira, poolId, 20);
    await received(taras, poolId, andrii);
    await expel(host, groupId, andrii);

    await hidden(andrii, poolId);
    expect(await mine(andrii)).toEqual([]);
    expect(await shares(taras, poolId)).toEqual({
      total: 20,
      taras: [null],
      andrii: [500, "received", "left"],
      ira: [20],
    });
    expect(await shares(ira, poolId)).toMatchObject({ total: 20, andrii: [null, "left"] });
    // whoever takes the pool over is the one who sees it then
    await out(taras, poolId);
    expect(await shares(ira, poolId)).toMatchObject({ andrii: [500, "received", "left"] });
  });

  it("asks someone back without the old pledge, or with it when the organizer has the money", async () => {
    const { host, taras, andrii, ira, groupId, itemId } = await family();
    const poolId = await started(taras, { itemId, people: ids(andrii, ira) });
    for (const who of [andrii, ira]) await pledged(who, poolId, 500);
    await received(taras, poolId, ira);
    for (const who of [andrii, ira]) {
      await expel(host, groupId, who);
      await join(groupId, who);
      await hidden(who, poolId);
    }
    await invited(taras, poolId, andrii, ira);
    expect(await shares(andrii, poolId)).toEqual({
      total: 500,
      taras: [null],
      andrii: [null],
      ira: [500, "received"],
    });
  });

  it("lets the organizer note money of someone who is out, also when it is over", async () => {
    const { taras, andrii, itemId } = await family();
    const poolId = await started(taras, { itemId, people: ids(andrii) });
    await pledged(andrii, poolId, 500);
    await out(taras, poolId, andrii);
    await received(taras, poolId, andrii);
    await become(taras, poolId, "cancelled");
    // given back
    await received(taras, poolId, andrii, false);
    expect((await shares(taras, poolId)).andrii).toEqual([500, "left"]);
  });
});

describe("US5.4, FR-024: a pool takes the whole wish", () => {
  it("cannot start while anyone claims any of it, bought or on a list closed to them", async () => {
    const { olya, taras, andrii, ira, itemId, listId } = await family(everyone, { quantity: 9 });
    expect((await claim(ira, itemId, "bought")).status).toBe(204);
    const begin = () => start(taras, { itemId, people: ids(andrii) });
    expect(await begin()).toMatchObject({ status: 409, body: { code: "ITEM_ALREADY_CLAIMED" } });
    await ask(200, "PATCH", `wishlists/${listId}`, olya, { audience: chosen([taras, andrii]) });
    expect(giftSchema.array().parse(await ask(200, "GET", "me/gifts", ira))).toHaveLength(1);
    expect((await begin()).status).toBe(409);
    await ask(204, "DELETE", `items/${itemId}/claim`, ira);
    expect((await begin()).status).toBe(201);
  });

  it("only cancelling frees it: not buying, not everyone leaving their money, not a removed member", async () => {
    const { host, taras, andrii, ira, itemId, listId } = await family(everyone, { quantity: 3 });
    const poolId = await started(taras, { itemId, people: ids(andrii) });
    const isTaken = async () => {
      expect(await seen(ira, listId)).toMatchObject({ left: 0, mine: null, pool: { mine: null } });
      expect(await claim(ira, itemId)).toMatchObject({
        status: 409,
        body: { code: "ITEM_IN_POOL" },
      });
      expect((await start(host, { itemId, people: ids(ira) })).body.code).toBe("ITEM_IN_POOL");
    };
    await isTaken();
    await pledged(andrii, poolId, 5);
    await pledged(andrii, poolId, null);
    await out(taras, poolId, andrii);
    await isTaken();
    await become(taras, poolId, "bought");
    await isTaken();
    await become(taras, poolId, "cancelled");
    expect(await seen(ira, listId)).toMatchObject({ left: 3, pool: null });
    expect((await claim(ira, itemId)).status).toBe(204);
  });
});

describe("FR-022: a wish that its owner removes", () => {
  it.each(["wish", "list"])(
    "stays with the pool when the %s goes, until it is bought",
    async (what) => {
      const { host, olya, taras, andrii, ira, groupId, listId, itemId } = await family();
      const poolId = await started(taras, { itemId, people: ids(andrii, ira) });
      await pledged(andrii, poolId, 500);
      const path = what === "wish" ? `items/${itemId}` : `wishlists/${listId}`;
      await ask(204, "DELETE", path, olya);

      await pledged(ira, poolId, 20);
      await received(taras, poolId, andrii);
      expect(await read(ira, poolId)).toMatchObject({
        title: "Камера",
        status: "open",
        pledgedMinor: 520,
        wish: { state: "removed" },
        imageUrl: null,
      });
      // it closed to nobody, so losing the group later takes nobody out either
      await expel(host, groupId, andrii);
      expect(await read(andrii, poolId)).toMatchObject({ pledgedMinor: 520 });
      await become(taras, poolId, "bought");
    },
  );
});

describe("FR-008: an organizer who is out", () => {
  type World = Awaited<ReturnType<typeof family>> & { poolId: string };
  const ways: Record<string, (world: World) => Promise<unknown>> = {
    "leaves the pool": ({ taras, poolId }) => out(taras, poolId),
    "leaves the group": ({ taras, groupId }) => expel(taras, groupId),
    "is removed from the group": ({ host, taras, groupId }) => expel(host, groupId, taras),
    "deletes their account": ({ taras }) => ask(204, "DELETE", "me", taras),
  };

  it.each(Object.keys(ways))(
    "who %s hands it to the longest-standing active member, guests skipped",
    async (way) => {
      const world = await family();
      const { host, taras, andrii, ira, groupId, itemId } = world;
      const { guest1 } = await people("guest1");
      await join(groupId, guest1);
      const poolId = await started(taras, { itemId, groupId, people: ids(guest1) });
      for (const who of [andrii, host, ira]) await invited(taras, poolId, who);
      // the first of them left, and is the newest now that they are back
      await out(andrii, poolId);
      await invited(taras, poolId, andrii);
      await pledged(guest1, poolId, 5);

      await ways[way]?.({ ...world, poolId });

      for (const who of [host, andrii, ira, guest1]) {
        expect(await read(who, poolId)).toMatchObject({
          status: "open",
          organizer: { userId: host.id },
          pledgedMinor: 5,
        });
      }
      expect((await mine(host))[0]?.organizing).toBe(true);
      // and they can do what an organizer does
      await received(host, poolId, guest1);
      await become(host, poolId, "bought");
    },
  );

  it.each(["leaves the pool", "is removed from the group", "deletes their account"])(
    "who %s with only guests beside them cancels it and frees the wish",
    async (way) => {
      const world = await family();
      const { taras, ira, groupId, listId, itemId } = world;
      const { guest1 } = await people("guest1");
      await join(groupId, guest1);
      const poolId = await started(taras, { itemId, groupId, people: ids(guest1) });
      await ways[way]?.({ ...world, poolId });
      expect(await read(guest1, poolId)).toMatchObject({ status: "cancelled", organizer: null });
      expect((await seen(ira, listId))?.pool).toBeNull();
    },
  );

  it("passes a bought pool on, and it stays bought", async () => {
    const { host, taras, andrii, ira, groupId, listId, itemId } = await family();
    const poolId = await started(taras, { itemId, people: ids(andrii) });
    await become(taras, poolId, "bought");
    await expel(host, groupId, taras);
    expect(await read(andrii, poolId)).toMatchObject({
      status: "bought",
      organizer: { userId: andrii.id },
    });
    expect((await seen(ira, listId))?.pool).toEqual({ mine: null });
    // the new organizer can take it back like the old one
    await become(andrii, poolId, "open");
  });

  it("counts a reset link and a narrower audience as losing access", async () => {
    const { olya, taras, andrii, ira, listId, itemId } = await family(byLink);
    await open(olya, listId, taras, andrii, ira);
    const first = await started(taras, { itemId, people: ids(andrii, ira) });
    await api.call("POST", `wishlists/${listId}/share-link/reset`, olya);
    for (const who of [taras, andrii, ira]) await hidden(who, first);
    expect(await statusOf(first)).toBe("cancelled");

    await ask(200, "PATCH", `wishlists/${listId}`, olya, { audience: everyone });
    await hidden(taras, first);
    const second = await started(taras, { itemId, people: ids(andrii, ira) });
    await ask(200, "PATCH", `wishlists/${listId}`, olya, { audience: chosen([ira]) });
    expect(await read(ira, second)).toMatchObject({
      status: "open",
      organizer: { userId: ira.id },
    });
    for (const who of [taras, andrii]) await hidden(who, second);
  });

  it("is cancelled by a recipient who deletes their account, unless it was bought", async () => {
    const { olya, taras, andrii } = await family();
    const named = { recipientId: olya.id, title: "Квиток", people: ids(andrii) };
    const [opened, bought] = [await started(taras, named), await started(taras, named)];
    await become(taras, bought, "bought");
    await ask(204, "DELETE", "me", olya);
    expect(await statusOf(opened)).toBe("cancelled");
    expect(await statusOf(bought)).toBe("bought");
  });

  /** FR-008: that recipient cancels an open pool, so none can be open for them later either. */
  it("cannot be opened again for a recipient who is gone", async () => {
    const { olya, taras, andrii } = await family();
    const poolId = await started(taras, {
      recipientId: olya.id,
      title: "Квиток",
      people: ids(andrii),
    });
    await become(taras, poolId, "bought");
    await ask(204, "DELETE", "me", olya);

    await api.call("PATCH", `pools/${poolId}`, taras, { status: "open" });

    expect(await statusOf(poolId)).not.toBe("open");
  });
});

describe("T040: deleting a group", () => {
  it("ends every pool in it, whoever could still read the wish, and leaves the others alone", async () => {
    const { host, olya, taras, andrii, itemId, groupId, listId } = await family();
    // the same people, connected twice
    await group(olya, taras, andrii);
    const bound = await started(taras, { itemId, groupId, people: ids(andrii) });
    const free = await started(taras, {
      recipientId: olya.id,
      title: "Квиток",
      people: ids(andrii),
    });
    await pledged(andrii, free, 7);

    await ask(204, "DELETE", `groups/${groupId}`, host);

    for (const who of [taras, andrii]) {
      await hidden(who, bound);
      expect((await mine(who)).map((pool) => pool.id)).toEqual([free]);
      expect(await read(who, free)).toMatchObject({ status: "open", pledgedMinor: 7 });
    }
    expect(await statusOf(bound)).toBe("cancelled");
    expect((await seen(taras, listId))?.pool).toBeNull();
  });

  it("happens too when its owner deletes their account and nobody can take it", async () => {
    const { host, taras } = await people("host", "taras");
    const { guest1 } = await people("guest1");
    const groupId = await group(host, guest1);
    await group(taras, host);
    // the last registered person beside the owner starts a pool and leaves the group's life
    await join(groupId, taras);
    const poolId = await started(taras, {
      recipientId: host.id,
      title: "Квиток",
      groupId,
      people: ids(guest1),
    });
    await become(taras, poolId, "bought");
    await expel(taras, groupId);
    expect(await read(guest1, poolId)).toMatchObject({ status: "bought", organizer: null });

    await ask(204, "DELETE", "me", host);

    const [pool] = await api.sql`select group_id, status from gift_pools where id = ${poolId}`;
    expect(pool).toEqual({ group_id: null, status: "bought" });
    const active = await api.sql`select 1 from pool_members
      where pool_id = ${poolId} and left_at is null`;
    expect(active).toHaveLength(0);
  });
});

describe("FR-015: guests", () => {
  it("are in a pool only through its group: who loses the group loses the pool", async () => {
    const { host, olya, taras, andrii, itemId, groupId } = await family();
    const { guest1 } = await people("guest1");
    await join(groupId, guest1);
    // they still read the wish through another group
    await group(olya, guest1, taras);
    const poolId = await started(taras, { itemId, groupId, people: ids(guest1, andrii) });
    await pledged(guest1, poolId, 500);
    await expel(host, groupId, guest1);
    await hidden(guest1, poolId);
    expect(await shares(taras, poolId)).toMatchObject({ total: 0, guest1: [500, "left"] });
    const again = { people: ids(guest1) };
    await ask(400, "POST", `pools/${poolId}/members`, taras, again);
    await join(groupId, guest1);
    await ask(201, "POST", `pools/${poolId}/members`, taras, again);
  });

  it("cannot be asked into a pool without a group, or into one of another group", async () => {
    const { olya, taras, andrii, groupId } = await family();
    const { guest1 } = await people("guest1");
    await join(groupId, guest1);
    const other = await group(olya, taras, andrii);
    for (const bound of [null, other]) {
      const poolId = await started(taras, {
        recipientId: olya.id,
        title: "Квиток",
        groupId: bound,
        people: ids(andrii),
      });
      await ask(400, "POST", `pools/${poolId}/members`, taras, { people: ids(guest1) });
      await hidden(guest1, poolId);
    }
  });

  it("do everything a member does, and nothing that an organizer does", async () => {
    const { olya, taras, andrii, groupId } = await family();
    const { guest1 } = await people("guest1");
    await join(groupId, guest1);
    const poolId = await started(taras, {
      recipientId: olya.id,
      title: "Квиток",
      groupId,
      people: ids(guest1, andrii),
    });
    await pledged(guest1, poolId, 5);
    await pledged(guest1, poolId, null);
    const path = `pools/${poolId}`;
    await ask(403, "PATCH", path, guest1, { targetMinor: 1 });
    await ask(403, "PATCH", path, guest1, { status: "cancelled" });
    await ask(403, "POST", `${path}/members`, guest1, { people: ids(andrii) });
    await ask(403, "DELETE", `${path}/members/${andrii.id}`, guest1);
    await ask(403, "PUT", `${path}/members/${andrii.id}/received`, guest1, { received: false });
    // with an account they can be the one who takes it over
    const full = await api.upgraded(guest1);
    await out(andrii, poolId);
    await out(taras, poolId);
    expect(await read(full, poolId)).toMatchObject({ organizer: { userId: full.id } });
  });
});

describe("T040, US8.6, FR-012: accounts that end", () => {
  /** A guest and an account in one pool of their group. */
  async function twice() {
    const { olya, taras, andrii, groupId } = await family();
    const { guest1 } = await people("guest1");
    await join(groupId, guest1);
    const poolId = await started(taras, {
      recipientId: olya.id,
      title: "Квиток",
      groupId,
      people: ids(guest1, andrii),
    });
    return { taras, andrii, guest1, poolId };
  }

  it("moves a guest’s pledge with the mark that it was received", async () => {
    const { taras, andrii, guest1, poolId } = await twice();
    await pledged(guest1, poolId, 700);
    await received(taras, poolId, guest1);
    await merge(andrii, guest1);
    expect(await shares(andrii, poolId)).toEqual({
      total: 700,
      taras: [null],
      andrii: [700, "received"],
    });
  });

  it("keeps the account’s own pledge when both have one", async () => {
    const { taras, andrii, guest1, poolId } = await twice();
    await pledged(guest1, poolId, 700);
    await pledged(andrii, poolId, 300);
    await received(taras, poolId, andrii);
    await merge(andrii, guest1);
    expect(await shares(taras, poolId)).toEqual({
      total: 300,
      taras: [null],
      andrii: [300, "received"],
    });
  });

  /** US5.2: an amount that the organizer has is not changed until they take the mark back. */
  it.each([null, 700])(
    "does not lose money that the account gave before it was out, with a guest who pledged %s",
    async (amount) => {
      const { taras, andrii, guest1, poolId } = await twice();
      await pledged(andrii, poolId, 300);
      await received(taras, poolId, andrii);
      await out(andrii, poolId);
      await pledged(guest1, poolId, amount);
      await merge(andrii, guest1);
      expect((await shares(taras, poolId)).andrii).toEqual(
        expect.arrayContaining([300, "received"]),
      );
    },
  );

  it("does not lose money that the guest gave before they were out", async () => {
    const { taras, andrii, guest1, poolId } = await twice();
    await pledged(guest1, poolId, 700);
    await received(taras, poolId, guest1);
    await out(taras, poolId, guest1);
    await merge(andrii, guest1);
    expect((await shares(taras, poolId)).andrii).toEqual(expect.arrayContaining([700, "received"]));
  });

  it("deletes the pledges of a deleted account, wherever they are", async () => {
    const { taras, andrii, poolId } = await twice();
    await pledged(andrii, poolId, 300);
    await out(andrii, poolId);
    await ask(204, "DELETE", "me", andrii);
    expect(await shares(taras, poolId)).toEqual({ total: 0, taras: [null], guest1: [null] });
    const rows = await api.sql`select 1 from pool_members where user_id = ${andrii.id}`;
    expect(rows).toHaveLength(0);
  });
});

describe("T040: the recipient is who owns the list, and never in the pool", () => {
  it("holds when the wish moves between lists, and ends only for who cannot follow it", async () => {
    const { olya, taras, andrii, ira, listId, itemId } = await family();
    const poolId = await started(taras, { itemId, people: ids(andrii, ira) });
    await pledged(andrii, poolId, 500);
    await pledged(ira, poolId, 20);
    const other = await list(olya, chosen([andrii, ira]));
    await ask(200, "PATCH", `items/${itemId}`, olya, { wishlistId: other, title: "Для двох" });

    await hidden(taras, poolId);
    expect(await read(ira, poolId)).toMatchObject({
      title: "Для двох",
      recipient: { userId: olya.id },
      pledgedMinor: 520,
      wish: { state: "listed", listId: other },
    });
    expect((await seen(andrii, other))?.pool?.mine).toMatchObject({ id: poolId });
    expect((await read(taras, await poolOf(taras, olya, andrii))).wish).toBeNull();
    await ask(200, "PATCH", `items/${itemId}`, olya, { wishlistId: await list(olya, onlyMe) });
    expect(await statusOf(poolId)).toBe("cancelled");
    await ask(200, "PATCH", `items/${itemId}`, olya, { wishlistId: listId });
    // it is a free wish again for everyone who reads it now
    expect((await claim(taras, itemId)).status).toBe(204);
  });
  const poolOf = (organizer: Person, recipient: Person, friend: Person) =>
    started(organizer, { recipientId: recipient.id, title: "Квиток", people: ids(friend) });

  it("holds when a guest’s list becomes that of someone who runs or shares its pools", async () => {
    const { host, taras, andrii, ira } = await family();
    const { guest1 } = await people("guest1");
    const groupId = await group(host, guest1, taras, andrii, ira);
    const listId = await list(guest1);
    const [first, second] = [await wish(guest1, listId), await wish(guest1, listId)];
    const runs = await started(andrii, { itemId: first, groupId, people: ids(taras, ira) });
    const gives = await started(taras, { itemId: second, people: ids(andrii, ira) });
    const free = await started(andrii, {
      recipientId: guest1.id,
      title: "Квиток",
      people: ids(ira),
    });
    for (const poolId of [runs, gives]) await pledged(andrii, poolId, 500);
    await pledged(ira, runs, 20);

    await merge(andrii, guest1);

    for (const poolId of [runs, gives, free]) await hidden(andrii, poolId);
    expect(await mine(andrii)).toEqual([]);
    expect(await read(ira, runs)).toMatchObject({
      status: "open",
      recipient: { userId: andrii.id },
      pledgedMinor: 20,
    });
    expect(await read(taras, gives)).toMatchObject({ organizer: { userId: taras.id } });
    expect(await read(ira, free)).toMatchObject({
      organizer: { userId: ira.id },
      recipient: { userId: andrii.id },
    });
    // their old place is not shown to those who go on, and they cannot be asked back
    for (const [who, poolId] of [
      [ira, free],
      [taras, gives],
    ] as const) {
      expect((await read(who, poolId)).members.map((each) => each.userId)).not.toContain(andrii.id);
      await ask(400, "POST", `pools/${poolId}/members`, who, { people: ids(andrii) });
    }
  });
});

describe("who is not in a pool", () => {
  it("is told the same as for one that does not exist, whoever they are", async () => {
    const { host, olya, taras, andrii, ira, groupId, itemId } = await family();
    const { stranger, guest1 } = await people("stranger", "guest1");
    await join(groupId, guest1);
    const poolId = await started(taras, { itemId, people: ids(andrii) });
    const missing = await hidden(taras, randomUUID());
    for (const who of [host, olya, ira, stranger, guest1]) {
      expect(await hidden(who, poolId)).toEqual(missing);
      expect(await mine(who)).toEqual([]);
    }
  });
});
