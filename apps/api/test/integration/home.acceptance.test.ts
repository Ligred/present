import {
  eventSummarySchema,
  giftSchema,
  groupSummarySchema,
  meSchema,
  personSchema,
  poolSummarySchema,
  wishlistSchema,
  wishlistSummarySchema,
} from "@present/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { startApi, type Person } from "./api-app.js";

// Spec "Home", T064: everything the home screen reads, asked for as it asks, by each person who
// could learn something there that they must not. Answers are compared as they are on the wire.

let api: Awaited<ReturnType<typeof startApi>>;
let base: string;

beforeAll(async () => {
  api = await startApi();
  base = await api.app.getUrl();
}, 60_000);
afterAll(() => api?.stop());

const day = (fromNow: number) =>
  new Date(Date.now() + fromNow * 86_400_000).toISOString().slice(0, 10);
const everyone = { visibility: "connections" };
const uah = (minor: number) => ({ minor, currency: "UAH" });

async function ask(who: Person, method: string, path: string, body?: object) {
  const answer = await api.call(method, path, who, body);
  expect(answer.status, `${method} ${path}`).toBeLessThan(300);
  return answer.body;
}
const made = async (who: Person, path: string, body: object) =>
  (await ask(who, "POST", path, body)).id as string;

async function wire(who: Person, path: string) {
  const response = await fetch(`${base}/api/${path}`, {
    headers: { authorization: `Bearer ${who.token}` },
  });
  const headers = Object.fromEntries(response.headers);
  delete headers.date;
  expect(response.status, path).toBe(200);
  return { path, headers, text: await response.text() };
}

/** All that Home reads, and the first list of everyone, because anybody can lead it. */
async function home(who: Person) {
  const [me, groups, people, events, gifts, pools] = [
    await wire(who, "me"),
    await wire(who, "groups"),
    await wire(who, "people"),
    await wire(who, "events"),
    await wire(who, "me/gifts"),
    await wire(who, "pools"),
  ];
  const answers = [me, groups, people, events, gifts, pools];
  for (const { userId } of personSchema.array().parse(JSON.parse(people.text))) {
    const lists = await wire(who, `people/${userId}/wishlists`);
    const [first] = wishlistSummarySchema.array().parse(JSON.parse(lists.text));
    answers.push(lists);
    if (first) answers.push(await wire(who, `wishlists/${first.id}`));
  }
  return {
    answers,
    text: answers.map(({ text }) => text).join("\n"),
    me: meSchema.parse(JSON.parse(me.text)),
    groups: groupSummarySchema.array().parse(JSON.parse(groups.text)),
    people: personSchema.array().parse(JSON.parse(people.text)),
    events: eventSummarySchema.array().parse(JSON.parse(events.text)),
    gifts: giftSchema.array().parse(JSON.parse(gifts.text)),
    pools: poolSummarySchema.array().parse(JSON.parse(pools.text)),
  };
}

/** Оля, whose birthday is near and who has wishes, and four who give. All know each other. */
async function family() {
  const [olya, andrii, ira, taras, guest] = [
    await api.person("Оля"),
    await api.person("Андрій"),
    await api.person("Ірина"),
    await api.person("Тарас"),
    await api.person("Дід", { guest: true }),
  ];
  const all = [olya, andrii, ira, taras, guest];
  const groupId = await made(olya, "groups", { name: "Сім’я", emoji: "🏠" });
  const second = await made(olya, "groups", { name: "Друзі", emoji: "🎈" });
  for (const { id } of all.slice(1)) {
    await api.sql`insert into group_members (group_id, user_id, role)
      values (${groupId}, ${id}, 'member'), (${second}, ${id}, 'member')`;
  }
  const soon = new Date(Date.now() + 10 * 86_400_000);
  const birthday = { day: soon.getUTCDate(), month: soon.getUTCMonth() + 1 };
  await ask(olya, "PATCH", "me", { birthday });
  const listId = await made(olya, "wishlists", { title: "Мої бажання", audience: everyone });
  const wish = (title: string) =>
    made(olya, `wishlists/${listId}/items`, { title, quantity: 2, price: uah(65000) });
  const wishes = { cup: await wish("Чашка"), book: await wish("Книга"), bike: await wish("Велик") };
  return { olya, andrii, ira, taras, guest, all, groupId, listId, wishes, birthday };
}
type Family = Awaited<ReturnType<typeof family>>;

const secretTitle = "Квиток на концерт";

/** Claims of every sort on her wishes, and pools for her with a wish and without one. */
async function giveEverything({ olya, andrii, ira, guest, groupId, wishes }: Family) {
  const claim = (who: Person, itemId: string, status: string, showName: boolean) =>
    ask(who, "PUT", `items/${itemId}/claim`, { quantity: 1, status, showName });
  await claim(andrii, wishes.cup, "reserved", true);
  await claim(ira, wishes.cup, "bought", false);
  await claim(guest, wishes.book, "bought", true);
  const pool = { target: uah(100000), groupId, people: [ira.id] };
  const onWish = await made(andrii, "pools", { ...pool, itemId: wishes.bike });
  const free = await made(andrii, "pools", {
    ...pool,
    recipientId: olya.id,
    title: secretTitle,
  });
  await ask(ira, "PUT", `pools/${onWish}/pledge`, { amountMinor: 30000 });
  return { onWish, free };
}

describe("the home of somebody who is given to", () => {
  it("is the same to the last byte, whatever is claimed, bought or collected for them", async () => {
    const world = await family();
    const before = await home(world.olya);
    const pools = await giveEverything(world);
    const after = await home(world.olya);
    expect(after.answers).toEqual(before.answers);
    expect([after.gifts, after.pools]).toEqual([[], []]);
    expect(after.text).not.toContain(secretTitle);

    // and stays so while it goes on, and once it is all over
    await ask(world.andrii, "PATCH", `pools/${pools.free}`, { status: "bought" });
    await ask(world.andrii, "PATCH", `pools/${pools.onWish}`, { status: "cancelled" });
    await ask(world.guest, "DELETE", `items/${world.wishes.book}/claim`);
    expect((await home(world.olya)).answers).toEqual(before.answers);
  });

  it("while the givers see on theirs what is still free, and only their own gifts", async () => {
    const world = await family();
    const { onWish, free } = await giveEverything(world);
    const { andrii, ira, taras, guest, listId, wishes, olya, birthday } = world;
    const [his, hers, others, guests] = [
      await home(andrii),
      await home(ira),
      await home(taras),
      await home(guest),
    ];
    for (const { people, groups } of [his, hers, others, guests]) {
      // in two groups together, and still each person once
      expect(people.map(({ userId }) => userId).toSorted()).toHaveLength(4);
      expect(new Set(people.map(({ userId }) => userId)).size).toBe(4);
      expect(people.find(({ userId }) => userId === olya.id)?.birthday).toEqual(birthday);
      expect(groups).toHaveLength(2);
    }
    expect(his.gifts.map(({ itemId }) => itemId)).toEqual([wishes.cup]);
    expect(his.pools.map(({ id }) => id).toSorted()).toEqual([onWish, free].toSorted());
    expect(guests.gifts.map(({ itemId }) => itemId)).toEqual([wishes.book]);
    // somebody in none of it learns that a wish is taken, and nothing of the pools
    expect([others.gifts, others.pools]).toEqual([[], []]);
    expect(others.text).not.toContain(secretTitle);
    expect(others.text).not.toContain(onWish);
    const list = wishlistSchema.parse(await ask(taras, "GET", `wishlists/${listId}`));
    if (list.role !== "reader") throw new Error("not a reader");
    const left = Object.fromEntries(list.items.map((item) => [item.id, item.left]));
    expect(left).toEqual({ [wishes.cup]: 0, [wishes.book]: 1, [wishes.bike]: 0 });
  });
});

describe("the home of somebody in a drawn Secret Santa", () => {
  it("is the same to the last byte, whoever gives to whom", async () => {
    const { olya, andrii, ira, taras, guest, all, groupId } = await family();
    const givers = [olya, andrii, ira, taras, guest];
    const eventId = await made(olya, "events", {
      type: "secret_santa",
      title: "Санта",
      date: day(5),
      budget: null,
      groupId,
      people: givers.slice(1).map(({ id }) => id),
    });
    for (const who of givers) await ask(who, "PUT", `events/${eventId}/rsvp`, { answer: "yes" });
    await ask(olya, "POST", `events/${eventId}/draw`, { again: false });

    /** Everyone gives to whoever is so many places further. */
    const pairBy = async (step: number) => {
      await api.sql`delete from santa_assignments where event_id = ${eventId}`;
      for (const [index, { id }] of givers.entries()) {
        const receiver = givers[(index + step) % givers.length]?.id ?? "";
        await api.sql`insert into santa_assignments (event_id, giver_id, receiver_id)
          values (${eventId}, ${id}, ${receiver})`;
      }
    };
    await pairBy(1);
    const first = [];
    for (const who of all) first.push((await home(who)).answers);
    await pairBy(3);
    for (const [index, who] of all.entries()) {
      const now = await home(who);
      expect(now.answers).toEqual(first[index]);
      expect(now.events.map(({ id }) => id)).toEqual([eventId]);
      expect(now.text).not.toMatch(/giftee|giver_?id|receiver/i);
    }
    // the pairs did change, for the one who asks for their own
    const giftee = await ask(olya, "GET", `events/${eventId}/my-giftee`);
    expect(giftee.giftee.userId).toBe(taras.id);
  });
});

describe("the home of somebody who shares no group", () => {
  it("names nobody and nobody’s birthday, also after they opened a list by its link", async () => {
    const { olya } = await family();
    const stranger = await api.person("Чужий");
    const linked = await made(olya, "wishlists", {
      title: "Для дому",
      audience: { visibility: "link" },
    });
    const { token } = await ask(olya, "GET", `wishlists/${linked}/share-link`);
    await ask(stranger, "POST", "shared", { token });
    const { people, groups, events, text } = await home(stranger);
    expect([people, groups, events]).toEqual([[], [], []]);
    expect(text).not.toContain(olya.id);
  });
});
