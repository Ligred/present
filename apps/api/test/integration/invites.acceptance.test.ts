import {
  createdInviteSchema,
  groupSchema,
  groupSummarySchema,
  inviteSchema,
  personSchema,
} from "@present/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { startApi, type Person } from "./api-app.js";

// T012 acceptance: any registered member invites (US2.2, FR-011); an invite works until it
// expires, reaches its use limit or is revoked (FR-006); accepting joins the group, and a
// member who accepts again stays as they are; GET /people lists exactly the people who share
// a group with the caller (US2.4).

let api: Awaited<ReturnType<typeof startApi>>;

beforeAll(async () => {
  api = await startApi();
});

afterAll(async () => {
  await api?.stop();
});

async function family(ownerName = "Ann", name = "Сім’я") {
  const owner = await api.person(ownerName);
  const { body } = await api.call("POST", "groups", owner, { name, emoji: "🏠" });
  return { id: groupSummarySchema.parse(body).id, owner };
}

const join = (groupId: string, who: Person, role = "member") =>
  api.sql`insert into group_members (group_id, user_id, role)
    values (${groupId}, ${who.id}, ${role})`;

async function invite(groupId: string, who: Person, options: object = {}) {
  const { status, body } = await api.call("POST", `groups/${groupId}/invites`, who, options);
  expect(status).toBe(201);
  return createdInviteSchema.parse(body);
}

const accept = (who: Person, token: string) => api.call("POST", "invites/accept", who, { token });

const preview = (token: string) => api.call("POST", "invites/preview", undefined, { token });

const uses = async (id: string) =>
  (await api.sql`select uses from group_invites where id = ${id}`)[0]?.uses;

const listed = async (groupId: string, who: Person) => {
  const { body } = await api.call("GET", `groups/${groupId}/invites`, who);
  return body.map((each: unknown) => inviteSchema.parse(each).id);
};

const daysUntil = (iso: string) => (Date.parse(iso) - Date.now()) / 86_400_000;

/** The people the API lists for someone, as [person, ids of the groups shared]. */
const peopleOf = async (who: Person) => {
  const { body } = await api.call("GET", "people", who);
  return body.map((each: unknown) => {
    const person = personSchema.parse(each);
    return [person.userId, person.groups.map((group) => group.id)];
  });
};

describe("creating", () => {
  it("is open to every registered member, owner, admin and member alike", async () => {
    const { id, owner } = await family();
    const [admin, member] = [await api.person("Bo"), await api.person("Cy")];
    await join(id, admin, "admin");
    await join(id, member);

    const created: string[] = [];
    for (const who of [owner, admin, member]) {
      const made = await invite(id, who);
      expect(made).toMatchObject({ createdBy: who.id, uses: 0, maxUses: null });
      created.push(made.id);
    }

    // whoever runs the group sees them all, a member their own (#22)
    for (const who of [owner, admin]) expect(await listed(id, who)).toEqual(created);
    expect(await listed(id, member)).toEqual([created[2]]);
  });

  it("takes the expiry and use limit asked for, within 1 to 30 days and 1 to 100 uses", async () => {
    const { id, owner } = await family();

    const short = await invite(id, owner, { expiresInDays: 1, maxUses: 1 });
    const long = await invite(id, owner, { expiresInDays: 30, maxUses: 100 });

    expect(daysUntil(short.expiresAt)).toBeGreaterThan(0.99);
    expect(daysUntil(short.expiresAt)).toBeLessThanOrEqual(1);
    expect(daysUntil(long.expiresAt)).toBeGreaterThan(29.99);
    expect(daysUntil(long.expiresAt)).toBeLessThanOrEqual(30);
    expect([short.maxUses, long.maxUses]).toEqual([1, 100]);
    const tooMany = await api.call("POST", `groups/${id}/invites`, owner, { maxUses: 101 });
    expect(tooMany.status).toBe(400);
  });
});

describe("expiry, use limit and revoking (FR-006)", () => {
  it("works until it expires, then neither accepts nor previews nor is listed", async () => {
    const { id, owner } = await family();
    const created = await invite(id, owner);
    expect((await accept(await api.person("Early"), created.token)).status).toBe(200);

    await api.sql`update group_invites set expires_at = now() - interval '1 second'
      where id = ${created.id}`;

    const late = await api.person("Late");
    expect((await accept(late, created.token)).body.code).toBe("INVITE_INVALID");
    expect((await preview(created.token)).body.code).toBe("INVITE_INVALID");
    expect(await listed(id, owner)).toEqual([]);
    expect((await api.call("GET", "groups", late)).body).toEqual([]);
  });

  it("lets in as many people as its limit, then refuses the next", async () => {
    const { id, owner } = await family();
    const created = await invite(id, owner, { maxUses: 2 });
    const [first, second, third] = [
      await api.person("First"),
      await api.person("Second"),
      await api.person("Third"),
    ];

    expect((await accept(first, created.token)).status).toBe(200);
    expect(await listed(id, owner)).toEqual([created.id]);
    expect((await accept(second, created.token)).status).toBe(200);
    const refused = await accept(third, created.token);

    expect(refused.status).toBe(404);
    expect(refused.body.code).toBe("INVITE_INVALID");
    expect(await uses(created.id)).toBe(2);
    expect(await listed(id, owner)).toEqual([]);
    expect((await api.call("GET", "groups", third)).body).toEqual([]);
  });

  it("keeps an invite without a limit working for everyone", async () => {
    const { id, owner } = await family();
    const created = await invite(id, owner);

    for (const name of ["First", "Second", "Third"]) {
      expect((await accept(await api.person(name), created.token)).status).toBe(200);
    }

    expect(await uses(created.id)).toBe(3);
    expect(await listed(id, owner)).toEqual([created.id]);
  });

  it("stops a revoked invite at once; revoking again changes nothing", async () => {
    const { id } = await family();
    const [admin, member] = [await api.person("Bo"), await api.person("Cy")];
    await join(id, admin, "admin");
    await join(id, member);
    const created = await invite(id, member);

    expect((await api.call("DELETE", `invites/${created.id}`, admin)).status).toBe(204);
    const [first] = await api.sql`select revoked_at from group_invites where id = ${created.id}`;
    expect((await api.call("DELETE", `invites/${created.id}`, admin)).status).toBe(204);
    const [second] = await api.sql`select revoked_at from group_invites where id = ${created.id}`;

    expect(second?.revoked_at).toEqual(first?.revoked_at);
    expect(await listed(id, member)).toEqual([]);
    expect((await preview(created.token)).body.code).toBe("INVITE_INVALID");
    const late = await accept(await api.person("Late"), created.token);
    expect(late.body.code).toBe("INVITE_INVALID");
    expect(await uses(created.id)).toBe(0);
  });

  it("refuses a guest member who tries to revoke, even an invite of the owner", async () => {
    const { id, owner } = await family();
    const created = await invite(id, owner);
    const guest = await api.person("Gus", { guest: true });
    await join(id, guest);

    expect((await api.call("DELETE", `invites/${created.id}`, guest)).status).toBe(403);
    expect(await listed(id, owner)).toEqual([created.id]);
  });

  it("stops working when its group is deleted", async () => {
    const { id, owner } = await family();
    const created = await invite(id, owner);

    await api.call("DELETE", `groups/${id}`, owner);

    expect((await preview(created.token)).body.code).toBe("INVITE_INVALID");
    const late = await accept(await api.person("Late"), created.token);
    expect(late.body.code).toBe("INVITE_INVALID");
  });
});

describe("accepting (US2.2)", () => {
  it("makes the newcomer a member whom everyone in the group sees", async () => {
    const { id, owner } = await family("Ann", "Друзі");
    const [bo, cy] = [await api.person("Bo"), await api.person("Cy")];
    await join(id, bo);

    const joined = await accept(cy, (await invite(id, bo)).token);

    expect(joined.status).toBe(200);
    expect(groupSummarySchema.parse(joined.body)).toEqual({
      id,
      name: "Друзі",
      emoji: "🏠",
      role: "member",
      memberCount: 3,
      faces: [
        { userId: owner.id, displayName: "Ann", avatarUrl: null },
        { userId: bo.id, displayName: "Bo", avatarUrl: null },
      ],
      covers: [],
    });
    const group = groupSchema.parse((await api.call("GET", `groups/${id}`, owner)).body);
    expect(group.members.map((member) => [member.displayName, member.role])).toEqual([
      ["Ann", "owner"],
      ["Bo", "member"],
      ["Cy", "member"],
    ]);
    expect(await peopleOf(cy)).toEqual([
      [owner.id, [id]],
      [bo.id, [id]],
    ]);
  });

  it("lets someone already in the group open it again without using a place", async () => {
    const { id, owner } = await family();
    const created = await invite(id, owner, { maxUses: 1 });
    const newcomer = await api.person("New");

    const own = await accept(owner, created.token);
    expect(own.body).toMatchObject({ id, role: "owner", memberCount: 1 });
    expect(await uses(created.id)).toBe(0);

    const first = await accept(newcomer, created.token);
    const again = await accept(newcomer, created.token);

    expect(first.status).toBe(200);
    expect(again.body).toEqual(first.body);
    expect(await uses(created.id)).toBe(1);
  });

  it("refuses someone who already holds 30 groups, using no place (FR-021)", async () => {
    const { id, owner } = await family();
    const created = await invite(id, owner);
    const busy = await api.person("Busy");
    await api.sql`with made as (
        insert into groups (name, emoji) select 'G', 'x' from generate_series(1, 30) returning id)
      insert into group_members (group_id, user_id, role)
      select id, ${busy.id}, 'owner' from made`;

    const refused = await accept(busy, created.token);

    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe("GROUP_LIMIT");
    expect(await uses(created.id)).toBe(0);
    expect(await api.call("GET", `groups/${id}`, busy)).toMatchObject({ status: 404 });
  });
});

describe("people (US2.4)", () => {
  it("lists exactly those sharing a group with the caller, each once, never the caller", async () => {
    const { id: first, owner: ann } = await family("Ann", "Перша");
    const second = groupSummarySchema.parse(
      (await api.call("POST", "groups", ann, { name: "Друга", emoji: "🎄" })).body,
    ).id;
    const { id: theirs, owner: bo } = await family("Bo", "Чужа");
    const [cy, dee] = [await api.person("Cy"), await api.person("Dee")];
    const eve = await api.person("Eve");
    await accept(bo, (await invite(first, ann)).token);
    await accept(bo, (await invite(second, ann)).token);
    await accept(cy, (await invite(second, ann)).token);
    await accept(dee, (await invite(theirs, bo)).token);

    expect(await peopleOf(ann)).toEqual([
      [bo.id, [first, second]],
      [cy.id, [second]],
    ]);
    expect(await peopleOf(bo)).toEqual([
      [ann.id, [first, second]],
      [cy.id, [second]],
      [dee.id, [theirs]],
    ]);
    expect(await peopleOf(dee)).toEqual([[bo.id, [theirs]]]);
    expect(await peopleOf(eve)).toEqual([]);
  });

  it("marks guests, and drops someone removed or whose account is deleted", async () => {
    const { id, owner } = await family();
    const guest = await api.person("Gus", { guest: true });
    const [bo, cy] = [await api.person("Bo"), await api.person("Cy")];
    for (const who of [guest, bo, cy]) await accept(who, (await invite(id, owner)).token);

    const { body } = await api.call("GET", "people", owner);
    const guests = body.map((each: unknown) => personSchema.parse(each).isGuest);
    expect(guests).toEqual([false, false, true]);

    await api.call("DELETE", `groups/${id}/members/${guest.id}`, owner);
    await api.sql`update profiles set deleted_at = now(), display_name = null, avatar_url = null,
      birth_day = null, birth_month = null, last_seen_at = null where id = ${bo.id}`;

    expect(await peopleOf(owner)).toEqual([[cy.id, [id]]]);
  });
});
