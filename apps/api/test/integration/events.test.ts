import {
  eventSchema,
  eventSummarySchema,
  gifteeSchema,
  itemSchema,
  poolSchema,
  wishlistSchema,
  type EventDetails,
  type ReaderWishlist,
} from "@present/contracts";
import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { startApi, type Person } from "./api-app.js";

// cspell:ignore datname

let api: Awaited<ReturnType<typeof startApi>>;
let servers: Awaited<ReturnType<typeof api.instances>>;

beforeAll(async () => {
  api = await startApi();
  servers = await api.instances(4);
}, 60_000);
afterAll(() => api?.stop());

const day = (fromNow: number) =>
  new Date(Date.now() + fromNow * 86_400_000).toISOString().slice(0, 10);
const budget = { minor: 80000, currency: "UAH" };
const everyone = { visibility: "connections" };
const ids = (...people: Person[]) => people.map((person) => person.id);

const join = (groupId: string, { id }: Person) => api.sql`
  insert into group_members (group_id, user_id, role) values (${groupId}, ${id}, 'member')`;

async function group(owner: Person, ...members: Person[]) {
  const { body } = await api.call("POST", "groups", owner, { name: "Сім’я", emoji: "🏠" });
  for (const member of members) await join(body.id, member);
  return body.id as string;
}

/** Five people in one group; the last is a guest. */
async function family() {
  const taras = await api.person("Тарас");
  const [olya, andrii, mother] = [
    await api.person("Оля"),
    await api.person("Андрій"),
    await api.person("Мама"),
  ];
  const guest = await api.person("Дід", { guest: true });
  const groupId = await group(taras, olya, andrii, mother, guest);
  return { taras, olya, andrii, mother, guest, groupId };
}

const start = (who: Person, values: object, on = api.call) =>
  on("POST", "events", who, {
    type: "secret_santa",
    title: "Новий рік",
    date: day(5),
    groupId: null,
    budget,
    people: [],
    ...values,
  });

async function started(who: Person, values: object = {}) {
  const { status, body } = await start(who, values);
  expect(status, JSON.stringify(body)).toBe(201);
  return eventSchema.parse(body);
}

const read = async (who: Person, eventId: string): Promise<EventDetails> => {
  const { status, body } = await api.call("GET", `events/${eventId}`, who);
  expect(status).toBe(200);
  return eventSchema.parse(body);
};
const statusFor = async (who: Person, eventId: string) =>
  (await api.call("GET", `events/${eventId}`, who)).status;
const mine = async (who: Person) => {
  const { status, body } = await api.call("GET", "events", who);
  expect(status).toBe(200);
  return eventSummarySchema.array().parse(body);
};
const answer = (who: Person, eventId: string, said: "yes" | "no", on = api.call) =>
  on("PUT", `events/${eventId}/rsvp`, who, { answer: said });
const accept = async (eventId: string, ...people: Person[]) => {
  for (const who of people) expect((await answer(who, eventId, "yes")).status).toBe(204);
};
const draw = (who: Person, eventId: string, again = false, on = api.call) =>
  on("POST", `events/${eventId}/draw`, who, { again });
const exclude = (who: Person, eventId: string, ...pairs: [Person, Person][]) =>
  api.call("PUT", `events/${eventId}/exclusions`, who, {
    exclusions: pairs.map(([giver, receiver]) => ({ giverId: giver.id, receiverId: receiver.id })),
  });
const takeOut = (by: Person, eventId: string, who: Person) =>
  api.call("DELETE", `events/${eventId}/participants/${who.id}`, by);
const gifteeOf = async (who: Person, eventId: string) => {
  const { status, body } = await api.call("GET", `events/${eventId}/my-giftee`, who);
  expect(status).toBe(200);
  return gifteeSchema.parse(body);
};
const pairs = async (eventId: string) =>
  new Map(
    (
      await api.sql`select giver_id as giver, receiver_id as receiver
        from santa_assignments where event_id = ${eventId}`
    ).map((row) => [row.giver as string, row.receiver as string]),
  );
const answersIn = (event: EventDetails) =>
  Object.fromEntries(event.participants.map((person) => [person.displayName, person.answer]));

/** A drawn Secret Santa of the four registered people; Taras runs it. */
async function drawn(values: object = {}) {
  const world = await family();
  const { taras, olya, andrii, mother, groupId } = world;
  const people = [taras, olya, andrii, mother];
  const event = await started(taras, { groupId, people: ids(olya, andrii, mother), ...values });
  await accept(event.id, olya, andrii, mother);
  expect((await draw(taras, event.id)).status).toBe(200);
  return { ...world, people, eventId: event.id };
}

describe("creating an event (US6.1)", () => {
  it("invites people, who see it and answer", async () => {
    const { taras, olya, andrii, mother, groupId } = await family();
    const event = await started(taras, {
      type: "occasion",
      title: "День народження",
      groupId,
      honoreeId: olya.id,
      people: ids(andrii, mother),
    });
    expect(event).toMatchObject({
      type: "occasion",
      state: "open",
      budget,
      organizing: true,
      answer: "yes",
      group: { id: groupId },
      honoree: { displayName: "Оля" },
      organizer: { displayName: "Тарас" },
      santa: null,
      pools: [],
    });
    expect(answersIn(event)).toEqual({ Тарас: "yes", Андрій: "invited", Мама: "invited" });

    await accept(event.id, andrii);
    expect((await answer(mother, event.id, "no")).status).toBe(204);
    const seen = await read(mother, event.id);
    expect(answersIn(seen)).toEqual({ Тарас: "yes", Андрій: "yes", Мама: "no" });
    expect(seen).toMatchObject({ organizing: false, answer: "no" });
    expect(await mine(andrii)).toMatchObject([{ id: event.id, answer: "yes", peopleCount: 2 }]);
  });

  it("shows a pool on a wish of its person to who is in both, and the wish as taken (#23)", async () => {
    const { mother, olya, taras, andrii, groupId } = await family();
    const { id } = await started(andrii, {
      type: "occasion",
      groupId,
      honoreeId: olya.id,
      people: ids(taras, mother),
    });
    const values = { title: "Мої", audience: everyone };
    const list = await api.call("POST", "wishlists", olya, values);
    const wish = { title: "Камера" };
    const item = await api.call("POST", `wishlists/${list.body.id}/items`, olya, wish);
    const pool = await api.call("POST", "pools", andrii, {
      itemId: item.body.id,
      target: budget,
      groupId,
      eventId: id,
      people: ids(taras),
    });
    expect(pool.status).toBe(201);

    for (const who of [andrii, taras]) {
      const { pools } = await read(who, id);
      expect(pools).toMatchObject([{ title: "Камера", organizer: { userId: andrii.id } }]);
      expect(pools?.[0]?.faces.map((face) => face.userId).toSorted()).toEqual(
        ids(andrii, taras).toSorted(),
      );
    }
    expect((await read(mother, id)).pools).toEqual([]);
    expect((await read(olya, id)).pools).toBeNull();
    const seen = await api.call("GET", `wishlists/${list.body.id}`, mother);
    expect(seen.body.items[0]).toMatchObject({ left: 0, pool: { mine: null } });
  });

  it("shows the person it is for who comes, but no budget and no word of pools", async () => {
    const { taras, olya, andrii, groupId } = await family();
    const values = { type: "occasion", groupId, honoreeId: olya.id, people: [andrii.id] };
    const { id } = await started(taras, values);
    const before = await api.call("GET", `events/${id}`, olya);
    expect(eventSchema.parse(before.body)).toMatchObject({
      budget: null,
      answer: null,
      pools: null,
    });
    expect((await answer(olya, id, "yes")).status).toBe(403);

    const pool = await api.call("POST", "pools", andrii, {
      recipientId: olya.id,
      title: "Камера",
      target: budget,
      groupId,
      eventId: id,
      people: [taras.id],
    });
    expect(pool.status).toBe(201);

    expect(poolSchema.parse(pool.body).event).toEqual({ id, title: "Новий рік" });
    expect((await read(taras, id)).pools).toMatchObject([{ title: "Камера" }]);
    const after = await api.call("GET", `events/${id}`, olya);
    expect(after.body).toEqual(before.body);
    expect(after.headers.etag).toBe(before.headers.etag);
  });

  it("can be for the organizer, who then has no answer to give", async () => {
    const { taras, olya } = await family();
    const event = await started(taras, {
      type: "occasion",
      honoreeId: taras.id,
      people: [olya.id],
    });
    expect(event).toMatchObject({ organizing: true, answer: null, pools: null, budget });
    expect(answersIn(event)).toEqual({ Оля: "invited" });
    expect((await start(taras, { type: "occasion", honoreeId: null })).status).toBe(201);
  });

  it("refuses whoever the organizer does not know, is it for, or outside its group", async () => {
    const { taras, olya, andrii, guest, groupId } = await family();
    const stranger = await api.person("Чужий");
    const elsewhere = await api.person("Ірина");
    const other = await group(taras, elsewhere);
    const refused: object[] = [
      { people: [stranger.id] },
      { people: [taras.id] },
      { groupId, people: [elsewhere.id] },
      { groupId: await group(stranger), people: [] },
      { people: [guest.id] },
      { groupId: other, people: [guest.id] },
      { type: "occasion", honoreeId: olya.id, people: [olya.id] },
      { type: "occasion", honoreeId: stranger.id },
      { type: "occasion", honoreeId: guest.id },
      { type: "occasion", honoreeId: elsewhere.id, groupId },
      { honoreeId: olya.id },
      { type: "party", honoreeId: null },
      { title: " " },
      { date: "2026-02-30" },
      { date: "31.12.2026" },
      { budget: { minor: 5, currency: "ABC" } },
    ];
    for (const values of refused) {
      expect((await start(taras, values)).status, JSON.stringify(values)).toBe(400);
    }
    expect(await mine(andrii)).toEqual([]);
    expect((await start(taras, { groupId, people: [guest.id] })).status).toBe(201);
  });

  it("is ahead, and closed once its day is over", async () => {
    const { taras, olya, groupId } = await family();
    const late = await start(taras, { date: day(-2) });
    expect(late).toMatchObject({ status: 400, body: { code: "EVENT_DATE_PAST" } });

    const { id } = await started(taras, { groupId, people: [olya.id] });
    expect((await api.call("PATCH", `events/${id}`, taras, { date: day(-2) })).status).toBe(400);
    await api.sql`update events set date = ${day(-2)} where id = ${id}`;
    expect(await read(olya, id)).toMatchObject({ state: "past" });
    const attempts = [
      answer(olya, id, "yes"),
      api.call("PATCH", `events/${id}`, taras, { title: "Інше" }),
      api.call("POST", `events/${id}/participants`, taras, { people: [olya.id] }),
      takeOut(taras, id, olya),
      exclude(taras, id, [taras, olya]),
      draw(taras, id),
      api.call("DELETE", `events/${id}`, taras),
    ];
    for (const { status, body } of await Promise.all(attempts)) {
      expect([status, body.code]).toEqual([409, "EVENT_OVER"]);
    }
  });

  it("belongs to nobody else: a stranger gets 404, a participant 403", async () => {
    const { taras, olya, andrii, mother, guest, groupId } = await family();
    const { id } = await started(taras, { groupId, people: ids(olya, guest) });
    const changes = (who: Person) => [
      api.call("PATCH", `events/${id}`, who, { title: "Моє" }),
      api.call("DELETE", `events/${id}`, who),
      api.call("POST", `events/${id}/participants`, who, { people: [mother.id] }),
      takeOut(who, id, taras),
      exclude(who, id, [taras, olya]),
      draw(who, id),
    ];
    for (const { status } of await Promise.all(changes(olya))) expect(status).toBe(403);
    const outside = [...changes(andrii), answer(andrii, id, "yes")];
    for (const { status } of await Promise.all(outside)) expect(status).toBe(404);
    for (const path of [`events/${id}`, `events/${id}/my-giftee`]) {
      expect((await api.call("GET", path, andrii)).status).toBe(404);
    }
    expect((await start(guest, { groupId })).status).toBe(403);
    expect(await statusFor(guest, id)).toBe(200);
  });

  it("changes and is cancelled by its organizer, and everyone sees that", async () => {
    const { taras, olya, groupId } = await family();
    const { id } = await started(taras, { groupId, people: [olya.id] });
    const changed = await api.call("PATCH", `events/${id}`, taras, {
      title: "Різдво",
      date: day(9),
      budget: null,
    });
    expect(changed.body).toMatchObject({ title: "Різдво", date: day(9), budget: null });
    expect((await api.call("PATCH", `events/${id}`, taras, {})).status).toBe(400);
    expect((await api.call("PATCH", `events/${id}`, taras, { groupId: null })).status).toBe(400);

    expect((await api.call("DELETE", `events/${id}`, taras)).status).toBe(204);
    expect(await read(olya, id)).toMatchObject({ state: "cancelled" });
    expect((await api.call("DELETE", `events/${id}`, taras)).body.code).toBe("EVENT_OVER");
  });
});

describe("the draw (US6.2 to US6.4)", () => {
  it("gives everyone who accepted one giftee, and tells nobody anything else", async () => {
    const { people, taras, guest, groupId, eventId } = await drawn();
    const found = [];
    for (const who of people) {
      const { giftee } = await gifteeOf(who, eventId);
      expect(giftee?.userId).not.toBe(who.id);
      found.push(giftee?.userId ?? "");
    }
    expect(found.toSorted()).toEqual(ids(...people).toSorted());
    const event = await read(taras, eventId);
    expect(event.santa).toMatchObject({ needsRedraw: false, exclusions: [] });
    expect(event.santa?.drawnAt).not.toBeNull();
    // someone invited who has not answered was not in it
    const more = await api.call("POST", `events/${eventId}/participants`, taras, {
      people: [guest.id],
    });
    expect(more.body.santa.needsRedraw).toBe(false);
    expect(groupId).toBe(event.group?.id);
    expect(await gifteeOf(guest, eventId)).toEqual({ giftee: null, lists: [] });
  });

  it("answers everyone but the giver the same, whoever gives to whom", async () => {
    const { people, taras, groupId, eventId } = await drawn();
    const listIds: string[] = [];
    for (const who of people) {
      const list = await api.call("POST", "wishlists", who, {
        title: "Список",
        audience: everyone,
      });
      listIds.push(list.body.id);
      await api.call("POST", `wishlists/${list.body.id}/items`, who, { title: "Чашка" });
    }
    const paths = [
      ...["events", `events/${eventId}`, "people", "me/gifts", "pools", "groups", "wishlists"],
      ...listIds.map((id) => `wishlists/${id}`),
      ...people.map((who) => `people/${who.id}/wishlists`),
      `groups/${groupId}`,
    ];
    const all = async () => {
      const answers = [];
      for (const who of people) {
        for (const path of paths) {
          const { status, headers, body } = await api.call("GET", path, who);
          answers.push([who.id, path, status, headers.etag, body]);
        }
      }
      return answers;
    };
    const put = async (shift: number) => {
      await api.sql`delete from santa_assignments where event_id = ${eventId}`;
      for (const [index, giver] of people.entries()) {
        const receiver = people[(index + shift) % people.length];
        await api.sql`insert into santa_assignments (event_id, giver_id, receiver_id)
          values (${eventId}, ${giver.id}, ${receiver?.id ?? ""})`;
      }
    };
    await put(1);
    const one = await all();
    await put(3);
    expect(await all()).toEqual(one);
    // not even whether the pairs respect a new exclusion
    for (const shift of [1, 3]) {
      await put(shift);
      await api.sql`update events set needs_redraw = false where id = ${eventId}`;
      const [giver = taras, , , last = taras] = people;
      const { body } = await exclude(taras, eventId, [giver, last]);
      expect(body.santa.needsRedraw).toBe(true);
      expect((await exclude(taras, eventId)).status).toBe(200);
    }
  });

  it("needs three who accepted, and possible pairs; else nothing changes", async () => {
    const { taras, olya, andrii, mother, groupId } = await family();
    const { id } = await started(taras, { groupId, people: ids(olya, andrii, mother) });
    await accept(id, olya);
    expect((await draw(taras, id)).body.code).toBe("DRAW_TOO_FEW");
    await accept(id, andrii);
    await exclude(taras, id, [olya, taras], [olya, andrii]);
    expect(await draw(taras, id)).toMatchObject({ status: 409, body: { code: "DRAW_IMPOSSIBLE" } });
    // whoever wrote this exclusion would know every pair
    await exclude(taras, id, [olya, taras]);
    expect((await draw(taras, id)).body.code).toBe("DRAW_PREDICTABLE");
    expect(await read(taras, id)).toMatchObject({ santa: { drawnAt: null } });
    expect(await pairs(id)).toEqual(new Map());

    await accept(id, mother);
    await exclude(taras, id, [olya, taras], [taras, olya]);
    expect((await draw(taras, id)).status).toBe(200);
    const made = await pairs(id);
    expect(made.get(olya.id)).not.toBe(taras.id);
    expect(made.get(taras.id)).not.toBe(olya.id);
  });

  it("shows exclusions to the organizer only", async () => {
    const { taras, olya, andrii, guest, groupId } = await family();
    const { id } = await started(taras, { groupId, people: ids(olya, andrii) });
    const { body } = await exclude(taras, id, [olya, andrii], [olya, andrii]);
    expect(body.santa.exclusions).toEqual([{ giverId: olya.id, receiverId: andrii.id }]);
    expect((await read(olya, id)).santa?.exclusions).toBeNull();
    expect((await exclude(taras, id, [olya, guest])).status).toBe(400);
    expect((await exclude(taras, id, [olya, olya])).status).toBe(400);
    const party = await started(taras, { type: "occasion", honoreeId: null });
    expect((await exclude(taras, party.id)).body.code).toBe("NOT_SANTA");
    expect((await draw(taras, party.id)).body.code).toBe("NOT_SANTA");
  });

  it("asks for a redraw when who takes part changes, and a redraw replaces all pairs", async () => {
    const { taras, olya, andrii, mother, guest, eventId } = await drawn();
    const redraw = async () => (await read(taras, eventId)).santa?.needsRedraw;
    const again = await draw(taras, eventId);
    expect(again).toMatchObject({ status: 409, body: { code: "ALREADY_DRAWN" } });

    // the same answer again is no change
    await accept(eventId, olya);
    expect(await redraw()).toBe(false);

    await answer(olya, eventId, "no");
    expect(await redraw()).toBe(true);
    expect((await gifteeOf(olya, eventId)).giftee).toBeNull();
    const kept = await pairs(eventId);
    expect(kept.has(olya.id) || [...kept.values()].includes(olya.id)).toBe(false);
    expect(kept.size).toBe(2);
    expect((await draw(taras, eventId)).status).toBe(200);
    expect((await pairs(eventId)).size).toBe(3);

    await accept(eventId, olya);
    expect(await redraw()).toBe(true);
    await draw(taras, eventId);
    expect((await takeOut(taras, eventId, andrii)).status).toBe(204);
    expect(await statusFor(andrii, eventId)).toBe(404);
    expect(await redraw()).toBe(true);
    expect(answersIn(await read(taras, eventId))).not.toHaveProperty("Андрій");
    await draw(taras, eventId);

    const back = await api.call("POST", `events/${eventId}/participants`, taras, {
      people: ids(andrii, mother, guest),
    });
    expect(answersIn(back.body)).toMatchObject({ Андрій: "invited", Мама: "yes", Дід: "invited" });
    expect((await gifteeOf(andrii, eventId)).giftee).toBeNull();
    expect(await redraw()).toBe(false);
    await accept(eventId, andrii);
    expect(await redraw()).toBe(true);

    expect((await takeOut(taras, eventId, taras)).status).toBe(400);
    expect((await answer(taras, eventId, "no")).status).toBe(204);
    expect((await read(taras, eventId)).answer).toBe("no");
  });

  it("gives access to nothing but what the giftee shows them anyway (US6.5)", async () => {
    const { people, eventId } = await drawn();
    const lists = new Map<string, string>();
    for (const who of people) {
      const audience = who === people[0] ? { visibility: "private" } : everyone;
      const { body } = await api.call("POST", "wishlists", who, { title: "Список", audience });
      lists.set(who.id, body.id);
    }
    for (const who of people) {
      const { giftee, lists: open } = await gifteeOf(who, eventId);
      const isHidden = giftee?.userId === people[0]?.id;
      expect(open.map((list) => list.id)).toEqual(
        isHidden ? [] : [lists.get(giftee?.userId ?? "")],
      );
    }
  });

  it("has no pairs any more once it is cancelled", async () => {
    const { taras, olya, eventId } = await drawn();
    await api.call("DELETE", `events/${eventId}`, taras);
    expect((await gifteeOf(olya, eventId)).giftee).toBeNull();
    expect((await pairs(eventId)).size).toBe(0);
  });
});

describe("names of givers (US4.1)", () => {
  const claim = (who: Person, itemId: string) =>
    api.call("PUT", `items/${itemId}/claim`, who, {
      quantity: 1,
      showName: true,
      status: "reserved",
    });

  /** Santa Andrii takes a wish of Olya with his name; an aunt outside the event takes another. */
  async function named() {
    const world = await drawn();
    const { taras, olya, andrii, groupId } = world;
    const aunt = await api.person("Тітка");
    const uncle = await api.person("Дядько");
    for (const who of [aunt, uncle]) await join(groupId, who);
    const made = await api.call("POST", "wishlists", olya, { title: "Мої", audience: everyone });
    const listId = wishlistSchema.parse(made.body).id;
    const wishes: string[] = [];
    for (const title of ["Чашка", "Книжка"]) {
      const { body } = await api.call("POST", `wishlists/${listId}/items`, olya, { title });
      wishes.push(itemSchema.parse(body).id);
    }
    const [cup = "", book = ""] = wishes;
    expect((await claim(andrii, cup)).status).toBe(204);
    expect((await claim(aunt, book)).status).toBe(204);
    const givers = async (who: Person) => {
      const { body } = await api.call("GET", `wishlists/${listId}`, who);
      const list = wishlistSchema.parse(body) as ReaderWishlist;
      return list.items.map((item) => item.givers.map((giver) => giver.displayName));
    };
    return { ...world, aunt, uncle, givers, organizer: taras };
  }

  it("are hidden on the lists of whoever is in a drawn Santa with the reader", async () => {
    const { taras, mother, uncle, aunt, givers, eventId } = await named();
    for (const who of [taras, mother]) expect(await givers(who)).toEqual([[], []]);
    // others see who is not in it, but not that one of them gives to another
    expect(await givers(uncle)).toEqual([[], ["Тітка"]]);
    expect(await givers(aunt)).toEqual([[], []]);
    await api.sql`update events set drawn_at = null where id = ${eventId}`;
    expect(await givers(taras)).toEqual([["Андрій"], ["Тітка"]]);
  });

  it("stay hidden after someone is out, or it is cancelled, but not for later gifts", async () => {
    const { taras, andrii, mother, uncle, givers, eventId, groupId } = await named();
    await takeOut(taras, eventId, andrii);
    for (const who of [mother, uncle]) expect((await givers(who))[0]).toEqual([]);
    await takeOut(taras, eventId, mother);
    expect(await givers(mother)).toEqual([[], []]);
    await api.call("DELETE", `groups/${groupId}/members/${mother.id}`, mother);
    await join(groupId, mother);
    expect(await givers(mother)).toEqual([[], []]);
    await api.call("DELETE", `events/${eventId}`, taras);
    expect(await givers(mother)).toEqual([[], []]);

    await api.sql`update events set date = ${day(-3)} where id = ${eventId}`;
    expect(await givers(mother)).toEqual([["Андрій"], ["Тітка"]]);
  });
});

describe("pools of an event (US6.1)", () => {
  it("are for its person, among the people of its group, while it is ahead", async () => {
    const { taras, olya, andrii, mother, groupId } = await family();
    const values = { type: "occasion", groupId, honoreeId: olya.id, people: [andrii.id] };
    const { id } = await started(taras, values);
    const pool = (who: Person, changes: object = {}) =>
      api.call("POST", "pools", who, {
        recipientId: olya.id,
        title: "Камера",
        target: budget,
        groupId,
        eventId: id,
        people: [mother.id],
        ...changes,
      });
    expect((await pool(andrii, { groupId: null })).status).toBe(400);
    expect((await pool(andrii, { recipientId: taras.id })).status).toBe(400);
    // not in the event
    expect((await pool(mother, { people: [andrii.id] })).status).toBe(400);
    expect((await pool(olya, { recipientId: andrii.id })).status).toBe(400);
    const made = await pool(andrii);
    expect(made.status).toBe(201);
    // whoever is in the pool but not in the event is not told of the event
    const seen = await api.call("GET", `pools/${made.body.id}`, mother);
    expect(poolSchema.parse(seen.body).event).toBeNull();
    expect((await read(taras, id)).pools).toEqual([]);

    await api.call("DELETE", `events/${id}`, taras);
    expect((await pool(andrii)).status).toBe(400);
    expect((await api.call("GET", `pools/${made.body.id}`, andrii)).body.status).toBe("open");
  });
});

describe("losing the group", () => {
  const leaveGroup = (who: Person, groupId: string) =>
    api.call("DELETE", `groups/${groupId}/members/${who.id}`, who);

  it("takes someone out of its events, and a drawn one needs a redraw", async () => {
    const { taras, olya, groupId, eventId } = await drawn();
    expect((await leaveGroup(olya, groupId)).status).toBe(204);
    expect(await statusFor(olya, eventId)).toBe(404);
    const event = await read(taras, eventId);
    expect(answersIn(event)).not.toHaveProperty("Оля");
    expect(event.santa?.needsRedraw).toBe(true);
    expect((await pairs(eventId)).size).toBe(2);
    await join(groupId, olya);
    expect(await statusFor(olya, eventId)).toBe(404);
  });

  it("keeps someone in an event without a group who is no longer a connection", async () => {
    const { taras, olya, andrii, mother, groupId } = await family();
    const { id } = await started(taras, { people: ids(olya, andrii, mother) });
    await accept(id, olya, andrii, mother);
    await draw(taras, id);
    await leaveGroup(olya, groupId);
    expect(answersIn(await read(olya, id))).toHaveProperty("Оля", "yes");
    expect((await read(taras, id)).santa?.needsRedraw).toBe(false);
    const again = await api.call("POST", `events/${id}/participants`, taras, { people: [olya.id] });
    expect(again.status).toBe(201);
  });

  it("cancels an event whose organizer is out", async () => {
    const { taras, olya, andrii, groupId } = await family();
    await api.sql`update group_members set role = 'member' where user_id = ${taras.id}`;
    const { id } = await started(taras, { groupId, people: ids(olya, andrii) });
    await leaveGroup(taras, groupId);
    expect(await read(olya, id)).toMatchObject({ state: "cancelled" });
    expect(await statusFor(taras, id)).toBe(404);
  });

  it("unbinds the events of a deleted group; guests are out, past ones stay readable", async () => {
    const { taras, olya, andrii, mother, guest, groupId } = await family();
    const { id } = await started(taras, { groupId, people: ids(olya, andrii, mother, guest) });
    await accept(id, olya, andrii, mother, guest);
    await draw(taras, id);
    const past = await started(taras, { groupId, people: [olya.id] });
    await api.sql`update events set date = ${day(-9)} where id = ${past.id}`;

    expect((await api.call("DELETE", `groups/${groupId}`, taras)).status).toBe(204);

    const event = await read(olya, id);
    expect(event.group).toBeNull();
    expect(answersIn(event)).toEqual({ Тарас: "yes", Оля: "yes", Андрій: "yes", Мама: "yes" });
    expect(event.santa?.needsRedraw).toBe(true);
    expect(await read(olya, past.id)).toMatchObject({ state: "past", group: null });
  });
});

describe("merging a guest into an account (US8.6)", () => {
  const merge = async (into: Person, guest: Person) =>
    expect(
      (await api.call("POST", "me/merge-guest", into, { guestToken: guest.token })).status,
    ).toBe(204);

  it("moves the guest’s place, pairs and exclusions included", async () => {
    const { taras, olya, andrii, guest, groupId } = await family();
    const account = await api.person("Дід Василь");
    const { id } = await started(taras, { groupId, people: ids(olya, andrii, guest) });
    await accept(id, olya, andrii, guest);
    await exclude(taras, id, [olya, guest]);
    await draw(taras, id);
    const before = await gifteeOf(guest, id);

    await merge(account, guest);

    expect(await gifteeOf(account, id)).toMatchObject({ giftee: before.giftee });
    const event = await read(taras, id);
    expect(event.santa).toMatchObject({
      needsRedraw: false,
      exclusions: [{ giverId: olya.id, receiverId: account.id }],
    });
    expect(event.participants.filter((one) => one.isGuest)).toEqual([]);
  });

  it("asks for a redraw when both were in one, and keeps the account’s answer", async () => {
    const { taras, olya, andrii, mother, guest, groupId } = await family();
    const { id } = await started(taras, { groupId, people: ids(olya, andrii, mother, guest) });
    await accept(id, olya, andrii, mother, guest);
    await exclude(taras, id, [guest, olya], [guest, mother]);
    await draw(taras, id);
    const undecided = await started(taras, { groupId, people: ids(mother, guest) });
    await accept(undecided.id, guest);
    const declined = await started(taras, { groupId, people: ids(mother, guest) });
    await accept(declined.id, guest);
    await answer(mother, declined.id, "no");

    await merge(mother, guest);

    const event = await read(taras, id);
    expect(answersIn(event)).toEqual({ Тарас: "yes", Оля: "yes", Андрій: "yes", Мама: "yes" });
    expect(event.santa).toMatchObject({
      needsRedraw: true,
      exclusions: [{ giverId: mother.id, receiverId: olya.id }],
    });
    const made = await pairs(id);
    expect(made.has(guest.id) || [...made.values()].includes(guest.id)).toBe(false);
    expect((await read(mother, undecided.id)).answer).toBe("yes");
    expect((await read(mother, declined.id)).answer).toBe("no");
  });

  it("makes it the account’s celebration, where nobody is invited to their own", async () => {
    const { taras, olya, mother, guest, groupId } = await family();
    const forGuest = { type: "occasion", groupId, honoreeId: guest.id, people: ids(olya, mother) };
    const { id } = await started(taras, forGuest);
    const forAccount = { type: "occasion", groupId, honoreeId: mother.id, people: [guest.id] };
    const other = await started(taras, forAccount);

    await merge(mother, guest);

    for (const event of [await read(mother, id), await read(mother, other.id)]) {
      expect(event).toMatchObject({ honoree: { userId: mother.id }, answer: null, pools: null });
      expect(answersIn(event)).not.toHaveProperty("Мама");
    }
  });
});

describe("at the same moment", () => {
  type Holder = Parameters<Parameters<typeof api.sql.begin>[1]>[0];

  /** Starts every call while nobody can take a turn, so they stand in line together. */
  async function together<Result>(waiting: number, work: () => Promise<Result>): Promise<Result> {
    let result: Promise<Result> | undefined;
    await api.sql.begin(async (hold: Holder) => {
      await hold`select pg_advisory_xact_lock(hashtextextended('claims', 0))`;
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
  const on = (index: number) => servers[index % servers.length] ?? api.call;

  it("draws once for two presses, and never for someone who is leaving", async () => {
    const { taras, olya, andrii, mother, groupId } = await family();
    const { id } = await started(taras, { groupId, people: ids(olya, andrii, mother) });
    await accept(id, olya, andrii, mother);
    // one person's requests take turns before the common one, so only one of them is in line
    const presses = await together(2, () =>
      Promise.all([draw(taras, id, false, on(0)), draw(taras, id, false, on(1))]),
    );
    expect(presses.map((press) => press.status).toSorted()).toEqual([200, 409]);

    const [redrawn, left] = await together(2, () =>
      Promise.all([
        draw(taras, id, true, on(0)),
        on(1)("DELETE", `groups/${groupId}/members/${mother.id}`, mother),
      ]),
    );
    expect([redrawn.status, left.status]).toEqual([200, 204]);
    const made = await pairs(id);
    expect(made.has(mother.id) || [...made.values()].includes(mother.id)).toBe(false);
    const { santa, participants } = await read(taras, id);
    expect(participants).toHaveLength(3);
    // drawn before or after they left, the pairs hold or a redraw is asked for
    expect(santa?.needsRedraw).toBe(made.size !== 3);
  });

  it("ends accounts, merges and draws without waiting for each other for ever", async () => {
    const { taras, olya, andrii, mother, guest, groupId } = await family();
    const { id } = await started(taras, { groupId, people: ids(olya, andrii, mother, guest) });
    await accept(id, olya, andrii, mother, guest);
    await draw(taras, id);
    const answers = await together(4, () =>
      Promise.all([
        draw(taras, id, true, on(0)),
        on(1)("DELETE", "me", olya),
        on(2)("POST", "me/merge-guest", mother, { guestToken: guest.token }),
        answer(andrii, id, "no", on(3)),
      ]),
    );
    for (const { status } of answers) expect([200, 204, 409]).toContain(status);
    const event = await read(taras, id);
    expect(answersIn(event)).toEqual({ Тарас: "yes", Андрій: "no", Мама: "yes" });
    expect(event.santa?.needsRedraw).toBe(true);
    const left = new Set([...(await pairs(id))].flat());
    for (const gone of [olya, andrii, guest]) expect(left.has(gone.id)).toBe(false);
  });
});
