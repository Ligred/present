import { randomUUID } from "node:crypto";
import {
  itemSchema,
  poolInviteeSchema,
  poolSchema,
  poolSummarySchema,
  wishlistSchema,
  type ReaderWishlist,
} from "@present/contracts";
import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { Database } from "../../src/database/database.js";
import { startApi, type Person } from "./api-app.js";

// cspell:ignore datname

let api: Awaited<ReturnType<typeof startApi>>;
let servers: Awaited<ReturnType<typeof api.instances>>;

beforeAll(async () => {
  api = await startApi();
  servers = await api.instances(4);
}, 60_000);
afterAll(() => api?.stop());

const everyone = { visibility: "connections" };
const onlyMe = { visibility: "private" };
const byLink = { visibility: "link" };
const target = { minor: 650000, currency: "UAH" };

const join = (groupId: string, { id }: Person) => api.sql`
  insert into group_members (group_id, user_id, role) values (${groupId}, ${id}, 'member')`;
const remove = (by: Person, groupId: string, who: Person, on = api.call) =>
  on("DELETE", `groups/${groupId}/members/${who.id}`, by);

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
  const wish = { title: "Камера", ...values };
  const { body } = await api.call("POST", `wishlists/${listId}/items`, owner, wish);
  return itemSchema.parse(body).id;
}

/** A wish of Olya, and three friends from the group of someone else who can read it. */
async function family(audience: object = everyone) {
  const mother = await api.person("Мама");
  const olya = await api.person("Оля");
  const [taras, andrii] = [await api.person("Тарас"), await api.person("Андрій")];
  const groupId = await group(mother, olya, taras, andrii);
  const listId = await list(olya, audience);
  return { mother, olya, taras, andrii, groupId, listId, itemId: await item(olya, listId) };
}
type World = Awaited<ReturnType<typeof family>>;

const start = (who: Person, values: object, on = api.call) =>
  on("POST", "pools", who, { target, groupId: null, ...values });

async function started(who: Person, values: object) {
  const { status, body } = await start(who, values);
  expect(status, JSON.stringify(body)).toBe(201);
  return poolSchema.parse(body);
}
const ids = (...people: Person[]) => people.map((person) => person.id);

/** The three friends buy the wish together; Taras runs it. */
async function pooled(values: object = {}, audience?: object) {
  const world = await family(audience);
  const { taras, andrii, mother, itemId } = world;
  const pool = await started(taras, { itemId, people: ids(andrii, mother), ...values });
  return { ...world, poolId: pool.id };
}

const read = async (who: Person, poolId: string) => {
  const { status, body } = await api.call("GET", `pools/${poolId}`, who);
  expect(status).toBe(200);
  return poolSchema.parse(body);
};
const statusFor = async (who: Person, poolId: string) =>
  (await api.call("GET", `pools/${poolId}`, who)).status;
const mine = async (who: Person) => {
  const { status, body } = await api.call("GET", "pools", who);
  expect(status).toBe(200);
  return poolSummarySchema.array().parse(body);
};
const pledge = (who: Person, poolId: string, amountMinor: number | null, on = api.call) =>
  on("PUT", `pools/${poolId}/pledge`, who, { amountMinor });
const pledged = async (who: Person, poolId: string, amountMinor: number | null) =>
  expect((await pledge(who, poolId, amountMinor)).status).toBe(204);
const receive = (who: Person, poolId: string, from: Person, received = true) =>
  api.call("PUT", `pools/${poolId}/members/${from.id}/received`, who, { received });
const setStatus = (who: Person, poolId: string, status: string, on = api.call) =>
  on("PATCH", `pools/${poolId}`, who, { status });
const leave = (who: Person, poolId: string, target_ = who) =>
  api.call("DELETE", `pools/${poolId}/members/${target_.id}`, who);
const claim = (who: Person, itemId: string, on = api.call) =>
  on("PUT", `items/${itemId}/claim`, who, { quantity: 1, showName: false, status: "reserved" });
const seen = async (who: Person, listId: string) => {
  const { status, body } = await api.call("GET", `wishlists/${listId}`, who);
  expect(status).toBe(200);
  return (wishlistSchema.parse(body) as ReaderWishlist).items[0];
};
/** The pool as the database has it, whoever may see it. */
const stored = async (poolId: string) => {
  const [pool] = await api.sql`select status, organizer_id as organizer, group_id as group,
    recipient_id as recipient from gift_pools where id = ${poolId}`;
  const members = await api.sql`select user_id as id, pledge_minor as pledge, left_at is not null
    as left from pool_members where pool_id = ${poolId}`;
  return { ...pool, members: new Map(members.map((row) => [row.id, row])) };
};
const memberOf = (pool: Awaited<ReturnType<typeof read>>, { id }: Person) =>
  pool.members.find((member) => member.userId === id);

type Holder = Parameters<Parameters<typeof api.sql.begin>[1]>[0];

/** Runs `work` while a lock is held, until `waiting` connections stand in line for a lock. */
async function whileHeld<Result>(
  lock: (hold: Holder) => Promise<unknown>,
  waiting: number,
  work: () => Promise<Result>,
): Promise<Result> {
  let result: Promise<Result> | undefined;
  await api.sql.begin(async (hold) => {
    await lock(hold);
    result = work();
    await vi.waitFor(async () => {
      await hold`select pg_stat_clear_snapshot()`;
      const [row] = await hold`select count(*)::int as waiting from pg_stat_activity
        where datname = current_database() and wait_event_type = 'Lock'`;
      expect(row?.waiting).toBeGreaterThanOrEqual(waiting);
    }, 5000);
  });
  return result as Promise<Result>;
}
const holdTurn = (hold: Holder) =>
  hold`select pg_advisory_xact_lock(hashtextextended('claims', 0))`;

describe("starting a pool (US5.1)", () => {
  it("is for the owner of the wish, with everyone the organizer invited", async () => {
    const { olya, taras, andrii, mother, listId, itemId } = await family();
    const pool = await started(taras, { itemId, people: ids(andrii, mother) });

    expect(pool).toMatchObject({
      title: "Камера",
      recipient: { userId: olya.id, displayName: "Оля" },
      organizer: { userId: taras.id },
      target,
      pledgedMinor: 0,
      status: "open",
      wish: { state: "listed", itemId, listId },
      group: null,
    });
    expect(pool.members.map((member) => member.displayName).toSorted()).toEqual(
      ["Андрій", "Мама", "Тарас"].toSorted(),
    );
    for (const who of [taras, andrii, mother]) {
      expect(await read(who, pool.id)).toEqual(pool);
      expect((await mine(who)).map((each) => each.id)).toEqual([pool.id]);
    }
    expect((await mine(taras))[0]?.organizing).toBe(true);
    expect((await mine(andrii))[0]?.organizing).toBe(false);
  });

  it("can be for something that is on no list", async () => {
    const { olya, taras, andrii, groupId } = await family();
    const pool = await started(taras, {
      recipientId: olya.id,
      title: " Квиток на концерт ",
      groupId,
      people: ids(andrii),
    });
    expect(pool).toMatchObject({ title: "Квиток на концерт", wish: null, group: { id: groupId } });
    expect(await statusFor(olya, pool.id)).toBe(404);
  });

  it("refuses people who cannot read the wish, or whom the organizer does not know", async () => {
    const { olya, taras, andrii, itemId, listId } = await family();
    const stranger = await api.person("Хтось");
    const workmate = await api.person("Колега");
    await group(taras, workmate);
    for (const people of [ids(stranger), ids(workmate), ids(andrii, workmate), [randomUUID()]]) {
      expect((await start(taras, { itemId, people })).status).toBe(400);
    }
    // someone who reads the list, but whom the organizer has never met
    const aunt = await api.person("Тітка");
    await group(olya, aunt);
    expect((await seen(aunt, listId))?.pool).toBeNull();
    expect((await start(taras, { itemId, people: ids(aunt) })).status).toBe(400);
    expect(await mine(taras)).toEqual([]);
    // for something else, knowing the organizer is enough
    const named = { recipientId: olya.id, title: "Квиток" };
    await started(taras, { ...named, people: ids(workmate) });
    expect((await start(taras, { ...named, people: ids(stranger) })).status).toBe(400);
  });

  it("refuses the recipient, the organizer and nobody at all as invitees", async () => {
    const { olya, taras, andrii, itemId } = await family();
    const named = { recipientId: olya.id, title: "Квиток" };
    for (const what of [{ itemId }, named]) {
      for (const people of [[], ids(olya), ids(andrii, olya), ids(taras)]) {
        expect((await start(taras, { ...what, people })).status).toBe(400);
      }
    }
    const forMe = { recipientId: taras.id, title: "Мені", people: ids(andrii) };
    expect((await start(taras, forMe)).status).toBe(400);
    const stranger = await api.person("Хтось");
    for (const recipientId of [stranger.id, randomUUID()]) {
      const { status } = await start(taras, { ...named, recipientId, people: ids(andrii) });
      expect(status).toBe(400);
    }
  });

  it.each([
    { target: { minor: 0, currency: "UAH" } },
    { target: { minor: 1.5, currency: "UAH" } },
    { target: { minor: 2 ** 31, currency: "UAH" } },
    { target: { minor: 100, currency: "XYZ" } },
    { groupId: "nonsense" },
    { groupId: randomUUID() },
    { title: "Своя назва" },
    { eventId: randomUUID() },
  ])("refuses a pool with %j", async (values) => {
    const { taras, andrii, itemId } = await family();
    expect((await start(taras, { itemId, people: ids(andrii), ...values })).status).toBe(400);
  });

  it("answers the owner of the wish as if it did not exist, with a pool and without", async () => {
    const { olya, taras, andrii, itemId } = await family();
    const ask = async (id: string) => {
      const { status, body } = await start(olya, { itemId: id, people: ids(andrii) });
      const people = await api.call("GET", `items/${id}/pool-invitees`, olya);
      return { status, body, people: { status: people.status, body: people.body } };
    };
    const missing = await ask(randomUUID());
    expect([missing.status, missing.people.status]).toEqual([404, 404]);
    expect(await ask(itemId)).toEqual(missing);
    await started(taras, { itemId, people: ids(andrii) });
    expect(await ask(itemId)).toEqual(missing);
  });

  it("is for one wish at a time, and not while someone gives it alone (FR-024)", async () => {
    const { mother, taras, andrii, itemId } = await family();
    await claim(mother, itemId);
    const people = ids(andrii);
    expect(await start(taras, { itemId, people })).toMatchObject({
      status: 409,
      body: { code: "ITEM_ALREADY_CLAIMED" },
    });
    await api.call("DELETE", `items/${itemId}/claim`, mother);
    const first = await started(taras, { itemId, people });
    expect(await start(mother, { itemId, people })).toMatchObject({
      status: 409,
      body: { code: "ITEM_IN_POOL" },
    });
    await setStatus(taras, first.id, "cancelled");
    await started(mother, { itemId, people });
  });

  it("lists the connections who can read the wish, and nobody else", async () => {
    const { olya, taras, andrii, mother, groupId } = await family();
    const guest = await api.person("Дід", { guest: true });
    await join(groupId, guest);
    const audience = { visibility: "selected", people: ids(taras, andrii, guest), groups: [] };
    const wish = await item(olya, await list(olya, audience));

    const { body } = await api.call("GET", `items/${wish}/pool-invitees`, taras);
    expect(
      poolInviteeSchema
        .array()
        .parse(body)
        .map(({ displayName, isGuest }) => [displayName, isGuest]),
    ).toEqual([
      ["Андрій", false],
      ["Дід", true],
    ]);
    expect((await api.call("GET", `items/${wish}/pool-invitees`, mother)).status).toBe(404);
    expect((await api.call("GET", `items/${wish}/pool-invitees`, guest)).status).toBe(403);
  });
});

describe("a pool among others (#23)", () => {
  const faces = async (who: Person) =>
    (await mine(who)).map((pool) => pool.faces.map((face) => face.displayName));

  it("names who runs it and shows up to three faces, whoever came first", async () => {
    const { taras, andrii, mother, poolId, groupId } = await pooled();
    const ira = await api.person("Ірина");
    await join(groupId, ira);
    const invited = await api.call("POST", `pools/${poolId}/members`, taras, { people: [ira.id] });
    expect(invited.status).toBe(201);

    for (const who of [taras, andrii, mother, ira]) {
      const [pool] = await mine(who);
      expect(pool?.organizer).toEqual({
        userId: taras.id,
        displayName: "Тарас",
        avatarUrl: null,
      });
      expect(pool?.faces.map((face) => face.userId).toSorted()).toEqual(
        ids(taras, andrii, mother).toSorted(),
      );
    }
  });

  it("shows nobody who has left it, and who runs it after them", async () => {
    const { taras, andrii, mother, poolId, listId } = await pooled();
    await pledged(andrii, poolId, 170000);
    await receive(taras, poolId, andrii);
    expect((await leave(andrii, poolId)).status).toBe(204);
    expect((await faces(taras)).map((names) => names.toSorted())).toEqual([["Мама", "Тарас"]]);

    expect((await leave(taras, poolId)).status).toBe(204);
    const [pool] = await mine(mother);
    expect(pool).toMatchObject({ organizing: true, organizer: { userId: mother.id } });
    expect(pool?.faces.map((face) => face.userId)).toEqual([mother.id]);
    expect((await seen(mother, listId))?.pool?.mine?.faces).toEqual(pool?.faces);
    // who has left is told no more than a stranger to it
    expect((await seen(andrii, listId))?.pool).toEqual({ mine: null });
  });

  it("is read in as many queries for many pools and people as for one", async () => {
    const { olya, taras, andrii, mother } = await pooled();
    const queries = vi.spyOn(api.app.get(Database).db.$client, "unsafe");
    const count = async () => {
      queries.mockClear();
      await mine(taras);
      return queries.mock.calls.length;
    };
    const one = await count();
    for (const title of ["Квиток", "Торт", "Кулі"]) {
      await started(taras, { recipientId: olya.id, title, people: ids(andrii, mother) });
    }
    expect(await mine(taras)).toHaveLength(4);
    expect(await count()).toBe(one);
    queries.mockRestore();
  });
});

describe("pledges (US5.2)", () => {
  it("add up for everyone in the pool, and say what each of them gives", async () => {
    const { taras, andrii, mother, poolId } = await pooled();
    await pledged(andrii, poolId, 170000);
    await pledged(mother, poolId, 200000);
    await pledged(mother, poolId, 250000);

    for (const who of [taras, andrii, mother]) {
      const pool = await read(who, poolId);
      expect(pool.pledgedMinor).toBe(420000);
      expect(memberOf(pool, andrii)).toMatchObject({ pledgeMinor: 170000, received: false });
      expect(memberOf(pool, taras)?.pledgeMinor).toBeNull();
    }
    expect(await mine(mother)).toMatchObject([{ pledgedMinor: 420000, myPledgeMinor: 250000 }]);

    await pledged(mother, poolId, null);
    expect(await read(taras, poolId)).toMatchObject({ pledgedMinor: 170000 });
  });

  it("can exceed the target and what one number of the database holds", async () => {
    const { andrii, mother, poolId } = await pooled();
    for (const who of [andrii, mother]) await pledged(who, poolId, 2_147_483_647);
    expect((await read(andrii, poolId)).pledgedMinor).toBe(2 * 2_147_483_647);
  });

  it.each([0, -1, 1.5, 2 ** 31, "500", undefined])("refuse an amount of %s", async (amount) => {
    const { andrii, poolId } = await pooled();
    const { status } = await api.call("PUT", `pools/${poolId}/pledge`, andrii, {
      amountMinor: amount,
    });
    expect(status).toBe(400);
  });

  it("stay as they are once the organizer has the money", async () => {
    const { taras, andrii, poolId } = await pooled();
    expect(await receive(taras, poolId, andrii)).toMatchObject({
      status: 409,
      body: { code: "NO_PLEDGE" },
    });
    await pledged(andrii, poolId, 170000);
    expect((await receive(andrii, poolId, andrii)).status).toBe(403);
    expect((await receive(taras, poolId, andrii)).status).toBe(204);
    expect(memberOf(await read(andrii, poolId), andrii)?.received).toBe(true);

    for (const amount of [100, null]) {
      expect(await pledge(andrii, poolId, amount)).toMatchObject({
        status: 409,
        body: { code: "PLEDGE_RECEIVED" },
      });
    }
    await pledged(andrii, poolId, 170000);
    await receive(taras, poolId, andrii, false);
    await pledged(andrii, poolId, 100);
  });

  it("are not taken by a pool that is bought or cancelled", async () => {
    const { taras, andrii, poolId } = await pooled();
    await pledged(andrii, poolId, 170000);
    for (const status of ["bought", "cancelled"]) {
      expect((await setStatus(taras, poolId, status)).status).toBe(200);
      expect(await pledge(andrii, poolId, 1)).toMatchObject({
        status: 409,
        body: { code: "POOL_CLOSED" },
      });
      expect(await read(andrii, poolId)).toMatchObject({ status, pledgedMinor: 170000 });
    }
  });
});

describe("what the organizer decides (US5.3)", () => {
  it("is refused to other members, and hidden from everyone else", async () => {
    const { olya, taras, andrii, mother, poolId } = await pooled();
    const stranger = await api.person("Хтось");
    const attempts = (who: Person) => [
      api.call("PATCH", `pools/${poolId}`, who, { targetMinor: 1 }),
      setStatus(who, poolId, "bought"),
      api.call("POST", `pools/${poolId}/members`, who, { people: ids(mother) }),
      receive(who, poolId, mother),
      leave(who, poolId, mother),
    ];
    for (const { status } of await Promise.all(attempts(andrii))) expect(status).toBe(403);
    const none = await api.call("GET", `pools/${randomUUID()}`, taras);
    for (const who of [olya, stranger]) {
      const answers = [
        ...(await Promise.all(attempts(who))),
        await api.call("GET", `pools/${poolId}`, who),
        await pledge(who, poolId, 1),
        await leave(who, poolId),
      ];
      for (const { status, body } of answers) {
        expect({ status, body }).toEqual({ status: none.status, body: none.body });
      }
    }
    expect(await read(taras, poolId)).toMatchObject({ target, status: "open" });
  });

  it("changes the target while it is open", async () => {
    const { taras, andrii, poolId } = await pooled();
    await pledged(andrii, poolId, 170000);
    const change = (body: object) => api.call("PATCH", `pools/${poolId}`, taras, body);
    expect((await change({ targetMinor: 100000 })).body).toMatchObject({
      target: { minor: 100000, currency: "UAH" },
      pledgedMinor: 170000,
    });
    for (const body of [{}, { targetMinor: 0 }, { currency: "USD" }, { title: "Інше" }]) {
      expect((await change(body)).status).toBe(400);
    }
    await setStatus(taras, poolId, "bought");
    expect((await change({ targetMinor: 1 })).status).toBe(409);
  });

  it("lets a purchase be taken back, but not a cancellation", async () => {
    const { taras, andrii, itemId, poolId } = await pooled();
    await setStatus(taras, poolId, "bought");
    expect((await claim(andrii, itemId)).status).toBe(409);
    expect((await setStatus(taras, poolId, "open")).body.status).toBe("open");
    await pledged(andrii, poolId, 5);
    await setStatus(taras, poolId, "cancelled");
    for (const status of ["open", "bought"]) {
      expect((await setStatus(taras, poolId, status)).status).toBe(409);
    }
    expect((await claim(andrii, itemId)).status).toBe(204);
  });

  it("invites more people while it is open, by the same rules", async () => {
    const { olya, taras, andrii, groupId, poolId } = await pooled();
    const [ira, stranger] = [await api.person("Ірина"), await api.person("Хтось")];
    await join(groupId, ira);
    const invite = (people: string[]) =>
      api.call("POST", `pools/${poolId}/members`, taras, { people });
    for (const people of [ids(olya), ids(stranger), ids(ira, stranger), [randomUUID()], []]) {
      expect((await invite(people)).status).toBe(400);
    }
    expect(await statusFor(ira, poolId)).toBe(404);

    // asking someone who is in it already changes nothing
    await pledged(andrii, poolId, 170000);
    expect((await invite(ids(ira, andrii, taras))).status).toBe(201);
    expect(await read(ira, poolId)).toMatchObject({ pledgedMinor: 170000 });
    await setStatus(taras, poolId, "bought");
    expect((await invite(ids(ira))).status).toBe(409);
  });

  it("invites nobody new to a wish that is no longer on the list", async () => {
    const { olya, taras, itemId, groupId, poolId } = await pooled();
    const ira = await api.person("Ірина");
    await join(groupId, ira);
    await api.call("DELETE", `items/${itemId}`, olya);
    const people = ids(ira);
    expect((await api.call("POST", `pools/${poolId}/members`, taras, { people })).status).toBe(400);
  });
});

describe("leaving a pool", () => {
  it("takes the pledge out of the total; only the organizer still sees it", async () => {
    const { taras, andrii, mother, poolId } = await pooled();
    await pledged(andrii, poolId, 170000);
    await pledged(mother, poolId, 200000);
    expect((await leave(andrii, poolId)).status).toBe(204);

    expect(await statusFor(andrii, poolId)).toBe(404);
    expect(await mine(andrii)).toEqual([]);
    const [forOrganizer, forOther] = [await read(taras, poolId), await read(mother, poolId)];
    expect(forOrganizer.pledgedMinor).toBe(200000);
    expect(memberOf(forOrganizer, andrii)).toMatchObject({ left: true, pledgeMinor: 170000 });
    expect(memberOf(forOther, andrii)).toMatchObject({ left: true, pledgeMinor: null });
    expect((await leave(taras, poolId, andrii)).status).toBe(404);
  });

  it("lets the organizer take someone out and ask them back, with only money they gave", async () => {
    const { taras, andrii, mother, poolId } = await pooled();
    for (const who of [andrii, mother]) await pledged(who, poolId, 100);
    await receive(taras, poolId, mother);
    for (const who of [andrii, mother]) {
      expect((await leave(taras, poolId, who)).status).toBe(204);
    }
    expect((await read(taras, poolId)).pledgedMinor).toBe(0);

    await api.call("POST", `pools/${poolId}/members`, taras, { people: ids(andrii, mother) });
    const pool = await read(andrii, poolId);
    expect(pool.pledgedMinor).toBe(100);
    expect(memberOf(pool, andrii)).toMatchObject({ left: false, pledgeMinor: null });
    expect(memberOf(pool, mother)).toMatchObject({ left: false, received: true });
  });

  it("passes a pool on when its organizer leaves, never to a guest (FR-008)", async () => {
    const { mother, taras, andrii, itemId, groupId } = await family();
    const guest = await api.person("Дід", { guest: true });
    await join(groupId, guest);
    const pool = await started(taras, { itemId, groupId, people: ids(guest) });
    // who has been in it longest, not who is first by name
    for (const who of [mother, andrii]) {
      await api.call("POST", `pools/${pool.id}/members`, taras, { people: ids(who) });
    }
    expect((await leave(taras, pool.id)).status).toBe(204);
    expect((await read(andrii, pool.id)).organizer?.userId).toBe(mother.id);
    expect((await leave(mother, pool.id)).status).toBe(204);
    expect((await read(guest, pool.id)).organizer?.userId).toBe(andrii.id);
    expect((await leave(andrii, pool.id)).status).toBe(204);

    // only the guest is left: cancelled, and the wish is free again
    expect(await read(guest, pool.id)).toMatchObject({ status: "cancelled", organizer: null });
    expect((await claim(taras, itemId)).status).toBe(204);
  });

  it("is over once the pool is bought or cancelled", async () => {
    const { taras, andrii, poolId } = await pooled();
    await setStatus(taras, poolId, "bought");
    expect((await leave(andrii, poolId)).status).toBe(409);
    await setStatus(taras, poolId, "cancelled");
    expect((await leave(andrii, poolId)).status).toBe(409);
  });
});

describe("the wish on the list (US5.4)", () => {
  it("is taken as a whole, and says no more than that to who is not in the pool", async () => {
    const { mother, taras, andrii, olya, listId, itemId } = await family();
    await api.call("PATCH", `items/${itemId}`, olya, { quantity: 5 });
    const own = await api.call("GET", `wishlists/${listId}`, olya);
    const pool = await started(taras, { itemId, people: ids(andrii) });
    await pledged(andrii, pool.id, 170000);

    expect(await seen(mother, listId)).toMatchObject({
      left: 0,
      mine: null,
      givers: [],
      pool: { mine: null },
    });
    expect(await seen(andrii, listId)).toMatchObject({
      left: 0,
      pool: { mine: { id: pool.id, pledgedMinor: 170000, myPledgeMinor: 170000 } },
    });
    expect(await claim(mother, itemId)).toMatchObject({
      status: 409,
      body: { code: "ITEM_IN_POOL" },
    });
    expect((await api.call("GET", `wishlists/${listId}`, olya)).body).toEqual(own.body);

    await setStatus(taras, pool.id, "bought");
    expect((await seen(mother, listId))?.pool).toEqual({ mine: null });
    await setStatus(taras, pool.id, "cancelled");
    expect(await seen(mother, listId)).toMatchObject({ left: 5, pool: null });
  });

  it("gives a signed-out reader of the link nothing (FR-004)", async () => {
    const { olya, taras, andrii, listId, itemId } = await family(byLink);
    const { token } = (await api.call("GET", `wishlists/${listId}/share-link`, olya)).body;
    const before = await api.call("POST", "shared", undefined, { token });
    for (const who of [taras, andrii]) await api.call("POST", "shared", who, { token });
    await started(taras, { itemId, people: ids(andrii) });
    expect((await api.call("POST", "shared", undefined, { token })).body).toEqual(before.body);
  });

  it("follows the wish: a new title shows, a removed one stays with who is buying it", async () => {
    const { olya, taras, andrii, itemId, poolId } = await pooled();
    await pledged(andrii, poolId, 170000);
    await api.call("PATCH", `items/${itemId}`, olya, {
      title: "Камера Mini",
      imageUrl: "https://shop.example.test/camera.jpg",
    });
    expect(await read(andrii, poolId)).toMatchObject({
      title: "Камера Mini",
      imageUrl: "https://shop.example.test/camera.jpg",
    });

    await api.call("DELETE", `items/${itemId}`, olya);
    expect(await read(andrii, poolId)).toMatchObject({
      title: "Камера Mini",
      imageUrl: null,
      status: "open",
      wish: { state: "removed" },
      pledgedMinor: 170000,
    });
    await setStatus(taras, poolId, "bought");
  });
});

/** Ways to lose a wish; in each the organizer, and with `all` everyone, loses it. */
const endings: Record<string, (world: World) => Promise<{ status: number }>> = {
  "is removed from the group": ({ mother, taras, groupId }) => remove(mother, groupId, taras),
  "leaves the group": ({ taras, groupId }) => remove(taras, groupId, taras),
  "is no longer in the audience": ({ olya, listId, andrii, mother }) =>
    api.call("PATCH", `wishlists/${listId}`, olya, {
      audience: { visibility: "selected", people: ids(andrii, mother), groups: [] },
    }),
  "deletes their account": ({ taras }) => api.call("DELETE", "me", taras),
};
const endingsForAll: Record<string, (world: World) => Promise<{ status: number }>> = {
  "the list becomes private": ({ olya, listId }) =>
    api.call("PATCH", `wishlists/${listId}`, olya, { audience: onlyMe }),
  "the wish moves to a private list": async ({ olya, itemId }) =>
    api.call("PATCH", `items/${itemId}`, olya, { wishlistId: await list(olya, onlyMe) }),
  "the group is deleted": ({ mother, groupId }) => api.call("DELETE", `groups/${groupId}`, mother),
  "the recipient leaves the group": ({ olya, groupId }) => remove(olya, groupId, olya),
};

describe("losing access (FR-005, FR-008)", () => {
  it.each(Object.keys(endings))("hands the pool over when the organizer %s", async (name) => {
    for (const binding of ["group", "none"]) {
      const world = await family();
      const { taras, andrii, mother, itemId, groupId } = world;
      const pool = await started(taras, {
        itemId,
        groupId: binding === "group" ? groupId : null,
        people: ids(andrii),
      });
      await api.call("POST", `pools/${pool.id}/members`, taras, { people: ids(mother) });
      await pledged(taras, pool.id, 100);
      await pledged(mother, pool.id, 10);

      expect((await endings[name]?.(world))?.status).toBeLessThan(300);

      expect([401, 404]).toContain(await statusFor(taras, pool.id));
      const now = await read(andrii, pool.id);
      expect(now).toMatchObject({ status: "open", pledgedMinor: 10 });
      expect(now.organizer?.userId).toBe(andrii.id);
      const gone = name === "deletes their account";
      expect(memberOf(now, taras)).toEqual(
        gone ? undefined : expect.objectContaining({ left: true, pledgeMinor: 100 }),
      );
    }
  });

  it.each(Object.keys(endingsForAll))("cancels the pool when %s", async (name) => {
    const world = await pooled();
    const { taras, andrii, poolId } = world;
    expect((await endingsForAll[name]?.(world))?.status).toBeLessThan(300);
    for (const who of [taras, andrii]) expect(await statusFor(who, poolId)).toBe(404);
    const { members, ...pool } = await stored(poolId);
    expect(pool).toMatchObject({ status: "cancelled", organizer: null });
    expect([...members.values()].every((member) => member.left)).toBe(true);
  });

  it("does not come back with the access", async () => {
    const { mother, andrii, groupId, poolId } = await pooled();
    await remove(mother, groupId, andrii);
    await join(groupId, andrii);
    expect(await statusFor(andrii, poolId)).toBe(404);
  });

  it("leaves a bought pool bought, and its wish taken", async () => {
    const { mother, olya, taras, listId, itemId, groupId, poolId } = await pooled();
    await setStatus(taras, poolId, "bought");
    await remove(mother, groupId, taras);
    expect((await read(mother, poolId)).organizer).not.toBeNull();
    const reader = await api.person("Ірина");
    await group(olya, reader);
    await api.call("DELETE", `groups/${groupId}`, mother);
    expect(await stored(poolId)).toMatchObject({ status: "bought", organizer: null });
    expect(await seen(reader, listId)).toMatchObject({ left: 0, pool: { mine: null } });
    expect((await claim(reader, itemId)).status).toBe(409);
  });

  it("keeps someone who can still read the wish through another group, unless the pool has one", async () => {
    for (const bound of [true, false]) {
      const { mother, olya, taras, andrii, itemId, groupId } = await family();
      await group(olya, andrii);
      const pool = await started(taras, {
        itemId,
        groupId: bound ? groupId : null,
        people: ids(andrii),
      });
      await remove(mother, groupId, andrii);
      expect(await statusFor(andrii, pool.id)).toBe(bound ? 404 : 200);
    }
  });

  it("deletes a group with every kind of pool in it, whoever asks", async () => {
    const recipient = await api.person("Оля");
    const [first, second] = [await api.person("Перший"), await api.person("Друга")];
    const groupId = await group(recipient, first, second);
    const named = { recipientId: recipient.id, title: "Квиток", groupId, people: ids(second) };
    const pools = [];
    for (const status of ["open", "bought", "cancelled"]) {
      const { id } = await started(first, named);
      await setStatus(first, id, status);
      await pledge(second, id, 5);
      pools.push(id);
    }
    // nobody is in this one any more when the group goes
    const { id: left } = await started(first, named);
    await leave(second, left);
    await leave(first, left);

    expect((await api.call("DELETE", `groups/${groupId}`, recipient)).status).toBe(204);

    const now = await Promise.all([...pools, left].map(stored));
    expect(now.map((pool) => (pool as { status?: string }).status)).toEqual([
      "cancelled",
      "bought",
      "cancelled",
      "cancelled",
    ]);
    for (const pool of now) expect(pool).toMatchObject({ group: null, organizer: null });
    expect(await mine(first)).toEqual([]);
  });

  it("asks of a pool for something else that people know the recipient or the organizer", async () => {
    const { mother, olya, taras, andrii, groupId } = await family();
    const workmate = await api.person("Колега");
    await group(taras, workmate);
    const pool = await started(taras, {
      recipientId: olya.id,
      title: "Квиток",
      people: ids(andrii, workmate),
    });
    await pledged(workmate, pool.id, 100);
    // the new organizer has never met the workmate, and neither has the recipient
    await remove(mother, groupId, taras);
    expect(await read(andrii, pool.id)).toMatchObject({
      status: "open",
      organizer: { userId: andrii.id },
      pledgedMinor: 0,
    });
    expect(await statusFor(workmate, pool.id)).toBe(404);
  });
});

describe("guests (FR-015, US8)", () => {
  it("take part in a pool of their group, and only there", async () => {
    const { olya, taras, andrii, itemId, groupId } = await family();
    const guest = await api.person("Дід", { guest: true });
    await join(groupId, guest);
    const named = { recipientId: olya.id, title: "Квиток", people: ids(guest, andrii) };
    expect((await start(taras, named)).status).toBe(400);
    expect((await start(taras, { itemId, people: ids(guest) })).status).toBe(400);

    const pool = await started(taras, { itemId, groupId, people: ids(guest) });
    await pledged(guest, pool.id, 100);
    expect(memberOf(await read(taras, pool.id), guest)).toMatchObject({
      isGuest: true,
      pledgeMinor: 100,
    });
    expect((await leave(guest, pool.id)).status).toBe(204);
  });

  it("cannot start a pool or ask who could be in one", async () => {
    const { olya, andrii, itemId, groupId } = await family();
    const guest = await api.person("Дід", { guest: true });
    await join(groupId, guest);
    const values = { groupId, people: ids(andrii) };
    expect((await start(guest, { itemId, ...values })).status).toBe(403);
    const named = { recipientId: olya.id, title: "Квиток", ...values };
    expect((await start(guest, named)).status).toBe(403);
  });

  it("are kept out of a pool that belongs to another group", async () => {
    const { olya, taras, andrii, itemId } = await family();
    const guest = await api.person("Дід", { guest: true });
    await group(olya, taras, guest);
    const other = await group(olya, taras, andrii);
    expect((await start(taras, { itemId, groupId: other, people: ids(guest) })).status).toBe(400);
  });

  it("needs a group that the organizer, the recipient and everyone invited are in", async () => {
    const { olya, taras, andrii, itemId, groupId } = await family();
    const friends = await group(taras, andrii);
    const elsewhere = await group(olya, andrii);
    for (const wrong of [friends, elsewhere]) {
      expect((await start(taras, { itemId, groupId: wrong, people: ids(andrii) })).status).toBe(
        400,
      );
    }
    const workmate = await api.person("Колега");
    await group(taras, workmate, olya);
    expect((await start(taras, { itemId, groupId, people: ids(workmate) })).status).toBe(400);
    await started(taras, { itemId, groupId, people: ids(andrii) });
  });
});

describe("accounts and pools", () => {
  it("removes the pledges of a deleted account and cancels what was for it (FR-012)", async () => {
    const { olya, taras, andrii, mother, poolId } = await pooled();
    await pledged(andrii, poolId, 100);
    await pledged(mother, poolId, 10);
    expect((await api.call("DELETE", "me", andrii)).status).toBe(204);
    const pool = await read(taras, poolId);
    expect(pool.pledgedMinor).toBe(10);
    expect(memberOf(pool, andrii)).toBeUndefined();

    expect((await api.call("DELETE", "me", olya)).status).toBe(204);
    expect(await read(mother, poolId)).toMatchObject({
      status: "cancelled",
      recipient: null,
      title: "Камера",
      wish: { state: "removed" },
      pledgedMinor: 10,
    });
  });

  it("keeps showing a cancelled pool for something else after its recipient is gone", async () => {
    const { olya, taras, andrii } = await family();
    const named = { recipientId: olya.id, title: "Квиток", people: ids(andrii) };
    const [open, bought] = [await started(taras, named), await started(taras, named)];
    await setStatus(taras, bought.id, "bought");
    await api.call("DELETE", "me", olya);
    for (const who of [taras, andrii]) {
      expect(await read(who, open.id)).toMatchObject({ status: "cancelled", recipient: null });
      expect(await read(who, bought.id)).toMatchObject({ status: "bought", recipient: null });
    }
  });

  it("frees the wish when everyone who was buying it is gone", async () => {
    const { mother, taras, andrii, listId, itemId } = await family();
    const pool = await started(taras, { itemId, people: ids(andrii) });
    await setStatus(taras, pool.id, "bought");
    for (const who of [taras, andrii]) await api.call("DELETE", "me", who);
    expect((await stored(pool.id)).members.size).toBe(0);
    expect((await seen(mother, listId))?.pool).toBeNull();
  });

  const merge = async (into: Person, guest: Person) =>
    expect(
      (await api.call("POST", "me/merge-guest", into, { guestToken: guest.token })).status,
    ).toBe(204);

  it("moves a guest’s place to the account, where the account’s own pledge wins", async () => {
    const { mother, olya, taras, andrii, groupId } = await family();
    const guest = await api.person("Гість", { guest: true });
    await join(groupId, guest);
    const named = { recipientId: olya.id, title: "Квиток", groupId };
    const pool = async (people: Person[], pledges: [Person, number][]) => {
      const { id } = await started(taras, { ...named, people: ids(...people) });
      for (const [who, amount] of pledges) await pledged(who, id, amount);
      return id;
    };
    const guestOnly = await pool([guest, mother], [[guest, 7]]);
    const both = await pool(
      [guest, andrii],
      [
        [guest, 7],
        [andrii, 5],
      ],
    );
    const invitedOnly = await pool([guest, andrii], [[guest, 7]]);
    const accountLeft = await pool(
      [guest, andrii],
      [
        [guest, 7],
        [andrii, 5],
      ],
    );
    await leave(andrii, accountLeft);

    await merge(andrii, guest);

    for (const [id, amount] of [
      [guestOnly, 7],
      [both, 5],
      [invitedOnly, 7],
      [accountLeft, 7],
    ] as const) {
      const now = await read(andrii, id);
      expect(memberOf(now, andrii)).toMatchObject({ pledgeMinor: amount, left: false });
      expect(memberOf(now, guest)).toBeUndefined();
      expect(now.pledgedMinor).toBe(amount);
    }
  });

  it("keeps the money that the organizer has of someone who was in the pool twice (US5.2)", async () => {
    const { olya, taras, andrii, groupId } = await family();
    const guest = await api.person("Гість", { guest: true });
    await join(groupId, guest);
    const pool = async (has: Person[]) => {
      const values = { recipientId: olya.id, title: "Квиток", groupId };
      const { id } = await started(taras, { ...values, people: ids(guest, andrii) });
      await pledged(guest, id, 700);
      await pledged(andrii, id, 300);
      for (const giver of has) expect((await receive(taras, id, giver)).status).toBe(204);
      return id;
    };
    const guests = await pool([guest]);
    const twoSums = await pool([guest, andrii]);

    await merge(andrii, guest);

    for (const [id, amount] of [
      [guests, 700],
      [twoSums, 1000],
    ] as const) {
      expect(memberOf(await read(andrii, id), andrii)).toMatchObject({
        pledgeMinor: amount,
        received: true,
      });
    }
  });

  it("never leaves the new owner of a list in a pool for themselves", async () => {
    const { mother, taras, andrii, groupId } = await family();
    const guest = await api.person("Гість", { guest: true });
    await join(groupId, guest);
    const listId = await list(guest);
    const wishes = [
      await item(guest, listId),
      await item(guest, listId),
      await item(guest, listId),
    ];
    const [runs, gives, alone] = wishes;
    const asOrganizer = await started(andrii, { itemId: runs, people: ids(taras, mother) });
    const asMember = await started(taras, { itemId: gives, people: ids(andrii, mother) });
    const byThemselves = await started(andrii, { itemId: alone, people: ids(taras) });
    await leave(taras, byThemselves.id);
    // and the other way round: the guest gives to the account
    const theirs = await item(andrii, await list(andrii));
    const fromGuest = await started(taras, { itemId: theirs, groupId, people: ids(guest) });
    await pledged(guest, fromGuest.id, 100);

    await merge(andrii, guest);

    expect(await mine(andrii)).toEqual([]);
    for (const { id } of [asOrganizer, asMember, byThemselves, fromGuest]) {
      expect(await statusFor(andrii, id)).toBe(404);
      const pool = await stored(id);
      expect(pool).toMatchObject({ recipient: andrii.id });
      expect(pool.members.has(andrii.id)).toBe(false);
      expect(pool.members.has(guest.id)).toBe(false);
    }
    expect(await read(mother, asOrganizer.id)).toMatchObject({
      status: "open",
      recipient: { userId: andrii.id, displayName: "Андрій" },
    });
    expect((await stored(byThemselves.id)) as object).toMatchObject({ status: "cancelled" });
    expect((await read(taras, fromGuest.id)).pledgedMinor).toBe(0);
  });
});

describe("at the same moment", () => {
  it("starts one pool or takes one claim on a wish, never two of them", async () => {
    for (let round = 0; round < 5; round += 1) {
      const { mother, taras, andrii, itemId } = await family();
      const [one, two, three] = servers.slice(1) as typeof servers;
      const answers = await whileHeld(
        (hold) => hold`select 1 from items where id = ${itemId} for update`,
        3,
        () =>
          Promise.all([
            start(taras, { itemId, people: ids(andrii) }, one),
            start(mother, { itemId, people: ids(andrii) }, two),
            claim(andrii, itemId, three),
          ]),
      );
      expect(answers.map(({ status }) => status < 300).filter(Boolean)).toHaveLength(1);
      expect(answers.filter(({ status }) => status === 409)).toHaveLength(2);
    }
  }, 30_000);

  it("keeps nobody in a pool that is being written while they lose the wish", async () => {
    const [one, two] = servers.slice(1) as typeof servers;
    for (const first of ["pool", "removal"]) {
      const { mother, taras, andrii, itemId, groupId } = await family();
      const begin = () => start(taras, { itemId, people: ids(andrii, mother) }, one);
      const end = () => remove(mother, groupId, andrii, two);
      const [made, removed] = await whileHeld(holdTurn, 2, async () => {
        const [a, b] = first === "pool" ? [begin, end] : [end, begin];
        const early = a();
        // the second stands in line behind the first
        await new Promise((resolve) => setTimeout(resolve, 100));
        const [x, y] = await Promise.all([early, b()]);
        return first === "pool" ? [x, y] : [y, x];
      });
      expect(removed?.status).toBe(204);
      expect(await mine(andrii)).toEqual([]);
      if (first === "pool") {
        expect(made?.status).toBe(201);
        expect(memberOf(await read(taras, made?.body.id), andrii)?.left).toBe(true);
      } else {
        expect(made?.status).toBe(400);
      }
    }
  });

  it("counts no pledge that arrives after the pool closed or its giver was out", async () => {
    const [one, two] = servers.slice(1) as typeof servers;
    const { taras, andrii, poolId } = await pooled();
    const answers = await whileHeld(holdTurn, 2, async () => {
      const closing = setStatus(taras, poolId, "cancelled", one);
      await new Promise((resolve) => setTimeout(resolve, 100));
      return Promise.all([closing, pledge(andrii, poolId, 100, two)]);
    });
    expect(answers.map((answer) => answer.status)).toEqual([200, 409]);
    expect((await read(taras, poolId)).pledgedMinor).toBe(0);
  });

  it("passes a pool on once when several organizers leave together", async () => {
    for (let round = 0; round < 5; round += 1) {
      const { mother, taras, andrii, groupId, poolId } = await pooled();
      const [one, two] = servers.slice(1) as typeof servers;
      const answers = await Promise.all([
        one?.("DELETE", "me", taras),
        remove(mother, groupId, andrii, two),
      ]);
      expect(answers.map((answer) => answer?.status)).toEqual([204, 204]);
      expect(await read(mother, poolId)).toMatchObject({
        status: "open",
        organizer: { userId: mother.id },
      });
    }
  }, 30_000);

  it("survives a merge that becomes the recipient while a pool for the guest starts", async () => {
    const [one, two] = servers.slice(1) as typeof servers;
    for (let round = 0; round < 6; round += 1) {
      const { taras, andrii, mother, groupId } = await family();
      const guest = await api.person("Гість", { guest: true });
      await join(groupId, guest);
      const itemId = await item(guest, await list(guest));
      const [made, merged] = await Promise.all([
        start(taras, { itemId, groupId, people: ids(andrii, mother) }, one),
        two?.("POST", "me/merge-guest", andrii, { guestToken: guest.token }),
      ]);
      expect(merged?.status).toBe(204);
      expect([201, 400, 404]).toContain(made.status);
      expect(await mine(andrii)).toEqual([]);
      const pools = await api.sql`select p.id from gift_pools p
        join items i on i.id = p.item_id join wishlists w on w.id = i.wishlist_id
        where p.recipient_id <> w.owner_id
          or exists (select 1 from pool_members m
            where m.pool_id = p.id and m.user_id = p.recipient_id)`;
      expect(pools).toEqual([]);
    }
  }, 30_000);
});
