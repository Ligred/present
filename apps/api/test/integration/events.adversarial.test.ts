import { randomUUID } from "node:crypto";
import { eventSchema, gifteeSchema } from "@present/contracts";
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { startApi, type Person } from "./api-app.js";

// cspell:ignore datname تصبحون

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
type Values = Record<string, unknown>;

const day = (fromNow: number) =>
  new Date(Date.now() + fromNow * 86_400_000).toISOString().slice(0, 10);
/** The day it still is somewhere on Earth, twelve hours behind UTC. */
const lastDay = (before = 0) => day(-0.5 - before);
const budget = { minor: 80000, currency: "UAH" };
const everyone = { visibility: "connections" };
const ids = (...people: Person[]) => people.map((person) => person.id);

const join = (groupId: string, { id }: Person) => api.sql`
  insert into group_members (group_id, user_id, role) values (${groupId}, ${id}, 'member')
  on conflict do nothing`;

/** A request to one of the servers; each has one connection, so only different ones can race. */
const ask = (on: number, method: string, path: string, who?: Person, body?: unknown) =>
  (servers[on] ?? api.call)(method, path, who, body);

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

const values = { title: "Новий рік", date: day(5), groupId: null, budget: null, people: [] };
const santaValues = { ...values, type: "secret_santa" };
const partyValues = { ...values, type: "occasion", honoreeId: null };
const start = (who: Person, more: Values, on = 0) =>
  ask(on, "POST", "events", who, { ...santaValues, ...more });
const started = (who: Person, more: Values) => made(who, "events", { ...santaValues, ...more });
const party = (who: Person, more: Values) => made(who, "events", { ...partyValues, ...more });

const rsvp = (who: Person, eventId: string, answer: "yes" | "no", on = 0) =>
  ask(on, "PUT", `events/${eventId}/rsvp`, who, { answer });
const agree = async (eventId: string, ...all: Person[]) => {
  for (const who of all) await done("PUT", `events/${eventId}/rsvp`, who, { answer: "yes" });
};
const draw = (who: Person, eventId: string, again = true, on = 0) =>
  ask(on, "POST", `events/${eventId}/draw`, who, { again });
const exclude = (who: Person, eventId: string, pairs: [Person, Person][], on = 0) =>
  ask(on, "PUT", `events/${eventId}/exclusions`, who, {
    exclusions: pairs.map(([giver, receiver]) => ({ giverId: giver.id, receiverId: receiver.id })),
  });
const invite = (who: Person, eventId: string, people: Person[], on = 0) =>
  ask(on, "POST", `events/${eventId}/participants`, who, { people: ids(...people) });
const takeOut = (by: Person, eventId: string, who: Person, on = 0) =>
  ask(on, "DELETE", `events/${eventId}/participants/${who.id}`, by);
const cancel = (who: Person, eventId: string, on = 0) =>
  ask(on, "DELETE", `events/${eventId}`, who);
const expel = (by: Person, groupId: string, who = by, on = 0) =>
  ask(on, "DELETE", `groups/${groupId}/members/${who.id}`, by);
const erase = (who: Person, on = 0) => ask(on, "DELETE", "me", who);
const merge = (into: Person, guest: Person, on = 0) =>
  ask(on, "POST", "me/merge-guest", into, { guestToken: guest.token });
const pool = (who: Person, more: Values, on = 0) =>
  ask(on, "POST", "pools", who, {
    ...(!("itemId" in more) && { title: "Квиток" }),
    target: budget,
    groupId: null,
    ...more,
  });

const read = async (who: Person, eventId: string) =>
  eventSchema.parse(await done("GET", `events/${eventId}`, who));
const giftee = async (who: Person, eventId: string) =>
  gifteeSchema.parse(await done("GET", `events/${eventId}/my-giftee`, who));

/** Says who gives to whom, instead of chance: each to the next one. */
async function fix(eventId: string, ...round: Person[]) {
  await api.sql`delete from santa_assignments where event_id = ${eventId}`;
  for (const [index, giver] of round.entries()) {
    const receiver = round[(index + 1) % round.length] ?? giver;
    await api.sql`insert into santa_assignments (event_id, giver_id, receiver_id)
      values (${eventId}, ${giver.id}, ${receiver.id})`;
  }
}

/**
 * Every rule about events that must hold at any moment, asked of the whole database and in words
 * of its own, not with the predicates of the API. Returns what is broken.
 */
async function broken(): Promise<string[]> {
  const rows = await api.sql<{ rule: string; event: string }[]>`
    with open as (
      select * from events where cancelled_at is null
        and date >= (now() at time zone 'utc' - interval '12 hours')::date
    ), present as (
      select p.*, u.is_guest, u.deleted_at from event_participants p
        join profiles u on u.id = p.user_id where p.left_at is null
    )
    select 'someone gives twice, gets twice or gives to themselves' as rule, a.event_id as event
      from santa_assignments a group by a.event_id
      having count(*) <> count(distinct a.giver_id) or count(*) <> count(distinct a.receiver_id)
        or bool_or(a.giver_id = a.receiver_id)
    union all select 'a pair with someone who does not take part', a.event_id
      from santa_assignments a join open e on e.id = a.event_id
      where exists (select 1 from (values (a.giver_id), (a.receiver_id)) as side(id)
        where not exists (select 1 from present p
          where p.event_id = a.event_id and p.user_id = side.id and p.rsvp = 'yes'))
    union all select 'pairs of an event that is cancelled or no Santa', a.event_id
      from santa_assignments a join events e on e.id = a.event_id
      where e.cancelled_at is not null or e.type <> 'secret_santa' or e.drawn_at is null
    union all select 'a draw said to hold leaves someone out', e.id from open e
      where e.drawn_at is not null and not e.needs_redraw
        and (select count(*) from santa_assignments a where a.event_id = e.id)
          <> (select count(*) from present p where p.event_id = e.id and p.rsvp = 'yes')
    union all select 'a draw said to hold breaks an exclusion', e.id from open e
      join santa_assignments a on a.event_id = e.id
      join santa_exclusions x on x.event_id = e.id and x.giver_id = a.giver_id
        and x.receiver_id = a.receiver_id
      where not e.needs_redraw
    union all select 'an exclusion of someone who is out', x.event_id from santa_exclusions x
      join open e on e.id = x.event_id
      where exists (select 1 from (values (x.giver_id), (x.receiver_id)) as side(id)
        where not exists (select 1 from present p
          where p.event_id = x.event_id and p.user_id = side.id))
    union all select 'someone from outside its group', p.event_id from present p
      join open e on e.id = p.event_id where e.group_id is not null and not exists (
        select 1 from group_members g where g.group_id = e.group_id and g.user_id = p.user_id)
    union all select 'an organizer who is out of the group', e.id from open e
      where e.group_id is not null and not exists (select 1 from group_members g
        where g.group_id = e.group_id and g.user_id = e.organizer_id)
    union all select 'a guest outside a group', p.event_id from present p
      join open e on e.id = p.event_id where e.group_id is null and p.is_guest
    union all select 'someone deleted takes part', p.event_id from event_participants p
      join profiles u on u.id = p.user_id where u.deleted_at is not null
    union all select 'a deleted organizer or honoree', e.id from open e join profiles u
      on u.id in (e.organizer_id, e.honoree_id) where u.deleted_at is not null
    union all select 'its person is a participant', e.id from events e
      join event_participants p on p.event_id = e.id and p.user_id = e.honoree_id
    union all select 'too many people', p.event_id from present p
      group by p.event_id having count(*) > 100
    union all select 'its person is in a pool of it', e.id from events e
      join gift_pools g on g.event_id = e.id
      join pool_members m on m.pool_id = g.id and m.user_id = e.honoree_id
    union all select 'a pool for someone else', e.id from open e
      join gift_pools g on g.event_id = e.id join profiles r on r.id = g.recipient_id
      where r.deleted_at is null and g.recipient_id is distinct from e.honoree_id`;
  // what is wrong is said once, and is gone for the next test
  if (rows.length) {
    const wrong = rows.map((row) => row.event);
    await api.sql`update gift_pools set event_id = null where event_id in ${api.sql(wrong)}`;
    await api.sql`delete from events where id in ${api.sql(wrong)}`;
  }
  return [...new Set(rows.map((row) => row.rule))].toSorted();
}

const names = ["taras", "olya", "andrii", "mother", "guest", "aunt", "host"] as const;
type Name = (typeof names)[number];

/** Seven people of one group; Taras runs a drawn Santa of the first five of them. */
async function circle(more: Values = {}) {
  const all = {} as Record<Name, Person>;
  for (const name of names) all[name] = await api.person(name, { guest: name === "guest" });
  const { taras, olya, andrii, mother, guest, aunt, host } = all;
  const groupId = await group(host, taras, olya, andrii, mother, guest, aunt);
  const people = ids(olya, andrii, mother, guest);
  const eventId = await started(taras, { groupId, people, ...more });
  await agree(eventId, olya, andrii, mother, guest);
  expect((await draw(taras, eventId, false)).status).toBe(200);
  return { ...all, all, groupId, eventId };
}

describe("the check of every rule", () => {
  it("notices when one is broken behind the API’s back", async () => {
    expect(await broken()).toEqual([]);
    const one = await circle();
    await api.sql`delete from santa_assignments where giver_id = ${one.olya.id}`;
    expect(await broken()).toEqual(["a draw said to hold leaves someone out"]);
    const two = await circle();
    await api.sql`update event_participants set rsvp = 'no' where user_id = ${two.guest.id}`;
    expect(await broken()).toContain("a pair with someone who does not take part");
    const three = await circle();
    await api.sql`delete from group_members where user_id = ${three.taras.id}`;
    expect(await broken()).toContain("an organizer who is out of the group");
    expect(await broken()).toEqual([]);
  });
});

/** Replaces ids by what they stand for and leaves out times, so two worlds can be compared. */
function plain(all: Record<string, Person>, body: unknown): unknown {
  let text = JSON.stringify(body ?? null);
  for (const [name, { id }] of Object.entries(all)) text = text.replaceAll(id, name);
  const seen: string[] = [];
  text = text.replaceAll(/[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}/g, (id) => {
    if (!seen.includes(id)) seen.push(id);
    return `#${seen.indexOf(id)}`;
  });
  // exclusions are in the order of ids, which are different ones in every world
  return JSON.parse(text.replaceAll(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, "then"), (key, value) =>
    key === "exclusions" && value
      ? value.map((pair: unknown) => JSON.stringify(pair)).sort()
      : value,
  );
}

describe("the secret: two worlds that differ only in who gives to whom", () => {
  /** The same friends, lists, wishes with givers who show their names, and a pool. */
  async function world(...order: Name[]) {
    const base = await circle();
    const { taras, olya, andrii, mother, aunt, groupId, eventId, all } = base;
    const lists: string[] = [];
    const wishes: string[] = [];
    for (const name of names) {
      const listId = await made(all[name], "wishlists", { title: name, audience: everyone });
      lists.push(listId);
      for (const title of ["Чашка", "Книжка"]) {
        wishes.push(await made(all[name], `wishlists/${listId}/items`, { title }));
      }
    }
    const claim = (who: Person, index: number, status = "reserved") =>
      done("PUT", `items/${wishes[index]}/claim`, who, { quantity: 1, showName: true, status });
    await claim(aunt, 2);
    await claim(andrii, 3, "bought");
    await claim(mother, 4);
    await claim(olya, 6);
    const poolValues = { itemId: wishes[5], groupId, people: ids(olya) };
    expect((await pool(taras, poolValues)).status).toBe(201);
    await fix(eventId, ...order.map((name) => all[name]));
    return { ...base, wishes, lists };
  }
  type World = Awaited<ReturnType<typeof world>>;

  /** What everyone is told by every address they can read, and the same for nobody signed in. */
  async function everything({ all, groupId, eventId, lists }: World) {
    const paths = [
      "me",
      "people",
      "groups",
      `groups/${groupId}`,
      "wishlists",
      "me/gifts",
      "pools",
      "events",
      `events/${eventId}`,
      `events/${eventId}/my-giftee`,
      ...lists.map((id) => `wishlists/${id}`),
      ...names.map((name) => `people/${all[name].id}/wishlists`),
    ];
    const said = new Map<string, unknown>();
    const ear = async (who: Name | undefined, on: number) => {
      for (const [index, path] of paths.entries()) {
        const { status, headers, body } = await ask(on, "GET", path, who && all[who]);
        const { date: _, etag: __, ...rest } = headers;
        said.set(`${who}: ${index} ${path.split("/")[0]}${path.endsWith("giftee") ? " G" : ""}`, [
          status,
          rest,
          plain(all, body),
        ]);
      }
    };
    // everyone at once, as they are when a draw is fresh
    await Promise.all([...names, undefined].map((who, index) => ear(who, index % servers.length)));
    return said;
  }

  // Taras gives to Olya, and the guest to him, in both; the other three pairs are different
  const first: Name[] = ["taras", "olya", "andrii", "mother", "guest"];
  const second: Name[] = ["taras", "olya", "mother", "andrii", "guest"];

  const steps: Record<string, (world: World) => Promise<Answer[]>> = {
    nothing: async () => [],
    "the organizer excludes a pair of only one world": async ({ taras, olya, andrii, eventId }) => [
      await exclude(taras, eventId, [[olya, andrii]]),
    ],
    "excludes, and takes it back": async ({ taras, olya, mother, eventId }) => [
      await exclude(taras, eventId, [[olya, mother]]),
      await exclude(taras, eventId, []),
      await draw(taras, eventId, false),
    ],
    "tries a draw that is impossible": async ({ taras, olya, andrii, mother, guest, eventId }) => {
      const others = [taras, andrii, mother, guest];
      const pairs = others.map((who): [Person, Person] => [olya, who]);
      return [await exclude(taras, eventId, pairs), await draw(taras, eventId)];
    },
    "tries one that would give a pair away": async (each) => {
      const { taras, olya, mother, guest, eventId } = each;
      const pairs = [taras, mother, guest].map((who): [Person, Person] => [olya, who]);
      return [await exclude(taras, eventId, pairs), await draw(taras, eventId)];
    },
    "draws again by mistake": async ({ taras, eventId }) => [await draw(taras, eventId, false)],
    "takes someone out": async ({ taras, andrii, eventId }) => [
      await takeOut(taras, eventId, andrii),
    ],
    "takes someone out and asks them back": async ({ taras, mother, eventId }) => [
      await takeOut(taras, eventId, mother),
      await invite(taras, eventId, [mother]),
      await rsvp(mother, eventId, "yes"),
    ],
    "someone declines and comes back": async ({ andrii, eventId }) => [
      await rsvp(andrii, eventId, "no"),
      await rsvp(andrii, eventId, "yes"),
    ],
    "someone new comes": async ({ taras, aunt, eventId }) => [
      await invite(taras, eventId, [aunt]),
      await rsvp(aunt, eventId, "yes"),
    ],
    "someone leaves the group and returns": async ({ andrii, groupId }) => {
      const left = await expel(andrii, groupId);
      await join(groupId, andrii);
      return [left];
    },
    "someone deletes their account": async ({ mother }) => [await erase(mother)],
    "the guest gets the account of someone outside": async ({ aunt, guest }) => [
      await merge(aunt, guest),
    ],
    "the guest turns out to be someone in it": async ({ andrii, guest }) => [
      await merge(andrii, guest),
    ],
    "a giver takes a wish, by name, and gives it up": async ({ andrii, wishes, eventId }) => {
      const path = `items/${wishes[6]}/claim`;
      const claim = { quantity: 1, showName: true, status: "bought" };
      return [
        await ask(0, "PUT", path, andrii, claim),
        await ask(0, "DELETE", path, andrii),
        await ask(0, "PUT", `items/${wishes[7]}/claim`, andrii, claim),
        await ask(0, "GET", `events/${eventId}`, andrii),
      ];
    },
    "renamed, moved and with a budget": async ({ taras, eventId }) => [
      await ask(0, "PATCH", `events/${eventId}`, taras, { title: "Ні", date: lastDay(), budget }),
    ],
    cancelled: async ({ taras, eventId }) => [await cancel(taras, eventId)],
    "the group is deleted": async ({ host, groupId }) => [
      await ask(0, "DELETE", `groups/${groupId}`, host),
    ],
    "the organizer deletes their account": async ({ taras }) => [await erase(taras)],
    "its day is over": async ({ eventId, taras }) => {
      await api.sql`update events set date = ${lastDay(1)} where id = ${eventId}`;
      return [await draw(taras, eventId), await takeOut(taras, eventId, taras)];
    },
  };

  it.each(Object.keys(steps))(
    "nobody but the giver sees a difference when: %s",
    async (name) => {
      const step = steps[name] ?? (async () => []);
      const run = async (order: Name[]) => {
        const at = await world(...order);
        const answers = (await step(at)).map(({ status, headers, body }) => {
          const { date: _, etag: __, ...rest } = headers;
          return [status, rest, plain(at.all, body)];
        });
        return { answers, said: await everything(at) };
      };
      const one = await run(first);
      const two = await run(second);
      expect(two.answers).toEqual(one.answers);
      // the two worlds do differ, for whoever gives to someone else
      if (name === "nothing") {
        const [own = ""] = [...one.said.keys()].filter((key) => /^olya:.* G$/.test(key));
        expect(two.said.get(own)).not.toEqual(one.said.get(own));
      }
      // a fresh draw is left to chance, so there all pairs may differ
      const redrawn = name === "excludes, and takes it back";
      for (const [key, was] of one.said) {
        const own = key.endsWith(" G") && (redrawn || /^(olya|andrii|mother):/.test(key));
        if (!own) expect(two.said.get(key), key).toEqual(was);
      }
    },
    60_000,
  );
});

describe("names of givers on lists (US4.1)", () => {
  /** Olya’s list, on which someone in the draw, someone outside and a guest in it give by name. */
  async function shop() {
    const base = await circle();
    const { olya, mother, guest, aunt } = base;
    const uncle = await api.person("uncle");
    await join(base.groupId, uncle);
    const listId = await made(olya, "wishlists", { title: "Мої", audience: everyone });
    for (const who of [mother, guest, aunt]) {
      const itemId = await made(olya, `wishlists/${listId}/items`, { title: "Чашка" });
      await done("PUT", `items/${itemId}/claim`, who, {
        quantity: 1,
        showName: true,
        status: "bought",
      });
    }
    const seen = async (who: Person) => {
      const { items } = await done("GET", `wishlists/${listId}`, who);
      return (items as { givers: { displayName: string }[] }[]).flatMap((item) =>
        item.givers.map((giver) => giver.displayName),
      );
    };
    return { ...base, uncle, seen, listId };
  }
  type Shop = Awaited<ReturnType<typeof shop>>;

  const endings: Record<string, (world: Shop) => Promise<unknown>> = {
    nothing: async () => {},
    "the giver declines": ({ mother, eventId }) => rsvp(mother, eventId, "no"),
    "the giver is taken out, asked back and taken out": async ({ taras, mother, eventId }) => {
      await takeOut(taras, eventId, mother);
      await invite(taras, eventId, [mother]);
      await takeOut(taras, eventId, mother);
    },
    "whoever it is for is taken out": ({ taras, olya, eventId }) => takeOut(taras, eventId, olya),
    "everyone leaves the group and returns": async ({ olya, mother, andrii, groupId }) => {
      for (const who of [olya, mother, andrii]) {
        await expel(who, groupId);
        await join(groupId, who);
      }
    },
    "it is drawn again without them": async ({ taras, olya, mother, eventId }) => {
      const uncle = await api.person("one more");
      await group(taras, uncle);
      await rsvp(olya, eventId, "no");
      await rsvp(mother, eventId, "no");
      expect((await draw(taras, eventId)).status).toBe(200);
    },
    "it is cancelled": ({ taras, eventId }) => cancel(taras, eventId),
    "its organizer is gone": ({ taras }) => erase(taras),
    "it is moved to today": ({ taras, eventId }) =>
      done("PATCH", `events/${eventId}`, taras, { date: lastDay() }),
    "its day passes": async ({ eventId }) => {
      await api.sql`update events set date = ${lastDay(1)} where id = ${eventId}`;
      // that can be the day before yesterday, and what is taken after an event is not its secret
      await api.sql`update claims set created_at = created_at - interval '2 days'`;
    },
  };

  it.each(Object.keys(endings))("show nobody who is in the draw, after: %s", async (name) => {
    const world = await shop();
    const { taras, andrii, aunt, uncle, host, seen } = world;
    await endings[name]?.(world);
    for (const who of name === "its organizer is gone" ? [andrii] : [taras, andrii]) {
      expect(await seen(who)).toEqual([]);
    }
    for (const who of [uncle, host]) expect(await seen(who)).toEqual(["aunt"]);
    expect(await seen(aunt)).toEqual([]);
  });

  it("stay hidden on a list that is read by its link", async () => {
    const { olya, mother, aunt, taras, uncle } = await circle().then(async (world) => ({
      ...world,
      uncle: await api.person("uncle"),
    }));
    await group(aunt, uncle);
    const audience = { visibility: "link" };
    const listId = await made(olya, "wishlists", { title: "Мої", audience });
    const { token } = await done("GET", `wishlists/${listId}/share-link`, olya);
    for (const who of [mother, aunt]) {
      const itemId = await made(olya, `wishlists/${listId}/items`, { title: "Чашка" });
      await done("POST", "shared", who, { token });
      const claim = { quantity: 1, showName: true, status: "reserved" };
      await done("PUT", `items/${itemId}/claim`, who, claim);
    }
    const named = async (who: Person) => {
      const text = JSON.stringify(await done("POST", "shared", who, { token }));
      return ["mother", "aunt"].filter((name) => text.includes(name));
    };
    expect(await named(taras)).toEqual([]);
    expect(await named(uncle)).toEqual(["aunt"]);
  });

  it("stay hidden when a guest from the draw becomes someone else", async () => {
    const { guest, uncle, host, aunt, taras, eventId, seen } = await shop();
    // out of the event first, so only what is remembered of the draw can hide them
    await takeOut(taras, eventId, guest);
    expect((await merge(uncle, guest)).status).toBe(204);
    // now a reader who was in the draw: sees nobody; and a giver who was in it: is not seen
    expect(await seen(uncle)).toEqual([]);
    expect(await seen(host)).toEqual(["aunt"]);
    expect(await seen(aunt)).toEqual([]);
  });

  it("stay hidden when the place that is given up is the account’s", async () => {
    const { andrii, guest, host, taras, eventId, seen } = await shop();
    await takeOut(taras, eventId, andrii);
    expect((await merge(andrii, guest)).status).toBe(204);
    expect((await read(andrii, eventId)).answer).toBe("yes");
    expect((await read(taras, eventId)).santa?.needsRedraw).toBe(true);
    expect(await seen(andrii)).toEqual([]);
    expect(await seen(host)).toEqual(["aunt"]);
    expect(await broken()).toEqual([]);
  });

  it("are shown again for what is claimed once the event is over", async () => {
    const { olya, mother, taras, eventId, seen, listId } = await shop();
    await api.sql`update events set date = ${day(-4)} where id = ${eventId}`;
    await api.sql`update claims set created_at = now() - interval '4 days'
      where user_id = ${mother.id}`;
    const itemId = await made(olya, `wishlists/${listId}/items`, { title: "Пізніше" });
    const late = { quantity: 1, showName: true, status: "reserved" };
    await done("PUT", `items/${itemId}/claim`, mother, late);
    // hers from before is still a secret, hers from after is not
    expect((await seen(taras)).filter((name) => name === "mother")).toHaveLength(1);
  });
});

describe("the surprise: whom an event is for (FR-002, FR-003)", () => {
  /** Everything the person can ask or try, right and wrong, about an event and its pools. */
  async function asked(who: Person, all: Record<string, Person>, eventId: string, poolId: string) {
    const other = all.andrii?.id ?? "";
    const target = { target: budget, groupId: null, eventId, people: [other] };
    const calls = [
      ["GET", "events"],
      ["GET", `events/${eventId}`],
      ["GET", `events/${eventId}/my-giftee`],
      ["GET", "pools"],
      ["GET", `pools/${poolId}`],
      ["GET", "me/gifts"],
      ["GET", "people"],
      ["PUT", `events/${eventId}/rsvp`, { answer: "yes" }],
      ["PUT", `events/${eventId}/exclusions`, { exclusions: [] }],
      ["POST", `events/${eventId}/draw`, { again: true }],
      ["POST", "pools", { ...target, recipientId: who.id, title: "Мені" }],
      ["POST", "pools", { ...target, recipientId: all.taras?.id, title: "Йому" }],
      ["POST", `events/${eventId}/participants`, { people: [who.id] }],
      ["POST", `events/${eventId}/participants`, { people: [other] }],
      ["DELETE", `events/${eventId}/participants/${randomUUID()}`],
      ["DELETE", `events/${eventId}/participants/${who.id}`],
      ["DELETE", `events/${eventId}/participants/${other}`],
      ["PATCH", `events/${eventId}`, { title: "Інша" }],
      ["DELETE", `events/${eventId}`],
      ["GET", `events/${eventId}`],
    ] as const;
    const said = [];
    for (const [method, path, body] of calls) {
      const answer = await api.call(method, path, who, body);
      expect(answer.status, `${method} ${path}`).toBeLessThan(500);
      const { date: _, etag: __, ...headers } = answer.headers;
      said.push([method, answer.status, headers, plain(all, answer.body)]);
    }
    return said;
  }

  it.each(["somebody else", "themselves"])(
    "learns nothing of its pools, whatever they try, when it is organized by %s",
    async (by) => {
      const run = async (gives: boolean) => {
        const { all, taras, olya, andrii, mother } = await circle();
        const organizer = by === "themselves" ? olya : taras;
        const people = [taras, andrii, mother].filter((who) => who !== organizer);
        const eventId = await party(organizer, {
          honoreeId: olya.id,
          budget,
          people: ids(...people),
        });
        let poolId: string = randomUUID();
        if (gives) {
          const more = { recipientId: olya.id, eventId, people: ids(andrii, taras) };
          poolId = (await pool(mother, more)).body.id;
          await done("PUT", `pools/${poolId}/pledge`, andrii, { amountMinor: 700 });
          const bought = await pool(andrii, { ...more, people: ids(mother) });
          await done("PATCH", `pools/${bought.body.id}`, andrii, { status: "bought" });
          expect((await read(andrii, eventId)).pools).toHaveLength(2);
        }
        return asked(olya, all, eventId, poolId);
      };
      expect(await run(true)).toEqual(await run(false));
    },
  );

  it("is not told that there is a budget, or that it changed", async () => {
    const { all, taras, olya, andrii } = await circle();
    const event = { honoreeId: olya.id, people: ids(andrii) };
    const told = async (more: Values, changed: object | null) => {
      const eventId = await party(taras, { ...event, ...more });
      const before = await api.call("GET", `events/${eventId}`, olya);
      if (changed) await done("PATCH", `events/${eventId}`, taras, { budget: changed });
      const after = await api.call("GET", `events/${eventId}`, olya);
      expect(after.body).toEqual(before.body);
      return plain(all, after.body);
    };
    const without = await told({}, null);
    expect(await told({ budget }, { minor: 1, currency: "EUR" })).toEqual(without);
    expect(JSON.stringify(without)).toContain('"budget":null');
  });

  it("finds nothing when a merge makes it their own celebration", async () => {
    const { taras, andrii, mother, guest, groupId } = await circle();
    const eventId = await party(taras, {
      groupId,
      honoreeId: guest.id,
      budget,
      people: ids(andrii, mother),
    });
    const more = { recipientId: guest.id, eventId, groupId, people: ids(mother, taras) };
    const { body } = await pool(andrii, more);
    expect((await read(mother, eventId)).pools).toHaveLength(1);
    expect((await merge(mother, guest)).status).toBe(204);
    expect(await read(mother, eventId)).toMatchObject({ pools: null, budget: null, answer: null });
    expect((await api.call("GET", `pools/${body.id}`, mother)).status).toBe(404);
    expect((await api.call("GET", "pools", mother)).body).toEqual([]);
    expect((await read(andrii, eventId)).pools).toHaveLength(1);
    expect(await broken()).toEqual([]);
  });
});

/** One world in which every step below can be taken, alone or at the same moment as another. */
async function crowd() {
  const base = await circle();
  const { taras, olya, andrii, mother, guest, aunt, groupId } = base;
  const partyId = await party(andrii, {
    groupId,
    honoreeId: olya.id,
    people: ids(taras, mother, guest),
  });
  const guestPartyId = await party(aunt, {
    groupId,
    honoreeId: guest.id,
    people: ids(taras, mother),
  });
  const more = { recipientId: guest.id, eventId: guestPartyId, groupId };
  expect((await pool(mother, { ...more, people: ids(taras) })).status).toBe(201);
  // without a group, so it is not a matter of the group who is in it
  const freeId = await started(mother, { people: ids(taras, olya, andrii) });
  await agree(freeId, taras, olya, andrii);
  expect((await draw(mother, freeId)).status).toBe(200);
  return { ...base, partyId, guestPartyId, freeId };
}
type Crowd = Awaited<ReturnType<typeof crowd>>;
type Step = (world: Crowd, on: number) => Promise<Answer>;

const steps: Record<string, Step> = {
  draw: ({ taras, eventId }, on) => draw(taras, eventId, true, on),
  "draw the free one": ({ mother, freeId }, on) => draw(mother, freeId, true, on),
  exclude: ({ taras, olya, guest, eventId }, on) => exclude(taras, eventId, [[olya, guest]], on),
  "exclude in the free one": ({ mother, olya, andrii, freeId }, on) =>
    exclude(mother, freeId, [[olya, andrii]], on),
  decline: ({ olya, eventId }, on) => rsvp(olya, eventId, "no", on),
  "the guest declines": ({ guest, eventId }, on) => rsvp(guest, eventId, "no", on),
  "take the guest out": ({ taras, guest, eventId }, on) => takeOut(taras, eventId, guest, on),
  "take out who may be gone": ({ mother, andrii, freeId }, on) =>
    takeOut(mother, freeId, andrii, on),
  "ask one more": ({ taras, aunt, eventId }, on) => invite(taras, eventId, [aunt], on),
  "ask the guest again": ({ taras, guest, olya, eventId }, on) =>
    invite(taras, eventId, [guest, olya], on),
  cancel: ({ taras, eventId }, on) => cancel(taras, eventId, on),
  "cancel the party": ({ andrii, partyId }, on) => cancel(andrii, partyId, on),
  rename: ({ andrii, partyId }, on) =>
    ask(on, "PATCH", `events/${partyId}`, andrii, { title: "Ювілей", date: day(8) }),
  "start one more": ({ taras, guest, olya, andrii, groupId }, on) =>
    start(taras, { groupId, people: ids(guest, olya, andrii) }, on),
  "start a party for the guest": ({ olya, guest, mother, groupId }, on) =>
    ask(on, "POST", "events", olya, {
      ...partyValues,
      groupId,
      honoreeId: guest.id,
      people: [mother.id],
    }),
  "start a pool in the party": ({ mother, olya, guest, groupId, partyId }, on) =>
    pool(mother, { recipientId: olya.id, eventId: partyId, groupId, people: ids(guest) }, on),
  "leave the group": ({ andrii, groupId }, on) => expel(andrii, groupId, andrii, on),
  "remove the organizer": ({ host, taras, groupId }, on) => expel(host, groupId, taras, on),
  "remove the guest": ({ host, guest, groupId }, on) => expel(host, groupId, guest, on),
  "delete the group": ({ host, groupId }, on) => ask(on, "DELETE", `groups/${groupId}`, host),
  "delete the organizer": ({ taras }, on) => erase(taras, on),
  "delete whom it is for": ({ olya }, on) => erase(olya, on),
  "delete the guest": ({ guest }, on) => erase(guest, on),
  "delete the owner of the group": ({ host }, on) => erase(host, on),
  "merge the guest into someone in it": ({ mother, guest }, on) => merge(mother, guest, on),
  "merge the guest into whom it is for": ({ olya, guest }, on) => merge(olya, guest, on),
  "merge the guest into someone outside": ({ aunt, guest }, on) => merge(aunt, guest, on),
};
const pairs = Object.keys(steps).flatMap((one, index) =>
  Object.keys(steps)
    .slice(index)
    .map((two) => [one, two] as const),
);
const meetings = ["turn", "profiles", "group_members", "groups"] as const;
/** All pairs at all meetings take a while, so a run takes a part. `EVENT_RACES=all` runs all. */
const everyRace = process.env.EVENT_RACES === "all";
const share = 6 * meetings.length;

/** What was checked is not checked again with every world that follows. */
async function clear() {
  await api.sql`update gift_pools set event_id = null where event_id is not null`;
  await api.sql`delete from events`;
}

/** The same numbers for the same seed, so a sequence that fails can be taken again. */
function dice(seed: number) {
  let state = seed;
  return (sides: number) => {
    state = (state * 48271) % 2147483647;
    return state % sides;
  };
}

/** Waits until this many connections stand in line for a lock, or a moment. */
async function inLine(waiting: number) {
  for (let look = 0; look < 12; look += 1) {
    const [row] = await api.sql`select count(*)::int as waiting from pg_stat_activity
      where datname = current_database() and wait_event_type = 'Lock'`;
    if ((row?.waiting ?? 0) >= waiting) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

describe("every two steps at the same moment", () => {
  it.each(meetings)(
    "meeting at %s",
    async (where) => {
      const failed: string[] = [];
      const here = pairs.filter((_, index) => everyRace || meetings[index % share] === where);
      for (const pair of here) {
        const world = await crowd();
        let answers: Promise<Answer | undefined>[] = [];
        await holder.begin(async (hold) => {
          if (where === "turn") {
            await hold`select pg_advisory_xact_lock(hashtextextended('claims', 0))`;
          } else await hold`lock table ${hold(where)} in exclusive mode`;
          answers = pair.map((name, index) => Promise.resolve(steps[name]?.(world, index + 1)));
          await inLine(2);
        });
        const said = (await Promise.all(answers)).map((answer) => answer?.status ?? 0);
        const wrong = await broken();
        if (wrong.length || said.some((status) => status < 200 || status >= 500)) {
          failed.push([...pair, ...said, ...wrong].join(" | "));
        }
        await clear();
      }
      expect(failed).toEqual([]);
    },
    everyRace ? 3_600_000 : 60_000,
  );
});

describe("four steps at the same moment", () => {
  it(
    "never wait for each other in a circle, and never break a rule",
    async () => {
      const known = Object.keys(steps);
      const failed: string[] = [];
      for (let seed = 1; seed <= (everyRace ? 600 : 25); seed += 1) {
        const roll = dice(seed * 104729);
        const taken = [1, 2, 3, 4].map(() => known[roll(known.length)] ?? "");
        const world = await crowd();
        const answers = await Promise.all(
          taken.map((name, on) => Promise.resolve(steps[name]?.(world, on + 1))),
        );
        const wrong = await broken();
        if (wrong.length || !answers.every((answer) => answer && answer.status < 500)) {
          const said = taken.map((name, on) => `${name} ${answers[on]?.status}`);
          failed.push([`seed ${seed}`, ...said, ...wrong].join(" | "));
        }
        await clear();
      }
      expect(failed).toEqual([]);
    },
    everyRace ? 1_800_000 : 60_000,
  );

  it("nobody is told a giftee of a draw that was replaced meanwhile, and all get one", async () => {
    const { taras, olya, andrii, mother, guest, eventId } = await circle();
    const all = [taras, olya, andrii, mother, guest];
    const looks = all.flatMap((who, index) =>
      [1, 2, 3].map(() => ask(1 + (index % 4), "GET", `events/${eventId}/my-giftee`, who)),
    );
    const said = await Promise.all([...looks, draw(taras, eventId), draw(taras, eventId, true, 4)]);
    // while a draw is replaced, nobody is without a giftee for a moment
    for (const { status, body } of said.slice(0, looks.length)) {
      expect(status).toBe(200);
      expect(body.giftee).not.toBeNull();
    }
    const given = [];
    for (const who of all) given.push((await giftee(who, eventId)).giftee?.userId ?? "");
    expect(given.toSorted()).toEqual(ids(...all).toSorted());
  });
});

/** Takes steps one after another until one breaks something, and says which ones they were. */
async function walk(seed: number) {
  const roll = dice(seed * 7919);
  const known = Object.entries(steps);
  const world = await crowd();
  const taken: string[] = [];
  while (taken.length < 14) {
    const [name, step] = known[roll(known.length)] ?? [];
    const status = (await step?.(world, 0))?.status ?? 500;
    taken.push(`${name} ${status}`);
    const wrong = await broken();
    if (wrong.length || status >= 500) return [`seed ${seed}`, ...taken, ...wrong].join(" | ");
  }
  return undefined;
}

describe("coming and going", () => {
  it("many steps one after another keep every rule, whoever takes them", async () => {
    const failed: (string | undefined)[] = [];
    for (let seed = 1; seed <= (everyRace ? 60 : 6); seed += 1) failed.push(await walk(seed));
    expect(failed.filter(Boolean)).toEqual([]);
  }, 60_000);

  it("a merge keeps the exclusions of both, and never makes one of somebody and themselves", async () => {
    const { taras, olya, andrii, mother, guest, eventId } = await circle();
    await exclude(taras, eventId, [
      [guest, mother],
      [mother, guest],
      [guest, olya],
      [mother, olya],
      [andrii, guest],
    ]);
    expect((await merge(mother, guest)).status).toBe(204);
    const { santa } = await read(taras, eventId);
    expect(santa?.exclusions).toHaveLength(2);
    expect(santa?.exclusions).toContainEqual({ giverId: mother.id, receiverId: olya.id });
    expect(santa?.exclusions).toContainEqual({ giverId: andrii.id, receiverId: mother.id });
    expect(await broken()).toEqual([]);
  });

  it("whoever comes back is asked again, with nothing left of who was kept from them", async () => {
    const { taras, andrii, mother, eventId } = await circle();
    await exclude(taras, eventId, [[andrii, mother]]);
    await takeOut(taras, eventId, andrii);
    expect((await read(taras, eventId)).santa?.exclusions).toEqual([]);
    await invite(taras, eventId, [andrii]);
    const event = await read(andrii, eventId);
    expect(event.answer).toBe("invited");
    expect(event.santa?.needsRedraw).toBe(true);
    expect((await giftee(andrii, eventId)).giftee).toBeNull();
  });

  it("a hundred people take part and are paired, and one more is refused", async () => {
    const { host, taras, groupId } = await circle();
    const many: Person[] = [];
    for (let index = 0; index < 99; index += 1) many.push({ id: randomUUID(), token: "" });
    await api.sql`insert into profiles ${api.sql(
      many.map(({ id }, index) => ({
        id,
        display_name: `Гість ${index}`,
        is_guest: false,
        locale: "uk",
      })),
    )}`;
    await group(taras, ...many);
    const eventId = await started(taras, { people: ids(...many) });
    await api.sql`update event_participants set rsvp = 'yes' where event_id = ${eventId}`;
    const full = await invite(taras, eventId, [host]);
    expect(full).toMatchObject({ status: 409, body: { code: "EVENT_FULL" } });
    // asking those who are there already is no change
    expect((await invite(taras, eventId, many)).status).toBe(201);
    expect((await draw(taras, eventId)).status).toBe(200);
    expect(await broken()).toEqual([]);

    const tooMany = { groupId, people: [...ids(...many), host.id] };
    expect((await start(taras, tooMany)).status).toBe(400);
    const [out] = many;
    if (out) await takeOut(taras, eventId, out);
    expect((await invite(taras, eventId, [host])).status).toBe(201);
  });
});

describe("who may do what", () => {
  const nobody = undefined;
  /** What each of them is answered: whether they may read, and what a change says. */
  const expected = {
    stranger: 404,
    "a member of the group": 404,
    "someone taken out": 404,
    "someone who left the group": 404,
    "a guest who takes part": 403,
    "a participant": 403,
    "whom it is for": 403,
    nobody: 401,
    "a guest in no group": 403,
    "someone deleted": 401,
  };

  it.each(Object.keys(expected) as (keyof typeof expected)[])(
    "%s changes nothing in someone else’s event",
    async (role) => {
      const { taras, olya, andrii, mother, guest, aunt, host, groupId } = await circle();
      const of = { groupId, people: ids(andrii, mother, guest, aunt) };
      const santaId = await started(taras, of);
      const partyId = await party(taras, { ...of, honoreeId: olya.id });
      for (const id of [santaId, partyId]) {
        await agree(id, andrii, mother, guest, aunt);
        await takeOut(taras, id, aunt);
      }
      const who = {
        stranger: () => api.person("stranger"),
        "a member of the group": async () => host,
        "someone taken out": async () => aunt,
        "someone who left the group": async () => {
          await expel(mother, groupId);
          return mother;
        },
        "a guest who takes part": async () => guest,
        "a participant": async () => andrii,
        "whom it is for": async () => olya,
        nobody: async () => nobody,
        "a guest in no group": () => api.person("lost", { guest: true }),
        "someone deleted": async () => {
          await erase(mother);
          return mother;
        },
      }[role];
      const caller = await who();
      const events = role === "whom it is for" ? [partyId] : [santaId, partyId];
      const before = await api.sql`select * from event_participants order by event_id, user_id`;
      for (const id of events) {
        for (const [method, path, body] of [
          ["PATCH", "", { title: "Моя" }],
          ["DELETE", "", undefined],
          ["POST", "/participants", { people: [host.id] }],
          ["DELETE", `/participants/${andrii.id}`, undefined],
          ["DELETE", `/participants/${randomUUID()}`, undefined],
          ["PUT", "/exclusions", { exclusions: [] }],
          ["POST", "/draw", { again: true }],
        ] as const) {
          const { status } = await api.call(method, `events/${id}${path}`, caller, body);
          expect(status, `${method} ${path}`).toBe(expected[role]);
        }
        const reads = expected[role] === 403 && role !== "a guest in no group";
        for (const path of ["", "/my-giftee"]) {
          const { status } = await api.call("GET", `events/${id}${path}`, caller);
          expect(status, `GET ${path}`).toBe(reads ? 200 : expected[role]);
        }
      }
      expect(await api.sql`select * from event_participants order by event_id, user_id`).toEqual(
        before,
      );
      expect((await read(taras, santaId)).title).toBe("Новий рік");
    },
  );

  it("an event that does not exist, and one of others, are answered in the same words", async () => {
    const { taras, olya, eventId } = await circle();
    const stranger = await api.person("stranger");
    const answers = async (id: string) => {
      const said = [];
      for (const [method, path, body] of [
        ["GET", ""],
        ["GET", "/my-giftee"],
        ["PATCH", "", { title: "Х" }],
        ["DELETE", ""],
        ["POST", "/draw", { again: true }],
        ["PUT", "/rsvp", { answer: "yes" }],
        ["POST", "/participants", { people: [olya.id] }],
      ] as const) {
        const { status, body: text } = await api.call(
          method,
          `events/${id}${path}`,
          stranger,
          body,
        );
        said.push([status, text]);
      }
      const more = { recipientId: olya.id, eventId: id, people: [taras.id] };
      const { status, body } = await pool(stranger, more);
      return [...said, [status, body]];
    };
    expect(await answers(eventId)).toEqual(await answers(randomUUID()));
    expect((await api.call("GET", "events/nothing", stranger)).status).toBe(404);
  });

  it("whom the organizer names is checked, also when they know them from another group", async () => {
    const { taras, eventId, host, groupId } = await circle();
    const workmate = await api.person("workmate");
    await group(taras, workmate);
    const wrong = await invite(taras, eventId, [host, workmate]);
    expect(wrong.status).toBe(400);
    // and nobody of them was asked
    expect((await read(taras, eventId)).participants).toHaveLength(5);
    await erase(workmate);
    for (const gone of [workmate.id, randomUUID()]) {
      expect((await start(taras, { people: [gone] })).status).toBe(400);
      expect((await invite(taras, eventId, [{ id: gone, token: "" }])).status).toBe(400);
    }
    const others = { groupId: randomUUID(), people: [] };
    expect((await start(taras, others)).status).toBe(400);
    const { body: theirs } = await api.call("POST", "groups", host, { name: "Ч", emoji: "🎈" });
    expect((await start(taras, { groupId: theirs.id })).status).toBe(400);
    expect(groupId).not.toBe(theirs.id);
  });
});

describe("what may be written", () => {
  const wrong: Record<string, Values> = {
    "no title": { title: undefined },
    "an empty title": { title: " \u200b " },
    "a title that is too long": { title: "я".repeat(121) },
    "a control character": { title: "а\u0000б" },
    "no day": { date: undefined },
    "a time": { date: `${day(3)}T10:00:00Z` },
    "a day that does not exist": { date: "2027-02-30" },
    "the year zero": { date: "0000-01-01" },
    "the first year": { date: "0001-01-01" },
    "a day that is over everywhere": { date: lastDay(1) },
    "an amount without a currency": { budget: { minor: 5 } },
    "a negative budget": { budget: { minor: -1, currency: "UAH" } },
    "a budget past an integer": { budget: { minor: 2 ** 31, currency: "UAH" } },
    "half a cent": { budget: { minor: 0.5, currency: "UAH" } },
    "a currency that is none": { budget: { minor: 5, currency: "грн" } },
    "an id that is none": { people: ["olya"] },
    "a person for a Santa": { honoreeId: null },
    "another kind": { type: "wedding" },
    "something unknown": { drawnAt: null },
    "an organizer": { organizerId: randomUUID() },
  };

  it.each(Object.keys(wrong))("no event with %s", async (name) => {
    const taras = await api.person("taras");
    const { status, body } = await start(taras, wrong[name] ?? {});
    expect([status, typeof body?.code]).toEqual([400, "string"]);
    expect((await api.call("GET", "events", taras)).body).toEqual([]);
  });

  it("no change with nothing in it, unknown words, or a day that is over", async () => {
    const { taras, eventId } = await circle();
    const before = await read(taras, eventId);
    for (const change of [
      {},
      [],
      null,
      { title: null },
      { date: null },
      { date: lastDay(1) },
      { date: "0000-01-01" },
      { needsRedraw: false },
      { cancelledAt: null, title: "Х" },
      { budget: { minor: 1 } },
    ]) {
      const { status } = await ask(0, "PATCH", `events/${eventId}`, taras, change);
      expect(status, JSON.stringify(change)).toBe(400);
    }
    expect(await read(taras, eventId)).toEqual(before);
  });

  it("the longest title of any kind, the last day there is, the largest budget, and today", async () => {
    const taras = await api.person("taras");
    const title = `${"👩‍👩‍👧"}تصبحون${"𝔘".repeat(100)}`;
    const largest = { minor: 2147483647, currency: "UAH" };
    for (const more of [{ title }, { date: "9999-12-31" }, { date: lastDay() }]) {
      const { status, body } = await start(taras, more);
      expect([status, body]).toMatchObject([201, { state: "open", ...more }]);
    }
    const rich = await start(taras, { budget: largest });
    expect([201, 400]).toContain(rich.status);
    expect((await start(taras, { budget: { minor: 0, currency: "UAH" } })).status).toBeLessThan(
      500,
    );
    // the last day is still open to an answer, and to the names it hides
    expect((await api.call("GET", "events", taras)).status).toBe(200);
  });

  it("the same person or pair twice counts once, in capital letters too", async () => {
    const { taras, olya, andrii, mother, eventId, groupId } = await circle();
    const people = [olya.id, olya.id.toUpperCase(), andrii.id, mother.id];
    const { status, body } = await start(taras, { groupId, people });
    expect([status, body.participants?.length]).toEqual([201, 4]);
    expect((await start(taras, { groupId, people: [taras.id.toUpperCase()] })).status).toBe(400);
    const pair = { giverId: olya.id, receiverId: andrii.id };
    const capital = { giverId: olya.id.toUpperCase(), receiverId: andrii.id.toUpperCase() };
    const twice = await ask(0, "PUT", `events/${eventId.toUpperCase()}/exclusions`, taras, {
      exclusions: [pair, capital, pair],
    });
    expect(twice.body.santa.exclusions).toEqual([pair]);
    const itself = { giverId: olya.id, receiverId: olya.id.toUpperCase() };
    for (const exclusions of [[itself], [{ ...pair, giverId: randomUUID() }], null, [null]]) {
      const answer = await ask(0, "PUT", `events/${eventId}/exclusions`, taras, { exclusions });
      expect(answer.status).toBe(400);
    }
  });

  it("only yes or no is an answer, and a draw says whether it is again", async () => {
    const { taras, olya, eventId } = await circle();
    for (const answer of ["invited", "maybe", null, true]) {
      expect((await ask(0, "PUT", `events/${eventId}/rsvp`, olya, { answer })).status).toBe(400);
    }
    for (const body of [undefined, {}, { again: "yes" }, { again: true, pairs: [] }]) {
      expect((await ask(0, "POST", `events/${eventId}/draw`, taras, body)).status).toBe(400);
    }
    // and nobody answers for someone else
    const forOther = { answer: "no", userId: taras.id };
    expect((await ask(0, "PUT", `events/${eventId}/rsvp`, olya, forOther)).status).toBe(400);
  });

  it("as many exclusions as a full event can need fit in one request", async () => {
    const { taras } = await circle();
    const many = Array.from({ length: 99 }, () => ({ id: randomUUID(), token: "" }));
    await api.sql`insert into profiles ${api.sql(
      many.map(({ id }) => ({ id, display_name: "Х", is_guest: false, locale: "uk" })),
    )}`;
    await group(taras, ...many);
    const eventId = await started(taras, { people: ids(...many) });
    // ten families of ten, who give to nobody at home
    const all = [taras, ...many];
    const home = (index: number) => Math.floor(index / 10);
    const apart = all.flatMap((giver, one) =>
      all
        .filter((_, two) => one !== two && home(one) === home(two))
        .map((receiver): [Person, Person] => [giver, receiver]),
    );
    expect(apart).toHaveLength(900);
    const { status, body } = await exclude(taras, eventId, apart);
    expect([status, body?.santa?.exclusions?.length]).toEqual([200, 900]);
    // one more is refused, and changes nothing
    const [stranger = taras] = many.slice(-1);
    expect((await exclude(taras, eventId, [...apart, [taras, stranger]])).status).toBe(400);
    expect((await read(taras, eventId)).santa?.exclusions).toHaveLength(900);
  });
});

describe("the edge of a day", () => {
  it("an event is open until its day is over everywhere, and then closed to every change", async () => {
    const { taras, olya, eventId } = await circle();
    await done("PATCH", `events/${eventId}`, taras, { date: lastDay() });
    expect((await read(olya, eventId)).state).toBe("open");
    expect((await rsvp(olya, eventId, "no")).status).toBe(204);
    expect((await rsvp(olya, eventId, "yes")).status).toBe(204);
    expect((await draw(taras, eventId)).status).toBe(200);
    await api.sql`update events set date = ${lastDay(1)} where id = ${eventId}`;
    expect((await read(olya, eventId)).state).toBe("past");
    expect((await rsvp(olya, eventId, "no")).body.code).toBe("EVENT_OVER");
    expect((await giftee(olya, eventId)).giftee).not.toBeNull();
  });

  it("a past event is not touched by what happens to its people, but for what is deleted", async () => {
    const { taras, olya, andrii, mother, host, guest, eventId, groupId } = await circle();
    await fix(eventId, taras, olya, andrii, mother, guest);
    await api.sql`update events set date = ${lastDay(1)} where id = ${eventId}`;
    await group(host, guest);
    await expel(andrii, groupId);
    await erase(mother);
    await ask(0, "DELETE", `groups/${groupId}`, host);
    expect(await read(taras, eventId)).toMatchObject({ state: "past", group: null });
    expect((await read(taras, eventId)).santa?.needsRedraw).toBe(false);
    expect((await giftee(taras, eventId)).giftee?.userId).toBe(olya.id);
    // whom andrii gave something is gone, and so is their name
    expect((await giftee(andrii, eventId)).giftee).toBeNull();
    expect((await api.call("GET", `events/${eventId}`, guest)).status).toBe(404);
  });
});
