import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { startApi, type Person } from "./api-app.js";

// T053, FR-012: what others see of each thing once a person in it deleted their account.
// What is left in the tables is in account.test; this asks the API, one kind of thing at a time.

let api: Awaited<ReturnType<typeof startApi>>;

beforeAll(async () => {
  api = await startApi();
}, 60_000);
afterAll(() => api?.stop());

const everyone = { visibility: "connections" };
const target = { minor: 90000, currency: "UAH" };
const nextMonth = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
const ids = (...people: Person[]) => people.map((person) => person.id);

const join = (groupId: string, { id }: Person, role = "member") => api.sql`
  insert into group_members (group_id, user_id, role) values (${groupId}, ${id}, ${role})`;

/** Any call, which must be answered with this status. */
async function ask(status: number, method: string, path: string, who?: Person, body?: unknown) {
  const answer = await api.call(method, path, who, body);
  expect(answer.status, `${method} ${path}: ${JSON.stringify(answer.body)}`).toBe(status);
  return answer.body;
}
const made = async (who: Person, path: string, body: object) =>
  (await ask(201, "POST", path, who, body)).id as string;
const get = (who: Person, path: string) => ask(200, "GET", path, who);
const erase = (who: Person) => ask(204, "DELETE", "me", who);

/** Someone about to leave, and friends in the same group, which is not theirs. */
async function friends() {
  const host = await api.person("host");
  const leaver = await api.person("leaver");
  const olya = await api.person("olya");
  const andrii = await api.person("andrii");
  const ira = await api.person("ira");
  const guest = await api.person("guest", { guest: true });
  const groupId = await made(host, "groups", { name: "Сім’я", emoji: "🏠" });
  for (const who of [leaver, olya, andrii, ira, guest]) await join(groupId, who);
  return { host, leaver, olya, andrii, ira, guest, groupId };
}

async function wishOf(owner: Person, title = "Камера") {
  const listId = await made(owner, "wishlists", { title: "Мої", audience: everyone });
  return { listId, itemId: await made(owner, `wishlists/${listId}/items`, { title }) };
}
const claim = (who: Person, itemId: string, status: string) =>
  ask(204, "PUT", `items/${itemId}/claim`, who, { quantity: 1, showName: true, status });
const pool = (who: Person, body: object) => made(who, "pools", { target, groupId: null, ...body });
const pledge = (who: Person, poolId: string, amountMinor: number) =>
  ask(204, "PUT", `pools/${poolId}/pledge`, who, { amountMinor });
const event = (who: Person, body: object) =>
  made(who, "events", { title: "Свято", date: nextMonth, budget: null, groupId: null, ...body });
const santa = { type: "secret_santa" };
const party = { type: "occasion", honoreeId: null };
const say = (who: Person, eventId: string, answer = "yes") =>
  ask(204, "PUT", `events/${eventId}/rsvp`, who, { answer });
const draw = (who: Person, eventId: string) =>
  ask(200, "POST", `events/${eventId}/draw`, who, { again: true });
const gifteeOf = async (who: Person, eventId: string) =>
  (await get(who, `events/${eventId}/my-giftee`)).giftee?.displayName ?? null;
const namesIn = (people: { displayName: string }[]) => people.map((one) => one.displayName);

/** Says who gives to whom, instead of chance: each to the next one. */
async function fix(eventId: string, ...round: Person[]) {
  await api.sql`delete from santa_assignments where event_id = ${eventId}`;
  for (const [index, giver] of round.entries()) {
    const receiver = round[(index + 1) % round.length] ?? giver;
    await api.sql`insert into santa_assignments (event_id, giver_id, receiver_id)
      values (${eventId}, ${giver.id}, ${receiver.id})`;
  }
}

describe("lists, wishes and gifts of someone who deleted their account", () => {
  it("their lists are gone; who claimed keeps the title, marked as off the list", async () => {
    const { leaver, olya, andrii, ira } = await friends();
    const first = await wishOf(leaver, "Чашка");
    const second = await wishOf(leaver, "Книжка");
    await claim(olya, first.itemId, "reserved");
    await claim(andrii, second.itemId, "bought");
    await erase(leaver);

    for (const { listId } of [first, second]) await ask(404, "GET", `wishlists/${listId}`, olya);
    expect(await get(ira, `people/${leaver.id}/wishlists`)).toEqual([]);
    expect(await get(olya, "me/gifts")).toMatchObject([
      { title: "Чашка", state: "removed", owner: null },
    ]);
    expect(await get(andrii, "me/gifts")).toMatchObject([
      { title: "Книжка", state: "removed", owner: null },
    ]);
    // and it can still be put away
    await ask(204, "DELETE", `items/${first.itemId}/claim`, olya);
    expect(await get(olya, "me/gifts")).toEqual([]);
  });

  it("what they reserved or bought for others is free again", async () => {
    const { leaver, olya, andrii } = await friends();
    const wishes = [await wishOf(olya, "Чашка"), await wishOf(olya, "Книжка")];
    for (const [index, { itemId }] of wishes.entries()) {
      await claim(leaver, itemId, index ? "bought" : "reserved");
    }
    await erase(leaver);
    for (const { listId, itemId } of wishes) {
      const { items } = await get(andrii, `wishlists/${listId}`);
      expect(items).toMatchObject([{ left: 1, givers: [] }]);
      await claim(andrii, itemId, "reserved");
    }
  });
});

describe("pools of someone who deleted their account", () => {
  it("what was for them is cancelled, in an event too; what was bought stays bought", async () => {
    const { leaver, olya, andrii, ira } = await friends();
    const { itemId } = await wishOf(leaver);
    const about = { recipientId: leaver.id, title: "Квиток" };
    const eventId = await event(olya, { ...party, honoreeId: leaver.id, people: ids(andrii) });
    const open = await pool(olya, { itemId, people: ids(andrii) });
    const inEvent = await pool(olya, { ...about, eventId, people: ids(andrii) });
    const bought = await pool(olya, { ...about, people: ids(ira) });
    await pledge(andrii, open, 500);
    await ask(200, "PATCH", `pools/${bought}`, olya, { status: "bought" });
    await erase(leaver);

    for (const [id, status] of [
      [open, "cancelled"],
      [inEvent, "cancelled"],
      [bought, "bought"],
    ]) {
      expect(await get(olya, `pools/${id}`)).toMatchObject({ status, recipient: null });
    }
    expect((await get(andrii, `pools/${open}`)).pledgedMinor).toBe(500);
    // bought for nobody cannot be opened again
    await ask(409, "PATCH", `pools/${bought}`, olya, { status: "open" });
  });

  it("their pledge is gone, received or not; what they ran passes on or ends", async () => {
    const { leaver, olya, andrii, ira } = await friends();
    const { itemId, listId } = await wishOf(olya);
    const about = { recipientId: olya.id, title: "Квиток" };
    const joined = await pool(andrii, { ...about, people: ids(leaver, ira) });
    for (const [who, amount] of [
      [leaver, 700],
      [ira, 30],
    ] as const) {
      await pledge(who, joined, amount);
      const path = `pools/${joined}/members/${who.id}/received`;
      await ask(204, "PUT", path, andrii, { received: true });
    }
    const ran = await pool(leaver, { ...about, people: ids(ira, andrii) });
    await api.sql`update pool_members set created_at = now() - interval '1 day'
      where pool_id = ${ran} and user_id = ${ira.id}`;
    const alone = await pool(leaver, { itemId, people: ids(ira) });
    await ask(204, "DELETE", `pools/${alone}/members/${ira.id}`, ira);
    expect((await get(ira, `wishlists/${listId}`)).items).toMatchObject([{ left: 0 }]);
    await erase(leaver);

    const left = await get(ira, `pools/${joined}`);
    expect(left).toMatchObject({ pledgedMinor: 30, status: "open" });
    expect(namesIn(left.members).toSorted()).toEqual(["andrii", "ira"]);
    expect(await get(andrii, `pools/${ran}`)).toMatchObject({
      status: "open",
      organizer: { displayName: "ira" },
    });
    await ask(404, "GET", `pools/${alone}`, ira);
    // nobody is left in it, so the wish is free
    expect((await get(ira, `wishlists/${listId}`)).items).toMatchObject([{ left: 1, pool: null }]);
    await claim(ira, itemId, "reserved");
  });
});

describe("events of someone who deleted their account", () => {
  it("those they organized are cancelled, drawn or not, and nobody has a giftee there", async () => {
    const { leaver, olya, andrii, ira, groupId } = await friends();
    const people = ids(olya, andrii, ira);
    const plain = await event(leaver, { ...party, groupId, people });
    const waiting = await event(leaver, { ...santa, people });
    const drawn = await event(leaver, { ...santa, groupId, people });
    for (const who of [olya, andrii, ira]) await say(who, drawn);
    await draw(leaver, drawn);
    await erase(leaver);

    for (const id of [plain, waiting, drawn]) {
      const seen = await get(olya, `events/${id}`);
      expect(seen).toMatchObject({ state: "cancelled", organizer: null });
      expect(namesIn(seen.participants)).toEqual(["andrii", "ira", "olya"]);
      await ask(409, "PUT", `events/${id}/rsvp`, olya, { answer: "no" });
    }
    expect(await gifteeOf(olya, drawn)).toBeNull();
  });

  it("one for them goes on without a person, and takes no pool any more", async () => {
    const { leaver, olya, andrii, ira } = await friends();
    const eventId = await event(olya, {
      ...party,
      honoreeId: leaver.id,
      budget: target,
      people: ids(andrii),
    });
    await erase(leaver);
    expect(await get(andrii, `events/${eventId}`)).toMatchObject({
      state: "open",
      honoree: null,
      budget: target,
      pools: [],
    });
    await say(andrii, eventId);
    await ask(201, "POST", `events/${eventId}/participants`, olya, { people: ids(ira) });
    const about = { title: "К", target, groupId: null, people: ids(olya) };
    for (const recipientId of [leaver.id, ira.id]) {
      await ask(400, "POST", "pools", andrii, { ...about, recipientId, eventId });
    }
    await ask(201, "POST", "pools", andrii, { ...about, recipientId: ira.id });
  });

  it("before a draw they are simply not in it, with no trace among the exclusions", async () => {
    const { leaver, olya, andrii, ira, groupId, guest } = await friends();
    const people = ids(leaver, andrii, ira, guest);
    const eventId = await event(olya, { ...santa, groupId, people });
    for (const who of [leaver, andrii, ira, guest]) await say(who, eventId);
    const kept = { giverId: andrii.id, receiverId: ira.id };
    await ask(200, "PUT", `events/${eventId}/exclusions`, olya, {
      exclusions: [
        { giverId: leaver.id, receiverId: ira.id },
        { giverId: andrii.id, receiverId: leaver.id },
        kept,
      ],
    });
    await erase(leaver);
    const seen = await get(olya, `events/${eventId}`);
    expect(namesIn(seen.participants)).toEqual(["andrii", "guest", "ira", "olya"]);
    expect(seen.santa).toEqual({ drawnAt: null, needsRedraw: false, exclusions: [kept] });
    expect((await draw(olya, eventId)).santa.needsRedraw).toBe(false);
  });

  it("after a draw it is drawn again, if they had accepted; the others keep their giftee", async () => {
    const { leaver, olya, andrii, ira, groupId, guest } = await friends();
    const people = ids(leaver, andrii, ira, guest);
    const eventId = await event(olya, { ...santa, groupId, people });
    for (const who of [leaver, andrii, ira]) await say(who, eventId);
    await draw(olya, eventId);
    await fix(eventId, olya, leaver, andrii, ira);

    // someone who never answered changes nothing
    await erase(guest);
    expect((await get(olya, `events/${eventId}`)).santa.needsRedraw).toBe(false);

    await erase(leaver);
    expect((await get(ira, `events/${eventId}`)).santa.needsRedraw).toBe(true);
    expect(await gifteeOf(olya, eventId)).toBeNull();
    expect(await gifteeOf(andrii, eventId)).toBe("ira");
    expect(await gifteeOf(ira, eventId)).toBe("olya");
    await draw(olya, eventId);
    const given = [];
    for (const who of [olya, andrii, ira]) given.push(await gifteeOf(who, eventId));
    expect(given.toSorted()).toEqual(["andrii", "ira", "olya"]);
  });

  it("one that is past asks for nothing", async () => {
    const { leaver, olya, andrii, ira } = await friends();
    const eventId = await event(olya, { ...santa, people: ids(leaver, andrii, ira) });
    for (const who of [leaver, andrii, ira]) await say(who, eventId);
    await draw(olya, eventId);
    await fix(eventId, olya, andrii, leaver, ira);
    const own = await event(leaver, { ...party, people: ids(olya) });
    await api.sql`update events set date = '2026-01-07' where id in (${eventId}, ${own})`;
    await erase(leaver);
    expect(await get(olya, `events/${eventId}`)).toMatchObject({
      state: "past",
      santa: { needsRedraw: false },
    });
    expect(await gifteeOf(olya, eventId)).toBe("andrii");
    expect(await get(olya, `events/${own}`)).toMatchObject({ state: "past", organizer: null });
  });
});

describe("groups of someone who deleted their account", () => {
  /** A group of the leaver’s with these people, and who owns it once they are gone. */
  async function heirOf(...members: [Person, string][]) {
    const leaver = await api.person("leaver");
    const groupId = await made(leaver, "groups", { name: "Моя", emoji: "🎈" });
    for (const [index, [who, role]] of members.entries()) {
      await join(groupId, who, role);
      await api.sql`update group_members set created_at = now() - ${20 - index} * interval '1 day'
        where group_id = ${groupId} and user_id = ${who.id}`;
    }
    await erase(leaver);
    return { groupId };
  }

  it("pass to the longest-standing admin, else registered member, never to a guest", async () => {
    const { olya, andrii, ira, guest } = await friends();
    const role = async (who: Person, id: string) => (await get(who, `groups/${id}`)).role;
    const first = await heirOf([guest, "member"], [olya, "member"], [andrii, "admin"]);
    expect(await role(andrii, first.groupId)).toBe("owner");
    const second = await heirOf([guest, "member"], [ira, "member"], [olya, "member"]);
    expect(await role(ira, second.groupId)).toBe("owner");
    expect(await role(guest, second.groupId)).toBe("member");
  });

  it("are deleted when only guests are left, with what was bound to them", async () => {
    const leaver = await api.person("leaver");
    const guest = await api.person("guest", { guest: true });
    const other = await api.person("guest 2", { guest: true });
    const groupId = await made(leaver, "groups", { name: "Моя", emoji: "🎈" });
    await join(groupId, guest);
    await join(groupId, other);
    const { itemId } = await wishOf(other);
    await claim(guest, itemId, "reserved");
    const eventId = await event(leaver, { ...santa, groupId, people: ids(guest, other) });
    for (const who of [guest, other]) await say(who, eventId);
    await draw(leaver, eventId);
    await erase(leaver);
    // a guest who is in no group can do nothing but accept an invite and delete itself (FR-013)
    for (const path of ["events", `events/${eventId}`, `groups/${groupId}`, "me/gifts"]) {
      await ask(403, "GET", path, guest);
    }
    const [row] = await api.sql`select group_id, cancelled_at from events where id = ${eventId}`;
    expect(row?.group_id).toBeNull();
    expect(row?.cancelled_at).not.toBeNull();
    await erase(guest);
    expect(api.auth.deleted).toContain(guest.id);
  });
});

describe("the account itself", () => {
  it("of a guest who became part of another account goes with that account", async () => {
    const { leaver, guest, olya, andrii, groupId } = await friends();
    const eventId = await event(olya, { ...santa, groupId, people: ids(guest, andrii) });
    for (const who of [guest, andrii]) await say(who, eventId);
    await draw(olya, eventId);
    const wish = await wishOf(guest, "Плед");
    await claim(andrii, wish.itemId, "reserved");
    await ask(204, "POST", "me/merge-guest", leaver, { guestToken: guest.token });
    expect(namesIn((await get(olya, `events/${eventId}`)).participants)).toContain("leaver");
    await erase(leaver);

    const seen = await get(olya, `events/${eventId}`);
    expect(namesIn(seen.participants)).toEqual(["andrii", "olya"]);
    expect(seen.santa.needsRedraw).toBe(true);
    await ask(404, "GET", `wishlists/${wish.listId}`, andrii);
    expect(await get(andrii, "me/gifts")).toMatchObject([{ title: "Плед", state: "removed" }]);
    for (const { id } of [guest, leaver]) {
      const [held] = await api.sql`select (select count(*) from event_participants
        where user_id = ${id}) + (select count(*) from santa_assignments
        where ${id} in (giver_id, receiver_id)) + (select count(*) from group_members
        where user_id = ${id}) as held`;
      expect(Number(held?.held)).toBe(0);
    }
  });

  it("answers to nobody afterwards: every address refuses its token", async () => {
    const { leaver, olya, guest } = await friends();
    const eventId = await event(olya, { ...party, people: ids(leaver) });
    await erase(leaver);
    for (const [method, path, body] of [
      ["GET", "me"],
      ["PATCH", "me", { displayName: "Я" }],
      ["DELETE", "me"],
      ["GET", "events"],
      ["PUT", `events/${eventId}/rsvp`, { answer: "yes" }],
      ["POST", "events", {}],
      ["POST", "me/merge-guest", { guestToken: guest.token }],
      ["GET", "people"],
      ["GET", "wishlists"],
    ] as const) {
      await ask(401, method, path, leaver, body);
    }
    // the guest whom they wanted to take over goes on
    expect((await get(guest, "me")).displayName).toBe("guest");
  });

  it("is named nowhere: not in any answer to any friend", async () => {
    const { leaver, host, olya, andrii, ira, groupId } = await friends();
    await ask(200, "PATCH", "me", leaver, { displayName: "Невидимка" });
    const { itemId, listId } = await wishOf(olya);
    await claim(leaver, itemId, "bought");
    const about = { recipientId: olya.id, title: "Квиток" };
    const poolId = await pool(leaver, { ...about, people: ids(andrii) });
    const people = ids(leaver, andrii, ira);
    const eventId = await event(olya, { ...santa, groupId, people });
    const theirs = await event(leaver, { ...party, people: ids(olya, andrii, ira) });
    for (const who of [leaver, andrii, ira]) await say(who, eventId);
    await draw(olya, eventId);
    const found = async () => {
      let times = 0;
      for (const who of [host, olya, andrii, ira]) {
        for (const path of [
          "people",
          "events",
          `events/${eventId}`,
          `events/${theirs}`,
          "pools",
          `pools/${poolId}`,
          `groups/${groupId}`,
          `wishlists/${listId}`,
          "me/gifts",
          `events/${eventId}/my-giftee`,
        ]) {
          const text = JSON.stringify((await api.call("GET", path, who)).body);
          if (text.includes("Невидимка") || text.includes(leaver.id)) times += 1;
        }
      }
      return times;
    };
    expect(await found()).toBeGreaterThan(10);
    await erase(leaver);
    expect(await found()).toBe(0);
  });

  it("is over also when the sign-in server fails at that moment", async () => {
    const { leaver, olya } = await friends();
    const eventId = await event(leaver, { ...party, people: ids(olya) });
    const { deleteUser } = api.auth;
    api.auth.deleteUser = async () => {
      throw new Error("the auth server is down");
    };
    try {
      await erase(leaver);
    } finally {
      api.auth.deleteUser = deleteUser;
    }
    await ask(401, "GET", "me", leaver);
    expect((await get(olya, `events/${eventId}`)).state).toBe("cancelled");
  });
});
