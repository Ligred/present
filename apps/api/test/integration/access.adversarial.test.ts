import { randomUUID } from "node:crypto";
import { createdInviteSchema, groupSummarySchema, personSchema } from "@present/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { Database } from "../../src/database/database.js";
import { RateLimiter } from "../../src/modules/access/rate-limiter.js";
import { startApi, type Person } from "./api-app.js";

let api: Awaited<ReturnType<typeof startApi>>;
// serverless instances each hold their own connection, so a race needs several
let racers: Database[] = [];

beforeAll(async () => {
  api = await startApi();
  racers = Array.from({ length: 8 }, () => new Database());
});

afterAll(async () => {
  await Promise.all(racers.map((each) => each.onModuleDestroy()));
  await api?.stop();
});

async function newGroup(owner: Person, name = "Сім’я") {
  const { status, body } = await api.call("POST", "groups", owner, { name, emoji: "🏠" });
  expect(status).toBe(201);
  return groupSummarySchema.parse(body).id;
}

/** Joins through a real invite, as a person would. */
async function joinByInvite(groupId: string, owner: Person, who: Person, name?: string) {
  const created = await api.call("POST", `groups/${groupId}/invites`, owner, {});
  const { token } = createdInviteSchema.parse(created.body);
  const joined = await api.call("POST", "invites/accept", who, { token, name });
  expect(joined.status).toBe(200);
}

const peopleOf = async (who: Person) => {
  const { status, body } = await api.call("GET", "people", who);
  expect(status).toBe(200);
  return body.map((each: unknown) => personSchema.parse(each));
};

const leave = (groupId: string, who: Person) =>
  api.call("DELETE", `groups/${groupId}/members/${who.id}`, who);

describe("rate limiter across instances (plan: Security)", () => {
  const at = Date.parse("2031-05-01T00:00:00Z");

  it("lets exactly the limit through when every instance calls at once, and counts all", async () => {
    const limiters = racers.map((each) => new RateLimiter(each));

    const results = await Promise.all(
      [...limiters, ...limiters, ...limiters].map((limiter) => limiter.hit("race", 5, 60_000, at)),
    );

    expect(results.filter(Boolean)).toHaveLength(5);
    const [stored] = await api.sql`select count from rate_limits where key = 'race'`;
    expect(stored?.count).toBe(24);
  });

  it("keeps two keys apart when they race each other", async () => {
    const calls = racers.flatMap((each) => {
      const limiter = new RateLimiter(each);
      return [
        limiter.hit("left", 3, 60_000, at).then((passed) => ({ key: "left", passed })),
        limiter.hit("right", 3, 60_000, at).then((passed) => ({ key: "right", passed })),
      ];
    });

    const results = await Promise.all(calls);

    for (const key of ["left", "right"]) {
      expect(results.filter((each) => each.key === key && each.passed)).toHaveLength(3);
    }
  });
});

describe("connections follow shared groups on every request", () => {
  it("keeps a connection through a second shared group and ends it with the last", async () => {
    const [me, friend] = [await api.person("Me"), await api.person("Friend")];
    const [first, second] = [await newGroup(me, "Перша"), await newGroup(me, "Друга")];
    await joinByInvite(first, me, friend);
    await joinByInvite(second, me, friend);

    expect((await leave(first, friend)).status).toBe(204);
    const [still] = await peopleOf(me);
    expect(still?.userId).toBe(friend.id);
    expect(still?.groups.map((group: { id: string }) => group.id)).toEqual([second]);

    expect((await leave(second, friend)).status).toBe(204);
    expect(await peopleOf(me)).toEqual([]);
    expect(await peopleOf(friend)).toEqual([]);
  });

  it("ends a connection when the owner removes someone", async () => {
    const [owner, member] = [await api.person("Owner"), await api.person("Member")];
    const id = await newGroup(owner);
    await joinByInvite(id, owner, member);
    expect(await peopleOf(member)).toHaveLength(1);

    expect((await api.call("DELETE", `groups/${id}/members/${member.id}`, owner)).status).toBe(204);

    expect(await peopleOf(owner)).toEqual([]);
    expect(await peopleOf(member)).toEqual([]);
    expect((await api.call("GET", `groups/${id}`, member)).status).toBe(404);
  });
});

describe("a guest with no group can only accept an invite (FR-013)", () => {
  it("is refused everything else, for real and made-up ids alike", async () => {
    const [owner, guest] = [await api.person("Owner"), await api.person("Guest", { guest: true })];
    const id = await newGroup(owner);
    const requests = [
      ["GET", "groups"],
      ["POST", "groups"],
      ["GET", "people"],
      ["GET", `groups/${id}`],
      ["PATCH", `groups/${id}`],
      ["GET", `groups/${id}/invites`],
      ["POST", `groups/${id}/invites`],
      ["GET", `groups/${randomUUID()}`],
      ["POST", `groups/${randomUUID()}/invites`],
    ] as const;

    for (const [method, path] of requests) {
      const body = method === "GET" ? undefined : { name: "x", emoji: "x" };
      expect((await api.call(method, path, guest, body)).status, `${method} ${path}`).toBe(403);
    }
    const unknown = await api.call("POST", "invites/accept", guest, { token: "nope", name: "G" });
    expect(unknown.body.code).toBe("INVITE_INVALID");
    expect((await api.call("GET", "groups", owner)).body).toHaveLength(1);
  });

  it("is closed again on the next request after removal from the last group", async () => {
    const [owner, guest] = [await api.person("Owner"), await api.person("", { guest: true })];
    const id = await newGroup(owner);
    await joinByInvite(id, owner, guest, "Гість");
    expect((await api.call("GET", "people", guest)).status).toBe(200);

    await api.call("DELETE", `groups/${id}/members/${guest.id}`, owner);

    // 403 now; 401 once such a guest is deleted (FR-014)
    for (const path of ["people", "groups", `groups/${id}`]) {
      expect([401, 403]).toContain((await api.call("GET", path, guest)).status);
    }
  });
});
