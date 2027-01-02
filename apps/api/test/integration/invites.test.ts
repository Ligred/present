import { createHash, randomUUID } from "node:crypto";
import { createdInviteSchema, groupSummarySchema, inviteSchema } from "@present/contracts";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { startApi, type Person } from "./api-app.js";

let api: Awaited<ReturnType<typeof startApi>>;

beforeAll(async () => {
  api = await startApi();
});

afterAll(async () => {
  await api?.stop();
});

async function family(name = "Сім’я") {
  const owner = await api.person("Owner");
  const { body } = await api.call("POST", "groups", owner, { name, emoji: "🏠" });
  return { id: groupSummarySchema.parse(body).id, owner };
}

async function invite(groupId: string, who: Person, options: object = {}) {
  const { status, body } = await api.call("POST", `groups/${groupId}/invites`, who, options);
  expect(status).toBe(201);
  return createdInviteSchema.parse(body);
}

const accept = (who: Person, token: string, name?: string) =>
  api.call("POST", "invites/accept", who, { token, ...(name !== undefined && { name }) });

const uses = async (id: string) =>
  (await api.sql`select uses from group_invites where id = ${id}`)[0]?.uses;

describe("creating invites (FR-006)", () => {
  it("returns a long random token once and stores only its hash", async () => {
    const { id, owner } = await family();
    const [first, second] = [await invite(id, owner), await invite(id, owner)];

    // 128 bits need at least 22 base64url characters
    expect(first.token).toMatch(/^[\w-]{43}$/);
    expect(second.token).not.toBe(first.token);
    const stored = await api.sql`select * from group_invites where id = ${first.id}`;
    expect(JSON.stringify(stored)).not.toContain(first.token);
    expect(stored[0]?.token_hash).toBe(createHash("sha256").update(first.token).digest("hex"));
    const days = (Date.parse(first.expiresAt) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.99);
    expect(days).toBeLessThanOrEqual(7);
  });

  it("is open to any registered member, and closed to guests and outsiders", async () => {
    const { id, owner } = await family();
    const member = await api.person("Member");
    const guest = await api.person("Guest", { guest: true });
    const stranger = await api.person("Stranger");
    await accept(member, (await invite(id, owner)).token);
    await accept(guest, (await invite(id, owner)).token);
    const path = `groups/${id}/invites`;

    expect((await api.call("POST", path, member, {})).status).toBe(201);
    expect((await api.call("POST", path, guest, {})).status).toBe(403);
    expect((await api.call("GET", path, guest)).status).toBe(403);
    expect((await api.call("POST", path, stranger, {})).status).toBe(404);
    expect((await api.call("GET", path, stranger)).status).toBe(404);
    for (const body of [{ expiresInDays: 0 }, { expiresInDays: 31 }, { maxUses: 0 }, { x: 1 }]) {
      expect((await api.call("POST", path, owner, body)).status).toBe(400);
    }
  });

  it("lists the usable invites without their tokens", async () => {
    const { id, owner } = await family();
    const live = await invite(id, owner, { maxUses: 5 });
    const used = await invite(id, owner, { maxUses: 1 });
    const expired = await invite(id, owner);
    await accept(await api.person("A"), used.token);
    await api.sql`update group_invites set expires_at = now() - interval '1 second'
      where id = ${expired.id}`;

    const { body } = await api.call("GET", `groups/${id}/invites`, owner);

    expect(body.map((each: unknown) => inviteSchema.parse(each).id)).toEqual([live.id]);
  });
});

describe("whose invites somebody sees (FR-011)", () => {
  it("shows a member their own, and whoever runs the group all of them with their makers", async () => {
    const { id, owner } = await family();
    const [member, admin] = [await api.person("Member"), await api.person("Admin")];
    for (const who of [member, admin]) await accept(who, (await invite(id, owner)).token);
    await api.call("PATCH", `groups/${id}/members/${admin.id}`, owner, { role: "admin" });
    await api.sql`update group_invites set revoked_at = now() where group_id = ${id}`;
    for (const who of [owner, member, admin]) await invite(id, who);
    const makers = async (who: Person) => {
      const { status, body } = await api.call("GET", `groups/${id}/invites`, who);
      expect(status).toBe(200);
      return inviteSchema
        .array()
        .parse(body)
        .map((each) => each.createdBy);
    };

    expect(await makers(member)).toEqual([member.id]);
    for (const who of [owner, admin]) {
      expect(await makers(who)).toEqual([owner.id, member.id, admin.id]);
    }

    // and from the next request on when the role is gone
    await api.call("PATCH", `groups/${id}/members/${admin.id}`, owner, { role: "member" });
    expect(await makers(admin)).toEqual([admin.id]);
  });
});

describe("accepting (US2.2)", () => {
  it("joins as a member and counts the use once", async () => {
    const { id, owner } = await family();
    const created = await invite(id, owner);
    const newcomer = await api.person("New");

    const first = await accept(newcomer, created.token);
    const again = await accept(newcomer, created.token);

    expect(first.status).toBe(200);
    expect(first.body).toMatchObject({ id, role: "member", memberCount: 2 });
    expect(again.body).toEqual(first.body);
    expect(await uses(created.id)).toBe(1);
  });

  it.each([
    ["expired", "expires_at = now() - interval '1 second'"],
    ["revoked", "revoked_at = now()"],
    ["used up", "max_uses = 1, uses = 1"],
  ])("refuses an %s invite like one that never existed", async (_name, change) => {
    const { id, owner } = await family();
    const created = await invite(id, owner);
    await api.sql.unsafe(`update group_invites set ${change} where id = '${created.id}'`);
    const newcomer = await api.person("New");

    const refused = await accept(newcomer, created.token);
    const unknown = await accept(newcomer, "no-such-token");

    expect(refused.status).toBe(404);
    expect(refused.body).toEqual(unknown.body);
    expect(refused.body.code).toBe("INVITE_INVALID");
    expect((await api.call("GET", "groups", newcomer)).body).toEqual([]);
  });

  it("never passes the use limit, also when many arrive at once", async () => {
    const { id, owner } = await family();
    const created = await invite(id, owner, { maxUses: 2 });
    const people = [];
    for (let number = 0; number < 5; number++) people.push(await api.person(`P${number}`));

    const results = await Promise.all(people.map((each) => accept(each, created.token)));

    expect(results.filter(({ status }) => status === 200)).toHaveLength(2);
    expect(await uses(created.id)).toBe(2);
  });

  it("stops at 100 members (FR-021)", async () => {
    const { id, owner } = await family();
    await api.sql`with added as (
        insert into profiles (id, display_name, locale)
        select gen_random_uuid(), 'x', 'uk' from generate_series(1, 99) returning id)
      insert into group_members (group_id, user_id, role)
      select ${id}, id, 'member' from added`;

    const refused = await accept(await api.person("Late"), (await invite(id, owner)).token);

    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe("GROUP_FULL");
  });

  it("lets a guest without a group in under the name they type", async () => {
    const { id, owner } = await family();
    const created = await invite(id, owner);
    const guest = await api.person("", { guest: true });
    expect((await api.call("GET", "groups", guest)).status).toBe(403);

    expect((await accept(guest, created.token)).status).toBe(400);
    expect(await uses(created.id)).toBe(0);
    expect((await accept(guest, created.token, " Гість\u202e ")).status).toBe(200);

    expect((await api.call("GET", "me", guest)).body).toMatchObject({
      displayName: "Гість",
      isGuest: true,
    });
  });

  it("keeps the name of a registered person", async () => {
    const { id, owner } = await family();
    const newcomer = await api.person("Real name");

    await accept(newcomer, (await invite(id, owner)).token, "Other");

    expect((await api.call("GET", "me", newcomer)).body.displayName).toBe("Real name");
  });

  it("limits how often one person may try", async () => {
    const someone = await api.person("Guesser");
    const statuses = [];
    for (let attempt = 0; attempt < 21; attempt++) {
      statuses.push((await accept(someone, randomUUID())).status);
    }

    expect(statuses.filter((status) => status === 404)).toHaveLength(20);
    expect(statuses.at(-1)).toBe(429);
  });
});

describe("preview and revoking", () => {
  const preview = (token: string, who?: Person) =>
    api.call("POST", "invites/preview", who, { token });

  it("shows a stranger the group's name and who invites, and no more, with a limit", async () => {
    const { id, owner } = await family("Друзі");
    const { token } = await invite(id, owner);
    const seen = { groupName: "Друзі", inviter: { displayName: "Owner", avatarUrl: null } };

    expect((await preview(token)).body).toEqual(seen);
    expect((await preview(token, await api.person("Stranger"))).body).toEqual(seen);
    // also one who is in no group yet
    expect((await preview(token, await api.person("", { guest: true }))).body).toEqual(seen);
    expect((await preview("nope")).body.code).toBe("INVITE_INVALID");
    for (let attempt = 0; attempt < 26; attempt++) await preview("nope");
    expect((await preview(token)).status).toBe(429);
  });

  it("tells a member which group it is, by a link that still works", async () => {
    await api.sql`delete from rate_limits`;
    const { id, owner } = await family("Друзі");
    const member = await api.person("Member");
    const [link, once] = [await invite(id, owner), await invite(id, owner, { maxUses: 1 })];
    await accept(member, once.token);

    for (const who of [member, owner]) {
      expect((await preview(link.token, who)).body).toMatchObject({ groupId: id });
    }
    const dead = await preview(once.token, member);
    expect(dead.status).toBe(404);
    expect(dead.body).toEqual((await preview("nope")).body);
  });

  it("tells a former member no more than a stranger", async () => {
    const { id, owner } = await family("Друзі");
    const [leaver, removed] = [await api.person("Leaver"), await api.person("Removed")];
    const first = await invite(id, owner);
    for (const who of [leaver, removed]) await accept(who, first.token);
    await api.call("DELETE", `groups/${id}/members/${leaver.id}`, leaver);
    await api.call("DELETE", `groups/${id}/members/${removed.id}`, owner);

    // removing somebody ends the links that were there
    const { token } = await invite(id, owner);
    const stranger = await preview(token);
    expect(stranger.status).toBe(200);
    for (const who of [leaver, removed]) {
      expect((await preview(token, who)).body).toEqual(stranger.body);
    }
  });

  it("names no inviter who has left the group or deleted the account", async () => {
    const { id, owner } = await family("Друзі");
    const [leaver, deleted] = [await api.person("Leaver"), await api.person("Deleted")];
    const links = [];
    for (const who of [leaver, deleted]) {
      await accept(who, (await invite(id, owner)).token);
      links.push(await invite(id, who));
    }
    await api.call("DELETE", `groups/${id}/members/${leaver.id}`, leaver);
    expect((await api.call("DELETE", "me", deleted)).status).toBe(204);

    for (const { id: inviteId, token } of links) {
      // leaving ends the links; one that had outlived it would still name nobody
      expect((await preview(token)).body.code).toBe("INVITE_INVALID");
      await api.sql`update group_invites set revoked_at = null where id = ${inviteId}`;
      expect((await preview(token)).body).toEqual({ groupName: "Друзі", inviter: null });
    }
  });

  it("lets the creator or an admin revoke, and no other member", async () => {
    const { id, owner } = await family();
    const [creator, other] = [await api.person("Creator"), await api.person("Other")];
    await accept(creator, (await invite(id, owner)).token);
    await accept(other, (await invite(id, owner)).token);
    const [first, second] = [await invite(id, creator), await invite(id, creator)];
    const revoke = (who: Person, inviteId: string) =>
      api.call("DELETE", `invites/${inviteId}`, who);

    expect((await revoke(other, first.id)).status).toBe(403);
    expect((await revoke(await api.person("S"), first.id)).status).toBe(404);
    expect((await revoke(creator, first.id)).status).toBe(204);
    expect((await revoke(owner, second.id)).status).toBe(204);
    expect((await accept(await api.person("Late"), first.token)).status).toBe(404);
  });
});

describe("phase 2 follow-ups", () => {
  it("revokes the invites a leaver created, and no one else's", async () => {
    const { id, owner } = await family();
    const leaver = await api.person("Leaver");
    await accept(leaver, (await invite(id, owner)).token);
    const [theirs, mine] = [await invite(id, leaver), await invite(id, owner)];

    await api.call("DELETE", `groups/${id}/members/${leaver.id}`, leaver);

    const late = await api.person("Late");
    expect((await accept(late, theirs.token)).status).toBe(404);
    expect((await accept(late, mine.token)).status).toBe(200);
  });

  it("leaves a guest unnamed and outside when the join fails", async () => {
    const { id, owner } = await family();
    const created = await invite(id, owner);
    const guest = await api.person("", { guest: true });
    await api.sql`with added as (
        insert into profiles (id, display_name, locale)
        select gen_random_uuid(), 'x', 'uk' from generate_series(1, 99) returning id)
      insert into group_members (group_id, user_id, role)
      select ${id}, id, 'member' from added`;

    expect((await accept(guest, created.token, "Гість")).status).toBe(409);
    const [row] = await api.sql`select display_name from profiles where id = ${guest.id}`;
    expect(row?.display_name).toBe("");
  });
});
