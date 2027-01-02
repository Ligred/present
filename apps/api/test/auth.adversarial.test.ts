import "reflect-metadata";
import {
  Controller,
  Delete,
  Get,
  Logger,
  Patch,
  Post,
  Put,
  RequestMethod,
  type INestApplication,
} from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { displayNameMaxLength, type UpdateMe } from "@present/contracts";
import {
  base64url,
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  SignJWT,
  type JWK,
  type JWTHeaderParameters,
  type JWTPayload,
} from "jose";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vite-plus/test";
import { AppModule } from "../src/app.module.js";
import type { Caller } from "../src/modules/auth/caller.js";
import { ALLOWS_GROUPLESS_GUEST, IS_OPTIONAL, IS_PUBLIC } from "../src/modules/auth/decorators.js";
import { TOKEN_KEYS } from "../src/modules/auth/token-verifier.js";
import { GroupsService } from "../src/modules/groups/groups.service.js";
import { UsersService } from "../src/modules/users/users.service.js";

const issuer = "http://auth.test/auth/v1";
const user = "00000000-0000-4000-8000-000000000011";
const other = "00000000-0000-4000-8000-000000000012";
const loneGuest = "00000000-0000-4000-8000-000000000013";
const memberGuest = "00000000-0000-4000-8000-000000000014";
const deleted = "00000000-0000-4000-8000-000000000015";
const failing = "00000000-0000-4000-8000-000000000016";
const email = "olia.private@example.test";

// FR-013 also opens accepting an invite to such a guest; that route arrives with T014
const openToGrouplessGuests = ["/api/me", "/api/invites/accept"];

const unauthenticated = { code: "UNAUTHENTICATED", message: "Sign in required" };
const forbidden = { code: "FORBIDDEN", message: "Join a group first" };
const invalid = { code: "INVALID_REQUEST", message: "Invalid request" };

let probeCalls = 0;

@Controller("probe")
class ProbeController {
  @Get()
  read() {
    probeCalls += 1;
    return { status: "ok" };
  }

  @Post()
  create() {
    probeCalls += 1;
    return { status: "ok" };
  }

  @Put(":id")
  replace() {
    probeCalls += 1;
    return { status: "ok" };
  }

  @Patch(":id")
  change() {
    probeCalls += 1;
    return { status: "ok" };
  }

  @Delete(":id")
  remove() {
    probeCalls += 1;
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

const signedIn: Caller[] = [];
const updates: [string, UpdateMe][] = [];
let logged: string[] = [];

let app: INestApplication;
let base: string;
let esKey: CryptoKey;
let rsKey: CryptoKey;
let strangerKey: CryptoKey;
let esJwk: JWK;
let rsJwk: JWK;
let strangerJwk: JWK;

beforeAll(async () => {
  process.env.SUPABASE_URL = "http://auth.test";
  const es = await generateKeyPair("ES256");
  const rs = await generateKeyPair("RS256");
  const stranger = await generateKeyPair("ES256");
  esKey = es.privateKey;
  rsKey = rs.privateKey;
  strangerKey = stranger.privateKey;
  esJwk = { ...(await exportJWK(es.publicKey)), kid: "k1", alg: "ES256" };
  rsJwk = { ...(await exportJWK(rs.publicKey)), kid: "k2", alg: "RS256" };
  strangerJwk = { ...(await exportJWK(stranger.publicKey)), kid: "k1", alg: "ES256" };

  const module = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [ProbeController],
  })
    .overrideProvider(TOKEN_KEYS)
    .useValue(createLocalJWKSet({ keys: [esJwk, rsJwk] }))
    .overrideProvider(UsersService)
    .useValue({
      signIn: async (caller: Caller) => {
        signedIn.push(caller);
        if (caller.id === failing) throw new Error("database unavailable");
        return caller.id === deleted ? null : profile(caller.id);
      },
      update: async (id: string, changes: UpdateMe) => {
        updates.push([id, changes]);
        return { ...profile(id), ...changes };
      },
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

beforeEach(() => {
  signedIn.length = 0;
  updates.length = 0;
  probeCalls = 0;
  logged = [];
  const capture = (...parts: unknown[]) => {
    logged.push(parts.map((part) => (part instanceof Error ? part.stack : String(part))).join(" "));
  };
  for (const level of ["error", "warn", "log", "debug", "verbose", "fatal"] as const) {
    vi.spyOn(Logger.prototype, level).mockImplementation(capture);
  }
  for (const level of ["error", "warn", "log", "info", "debug"] as const) {
    vi.spyOn(console, level).mockImplementation(capture);
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

const now = () => Math.floor(Date.now() / 1000);

/** What the auth server puts in an access token, valid for an hour. */
const claims = (overrides: JWTPayload = {}): JWTPayload => ({
  sub: user,
  iss: issuer,
  aud: "authenticated",
  exp: now() + 3600,
  role: "authenticated",
  is_anonymous: false,
  email,
  user_metadata: { email, name: "Olia" },
  ...overrides,
});

const without = (payload: JWTPayload, name: string): JWTPayload =>
  Object.fromEntries(Object.entries(payload).filter(([key]) => key !== name));

const sign = (
  payload: JWTPayload,
  header: Partial<JWTHeaderParameters> = {},
  key: CryptoKey | Uint8Array = esKey,
) => new SignJWT(payload).setProtectedHeader({ alg: "ES256", kid: "k1", ...header }).sign(key);

const part = (value: object) => base64url.encode(JSON.stringify(value));

const forged = (header: object, payload: JWTPayload, signature = "") =>
  `${part(header)}.${part(payload)}.${signature}`;

const secret = (text: string) => new TextEncoder().encode(text);

interface Answer {
  status: number;
  text: string;
  body: unknown;
}

async function call(
  method: string,
  path: string,
  authorization?: string,
  body?: string,
): Promise<Answer> {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(authorization !== undefined && { authorization }),
      "content-type": "application/json",
    },
    ...(method !== "GET" && { body: body ?? "{}" }),
  });
  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    // not JSON
  }
  return { status: response.status, text, body: parsed };
}

const bearer = (token: string) => `Bearer ${token}`;

describe("tokens that must not be trusted", () => {
  const untrusted: [string, () => Promise<string>][] = [
    ["alg none", async () => forged({ alg: "none" }, claims())],
    ["alg None with a key id", async () => forged({ alg: "None", kid: "k1" }, claims())],
    ["alg NONE", async () => forged({ alg: "NONE", typ: "JWT" }, claims())],
    [
      "alg none carrying a real signature",
      async () => {
        const real = (await sign(claims())).split(".")[2] ?? "";
        return forged({ alg: "none", kid: "k1" }, claims(), real);
      },
    ],
    ["no header algorithm", async () => forged({ kid: "k1" }, claims())],
    [
      "HS256 signed with the local auth server's well-known default secret",
      () =>
        sign(
          claims(),
          { alg: "HS256" },
          secret("super-secret-jwt-token-with-at-least-32-characters-long"),
        ),
    ],
    [
      "HS256 signed with the EC public key as text",
      () => sign(claims(), { alg: "HS256" }, secret(JSON.stringify(esJwk))),
    ],
    [
      "HS384 signed with the EC public key as text",
      () => sign(claims(), { alg: "HS384" }, secret(JSON.stringify(esJwk))),
    ],
    [
      "HS512 signed with the EC public key as text",
      () => sign(claims(), { alg: "HS512" }, secret(JSON.stringify(esJwk))),
    ],
    [
      "HS256 signed with the RSA public key as text",
      () => sign(claims(), { alg: "HS256", kid: "k2" }, secret(JSON.stringify(rsJwk))),
    ],
    [
      "HS256 signed with the RSA modulus",
      () => sign(claims(), { alg: "HS256", kid: "k2" }, secret(rsJwk.n ?? "")),
    ],
    [
      "a key that is not in the key set, claiming its key id",
      () => sign(claims(), {}, strangerKey),
    ],
    [
      "a key that is not in the key set, with no key id",
      () => sign(claims(), { kid: undefined }, strangerKey),
    ],
    ["an unknown key id", () => sign(claims(), { kid: "k9" })],
    ["the key id of the RSA key on an EC signature", () => sign(claims(), { kid: "k2" })],
    [
      "a foreign key embedded in the header",
      () =>
        sign(
          claims(),
          { jwk: { kty: "EC", crv: "P-256", x: strangerJwk.x, y: strangerJwk.y } },
          strangerKey,
        ),
    ],
    [
      "a foreign key set named in the header",
      () => sign(claims(), { jku: "https://evil.example/keys.json" }, strangerKey),
    ],
    [
      "a foreign RSA key claiming the RSA key id",
      async () => {
        const foreign = await generateKeyPair("RS256");
        return sign(claims(), { alg: "RS256", kid: "k2" }, foreign.privateKey);
      },
    ],
    [
      "a real signature marked with an algorithm the key set does not use",
      async () => {
        const [, payload = "", signature = ""] = (await sign(claims())).split(".");
        return `${part({ alg: "ES384", kid: "k1" })}.${payload}.${signature}`;
      },
    ],
    [
      "a payload changed after signing",
      async () => {
        const [header = "", , signature = ""] = (await sign(claims())).split(".");
        return `${header}.${part(claims({ sub: other }))}.${signature}`;
      },
    ],
    [
      "a broken signature",
      async () => {
        const [header = "", payload = "", signature = ""] = (await sign(claims())).split(".");
        const flipped = signature[10] === "A" ? "B" : "A";
        return `${header}.${payload}.${signature.slice(0, 10)}${flipped}${signature.slice(11)}`;
      },
    ],
    ["no signature", async () => `${(await sign(claims())).split(".").slice(0, 2).join(".")}.`],
    ["audience anon", () => sign(claims({ aud: "anon" }))],
    ["audience service_role", () => sign(claims({ aud: "service_role" }))],
    ["audience in another case", () => sign(claims({ aud: "Authenticated" }))],
    ["an audience list without the app", () => sign(claims({ aud: ["anon", "public"] }))],
    ["no audience", () => sign(without(claims(), "aud"))],
    ["another issuer", () => sign(claims({ iss: "http://elsewhere.test/auth/v1" }))],
    ["the issuer with a trailing slash", () => sign(claims({ iss: `${issuer}/` }))],
    ["the issuer without its path", () => sign(claims({ iss: "http://auth.test" }))],
    ["the issuer over https", () => sign(claims({ iss: "https://auth.test/auth/v1" }))],
    ["no issuer", () => sign(without(claims(), "iss"))],
    ["no subject", () => sign(without(claims(), "sub"))],
    ["an empty subject", () => sign(claims({ sub: "" }))],
    ["a subject that is a role", () => sign(claims({ sub: "service_role" }))],
    ["a subject with a user id inside", () => sign(claims({ sub: ` ${user}` }))],
    ["no expiry", () => sign(without(claims(), "exp"))],
    ["an expiry a minute ago", () => sign(claims({ exp: now() - 60 }))],
    ["an expiry at the epoch", () => sign(claims({ exp: 0 }))],
    [
      "an expiry written as text",
      () => sign(Object.assign(without(claims(), "exp"), { exp: "9999999999" })),
    ],
    ["not valid until an hour from now", () => sign(claims({ nbf: now() + 3600 }))],
  ];

  it.each(untrusted)("answers 401 to %s and creates no profile", async (_name, make) => {
    const token = await make();

    for (const [method, path] of [
      ["GET", "/api/me"],
      ["PATCH", "/api/me"],
      ["GET", "/api/probe"],
    ] as const) {
      const response = await call(method, path, bearer(token), '{"locale":"en"}');
      expect(response.status, `${method} ${path}`).toBe(401);
      expect(response.body).toEqual(unauthenticated);
    }
    expect(signedIn).toEqual([]);
    expect(updates).toEqual([]);
    expect(probeCalls).toBe(0);
  });

  it("still accepts a genuine token from either key, so the cases above fail for their reason", async () => {
    const es = await call("GET", "/api/me", bearer(await sign(claims())));
    const rs = await call(
      "GET",
      "/api/me",
      bearer(await sign(claims(), { alg: "RS256", kid: "k2" }, rsKey)),
    );

    expect(es.status).toBe(200);
    expect(rs.status).toBe(200);
    expect(signedIn.map(({ id }) => id)).toEqual([user, user]);
  });
});

describe("malformed Authorization headers", () => {
  const headers: [string, (valid: string, expired: string) => string][] = [
    ["the scheme alone", () => "Bearer"],
    ["a token with no scheme", (valid) => valid],
    ["another scheme", (valid) => `Basic ${valid}`],
    ["a token scheme", (valid) => `Token ${valid}`],
    ["the scheme twice", (valid) => `Bearer Bearer ${valid}`],
    ["text after the token", (valid) => `Bearer ${valid} extra`],
    ["two tokens", (valid) => `Bearer ${valid}, Bearer ${valid}`],
    ["a tab instead of a space", (valid) => `Bearer\t${valid}`],
    ["a token with a trailing dot", (valid) => `Bearer ${valid}.`],
    ["only dots", () => "Bearer .."],
    ["empty parts", () => "Bearer ..."],
    ["twelve kilobytes of noise", () => `Bearer ${"a".repeat(12_000)}`],
    ["twelve kilobytes of dotted noise", () => `Bearer ${"ab.".repeat(4_000)}`],
    ["an expired token in lower case", (_valid, expired) => `bearer ${expired}`],
    ["an expired token in upper case", (_valid, expired) => `BEARER ${expired}`],
    ["an expired token after two spaces", (_valid, expired) => `Bearer  ${expired}`],
  ];

  it.each(headers)("answers 401 to %s", async (_name, make) => {
    const valid = await sign(claims());
    const expired = await sign(claims({ exp: now() - 60 }));

    const response = await call("GET", "/api/me", make(valid, expired));

    expect(response.status).toBe(401);
    expect(response.body).toEqual(unauthenticated);
    expect(signedIn).toEqual([]);
  });
});

describe("a guest token", () => {
  interface Route {
    method: string;
    path: string;
    isPublic: boolean;
    isOptional: boolean;
    allowsGrouplessGuest: boolean;
  }

  const read = (key: string, target: object): unknown => Reflect.getMetadata(key, target);

  function controllersOf(module: object, seen = new Set<object>()): object[] {
    if (seen.has(module)) return [];
    seen.add(module);
    const list = (key: string) => (read(key, module) ?? []) as object[];
    return [
      ...list("controllers"),
      ...list("imports").flatMap((imported) => controllersOf(imported, seen)),
    ];
  }

  const join = (...parts: unknown[]) =>
    parts
      .map((piece) => String(piece ?? "").replace(/^\/+|\/+$/g, ""))
      .filter(Boolean)
      .join("/");

  function routesOf(controller: object): Route[] {
    const prototype = (controller as { prototype: Record<string, unknown> }).prototype;
    return Object.getOwnPropertyNames(prototype).flatMap((name): Route[] => {
      const handler = prototype[name];
      if (typeof handler !== "function") return [];
      const method = read("method", handler);
      if (typeof method !== "number") return [];
      const flag = (key: string) => Boolean(read(key, handler) ?? read(key, controller));
      return [
        {
          method: RequestMethod[method] ?? "GET",
          path: `/api/${join(read("path", controller), read("path", handler))}`.replace(
            /:\w+/g,
            other,
          ),
          isPublic: flag(IS_PUBLIC),
          isOptional: flag(IS_OPTIONAL),
          allowsGrouplessGuest: flag(ALLOWS_GROUPLESS_GUEST),
        },
      ];
    });
  }

  const routes = [...controllersOf(AppModule), ProbeController].flatMap(routesOf);
  const optional = routes.filter((route) => route.isOptional);
  const guarded = routes.filter((route) => !route.isPublic && !route.isOptional);
  const label = (route: Route) => `${route.method} ${route.path}`;

  it("finds the app's routes, so the sweeps below cover something", () => {
    expect(guarded.map(label)).toEqual(
      expect.arrayContaining([
        "GET /api/me",
        "PATCH /api/me",
        "GET /api/probe",
        `DELETE /api/probe/${other}`,
      ]),
    );
  });

  it("is asked for no session only where a link is opened (US2.2, US3, FR-004)", async () => {
    expect(optional.map(label)).toEqual(["POST /api/invites/preview", "POST /api/shared"]);
    const expired = await sign(claims({ exp: now() - 60 }));

    for (const { path } of optional) {
      expect((await call("POST", path)).status, path).toBe(400);
      expect((await call("POST", path, bearer(expired))).status, path).toBe(401);
    }
  });

  it("is let past the group check only on the routes FR-013 allows", () => {
    const open = guarded.filter((route) => route.allowsGrouplessGuest).map((route) => route.path);

    for (const path of open) expect(openToGrouplessGuests).toContain(path);
  });

  it.each(guarded.map((route) => [label(route), route] as const))(
    "without a group: %s",
    async (_name, route) => {
      const guest = await sign(claims({ sub: loneGuest, is_anonymous: true }));

      const response = await call(route.method, route.path, bearer(guest));

      // PATCH /me is closed to them since batch 7 (FR-013)
      if (openToGrouplessGuests.includes(route.path) && label(route) !== "PATCH /api/me") {
        expect(response.status).not.toBe(401);
        expect(response.status).not.toBe(403);
      } else {
        expect(response.status).toBe(403);
        expect(response.body).toEqual(forbidden);
      }
      expect(probeCalls).toBe(0);
    },
  );

  it.each(guarded.map((route) => [label(route), route] as const))(
    "with no token or an expired one: %s answers 401",
    async (_name, route) => {
      const expired = await sign(claims({ exp: now() - 60 }));

      expect((await call(route.method, route.path)).status).toBe(401);
      expect((await call(route.method, route.path, bearer(expired))).status).toBe(401);
      expect(probeCalls).toBe(0);
    },
  );

  it.each([
    ["the guest claim as text", "true"],
    ["the guest claim as a number", 1],
    ["the guest claim as null", null],
    ["the guest claim as a list", [true]],
  ])("with %s never unlocks the app for a guest without a group", async (_name, value) => {
    const guest = await sign(claims({ sub: loneGuest, is_anonymous: value }));

    for (const method of ["GET", "POST"]) {
      const response = await call(method, "/api/probe", bearer(guest));
      expect([401, 403]).toContain(response.status);
    }
    expect(probeCalls).toBe(0);
  });

  it("belonging to a group opens every probe route, so the 403s above come from the group check", async () => {
    const guest = await sign(claims({ sub: memberGuest, is_anonymous: true }));

    for (const route of guarded.filter(({ path }) => path.startsWith("/api/probe"))) {
      const { status } = await call(route.method, route.path, bearer(guest));
      expect(status, label(route)).toBeGreaterThanOrEqual(200);
      expect(status, label(route)).toBeLessThan(300);
    }
  });
});

describe("PATCH /api/me", () => {
  const patch = async (body: string, sub = user) =>
    call("PATCH", "/api/me", bearer(await sign(claims({ sub }))), body);

  it.each([
    ["31 February", '{"birthday":{"day":31,"month":2}}'],
    ["30 February", '{"birthday":{"day":30,"month":2}}'],
    ["31 April", '{"birthday":{"day":31,"month":4}}'],
    ["31 November", '{"birthday":{"day":31,"month":11}}'],
    ["day 32", '{"birthday":{"day":32,"month":1}}'],
    ["day 0", '{"birthday":{"day":0,"month":1}}'],
    ["a negative day", '{"birthday":{"day":-1,"month":1}}'],
    ["month 0", '{"birthday":{"day":1,"month":0}}'],
    ["month 13", '{"birthday":{"day":1,"month":13}}'],
    ["a negative month", '{"birthday":{"day":1,"month":-12}}'],
    ["a fractional day", '{"birthday":{"day":1.5,"month":1}}'],
    ["an infinite day", '{"birthday":{"day":1e400,"month":1}}'],
    ["a day without a month", '{"birthday":{"day":5}}'],
    ["a month without a day", '{"birthday":{"month":5}}'],
    ["an empty birthday", '{"birthday":{}}'],
    ["a day and month as text", '{"birthday":{"day":"5","month":"5"}}'],
    ["a birthday as text", '{"birthday":"05-05"}'],
    ["a birthday as a number", '{"birthday":505}'],
    ["a birthday as a list", '{"birthday":[5,5]}'],
    ["a birthday with a year", '{"birthday":{"day":5,"month":5,"year":1990}}'],
    ["a birthday with an unknown field", '{"birthday":{"day":5,"month":5,"x":1}}'],
    ["another user's id", `{"id":"${other}","displayName":"Somebody"}`],
    ["the guest flag", '{"isGuest":false}'],
    ["a photo over http", '{"avatarUrl":"http://img.example/a.png"}'],
    ["a photo that is a script", '{"avatarUrl":"javascript:alert(1)"}'],
    ["a photo inside the address", '{"avatarUrl":"data:image/png;base64,AA=="}'],
    ["an empty photo", '{"avatarUrl":""}'],
    ["an unknown field beside a valid one", '{"locale":"en","role":"admin"}'],
    ["an empty name", '{"displayName":""}'],
    ["a name of spaces", '{"displayName":"   "}'],
    ["a name of tabs and line breaks", '{"displayName":"\\t\\n\\r"}'],
    [
      "a name one character too long",
      JSON.stringify({ displayName: "a".repeat(displayNameMaxLength + 1) }),
    ],
    ["a name of half a megabyte", JSON.stringify({ displayName: "я".repeat(300_000) })],
    ["a name as a number", '{"displayName":42}'],
    ["a name as an object", '{"displayName":{"first":"Olia"}}'],
    ["another locale", '{"locale":"de"}'],
    ["a locale in another case", '{"locale":"EN"}'],
    ["nothing to change", "{}"],
    ["null", "null"],
    ["a list", "[]"],
    ["a string", '"hello"'],
    ["a number", "42"],
  ])("refuses %s with 400 and changes nothing", async (_name, body) => {
    const response = await patch(body);

    expect([400, 413]).toContain(response.status);
    // a bare JSON value is refused by the body parser before the contract sees it
    if (response.status === 400 && /^[[{]/.test(body)) expect(response.body).toEqual(invalid);
    expect(updates).toEqual([]);
  });

  it.each([
    ["29 February", '{"birthday":{"day":29,"month":2}}', { birthday: { day: 29, month: 2 } }],
    ["31 December", '{"birthday":{"day":31,"month":12}}', { birthday: { day: 31, month: 12 } }],
    ["1 January", '{"birthday":{"day":1,"month":1}}', { birthday: { day: 1, month: 1 } }],
    ["a cleared birthday", '{"birthday":null}', { birthday: null }],
    ["a Cyrillic name with an emoji", '{"displayName":"  Оля 🎁  "}', { displayName: "Оля 🎁" }],
    [
      "a name of the longest length",
      JSON.stringify({ displayName: "a".repeat(displayNameMaxLength) }),
      { displayName: "a".repeat(displayNameMaxLength) },
    ],
  ])("accepts %s", async (_name, body, expected) => {
    const response = await patch(body);

    expect(response.status).toBe(200);
    expect(updates).toEqual([[user, expected]]);
  });

  it("changes only the caller's own profile, whatever the address or query names", async () => {
    const token = await sign(claims());

    const response = await call(
      "PATCH",
      `/api/me?id=${other}&userId=${other}`,
      bearer(token),
      '{"locale":"en"}',
    );

    expect(response.status).toBe(200);
    expect(updates).toEqual([[user, { locale: "en" }]]);
  });

  it("does not let a __proto__ key through or pollute objects", async () => {
    const response = await patch('{"__proto__":{"isGuest":false,"id":"x"},"locale":"en"}');

    expect([200, 400]).toContain(response.status);
    for (const [, changes] of updates) expect(changes).toEqual({ locale: "en" });
    expect(({} as Record<string, unknown>).isGuest).toBeUndefined();
  });

  it("is refused to a deleted account", async () => {
    const response = await patch('{"locale":"en"}', deleted);

    expect(response.status).toBe(401);
    expect(updates).toEqual([]);
  });
});

describe("what a token's own text can do", () => {
  it("cuts an oversized name to the profile limit", async () => {
    const token = await sign(claims({ user_metadata: { name: "Я".repeat(1_000) } }));

    expect((await call("GET", "/api/me", bearer(token))).status).toBe(200);
    expect(signedIn[0]?.name.length).toBeLessThanOrEqual(displayNameMaxLength);
  });

  it("keeps the email out of what the guard passes on", async () => {
    const token = await sign(claims({ user_metadata: { email, name: email, full_name: email } }));

    await call("GET", "/api/me", bearer(token));

    expect(signedIn).toHaveLength(1);
    expect(Object.keys(signedIn[0] ?? {})).not.toContain("email");
  });
});

describe("responses and logs", () => {
  it("carry no token or email, also when the request fails inside", async () => {
    const tokens = [
      await sign(claims()),
      await sign(claims({ exp: now() - 60 })),
      await sign(claims({ aud: "anon" })),
      await sign(claims(), {}, strangerKey),
      forged({ alg: "none" }, claims()),
      await sign(claims({ sub: loneGuest, is_anonymous: true })),
      await sign(claims({ sub: failing })),
      await sign(claims({ sub: deleted })),
    ];
    const answers: Answer[] = [];
    for (const token of tokens) {
      answers.push(await call("GET", "/api/me", bearer(token)));
      answers.push(await call("GET", "/api/probe", bearer(token)));
      answers.push(
        await call("PATCH", "/api/me", bearer(token), '{"birthday":{"day":31,"month":2}}'),
      );
    }

    expect(answers.map(({ status }) => status)).toContain(500);
    const seen = [...answers.map(({ text }) => text), ...logged].join("\n");
    expect(seen).not.toContain(email);
    for (const token of tokens) {
      expect(seen).not.toContain(token);
      for (const piece of token.split(".").filter((segment) => segment.length > 16)) {
        expect(seen).not.toContain(piece);
      }
    }
    expect(seen.toLowerCase()).not.toContain("bearer");
  });
});
