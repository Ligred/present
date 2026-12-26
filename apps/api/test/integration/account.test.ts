import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { startApi, type Person } from "./api-app.js";

// FR-012: what is left of a person in every table once their account is deleted.

let api: Awaited<ReturnType<typeof startApi>>;

beforeAll(async () => {
  api = await startApi();
}, 60_000);
afterAll(() => api?.stop());

const everyone = { visibility: "connections" };
const price = { minor: 65000, currency: "UAH" };
const nextMonth = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
const ids = (...people: Person[]) => people.map((person) => person.id);

const join = (groupId: string, { id }: Person) => api.sql`
  insert into group_members (group_id, user_id, role) values (${groupId}, ${id}, 'member')`;

async function ok(method: string, path: string, who: Person, body?: object) {
  const answer = await api.call(method, path, who, body);
  expect(answer.status, `${method} ${path} ${JSON.stringify(answer.body)}`).toBeLessThan(300);
  return answer.body;
}
const made = async (who: Person, path: string, body: object) =>
  (await ok("POST", path, who, body)).id as string;
const wish = async (who: Person, listId: string, title: string) =>
  made(who, `wishlists/${listId}/items`, {
    title,
    price,
    note: "приватна-примітка",
    url: "https://private.test/thing",
    imageUrl: "https://private.test/photo.jpg",
  });

/** Someone with something in every table of the database, among friends who go on. */
async function busyPerson() {
  const leaver = await api.person("Приватне-Імʼя");
  const [olya, andrii, mother] = [
    await api.person("Оля"),
    await api.person("Андрій"),
    await api.person("Мама"),
  ];
  await ok("PATCH", "me", leaver, { birthday: { day: 3, month: 1 } });
  const groupId = await made(leaver, "groups", { name: "Сім’я", emoji: "🏠" });
  for (const who of [olya, andrii, mother]) await join(groupId, who);
  await ok("POST", `groups/${groupId}/invites`, leaver, {});

  // lists and wishes, some of them taken or bought together, and links both ways
  const listId = await made(leaver, "wishlists", {
    title: "Список",
    description: "приватний-опис",
    audience: everyone,
  });
  const claimed = await wish(leaver, listId, "Чашка");
  const pooled = await wish(leaver, listId, "Камера");
  const linked = await made(leaver, "wishlists", { title: "Л", audience: { visibility: "link" } });
  const friendsList = await made(olya, "wishlists", {
    title: "Олі",
    audience: { visibility: "selected", people: ids(leaver, andrii), groups: [] },
  });
  const friendsLink = await made(olya, "wishlists", {
    title: "Олі за посиланням",
    audience: { visibility: "link" },
  });
  for (const [owner, id, reader] of [
    [leaver, linked, olya],
    [olya, friendsLink, leaver],
  ] as const) {
    const { token } = await ok("GET", `wishlists/${id}/share-link`, owner);
    await ok("POST", "shared", reader, { token });
  }
  const takes = await made(olya, `wishlists/${friendsList}/items`, { title: "Книжка" });
  const give = { quantity: 1, showName: true, status: "bought" };
  await ok("PUT", `items/${claimed}/claim`, olya, give);
  await ok("PUT", `items/${takes}/claim`, leaver, give);

  // pools for them, by them, and one they only pledge to
  const pool = (who: Person, body: object) =>
    made(who, "pools", { target: price, groupId: null, ...body });
  const forThem = await pool(olya, { itemId: pooled, people: ids(andrii) });
  const about = { recipientId: mother.id, title: "Квиток" };
  const byThem = await pool(leaver, { ...about, people: ids(olya) });
  const pledged = await pool(olya, { ...about, people: ids(leaver) });
  for (const id of [byThem, pledged]) {
    await ok("PUT", `pools/${id}/pledge`, leaver, { amountMinor: 700 });
  }

  // events they organize, that are for them, and a drawn Secret Santa with exclusions
  const event = (who: Person, body: object) =>
    made(who, "events", { title: "Свято", date: nextMonth, budget: null, groupId, ...body });
  const organized = await event(leaver, { type: "secret_santa", people: ids(olya, andrii) });
  const theirs = await event(olya, {
    type: "occasion",
    honoreeId: leaver.id,
    people: ids(andrii),
  });
  const santa = await event(olya, {
    type: "secret_santa",
    people: ids(leaver, andrii, mother),
  });
  const past = await event(olya, { type: "secret_santa", people: ids(leaver, andrii, mother) });
  for (const id of [santa, past]) {
    for (const who of [leaver, andrii, mother]) {
      await ok("PUT", `events/${id}/rsvp`, who, { answer: "yes" });
    }
    await ok("PUT", `events/${id}/exclusions`, olya, {
      exclusions: [{ giverId: leaver.id, receiverId: mother.id }],
    });
    await ok("POST", `events/${id}/draw`, olya, { again: false });
  }
  await api.sql`update events set date = '2026-01-01' where id = ${past}`;
  return {
    leaver,
    olya,
    andrii,
    mother,
    groupId,
    listId,
    forThem,
    byThem,
    pledged,
    organized,
    theirs,
    santa,
    past,
  };
}

/** Every column of every table that still holds this text, with how many rows do. */
async function traces(text: string) {
  const columns = await api.sql<{ table: string; column: string }[]>`
    select table_name as table, column_name as column from information_schema.columns
    where table_schema = 'public'`;
  expect(columns.length).toBeGreaterThan(50);
  const found = [];
  for (const { table, column } of columns) {
    const [row] = await api.sql`select count(*)::int as count from ${api.sql(table)}
      where ${api.sql(column)}::text like ${`%${text}%`}`;
    if (row?.count) found.push(`${table}.${column}`);
  }
  return found.toSorted();
}

describe("deleting an account (FR-012)", () => {
  it("leaves nothing of the person but what others need, in any table", async () => {
    const world = await busyPerson();
    const { leaver, olya, andrii, mother } = world;
    const before = await traces(leaver.id);
    // the person really was everywhere, so a table that is missing here is not a clean one
    expect(before).toEqual([
      "claims.user_id",
      "event_participants.user_id",
      "events.honoree_id",
      "events.organizer_id",
      "gift_pools.organizer_id",
      "gift_pools.recipient_id",
      "group_invites.created_by",
      "group_members.user_id",
      "link_grants.user_id",
      "pool_members.user_id",
      "profiles.id",
      "santa_assignments.giver_id",
      "santa_assignments.receiver_id",
      "santa_exclusions.giver_id",
      "wishlist_people.user_id",
      "wishlists.owner_id",
    ]);
    expect(await traces("приватн")).toEqual(["items.note", "wishlists.description"]);

    await ok("DELETE", "me", leaver);

    // a tombstone, and the things others still see: a removed list, a cancelled pool and event
    expect(await traces(leaver.id)).toEqual([
      "events.organizer_id",
      "gift_pools.recipient_id",
      "group_invites.created_by",
      "profiles.id",
      "wishlists.owner_id",
    ]);
    for (const text of ["Приватне", "приватн", "private.test"]) {
      expect(await traces(text), text).toEqual([]);
    }
    expect((await api.call("GET", "me", leaver)).status).toBe(401);
    expect(api.auth.deleted).toContain(leaver.id);

    const pool = async (id: string) => (await api.call("GET", `pools/${id}`, olya)).body;
    expect(await pool(world.forThem)).toMatchObject({ status: "cancelled", recipient: null });
    expect(await pool(world.byThem)).toMatchObject({ organizer: { displayName: "Оля" } });
    expect(await pool(world.pledged)).toMatchObject({ status: "open", pledgedMinor: 0 });

    const event = async (id: string) => (await api.call("GET", `events/${id}`, andrii)).body;
    expect(await event(world.organized)).toMatchObject({ state: "cancelled", organizer: null });
    expect(await event(world.theirs)).toMatchObject({ state: "open", honoree: null });
    expect(await event(world.santa)).toMatchObject({ santa: { needsRedraw: true } });
    expect((await event(world.santa)).participants).toHaveLength(3);
    // what is over is not reopened
    expect(await event(world.past)).toMatchObject({
      state: "past",
      santa: { needsRedraw: false },
    });

    // the group passed on, and the gift someone bought is still theirs to give
    const group = await ok("GET", `groups/${world.groupId}`, olya);
    expect(group.role).toBe("owner");
    expect(await ok("GET", "me/gifts", olya)).toMatchObject([
      { state: "removed", title: "Чашка", owner: null },
    ]);
    const known = await ok("GET", "people", mother);
    expect(known.map((one: { displayName: string }) => one.displayName)).toEqual(["Андрій", "Оля"]);
  });
});
