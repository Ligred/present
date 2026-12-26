import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import {
  itemSchema,
  ownWishlistSummarySchema,
  sharedWishlistSchema,
  shareTokenSchema,
  wishlistSchema,
} from "@present/contracts";
import {
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  SignJWT,
  type CryptoKey,
  type JWTVerifyGetKey,
} from "jose";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { AppModule } from "../../src/app.module.js";
import { AuthAdmin } from "../../src/modules/account/auth-admin.js";
import { TOKEN_KEYS } from "../../src/modules/auth/token-verifier.js";
import { startApi, type Person } from "./api-app.js";

// cspell:ignore datname

let api: Awaited<ReturnType<typeof startApi>>;
let signingKey: CryptoKey;
// an instance has one connection, so only calls to different instances can really race
const instances: { app: INestApplication; url: string }[] = [];

/** One more server on the same database; it also accepts tokens signed by this file. */
async function anotherInstance() {
  const theirs = api.app.get<JWTVerifyGetKey>(TOKEN_KEYS);
  const pair = await generateKeyPair("ES256");
  signingKey ??= pair.privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: "k2", alg: "ES256" };
  const mine = createLocalJWKSet({ keys: [jwk] });
  const keys: JWTVerifyGetKey = (header, token) =>
    header?.kid === "k2" ? mine(header, token) : theirs(header, token);
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(TOKEN_KEYS)
    .useValue(keys)
    .overrideProvider(AuthAdmin)
    .useValue(api.auth)
    .compile();
  const app: INestApplication = module.createNestApplication({ logger: false });
  app.setGlobalPrefix("api");
  await app.listen(0, "127.0.0.1");
  instances.push({ app, url: await app.getUrl() });
}

beforeAll(async () => {
  api = await startApi();
  instances.push({ app: api.app, url: await api.app.getUrl() });
  for (let more = 0; more < 2; more += 1) await anotherInstance();
}, 60_000);

afterAll(async () => {
  for (const { app } of instances.slice(1)) await app.close();
  await api?.stop();
});

const onlyMe = { visibility: "private" };
const everyone = { visibility: "connections" };
const byLink = { visibility: "link" };
const chosen = (people: Person[], groups: string[] = []) => ({
  visibility: "selected",
  people: people.map((person) => person.id),
  groups,
});

/** A request as it is on the wire, to one of the instances. */
async function raw(
  path: string,
  { on = 0, ...init }: { on?: number; method?: string; headers?: HeadersInit; body?: string } = {},
) {
  const response = await fetch(`${instances[on]?.url}/api/${path}`, init);
  const headers = Object.fromEntries(response.headers);
  delete headers.date;
  return { status: response.status, headers, text: await response.text() };
}

const send = (on: number, method: string, path: string, who?: Person, body?: unknown) =>
  raw(path, {
    on,
    method,
    headers: {
      "content-type": "application/json",
      ...(who && { authorization: `Bearer ${who.token}` }),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });

/** A call to one instance, to be started later; it ends with its status. */
const calling = (on: number, method: string, path: string, who?: Person, body?: unknown) => () =>
  send(on, method, path, who, body).then((answer) => answer.status);

const statusOf = async (method: string, path: string, who?: Person, body?: unknown) =>
  (await send(0, method, path, who, body)).status;

const join = (groupId: string, { id }: Person) => api.sql`
  insert into group_members (group_id, user_id, role) values (${groupId}, ${id}, 'member')`;

async function group(owner: Person, ...members: Person[]) {
  const { body } = await api.call("POST", "groups", owner, { name: "Сім’я", emoji: "🏠" });
  for (const member of members) await join(body.id, member);
  return body.id as string;
}

async function list(owner: Person, audience: object = everyone) {
  const { status, body } = await api.call("POST", "wishlists", owner, { title: "L", audience });
  expect(status).toBe(201);
  return wishlistSchema.parse(body).id;
}

/** A private list with an id the test picks, to decide how two lists sort. */
async function listWithId(owner: Person, id: string, visibility = "private") {
  await api.sql`insert into wishlists (id, owner_id, title, visibility)
    values (${id}, ${owner.id}, 'L', ${visibility})`;
  return id;
}

async function item(owner: Person, listId: string, title = "i") {
  const { status, body } = await api.call("POST", `wishlists/${listId}/items`, owner, { title });
  expect(status).toBe(201);
  return itemSchema.parse(body).id;
}

const get = async (who: Person, listId: string) =>
  wishlistSchema.parse((await api.call("GET", `wishlists/${listId}`, who)).body);
const titles = async (who: Person, listId: string) =>
  (await get(who, listId)).items.map((each) => each.title);
const linkOf = async (owner: Person, listId: string) =>
  shareTokenSchema.parse((await api.call("GET", `wishlists/${listId}/share-link`, owner)).body)
    .token;
const open = (token: string, who?: Person) => api.call("POST", "shared", who, { token });

type Sql = typeof api.sql;
type Holder = Parameters<Parameters<Sql["begin"]>[1]>[0];

/**
 * Holds what `hold` locks and starts each call once the one before waits for a lock, so the
 * calls queue in this order. A `through` call must get past instead, and is waited for.
 */
async function whileHeld(
  hold: (tx: Holder) => Promise<unknown>,
  calls: (() => Promise<number>)[],
  through?: () => Promise<number>,
) {
  const started: Promise<number>[] = [];
  let passed: number | undefined;
  await api.sql.begin(async (tx) => {
    await hold(tx);
    for (const call of calls) {
      started.push(call());
      for (let tries = 0; ; tries += 1) {
        // the activity view is a snapshot that a transaction keeps unless told otherwise
        await tx`select pg_stat_clear_snapshot()`;
        const [row] = await tx`select count(*)::int as n from pg_stat_activity
          where datname = current_database() and wait_event_type = 'Lock'`;
        if (row?.n === started.length) break;
        if (tries > 200) throw new Error(`call ${started.length} never waited for a lock`);
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    }
    passed = await through?.();
  });
  return { ended: await Promise.all(started), passed };
}

const holdList = (listId: string) => (tx: Holder) =>
  tx`select 1 from wishlists where id = ${listId} for update`;
const holdPerson =
  ({ id }: Person) =>
  (tx: Holder) =>
    tx`select pg_advisory_xact_lock(hashtextextended(${id}, 0))`;

const grantsOf = async (who: Person) =>
  (await api.sql`select wishlist_id from link_grants where user_id = ${who.id}`).map(
    (row) => row.wishlist_id as string,
  );
const activeLists = async (who: Person) =>
  (await api.sql`select id from wishlists where owner_id = ${who.id} and removed_at is null`)
    .length;

const base64url = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");

async function signed(id: string, { guest = false, expires = "1h" } = {}) {
  return new SignJWT({ is_anonymous: guest, user_metadata: { name: "P" } })
    .setProtectedHeader({ alg: "ES256", kid: "k2" })
    .setSubject(id)
    .setIssuer("http://auth.test/auth/v1")
    .setAudience("authenticated")
    .setExpirationTime(expires)
    .sign(signingKey);
}

describe("what exists but cannot be read", () => {
  it("answers exactly like what never existed, byte for byte", async () => {
    const [owner, stranger] = [await api.person("Owner"), await api.person("Stranger")];
    const hidden = await list(owner);
    const hiddenItem = await item(owner, hidden);
    const removed = await list(stranger);
    const removedItem = await item(stranger, removed);
    await api.call("DELETE", `wishlists/${removed}`, stranger);
    const kept = await list(stranger);
    const deletedItem = await item(stranger, kept);
    await api.call("DELETE", `items/${deletedItem}`, stranger);

    const lists = [randomUUID(), hidden, removed, "not-an-id", "%00", `${hidden}%20`];
    const items = [randomUUID(), hiddenItem, removedItem, deletedItem, hidden, "1"];
    const routes: [string, (id: string) => string, string[], object?][] = [
      ["GET", (id) => `wishlists/${id}`, lists],
      ["PATCH", (id) => `wishlists/${id}`, lists, { title: "x" }],
      ["PATCH", (id) => `wishlists/${id}`, lists, { audience: chosen([owner]) }],
      ["DELETE", (id) => `wishlists/${id}`, lists],
      ["POST", (id) => `wishlists/${id}/items`, lists, { title: "x" }],
      ["PUT", (id) => `wishlists/${id}/item-order`, lists, { itemIds: [hiddenItem] }],
      ["GET", (id) => `wishlists/${id}/share-link`, lists],
      ["POST", (id) => `wishlists/${id}/share-link/reset`, lists],
      ["PATCH", (id) => `items/${id}`, items, { title: "x" }],
      ["PATCH", (id) => `items/${id}`, items, { wishlistId: kept }],
      ["DELETE", (id) => `items/${id}`, items],
    ];
    for (const [method, path, ids, body] of routes) {
      const [missing = "", ...others] = ids;
      const nothing = await send(0, method, path(missing), stranger, body);
      expect(nothing.status).toBe(404);
      for (const id of others) {
        expect(await send(0, method, path(id), stranger, body), `${method} ${path(id)}`).toEqual(
          nothing,
        );
      }
    }
    expect(await titles(owner, hidden)).toEqual(["i"]);
  });

  it("does not tell whether an item is in a hidden list when a move names a readable one", async () => {
    const [owner, reader] = [await api.person("Owner"), await api.person("Reader")];
    await group(owner, reader);
    // lists are locked in the order of their ids, so both orders are asked
    const readable = await listWithId(owner, "88888888-0000-4000-8000-000000000001", "connections");
    for (const id of [
      "11111111-0000-4000-8000-000000000001",
      "ffffffff-0000-4000-8000-000000000001",
    ]) {
      const itemId = await item(owner, await listWithId(owner, id));
      const move = { wishlistId: readable };
      const nothing = await send(0, "PATCH", `items/${randomUUID()}`, reader, move);
      expect(nothing.status).toBe(404);
      expect(await send(0, "PATCH", `items/${itemId}`, reader, move)).toEqual(nothing);
    }
  });

  it("gives the same overview for a stranger, a deleted person and nobody at all", async () => {
    const [me, stranger, gone] = [
      await api.person("Me"),
      await api.person("Stranger"),
      await api.person("Gone"),
    ];
    await group(me, gone);
    await list(stranger);
    await list(gone);
    await api.call("DELETE", "me", gone);
    const nobody = await send(0, "GET", `people/${randomUUID()}/wishlists`, me);
    expect([nobody.status, nobody.text]).toEqual([200, "[]"]);
    for (const { id } of [stranger, gone]) {
      expect(await send(0, "GET", `people/${id}/wishlists`, me)).toEqual(nobody);
    }
  });

  it("gives one answer for every token that opens nothing", async () => {
    const [owner, reader] = [await api.person("Owner"), await api.person("Reader")];
    const id = await list(owner, byLink);
    const old = await linkOf(owner, id);
    await api.call("POST", `wishlists/${id}/share-link/reset`, owner);
    const token = await linkOf(owner, id);
    const closed = await list(owner, byLink);
    const ended = await linkOf(owner, closed);
    await api.call("DELETE", `wishlists/${closed}`, owner);
    const [row] = await api.sql`select share_token_hash as hash, share_token_encrypted as sealed
      from wishlists where id = ${id}`;
    const dead = [
      old,
      ended,
      row?.hash,
      row?.sealed,
      id,
      `${token} `,
      ` ${token}`,
      `${token}\n`,
      `${token}\u0000`,
      `${token}=`,
      token.toLowerCase(),
      token.slice(0, -1),
      "\u0000",
      "\ud800",
      "' or true --",
      "🎁".repeat(100),
    ];
    for (const who of [undefined, reader]) {
      const nothing = await send(0, "POST", "shared", who, { token: "never-issued" });
      expect([nothing.status, JSON.parse(nothing.text).code]).toEqual([404, "LINK_INVALID"]);
      for (const wrong of dead) {
        const answer = await send(0, "POST", "shared", who, { token: wrong });
        expect(answer, JSON.stringify(wrong)).toEqual(nothing);
      }
    }
    for (const body of [
      {},
      { token: "" },
      { token: "x".repeat(201) },
      { token: null },
      { token: [token] },
      { token: { toString: token } },
      { token, id },
      [token],
      null,
    ]) {
      expect([body, await statusOf("POST", "shared", undefined, body)]).toEqual([body, 400]);
    }
    expect(await grantsOf(reader)).toEqual([]);
    expect(await statusOf("POST", "shared", undefined, { token })).toBe(200);
  });

  it("takes a share token from the body only", async () => {
    const owner = await api.person("Owner");
    const token = await linkOf(owner, await list(owner, byLink));
    expect((await raw(`shared?token=${token}`, { method: "POST" })).status).toBe(400);
    for (const path of [`shared/${token}`, `shared?token=${token}`]) {
      expect((await raw(path)).status).toBe(404);
    }
  });
});

describe("no answer may be stored", () => {
  it("says so on success, on every refusal and before the body is read", async () => {
    const [owner, reader] = [await api.person("Owner"), await api.person("Reader")];
    await group(owner, reader);
    const id = await list(owner, byLink);
    const token = await linkOf(owner, id);
    await open(token, reader);
    const itemId = await item(owner, id);
    const json = { "content-type": "application/json" };
    const answers = [
      await send(0, "GET", "wishlists", owner),
      await send(0, "POST", "wishlists", owner, { title: "L", audience: onlyMe }),
      await send(0, "GET", `wishlists/${id}`, reader),
      await send(0, "GET", `wishlists/${id}/share-link`, owner),
      await send(0, "GET", `people/${owner.id}/wishlists`, reader),
      await send(0, "PATCH", `items/${itemId}`, owner, { title: "x" }),
      await send(0, "PUT", `wishlists/${id}/item-order`, owner, { itemIds: [itemId] }),
      await send(0, "POST", "shared", undefined, { token }),
      await send(0, "POST", "shared", reader, { token }),
      await send(0, "POST", "shared", undefined, { token: "x" }),
      await send(0, "PATCH", `wishlists/${id}`, reader, { title: "x" }),
      await send(0, "GET", `wishlists/${randomUUID()}`, reader),
      await send(0, "PUT", `wishlists/${id}/item-order`, owner, { itemIds: [] }),
      await send(0, "GET", `wishlists/${id}`),
      await send(0, "DELETE", `items/${itemId}`, owner),
      await raw("shared", { method: "POST", headers: json, body: '{"token":' }),
      await raw("shared", { method: "POST", headers: json, body: `"${"x".repeat(200_000)}"` }),
      await raw("shared", { method: "POST", headers: { "content-type": "text/plain" }, body: "x" }),
      await raw("wishlists/%E0%A4%A", { headers: { authorization: `Bearer ${owner.token}` } }),
    ];
    for (const { status, headers, text } of answers) {
      expect([status, headers["cache-control"]]).toEqual([status, "no-store"]);
      expect(status, text).toBeLessThan(500);
    }
    expect(new Set(answers.map(({ status }) => status))).toEqual(
      new Set([200, 201, 204, 400, 401, 403, 404, 409, 413]),
    );
  });
});

describe("the optional session of a share link", () => {
  it("refuses every session that is sent and is not valid, and records nothing", async () => {
    const [owner, reader, gone] = [
      await api.person("Owner"),
      await api.person("Reader"),
      await api.person("Gone"),
    ];
    const id = await list(owner, byLink);
    const body = JSON.stringify({ token: await linkOf(owner, id) });
    await api.call("DELETE", "me", gone);
    const [header, claims = "", signature] = reader.token.split(".");
    const payload = JSON.parse(Buffer.from(claims, "base64url").toString());
    const ask = (authorization: string) =>
      raw("shared", {
        on: 1,
        method: "POST",
        headers: { "content-type": "application/json", authorization },
        body,
      });
    for (const authorization of [
      "",
      "Bearer",
      "Bearer ",
      `Basic ${Buffer.from("user:pass").toString("base64")}`,
      reader.token,
      `Bearer ${await signed(reader.id, { expires: "-1h" })}`,
      `Bearer ${gone.token}`,
      `Bearer ${await signed(gone.id)}`,
      `Bearer ${reader.token}, Bearer ${owner.token}`,
      `Bearer ${header}.${base64url({ ...payload, sub: owner.id })}.${signature}`,
      `Bearer ${base64url({ alg: "none" })}.${claims}.`,
    ]) {
      const answer = await ask(authorization);
      expect([authorization, answer.status]).toEqual([authorization, 401]);
      expect(answer.text).not.toContain('"role"');
    }
    expect(await grantsOf(gone)).toEqual([]);
    expect(await grantsOf(reader)).toEqual([]);

    // the scheme's case does not matter, and headers that only look like a session are nothing
    for (const scheme of ["bearer", "BEARER"]) {
      const answer = await ask(`${scheme} ${reader.token}`);
      expect(JSON.parse(answer.text)).toMatchObject({ role: "reader", id });
    }
    const spoofed = await raw("shared", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-user-id": owner.id,
        "x-forwarded-authorization": `Bearer ${owner.token}`,
        cookie: `authorization=Bearer ${owner.token}`,
      },
      body,
    });
    expect(JSON.parse(spoofed.text).role).toBe("visitor");
  });
});

describe("what the owner is told (FR-002)", () => {
  it("does not change when others open the link, claim or pledge", async () => {
    const [owner, reader] = [await api.person("Owner"), await api.person("Reader")];
    const family = await group(owner, reader);
    const id = await list(owner, byLink);
    const token = await linkOf(owner, id);
    const [first, second] = [await item(owner, id, "a"), await item(owner, id, "b")];
    const answers = async () => [
      await send(0, "GET", "wishlists", owner),
      await send(0, "GET", `wishlists/${id}`, owner),
      await send(0, "GET", `wishlists/${id}/share-link`, owner),
      await send(0, "GET", `people/${owner.id}/wishlists`, owner),
      await send(0, "POST", "shared", owner, { token }),
      await send(0, "PATCH", `wishlists/${id}`, owner, { title: "L" }),
      await send(0, "PATCH", `wishlists/${id}`, owner, { audience: byLink }),
      await send(0, "PATCH", `items/${first}`, owner, { title: "a", quantity: 1 }),
      await send(0, "PATCH", `items/${first}`, owner, { wishlistId: id }),
      await send(0, "PUT", `wishlists/${id}/item-order`, owner, { itemIds: [first, second] }),
      await send(0, "PUT", `wishlists/${id}/item-order`, owner, { itemIds: [first] }),
    ];
    const before = await answers();
    expect(before.map(({ status }) => status)).toEqual([...Array(9).fill(200), 204, 409]);
    ownWishlistSummarySchema.array().parse(JSON.parse(before[0]?.text ?? ""));

    for (const who of [reader, await api.person("Another"), undefined]) {
      expect((await open(token, who)).status).toBe(200);
    }
    expect(await answers()).toEqual(before);

    await api.sql`insert into claims (item_id, user_id, status, show_name)
      values (${first}, ${reader.id}, 'bought', true)`;
    await api.sql`with pool as (
        insert into gift_pools
          (recipient_id, organizer_id, item_id, group_id, title, target_minor, currency)
        values (${owner.id}, ${reader.id}, ${second}, ${family}, 'P', 100, 'UAH') returning id)
      insert into pool_members (pool_id, user_id, pledge_minor)
        select id, ${reader.id}, 50 from pool`;
    expect(await answers()).toEqual(before);

    // deleting something taken looks like deleting anything else
    const free = await item(owner, id, "c");
    const [taken, ordinary] = [
      await send(0, "DELETE", `items/${first}`, owner),
      await send(0, "DELETE", `items/${free}`, owner),
    ];
    expect(taken).toEqual(ordinary);
    expect(taken.status).toBe(204);
  });

  it("names exactly who reads the list, also after someone left and came back", async () => {
    const [owner, reader] = [await api.person("Owner"), await api.person("Reader")];
    const family = await group(owner, reader);
    const id = await list(owner, chosen([reader]));
    const named = async () => {
      const own = await get(owner, id);
      const { audience } = own.role === "owner" ? own : { audience: undefined };
      return audience?.visibility === "selected" && audience.people.map((each) => each.userId);
    };
    for (let round = 0; round < 2; round += 1) {
      expect(await named()).toEqual([reader.id]);
      expect(await statusOf("GET", `wishlists/${id}`, reader)).toBe(200);
      await api.call("DELETE", `groups/${family}/members/${reader.id}`, owner);
      expect(await named()).toEqual([]);
      expect(await statusOf("GET", `wishlists/${id}`, reader)).toBe(404);
      await join(family, reader);
    }
    // the owner saves what they see while the person is away: that ends it for good
    await api.call("DELETE", `groups/${family}/members/${reader.id}`, owner);
    await api.call("PATCH", `wishlists/${id}`, owner, { audience: chosen([], [family]) });
    await api.call("PATCH", `wishlists/${id}`, owner, { audience: chosen([], []) });
    await api.call("PATCH", `wishlists/${id}`, owner, { audience: onlyMe });
    await join(family, reader);
    expect(await statusOf("GET", `wishlists/${id}`, reader)).toBe(404);
  });
});

describe("other people's ids in a body", () => {
  it("move, order and share nothing that is not the caller's", async () => {
    const [me, other] = [await api.person("Me"), await api.person("Other")];
    const theirGroup = await group(other);
    await group(me, other);
    const [mine, theirs, hidden] = [await list(me), await list(other), await list(other, onlyMe)];
    const [myItem, theirItem] = [await item(me, mine), await item(other, theirs)];
    const hiddenItem = await item(other, hidden);

    const order = (itemIds: string[]) =>
      statusOf("PUT", `wishlists/${mine}/item-order`, me, { itemIds });
    for (const id of [theirItem, hiddenItem, randomUUID()]) {
      expect(await order([id])).toBe(409);
      expect(await order([myItem, id])).toBe(409);
    }
    const move = (itemId: string, wishlistId: string) =>
      statusOf("PATCH", `items/${itemId}`, me, { wishlistId });
    expect(await move(theirItem, mine)).toBe(403);
    expect(await move(hiddenItem, mine)).toBe(404);
    expect(await move(myItem, theirs)).toBe(403);
    expect(await move(myItem, hidden)).toBe(404);
    expect(await move(myItem, myItem)).toBe(404);
    for (const audience of [
      chosen([other], [theirGroup]),
      chosen([me]),
      chosen([{ id: theirGroup, token: "" }]),
      chosen([], [other.id]),
      chosen([]),
    ]) {
      expect(await statusOf("PATCH", `wishlists/${mine}`, me, { audience })).toBe(400);
    }
    expect(await get(me, mine)).toMatchObject({ audience: everyone, items: [{ id: myItem }] });
    expect(await titles(other, theirs)).toEqual(["i"]);
    expect(await titles(other, hidden)).toEqual(["i"]);
  });

  it("mean the same list in capital letters, as in a path", async () => {
    const owner = await api.person("Owner");
    const id = await listWithId(owner, "abcdefab-0000-4000-8000-000000000001");
    const [first] = [await item(owner, id, "a"), await item(owner, id, "b")];

    const same = await api.call("PATCH", `items/${first}`, owner, { wishlistId: id.toUpperCase() });

    expect(same.status).toBe(200);
    // it was there already, so it keeps its place
    expect(await titles(owner, id)).toEqual(["a", "b"]);
  });
});

describe("hostile bodies", () => {
  it("are refused or stored so that the contract still reads them, never a 500", async () => {
    const owner = await api.person("Owner");
    const id = await list(owner);
    const texts = [
      "a\u0000b",
      "a\u0007b",
      "a\u001b[31mb",
      "a\u0085b",
      "\ud800",
      "a\udfff\ud800b",
      "\u202eabc",
      "\u200b\u2060",
      "\ufeff",
      "\u3164",
      "e\u0301".repeat(60),
      "\u0301".repeat(5),
      "👩‍👩‍👧‍👦".repeat(17),
      "🏴󠁧󠁢󠁥󠁮󠁧󠁿",
      "<img src=x onerror=alert(1)>",
      "'; drop table items; --",
      "${1+1}{{t}}",
      "\\u0000",
      "\u2028\u2029",
      "ﷺ".repeat(120),
      "",
    ];
    for (const text of texts) {
      for (const values of [{ title: text }, { title: "ok", note: text }]) {
        const answer = await send(0, "POST", `wishlists/${id}/items`, owner, values);
        expect([201, 400], JSON.stringify(values)).toContain(answer.status);
        if (answer.status === 201) {
          const saved = itemSchema.parse(JSON.parse(answer.text));
          expect(saved.title.trim()).not.toBe("");
          expect(saved.title + (saved.note ?? "")).not.toMatch(/\p{Cc}|\u202e/u);
        }
      }
      const body = { title: text, description: text, audience: onlyMe };
      expect([201, 400]).toContain(await statusOf("POST", "wishlists", owner, body));
    }
    // everything stored can be read back, by the owner and in the overview
    await get(owner, id);
    ownWishlistSummarySchema.array().parse((await api.call("GET", "wishlists", owner)).body);
  });

  it("hold no address a browser would run, and every stored one parses", async () => {
    const owner = await api.person("Owner");
    const id = await list(owner);
    for (const url of [
      "java\nscript:alert(1)",
      "\u0001javascript:alert(1)",
      " JaVaScRiPt:alert(1)",
      "vbscript:x",
      "data:text/html,x",
      "blob:https://shop.example.test/1",
      "file:///etc/passwd",
      "//shop.example.test/x",
      "https://",
      "https://a b.test",
      "https://shop.example.test:99999",
      `https://shop.example.test/${"я".repeat(400)}`,
    ]) {
      for (const field of ["url", "imageUrl"]) {
        const body = { title: "x", [field]: url };
        expect([url, await statusOf("POST", `wishlists/${id}/items`, owner, body)]).toEqual([
          url,
          400,
        ]);
      }
    }
    for (const url of [
      "HTTPS://SHOP.example.test",
      "https://магазин.test/чашка?q=так ні",
      "https:\\\\shop.example.test\\a",
      "http://[::1]:8080/",
      'https://shop.example.test/"><script>',
      "https://shop.example.test/a\nb\tc",
    ]) {
      const body = { title: "x", url, imageUrl: url };
      const answer = await send(0, "POST", `wishlists/${id}/items`, owner, body);
      expect([url, answer.status]).toEqual([url, 201]);
      const saved = itemSchema.parse(JSON.parse(answer.text));
      expect(saved.url).toMatch(/^https?:\/\/[!-~]+$/);
      expect(saved.url).not.toMatch(/["<>]/);
    }
  });

  it("cannot set what only the server decides, or slip past with odd keys and types", async () => {
    const [owner, other] = [await api.person("Owner"), await api.person("Other")];
    const id = await list(owner);
    const itemId = await item(owner, id);
    const wrongLists = [
      { title: "x", ownerId: other.id },
      { title: "x", id: randomUUID() },
      { title: "x", removedAt: null },
      { title: "x", shareTokenHash: "x" },
      { visibility: "link" },
      { audience: "link" },
      { audience: { visibility: "public" } },
      { audience: { visibility: "private", people: [other.id] } },
      { audience: { ...byLink, token: "chosen-by-me" } },
      { audience: { visibility: "selected", people: other.id, groups: [] } },
      { audience: { visibility: "selected", people: [other.id] } },
      { audience: null },
      { title: null },
      { title: ["x"] },
      { title: 5 },
      { description: 5 },
      {},
      [],
      null,
      "x",
    ];
    const wrongItems = [
      { position: 1 },
      { removedAt: null },
      { priceMinor: 5, currency: "UAH" },
      { price: { minor: "5", currency: "UAH" } },
      { price: { minor: 2_147_483_648, currency: "UAH" } },
      { price: { minor: 5, currency: "uah" } },
      { price: { minor: 5, currency: "UAH", rate: 2 } },
      { price: 5 },
      { quantity: "2" },
      { quantity: 1.5 },
      { quantity: null },
      { priority: true },
      { wishlistId: null },
      { wishlistId: "x" },
      { url: 5 },
      { url: [] },
      {},
      [],
      null,
    ];
    for (const body of wrongLists) {
      expect([body, await statusOf("PATCH", `wishlists/${id}`, owner, body)]).toEqual([body, 400]);
    }
    for (const body of wrongItems) {
      expect([body, await statusOf("PATCH", `items/${itemId}`, owner, body)]).toEqual([body, 400]);
    }
    const headers = {
      "content-type": "application/json",
      authorization: `Bearer ${owner.token}`,
    };
    for (const body of [
      '{"__proto__":{"title":"x"}}',
      '{"constructor":{"prototype":{"title":"x"}}}',
      '{"title":"x","toString":"y"}',
    ]) {
      expect((await raw(`items/${itemId}`, { method: "PATCH", headers, body })).status).toBe(400);
    }
    expect(({} as { title?: string }).title).toBeUndefined();
    for (const itemIds of [undefined, null, "x", [1], [itemId.slice(1)], Array(201).fill(itemId)]) {
      expect(await statusOf("PUT", `wishlists/${id}/item-order`, owner, { itemIds })).toBe(400);
    }
    expect(await get(owner, id)).toMatchObject({ title: "L", items: [{ title: "i" }] });
  });
});

describe("closing a list while someone opens it", () => {
  const closings: [string, string, (id: string) => string, object?][] = [
    ["a reset", "POST", (id) => `wishlists/${id}/share-link/reset`],
    ["narrowing", "PATCH", (id) => `wishlists/${id}`, { audience: onlyMe }],
    ["deleting the list", "DELETE", (id) => `wishlists/${id}`],
    ["deleting the owner", "DELETE", () => "me"],
  ];
  for (const [name, method, path, body] of closings) {
    for (const closesFirst of [true, false]) {
      it(`leaves nobody inside: ${name} ${closesFirst ? "first" : "second"}`, async () => {
        const [owner, reader] = [await api.person("Owner"), await api.person("Reader")];
        const id = await list(owner, byLink);
        const token = await linkOf(owner, id);
        const close = calling(1, method, path(id), owner, body);
        const enter = calling(2, "POST", "shared", reader, { token });

        const { ended } = await whileHeld(
          holdList(id),
          closesFirst ? [close, enter] : [enter, close],
        );

        const [closed, entered] = closesFirst ? ended : ended.toReversed();
        expect([200, 204]).toContain(closed);
        // whoever was a moment earlier got the list, but not a way back
        expect([200, 404]).toContain(entered);
        expect(await statusOf("GET", `wishlists/${id}`, reader)).toBe(404);
        expect((await open(token, reader)).status).toBe(404);
        // shared by link again, or not, the old way in stays shut
        await api.call("PATCH", `wishlists/${id}`, owner, { audience: byLink });
        expect(await statusOf("GET", `wishlists/${id}`, reader)).toBe(404);
      });
    }
  }
});

describe("changes at the same moment", () => {
  it("do not pass 50 lists or 200 items together, from two servers", async () => {
    const owner = await api.person("Owner");
    await api.sql`insert into wishlists (owner_id, title, visibility)
      select ${owner.id}, 'L', 'private' from generate_series(1, 47)`;
    const [full, from] = [await list(owner), await list(owner)];
    const body = { title: "L", audience: onlyMe };
    const created = await whileHeld(holdPerson(owner), [
      calling(1, "POST", "wishlists", owner, body),
      calling(2, "POST", "wishlists", owner, body),
    ]);
    expect(created.ended.toSorted((a, b) => a - b)).toEqual([201, 409]);
    expect(await activeLists(owner)).toBe(50);

    await api.sql`insert into items (wishlist_id, title)
      select ${full}, 'i' from generate_series(1, 199)`;
    const moved = [await item(owner, from), await item(owner, from)];
    const added = await whileHeld(
      holdList(full),
      moved.map((id, index) =>
        calling(index + 1, "PATCH", `items/${id}`, owner, { wishlistId: full }),
      ),
    );
    expect(added.ended.toSorted((a, b) => a - b)).toEqual([200, 409]);
    expect((await get(owner, full)).items).toHaveLength(200);
    expect((await get(owner, from)).items).toHaveLength(1);
  });

  it("let two moves in opposite directions both happen", async () => {
    const owner = await api.person("Owner");
    const [a, b] = [await list(owner), await list(owner)];
    const [inA, inB] = [await item(owner, a, "from a"), await item(owner, b, "from b")];
    for (const held of [a, b]) {
      const { ended } = await whileHeld(holdList(held), [
        calling(1, "PATCH", `items/${inA}`, owner, { wishlistId: held === a ? b : a }),
        calling(2, "PATCH", `items/${inB}`, owner, { wishlistId: held === a ? a : b }),
      ]);
      expect(ended).toEqual([200, 200]);
      expect(await titles(owner, held === a ? b : a)).toEqual(["from a"]);
      expect(await titles(owner, held === a ? a : b)).toEqual(["from b"]);
    }
  });

  it("let two opposite moves both happen when one names its list in capital letters", async () => {
    const owner = await api.person("Owner");
    const a = await listWithId(owner, "aaaaaaaa-0000-4000-8000-000000000001");
    const b = await listWithId(owner, "bbbbbbbb-0000-4000-8000-000000000001");
    const [inA, inB] = [await item(owner, a, "from a"), await item(owner, b, "from b")];
    const { ended } = await whileHeld(holdList(b), [
      calling(1, "PATCH", `items/${inA}`, owner, { wishlistId: b.toUpperCase() }),
      calling(2, "PATCH", `items/${inB}`, owner, { wishlistId: a }),
    ]);
    expect(ended).toEqual([200, 200]);
  });

  it("lose no item and no order when one is added or deleted while they are sorted", async () => {
    const owner = await api.person("Owner");
    for (const sortsFirst of [true, false]) {
      const id = await list(owner);
      const [a, b] = [await item(owner, id, "a"), await item(owner, id, "b")];
      const sort = (itemIds: string[]) =>
        calling(1, "PUT", `wishlists/${id}/item-order`, owner, { itemIds });
      const add = calling(2, "POST", `wishlists/${id}/items`, owner, { title: "c" });
      const added = await whileHeld(
        holdList(id),
        sortsFirst ? [sort([b, a]), add] : [add, sort([b, a])],
      );
      expect(added.ended).toEqual(sortsFirst ? [204, 201] : [201, 409]);
      expect(await titles(owner, id)).toEqual(sortsFirst ? ["b", "a", "c"] : ["a", "b", "c"]);

      const all = (await get(owner, id)).items.map((each) => each.id).toReversed();
      const drop = calling(2, "DELETE", `items/${a}`, owner);
      const dropped = await whileHeld(
        holdList(id),
        sortsFirst ? [sort(all), drop] : [drop, sort(all)],
      );
      expect(dropped.ended).toEqual(sortsFirst ? [204, 204] : [204, 409]);
      expect(await titles(owner, id)).toEqual(sortsFirst ? ["c", "b"] : ["b", "c"]);
    }
  });

  it("delete a list or an item once", async () => {
    const owner = await api.person("Owner");
    const id = await list(owner);
    const itemId = await item(owner, id);
    for (const path of [`items/${itemId}`, `wishlists/${id}`]) {
      const { ended } = await whileHeld(holdList(id), [
        calling(1, "DELETE", path, owner),
        calling(2, "DELETE", path, owner),
      ]);
      expect(ended).toEqual([204, 404]);
    }
  });

  it("put nothing into a list that is being deleted", async () => {
    const owner = await api.person("Owner");
    const [id, from] = [await list(owner), await list(owner)];
    const itemId = await item(owner, from);
    const { ended } = await whileHeld(holdList(id), [
      calling(1, "DELETE", `wishlists/${id}`, owner),
      calling(2, "PATCH", `items/${itemId}`, owner, { wishlistId: id }),
    ]);
    expect(ended).toEqual([204, 404]);
    expect(await titles(owner, from)).toEqual(["i"]);
  });
});

describe("an account that ends while it is used", () => {
  it("keeps no list, item or detail made at that moment", async () => {
    const make = { title: "L", audience: onlyMe };
    for (const endsFirst of [true, false]) {
      const owner = await api.person("Owner");
      const id = await list(owner);
      const end = calling(1, "DELETE", "me", owner);
      const create = calling(2, "POST", "wishlists", owner, make);
      const { ended } = await whileHeld(
        holdPerson(owner),
        endsFirst ? [end, create] : [create, end],
      );
      // a list made just before is gone by the time it would be read back
      if (endsFirst) expect(ended).toEqual([204, 401]);
      else expect(ended[1]).toBe(204);
      expect(Math.max(...ended)).toBeLessThan(500);
      expect(await activeLists(owner)).toBe(0);
      expect(await statusOf("GET", `wishlists/${id}`, owner)).toBe(401);
    }
    for (const endsFirst of [true, false]) {
      const owner = await api.person("Owner");
      const id = await list(owner);
      const end = calling(1, "DELETE", "me", owner);
      const add = calling(2, "POST", `wishlists/${id}/items`, owner, { title: "x", note: "n" });
      const { ended } = await whileHeld(holdList(id), endsFirst ? [end, add] : [add, end]);
      expect(ended).toEqual(endsFirst ? [204, 404] : [201, 204]);
      expect(
        await api.sql`select 1 from items where wishlist_id = ${id} and note is not null`,
      ).toHaveLength(0);
    }
  });

  it("is no reader of a link it was opening (FR-012)", async () => {
    const [owner, reader] = [await api.person("Owner"), await api.person("Reader")];
    const id = await list(owner, byLink);
    const token = await linkOf(owner, id);

    const { ended, passed } = await whileHeld(
      holdList(id),
      [calling(1, "POST", "shared", reader, { token })],
      calling(2, "DELETE", "me", reader),
    );

    expect(passed).toBe(204);
    expect(ended[0]).toBeLessThan(500);
    expect(await grantsOf(reader)).toEqual([]);
  });

  it("is not named in an audience that was being saved (FR-012)", async () => {
    const [owner, first, leaver] = [
      await api.person("Owner"),
      await api.person("First"),
      await api.person("Leaver"),
    ];
    await group(owner, first, leaver);
    const id = await list(owner, chosen([first]));

    // the save holds the people it names, so the deletion waits for it and then clears the row
    const { ended } = await whileHeld(
      (tx) => tx`select 1 from wishlist_people where wishlist_id = ${id} for update`,
      [
        calling(1, "PATCH", `wishlists/${id}`, owner, { audience: chosen([leaver]) }),
        calling(2, "DELETE", "me", leaver),
      ],
    );

    expect(ended).toEqual([200, 204]);
    expect(await api.sql`select 1 from wishlist_people where user_id = ${leaver.id}`).toHaveLength(
      0,
    );
  });

  it("is refused in an audience when the deletion came first (FR-012)", async () => {
    const [owner, leaver] = [await api.person("Owner"), await api.person("Leaver")];
    await group(owner, leaver);
    const id = await list(owner);

    const { ended } = await whileHeld(
      (tx) => tx`select 1 from profiles where id = ${leaver.id} for update`,
      [
        calling(1, "DELETE", "me", leaver),
        calling(2, "PATCH", `wishlists/${id}`, owner, { audience: chosen([leaver]) }),
      ],
    );

    expect(ended).toEqual([204, 400]);
    expect(await api.sql`select 1 from wishlist_people where user_id = ${leaver.id}`).toHaveLength(
      0,
    );
  });

  it("leaves an owner in a group that was just given to it (FR-011)", async () => {
    const [owner, heir, third] = [
      await api.person("Owner"),
      await api.person("Heir"),
      await api.person("Third"),
    ];
    const family = await group(owner, heir, third);

    const { ended } = await whileHeld(
      (tx) => tx`select 1 from groups where id = ${family} for update`,
      [
        calling(1, "POST", `groups/${family}/transfer`, owner, { userId: heir.id }),
        calling(2, "DELETE", "me", heir),
      ],
    );

    // the new owner may be gone before the answer is read back
    expect(ended).toEqual([expect.toSatisfy((status: number) => status < 500), 204]);
    const roles = await api.sql`select user_id, role from group_members
      where group_id = ${family} and role = 'owner'`;
    expect(roles.map((row) => row.user_id)).toEqual([owner.id]);
  });

  it("does not collide with a reader who ends theirs, when each opened the other's link", async () => {
    const [one, two] = [await api.person("One"), await api.person("Two")];
    const [ofOne, ofTwo] = [await list(one, byLink), await list(two, byLink)];
    await open(await linkOf(one, ofOne), two);
    await open(await linkOf(two, ofTwo), one);

    const { ended } = await whileHeld(
      (tx) => tx`select 1 from link_grants where wishlist_id in (${ofOne}, ${ofTwo}) for update`,
      [calling(1, "DELETE", "me", one), calling(2, "DELETE", "me", two)],
    );

    expect(ended).toEqual([204, 204]);
  });

  it("does not collide with another member of the same groups who ends theirs", async () => {
    const [owner, member] = [await api.person("Owner"), await api.person("Member")];
    const both = [await group(owner, member), await group(owner, member)].toSorted();

    const { ended } = await whileHeld(
      (tx) => tx`select 1 from groups where id = ${both[0] ?? ""} for update`,
      [calling(1, "DELETE", "me", owner), calling(2, "DELETE", "me", member)],
    );

    expect(ended).toEqual([204, 204]);
  });

  it("does not collide with a friend who saves a list shared with it and its group", async () => {
    const [owner, leaver] = [await api.person("Owner"), await api.person("Leaver")];
    const family = await group(leaver, owner);
    const id = await list(owner);
    // two names in a known order: the save waits at the first one, before the leaver's
    await api.sql`insert into profiles (id, display_name, locale)
      values ('00000000-0000-4000-8000-000000000001', 'First', 'uk')`;
    const first = { id: "00000000-0000-4000-8000-000000000001", token: "" };
    await join(family, first);
    const audience = chosen([first, leaver], [family]);
    expect(await statusOf("PATCH", `wishlists/${id}`, owner, { audience })).toBe(200);

    const { ended } = await whileHeld(
      (tx) => tx`select 1 from wishlist_people
        where wishlist_id = ${id} and user_id = ${first.id} for update`,
      [
        calling(1, "PATCH", `wishlists/${id}`, owner, { audience }),
        calling(2, "DELETE", "me", leaver),
      ],
    );

    expect(ended).toEqual([expect.toSatisfy((status: number) => status < 500), 204]);
  });
});

describe("a guest merged while lists change (US8.6)", () => {
  async function withGuest() {
    const [owner, account] = [await api.person("Owner"), await api.person("Account")];
    const guest = await api.person("Гість", { guest: true });
    const family = await group(owner, guest);
    const merge = (on: number, into = account) =>
      calling(on, "POST", "me/merge-guest", into, { guestToken: guest.token });
    return { owner, account, guest, family, merge };
  }

  it("never leaves the account with more than 50 lists", async () => {
    for (const mergesFirst of [true, false]) {
      const { account, guest, merge } = await withGuest();
      await list(guest);
      await api.sql`insert into wishlists (owner_id, title, visibility)
        select ${account.id}, 'L', 'private' from generate_series(1, 49)`;
      const create = calling(2, "POST", "wishlists", account, { title: "L", audience: onlyMe });
      const { ended } = await whileHeld(
        holdPerson(account),
        mergesFirst ? [merge(1), create] : [create, merge(1)],
      );
      expect(ended).toEqual(mergesFirst ? [204, 409] : [201, 409]);
      expect(await activeLists(account)).toBe(50);
      expect(await activeLists(guest)).toBe(mergesFirst ? 0 : 1);
    }
  });

  it("carries over an item and a list the guest was just making, or refuses them", async () => {
    const { account, guest, merge } = await withGuest();
    const id = await list(guest);
    const added = await whileHeld(holdPerson(guest), [
      merge(1),
      calling(2, "POST", "wishlists", guest, { title: "Late", audience: onlyMe }),
    ]);
    expect(added.ended).toEqual([204, 401]);
    expect(await activeLists(guest)).toBe(0);
    expect((await get(account, id)).role).toBe("owner");

    const second = await withGuest();
    const theirs = await list(second.guest);
    const { ended } = await whileHeld(holdList(theirs), [
      calling(2, "POST", `wishlists/${theirs}/items`, second.guest, { title: "Late" }),
      second.merge(1),
    ]);
    expect(ended).toEqual([201, 204]);
    expect(await titles(second.account, theirs)).toEqual(["Late"]);
  });

  it("gives the account a link the guest was opening, or gives it to nobody", async () => {
    const { owner, guest, merge } = await withGuest();
    const id = await list(owner, byLink);
    const token = await linkOf(owner, id);

    const { ended, passed } = await whileHeld(
      holdList(id),
      [calling(1, "POST", "shared", guest, { token })],
      merge(2),
    );

    expect(passed).toBe(204);
    expect(ended[0]).toBeLessThan(500);
    expect(await grantsOf(guest)).toEqual([]);
  });

  it("works while the account opens the same link itself", async () => {
    const { owner, account, guest, merge } = await withGuest();
    const id = await list(owner, byLink);
    await open(await linkOf(owner, id), guest);

    // the account's own opening of the link, a moment before it is committed
    const { ended } = await whileHeld(
      (tx) => tx`insert into link_grants (wishlist_id, user_id) values (${id}, ${account.id})`,
      [merge(1)],
    );

    expect(ended).toEqual([204]);
    expect(await grantsOf(account)).toEqual([id]);
    expect(await grantsOf(guest)).toEqual([]);
  });

  it("brings back no access the owner is taking away", async () => {
    const { owner, account, guest, merge } = await withGuest();
    const linked = await list(owner, byLink);
    await open(await linkOf(owner, linked), guest);
    const named = await list(owner, chosen([guest]));

    const { ended } = await whileHeld(
      async (tx) => {
        await tx`select 1 from wishlists where id in (${linked}, ${named}) for update`;
        await tx`delete from link_grants where wishlist_id = ${linked}`;
        await tx`delete from wishlist_people where wishlist_id = ${named}`;
      },
      [merge(1)],
    );

    expect(ended).toEqual([204]);
    expect(await grantsOf(account)).toEqual([]);
    expect(await api.sql`select 1 from wishlist_people where user_id = ${account.id}`).toHaveLength(
      0,
    );
  });

  it("does not answer that the guest was removed from a group they moved on in", async () => {
    const { owner, guest, merge } = await withGuest();
    const family = await group(owner, guest);
    const id = await list(owner, chosen([guest]));

    const { ended } = await whileHeld(
      (tx) => tx`select 1 from wishlist_people where wishlist_id = ${id} for update`,
      [merge(1), calling(2, "DELETE", `groups/${family}/members/${guest.id}`, owner)],
    );

    expect(ended).toEqual([204, 404]);
  });

  it("does not block a friend's list that names the guest again", async () => {
    const { owner, guest, merge } = await withGuest();
    const id = await list(owner, chosen([guest]));

    const { ended } = await whileHeld(
      (tx) => tx`select 1 from wishlist_people where wishlist_id = ${id} for update`,
      [merge(1), calling(2, "PATCH", `wishlists/${id}`, owner, { audience: chosen([guest]) })],
    );

    expect(ended).toEqual([204, 400]);
  });

  it("does not block a list the account is making for that same guest", async () => {
    const { owner, guest, merge } = await withGuest();

    const { ended } = await whileHeld(holdPerson(owner), [
      calling(1, "POST", "wishlists", owner, { title: "L", audience: chosen([guest]) }),
      merge(2, owner),
    ]);

    expect(ended).toEqual([expect.toSatisfy((status: number) => status < 500), 204]);
  });

  it("does not block the guest's list and the deletion of the group it is shared with", async () => {
    const { owner, guest, family, merge } = await withGuest();
    await group(await api.person("Other"), guest);
    const id = await list(guest);

    const { ended } = await whileHeld(
      (tx) => tx`select 1 from groups where id = ${family} for update`,
      [
        calling(0, "DELETE", `groups/${family}`, owner),
        calling(1, "PATCH", `wishlists/${id}`, guest, { audience: chosen([], [family]) }),
        merge(2),
      ],
    );

    expect(Math.max(...ended)).toBeLessThan(500);
  });
});

describe("a deleted owner", () => {
  it("is named nowhere, even with rows left from before", async () => {
    const [owner, reader] = [await api.person("Owner"), await api.person("Reader")];
    const family = await group(reader, owner);
    const [open1, shared] = [await list(owner), await list(owner, byLink)];
    const token = await linkOf(owner, shared);
    await open(token, reader);
    await api.call("DELETE", "me", owner);
    // as if a membership had been written back
    await join(family, owner);

    for (const id of [open1, shared]) {
      expect(await statusOf("GET", `wishlists/${id}`, reader)).toBe(404);
    }
    for (const who of [reader, undefined]) {
      const answer = await send(0, "POST", "shared", who, { token });
      expect(sharedWishlistSchema.safeParse(JSON.parse(answer.text)).success).toBe(false);
      expect(answer.status).toBe(404);
    }
    const audience = chosen([owner]);
    expect(await statusOf("POST", "wishlists", reader, { title: "L", audience })).toBe(400);
  });
});
