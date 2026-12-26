import { itemSchema } from "@present/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { startApi, type Person } from "./api-app.js";

// SC-002 where surprise.test does not look: conditional reads, limits, guests as owners and as
// givers who become the owner, and the exact bytes of a refusal.

let api: Awaited<ReturnType<typeof startApi>>;
let base: string;

beforeAll(async () => {
  api = await startApi();
  base = await api.app.getUrl();
}, 60_000);
afterAll(() => api?.stop());

const everyone = { visibility: "connections" };
const reserved = { quantity: 1, showName: false, status: "reserved" };
const bought = { quantity: 1, showName: true, status: "bought" };

const join = (groupId: string, { id }: Person) => api.sql`
  insert into group_members (group_id, user_id, role) values (${groupId}, ${id}, 'member')`;

async function made(who: Person, path: string, body: object) {
  const answer = await api.call("POST", path, who, body);
  expect(answer.status).toBe(201);
  return answer.body.id as string;
}
async function claimed(who: Person, itemId: string, values: object = reserved) {
  expect((await api.call("PUT", `items/${itemId}/claim`, who, values)).status).toBe(204);
}

/** An owner, who may be a guest, with a list of two wishes and two readers. */
async function family(asGuest = false) {
  const host = await api.person("Господар");
  const owner = asGuest ? await api.person("Оля", { guest: true }) : host;
  const andrii = await api.person("Андрій");
  const guest = await api.person("Дід", { guest: true });
  const groupId = await made(host, "groups", { name: "Сім’я", emoji: "🏠" });
  for (const member of new Set([owner, andrii, guest])) {
    if (member !== host) await join(groupId, member);
  }
  const listId = await made(owner, "wishlists", { title: "Мої бажання", audience: everyone });
  const wish = (title: string) => made(owner, `wishlists/${listId}/items`, { title, quantity: 2 });
  return {
    host,
    owner,
    andrii,
    guest,
    groupId,
    listId,
    wish,
    one: await wish("Чашка"),
    two: await wish("Плед"),
  };
}

/** A request as it is on the wire. */
async function raw(
  method: string,
  path: string,
  { token }: Person,
  more: Record<string, string> = {},
) {
  const response = await fetch(`${base}/api/${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...more },
    ...(method === "PUT" && { body: JSON.stringify(reserved) }),
  });
  const headers = Object.fromEntries(response.headers);
  delete headers.date;
  return { status: response.status, headers, text: await response.text() };
}

describe("the owner cannot find out", () => {
  it("by asking whether something changed since the last read", async () => {
    const { owner, andrii, guest, listId, one, two } = await family();
    const paths = ["wishlists", `wishlists/${listId}`, "me/gifts", `people/${owner.id}/wishlists`];
    const tags = await Promise.all(
      paths.map(async (path) => (await raw("GET", path, owner)).headers.etag ?? ""),
    );
    expect(tags.every(Boolean)).toBe(true);

    await claimed(andrii, one, bought);
    await claimed(guest, one);
    await claimed(andrii, two, { ...reserved, quantity: 2 });
    const again = async () => {
      const answers = [];
      for (const [index, path] of paths.entries()) {
        answers.push(
          (await raw("GET", path, owner, { "if-none-match": tags[index] ?? "" })).status,
        );
      }
      return answers;
    };

    const quiet = await again();
    expect(new Set(quiet).size).toBe(1);
    await api.call("DELETE", `items/${one}/claim`, andrii);
    expect(await again()).toEqual(quiet);
    for (const path of paths) {
      expect((await raw("GET", path, owner)).text).not.toMatch(/claim|left|mine|givers|bought/);
    }
  });

  it.each([false, true])(
    "from a refusal, which is the same bytes for every wish of theirs (a guest: %s)",
    async (asGuest) => {
      const { owner, andrii, guest, listId, wish, one, two } = await family(asGuest);
      const [taken, removed] = [await wish("Книжка"), await wish("Гра")];
      const free = await raw("PUT", `items/${one}/claim`, owner);
      await claimed(andrii, two);
      await claimed(guest, taken, { ...reserved, quantity: 2 });
      await claimed(andrii, removed, bought);
      await api.call("DELETE", `items/${removed}`, owner);

      const everyWish = async () => {
        for (const id of [one, two, taken, removed]) {
          for (const method of ["PUT", "DELETE"]) {
            expect(await raw(method, `items/${id}/claim`, owner)).toEqual(free);
          }
        }
      };
      expect(free.status).toBe(403);
      await everyWish();
      // and still after the whole list is gone
      await api.call("DELETE", `wishlists/${listId}`, owner);
      await everyWish();
    },
  );

  it("from a limit: a removed wish that someone is getting takes no place (FR-002, FR-021)", async () => {
    const { owner, andrii, listId, one } = await family();
    await claimed(andrii, one, bought);
    await api.call("DELETE", `items/${one}`, owner);
    await api.sql`insert into items (wishlist_id, title, position)
      select ${listId}, 'Бажання', n + 10 from generate_series(1, 198) as n`;

    const last = await api.call("POST", `wishlists/${listId}/items`, owner, { title: "Останнє" });
    const over = await api.call("POST", `wishlists/${listId}/items`, owner, { title: "Зайве" });

    expect(itemSchema.parse(last.body).title).toBe("Останнє");
    expect(over).toMatchObject({ status: 409, body: { code: "ITEM_LIMIT" } });
  });

  it("from the order of wishes, or the place of a new one", async () => {
    const orders = [];
    for (const taken of [false, true]) {
      const { owner, andrii, guest, listId, wish, one, two } = await family();
      if (taken) {
        await claimed(guest, two, bought);
        await claimed(andrii, one, { ...reserved, quantity: 2 });
      }
      await wish("Книжка");
      await api.call("PATCH", `items/${two}`, owner, { quantity: 1 });
      await wish("Гра");
      const { body } = await api.call("GET", `wishlists/${listId}`, owner);
      orders.push(body.items.map((item: { title: string }) => item.title));
    }
    expect(orders[1]).toEqual(orders[0]);
    expect(orders[1]).toEqual(["Чашка", "Плед", "Книжка", "Гра"]);
  });

  it("by merging in a guest who was getting something for them", async () => {
    const answers = [];
    for (const gives of [false, true]) {
      const { owner, andrii, guest, listId, one, two } = await family();
      await claimed(andrii, two);
      if (gives) {
        await claimed(guest, one, bought);
        await claimed(guest, two);
      }
      const merged = await api.call("POST", "me/merge-guest", owner, { guestToken: guest.token });
      const { body } = await api.call("GET", `wishlists/${listId}`, owner);
      const gifts = await api.call("GET", "me/gifts", owner);
      answers.push({
        merged: merged.status,
        gifts: gifts.body,
        items: body.items.map((item: object) => ({ ...item, id: "" })),
      });
      // what someone else is getting stays with them
      expect(await api.sql`select user_id from claims where item_id in (${one}, ${two})`).toEqual([
        { user_id: andrii.id },
      ]);
    }
    expect(answers[0]).toMatchObject({ merged: 204, gifts: [] });
    expect(answers[1]).toEqual(answers[0]);
  });

  it("from what a change answers when it ends claims, or leaves them behind", async () => {
    const said = [];
    for (const taken of [false, true]) {
      const { host, owner, andrii, guest, groupId, listId, one, two } = await family(true);
      const other = await made(owner, "wishlists", {
        title: "Лише я",
        audience: { visibility: "private" },
      });
      if (taken) {
        await claimed(andrii, one);
        await claimed(guest, one, bought);
        await claimed(andrii, two, { ...bought, quantity: 2 });
      }
      const audience = { visibility: "selected", people: [], groups: [groupId] };
      const answers = [
        await raw("DELETE", `items/${one}`, owner),
        await api.call("PATCH", `items/${two}`, owner, { wishlistId: other }),
        await api.call("PATCH", `wishlists/${listId}`, owner, { audience }),
        await api.call("DELETE", `groups/${groupId}/members/${andrii.id}`, host),
        await api.call("DELETE", `wishlists/${listId}`, owner),
        await api.call("DELETE", "me", owner),
      ];
      said.push(
        answers.map(({ status, headers }) => [
          status,
          headers["content-length"],
          Object.keys(headers),
        ]),
      );
    }
    expect(said[1]).toEqual(said[0]);
    expect(said[0]?.map(([status]) => status)).toEqual([204, 200, 200, 204, 204, 204]);
  });
});

describe("others learn only what is meant for them", () => {
  it("a visitor, and a guest from elsewhere, read the same bytes whatever is claimed", async () => {
    const { owner, andrii } = await family();
    const listId = await made(owner, "wishlists", {
      title: "Для всіх",
      audience: { visibility: "link" },
    });
    const itemId = await made(owner, `wishlists/${listId}/items`, { title: "Чашка" });
    const { token } = (await api.call("GET", `wishlists/${listId}/share-link`, owner)).body;
    const elsewhere = await family();
    const open = async () => {
      const answers = [];
      for (const who of [undefined, elsewhere.guest]) {
        const { status, headers, body } = await api.call("POST", "shared", who, { token });
        answers.push({ status, headers: { ...headers, date: "" }, body });
      }
      return answers;
    };
    const before = await open();
    expect(before.map((answer) => answer.body.role)).toEqual(["visitor", "visitor"]);

    await api.call("POST", "shared", andrii, { token });
    await claimed(andrii, itemId, bought);

    expect(await open()).toEqual(before);
  });

  it("a list in someone’s overview says nothing about what is taken", async () => {
    const { owner, andrii, guest, one, two } = await family();
    const before = await api.call("GET", `people/${owner.id}/wishlists`, andrii);
    await claimed(guest, one, { ...bought, quantity: 2 });
    await claimed(guest, two);
    expect((await api.call("GET", `people/${owner.id}/wishlists`, andrii)).body).toEqual(
      before.body,
    );
  });

  it("a giver without a name stays without one: another reader sees a number only", async () => {
    const { andrii, guest, listId, one } = await family();
    await claimed(andrii, one);
    const { body } = await api.call("GET", `wishlists/${listId}`, guest);
    expect(body.items[0]).toMatchObject({ left: 1, mine: null, givers: [] });
    expect(JSON.stringify(body)).not.toContain(andrii.id);
  });
});
