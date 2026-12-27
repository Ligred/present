import { groupSchema, meSchema, sharedWishlistSchema } from "@present/contracts";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vite-plus/test";
import { startApi, type Person } from "./api-app.js";

// T065, FR-017: a photo is a link its owner gives, and it is loaded by everybody else's browser.

let api: Awaited<ReturnType<typeof startApi>>;
let calls: Awaited<ReturnType<typeof api.instances>>;

beforeAll(async () => {
  api = await startApi();
  calls = await api.instances(4);
});
beforeEach(() => api.sql`delete from rate_limits`);
afterAll(() => api?.stop());

const old = "https://img.example.test/old.jpg";
const next = "https://img.example.test/new.jpg";

const change = (who: Person, body: object) => api.call("PATCH", "me", who, body);
const photoOf = async (who: Person) =>
  (await api.sql`select avatar_url from profiles where id = ${who.id}`)[0]?.avatar_url;

async function withPhoto(name: string, options?: { guest: boolean }) {
  const who = await api.person(name, options);
  await api.sql`update profiles set avatar_url = ${old} where id = ${who.id}`;
  return who;
}

async function groupOf(owner: Person, ...members: Person[]) {
  const { body } = await api.call("POST", "groups", owner, { name: "Сім’я", emoji: "🏡" });
  for (const { id } of members) {
    await api.sql`insert into group_members (group_id, user_id, role)
      values (${body.id}, ${id}, 'member')`;
  }
  return body.id as string;
}

describe("a text that is not the address of a photo", () => {
  it.each<[string, unknown]>([
    ["http", "http://img.example.test/a.png"],
    ["http in capitals", "HTTP://img.example.test/a.png"],
    ["a script", "javascript:alert(1)//https://img.example.test"],
    ["a script behind a tab", "java\tscript:alert(1)"],
    ["a picture in the address", "data:image/svg+xml,<svg onload=alert(1)>"],
    ["a blob", "blob:https://img.example.test/1"],
    ["a file", "file:///etc/passwd"],
    ["a wrapped scheme", "view-source:https://img.example.test/a.png"],
    ["no scheme", "img.example.test/a.png"],
    ["the scheme of the page", "//img.example.test/a.png"],
    ["a path", "/api/me"],
    ["no host", "https://"],
    ["a space in the host", "https://img example.test/a.png"],
    ["a NUL in the host", "https://img\u0000.example.test/a.png"],
    ["a port that is none", "https://img.example.test:99999/a.png"],
    ["nothing", ""],
    ["spaces", "  "],
    ["2049 characters", `https://img.example.test/${"a".repeat(2024)}`],
    ["more than 2048 once encoded", `https://img.example.test/${"я".repeat(400)}`],
    ["a number", 1],
    ["a list", [next]],
    ["an object", { href: next }],
    ["false", false],
  ])("%s: is refused, and nothing of the request is saved", async (_name, avatarUrl) => {
    const me = await withPhoto("Оля");
    expect((await change(me, { avatarUrl, displayName: "Інша" })).status).toBe(400);
    expect((await api.call("GET", "me", me)).body).toMatchObject({
      avatarUrl: old,
      displayName: "Оля",
    });
  });

  // whoever gets the address, a signed-out visitor too, would get the password with it, and
  // Chrome loads no picture from such an address; the link preview refuses them already
  it.each(["https://olia:secret@img.example.test/a.png", "https://olia@img.example.test/a.png"])(
    "a name or password inside it: %s",
    async (avatarUrl) => {
      const me = await withPhoto("Оля");
      expect((await change(me, { avatarUrl })).status).toBe(400);
      expect(await photoOf(me)).toBe(old);
    },
  );
});

describe("an address that is accepted", () => {
  const longest = `https://img.example.test/${"a".repeat(2023)}`;
  it.each([
    ["spaces around", `  ${next}\n`, next],
    [
      "a scheme and host in capitals",
      "HTTPS://IMG.example.test/A.png",
      `https://img.example.test/A.png`,
    ],
    [
      "a line break inside",
      "https://img.example.test/a\r\nb.png",
      "https://img.example.test/ab.png",
    ],
    [
      "a NUL and an override",
      "https://img.example.test/\u0000\u202egnp.a",
      "https://img.example.test/%00%E2%80%AEgnp.a",
    ],
    [
      "markup",
      `https://img.example.test/"><script>`,
      "https://img.example.test/%22%3E%3Cscript%3E",
    ],
    [
      "Cyrillic",
      "https://фото.example.test/оля.png",
      "https://xn--n1aalg.example.test/%D0%BE%D0%BB%D1%8F.png",
    ],
    ["2048 characters", longest, longest],
  ])("%s: is kept as a browser reads it", async (_name, avatarUrl, kept) => {
    const me = await api.person("Оля");
    const { status, body } = await change(me, { avatarUrl });
    expect([status, body.avatarUrl]).toEqual([200, kept]);
    expect(await photoOf(me)).toBe(kept);
    // the profile sends back what it was given
    expect((await change(me, { avatarUrl: body.avatarUrl })).body).toEqual(body);
    meSchema.parse(body);
  });
});

describe("who sees it", () => {
  it("the group, and who opens a shared list; and nobody once it is taken away", async () => {
    const [olia, friend, stranger] = [
      await api.person("Оля"),
      await api.person("Андрій"),
      await api.person("Чужий"),
    ];
    const groupId = await groupOf(olia, friend);
    await groupOf(stranger);
    const audience = { visibility: "link" };
    const { body: list } = await api.call("POST", "wishlists", olia, { title: "L", audience });
    const { body: link } = await api.call("GET", `wishlists/${list.id}/share-link`, olia);

    const seen = async () => {
      const { body: group } = await api.call("GET", `groups/${groupId}`, friend);
      const { body: people } = await api.call("GET", "people", friend);
      const { body: shared } = await api.call("POST", "shared", undefined, { token: link.token });
      sharedWishlistSchema.parse(shared);
      return [
        groupSchema.parse(group).members.find(({ userId }) => userId === olia.id)?.avatarUrl,
        people.find((each: { userId: string }) => each.userId === olia.id).avatarUrl,
        shared.owner.avatarUrl,
      ];
    };
    await change(olia, { avatarUrl: next });
    expect(await seen()).toEqual([next, next, next]);
    expect((await api.call("GET", "people", stranger)).body).toEqual([]);
    expect((await api.call("GET", `groups/${groupId}`, stranger)).status).toBe(404);

    await change(olia, { avatarUrl: null });
    expect(await seen()).toEqual([null, null, null]);
  });

  it("only its owner changes it, and nobody without a session", async () => {
    const [olia, friend] = [await withPhoto("Оля"), await withPhoto("Андрій")];
    const groupId = await groupOf(olia, friend);
    expect((await change(olia, { id: friend.id, avatarUrl: next })).status).toBe(400);
    const member = `groups/${groupId}/members/${friend.id}`;
    expect((await api.call("PATCH", member, olia, { avatarUrl: next })).status).toBe(400);
    expect((await api.call("PATCH", "me", undefined, { avatarUrl: next })).status).toBe(401);
    expect([await photoOf(olia), await photoOf(friend)]).toEqual([old, old]);
  });
});

describe("guests, merging and deletion", () => {
  it("a guest has one inside a group only (FR-013), and keeps it with a full account", async () => {
    const guest = await api.person("Гість", { guest: true });
    expect((await change(guest, { avatarUrl: next })).status).toBe(403);
    expect(await photoOf(guest)).toBeNull();
    await groupOf(await api.person("Оля"), guest);
    expect((await change(guest, { avatarUrl: next })).status).toBe(200);
    const account = await api.upgraded(guest);
    expect((await api.call("GET", "me", account)).body).toMatchObject({
      isGuest: false,
      avatarUrl: next,
    });
  });

  it.each([old, null])(
    "a merge leaves the account's own, %s, and erases the guest's",
    async (own) => {
      const account = await api.person("Оля");
      if (own) await change(account, { avatarUrl: own });
      const guest = await api.person("Гість", { guest: true });
      await groupOf(account, guest);
      await change(guest, { avatarUrl: next });
      const merged = await api.call("POST", "me/merge-guest", account, { guestToken: guest.token });
      expect(merged.status).toBe(204);
      expect([await photoOf(account), await photoOf(guest)]).toEqual([own, null]);
    },
  );

  it("no photo outlives an account that is deleted while it is being changed (FR-012)", async () => {
    for (let round = 0; round < 5; round += 1) {
      const me = await withPhoto("Оля");
      const answers = await Promise.all(
        calls.map((call, index) =>
          index === 0
            ? call("DELETE", "me", me)
            : call("PATCH", "me", me, { avatarUrl: `${next}?${index}` }),
        ),
      );
      expect(answers[0]?.status).toBe(204);
      for (const { status } of answers.slice(1)) expect([200, 401]).toContain(status);
      expect(await photoOf(me)).toBeNull();
      expect((await change(me, { avatarUrl: next })).status).toBe(401);
    }
  });
});

it("changes of different fields at once are all kept", async () => {
  const me = await withPhoto("Оля");
  const birthday = { day: 29, month: 2 };
  const changes = [{ avatarUrl: next }, { displayName: "Ольга" }, { birthday }, { locale: "en" }];
  const answers = await Promise.all(calls.map((call, i) => call("PATCH", "me", me, changes[i])));
  expect(answers.map(({ status }) => status)).toEqual([200, 200, 200, 200]);
  expect((await api.call("GET", "me", me)).body).toMatchObject(Object.assign({}, ...changes));
});

describe("an invite for one person (T065)", () => {
  it("lets one in, guest or not, then is gone for the rest and for who left", async () => {
    const [owner, member] = [await api.person("Оля"), await api.person("Андрій")];
    const groupId = await groupOf(owner, member);
    const invites = `groups/${groupId}/invites`;
    const { body: invite } = await api.call("POST", invites, member, { maxUses: 1 });
    expect((await api.call("GET", invites, owner)).body).toMatchObject([
      { id: invite.id, createdBy: member.id, maxUses: 1, uses: 0 },
    ]);

    const people = await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        index % 2 ? api.person(`P${index}`) : api.person("", { guest: true }),
      ),
    );
    const accept = (who: Person, index: number) =>
      calls[index % calls.length]!("POST", "invites/accept", who, {
        token: invite.token,
        name: `N${index}`,
      });
    const answers = await Promise.all(people.map(accept));
    const winner = answers.findIndex(({ status }) => status === 200);
    expect(answers.filter(({ status }) => status === 404)).toHaveLength(7);
    for (const [index, who] of people.entries()) {
      if (index === winner || index % 2) continue;
      // who was too late keeps no name and no access
      expect((await api.sql`select display_name from profiles where id = ${who.id}`)[0]).toEqual({
        display_name: "",
      });
      expect((await api.call("GET", "groups", who)).status).toBe(403);
    }
    expect((await api.call("GET", invites, owner)).body).toEqual([]);

    const first = people[winner]!;
    const place = `groups/${groupId}/members/${first.id}`;
    expect((await api.call("DELETE", place, owner)).status).toBe(204);
    expect((await accept(first, 0)).status).toBe(404);
    expect(
      (await api.call("POST", "invites/preview", undefined, { token: invite.token })).status,
    ).toBe(404);
  });

  it("taken back while somebody accepts it: they are in, or it did not work", async () => {
    for (let round = 0; round < 5; round += 1) {
      const [owner, late] = [await api.person("Оля"), await api.person("Пізній")];
      const groupId = await groupOf(owner);
      const { body } = await api.call("POST", `groups/${groupId}/invites`, owner, { maxUses: 1 });
      const [accepted, revoked] = await Promise.all([
        calls[0]!("POST", "invites/accept", late, { token: body.token }),
        calls[1]!("DELETE", `invites/${body.id}`, owner),
      ]);
      expect(revoked.status).toBe(204);
      expect([200, 404]).toContain(accepted.status);
      const { body: group } = await api.call("GET", `groups/${groupId}`, owner);
      expect(group.members).toHaveLength(accepted.status === 200 ? 2 : 1);
    }
  });
});
