import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Controller, Get, type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTPayload } from "jose";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { AppModule } from "../../src/app.module.js";
import { Database } from "../../src/database/database.js";
import { TOKEN_KEYS } from "../../src/modules/auth/token-verifier.js";
import { UsersService } from "../../src/modules/users/users.service.js";
import { createTestDatabase } from "./test-database.js";

const issuer = "http://auth.test/auth/v1";

@Controller("probe")
class ProbeController {
  @Get()
  probe() {
    return { status: "ok" };
  }
}

let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
let database: Database;
let users: UsersService;
// serverless instances each hold their own connection, so a race needs several
let racers: Database[] = [];
let app: INestApplication;
let base: string;
let privateKey: CryptoKey;

beforeAll(async () => {
  testDatabase = await createTestDatabase();
  process.env.DATABASE_URL = testDatabase.url;
  process.env.SUPABASE_URL = "http://auth.test";
  database = new Database();
  users = new UsersService(database);
  racers = Array.from({ length: 8 }, () => new Database());

  const pair = await generateKeyPair("ES256");
  privateKey = pair.privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "ES256" };
  const module = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [ProbeController],
  })
    .overrideProvider(TOKEN_KEYS)
    .useValue(createLocalJWKSet({ keys: [jwk] }))
    .compile();
  app = module.createNestApplication({ logger: false });
  app.setGlobalPrefix("api");
  await app.listen(0);
  base = await app.getUrl();
});

afterAll(async () => {
  await app?.close();
  await Promise.all([database, ...racers].map((each) => each?.onModuleDestroy()));
  await testDatabase?.drop();
});

const caller = (values: object = {}) => ({
  id: randomUUID(),
  isGuest: false,
  name: "Olia",
  avatarUrl: null,
  ...values,
});

const token = (sub: string, claims: JWTPayload = {}) =>
  new SignJWT({ is_anonymous: false, user_metadata: { name: "Olia" }, ...claims })
    .setProtectedHeader({ alg: "ES256", kid: "k1" })
    .setSubject(sub)
    .setIssuer(issuer)
    .setAudience("authenticated")
    .setExpirationTime("1h")
    .sign(privateKey);

async function call(method: string, path: string, sub: string, body?: string, claims?: JWTPayload) {
  const response = await fetch(`${base}/api/${path}`, {
    method,
    headers: {
      authorization: `Bearer ${await token(sub, claims)}`,
      "content-type": "application/json",
    },
    ...(body !== undefined && { body }),
  });
  const text = await response.text();
  return { status: response.status, text };
}

const row = async (id: string) => {
  const [found] = await testDatabase.sql<
    {
      display_name: string | null;
      birth_day: number | null;
      birth_month: number | null;
      is_guest: boolean;
      deleted_at: Date | null;
      last_seen_at: Date | null;
    }[]
  >`select display_name, birth_day, birth_month, is_guest, deleted_at, last_seen_at
    from profiles where id = ${id}`;
  return found;
};

const count = async (id: string) => {
  const [result] = await testDatabase.sql<
    { n: number }[]
  >`select count(*)::int as n from profiles where id = ${id}`;
  return result?.n;
};

describe("first requests that race", () => {
  it("leave one profile and give every request the same answer", async () => {
    const first = caller();

    const answers = await Promise.all(racers.map((each) => new UsersService(each).signIn(first)));

    expect(answers[0]).not.toBeNull();
    for (const answer of answers) expect(answer).toEqual(answers[0]);
    expect(await count(first.id)).toBe(1);
  });

  it("end as a full account when a guest and a full sign-in race", async () => {
    const person = caller();

    await Promise.all(
      racers.map((each, index) =>
        new UsersService(each).signIn({ ...person, isGuest: index % 2 === 0 }),
      ),
    );

    expect(await count(person.id)).toBe(1);
    expect((await row(person.id))?.is_guest).toBe(false);
  });

  it("all fail on a deleted account and leave the tombstone as it was", async () => {
    const gone = caller();
    await testDatabase.sql`insert into profiles (id, locale, deleted_at)
      values (${gone.id}, 'uk', now())`;
    const before = await row(gone.id);

    const answers = await Promise.all(racers.map((each) => new UsersService(each).signIn(gone)));

    expect(answers.every((answer) => answer === null)).toBe(true);
    expect(await row(gone.id)).toEqual(before);
  });

  it("keep an edit made at the same moment", async () => {
    const person = caller();
    await users.signIn(person);

    await Promise.all([
      users.update(person.id, { displayName: "Оля", birthday: { day: 29, month: 2 } }),
      ...racers.map((each) => new UsersService(each).signIn({ ...person, name: "Someone else" })),
    ]);

    expect(await row(person.id)).toMatchObject({
      display_name: "Оля",
      birth_day: 29,
      birth_month: 2,
    });
  });

  it("over HTTP answer 200 to every request and create one profile", async () => {
    const sub = randomUUID();

    const answers = await Promise.all(Array.from({ length: 12 }, () => call("GET", "me", sub)));

    expect(answers.map(({ status }) => status)).toEqual(answers.map(() => 200));
    for (const { text } of answers) expect(text).toBe(answers[0]?.text);
    expect(await count(sub)).toBe(1);
  });
});

describe("the database as a second lock on birthdays (FR-016)", () => {
  it.each([
    [31, 2],
    [30, 2],
    [31, 4],
    [31, 6],
    [31, 9],
    [31, 11],
    [32, 1],
    [0, 1],
    [-1, 1],
    [1, 0],
    [1, 13],
  ])("refuses day %i of month %i even past the contract", async (day, month) => {
    const person = caller();
    await users.signIn(person);
    await users.update(person.id, { birthday: { day: 1, month: 5 } });

    await expect(users.update(person.id, { birthday: { day, month } })).rejects.toThrow();
    expect(await row(person.id)).toMatchObject({ birth_day: 1, birth_month: 5 });
  });

  it("keeps 29 February", async () => {
    const person = caller();
    await users.signIn(person);

    expect(await users.update(person.id, { birthday: { day: 29, month: 2 } })).toMatchObject({
      birthday: { day: 29, month: 2 },
    });
  });

  it.each(["birth_day", "birth_month"])("refuses %s without the other", async (column) => {
    const person = caller();
    await users.signIn(person);

    await expect(
      testDatabase.sql`update profiles set ${testDatabase.sql(column)} = 5 where id = ${person.id}`,
    ).rejects.toThrow();
  });
});

describe("/api/me over HTTP", () => {
  it("refuses another user's id in the body and changes no one", async () => {
    const me = randomUUID();
    const victim = randomUUID();
    await call("GET", "me", me);
    await call("GET", "me", victim);
    const victimBefore = await row(victim);

    const response = await call(
      "PATCH",
      "me",
      me,
      JSON.stringify({ id: victim, displayName: "Taken over" }),
    );

    expect(response.status).toBe(400);
    expect(await row(victim)).toEqual(victimBefore);
    expect((await row(me))?.display_name).toBe("Olia");
  });

  it("changes only the caller's profile", async () => {
    const me = randomUUID();
    const bystander = randomUUID();
    await call("GET", "me", me);
    await call("GET", "me", bystander);
    const bystanderBefore = await row(bystander);

    const response = await call(
      "PATCH",
      "me",
      me,
      JSON.stringify({ displayName: "Тарас", birthday: { day: 31, month: 12 } }),
    );

    expect(response.status).toBe(200);
    expect(await row(me)).toMatchObject({
      display_name: "Тарас",
      birth_day: 31,
      birth_month: 12,
    });
    expect(await row(bystander)).toEqual(bystanderBefore);
  });

  it.each([
    ["Cyrillic with an emoji", "Оля 🎁"],
    ["a combining accent", "Cafe\u0301"],
    ["a joined emoji family", "👨‍👩‍👧"],
    ["right-to-left text", "\u0645\u0631\u062d\u0628\u0627"],
    ["Chinese", "\u738b\u5c0f\u660e"],
  ])("keeps a name in %s exactly", async (_label, name) => {
    const me = randomUUID();
    await call("GET", "me", me);

    const response = await call("PATCH", "me", me, JSON.stringify({ displayName: ` ${name} ` }));

    expect(response.status).toBe(200);
    expect(JSON.parse((await call("GET", "me", me)).text)).toMatchObject({ displayName: name });
  });

  it("refuses an oversized name and keeps the old one", async () => {
    const me = randomUUID();
    await call("GET", "me", me);

    const response = await call("PATCH", "me", me, JSON.stringify({ displayName: "я".repeat(81) }));

    expect(response.status).toBe(400);
    expect((await row(me))?.display_name).toBe("Olia");
  });

  it("does not fail with 500 on a name with a NUL character, and keeps the old one", async () => {
    const me = randomUUID();
    await call("GET", "me", me);

    const response = await call("PATCH", "me", me, JSON.stringify({ displayName: "Ol\u0000ia" }));

    expect(response.status).toBeLessThan(500);
    expect((await row(me))?.display_name).toBe("Olia");
  });

  it("does not fail with 500 when the token's name holds a NUL character", async () => {
    const response = await call("GET", "me", randomUUID(), undefined, {
      user_metadata: { name: "Ol\u0000ia" },
    });

    expect(response.status).toBeLessThan(500);
  });

  it("stores an oversized name from the token cut to the limit", async () => {
    const me = randomUUID();

    const response = await call("GET", "me", me, undefined, {
      user_metadata: { name: "Я".repeat(1_000) },
    });

    expect(response.status).toBe(200);
    expect((await row(me))?.display_name?.length).toBeLessThanOrEqual(80);
  });

  it("answers 401 to a deleted account and writes nothing to its tombstone", async () => {
    const gone = randomUUID();
    await testDatabase.sql`insert into profiles (id, locale, deleted_at)
      values (${gone}, 'uk', now())`;
    const before = await row(gone);

    expect((await call("GET", "me", gone)).status).toBe(401);
    expect((await call("PATCH", "me", gone, '{"locale":"en"}')).status).toBe(401);
    expect(await row(gone)).toEqual(before);
  });
});

describe("a guest's access follows their groups on the next request (FR-013)", () => {
  it("opens when they join and closes when they leave", async () => {
    const guest = randomUUID();
    const asGuest = { is_anonymous: true };

    const first = await call("GET", "me", guest, undefined, asGuest);
    expect(first.status).toBe(200);
    expect(JSON.parse(first.text)).toMatchObject({ isGuest: true });
    expect((await call("GET", "probe", guest, undefined, asGuest)).status).toBe(403);

    const groupId = randomUUID();
    await testDatabase.sql`insert into groups (id, name, emoji) values (${groupId}, 'F', 'x')`;
    await testDatabase.sql`insert into group_members (group_id, user_id, role)
      values (${groupId}, ${guest}, 'member')`;
    expect((await call("GET", "probe", guest, undefined, asGuest)).status).toBe(200);

    await testDatabase.sql`delete from group_members where user_id = ${guest}`;
    expect((await call("GET", "probe", guest, undefined, asGuest)).status).toBe(403);
    expect((await call("GET", "me", guest, undefined, asGuest)).status).toBe(200);
  });
});
