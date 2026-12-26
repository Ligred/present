import {
  eventSchema,
  eventSummarySchema,
  gifteeSchema,
  poolSchema,
  wishlistSchema,
  type ReaderWishlist,
} from "@present/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { startApi, type Person } from "./api-app.js";

// US6, US4.1, US8, FR-003, FR-012, FR-015 and T051, one test for each criterion.

let api: Awaited<ReturnType<typeof startApi>>;

beforeAll(async () => {
  api = await startApi();
}, 60_000);
afterAll(() => api?.stop());

const day = (fromNow: number) =>
  new Date(Date.now() + fromNow * 86_400_000).toISOString().slice(0, 10);
const budget = { minor: 80000, currency: "UAH" };
const everyone = { visibility: "connections" };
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

async function people<Name extends string>(...names: Name[]) {
  const all: Partial<Record<Name, Person>> = {};
  for (const name of names) all[name] = await api.person(name, { guest: name.startsWith("guest") });
  return all as Record<Name, Person>;
}

/** A group whose owner plans nothing, and four who do. */
async function family() {
  const all = await people("host", "taras", "olya", "andrii", "ira", "guest");
  const { host, taras, olya, andrii, ira, guest } = all;
  return { ...all, groupId: await group(host, taras, olya, andrii, ira, guest) };
}

const party = { type: "occasion", honoreeId: null };
const santa = { type: "secret_santa" };
const values = { title: "Новий рік", date: day(5), groupId: null, budget: null, people: [] };
const started = async (who: Person, more: object) =>
  eventSchema.parse(await ask(201, "POST", "events", who, { ...values, ...more })).id;
const read = async (who: Person, eventId: string) =>
  eventSchema.parse(await ask(200, "GET", `events/${eventId}`, who));
const hidden = (who: Person, eventId: string) => ask(404, "GET", `events/${eventId}`, who);
const mine = async (who: Person) =>
  eventSummarySchema.array().parse(await ask(200, "GET", "events", who));
const say = (who: Person, eventId: string, answer: "yes" | "no") =>
  ask(204, "PUT", `events/${eventId}/rsvp`, who, { answer });
const agree = async (eventId: string, ...all: Person[]) => {
  for (const who of all) await say(who, eventId, "yes");
};
const invite = (who: Person, eventId: string, ...all: Person[]) =>
  ask(201, "POST", `events/${eventId}/participants`, who, { people: ids(...all) });
const takeOut = (by: Person, eventId: string, who: Person) =>
  ask(204, "DELETE", `events/${eventId}/participants/${who.id}`, by);
const exclude = (who: Person, eventId: string, ...pairs: [Person, Person][]) =>
  ask(200, "PUT", `events/${eventId}/exclusions`, who, {
    exclusions: pairs.map(([giver, receiver]) => ({ giverId: giver.id, receiverId: receiver.id })),
  });
const draw = (who: Person, eventId: string, again = false) =>
  ask(200, "POST", `events/${eventId}/draw`, who, { again });
const refusedDraw = async (who: Person, eventId: string) =>
  (await ask(409, "POST", `events/${eventId}/draw`, who, { again: true })).code as string;
const giftee = async (who: Person, eventId: string) =>
  gifteeSchema.parse(await ask(200, "GET", `events/${eventId}/my-giftee`, who));
const gifteeName = async (who: Person, eventId: string) =>
  (await giftee(who, eventId)).giftee?.displayName ?? null;
const leaveGroup = (who: Person, groupId: string) =>
  ask(204, "DELETE", `groups/${groupId}/members/${who.id}`, who);
const cancel = (who: Person, eventId: string) => ask(204, "DELETE", `events/${eventId}`, who);
const answers = async (who: Person, eventId: string) =>
  Object.fromEntries(
    (await read(who, eventId)).participants.map((one) => [one.displayName, one.answer]),
  );

/** A Secret Santa of four people of a group, all of whom accepted; Taras runs it. */
async function circle(bound = true) {
  const world = await family();
  const { taras, olya, andrii, ira, groupId } = world;
  const eventId = await started(taras, {
    ...santa,
    groupId: bound ? groupId : null,
    people: ids(olya, andrii, ira),
  });
  await agree(eventId, olya, andrii, ira);
  return { ...world, eventId, all: [taras, olya, andrii, ira] };
}

/** Says who gives to whom, instead of chance. */
async function fix(eventId: string, ...round: Person[]) {
  await api.sql`delete from santa_assignments where event_id = ${eventId}`;
  for (const [index, giver] of round.entries()) {
    const receiver = round[(index + 1) % round.length] ?? giver;
    await api.sql`insert into santa_assignments (event_id, giver_id, receiver_id)
      values (${eventId}, ${giver.id}, ${receiver.id})`;
  }
}

describe("US6.1: an event", () => {
  it("needs only a title and a day; whoever is invited sees it and answers, and may change that", async () => {
    const { taras, olya, andrii, ira } = await family();
    const eventId = await started(taras, { ...party, people: ids(olya, andrii) });
    expect(await mine(olya)).toMatchObject([
      { id: eventId, title: "Новий рік", answer: "invited", organizing: false, state: "open" },
    ]);
    await say(olya, eventId, "no");
    await say(olya, eventId, "yes");
    await say(andrii, eventId, "no");
    expect(await answers(olya, eventId)).toEqual({ taras: "yes", olya: "yes", andrii: "no" });
    await hidden(ira, eventId);
    expect(await mine(ira)).toEqual([]);
  });

  it("invites only connections of the organizer, and guests only inside a group they are in", async () => {
    const { taras, olya, guest, host, groupId } = await family();
    const { stranger } = await people("stranger");
    const other = await group(taras, olya);
    const attempt = (status: number, more: object) =>
      ask(status, "POST", "events", taras, { ...values, ...party, ...more });
    await attempt(400, { people: [stranger.id] });
    await attempt(400, { honoreeId: stranger.id });
    await attempt(400, { people: [guest.id] });
    await attempt(400, { honoreeId: guest.id });
    await attempt(400, { groupId: other, people: [guest.id] });
    await attempt(400, { groupId: other, people: [host.id] });
    await attempt(201, { groupId, people: [guest.id] });
    await attempt(201, { groupId, honoreeId: guest.id });
    await attempt(201, { groupId: other, people: [olya.id] });
  });

  it("lets the organizer take a participant out, who then sees nothing, and ask them again", async () => {
    const { taras, olya, andrii } = await family();
    const eventId = await started(taras, { ...party, people: ids(olya, andrii) });
    await agree(eventId, olya);
    await ask(403, "DELETE", `events/${eventId}/participants/${olya.id}`, andrii);
    await takeOut(taras, eventId, olya);
    await hidden(olya, eventId);
    expect(await answers(taras, eventId)).toEqual({ taras: "yes", andrii: "invited" });
    await invite(taras, eventId, olya);
    expect((await read(olya, eventId)).answer).toBe("invited");
  });

  it("keeps a participant who stops being a connection", async () => {
    const { taras, olya, andrii, groupId } = await family();
    const eventId = await started(taras, { ...party, people: ids(olya, andrii) });
    await leaveGroup(olya, groupId);
    expect(await answers(taras, eventId)).toHaveProperty("olya", "invited");
    await agree(eventId, olya);
    expect((await read(olya, eventId)).organizer?.displayName).toBe("taras");
  });

  it("shows whom it is for the event and who comes, but neither budget nor any pool (FR-003)", async () => {
    const { taras, olya, andrii, ira, groupId } = await family();
    const about = { ...party, honoreeId: olya.id, budget, groupId };
    const eventId = await started(taras, { ...about, people: ids(andrii, ira) });
    await agree(eventId, andrii);
    const before = await read(olya, eventId);
    expect(before).toMatchObject({ budget: null, pools: null, answer: null, santa: null });
    expect(await answers(olya, eventId)).toEqual({ taras: "yes", andrii: "yes", ira: "invited" });

    const poolId = await made(andrii, "pools", {
      recipientId: olya.id,
      title: "Квиток",
      target: budget,
      groupId,
      eventId,
      people: ids(taras),
    });
    // only who is in the pool sees it, also inside the event
    expect((await read(taras, eventId)).pools).toMatchObject([{ id: poolId }]);
    expect((await read(ira, eventId)).pools).toEqual([]);
    expect(poolSchema.parse(await ask(200, "GET", `pools/${poolId}`, andrii)).event).toEqual({
      id: eventId,
      title: "Новий рік",
    });
    expect(await read(olya, eventId)).toEqual(before);
    expect((await mine(olya))[0]).toMatchObject({ budget: null });
    // never invited
    await ask(400, "POST", `events/${eventId}/participants`, taras, { people: [olya.id] });
    await ask(403, "PUT", `events/${eventId}/rsvp`, olya, { answer: "yes" });
  });

  it("may be for the organizer, who knows the budget but is told of no pool", async () => {
    const { taras, olya, andrii } = await family();
    const own = { ...party, honoreeId: taras.id, budget, people: ids(olya, andrii) };
    const eventId = await started(taras, own);
    const title = { recipientId: taras.id, title: "Квиток", target: budget, groupId: null };
    await made(olya, "pools", { ...title, eventId, people: [andrii.id] });
    expect(await read(taras, eventId)).toMatchObject({ budget, pools: null, organizing: true });
    expect(await answers(taras, eventId)).toEqual({ olya: "invited", andrii: "invited" });
  });

  it("keeps its kind, group and person; name, date and budget change", async () => {
    const { taras, olya, andrii, groupId } = await family();
    const eventId = await started(taras, { ...party, groupId, honoreeId: olya.id });
    for (const fixed of [
      { type: "secret_santa" },
      { groupId: null },
      { honoreeId: andrii.id },
      { organizerId: andrii.id },
      { title: "Інша", honoreeId: null },
    ]) {
      await ask(400, "PATCH", `events/${eventId}`, taras, fixed);
    }
    await ask(200, "PATCH", `events/${eventId}`, taras, { title: "Ювілей" });
    await ask(200, "PATCH", `events/${eventId}`, taras, { date: day(9), budget });
    const about = { title: "Ювілей", date: day(9), budget, honoree: { displayName: "olya" } };
    expect(await read(taras, eventId)).toMatchObject({ ...about, group: { id: groupId } });
    await ask(200, "PATCH", `events/${eventId}`, taras, { budget: null });
    expect((await read(taras, eventId)).budget).toBeNull();
  });

  it("of a group is out of reach for whoever leaves it, also when it is for them", async () => {
    const { taras, olya, andrii, ira, groupId } = await family();
    const eventId = await started(taras, {
      ...party,
      groupId,
      honoreeId: ira.id,
      people: ids(olya, andrii),
    });
    await leaveGroup(olya, groupId);
    await leaveGroup(ira, groupId);
    await hidden(olya, eventId);
    await hidden(ira, eventId);
    expect(await answers(andrii, eventId)).toEqual({ taras: "yes", andrii: "invited" });
  });

  it("is cancelled when its organizer leaves the group or deletes their account", async () => {
    const { taras, olya, andrii, groupId } = await family();
    const of = { ...santa, groupId, people: ids(olya, andrii) };
    const first = await started(taras, of);
    await leaveGroup(taras, groupId);
    expect(await read(olya, first)).toMatchObject({ state: "cancelled" });
    await hidden(taras, first);

    const second = await started(andrii, { ...of, people: [olya.id] });
    await ask(204, "DELETE", "me", andrii);
    expect(await read(olya, second)).toMatchObject({ state: "cancelled", organizer: null });
  });

  it("goes on without a group and without guests when its group is deleted", async () => {
    const { host, taras, olya, guest, groupId } = await family();
    const eventId = await started(taras, { ...party, groupId, people: ids(olya, guest) });
    await group(host, guest);
    await ask(204, "DELETE", `groups/${groupId}`, host);
    expect(await read(taras, eventId)).toMatchObject({ state: "open", group: null });
    expect(await answers(olya, eventId)).toEqual({ taras: "yes", olya: "invited" });
    await hidden(guest, eventId);
  });

  it("takes a pool only for its person, in its group, from someone in it", async () => {
    const { taras, olya, andrii, ira, groupId } = await family();
    const eventId = await started(taras, {
      ...party,
      groupId,
      honoreeId: olya.id,
      people: [andrii.id],
    });
    const listId = await made(olya, "wishlists", { title: "Мої", audience: everyone });
    const itemId = await made(olya, `wishlists/${listId}/items`, { title: "Камера" });
    const pool = (status: number, who: Person, more: object = {}) =>
      ask(status, "POST", "pools", who, {
        recipientId: olya.id,
        title: "Квиток",
        target: budget,
        groupId,
        eventId,
        people: [],
        ...more,
      });
    const others = { people: [taras.id] };
    await pool(400, andrii, { ...others, recipientId: ira.id });
    await pool(400, andrii, { ...others, groupId: null });
    await pool(400, ira, others);
    await pool(201, andrii, others);
    const { recipientId: _, title: __, ...wished } = { recipientId: 0, title: 0, ...others };
    const start = { target: budget, groupId, eventId, itemId, ...wished };
    const { event } = poolSchema.parse(await ask(201, "POST", "pools", andrii, start));
    expect(event?.id).toBe(eventId);
  });
});

describe("US6.2: the draw", () => {
  it("needs three who accepted, whoever else was invited", async () => {
    const { taras, olya, andrii, ira, guest, groupId } = await family();
    const eventId = await started(taras, {
      ...santa,
      groupId,
      people: ids(olya, andrii, ira, guest),
    });
    await agree(eventId, olya);
    await say(ira, eventId, "no");
    expect(await refusedDraw(taras, eventId)).toBe("DRAW_TOO_FEW");
    await agree(eventId, guest);
    expect((await draw(taras, eventId)).santa).toMatchObject({ needsRedraw: false });
    for (const who of [andrii, ira]) expect(await gifteeName(who, eventId)).toBeNull();
    const given = [];
    for (const who of [taras, olya, guest]) given.push(await gifteeName(who, eventId));
    expect(given.toSorted()).toEqual(["guest", "olya", "taras"]);
  });

  it("gives everyone one giftee, never themselves, never an excluded one, each time", async () => {
    const { taras, olya, andrii, ira, eventId, all } = await circle();
    await exclude(taras, eventId, [taras, olya], [andrii, ira]);
    const names = ["taras", "olya", "andrii", "ira"];
    for (let round = 0; round < 25; round += 1) {
      await draw(taras, eventId, true);
      const given: (string | null)[] = [];
      for (const who of all) given.push(await gifteeName(who, eventId));
      expect(given.toSorted()).toEqual(names.toSorted());
      expect(given.some((name, index) => name === names[index])).toBe(false);
      expect(given[0]).not.toBe("olya");
      expect(given[2]).not.toBe("ira");
    }
  }, 30_000);

  it("forgets the last draw: the same pair can come again as often as any other", async () => {
    const { taras, olya, andrii, eventId, ira } = await circle();
    await takeOut(taras, eventId, ira);
    let same = 0;
    let last: string | null = null;
    for (let round = 0; round < 60; round += 1) {
      await draw(taras, eventId, true);
      const now = await gifteeName(olya, eventId);
      if (now === last) same += 1;
      last = now;
    }
    // of two possible draws; outside this in one run of five million
    expect(same).toBeGreaterThan(10);
    expect(same).toBeLessThan(50);
    expect(await gifteeName(andrii, eventId)).not.toBe(last);
  }, 30_000);
});

describe("US6.3: who gives to whom", () => {
  it("is told to the giver alone: no answer about the event names a pair, to the organizer too", async () => {
    const { taras, olya, andrii, ira, guest, eventId, all } = await circle();
    const drawnEvent = await draw(taras, eventId);
    expect(Object.keys(drawnEvent.santa).toSorted()).toEqual([
      "drawnAt",
      "exclusions",
      "needsRedraw",
    ]);
    // the same answers for the same question, whoever gives to whom
    const everything = async () => {
      const said = [];
      for (const who of [...all, guest]) {
        for (const path of ["events", `events/${eventId}`, "people", "pools", "me/gifts"]) {
          said.push((await api.call("GET", path, who)).body);
        }
      }
      return said;
    };
    await fix(eventId, taras, olya, andrii, ira);
    const before = await everything();
    expect(await gifteeName(taras, eventId)).toBe("olya");
    await fix(eventId, ira, andrii, olya, taras);
    expect(await everything()).toEqual(before);
    expect(await gifteeName(taras, eventId)).toBe("ira");
    await ask(404, "GET", `events/${eventId}/my-giftee`, guest);
  });
});

describe("US6.4: exclusions and redraws", () => {
  it("tells the organizer that no draw is possible, or that they would know a pair, and changes nothing", async () => {
    const { taras, olya, andrii, ira, eventId, all } = await circle();
    await draw(taras, eventId);
    await fix(eventId, taras, olya, andrii, ira);
    const asBefore = async () => {
      const names = [];
      for (const who of all) names.push(await gifteeName(who, eventId));
      expect(names).toEqual(["olya", "andrii", "ira", "taras"]);
    };
    const { drawnAt } = (await read(taras, eventId)).santa ?? {};

    await exclude(taras, eventId, [taras, olya], [taras, andrii], [taras, ira]);
    expect(await refusedDraw(taras, eventId)).toBe("DRAW_IMPOSSIBLE");
    await asBefore();
    await exclude(taras, eventId, [taras, olya], [taras, andrii]);
    expect(await refusedDraw(taras, eventId)).toBe("DRAW_PREDICTABLE");
    await asBefore();
    expect((await read(taras, eventId)).santa?.drawnAt).toBe(drawnAt);
  });

  it("asks to redraw when who accepted changes; until then the others keep their giftee", async () => {
    const { taras, olya, andrii, ira, guest, eventId } = await circle();
    await draw(taras, eventId);
    await fix(eventId, taras, olya, andrii, ira);
    const redraw = async () => (await read(andrii, eventId)).santa?.needsRedraw;

    await invite(taras, eventId, guest);
    expect(await redraw()).toBe(false);
    await say(olya, eventId, "no");
    expect(await redraw()).toBe(true);
    expect(await gifteeName(taras, eventId)).toBeNull();
    expect(await gifteeName(olya, eventId)).toBeNull();
    expect(await gifteeName(andrii, eventId)).toBe("ira");
    expect(await gifteeName(ira, eventId)).toBe("taras");

    // `again` is not needed for a draw that no longer holds
    await draw(taras, eventId);
    expect(await redraw()).toBe(false);
    await agree(eventId, guest);
    expect(await redraw()).toBe(true);
    await draw(taras, eventId);
    await takeOut(taras, eventId, guest);
    expect(await redraw()).toBe(true);
    const names = [];
    await draw(taras, eventId);
    for (const who of [taras, andrii, ira]) names.push(await gifteeName(who, eventId));
    expect(names.toSorted()).toEqual(["andrii", "ira", "taras"]);
  });

  it("asks to redraw after any change of exclusions, and shows them to the organizer only", async () => {
    const { taras, olya, andrii, ira, eventId } = await circle();
    await draw(taras, eventId);
    // Taras gives to Olya, so the first exclusion is respected and the second one is not
    await fix(eventId, taras, olya, andrii, ira);
    for (const pair of [[taras, andrii] as const, [taras, olya] as const]) {
      await api.sql`update events set needs_redraw = false where id = ${eventId}`;
      const { santa: told } = await exclude(taras, eventId, [...pair]);
      expect(told).toMatchObject({ needsRedraw: true });
      expect(told.exclusions).toEqual([{ giverId: pair[0].id, receiverId: pair[1].id }]);
    }
    for (const who of [olya, andrii]) {
      expect((await read(who, eventId)).santa).toMatchObject({ exclusions: null });
      await ask(403, "PUT", `events/${eventId}/exclusions`, who, { exclusions: [] });
    }
    await api.sql`update events set needs_redraw = false where id = ${eventId}`;
    expect((await exclude(taras, eventId)).santa.needsRedraw).toBe(true);
  });
});

describe("US6.5: the lists of a giftee", () => {
  it("are those that they show to their Santa anyway, and none is opened by the draw", async () => {
    const { taras, olya, andrii, ira, eventId, groupId } = await circle();
    await draw(taras, eventId);
    await fix(eventId, taras, olya, andrii, ira);
    const list = (title: string, audience: object) =>
      made(olya, "wishlists", { title, audience: { ...audience } });
    const only = (who: Person) => ({ visibility: "selected", people: [who.id], groups: [] });
    const open = await list("Усім", everyone);
    const toSanta = await list("Тарасові", only(taras));
    const closed = [
      await list("Собі", { visibility: "private" }),
      await list("Андрієві", only(andrii)),
      await list("За посиланням", { visibility: "link" }),
    ];
    const shown = async () => (await giftee(taras, eventId)).lists.map((one) => one.id);
    expect((await shown()).toSorted()).toEqual([open, toSanta].toSorted());
    for (const id of closed) await ask(404, "GET", `wishlists/${id}`, taras);
    // and a Santa who is a connection no longer sees none
    await leaveGroup(olya, groupId);
    expect((await giftee(taras, eventId)).lists).toEqual([]);
  });
});

describe("US4.1: names of givers around a drawn Secret Santa", () => {
  /** Whose names each reader sees on the list of Olya, wish by wish. */
  async function shop() {
    const world = await circle();
    const { taras, olya, andrii, host, guest, eventId } = world;
    const listId = await made(olya, "wishlists", { title: "Мої", audience: everyone });
    const take = async (who: Person, title: string) => {
      const itemId = await made(olya, `wishlists/${listId}/items`, { title });
      const claim = { quantity: 1, showName: true, status: "bought" };
      await ask(204, "PUT", `items/${itemId}/claim`, who, claim);
    };
    await take(andrii, "Чашка");
    await take(host, "Книжка");
    const names = async (who: Person) => {
      const body = await ask(200, "GET", `wishlists/${listId}`, who);
      const { items } = wishlistSchema.parse(body) as ReaderWishlist;
      expect(items.map((item) => item.left)).toEqual(items.map(() => 0));
      return items.map((item) => item.givers.map((giver) => giver.displayName).join());
    };
    expect(await names(guest)).toEqual(["andrii", "host"]);
    await draw(taras, eventId);
    return { ...world, listId, names };
  }

  it("nobody sees a giver who was in the draw; whoever was in it sees no giver at all", async () => {
    const { taras, andrii, ira, host, guest, names } = await shop();
    for (const who of [taras, andrii, ira]) expect(await names(who)).toEqual(["", ""]);
    expect(await names(guest)).toEqual(["", "host"]);
    // who gives something does not see their own name there, only that it is theirs
    expect(await names(host)).toEqual(["", ""]);
  });

  it("also once somebody left or the event is cancelled", async () => {
    const { taras, andrii, ira, guest, eventId, names, groupId } = await shop();
    await say(andrii, eventId, "no");
    await takeOut(taras, eventId, ira);
    await leaveGroup(andrii, groupId);
    await join(groupId, andrii);
    await cancel(taras, eventId);
    for (const who of [taras, andrii, ira]) expect(await names(who)).toEqual(["", ""]);
    expect(await names(guest)).toEqual(["", "host"]);
  });
});

describe("US8: guests in events", () => {
  it("take part and draw, but plan nothing", async () => {
    const { taras, olya, guest, groupId } = await family();
    await ask(403, "POST", "events", guest, { ...values, ...party, groupId });
    const eventId = await started(taras, { ...santa, groupId, people: ids(olya, guest) });
    await agree(eventId, olya, guest);
    await draw(taras, eventId);
    expect(await gifteeName(guest, eventId)).toMatch(/^(taras|olya)$/);
    for (const [method, path, body] of [
      ["PATCH", "", { title: "Моя" }],
      ["DELETE", "", undefined],
      ["POST", "/participants", { people: [olya.id] }],
      ["DELETE", `/participants/${olya.id}`, undefined],
      ["PUT", "/exclusions", { exclusions: [] }],
      ["POST", "/draw", { again: true }],
    ] as const) {
      await ask(403, method, `events/${eventId}${path}`, guest, body);
    }
  });

  it("keep their place and their giftee when they get an account of their own", async () => {
    const { taras, olya, guest, groupId } = await family();
    const eventId = await started(taras, { ...santa, groupId, people: ids(olya, guest) });
    await agree(eventId, olya, guest);
    await draw(taras, eventId);
    const before = await gifteeName(guest, eventId);
    const full = await api.upgraded(guest);
    expect(await gifteeName(full, eventId)).toBe(before);
    expect(
      (await read(taras, eventId)).participants.find((one) => one.userId === guest.id),
    ).toMatchObject({ isGuest: false, answer: "yes" });
  });

  it("merged into an account hand over their place; twice in one draw asks for a redraw", async () => {
    const { taras, olya, andrii, guest, groupId } = await family();
    const { uncle } = await people("uncle");
    const second = await api.person("guest 2", { guest: true });
    await join(groupId, second);
    const eventId = await started(taras, {
      ...santa,
      groupId,
      people: ids(olya, andrii, guest, second),
    });
    await agree(eventId, olya, andrii, guest, second);
    await draw(taras, eventId);
    const before = await gifteeName(guest, eventId);
    const merge = (into: Person, from: Person) =>
      ask(204, "POST", "me/merge-guest", into, { guestToken: from.token });

    await merge(uncle, guest);
    expect((await read(taras, eventId)).santa?.needsRedraw).toBe(false);
    expect(await gifteeName(uncle, eventId)).toBe(before);

    await merge(andrii, second);
    expect((await read(taras, eventId)).santa?.needsRedraw).toBe(true);
    expect(Object.keys(await answers(taras, eventId)).toSorted()).toEqual(
      ["andrii", "olya", "taras", "uncle"].toSorted(),
    );
  });
});

describe("an event that is over", () => {
  it("is past and read-only, with its pairs and people as they were", async () => {
    const { taras, olya, andrii, guest, eventId } = await circle();
    await draw(taras, eventId);
    const before = await gifteeName(olya, eventId);
    await api.sql`update events set date = ${day(-2)} where id = ${eventId}`;
    expect(await mine(olya)).toMatchObject([{ id: eventId, state: "past" }]);
    expect(await gifteeName(olya, eventId)).toBe(before);
    for (const [method, path, who, body] of [
      ["PATCH", "", taras, { date: day(3) }],
      ["DELETE", "", taras, undefined],
      ["POST", "/participants", taras, { people: [guest.id] }],
      ["DELETE", `/participants/${andrii.id}`, taras, undefined],
      ["PUT", "/exclusions", taras, { exclusions: [] }],
      ["POST", "/draw", taras, { again: true }],
      ["PUT", "/rsvp", olya, { answer: "no" }],
    ] as const) {
      const { code } = await ask(409, method, `events/${eventId}${path}`, who, body);
      expect(code).toBe("EVENT_OVER");
    }
  });

  it("stays, marked as cancelled, for whoever was in it, and nobody has a giftee any more", async () => {
    const { taras, olya, eventId } = await circle();
    await draw(taras, eventId);
    await cancel(taras, eventId);
    for (const who of [taras, olya]) {
      expect(await mine(who)).toMatchObject([{ id: eventId, state: "cancelled" }]);
      expect(await giftee(who, eventId)).toEqual({ giftee: null, lists: [] });
    }
  });
});
