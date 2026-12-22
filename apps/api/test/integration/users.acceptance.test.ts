import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Controller, Get, type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, UnsecuredJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { AppModule } from "../../src/app.module.js";
import { TOKEN_KEYS } from "../../src/modules/auth/token-verifier.js";
import { createTestDatabase } from "./test-database.js";

// T006 acceptance against a real database: the profile appears with the first request
// (US1.1, API side), a birthday is saved and returned by /me (US1.5, FR-016), a guest without
// a group reaches only /me, and a refused token writes nothing.

const issuer = "http://auth.test/auth/v1";

@Controller("acceptance-probe")
class AcceptanceProbeController {
  @Get()
  read() {
    return { status: "ok" };
  }
}

let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
let app: INestApplication;
let base: string;
let privateKey: CryptoKey;

beforeAll(async () => {
  testDatabase = await createTestDatabase();
  process.env.DATABASE_URL = testDatabase.url;
  process.env.SUPABASE_URL = "http://auth.test";
  const pair = await generateKeyPair("ES256");
  privateKey = pair.privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "ES256" };

  const module = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [AcceptanceProbeController],
  })
    .overrideProvider(TOKEN_KEYS)
    .useValue(createLocalJWKSet({ keys: [jwk] }))
    .compile();
  app = module.createNestApplication({ logger: false });
  app.setGlobalPrefix("api");
  await app.listen(0, "127.0.0.1");
  base = await app.getUrl();
});

afterAll(async () => {
  await app?.close();
  await testDatabase?.drop();
});

const token = (sub: string, claims: Record<string, unknown> = {}, exp = "1h") =>
  new SignJWT({ is_anonymous: false, ...claims })
    .setProtectedHeader({ alg: "ES256", kid: "k1" })
    .setSubject(sub)
    .setIssuer(issuer)
    .setAudience("authenticated")
    .setExpirationTime(exp)
    .sign(privateKey);

async function call(method: string, path: string, bearer: string, body?: unknown) {
  const response = await fetch(`${base}/api/${path}`, {
    method,
    headers: { authorization: `Bearer ${bearer}`, "content-type": "application/json" },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  return { status: response.status, body: await response.json() };
}

const storedProfile = async (id: string) => {
  const rows = await testDatabase.sql`select display_name, avatar_url, birth_day, birth_month,
    is_guest from profiles where id = ${id}`;
  return rows[0];
};

describe("T006 acceptance: profile and /api/me on a real database", () => {
  it("creates the profile from the name and photo of the first token and keeps it", async () => {
    const id = randomUUID();
    const google = await token(id, {
      user_metadata: {
        full_name: "Olia Example",
        avatar_url: "https://images.example.test/olia.png",
      },
    });

    expect(await storedProfile(id)).toBeUndefined();
    const first = await call("GET", "me", google);

    expect(first.status).toBe(200);
    expect(first.body).toEqual({
      id,
      displayName: "Olia Example",
      avatarUrl: "https://images.example.test/olia.png",
      birthday: null,
      locale: "uk",
      isGuest: false,
    });
    expect(await storedProfile(id)).toEqual({
      display_name: "Olia Example",
      avatar_url: "https://images.example.test/olia.png",
      birth_day: null,
      birth_month: null,
      is_guest: false,
    });

    // a later sign-in with other metadata does not overwrite the profile
    const later = await token(id, { user_metadata: { full_name: "Someone Else" } });
    expect((await call("GET", "me", later)).body).toMatchObject({ displayName: "Olia Example" });
  });

  it("saves a birthday, returns it from /me and clears it", async () => {
    const id = randomUUID();
    const bearer = await token(id, { user_metadata: { name: "Оля" } });

    const saved = await call("PATCH", "me", bearer, { birthday: { day: 29, month: 2 } });
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ id, birthday: { day: 29, month: 2 } });

    const read = await call("GET", "me", bearer);
    expect(read.status).toBe(200);
    expect(read.body).toMatchObject({ displayName: "Оля", birthday: { day: 29, month: 2 } });
    expect(await storedProfile(id)).toMatchObject({ birth_day: 29, birth_month: 2 });

    const cleared = await call("PATCH", "me", bearer, { birthday: null });
    expect(cleared.status).toBe(200);
    expect((await call("GET", "me", bearer)).body).toMatchObject({ birthday: null });
    expect(await storedProfile(id)).toMatchObject({ birth_day: null, birth_month: null });
  });

  it.each([
    ["a day the month does not have", { day: 31, month: 4 }],
    ["a year", { day: 1, month: 5, year: 1990 }],
    ["a day without a month", { day: 1 }],
  ])("refuses a birthday with %s and keeps the stored one", async (_name, birthday) => {
    const id = randomUUID();
    const bearer = await token(id, { user_metadata: { name: "Оля" } });
    await call("PATCH", "me", bearer, { birthday: { day: 14, month: 7 } });

    const refused = await call("PATCH", "me", bearer, { birthday });

    expect(refused.status).toBe(400);
    expect(refused.body).toEqual({ code: "INVALID_REQUEST", message: "Invalid request" });
    expect((await call("GET", "me", bearer)).body).toMatchObject({
      birthday: { day: 14, month: 7 },
    });
  });

  it("lets a guest set a birthday once in a group, and nothing else before (FR-013)", async () => {
    const id = randomUUID();
    const guest = await token(id, { is_anonymous: true, user_metadata: { name: "Guest" } });

    expect((await call("GET", "me", guest)).body).toMatchObject({ id, isGuest: true });
    expect((await call("PATCH", "me", guest, { birthday: { day: 1, month: 1 } })).status).toBe(403);
    const refused = await call("GET", "acceptance-probe", guest);
    expect(refused.status).toBe(403);
    expect(refused.body).toEqual({ code: "FORBIDDEN", message: "Join a group first" });

    const groupId = randomUUID();
    await testDatabase.sql`insert into groups (id, name, emoji) values (${groupId}, 'F', 'x')`;
    await testDatabase.sql`insert into group_members (group_id, user_id, role)
      values (${groupId}, ${id}, 'member')`;

    expect((await call("GET", "acceptance-probe", guest)).status).toBe(200);
    const saved = await call("PATCH", "me", guest, { birthday: { day: 1, month: 1 } });
    expect(saved.status).toBe(200);
    expect(saved.body).toMatchObject({ birthday: { day: 1, month: 1 }, isGuest: true });
  });

  it("lets a full account without a group in", async () => {
    const bearer = await token(randomUUID(), { user_metadata: { name: "Оля" } });

    expect((await call("GET", "acceptance-probe", bearer)).status).toBe(200);
  });

  it.each([
    ["expired", (id: string) => token(id, {}, "-1m")],
    [
      "from another issuer",
      (id: string) =>
        new SignJWT({ is_anonymous: false })
          .setProtectedHeader({ alg: "ES256", kid: "k1" })
          .setSubject(id)
          .setIssuer("http://other.test/auth/v1")
          .setAudience("authenticated")
          .setExpirationTime("1h")
          .sign(privateKey),
    ],
    [
      "unsigned",
      async (id: string) =>
        new UnsecuredJWT({ is_anonymous: false })
          .setSubject(id)
          .setIssuer(issuer)
          .setAudience("authenticated")
          .setExpirationTime("1h")
          .encode(),
    ],
  ])("answers 401 to a token that is %s and creates no profile", async (_name, make) => {
    const id = randomUUID();

    const response = await call("GET", "me", await make(id));

    expect(response.status).toBe(401);
    expect(await storedProfile(id)).toBeUndefined();
  });
});
