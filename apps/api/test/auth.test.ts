import "reflect-metadata";
import { Controller, Get, type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { exportJWK, generateKeyPair, SignJWT, createLocalJWKSet, UnsecuredJWT } from "jose";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { AppModule } from "../src/app.module.js";
import { TOKEN_KEYS } from "../src/modules/auth/token-verifier.js";
import { GroupsService } from "../src/modules/groups/groups.service.js";
import { UsersService } from "../src/modules/users/users.service.js";

const issuer = "http://auth.test/auth/v1";
const memberGuest = "00000000-0000-4000-8000-000000000001";
const loneGuest = "00000000-0000-4000-8000-000000000002";
const deleted = "00000000-0000-4000-8000-000000000003";
const user = "00000000-0000-4000-8000-000000000004";

@Controller("probe")
class ProbeController {
  @Get()
  probe() {
    return { status: "ok" };
  }
}

const profile = (id: string) => ({
  id,
  displayName: "Test",
  avatarUrl: null,
  birthday: null,
  locale: "uk" as const,
  isGuest: false,
});

let app: INestApplication;
let base: string;
let privateKey: CryptoKey;
let publicPem: string;

beforeAll(async () => {
  process.env.SUPABASE_URL = "http://auth.test";
  const pair = await generateKeyPair("ES256");
  privateKey = pair.privateKey;
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "ES256" };
  publicPem = JSON.stringify(jwk);

  const module = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [ProbeController],
  })
    .overrideProvider(TOKEN_KEYS)
    .useValue(createLocalJWKSet({ keys: [jwk] }))
    .overrideProvider(UsersService)
    .useValue({
      signIn: async ({ id }: { id: string }, locale = "uk") =>
        id === deleted ? null : { ...profile(id), locale },
    })
    .overrideProvider(GroupsService)
    .useValue({ hasMembership: async (id: string) => id === memberGuest })
    .compile();

  app = module.createNestApplication();
  app.setGlobalPrefix("api");
  await app.listen(0);
  base = await app.getUrl();
});

afterAll(async () => {
  await app.close();
});

interface Options {
  sub?: string;
  iss?: string;
  aud?: string;
  exp?: string;
  claims?: Record<string, unknown>;
}

const token = ({
  sub = user,
  iss = issuer,
  aud = "authenticated",
  exp = "1h",
  claims,
}: Options = {}) =>
  new SignJWT({ is_anonymous: false, ...claims })
    .setProtectedHeader({ alg: "ES256", kid: "k1" })
    .setSubject(sub)
    .setIssuer(iss)
    .setAudience(aud)
    .setExpirationTime(exp)
    .sign(privateKey);

async function get(path: string, bearer?: string, language?: string) {
  const response = await fetch(`${base}/api/${path}`, {
    headers: {
      ...(bearer && { authorization: `Bearer ${bearer}` }),
      ...(language && { "accept-language": language }),
    },
  });
  return { status: response.status, body: await response.json(), headers: response.headers };
}

describe("auth guard", () => {
  it("lets public routes through without a token", async () => {
    expect((await get("health")).status).toBe(200);
  });

  it.each([
    ["no token", async () => undefined],
    ["garbage", async () => "not-a-token"],
    ["expired", () => token({ exp: "-1m" })],
    ["wrong issuer", () => token({ iss: "http://elsewhere.test/auth/v1" })],
    ["wrong audience", () => token({ aud: "anon" })],
    [
      "unsigned",
      async () =>
        new UnsecuredJWT({ is_anonymous: false }).setSubject(user).setIssuer(issuer).encode(),
    ],
    [
      "signed with the public key as a shared secret",
      () =>
        new SignJWT({ is_anonymous: false })
          .setProtectedHeader({ alg: "HS256", kid: "k1" })
          .setSubject(user)
          .setIssuer(issuer)
          .setAudience("authenticated")
          .setExpirationTime("1h")
          .sign(new TextEncoder().encode(publicPem)),
    ],
    ["a subject that is not a user id", () => token({ sub: "service" })],
    ["a deleted account", () => token({ sub: deleted })],
    ["no guest claim", () => token({ claims: { is_anonymous: undefined } })],
  ])("answers 401 to %s", async (_name, make) => {
    const response = await get("me", await make());

    expect(response.status).toBe(401);
    expect(response.body).toEqual({ code: "UNAUTHENTICATED", message: "Sign in required" });
  });

  it.each([
    ["en", "en"],
    ["uk", "uk"],
    // what a browser sends by itself is not the language of the app
    ["en-US,en;q=0.9", "uk"],
    ["fr", "uk"],
  ])("makes a profile in the language of the app: %s is %s (#43)", async (language, locale) => {
    const { body } = await get("me", await token(), language);
    expect(body).toMatchObject({ locale });
  });

  it("returns the caller's profile and forbids caching it", async () => {
    const response = await get("me", await token());

    expect(response.status).toBe(200);
    expect(response.body).toEqual(profile(user));
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("limits a guest without a group to their own profile", async () => {
    const guest = await token({ sub: loneGuest, claims: { is_anonymous: true } });

    expect((await get("me", guest)).status).toBe(200);
    const refused = await get("probe", guest);
    expect(refused.status).toBe(403);
    expect(refused.body).toMatchObject({ code: "FORBIDDEN" });
  });

  it("lets a guest with a group, and a full account, further", async () => {
    const guest = await token({ sub: memberGuest, claims: { is_anonymous: true } });

    expect((await get("probe", guest)).status).toBe(200);
    expect((await get("probe", await token())).status).toBe(200);
  });
});
