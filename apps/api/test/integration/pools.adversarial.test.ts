import { randomUUID } from "node:crypto";
import { poolSchema, poolSummarySchema } from "@present/contracts";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { startApi, type Person } from "./api-app.js";

// cspell:ignore datname شكرا תודה

let api: Awaited<ReturnType<typeof startApi>>;
let servers: Awaited<ReturnType<typeof api.instances>>;
// a connection of its own, so a lock can be held while the test reads and changes other things
let holder: postgres.Sql;

beforeAll(async () => {
  api = await startApi();
  servers = await api.instances(5);
  holder = postgres(process.env.DATABASE_URL ?? "", { max: 1, onnotice: () => {} });
}, 60_000);
afterAll(async () => {
  await holder?.end();
  await api?.stop();
});

type Answer = Awaited<ReturnType<typeof api.call>>;

const everyone = { visibility: "connections" };
const onlyMe = { visibility: "private" };
const byLink = { visibility: "link" };
const ids = (...people: Person[]) => people.map((person) => person.id);
const chosen = (...people: Person[]) => ({
  visibility: "selected",
  people: ids(...people),
  groups: [],
});
const target = { minor: 300000, currency: "UAH" };
const reserved = { quantity: 1, showName: false, status: "reserved" };

const join = (groupId: string, { id }: Person) => api.sql`
  insert into group_members (group_id, user_id, role) values (${groupId}, ${id}, 'member')`;

/** Any call that has to work; a refusal fails here and not in the middle of a test. */
async function done(method: string, path: string, who: Person, body?: unknown) {
  const answer = await api.call(method, path, who, body);
  expect(answer.status, `${method} ${path}: ${JSON.stringify(answer.body)}`).toBeLessThan(300);
  return answer.body;
}
const made = async (who: Person, path: string, body: object) =>
  (await done("POST", path, who, body)).id as string;

async function group(owner: Person, ...members: Person[]) {
  const id = await made(owner, "groups", { name: "Сім’я", emoji: "🏠" });
  for (const member of members) await join(id, member);
  return id;
}
const list = (owner: Person, audience: object = everyone) =>
  made(owner, "wishlists", { title: "Мої бажання", audience });
const wish = (owner: Person, listId: string, values: object = {}) =>
  made(owner, `wishlists/${listId}/items`, { title: "Камера", ...values });
const linkOf = async (owner: Person, listId: string) =>
  (await done("GET", `wishlists/${listId}/share-link`, owner)).token as string;

/** A request to one of the servers; each has one connection, so only different ones can race. */
const ask = (on: number, method: string, path: string, who?: Person, body?: unknown) =>
  (servers[on] ?? api.call)(method, path, who, body);

const start = (who: Person, values: object, on = 0) =>
  ask(on, "POST", "pools", who, { target, groupId: null, ...values });
const started = (who: Person, values: object) =>
  made(who, "pools", { target, groupId: null, ...values });
const pledge = (who: Person, poolId: string, amountMinor: number | null, on = 0) =>
  ask(on, "PUT", `pools/${poolId}/pledge`, who, { amountMinor });
const pledged = (who: Person, poolId: string, amountMinor: number | null) =>
  done("PUT", `pools/${poolId}/pledge`, who, { amountMinor });
const become = (who: Person, poolId: string, status: string, on = 0) =>
  ask(on, "PATCH", `pools/${poolId}`, who, { status });
const out = (by: Person, poolId: string, who = by, on = 0) =>
  ask(on, "DELETE", `pools/${poolId}/members/${who.id}`, by);
const invite = (by: Person, poolId: string, people: Person[], on = 0) =>
  ask(on, "POST", `pools/${poolId}/members`, by, { people: ids(...people) });
const receive = (by: Person, poolId: string, from: Person, on = 0) =>
  ask(on, "PUT", `pools/${poolId}/members/${from.id}/received`, by, { received: true });
const claim = (who: Person, itemId: string, on = 0) =>
  ask(on, "PUT", `items/${itemId}/claim`, who, reserved);
const expel = (by: Person, groupId: string, who = by, on = 0) =>
  ask(on, "DELETE", `groups/${groupId}/members/${who.id}`, by);
const erase = (who: Person, on = 0) => ask(on, "DELETE", "me", who);
const merge = (into: Person, guest: Person, on = 0) =>
  ask(on, "POST", "me/merge-guest", into, { guestToken: guest.token });
const widen = (owner: Person, listId: string, audience: object, on = 0) =>
  ask(on, "PATCH", `wishlists/${listId}`, owner, { audience });

const read = async (who: Person, poolId: string) =>
  poolSchema.parse(await done("GET", `pools/${poolId}`, who));
const mine = async (who: Person) =>
  poolSummarySchema.array().parse(await done("GET", "pools", who));
const statuses = (answers: Answer[]) => answers.map((answer) => answer.status);

/** Waits until this many connections stand in line for a lock. */
const inLine = (waiting: number) =>
  vi.waitFor(async () => {
    const [row] = await api.sql`select count(*)::int as waiting from pg_stat_activity
      where datname = current_database() and wait_event_type = 'Lock'`;
    expect(row?.waiting).toBeGreaterThanOrEqual(waiting);
  }, 5000);

type Hold = (hold: postgres.TransactionSql) => Promise<unknown>;
const holdTurn: Hold = (hold) => hold`select pg_advisory_xact_lock(hashtextextended('claims', 0))`;
const holdList =
  (id: string): Hold =>
  (hold) =>
    hold`select 1 from wishlists where id = ${id} for update`;

/** Starts requests one after another behind a lock, each once the ones before it wait. */
async function behind(lock: Hold, ...requests: (() => Promise<Answer>)[]): Promise<Answer[]> {
  const answers: Promise<Answer>[] = [];
  await holder.begin(async (hold) => {
    await lock(hold);
    for (const request of requests) {
      answers.push(request());
      await inLine(answers.length);
    }
  });
  return Promise.all(answers);
}

/**
 * Every rule about pools that must hold at any moment, asked of the whole database and in
 * words of its own, not with the predicates of the API. Returns what is broken.
 */
async function broken(): Promise<string[]> {
  const reads = (person: string) =>
    api.sql.unsafe(`(l.owner_id = ${person}.id or case l.visibility
    when 'selected' then
      exists (select 1 from wishlist_people x join group_members a on a.user_id = x.user_id
        join group_members b on b.group_id = a.group_id and b.user_id = l.owner_id
        where x.wishlist_id = l.id and x.user_id = ${person}.id)
      or exists (select 1 from wishlist_groups x
        join group_members a on a.group_id = x.group_id and a.user_id = ${person}.id
        join group_members b on b.group_id = x.group_id and b.user_id = l.owner_id
        where x.wishlist_id = l.id)
    when 'connections' then
      exists (select 1 from group_members a join group_members b on b.group_id = a.group_id
        where a.user_id = ${person}.id and b.user_id = l.owner_id)
    when 'link' then
      exists (select 1 from link_grants x where x.wishlist_id = l.id and x.user_id = ${person}.id)
    else false end)`);
  const connected = (one: string, two: string) =>
    api.sql.unsafe(`exists (select 1 from group_members a
      join group_members b on b.group_id = a.group_id
      where a.user_id = ${one} and b.user_id = ${two})`);
  const rows = await api.sql<{ rule: string; pool: string }[]>`
    select 'the recipient does not own the list' as rule, p.id as pool from gift_pools p
      join items i on i.id = p.item_id join wishlists l on l.id = i.wishlist_id
      where l.owner_id <> p.recipient_id
    union all select 'the recipient is in it', p.id from gift_pools p
      join pool_members m on m.pool_id = p.id and m.user_id = p.recipient_id
    union all select 'open without an organizer', p.id from gift_pools p
      where p.status = 'open' and not exists (select 1 from pool_members m
        join profiles u on u.id = m.user_id
        where m.pool_id = p.id and m.user_id = p.organizer_id and m.left_at is null
          and not u.is_guest)
    union all select 'the organizer is out', p.id from gift_pools p
      where p.organizer_id is not null and not exists (select 1 from pool_members m
        where m.pool_id = p.id and m.user_id = p.organizer_id and m.left_at is null)
    union all select 'open for someone who is gone', p.id from gift_pools p
      join profiles u on u.id = p.recipient_id where p.status = 'open' and u.deleted_at is not null
    union all select 'a deleted account in it', m.pool_id from pool_members m
      join profiles u on u.id = m.user_id where u.deleted_at is not null
    union all select 'a guest without a group', m.pool_id from pool_members m
      join gift_pools p on p.id = m.pool_id join profiles u on u.id = m.user_id
      where m.left_at is null and u.is_guest and p.group_id is null
    union all select 'a member outside its group', m.pool_id from pool_members m
      join gift_pools p on p.id = m.pool_id
      where m.left_at is null and p.group_id is not null and not exists (
        select 1 from group_members g where g.group_id = p.group_id and g.user_id = m.user_id)
    union all select 'a member who may not read the wish', m.pool_id from pool_members m
      join gift_pools p on p.id = m.pool_id join profiles u on u.id = m.user_id
      join items i on i.id = p.item_id join wishlists l on l.id = i.wishlist_id
      where m.left_at is null and i.removed_at is null and l.removed_at is null
        and not ${reads("u")}
    union all select 'a member who knows neither', m.pool_id from pool_members m
      join gift_pools p on p.id = m.pool_id join profiles r on r.id = p.recipient_id
      where m.left_at is null and p.item_id is null and r.deleted_at is null
        and not ${connected("m.user_id", "p.recipient_id")}
        and not ${connected("m.user_id", "p.organizer_id")}
    union all select 'an organizer who does not know the recipient', p.id from gift_pools p
      join profiles r on r.id = p.recipient_id
      where p.item_id is null and p.organizer_id is not null and r.deleted_at is null
        and not ${connected("p.organizer_id", "p.recipient_id")}
    union all select 'two pools for one wish', (array_agg(p.id))[1] from gift_pools p
      where p.item_id is not null and p.status <> 'cancelled'
      group by p.item_id having count(*) > 1
    union all select 'a claim beside a pool', p.id from gift_pools p
      join claims c on c.item_id = p.item_id where p.status <> 'cancelled'
    union all select 'received without a pledge', m.pool_id from pool_members m
      where m.received_at is not null and m.pledge_minor is null
    union all select 'nobody was ever in it', p.id from gift_pools p
      where not exists (select 1 from pool_members m where m.pool_id = p.id)`;
  // what is wrong is said once, and is gone for the next test
  const found = [...new Set(rows.map((row) => row.rule))].toSorted();
  if (rows.length)
    await api.sql`delete from gift_pools where id in ${api.sql(rows.map((r) => r.pool))}`;
  return found;
}

/** A recipient with a wish, and four friends of one group who can read it; a guest is one. */
async function family(audience: object = everyone) {
  const [host, olya, taras] = [
    await api.person("Мама"),
    await api.person("Оля"),
    await api.person("Тарас"),
  ];
  const [andrii, ira] = [await api.person("Андрій"), await api.person("Ірина")];
  const guest = await api.person("Гість", { guest: true });
  const groupId = await group(host, olya, taras, andrii, ira, guest);
  const listId = await list(olya, audience);
  const itemId = await wish(olya, listId);
  return { host, olya, taras, andrii, ira, guest, groupId, listId, itemId };
}
/** The same with a pool that Taras runs, bound to the group, with Andrii and the guest in it. */
async function pooled() {
  const world = await family();
  const { taras, andrii, guest, groupId, itemId } = world;
  const poolId = await started(taras, { itemId, groupId, people: ids(andrii, guest) });
  return { ...world, poolId };
}

describe("the check of every rule", () => {
  it("notices when one is broken behind the API’s back", async () => {
    const one = await pooled();
    expect(await broken()).toEqual([]);
    await api.sql`delete from group_members where user_id = ${one.andrii.id}`;
    expect(await broken()).toEqual([
      "a member outside its group",
      "a member who may not read the wish",
    ]);
    const two = await pooled();
    await api.sql`update gift_pools set group_id = null where id = ${two.poolId}`;
    await api.sql`update pool_members set left_at = now() where user_id = ${two.taras.id}`;
    expect(await broken()).toEqual([
      "a guest without a group",
      "open without an organizer",
      "the organizer is out",
    ]);
    const three = await family();
    const named = { recipientId: three.olya.id, title: "Квиток" };
    await started(three.taras, { ...named, people: ids(three.andrii) });
    await api.sql`delete from group_members where user_id = ${three.taras.id}`;
    expect(await broken()).toEqual([
      "a member who knows neither",
      "an organizer who does not know the recipient",
    ]);
  });
});

describe("a wish that several want at once", () => {
  it("goes to one of many who start a pool or claim it in the same moment (FR-024)", async () => {
    for (let round = 0; round < 6; round += 1) {
      const { host, taras, andrii, ira, guest, itemId, groupId } = await family();
      const answers = await Promise.all([
        start(taras, { itemId, people: ids(ira, andrii) }, 0),
        start(host, { itemId, groupId, people: ids(guest, taras) }, 1),
        claim(andrii, itemId, 2),
        start(ira, { itemId, people: ids(taras, host) }, 3),
        claim(guest, itemId, 4),
      ]);
      expect(statuses(answers).filter((status) => status < 300)).toHaveLength(1);
      expect(statuses(answers).filter((status) => status === 409)).toHaveLength(4);
      expect(await broken()).toEqual([]);
    }
  }, 30_000);

  it("is free for the next one only once the cancellation is written", async () => {
    const { taras, andrii, ira, itemId, poolId } = await pooled();
    const [cancelled, taken] = await behind(
      holdTurn,
      () => become(taras, poolId, "cancelled", 1),
      () => start(ira, { itemId, people: ids(andrii) }, 2),
    );
    expect([cancelled?.status, taken?.status]).toEqual([200, 201]);
    // the cancelled one cannot come back beside it
    expect((await become(taras, poolId, "open")).status).toBe(409);
    expect(await broken()).toEqual([]);
  });
});

describe("a pledge that arrives while its place ends", () => {
  type World = Awaited<ReturnType<typeof pooled>>;
  /** Each takes Andrii’s place, or the pool, away. */
  const endings: Record<string, (world: World, on: number) => Promise<Answer>> = {
    "the pool is cancelled": ({ taras, poolId }, on) => become(taras, poolId, "cancelled", on),
    "the pool is bought": ({ taras, poolId }, on) => become(taras, poolId, "bought", on),
    "they are taken out": ({ taras, andrii, poolId }, on) => out(taras, poolId, andrii, on),
    "they lose the group": ({ host, andrii, groupId }, on) => expel(host, groupId, andrii, on),
    "the group is deleted": ({ host, groupId }, on) => ask(on, "DELETE", `groups/${groupId}`, host),
    "the list closes": ({ olya, listId }, on) => widen(olya, listId, onlyMe, on),
    "the recipient is deleted": ({ olya }, on) => erase(olya, on),
  };

  it.each(Object.keys(endings))("when %s first, it is refused; before, it counts", async (name) => {
    const ending = endings[name] as (world: World, on: number) => Promise<Answer>;
    const late = await pooled();
    const refused = await behind(
      holdTurn,
      () => ending(late, 1),
      () => pledge(late.andrii, late.poolId, 500, 2),
    );
    expect(refused[0]?.status).toBeLessThan(300);
    expect([404, 409]).toContain(refused[1]?.status);
    const early = await pooled();
    const taken = await behind(
      holdTurn,
      () => pledge(early.andrii, early.poolId, 500, 2),
      () => ending(early, 1),
    );
    expect(taken[0]?.status).toBe(204);
    expect(taken[1]?.status).toBeLessThan(300);

    const [none, some] = [late, early].map(
      ({ poolId, andrii }) => api.sql`select pledge_minor from pool_members
        where pool_id = ${poolId} and user_id = ${andrii.id}`,
    );
    expect(await none).toEqual([{ pledge_minor: null }]);
    expect(await some).toEqual([{ pledge_minor: 500 }]);
    expect(await broken()).toEqual([]);
  });

  it("leaves nothing of an account that is deleted meanwhile", async () => {
    for (let round = 0; round < 6; round += 1) {
      const { taras, andrii, poolId } = await pooled();
      const answers = await Promise.all([
        pledge(andrii, poolId, 500, 1),
        erase(andrii, 2),
        invite(taras, poolId, [andrii], 3),
        receive(taras, poolId, andrii, 4),
      ]);
      expect(answers[1]?.status).toBe(204);
      expect([204, 401]).toContain(answers[0]?.status);
      expect([201, 400]).toContain(answers[2]?.status);
      expect([204, 404, 409]).toContain(answers[3]?.status);
      expect((await read(taras, poolId)).pledgedMinor).toBe(0);
      expect(await broken()).toEqual([]);
    }
  }, 30_000);
});

describe("an organizer who goes while others go too", () => {
  it("is followed by whoever is still there, however many leave together", async () => {
    for (let round = 0; round < 4; round += 1) {
      const { host, taras, andrii, ira, groupId, itemId } = await family();
      const poolId = await started(taras, { itemId, people: ids(andrii, ira, host) });
      const answers = await behind(
        holdTurn,
        () => out(taras, poolId, taras, 0),
        () => expel(andrii, groupId, andrii, 1),
        () => erase(ira, 2),
      );
      expect(statuses(answers)).toEqual([204, 204, 204]);
      expect(await read(host, poolId)).toMatchObject({
        status: "open",
        organizer: { userId: host.id },
      });
      expect(await broken()).toEqual([]);
    }
  }, 30_000);

  it("and the last of them cancels it, once, and frees the wish", async () => {
    for (let round = 0; round < 6; round += 1) {
      const { host, taras, andrii, ira, groupId, itemId } = await family();
      const poolId = await started(taras, { itemId, people: ids(andrii, ira) });
      const answers = await Promise.all([
        out(taras, poolId, taras, 0),
        expel(host, groupId, andrii, 1),
        out(ira, poolId, ira, 2),
      ]);
      expect(statuses(answers)).toEqual([204, 204, 204]);
      const [pool] = await api.sql`select status, organizer_id from gift_pools
        where id = ${poolId}`;
      expect(pool).toEqual({ status: "cancelled", organizer_id: null });
      expect((await claim(host, itemId)).status).toBe(204);
      expect(await broken()).toEqual([]);
    }
  }, 30_000);

  it.each(["merges the guest beside them", "deletes their account"])(
    "while the only heir %s, in either order",
    async (name) => {
      for (const first of ["heir", "organizer"]) {
        const { taras, andrii, guest, poolId } = await pooled();
        await pledged(guest, poolId, 70);
        const leaves = () => out(taras, poolId, taras, 1);
        const merges = name.startsWith("merges");
        const heir = () => (merges ? merge(andrii, guest, 2) : erase(andrii, 2));
        const both = first === "heir" ? [heir, leaves] : [leaves, heir];
        const answers = await behind(holdTurn, ...both);
        expect(statuses(answers)).toEqual([204, 204]);
        if (merges) {
          expect(await read(andrii, poolId)).toMatchObject({
            status: "open",
            organizer: { userId: andrii.id },
            pledgedMinor: 70,
          });
        } else {
          expect(await read(guest, poolId)).toMatchObject({ status: "cancelled", organizer: null });
        }
        expect(await broken()).toEqual([]);
      }
    },
    20_000,
  );

  it("cannot do anything more with the pool once the turn has passed", async () => {
    const { taras, andrii, ira, guest, poolId } = await pooled();
    await pledged(guest, poolId, 70);
    const [left, ...late] = await behind(
      holdTurn,
      () => out(taras, poolId, taras, 1),
      () => invite(andrii, poolId, [ira], 2),
      () => receive(andrii, poolId, guest, 3),
      () => become(andrii, poolId, "bought", 4),
    );
    // the heir asked before they were one, and is one by the time it is judged
    expect([left?.status, ...statuses(late)]).toEqual([204, 201, 204, 200]);
    for (const answer of [
      await become(taras, poolId, "cancelled"),
      await invite(taras, poolId, [ira]),
      await receive(taras, poolId, guest),
      await pledge(taras, poolId, 5),
    ]) {
      expect(answer.status).toBe(404);
    }
    expect(await broken()).toEqual([]);
  });
});

/**
 * Whoever has the turn may wait for nothing (turn.ts). Cancelling a pool as its organizer goes
 * is the second change to that row in one transaction, and for such a row Postgres checks all
 * its references again: it asks for the wish, the recipient and, at the end, the group. Each is
 * held here by someone who stands in line for the turn.
 */
describe("a pool that ends with its organizer waits for nobody", () => {
  type World = Awaited<ReturnType<typeof pooled>>;
  const inLineForTurn: Record<string, [(world: World, on: number) => Promise<Answer>, number[]]> = {
    "someone is removed from its group": [
      ({ host, ira, groupId }, on) => expel(host, groupId, ira, on),
      [204],
    ],
    "someone wants to start another pool for the wish": [
      ({ ira, host, itemId }, on) => start(ira, { itemId, people: ids(host) }, on),
      [201],
    ],
    "its recipient merges a guest": [({ olya, guest }, on) => merge(olya, guest, on), [204]],
  };

  it.each(Object.keys(inLineForTurn))("while %s", async (name) => {
    const [other, expected] = inLineForTurn[name] as (typeof inLineForTurn)[string];
    const world = await pooled();
    const { taras, andrii, poolId } = world;
    // only the guest is left beside the organizer
    await done("DELETE", `pools/${poolId}/members/${andrii.id}`, taras);
    const answers = await behind(
      holdTurn,
      () => out(taras, poolId, taras, 1),
      () => other(world, 2),
    );
    expect(statuses(answers)).toEqual([204, ...expected]);
    expect(await broken()).toEqual([]);
  });
});

describe("a merge that turns a member into the recipient", () => {
  /** The guest’s wish has a pool with Andrii in it, and he is about to become its owner. */
  async function turning() {
    const world = await family();
    const { taras, andrii, ira, guest, groupId } = world;
    const theirs = await list(guest);
    const [wanted, free] = [await wish(guest, theirs), await wish(guest, theirs)];
    const poolId = await started(andrii, { itemId: wanted, groupId, people: ids(taras, ira) });
    return { ...world, theirs, wanted, free, poolId };
  }
  type World = Awaited<ReturnType<typeof turning>>;

  const steps: Record<string, (world: World, on: number) => Promise<Answer>> = {
    pledges: ({ andrii, poolId }, on) => pledge(andrii, poolId, 500, on),
    "is invited to another pool for the guest": ({ taras, andrii, guest, groupId }, on) =>
      start(taras, { recipientId: guest.id, title: "Квиток", groupId, people: ids(andrii) }, on),
    "starts a pool for the guest’s wish": ({ andrii, taras, free }, on) =>
      start(andrii, { itemId: free, people: ids(taras) }, on),
    "is asked into a pool for the guest’s wish": ({ taras, andrii, ira, free }, on) =>
      start(taras, { itemId: free, people: ids(ira, andrii) }, on),
    "invites someone": ({ andrii, host, poolId }, on) => invite(andrii, poolId, [host], on),
    "marks it bought": ({ andrii, poolId }, on) => become(andrii, poolId, "bought", on),
    leaves: ({ andrii, poolId }, on) => out(andrii, poolId, andrii, on),
    "is gone from the group": ({ host, andrii, groupId }, on) => expel(host, groupId, andrii, on),
    "claims the free wish": ({ andrii, free }, on) => claim(andrii, free, on),
  };

  it.each(Object.keys(steps))(
    "while Andrii %s",
    async (name) => {
      const step = steps[name] as (world: World, on: number) => Promise<Answer>;
      // the turn is held; and the guest’s list, where whoever reads the wish waits first
      for (const lock of [() => holdTurn, ({ theirs }: World) => holdList(theirs)]) {
        for (const mergeFirst of [true, false]) {
          const world = await turning();
          const { andrii, guest } = world;
          let answers: Promise<Answer>[] = [];
          await holder.begin(async (hold) => {
            await lock(world)(hold);
            const both = [() => merge(andrii, guest, 1), () => step(world, 2)];
            for (const request of mergeFirst ? both : both.toReversed()) {
              answers.push(request());
              await new Promise((resolve) => setTimeout(resolve, 60));
            }
          });
          if (!mergeFirst) answers = answers.toReversed();
          const [merged, other] = await Promise.all(answers);
          expect(merged?.status).toBe(204);
          expect(other?.status, JSON.stringify(other?.body)).toBeLessThan(500);
          expect(await broken()).toEqual([]);
          const inOne = await api.sql`select 1 from pool_members m
          join gift_pools p on p.id = m.pool_id
          where m.user_id = ${andrii.id} and p.recipient_id = ${andrii.id}`;
          expect(inOne).toHaveLength(0);
          // the recipient sees none of them, whatever was on its way
          expect(await mine(andrii)).toEqual([]);
        }
      }
    },
    20_000,
  );
});

describe("cleanup of a guest who is in a pool (FR-014)", () => {
  const run = (on: number) =>
    ask(on, "GET", "maintenance/cleanup", { id: "", token: "cron-test-secret" });
  const forgetSeen = (guest: Person) => api.sql`update profiles
    set created_at = now() - interval '120 days', last_seen_at = now() - interval '91 days'
    where id = ${guest.id}`;

  it("meets whatever happens to that pool, and leaves no trace of the guest", async () => {
    const meetings: Record<
      string,
      (world: Awaited<ReturnType<typeof pooled>>, on: number) => Promise<Answer>
    > = {
      received: ({ taras, guest, poolId }, on) => receive(taras, poolId, guest, on),
      "taken out": ({ taras, guest, poolId }, on) => out(taras, poolId, guest, on),
      invited: ({ taras, guest, poolId }, on) => invite(taras, poolId, [guest], on),
      "passed on": ({ taras, poolId }, on) => out(taras, poolId, taras, on),
      "group gone": ({ host, groupId }, on) => ask(on, "DELETE", `groups/${groupId}`, host),
      removed: ({ host, guest, groupId }, on) => expel(host, groupId, guest, on),
      merged: ({ andrii, guest }, on) => merge(andrii, guest, on),
      "another pool": ({ taras, olya, guest, groupId }, on) =>
        start(taras, { recipientId: olya.id, title: "Інше", groupId, people: ids(guest) }, on),
    };
    for (const [name, meeting] of Object.entries(meetings)) {
      for (const lock of [
        holdTurn,
        (hold: postgres.TransactionSql) => hold`lock table profiles in exclusive mode`,
        (hold: postgres.TransactionSql) => hold`lock table group_members in exclusive mode`,
      ]) {
        const world = await pooled();
        await pledged(world.guest, world.poolId, 70);
        await forgetSeen(world.guest);
        const answers: Promise<Answer>[] = [];
        await holder.begin(async (hold) => {
          await lock(hold);
          answers.push(run(1), meeting(world, 2));
          await new Promise((resolve) => setTimeout(resolve, 60));
        });
        const [cleaned, other] = await Promise.all(answers);
        expect(cleaned?.status, name).toBe(200);
        expect(other?.status, `${name}: ${JSON.stringify(other?.body)}`).toBeLessThan(500);
        const [profile] = await api.sql`select deleted_at from profiles
          where id = ${world.guest.id}`;
        expect(profile?.deleted_at, name).not.toBeNull();
        expect(await broken(), name).toEqual([]);
      }
    }
  }, 60_000);
});

describe("a pool that is being written while the wish changes", () => {
  type World = Awaited<ReturnType<typeof family>> & { other: string };
  const changes: Record<string, (world: World, on: number) => Promise<Answer>> = {
    "moves to a private list": ({ olya, itemId, other }, on) =>
      ask(on, "PATCH", `items/${itemId}`, olya, { wishlistId: other }),
    "is for someone else now": ({ olya, ira, listId }, on) => widen(olya, listId, chosen(ira), on),
    "is removed": ({ olya, itemId }, on) => ask(on, "DELETE", `items/${itemId}`, olya),
    "is removed with its list": ({ olya, listId }, on) =>
      ask(on, "DELETE", `wishlists/${listId}`, olya),
    "ends with its owner": ({ olya }, on) => erase(olya, on),
  };

  const world = async () => {
    const base = await family();
    return { ...base, other: await list(base.olya, onlyMe) };
  };

  it.each(Object.keys(changes))("and then the wish %s", async (name) => {
    const change = changes[name] as (typeof changes)[string];
    const here = await world();
    const { taras, andrii, itemId, listId } = here;
    const [begun, changed] = await behind(
      holdList(listId),
      () => start(taras, { itemId, people: ids(andrii) }, 1),
      () => change(here, 2),
    );
    expect(changed?.status).toBeLessThan(300);
    expect([201, 404, 409]).toContain(begun?.status);
    // what its owner took off the list goes on; a list that closed ends it
    const status = name.startsWith("is removed") ? "open" : "cancelled";
    expect(await api.sql`select status from gift_pools where item_id = ${itemId}`).toEqual([
      { status },
    ]);
    const open = (await mine(taras)).filter((pool) => pool.status === "open");
    expect(open).toHaveLength(status === "open" ? 1 : 0);
    expect(await broken()).toEqual([]);
  });

  it.each(Object.keys(changes))("just after the wish %s", async (name) => {
    const change = changes[name] as (typeof changes)[string];
    const here = await world();
    const { taras, andrii, itemId, listId } = here;
    const [changed, begun] = await behind(
      holdList(listId),
      () => change(here, 1),
      () => start(taras, { itemId, people: ids(andrii) }, 2),
    );
    expect(changed?.status).toBeLessThan(300);
    // an audience is looked at once before it is written, so a pool may slip in and end then
    const slips = name.startsWith("is for") ? [201] : [];
    expect([404, 409, ...slips]).toContain(begun?.status);
    expect((await mine(taras)).filter((pool) => pool.status === "open")).toEqual([]);
    expect(await broken()).toEqual([]);
  });

  it("asks someone who opens the link at that moment, or refuses, and never half", async () => {
    for (const first of ["open", "pool"]) {
      const { olya, taras, ira, listId, itemId } = await family(byLink);
      const token = await linkOf(olya, listId);
      await done("POST", "shared", taras, { token });
      const opens = () => ask(1, "POST", "shared", ira, { token });
      const begins = () => start(taras, { itemId, people: ids(ira) }, 2);
      const answers = await behind(
        holdTurn,
        ...(first === "open" ? [opens, begins] : [begins, opens]),
      );
      expect(statuses(answers)).toEqual(first === "open" ? [200, 201] : [400, 200]);
      expect(await broken()).toEqual([]);
    }
  });

  it("keeps nobody who came through a link that is reset at that moment", async () => {
    for (let round = 0; round < 6; round += 1) {
      const { olya, taras, ira, andrii, listId, itemId } = await family(byLink);
      const token = await linkOf(olya, listId);
      for (const who of [taras, andrii]) await done("POST", "shared", who, { token });
      const answers = await Promise.all([
        start(taras, { itemId, people: ids(andrii) }, 1),
        ask(2, "POST", `wishlists/${listId}/share-link/reset`, olya),
        ask(3, "POST", "shared", ira, { token }),
      ]);
      expect(answers[1]?.status).toBeLessThan(300);
      for (const { status } of answers) expect(status).toBeLessThan(500);
      expect(await broken()).toEqual([]);
      expect([...(await mine(taras)), ...(await mine(andrii))]).toEqual([]);
    }
  }, 30_000);
});

/** One world in which every step below can be taken, alone or at the same moment as another. */
async function crowd() {
  const base = await pooled();
  const { host, olya, taras, andrii, ira, guest, groupId, listId, poolId } = base;
  await pledged(andrii, poolId, 500);
  await pledged(guest, poolId, 70);
  const second = await group(olya, taras, andrii);
  const free = await wish(olya, listId);
  const linkList = await list(olya, byLink);
  const linked = await wish(olya, linkList);
  const token = await linkOf(olya, linkList);
  for (const who of [taras, andrii]) await done("POST", "shared", who, { token });
  const byLinkPool = await started(andrii, { itemId: linked, people: ids(taras) });
  const named = { recipientId: olya.id, title: "Квиток" };
  const namedPool = await started(taras, { ...named, groupId: second, people: ids(andrii) });
  const guestList = await list(guest);
  const guestWish = await wish(guest, guestList);
  const guestFree = await wish(guest, guestList);
  const guestPool = await started(andrii, { itemId: guestWish, groupId, people: ids(taras, host) });
  await pledged(andrii, guestPool, 30);
  return {
    ...base,
    second,
    free,
    linkList,
    linked,
    token,
    byLinkPool,
    namedPool,
    guestList,
    guestWish,
    guestFree,
    guestPool,
    ira,
  };
}
type Crowd = Awaited<ReturnType<typeof crowd>>;
type Step = (world: Crowd, on: number) => Promise<Answer>;

/** What writes a pool, or a claim beside one. */
const writes: Record<string, Step> = {
  "start on the free wish": ({ taras, andrii, ira, free }, on) =>
    start(taras, { itemId: free, people: ids(andrii, ira) }, on),
  "start with the guest": ({ ira, guest, andrii, free, groupId }, on) =>
    start(ira, { itemId: free, groupId, people: ids(guest, andrii) }, on),
  "start for the guest": ({ taras, andrii, guestFree }, on) =>
    start(taras, { itemId: guestFree, people: ids(andrii) }, on),
  "start for something else": ({ andrii, olya, taras, second }, on) =>
    start(andrii, { recipientId: olya.id, title: "Ще", groupId: second, people: ids(taras) }, on),
  "claim the free wish": ({ andrii, free }, on) => claim(andrii, free, on),
  pledge: ({ andrii, poolId }, on) => pledge(andrii, poolId, 900, on),
  "the guest pledges": ({ guest, poolId }, on) => pledge(guest, poolId, null, on),
  "invite more": ({ taras, ira, host, poolId }, on) => invite(taras, poolId, [ira, host], on),
  "pass it on": ({ taras, poolId }, on) => out(taras, poolId, taras, on),
  "take the guest out": ({ taras, guest, poolId }, on) => out(taras, poolId, guest, on),
  buy: ({ taras, poolId }, on) => become(taras, poolId, "bought", on),
  cancel: ({ andrii, guestPool }, on) => become(andrii, guestPool, "cancelled", on),
};
/** What gives access, or takes it away. */
const changes: Record<string, Step> = {
  "leave the group": ({ taras, groupId }, on) => expel(taras, groupId, taras, on),
  "remove a member": ({ host, andrii, groupId }, on) => expel(host, groupId, andrii, on),
  "remove the guest": ({ host, guest, groupId }, on) => expel(host, groupId, guest, on),
  "delete the group": ({ host, groupId }, on) => ask(on, "DELETE", `groups/${groupId}`, host),
  "delete the other group": ({ olya, second }, on) => ask(on, "DELETE", `groups/${second}`, olya),
  "delete the organizer": ({ taras }, on) => erase(taras, on),
  "delete the heir": ({ andrii }, on) => erase(andrii, on),
  "delete the recipient": ({ olya }, on) => erase(olya, on),
  "delete the guest": ({ guest }, on) => erase(guest, on),
  "delete the owner of the group": ({ host }, on) => erase(host, on),
  "merge the guest into the heir": ({ andrii, guest }, on) => merge(andrii, guest, on),
  "merge the guest into the recipient": ({ olya, guest }, on) => merge(olya, guest, on),
  "choose one reader": ({ olya, ira, listId }, on) => widen(olya, listId, chosen(ira), on),
  "move the wish": ({ olya, itemId, linkList }, on) =>
    ask(on, "PATCH", `items/${itemId}`, olya, { wishlistId: linkList }),
  "remove the wish": ({ olya, itemId }, on) => ask(on, "DELETE", `items/${itemId}`, olya),
  "remove the list": ({ olya, listId }, on) => ask(on, "DELETE", `wishlists/${listId}`, olya),
  "reset the link": ({ olya, linkList }, on) =>
    ask(on, "POST", `wishlists/${linkList}/share-link/reset`, olya),
  "open the link": ({ ira, token }, on) => ask(on, "POST", "shared", ira, { token }),
};
const steps = { ...writes, ...changes };

const meetings = ["turn", "profiles", "group_members", "wishlists", "items", "groups"] as const;
const pairs = Object.keys(steps).flatMap((one, index) =>
  Object.keys(steps)
    .slice(index)
    .map((two) => [one, two] as const),
);
/**
 * All 465 pairs at all six meetings take twenty minutes, so a run takes a sixth of the pairs,
 * each once. `POOL_RACES=all` runs them all.
 */
const everything = process.env.POOL_RACES === "all";

/** The same numbers for the same seed, so a sequence that fails can be taken again. */
function dice(seed: number) {
  let state = seed;
  return (sides: number) => {
    state = (state * 48271) % 2147483647;
    return state % sides;
  };
}

describe("every two steps at the same moment", () => {
  // what is held lets both steps run up to it, and then go on together
  it.each(meetings)(
    "meeting at %s",
    async (where) => {
      const failed: string[] = [];
      const here = pairs.filter(
        (_, index) => everything || meetings[index % (6 * meetings.length)] === where,
      );
      for (const pair of here) {
        const world = await crowd();
        let answers: Promise<Answer | undefined>[] = [];
        await holder.begin(async (hold) => {
          if (where === "turn") await holdTurn(hold);
          else await hold`lock table ${hold(where)} in exclusive mode`;
          answers = pair.map((name, index) => Promise.resolve(steps[name]?.(world, index + 1)));
          await new Promise((resolve) => setTimeout(resolve, 25));
        });
        const said = (await Promise.all(answers)).map((answer) => answer?.status ?? 0);
        const wrong = await broken();
        if (wrong.length || said.some((status) => status < 200 || status >= 500)) {
          failed.push([...pair, ...said, ...wrong].join(" | "));
        }
      }
      expect(failed).toEqual([]);
    },
    everything ? 3_600_000 : 60_000,
  );
});

describe("four steps at the same moment", () => {
  it(
    "never wait for each other in a circle, and never break a rule",
    async () => {
      const names = Object.keys(steps);
      const failed: string[] = [];
      for (let seed = 1; seed <= (everything ? 600 : 25); seed += 1) {
        const roll = dice(seed * 104729);
        const taken = [1, 2, 3, 4].map(() => names[roll(names.length)] ?? "");
        const world = await crowd();
        const answers = await Promise.all(
          taken.map((name, on) => Promise.resolve(steps[name]?.(world, on + 1))),
        );
        const wrong = await broken();
        if (wrong.length || !answers.every((answer) => answer && answer.status < 500)) {
          const said = taken.map((name, on) => `${name} ${answers[on]?.status}`);
          failed.push([`seed ${seed}`, ...said, ...wrong].join(" | "));
        }
      }
      expect(failed).toEqual([]);
    },
    everything ? 1_800_000 : 60_000,
  );
});

/** A request as it is on the wire, without the time in it. */
async function raw(method: string, path: string, who: Person | undefined, body?: string) {
  const response = await fetch(`${await api.app.getUrl()}/api/${path}`, {
    method,
    headers: {
      ...(who && { authorization: `Bearer ${who.token}` }),
      "content-type": "application/json",
    },
    ...(body !== undefined && { body }),
  });
  const headers = Object.fromEntries(response.headers);
  delete headers.date;
  return { status: response.status, headers, text: await response.text() };
}

/** Every route of one pool, with bodies that are right, wrong and no JSON at all. */
const poolRoutes = (poolId: string, other: string, itself: string) =>
  [
    ["GET", `pools/${poolId}`],
    ["HEAD", `pools/${poolId}`],
    ["GET", `pools/${poolId.toUpperCase()}`],
    ["PATCH", `pools/${poolId}`, '{"status":"cancelled"}'],
    ["PATCH", `pools/${poolId}`, '{"targetMinor":1}'],
    ["PATCH", `pools/${poolId}`, '{"status":"gone"}'],
    ["PATCH", `pools/${poolId}`, "{"],
    ["POST", `pools/${poolId}/members`, `{"people":["${other}"]}`],
    ["POST", `pools/${poolId}/members`, `{"people":["${itself}"]}`],
    ["POST", `pools/${poolId}/members`, `{"people":["${randomUUID()}"]}`],
    ["POST", `pools/${poolId}/members`, '{"people":[]}'],
    ["PUT", `pools/${poolId}/pledge`, '{"amountMinor":5}'],
    ["PUT", `pools/${poolId}/pledge`, '{"amountMinor":null}'],
    ["PUT", `pools/${poolId}/pledge`, '{"amountMinor":0}'],
    ["PUT", `pools/${poolId}/members/${other}/received`, '{"received":true}'],
    ["PUT", `pools/${poolId}/members/${itself}/received`, '{"received":true}'],
    ["DELETE", `pools/${poolId}/members/${other}`],
    ["DELETE", `pools/${poolId}/members/${itself}`],
    ["DELETE", `pools/${poolId}/members/nobody`],
  ] as const;

describe("the recipient cannot find out (FR-002, FR-003)", () => {
  it.each([false, true])(
    "from any route of a pool: each byte is as for one that does not exist (a guest: %s)",
    async (asGuest) => {
      const { host, olya, taras, andrii, guest, groupId } = await family();
      const [recipient, giver] = asGuest ? [guest, host] : [olya, guest];
      const itemId = await wish(recipient, await list(recipient));
      const named = { recipientId: recipient.id, title: "Квиток" };
      const pools = [
        await started(taras, { itemId, groupId, people: ids(andrii, giver) }),
        await started(taras, { ...named, people: ids(andrii) }),
        await started(taras, { ...named, groupId, people: ids(andrii) }),
      ];
      for (const poolId of pools) await pledged(andrii, poolId, 500);
      await become(taras, pools[1] ?? "", "bought");
      await become(taras, pools[2] ?? "", "cancelled");
      const all = async (poolId: string) => {
        const answers = [];
        for (const [method, path, body] of poolRoutes(poolId, andrii.id, recipient.id)) {
          answers.push(await raw(method, path, recipient, body));
        }
        return answers;
      };

      const missing = await all(randomUUID());

      expect(new Set(missing.map((answer) => answer.status))).toEqual(new Set([400, 404]));
      for (const poolId of pools) expect(await all(poolId)).toEqual(missing);
      expect((await read(andrii, pools[0] ?? "")).pledgedMinor).toBe(500);
    },
  );

  it("by trying to start a pool for themselves: one answer for every wish they have", async () => {
    const { olya, taras, andrii, ira, groupId, listId, itemId } = await family();
    const wishes = [itemId];
    while (wishes.length < 4) wishes.push(await wish(olya, listId));
    const [, opened, bought, claimed] = wishes as [string, string, string, string];
    await started(taras, { itemId: opened, people: ids(andrii) });
    await become(taras, await started(taras, { itemId: bought, people: ids(ira) }), "bought");
    await claim(andrii, claimed);
    const tries = async (id: string) => {
      const answers = [await raw("GET", `items/${id}/pool-invitees`, olya)];
      for (const people of [ids(andrii), ids(taras), ids(olya), [randomUUID()]]) {
        for (const bound of [null, groupId, randomUUID()]) {
          const body = JSON.stringify({ itemId: id, target, groupId: bound, people });
          answers.push(await raw("POST", "pools", olya, body));
        }
      }
      return answers;
    };
    const missing = await tries(randomUUID());
    expect(new Set(missing.map((answer) => answer.status))).toEqual(new Set([404]));
    for (const id of wishes) expect(await tries(id)).toEqual(missing);
  });

  it("from what an ending answers, whether it ends pools or nothing", async () => {
    /** What each way out says, in a new world with or without pools for that person. */
    const ways: Record<string, (world: Awaited<ReturnType<typeof world_>>) => Promise<Answer>> = {
      "a guest leaves the group": ({ guest, groupId }) => expel(guest, groupId),
      "a guest deletes themselves": ({ guest }) => erase(guest),
      "a guest is merged into someone who gave to them": ({ taras, guest }) => merge(taras, guest),
      "an owner merges a guest who gave to them": ({ olya, guest }) => merge(olya, guest),
      "an owner leaves the group": ({ olya, groupId }) => expel(olya, groupId),
      "an owner closes the list": ({ olya, listId }) => widen(olya, listId, onlyMe),
      "an owner removes the wish": ({ olya, itemId }) => ask(0, "DELETE", `items/${itemId}`, olya),
      "an owner removes the list": ({ olya, listId }) =>
        ask(0, "DELETE", `wishlists/${listId}`, olya),
      "an owner removes a member from their group": ({ olya, taras, own }) =>
        expel(olya, own, taras),
      "an owner deletes their group": ({ olya, own }) => ask(0, "DELETE", `groups/${own}`, olya),
      "an owner deletes themselves": ({ olya }) => erase(olya),
    };
    async function world_(withPools: boolean) {
      const world = await family();
      const { olya, taras, andrii, guest, groupId, itemId } = world;
      const own = await group(olya, taras, guest);
      const theirs = await wish(guest, await list(guest));
      if (withPools) {
        await started(taras, { itemId, groupId, people: ids(andrii, guest) });
        await started(taras, { itemId: theirs, people: ids(andrii) });
        for (const recipient of [olya, guest]) {
          const named = { recipientId: recipient.id, title: "Квиток", groupId: own };
          const others = recipient === olya ? guest : olya;
          const poolId = await started(taras, { ...named, people: ids(others) });
          await pledged(others, poolId, 5);
          await become(taras, await started(taras, { ...named, people: ids(others) }), "bought");
        }
      }
      return { ...world, own };
    }
    for (const [name, way] of Object.entries(ways)) {
      const said = [];
      for (const withPools of [false, true]) {
        const { status, headers, body } = await way(await world_(withPools));
        const { date: _date, etag: _etag, ...rest } = headers;
        const text = JSON.stringify(body ?? "").replaceAll(/[\da-f]{8}-[\da-f-]{27}/g, "id");
        said.push({ status, rest, text });
      }
      expect(said[1], name).toEqual(said[0]);
      expect(said[0]?.status, name).toBeLessThan(300);
      expect(await broken(), name).toEqual([]);
    }
  }, 30_000);

  it("from their own pools for others, which look and sort the same", async () => {
    const { olya, taras, andrii, ira, itemId } = await family();
    const named = { recipientId: ira.id, title: "Квиток", people: ids(taras) };
    const own = [await started(olya, named), await started(olya, named)];
    const before = await raw("GET", "pools", olya);
    const poolId = await started(taras, { itemId, people: ids(andrii, ira) });
    await started(andrii, { recipientId: olya.id, title: "Ще", people: ids(ira, taras) });
    await pledged(andrii, poolId, 500);

    expect(await raw("GET", "pools", olya)).toEqual(before);
    expect((await mine(olya)).map((pool) => pool.id)).toEqual(own.toReversed());
  });

  it("when a merge makes them the owner: what they saw of a pool is gone at once", async () => {
    const { taras, andrii, guest, groupId } = await family();
    const listId = await list(guest);
    const itemId = await wish(guest, listId);
    const poolId = await started(andrii, { itemId, groupId, people: ids(taras) });
    expect((await merge(andrii, guest)).status).toBe(204);
    const { body } = await api.call("GET", `wishlists/${listId}`, andrii);
    expect(body.role).toBe("owner");
    expect(JSON.stringify(body)).not.toMatch(/pool|left|mine|givers/);
    const [there, missing] = await Promise.all([
      raw("GET", `pools/${poolId}`, andrii),
      raw("GET", `pools/${randomUUID()}`, andrii),
    ]);
    expect(there).toEqual(missing);
  });
});

describe("others who are not in the pool", () => {
  it("cannot tell an open pool from a bought one, or one with money from one without", async () => {
    const { taras, andrii, ira, listId, itemId, poolId } = await pooled();
    const look = async (who: Person) => [
      await raw("GET", `wishlists/${listId}`, who),
      await raw("PUT", `items/${itemId}/claim`, who, JSON.stringify(reserved)),
      await raw(
        "POST",
        "pools",
        who,
        JSON.stringify({ itemId, target, groupId: null, people: ids(taras) }),
      ),
      ...(await Promise.all(
        poolRoutes(poolId, taras.id, who.id).map(([method, path, body]) =>
          raw(method, path, who, body),
        ),
      )),
    ];
    const before = await look(ira);
    await pledged(andrii, poolId, 500);
    await receive(taras, poolId, andrii);
    expect(await look(ira)).toEqual(before);
    await become(taras, poolId, "bought");
    expect(await look(ira)).toEqual(before);
    // and someone who was in it is one of them
    await become(taras, poolId, "open");
    await out(taras, poolId, andrii);
    const own = await raw("GET", `wishlists/${listId}`, andrii);
    expect(own.text).toBe(before[0]?.text);
    expect(own.text).not.toContain(poolId);
  });

  it("get nothing through a link while signed out, or as a guest from elsewhere", async () => {
    const { olya, taras, andrii, listId, itemId } = await family(byLink);
    const token = await linkOf(olya, listId);
    const elsewhere = await family();
    for (const who of [taras, andrii]) await done("POST", "shared", who, { token });
    const open = async () => {
      const answers = [];
      for (const who of [undefined, elsewhere.guest]) {
        answers.push(await raw("POST", "shared", who, JSON.stringify({ token })));
      }
      return answers;
    };
    const before = await open();
    const poolId = await started(taras, { itemId, people: ids(andrii) });
    await pledged(andrii, poolId, 500);
    expect(await open()).toEqual(before);
    expect(before[0]?.text).not.toMatch(/pool|left/);
  });
});

describe("who may ask at all", () => {
  // what is no JSON is refused before anyone is asked who they are
  const routes = (itemId: string, poolId: string, who: Person) => [
    ...poolRoutes(poolId, who.id, who.id).filter(([, , body]) => body !== "{"),
    ["GET", "pools"],
    ["GET", `items/${itemId}/pool-invitees`],
    ["POST", "pools", "{}"],
  ];
  const all = (itemId: string, poolId: string, who: Person) =>
    Promise.all(
      routes(itemId, poolId, who).map(async ([method = "", path = "", body]) => {
        return (await raw(method, path, who, body)).status;
      }),
    );

  it("nobody with a broken session, or one of a deleted or merged account", async () => {
    const { taras, andrii, guest, itemId, poolId } = await pooled();
    const broken_ = { ...taras, token: `${taras.token.slice(0, -4)}AAAA` };
    expect(new Set(await all(itemId, poolId, { id: taras.id, token: "" }))).toEqual(new Set([401]));
    expect(new Set(await all(itemId, poolId, broken_))).toEqual(new Set([401]));
    await merge(andrii, guest);
    await erase(taras);
    for (const who of [guest, taras]) {
      expect(new Set(await all(itemId, poolId, who))).toEqual(new Set([401]));
    }
    expect(await read(andrii, poolId)).toMatchObject({ organizer: { userId: andrii.id } });
  });

  it("no guest who is in no group any more", async () => {
    const { host, guest, groupId, itemId, poolId } = await pooled();
    await expel(host, groupId, guest);
    expect(new Set(await all(itemId, poolId, guest))).toEqual(new Set([403]));
  });

  it("a guest who got an account is no guest, whichever token they still use", async () => {
    const { olya, taras, andrii, guest, groupId, poolId } = await pooled();
    const full = await api.upgraded(guest);
    const named = { recipientId: olya.id, title: "Квиток", people: ids(guest) };
    const unbound = await started(taras, named);
    for (const who of [guest, full]) {
      expect(await read(who, unbound)).toMatchObject({ group: null });
      expect((await read(who, poolId)).members.some((member) => member.isGuest)).toBe(false);
      expect((await start(who, { ...named, people: ids(andrii) })).status).toBe(201);
    }
    // and nobody takes over the account with the old token
    expect((await merge(andrii, guest)).status).toBe(400);
    await out(andrii, poolId);
    await out(taras, poolId);
    expect((await read(guest, poolId)).organizer?.userId).toBe(guest.id);
    await done("DELETE", `groups/${groupId}/members/${guest.id}`, guest);
    expect(await broken()).toEqual([]);
  });
});

describe("ids of others", () => {
  it("do nothing in a pool they do not belong to, though both have one organizer", async () => {
    const { olya, taras, andrii, ira, itemId } = await family();
    const first = await started(taras, { itemId, people: ids(andrii) });
    const second = await started(taras, {
      recipientId: olya.id,
      title: "Квиток",
      people: ids(ira),
    });
    await pledged(andrii, first, 500);
    for (const nobody of [andrii.id, olya.id, randomUUID(), itemId]) {
      const place = `pools/${second}/members/${nobody}`;
      expect((await api.call("DELETE", place, taras)).status).toBe(404);
      const { status } = await api.call("PUT", `${place}/received`, taras, { received: true });
      expect(status).toBe(404);
    }
    expect((await read(taras, first)).members.every((member) => !member.left)).toBe(true);
    // the wish, the group and the person are no pool
    for (const id of [itemId, olya.id]) {
      expect((await api.call("GET", `pools/${id}`, taras)).status).toBe(404);
    }
  });

  it("mean the same person and pool in capital letters", async () => {
    const { olya, taras, andrii, ira, groupId, itemId } = await family();
    const up = (id: string) => id.toUpperCase();
    const body = { itemId: up(itemId), groupId: up(groupId), target };
    // the organizer, the recipient, and one person in both spellings
    for (const people of [[up(taras.id)], [up(olya.id)], [andrii.id, up(olya.id)]]) {
      expect((await api.call("POST", "pools", taras, { ...body, people })).status).toBe(400);
    }
    const people = [andrii.id, up(andrii.id)];
    const poolId = await made(taras, "pools", { ...body, people });
    expect((await read(taras, poolId)).members).toHaveLength(2);
    const path = `pools/${up(poolId)}`;
    await done("PUT", `${path}/pledge`, andrii, { amountMinor: 5 });
    await done("PUT", `${path}/members/${up(andrii.id)}/received`, taras, { received: true });
    await done("POST", `${path}/members`, taras, { people: [up(ira.id), up(taras.id)] });
    const again = await api.call("POST", `${path}/members`, taras, { people: [up(olya.id)] });
    expect(again.status).toBe(400);
    expect((await read(andrii, poolId)).members).toHaveLength(3);
    // leaving is leaving, and not taking someone out
    expect((await api.call("DELETE", `${path}/members/${up(andrii.id)}`, andrii)).status).toBe(204);
    expect((await api.call("GET", `items/${up(itemId)}/pool-invitees`, taras)).status).toBe(200);
    expect(await broken()).toEqual([]);
  });

  it.each([
    ["a word", "nobody"],
    ["a number", "0"],
    ["a zero byte", "\u0000"],
    ["a query", "' or 1=1 --"],
    ["very long", "a".repeat(5000)],
    ["another path", "../me"],
  ])("that are no ids are found nowhere: %s", async (_, id) => {
    const { taras, poolId } = await pooled();
    const named = encodeURIComponent(id);
    for (const [method, path, body] of [
      ["GET", `pools/${named}`],
      ["PATCH", `pools/${named}`, { status: "bought" }],
      ["PUT", `pools/${named}/pledge`, { amountMinor: 1 }],
      ["DELETE", `pools/${poolId}/members/${named}`],
      ["PUT", `pools/${poolId}/members/${named}/received`, { received: true }],
      ["GET", `items/${named}/pool-invitees`],
    ] as const) {
      expect((await api.call(method, path, taras, body)).status).toBe(404);
    }
    for (const values of [{ itemId: id }, { recipientId: id, title: "Квиток" }]) {
      expect((await start(taras, { ...values, people: ids(taras) })).status).toBe(400);
    }
    expect((await start(taras, { itemId: poolId, people: [id] })).status).toBe(400);
  });
});

describe("what may be written", () => {
  async function named() {
    const { olya, taras, andrii } = await family();
    const values = { recipientId: olya.id, title: "Квиток", people: ids(andrii) };
    return { olya, taras, andrii, values };
  }

  it("a title of 120 characters of any kind, as it was typed, and not one more", async () => {
    const { taras, values } = await named();
    for (const title of [
      "👨‍👩‍👧".repeat(24),
      "🎁".repeat(120),
      "Ї".repeat(120),
      "'; drop table gift_pools; --",
      "<img src=x onerror=alert(1)>",
      "شكرا 🎂 תודה",
    ]) {
      const poolId = await started(taras, { ...values, title });
      expect((await read(taras, poolId)).title).toBe(title);
    }
    for (const title of [
      "🎁".repeat(121),
      "",
      "  ",
      "\u200b",
      "a\u0000b",
      "a\nb",
      5,
      null,
      ["a"],
    ]) {
      expect((await start(taras, { ...values, title })).status).toBe(400);
    }
    // half of a character is no reason to fail
    expect((await start(taras, { ...values, title: "a\ud800b" })).status).toBeLessThan(500);
    // no direction override that would turn the rest of a screen around
    const poolId = await started(taras, { ...values, title: "Кви\u202eток" });
    expect((await read(taras, poolId)).title).toBe("Квиток");
  });

  it.each([
    ["no people", { people: undefined }],
    ["a hundred people", { people: Array.from({ length: 100 }, () => randomUUID()) }],
    ["one unknown among them", { people: [randomUUID()] }],
    ["people as text", { people: "all" }],
    ["no group and no word of it", { groupId: undefined }],
    ["no target", { target: undefined }],
    ["a target without a currency", { target: { minor: 5 } }],
    ["a target in small letters", { target: { minor: 5, currency: "uah" } }],
    ["a target past every integer", { target: { minor: 1e308, currency: "UAH" } }],
    ["a target as text", { target: { minor: "5", currency: "UAH" } }],
    ["an organizer of its own", { organizerId: randomUUID() }],
    ["a status of its own", { status: "bought" }],
    ["a pledge at once", { pledgeMinor: 5 }],
    ["both a wish and a person", { itemId: randomUUID() }],
  ])("not %s", async (_, more) => {
    const { taras, values } = await named();
    expect((await start(taras, { ...values, ...more })).status).toBe(400);
    expect(await mine(taras)).toEqual([]);
  });

  it("not more than a request holds: refused without falling over", async () => {
    const { taras, values } = await named();
    const answer = await start(taras, { ...values, title: "а".repeat(3_000_000) });
    expect(answer.status).toBeGreaterThanOrEqual(400);
    expect(answer.status).toBeLessThan(500);
    for (const body of ["", "null", "[]", '"pool"', "{", '{"__proto__":{"itemId":1}}']) {
      expect((await raw("POST", "pools", taras, body)).status).toBe(400);
    }
  });

  it("amounts up to the last integer, which add up past it", async () => {
    const { host, olya, taras, andrii, ira } = await family();
    const most = 2_147_483_647;
    const poolId = await started(taras, {
      recipientId: olya.id,
      title: "Дім",
      target: { minor: most, currency: "UAH" },
      people: ids(andrii, ira, host),
    });
    for (const who of [taras, andrii, ira, host]) {
      expect((await pledge(who, poolId, most + 1)).status).toBe(400);
      await pledged(who, poolId, most);
    }
    expect((await read(ira, poolId)).pledgedMinor).toBe(4 * most);
    await out(ira, poolId);
    expect((await mine(host))[0]).toMatchObject({ pledgedMinor: 3 * most, myPledgeMinor: most });
    expect(
      (await api.call("PATCH", `pools/${poolId}`, taras, { targetMinor: most + 1 })).status,
    ).toBe(400);
    for (const received of ["true", 1, null, undefined]) {
      const path = `pools/${poolId}/members/${host.id}/received`;
      expect((await api.call("PUT", path, taras, { received })).status).toBe(400);
    }
  });
});

/** More steps, which let people back in; these are taken one after another. */
const returns: Record<string, Step> = {
  "come back": async ({ taras, andrii, groupId }) => {
    await api.sql`insert into group_members (group_id, user_id, role)
      select ${groupId}, u.id, 'member' from profiles u
        where u.id in ${api.sql(ids(taras, andrii))} and u.deleted_at is null
          and exists (select 1 from groups where id = ${groupId})
      on conflict do nothing`;
    return api.call("GET", "me", taras);
  },
  "ask everyone back": ({ taras, andrii, ira, guest, poolId }) =>
    invite(taras, poolId, [andrii, ira, guest]),
  "the heir asks": ({ andrii, taras, host, poolId }) => invite(andrii, poolId, [taras, host]),
  "have the money": ({ taras, andrii, poolId }) => receive(taras, poolId, andrii),
  "the heir has the money": ({ andrii, guest, poolId }) => receive(andrii, poolId, guest),
  "open the list again": ({ olya, listId }) => widen(olya, listId, everyone),
  "close to one group": ({ olya, second, listId }) =>
    widen(olya, listId, { visibility: "selected", people: [], groups: [second] }),
  "bring the wish back": ({ olya, itemId, listId }) =>
    ask(0, "PATCH", `items/${itemId}`, olya, { wishlistId: listId }),
  "get an account": async ({ guest }) => {
    const { deleted } = (
      await api.sql`select deleted_at is not null as deleted from profiles
      where id = ${guest.id}`
    )[0] as { deleted: boolean };
    return api.call("GET", "me", deleted ? guest : await api.upgraded(guest));
  },
};

describe("many steps in any order", () => {
  it(
    "never break a rule, and never fail",
    async () => {
      const all = { ...steps, ...returns };
      const names = Object.keys(all);
      const rounds = everything ? 400 : 12;
      for (let seed = 1; seed <= rounds; seed += 1) {
        const roll = dice(seed * 7919);
        const world = await crowd();
        const taken: string[] = [];
        while (taken.length < 14) {
          const name = names[roll(names.length)] ?? "";
          const answer = await all[name]?.(world, 0);
          taken.push(`${name}: ${answer?.status}`);
          expect(answer?.status, `seed ${seed}: ${taken.join(", ")}`).toBeLessThan(500);
          expect(await broken(), `seed ${seed}: ${taken.join(", ")}`).toEqual([]);
        }
      }
    },
    everything ? 1_800_000 : 60_000,
  );
});
