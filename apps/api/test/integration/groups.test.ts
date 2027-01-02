import { randomUUID } from "node:crypto";
import { groupSchema, groupSummarySchema, personSchema } from "@present/contracts";
import { afterAll, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { Database } from "../../src/database/database.js";
import { startApi, type Person } from "./api-app.js";

let api: Awaited<ReturnType<typeof startApi>>;

beforeAll(async () => {
  api = await startApi();
});

afterAll(async () => {
  await api?.stop();
});

async function newGroup(owner: Person, name = "Сім’я") {
  const { status, body } = await api.call("POST", "groups", owner, { name, emoji: "🏠" });
  expect(status).toBe(201);
  return groupSummarySchema.parse(body).id;
}

const join = (groupId: string, who: Person, role = "member") =>
  api.sql`insert into group_members (group_id, user_id, role)
    values (${groupId}, ${who.id}, ${role})`;

const rolesIn = async (groupId: string, viewer: Person) => {
  const { body } = await api.call("GET", `groups/${groupId}`, viewer);
  return Object.fromEntries(
    groupSchema.parse(body).members.map((member) => [member.displayName, member.role]),
  );
};

/** A group with an owner, two admins and a member. */
async function staffed() {
  const owner = await api.person("Owner");
  const admin = await api.person("Admin");
  const other = await api.person("Other");
  const member = await api.person("Member");
  const id = await newGroup(owner);
  await join(id, admin, "admin");
  await join(id, other, "admin");
  await join(id, member);
  return { id, owner, admin, other, member };
}

describe("creating and reading groups (US2.1)", () => {
  it("makes the creator the owner and lists the group for them only", async () => {
    const [owner, stranger] = [await api.person("Оля"), await api.person("Stranger")];
    const id = await newGroup(owner);

    expect((await api.call("GET", "groups", owner)).body).toEqual([
      { id, name: "Сім’я", emoji: "🏠", role: "owner", memberCount: 1, faces: [], covers: [] },
    ]);
    expect((await api.call("GET", "groups", stranger)).body).toEqual([]);
  });

  it("answers 404 to someone outside, for a real and for a made-up group alike", async () => {
    const [owner, stranger] = [await api.person("A"), await api.person("B")];
    const id = await newGroup(owner);
    const requests = [
      ["GET", `groups/${id}`],
      ["PATCH", `groups/${id}`],
      ["DELETE", `groups/${id}`],
      ["DELETE", `groups/${id}/members/${owner.id}`],
      ["POST", `groups/${id}/transfer`],
      ["GET", `groups/${randomUUID()}`],
      ["GET", "groups/not-an-id"],
    ] as const;

    for (const [method, path] of requests) {
      const body = method === "GET" || method === "DELETE" ? undefined : { name: "x" };
      const response = await api.call(
        method,
        path,
        stranger,
        path.endsWith("transfer") ? { userId: stranger.id } : body,
      );
      expect(response.status, `${method} ${path}`).toBe(404);
      expect(response.body.code).toBe("NOT_FOUND");
    }
  });

  it("refuses bad names and extra fields", async () => {
    const owner = await api.person("A");
    for (const body of [
      { name: "  ", emoji: "x" },
      { name: "a".repeat(121), emoji: "x" },
      { name: "a\u0000", emoji: "x" },
      { name: "ok", emoji: "" },
      { name: "ok", emoji: "x", ownerId: randomUUID() },
    ]) {
      expect((await api.call("POST", "groups", owner, body)).status).toBe(400);
    }
  });

  it("stops at 30 groups, also when asked for many at once (FR-021)", async () => {
    const owner = await api.person("A");
    for (let number = 0; number < 28; number++) await newGroup(owner, `G${number}`);

    const statuses = await Promise.all(
      Array.from({ length: 4 }, () =>
        api.call("POST", "groups", owner, { name: "G", emoji: "x" }).then((r) => r.status),
      ),
    );

    expect(statuses.sort((a, b) => a - b)).toEqual([201, 201, 409, 409]);
  });

  it("is closed to a guest, who sees only the groups joined (US8)", async () => {
    const [owner, guest] = [await api.person("A"), await api.person("Guest", { guest: true })];
    const joined = await newGroup(owner);
    await newGroup(owner, "Інша");
    await join(joined, guest);

    expect((await api.call("POST", "groups", guest, { name: "x", emoji: "x" })).status).toBe(403);
    expect((await api.call("GET", "groups", guest)).body).toHaveLength(1);
    expect(await rolesIn(joined, guest)).toEqual({ A: "owner", Guest: "member" });
  });
});

describe("roles (FR-011)", () => {
  it("lets the owner and admins rename, and only the owner delete", async () => {
    const { id, owner, admin, member } = await staffed();
    const rename = (who: Person) => api.call("PATCH", `groups/${id}`, who, { name: "Нова" });

    expect((await rename(member)).status).toBe(403);
    expect((await rename(admin)).body).toMatchObject({ name: "Нова" });
    expect((await api.call("DELETE", `groups/${id}`, admin)).status).toBe(403);
    expect((await api.call("DELETE", `groups/${id}`, owner)).status).toBe(204);
    expect((await api.call("GET", `groups/${id}`, owner)).status).toBe(404);
  });

  it("lets only the owner change a role, effective on the next request", async () => {
    const { id, owner, admin, member } = await staffed();
    const promote = (who: Person, target: Person) =>
      api.call("PATCH", `groups/${id}/members/${target.id}`, who, { role: "admin" });

    expect((await promote(admin, member)).status).toBe(403);
    expect((await promote(owner, owner)).status).toBe(403);
    expect((await promote(owner, member)).status).toBe(200);
    expect((await api.call("PATCH", `groups/${id}`, member, { emoji: "🎄" })).status).toBe(200);
    expect(
      (await api.call("PATCH", `groups/${id}/members/${randomUUID()}`, owner, { role: "member" }))
        .status,
    ).toBe(404);
  });

  it("lets admins remove members but not the owner or another admin", async () => {
    const { id, owner, admin, other, member } = await staffed();
    const remove = (who: Person, target: Person) =>
      api.call("DELETE", `groups/${id}/members/${target.id}`, who);

    expect((await remove(admin, owner)).status).toBe(403);
    expect((await remove(admin, other)).status).toBe(403);
    expect((await remove(member, admin)).status).toBe(403);
    expect((await remove(admin, member)).status).toBe(204);
    expect((await api.call("GET", `groups/${id}`, member)).status).toBe(404);
  });

  it("makes the owner transfer before leaving", async () => {
    const { id, owner, member } = await staffed();
    const leave = () => api.call("DELETE", `groups/${id}/members/${owner.id}`, owner);
    const transfer = (who: Person, userId: string) =>
      api.call("POST", `groups/${id}/transfer`, who, { userId });

    expect((await leave()).body.code).toBe("OWNER_MUST_TRANSFER");
    expect((await transfer(member, member.id)).status).toBe(403);
    expect((await transfer(owner, randomUUID())).status).toBe(404);
    expect((await transfer(owner, member.id)).status).toBe(200);
    expect(await rolesIn(id, owner)).toMatchObject({ Owner: "admin", Member: "owner" });
    expect((await leave()).status).toBe(204);
  });

  it("never gives a guest a role above member (US8.4)", async () => {
    const [owner, guest] = [await api.person("A"), await api.person("G", { guest: true })];
    const id = await newGroup(owner);
    await join(id, guest);

    const promoted = await api.call("PATCH", `groups/${id}/members/${guest.id}`, owner, {
      role: "admin",
    });
    const given = await api.call("POST", `groups/${id}/transfer`, owner, { userId: guest.id });

    expect([promoted.status, given.status]).toEqual([403, 403]);
    expect(await rolesIn(id, owner)).toEqual({ A: "owner", G: "member" });
  });

  it("revokes the group's active invites when someone is removed, not when they leave", async () => {
    const { id, owner, member, admin } = await staffed();
    await api.sql`insert into group_invites (group_id, token_hash, expires_at, created_by)
      values (${id}, ${randomUUID()}, now() + interval '1 day', ${owner.id})`;
    const revoked = async () =>
      (await api.sql`select revoked_at from group_invites where group_id = ${id}`)[0]?.revoked_at;

    await api.call("DELETE", `groups/${id}/members/${member.id}`, member);
    expect(await revoked()).toBeNull();
    await api.call("DELETE", `groups/${id}/members/${admin.id}`, owner);
    expect(await revoked()).not.toBeNull();
  });
});

describe("people (US2.4)", () => {
  it("lists each connection once with the groups shared, and no one else", async () => {
    const [me, friend, stranger] = [
      await api.person("Me"),
      await api.person("Friend"),
      await api.person("Stranger"),
    ];
    const [first, second] = [await newGroup(me, "Перша"), await newGroup(me, "Друга")];
    const theirs = await newGroup(friend, "Чужа");
    await join(first, friend);
    await join(second, friend);
    await join(theirs, stranger);
    await api.call("PATCH", "me", friend, { birthday: { day: 3, month: 4 } });

    const { body } = await api.call("GET", "people", me);
    const people = body.map((each: unknown) => personSchema.parse(each));

    expect(people).toEqual([
      {
        userId: friend.id,
        displayName: "Friend",
        avatarUrl: null,
        isGuest: false,
        birthday: { day: 3, month: 4 },
        groups: [
          { id: first, name: "Перша", emoji: "🏠" },
          { id: second, name: "Друга", emoji: "🏠" },
        ],
      },
    ]);
  });
});

describe("what a group is shown with in the list (#22)", () => {
  const photo = (name: string) => `https://img.example.test/${name}.jpg`;
  const everyone = { visibility: "connections" };
  const shown = async (who: Person, groupId: string) => {
    const groups = groupSummarySchema.array().parse((await api.call("GET", "groups", who)).body);
    return groups.find((group) => group.id === groupId);
  };
  const faces = async (who: Person, groupId: string) =>
    (await shown(who, groupId))?.faces.map((face) => face.displayName);
  const covers = async (who: Person, groupId: string) =>
    (await shown(who, groupId))?.covers.map((url) => /([^/]+)\.jpg$/.exec(url)?.[1]);

  async function list(owner: Person, audience: object, ...photos: string[]) {
    const { status, body } = await api.call("POST", "wishlists", owner, { title: "L", audience });
    expect(status).toBe(201);
    const wishes: string[] = [];
    for (const name of photos) {
      const wish = { title: name, imageUrl: photo(name) };
      const made = await api.call("POST", `wishlists/${body.id}/items`, owner, wish);
      expect(made.status).toBe(201);
      wishes.push(made.body.id);
    }
    return { id: body.id as string, wishes };
  }

  it("has the faces of the first three others, and only of this group", async () => {
    const people = [];
    for (const name of ["A", "B", "C", "D", "E"]) people.push(await api.person(name));
    const [a, b, c, d, e] = people as [Person, Person, Person, Person, Person];
    const [big, small] = [await newGroup(a), await newGroup(a)];
    for (const who of [b, c, d]) await join(big, who);
    await join(small, e);

    expect(await faces(a, big)).toEqual(["B", "C", "D"]);
    expect(await faces(c, big)).toEqual(["A", "B", "D"]);
    expect(await faces(a, small)).toEqual(["E"]);
    expect((await shown(a, big))?.faces[0]).toEqual({
      userId: b.id,
      displayName: "B",
      avatarUrl: null,
    });
  });

  it("has the photos of the newest wishes of the others, not of the reader", async () => {
    const [reader, one, two] = [
      await api.person("R"),
      await api.person("1"),
      await api.person("2"),
    ];
    const id = await newGroup(reader);
    await join(id, one);
    await join(id, two);
    await list(reader, everyone, "own");
    const old = await list(one, everyone, "first", "second");
    await list(two, everyone, "third");
    const { wishes } = await list(one, everyone, "fourth");
    await api.call("POST", `wishlists/${old.id}/items`, one, { title: "no photo" });

    expect(await covers(reader, id)).toEqual(["fourth", "third", "second"]);
    expect(await covers(two, id)).toEqual(["fourth", "second", "first"]);

    await api.call("DELETE", `items/${wishes[0]}`, one);
    expect(await covers(reader, id)).toEqual(["third", "second", "first"]);
    await api.call("DELETE", `wishlists/${old.id}`, one);
    expect(await covers(reader, id)).toEqual(["third"]);
  });

  it("never has a photo from a list that is closed to the reader", async () => {
    const [owner, reader, guest] = [
      await api.person("O"),
      await api.person("R"),
      await api.person("G", { guest: true }),
    ];
    const [id, other] = [await newGroup(owner), await newGroup(owner)];
    await join(id, reader);
    await join(id, guest);
    const forReader = { visibility: "selected", people: [reader.id], groups: [] };
    const forOther = { visibility: "selected", people: [], groups: [other] };
    await list(owner, { visibility: "private" }, "private");
    await list(owner, forOther, "other");
    await list(owner, { visibility: "link" }, "link");
    const opened = await list(owner, forReader, "chosen");

    expect(await covers(reader, id)).toEqual(["chosen"]);
    expect(await covers(guest, id)).toEqual([]);

    await api.call("PATCH", `wishlists/${opened.id}`, owner, { audience: forOther });
    expect(await covers(reader, id)).toEqual([]);
  });

  it("does not change when somebody claims, buys or starts a pool", async () => {
    const [owner, reader, other] = [
      await api.person("O"),
      await api.person("R"),
      await api.person("X"),
    ];
    const id = await newGroup(owner);
    await join(id, reader);
    await join(id, other);
    const { wishes } = await list(owner, everyone, "a", "b", "c", "d");
    const before = await covers(reader, id);
    expect(before).toEqual(["d", "c", "b"]);

    const claim = { quantity: 1, showName: false };
    const [, b, c, d] = wishes;
    await api.call("PUT", `items/${d}/claim`, other, { ...claim, status: "reserved" });
    await api.call("PUT", `items/${c}/claim`, reader, { ...claim, status: "bought" });
    const pool = await api.call("POST", "pools", other, {
      itemId: b,
      groupId: id,
      target: { minor: 100, currency: "UAH" },
      people: [reader.id],
    });
    expect(pool.status).toBe(201);

    for (const who of [reader, other]) expect(await covers(who, id)).toEqual(before);
  });

  it("is read in as many queries for 30 groups as for one", async () => {
    const [reader, friend] = [await api.person("R"), await api.person("F")];
    const { wishes } = await list(friend, everyone, "a", "b");
    expect(wishes).toHaveLength(2);
    const queries = vi.spyOn(api.app.get(Database).db.$client, "unsafe");
    const count = async (groups: number) => {
      queries.mockClear();
      const { body } = await api.call("GET", "groups", reader);
      expect(body).toHaveLength(groups);
      for (const group of body) {
        expect([group.faces.length, group.covers.length]).toEqual([1, 2]);
      }
      return queries.mock.calls.length;
    };
    const more = async () => join(await newGroup(reader), friend);

    await more();
    const forOne = await count(1);
    for (let made = 1; made < 30; made += 1) await more();

    expect(forOne).toBeGreaterThan(2);
    expect(await count(30)).toBe(forOne);
    queries.mockRestore();
  });
});
