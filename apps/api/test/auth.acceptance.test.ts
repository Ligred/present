import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Controller, Delete, Get, Patch, Post, Put, type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { Me } from "@present/contracts";
import {
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  SignJWT,
  UnsecuredJWT,
  type JWK,
} from "jose";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { AppModule } from "../src/app.module.js";
import type { Caller } from "../src/modules/auth/caller.js";
import { TOKEN_KEYS } from "../src/modules/auth/token-verifier.js";
import { GroupsService } from "../src/modules/groups/groups.service.js";
import { UsersService } from "../src/modules/users/users.service.js";

// T006 acceptance: expired, wrong-issuer and unsigned tokens get 401 on every protected route,
// a guest without a group gets 403 everywhere except /me, and the first request creates the
// profile from the name and photo the token carries (US1.1, API side).

const issuer = "http://auth.test/auth/v1";

// a route that is neither /me nor public, with every method a later feature may use
@Controller("acceptance-probe")
class AcceptanceProbeController {
  @Get()
  read() {
    return { status: "ok" };
  }

  @Post()
  create() {
    return { status: "ok" };
  }

  @Put()
  replace() {
    return { status: "ok" };
  }

  @Patch()
  change() {
    return { status: "ok" };
  }

  @Delete()
  remove() {
    return { status: "ok" };
  }
}

// in memory, so the guard and the controller are tested without a database
const profiles = new Map<string, Me>();
const members = new Set<string>();

const users = {
  signIn: async (caller: Caller): Promise<Me> => {
    const created = profiles.get(caller.id) ?? {
      id: caller.id,
      displayName: caller.name,
      avatarUrl: caller.avatarUrl,
      birthday: null,
      locale: "uk" as const,
      isGuest: caller.isGuest,
    };
    profiles.set(caller.id, created);
    return created;
  },
};

let app: INestApplication;
let base: string;
let privateKey: CryptoKey;
let otherKey: CryptoKey;

beforeAll(async () => {
  process.env.SUPABASE_URL = "http://auth.test";
  const pair = await generateKeyPair("ES256");
  privateKey = pair.privateKey;
  otherKey = (await generateKeyPair("ES256")).privateKey;
  const jwk: JWK = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "ES256" };

  const module = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [AcceptanceProbeController],
  })
    .overrideProvider(TOKEN_KEYS)
    .useValue(createLocalJWKSet({ keys: [jwk] }))
    .overrideProvider(UsersService)
    .useValue(users)
    .overrideProvider(GroupsService)
    .useValue({ hasMembership: async (id: string) => members.has(id) })
    .compile();

  app = module.createNestApplication({ logger: false });
  app.setGlobalPrefix("api");
  await app.listen(0, "127.0.0.1");
  base = await app.getUrl();
});

afterAll(async () => {
  await app.close();
});

const now = () => Math.floor(Date.now() / 1000);

interface Claims {
  sub: string;
  iss?: string;
  exp?: string | number;
  metadata?: Record<string, unknown>;
  isAnonymous?: boolean;
}

const sign = (
  { sub, iss = issuer, exp = "1h", metadata = {}, isAnonymous = false }: Claims,
  key = privateKey,
) =>
  new SignJWT({ is_anonymous: isAnonymous, user_metadata: metadata })
    .setProtectedHeader({ alg: "ES256", kid: "k1" })
    .setSubject(sub)
    .setIssuer(iss)
    .setAudience("authenticated")
    .setExpirationTime(exp)
    .sign(key);

/** A token signed for someone else whose subject is edited afterwards. */
async function tampered(sub: string) {
  const [header = "", , signature = ""] = (await sign({ sub: randomUUID() })).split(".");
  const payload = Buffer.from(
    JSON.stringify({
      sub,
      iss: issuer,
      aud: "authenticated",
      exp: now() + 3600,
    }),
  ).toString("base64url");
  return `${header}.${payload}.${signature}`;
}

async function call(method: string, path: string, bearer?: string) {
  const response = await fetch(`${base}/api/${path}`, {
    method,
    headers: bearer ? { authorization: `Bearer ${bearer}` } : {},
  });
  return { status: response.status, body: await response.json() };
}

const protectedRoutes: [method: string, path: string][] = [
  ["GET", "me"],
  ["PATCH", "me"],
  ["GET", "acceptance-probe"],
  ["POST", "acceptance-probe"],
  ["PUT", "acceptance-probe"],
  ["PATCH", "acceptance-probe"],
  ["DELETE", "acceptance-probe"],
];

const untrusted: [string, (sub: string) => Promise<string>][] = [
  ["expired an hour ago", (sub) => sign({ sub, exp: "-1h" })],
  ["expired a second ago", (sub) => sign({ sub, exp: now() - 1 })],
  ["from another project", (sub) => sign({ sub, iss: "http://other.test/auth/v1" })],
  ["from the project's base address", (sub) => sign({ sub, iss: "http://auth.test" })],
  ["with a trailing slash on the issuer", (sub) => sign({ sub, iss: `${issuer}/` })],
  [
    "unsigned, with otherwise valid claims",
    async (sub) =>
      new UnsecuredJWT({ is_anonymous: false })
        .setSubject(sub)
        .setIssuer(issuer)
        .setAudience("authenticated")
        .setExpirationTime("1h")
        .encode(),
  ],
  ["signed by a key the project does not publish", (sub) => sign({ sub }, otherKey)],
  ["with an edited payload", (sub) => tampered(sub)],
];

describe("T006 acceptance: tokens that must not be trusted", () => {
  it("accepts a valid token on every protected route, so a refusal means something", async () => {
    const valid = await sign({ sub: randomUUID() });
    for (const [method, path] of protectedRoutes) {
      const { status } = await call(method, path, valid);
      // PATCH /me without a body is invalid, which still means the token was accepted;
      // Nest answers a POST with 201, which also means the token was accepted
      let accepted = method === "POST" ? 201 : 200;
      if (method === "PATCH" && path === "me") accepted = 400;
      expect(status, `${method} ${path}`).toBe(accepted);
    }
  });

  it.each(untrusted)("answers 401 to a token %s on every route", async (_name, make) => {
    const sub = randomUUID();
    const bearer = await make(sub);

    for (const [method, path] of protectedRoutes) {
      const response = await call(method, path, bearer);
      expect(response.status, `${method} ${path}`).toBe(401);
      expect(response.body).toEqual({ code: "UNAUTHENTICATED", message: "Sign in required" });
    }
    // no profile is created for a token that was refused
    expect(profiles.has(sub)).toBe(false);
  });

  it("answers 401 to an expired guest token too", async () => {
    const sub = randomUUID();
    const response = await call("GET", "me", await sign({ sub, exp: "-1m", isAnonymous: true }));

    expect(response.status).toBe(401);
    expect(profiles.has(sub)).toBe(false);
  });
});

describe("T006 acceptance: a guest without a group", () => {
  const guestToken = (sub: string) => sign({ sub, isAnonymous: true, metadata: { name: "Guest" } });

  it.each(protectedRoutes.filter(([, path]) => path !== "me"))(
    "gets 403 on %s %s",
    async (method, path) => {
      const response = await call(method, path, await guestToken(randomUUID()));

      expect(response.status).toBe(403);
      expect(response.body).toEqual({ code: "FORBIDDEN", message: "Join a group first" });
    },
  );

  it("reads their own profile, reaches PATCH /me and the public routes", async () => {
    const sub = randomUUID();
    const bearer = await guestToken(sub);

    const me = await call("GET", "me", bearer);
    expect(me.status).toBe(200);
    expect(me.body).toMatchObject({ id: sub, displayName: "Guest", isGuest: true });
    // an empty change is refused by the controller (400), not by the guard (403)
    const patch = await call("PATCH", "me", bearer);
    expect(patch.status).toBe(400);
    expect(patch.body).toEqual({ code: "INVALID_REQUEST", message: "Invalid request" });
    expect((await call("GET", "health", bearer)).status).toBe(200);
  });

  it("goes further once in a group, and a full account needs no group", async () => {
    const sub = randomUUID();
    const bearer = await guestToken(sub);
    expect((await call("GET", "acceptance-probe", bearer)).status).toBe(403);

    members.add(sub);
    expect((await call("GET", "acceptance-probe", bearer)).status).toBe(200);
    const account = await sign({ sub: randomUUID() });
    expect((await call("DELETE", "acceptance-probe", account)).status).toBe(200);
  });
});

describe("T006 acceptance: the profile from the first request (US1.1)", () => {
  it("takes the name and photo a Google sign-in puts in the token", async () => {
    const sub = randomUUID();
    const bearer = await sign({
      sub,
      metadata: {
        full_name: "  Olia Example  ",
        avatar_url: "https://images.example.test/olia.png",
        email_verified: true,
      },
    });

    const response = await call("GET", "me", bearer);

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      id: sub,
      displayName: "Olia Example",
      avatarUrl: "https://images.example.test/olia.png",
      birthday: null,
      locale: "uk",
      isGuest: false,
    });
  });

  it("prefers the name given at registration and drops a photo that is not https", async () => {
    const sub = randomUUID();
    const bearer = await sign({
      sub,
      metadata: {
        name: "Оля",
        full_name: "Olia Example",
        avatar_url: "http://images.example.test/a.png",
      },
    });

    expect((await call("GET", "me", bearer)).body).toMatchObject({
      displayName: "Оля",
      avatarUrl: null,
    });
  });
});
