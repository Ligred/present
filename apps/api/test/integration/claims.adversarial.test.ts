import { randomUUID } from "node:crypto";
import { giftSchema, wishlistSchema, type ReaderWishlist } from "@present/contracts";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { startApi, type Person } from "./api-app.js";

// cspell:ignore datname

let api: Awaited<ReturnType<typeof startApi>>;
let servers: Awaited<ReturnType<typeof api.instances>>;
// a connection of its own, so a lock can be held while the test reads and changes other things
let holder: postgres.Sql;

beforeAll(async () => {
  api = await startApi();
  servers = await api.instances(3);
  holder = postgres(process.env.DATABASE_URL ?? "", { max: 1, onnotice: () => {} });
}, 60_000);
afterAll(async () => {
  await holder?.end();
  await api?.stop();
});

const everyone = { visibility: "connections" };
const onlyMe = { visibility: "private" };
const byLink = { visibility: "link" };
const chosen = (people: Person[], groups: string[] = []) => ({
  visibility: "selected",
  people: people.map((person) => person.id),
  groups,
});
const reserved = { quantity: 1, showName: false, status: "reserved" };
const bought = { ...reserved, status: "bought" };

type Answer = Awaited<ReturnType<typeof api.call>>;

const join = (groupId: string, { id }: Person) => api.sql`
  insert into group_members (group_id, user_id, role) values (${groupId}, ${id}, 'member')`;

/** What a POST made; a refusal fails here and not in the middle of a test. */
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
const list = (owner: Person, audience: object = everyone) =>
  made(owner, "wishlists", { title: "Мої бажання", audience });
const wish = (owner: Person, listId: string, values: object = {}) =>
  made(owner, `wishlists/${listId}/items`, { title: "Чашка", ...values });

async function family(values: object = {}, audience: object = everyone) {
  const owner = await api.person("Оля");
  const [andrii, ira] = [await api.person("Андрій"), await api.person("Ірина")];
  const groupId = await group(owner, andrii, ira);
  const listId = await list(owner, audience);
  return { owner, andrii, ira, groupId, listId, itemId: await wish(owner, listId, values) };
}

/** A request to one of the servers; each has one connection, so only different ones can race. */
const ask = (on: number, method: string, path: string, who?: Person, body?: unknown) =>
  (servers[on] ?? api.call)(method, path, who, body);
const claim = (who: Person, itemId: string, values: object = reserved, on = 0) =>
  ask(on, "PUT", `items/${itemId}/claim`, who, values);
const claimed = async (who: Person, itemId: string, values: object = reserved) =>
  expect((await claim(who, itemId, values)).status).toBe(204);

async function seen(who: Person, listId: string) {
  const { status, body } = await api.call("GET", `wishlists/${listId}`, who);
  expect(status).toBe(200);
  return (wishlistSchema.parse(body) as ReaderWishlist).items[0];
}
async function gifts(who: Person) {
  const { status, body } = await api.call("GET", "me/gifts", who);
  expect(status).toBe(200);
  return giftSchema.array().parse(body);
}
const claimsOn = async (itemId: string) => [
  ...(await api.sql<{ user_id: string; quantity: number; status: string }[]>`
    select user_id, quantity, status from claims where item_id = ${itemId} order by user_id`),
];

/** Waits until this many connections stand in line for a lock. */
const inLine = (waiting: number) =>
  vi.waitFor(async () => {
    const [row] = await api.sql`select count(*)::int as waiting from pg_stat_activity
      where datname = current_database() and wait_event_type = 'Lock'`;
    expect(row?.waiting).toBeGreaterThanOrEqual(waiting);
  }, 5000);

/** Starts requests one after another behind a lock, each once the ones before it wait. */
async function behind(
  lock: (hold: postgres.TransactionSql) => Promise<unknown>,
  ...requests: (() => Promise<Answer>)[]
): Promise<Answer[]> {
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
const holdRow =
  (table: "wishlists" | "items", id: string) =>
  (hold: postgres.TransactionSql): Promise<unknown> =>
    hold`select 1 from ${hold(table)} where id = ${id} for update`;

describe("the same moment, in a known order", () => {
  it("never gives the pieces of one wish twice, whatever the size of each claim", async () => {
    const { groupId, andrii, itemId } = await family({ quantity: 5 });
    const people = [andrii];
    while (people.length < 12) people.push(await api.person("Хтось"));
    for (const person of people.slice(1)) await join(groupId, person);

    const answers: Promise<Answer>[] = [];
    await holder.begin(async (hold) => {
      await holdRow("items", itemId)(hold);
      for (const [index, person] of people.entries()) {
        const size = { ...reserved, quantity: 1 + (index % 3) };
        answers.push(claim(person, itemId, size, index % servers.length));
      }
      await inLine(servers.length);
    });
    const said = await Promise.all(answers);

    expect(new Set(said.map((answer) => answer.status))).toEqual(new Set([204, 409]));
    const rows = await claimsOn(itemId);
    expect(rows).toHaveLength(said.filter((answer) => answer.status === 204).length);
    // some want one piece, so nothing can be left over either
    expect(rows.reduce((sum, row) => sum + row.quantity, 0)).toBe(5);
  });

  it("keeps one claim when one person presses twice, on two devices", async () => {
    const { andrii, itemId, listId } = await family({ quantity: 3 });

    const answers = await behind(
      holdRow("items", itemId),
      () => claim(andrii, itemId, { ...reserved, quantity: 2 }, 0),
      () => claim(andrii, itemId, { ...bought, quantity: 3 }, 1),
    );

    expect(answers.map((answer) => answer.status)).toEqual([204, 204]);
    expect(await claimsOn(itemId)).toEqual([{ user_id: andrii.id, quantity: 3, status: "bought" }]);
    expect((await seen(andrii, listId))?.left).toBe(0);
  });

  it("refuses a claim that waited while the owner took the wish off the list", async () => {
    const { owner, andrii, itemId, listId } = await family();
    const [removed, late] = await behind(
      holdRow("wishlists", listId),
      () => ask(0, "DELETE", `items/${itemId}`, owner),
      () => claim(andrii, itemId, reserved, 1),
    );

    expect([removed?.status, late?.status]).toEqual([204, 404]);
    expect(await claimsOn(itemId)).toEqual([]);
  });

  it("refuses a claim that waited while the owner asked for fewer", async () => {
    const { owner, andrii, ira, itemId, listId } = await family({ quantity: 2 });
    await claimed(ira, itemId);
    const [saved, late] = await behind(
      holdRow("wishlists", listId),
      () => ask(0, "PATCH", `items/${itemId}`, owner, { quantity: 1 }),
      () => claim(andrii, itemId, reserved, 1),
    );

    expect(saved?.status).toBe(200);
    expect(late).toMatchObject({ status: 409, body: { code: "ITEM_ALREADY_CLAIMED" } });
  });

  it("leaves no claim when the wish moves to a closed list while the claim waits", async () => {
    const { owner, andrii, itemId, listId } = await family();
    const target = await list(owner, onlyMe);
    const [moved, late] = await behind(
      holdRow("wishlists", listId),
      () => ask(0, "PATCH", `items/${itemId}`, owner, { wishlistId: target }),
      () => claim(andrii, itemId, reserved, 1),
    );

    expect(moved?.status).toBe(200);
    expect(late?.status).toBeGreaterThanOrEqual(404);
    expect(late?.status).toBeLessThan(500);
    expect(await claimsOn(itemId)).toEqual([]);
    expect((await claim(andrii, itemId)).status).toBe(404);
  });

  it("writes no claim for an account that was deleted while the claim waited", async () => {
    const { andrii, itemId } = await family();
    const own = await list(andrii);
    const [gone, late] = await behind(
      holdRow("wishlists", own),
      () => ask(0, "DELETE", "me", andrii),
      () => claim(andrii, itemId, bought, 1),
    );

    expect([gone?.status, late?.status]).toEqual([204, 401]);
    expect(await claimsOn(itemId)).toEqual([]);
  });

  it("removes a claim that was being written when its account was deleted", async () => {
    const { andrii, ira, itemId, listId } = await family();
    const [taken, gone] = await behind(
      holdRow("items", itemId),
      () => claim(andrii, itemId, bought, 0),
      () => ask(1, "DELETE", "me", andrii),
    );

    expect([taken?.status, gone?.status]).toEqual([204, 204]);
    expect((await seen(ira, listId))?.left).toBe(1);
  });

  it("lets nobody take their own wish through a guest they are merging", async () => {
    const { andrii, ira, groupId } = await family();
    const guest = await api.person("Гість", { guest: true });
    await join(groupId, guest);
    const theirs = await list(guest);
    const itemId = await wish(guest, theirs, { quantity: 2 });

    const [merged, own, others] = await behind(
      holdRow("wishlists", theirs),
      () => ask(0, "POST", "me/merge-guest", andrii, { guestToken: guest.token }),
      () => claim(andrii, itemId, reserved, 1),
      () => claim(ira, itemId, reserved, 2),
    );

    // the wish was still the guest's when the claim was asked for, and is their own by now
    expect([merged?.status, own?.status, others?.status]).toEqual([204, 403, 204]);
    expect((await claimsOn(itemId)).map((row) => row.user_id)).toEqual([ira.id]);
    expect(await gifts(ira)).toMatchObject([{ state: "listed", owner: { userId: andrii.id } }]);
  });

  /**
   * Taking away the group takes away its members one by one. A claim holds the two it needs,
   * in the order of their ids; here the deletion reaches them in the other order.
   */
  it("does not fail when a group is deleted while a member claims", async () => {
    const [smaller, bigger] = [await api.person("А"), await api.person("Б")].toSorted((a, b) =>
      a.id < b.id ? -1 : 1,
    ) as [Person, Person];
    const [admin, between] = [await api.person("Власник"), await api.person("Між")];
    const groupId = await group(admin, bigger, between, smaller);
    const itemId = await wish(smaller, await list(smaller));

    const answers = await behind(
      (hold) => hold`select 1 from group_members
        where group_id = ${groupId} and user_id = ${between.id} for update`,
      () => ask(0, "DELETE", `groups/${groupId}`, admin),
      () => claim(bigger, itemId, reserved, 1),
    );

    expect(answers.map((answer) => answer.status)).toEqual([204, 404]);
    expect(await claimsOn(itemId)).toEqual([]);
  }, 20_000);
});

/** One world in which every step below can be taken, alone or at the same moment as another. */
async function crowd() {
  const base = await family({ quantity: 4 });
  const { owner, andrii, ira, groupId, listId, itemId } = base;
  const guest = await api.person("Гість", { guest: true });
  await join(groupId, guest);
  const second = await group(ira, owner, andrii);
  const linkList = await list(owner, byLink);
  const linked = await wish(owner, linkList, { quantity: 4 });
  const { token } = (await api.call("GET", `wishlists/${linkList}/share-link`, owner)).body;
  for (const who of [andrii, guest]) await api.call("POST", "shared", who, { token });
  const guestList = await list(guest);
  const guestWish = await wish(guest, guestList, { quantity: 4 });
  await claimed(andrii, itemId, { ...reserved, quantity: 2 });
  await claimed(guest, itemId, bought);
  await claimed(guest, linked);
  await claimed(andrii, guestWish);
  await claimed(ira, guestWish);
  return { ...base, guest, second, linkList, linked, guestList, guestWish };
}
type Crowd = Awaited<ReturnType<typeof crowd>>;
type Step = (world: Crowd, on: number) => Promise<Answer>;

const steps: Record<string, Step> = {
  "take more": ({ andrii, itemId }, on) => claim(andrii, itemId, { ...reserved, quantity: 3 }, on),
  "take the guest’s wish": ({ andrii, guestWish }, on) =>
    claim(andrii, guestWish, { ...reserved, quantity: 2 }, on),
  "the guest takes by link": ({ guest, linked }, on) => claim(guest, linked, bought, on),
  "let go": ({ andrii, itemId }, on) => ask(on, "DELETE", `items/${itemId}/claim`, andrii),
  "ask for one": ({ owner, itemId }, on) =>
    ask(on, "PATCH", `items/${itemId}`, owner, { quantity: 1 }),
  "move the wish": ({ owner, itemId, linkList }, on) =>
    ask(on, "PATCH", `items/${itemId}`, owner, { wishlistId: linkList }),
  "remove the wish": ({ owner, itemId }, on) => ask(on, "DELETE", `items/${itemId}`, owner),
  "remove the list": ({ owner, listId }, on) => ask(on, "DELETE", `wishlists/${listId}`, owner),
  "choose one reader": ({ owner, ira, listId }, on) =>
    ask(on, "PATCH", `wishlists/${listId}`, owner, { audience: chosen([ira]) }),
  "choose a group": ({ owner, second, listId }, on) =>
    ask(on, "PATCH", `wishlists/${listId}`, owner, { audience: chosen([], [second]) }),
  "reset the link": ({ owner, linkList }, on) =>
    ask(on, "POST", `wishlists/${linkList}/share-link/reset`, owner),
  "leave one group": ({ andrii, groupId }, on) =>
    ask(on, "DELETE", `groups/${groupId}/members/${andrii.id}`, andrii),
  "remove from the other": ({ ira, andrii, second }, on) =>
    ask(on, "DELETE", `groups/${second}/members/${andrii.id}`, ira),
  "remove the guest": ({ owner, guest, groupId }, on) =>
    ask(on, "DELETE", `groups/${groupId}/members/${guest.id}`, owner),
  "delete the group": ({ owner, groupId }, on) => ask(on, "DELETE", `groups/${groupId}`, owner),
  "delete the giver": ({ andrii }, on) => ask(on, "DELETE", "me", andrii),
  "delete the owner": ({ owner }, on) => ask(on, "DELETE", "me", owner),
  "delete the guest": ({ guest }, on) => ask(on, "DELETE", "me", guest),
  "merge the guest": ({ andrii, guest }, on) =>
    ask(on, "POST", "me/merge-guest", andrii, { guestToken: guest.token }),
};

const names = Object.keys(steps);
const writing = names.slice(0, 4).concat("merge the guest");
const closing = names.slice(9, 13);
/**
 * Whatever writes a claim meets everything, and the ways to lose a list meet each other. All
 * pairs at all four tables take three minutes; they were run once, without a finding.
 */
const pairs = names
  .flatMap((one, index) => names.slice(index).map((two) => [one, two] as const))
  .filter((pair) =>
    [writing, closing].some((group, index) =>
      index
        ? pair.every((name) => group.includes(name))
        : pair.some((name) => group.includes(name)),
    ),
  );
const meetings = ["claims", "group_members", "wishlists", "items"] as const;

/** What must hold whatever happened: nothing reserved behind a closed door, nothing for oneself. */
async function expectSound({ owner, andrii, ira, guest }: Crowd, what: string) {
  const rows = await api.sql`
    select claims.user_id, claims.status, items.wishlist_id, wishlists.owner_id,
      items.removed_at is not null or wishlists.removed_at is not null as removed,
      giver.deleted_at is not null as deleted
    from claims join items on items.id = item_id join wishlists on wishlists.id = wishlist_id
      join profiles as giver on giver.id = claims.user_id
    where claims.user_id in ${api.sql([owner, andrii, ira, guest].map((person) => person.id))}`;
  for (const row of rows) {
    expect(row.deleted, `${what}: a deleted account holds a claim`).toBe(false);
    expect(row.user_id, `${what}: someone gives to themselves`).not.toBe(row.owner_id);
    if (row.status === "bought" || row.removed) continue;
    const who = [andrii, ira, guest].find((person) => person.id === row.user_id);
    const read = await api.call("GET", `wishlists/${row.wishlist_id}`, who);
    expect(read.status, `${what}: reserved on a closed list`).toBe(200);
  }
}

describe("every two steps at the same moment", () => {
  // a held table lets both steps run up to their first change there, and then go together
  it.each(meetings)(
    "meeting at the table of %s",
    async (table) => {
      const failed: string[] = [];
      const here = pairs.filter((_, index) => meetings[index % meetings.length] === table);
      for (const [one, two] of here) {
        const world = await crowd();
        let answers: Promise<Answer | undefined>[] = [];
        await holder.begin(async (hold) => {
          await hold`lock table ${hold(table)} in exclusive mode`;
          answers = [one, two].map((name, index) =>
            Promise.resolve(steps[name]?.(world, index + 1)),
          );
          await new Promise((resolve) => setTimeout(resolve, 25));
        });
        const statuses = (await Promise.all(answers)).map((answer) => answer?.status ?? 0);
        if (statuses.some((status) => status < 200 || status >= 500)) {
          failed.push(`${one} + ${two}: ${statuses.join(", ")}`);
        }
        await expectSound(world, `${one} + ${two}`);
      }
      expect(failed).toEqual([]);
    },
    60_000,
  );
});

describe("what a claim may look like", () => {
  it.each([
    ["null", null],
    ["a list", [reserved]],
    ["text", "reserved"],
    ["a number as text", { ...reserved, quantity: "1" }],
    ["a negative number", { ...reserved, quantity: -1 }],
    ["a number past every integer", { ...reserved, quantity: 1e308 }],
    ["no number", { ...reserved, quantity: null }],
    ["a list for a status", { ...reserved, status: ["reserved"] }],
    ["an id of its own", { ...reserved, id: randomUUID() }],
    ["a date of its own", { ...reserved, createdAt: "2020-01-01T00:00:00Z" }],
    ["nothing", undefined],
  ])("is not %s", async (_, body) => {
    const { andrii, itemId } = await family({ quantity: 999 });
    const answer = await api.call("PUT", `items/${itemId}/claim`, andrii, body);
    expect(answer.status).toBe(400);
    expect(await claimsOn(itemId)).toEqual([]);
  });

  it("counts the most there can be", async () => {
    const { andrii, ira, itemId, listId } = await family({ quantity: 999 });
    await claimed(andrii, itemId, { ...reserved, quantity: 999 });
    expect((await seen(ira, listId))?.left).toBe(0);
    expect((await claim(ira, itemId)).status).toBe(409);
  });

  it("is on the same wish in whatever spelling its id comes", async () => {
    const { andrii, ira, itemId, listId } = await family();
    await claimed(andrii, itemId.toUpperCase());

    expect((await claim(ira, itemId.toUpperCase())).status).toBe(409);
    expect((await claim(ira, itemId)).status).toBe(409);
    expect((await seen(andrii, listId))?.mine).toMatchObject(reserved);
    const gone = await api.call("DELETE", `items/${itemId.toUpperCase()}/claim`, andrii);
    expect(gone.status).toBe(204);
    expect(await claimsOn(itemId)).toEqual([]);
  });
});

describe("who may ask at all", () => {
  const routes = (itemId: string) =>
    [
      ["PUT", `items/${itemId}/claim`, reserved],
      ["DELETE", `items/${itemId}/claim`],
      ["GET", "me/gifts"],
    ] as const;

  it("nobody without a session, with a broken one, or with one of a deleted account", async () => {
    const { andrii, itemId } = await family();
    await claimed(andrii, itemId, bought);
    const broken = { ...andrii, token: `${andrii.token.slice(0, -4)}AAAA` };
    await api.call("DELETE", "me", andrii);

    for (const who of [undefined, broken, andrii]) {
      for (const [method, path, body] of routes(itemId)) {
        expect((await api.call(method, path, who, body)).status).toBe(401);
      }
    }
  });

  it("no guest who is in no group, though they were let in before and hold the link", async () => {
    const { owner, groupId, listId, itemId } = await family({}, byLink);
    const guest = await api.person("Гість", { guest: true });
    await join(groupId, guest);
    const { token } = (await api.call("GET", `wishlists/${listId}/share-link`, owner)).body;
    await api.call("POST", "shared", guest, { token });
    await claimed(guest, itemId);
    await api.call("DELETE", `groups/${groupId}/members/${guest.id}`, owner);

    for (const [method, path, body] of routes(itemId)) {
      expect((await api.call(method, path, guest, body)).status).toBe(403);
    }
    const shared = await api.call("POST", "shared", guest, { token });
    expect(shared.body.role).toBe("visitor");
    expect(shared.body.items[0]).not.toHaveProperty("left");
    expect(await claimsOn(itemId)).toEqual([]);
  });

  it("a stranger learns nothing: not that the wish exists, is taken or was removed", async () => {
    const { owner, andrii, listId, itemId } = await family();
    const [free, removed] = [await wish(owner, listId), await wish(owner, listId)];
    await claimed(andrii, itemId);
    await claimed(andrii, removed);
    await api.call("DELETE", `items/${removed}`, owner);
    const stranger = await api.person("Хтось");

    const answers = [];
    for (const id of [randomUUID(), free, itemId, removed]) {
      for (const [method, path, body] of routes(id).slice(0, 2)) {
        const { status, body: said } = await api.call(method, path, stranger, body);
        answers.push({ status, said });
      }
    }
    expect(new Set(answers.map((answer) => JSON.stringify(answer))).size).toBe(1);
    expect(answers[0]?.status).toBe(404);
  });
});

describe("after access was lost", () => {
  it("a name disappears for those the giver shares no group with any more", async () => {
    const { andrii, ira, groupId, listId, itemId } = await family();
    await claimed(andrii, itemId, { ...bought, showName: true });
    expect((await seen(ira, listId))?.givers).toHaveLength(1);

    await api.call("DELETE", `groups/${groupId}/members/${andrii.id}`, andrii);

    expect(await seen(ira, listId)).toMatchObject({ left: 0, mine: null, givers: [] });
  });

  /** US3.4: whoever loses access reads nothing new from the next request. */
  it("a bought gift does not follow what the owner writes on the closed list", async () => {
    const { owner, andrii, listId, itemId } = await family();
    await claimed(andrii, itemId, bought);
    await api.call("PATCH", `wishlists/${listId}`, owner, { audience: onlyMe });
    expect(await gifts(andrii)).toMatchObject([{ state: "closed", title: "Чашка" }]);

    await api.call("PATCH", `items/${itemId}`, owner, { title: "Щось дуже особисте" });

    expect(await gifts(andrii)).toMatchObject([{ state: "closed", title: "Чашка" }]);
  });

  it.each(["item", "list"])(
    "a bought gift can only be let go, also when the owner removes the %s later",
    async (what) => {
      const { owner, andrii, listId, itemId } = await family({ quantity: 2 });
      await claimed(andrii, itemId, { ...bought, quantity: 2 });
      await api.call("PATCH", `wishlists/${listId}`, owner, { audience: onlyMe });
      const before = await gifts(andrii);
      expect((await claim(andrii, itemId, reserved)).status).toBe(404);

      const path = what === "item" ? `items/${itemId}` : `wishlists/${listId}`;
      expect((await api.call("DELETE", path, owner)).status).toBe(204);

      expect(await gifts(andrii)).toEqual(before);
      expect((await claim(andrii, itemId, reserved)).status).toBe(404);
      expect((await api.call("DELETE", `items/${itemId}/claim`, andrii)).status).toBe(204);
    },
  );

  it("a reservation on something removed stays when the list or the group closes later", async () => {
    const { owner, andrii, groupId, listId, itemId } = await family();
    await claimed(andrii, itemId);
    await api.call("DELETE", `items/${itemId}`, owner);

    await api.call("PATCH", `wishlists/${listId}`, owner, { audience: onlyMe });
    expect(await gifts(andrii)).toMatchObject([{ state: "removed", owner: { userId: owner.id } }]);
    await api.call("DELETE", `groups/${groupId}`, owner);

    // and the owner is not named to someone they share no group with
    expect(await gifts(andrii)).toMatchObject([{ state: "removed", owner: null }]);
  });
});
