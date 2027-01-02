import "reflect-metadata";
import { randomUUID } from "node:crypto";
import http from "node:http";
import net, { type AddressInfo } from "node:net";
import { ConflictException, Logger, UnauthorizedException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWK } from "jose";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { AppModule } from "../src/app.module.js";
import { isUnreachable } from "../src/database/unreachable.js";
import { TOKEN_KEYS } from "../src/modules/auth/token-verifier.js";

// The real driver against servers that behave badly in every way a sleeping or a broken one can,
// and key servers of the same sort. All of them are on this machine.

const unavailable = { code: "DATABASE_UNAVAILABLE", message: "Database is unavailable" };
const secret = "correct-horse-battery";
let pair: Awaited<ReturnType<typeof generateKeyPair>>;
let jwk: JWK;
let closing: (() => unknown)[] = [];
let logged: string[];

beforeAll(async () => {
  pair = await generateKeyPair("ES256");
  jwk = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "ES256" };
});
beforeEach(() => {
  logged = [];
  const keep = (...parts: unknown[]) => void logged.push(parts.map(String).join(" "));
  vi.spyOn(Logger.prototype, "error").mockImplementation(keep);
  vi.spyOn(Logger, "error").mockImplementation(keep);
});
afterEach(async () => {
  for (const close of closing.toReversed()) await close();
  closing = [];
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

async function listening(server: net.Server) {
  const sockets = new Set<net.Socket>();
  server.on("connection", (socket) => {
    sockets.add(socket);
    socket.on("error", () => undefined);
  });
  closing.push(() => {
    for (const socket of sockets) socket.destroy();
    server.close();
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return (server.address() as AddressInfo).port;
}

const token = (issuer: string, { kid = "k1", key = pair.privateKey, until = "1h" } = {}) =>
  new SignJWT({ is_anonymous: false, user_metadata: { name: "Оля" } })
    .setProtectedHeader({ alg: "ES256", kid })
    .setSubject(randomUUID())
    .setIssuer(`${issuer}/auth/v1`)
    .setAudience("authenticated")
    .setExpirationTime(until)
    .sign(key);

/** The whole API; with `authUrl` it fetches its keys there, otherwise it has them. */
async function start(databasePort: number, authUrl?: string) {
  const issuer = authUrl ?? "http://auth.test";
  vi.stubEnv("DATABASE_URL", `postgresql://someone:${secret}@127.0.0.1:${databasePort}/none`);
  vi.stubEnv("SUPABASE_URL", issuer);
  const building = Test.createTestingModule({ imports: [AppModule] });
  if (!authUrl) {
    building.overrideProvider(TOKEN_KEYS).useValue(createLocalJWKSet({ keys: [jwk] }));
  }
  const app = (await building.compile()).createNestApplication();
  closing.push(() => app.close());
  app.setGlobalPrefix("api");
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();
  // an empty one is somebody signed out, who sends none
  return async (bearer?: string, method = "GET", path = "me") => {
    const response = await fetch(`${base}/api/${path}`, {
      method,
      headers: {
        ...(bearer !== "" && { authorization: `Bearer ${bearer ?? (await token(issuer))}` }),
        "content-type": "application/json",
      },
      ...(method !== "GET" && { body: "{}" }),
    });
    return { status: response.status, text: await response.text(), headers: response.headers };
  };
}

/** What Postgres, and a pooler before it, sends when it refuses a connection. */
function refusal(code: string, message: string) {
  const said = { S: "FATAL", V: "FATAL", C: code, M: message };
  const text = Object.entries(said).map(([name, value]) => `${name}${value}\0`);
  const fields = Buffer.from(`${text.join("")}\0`);
  const head = Buffer.alloc(5);
  head.write("E");
  head.writeInt32BE(fields.length + 4, 1);
  return Buffer.concat([head, fields]);
}

describe("a database that is asleep, starting, stopping or cut off", () => {
  const servers: [string, (socket: net.Socket) => void][] = [
    ["resets the connection", (socket) => socket.resetAndDestroy()],
    ["is starting", (socket) => refuse(socket, "57P03", "the database system is starting up")],
    ["is stopping", (socket) => refuse(socket, "57P01", "terminating connection")],
    ["has crashed", (socket) => refuse(socket, "57P02", "terminating connection")],
    ["is paused", (socket) => refuse(socket, "XX000", "Tenant or user not found")],
    [
      "is paused, in newer words",
      (socket) => refuse(socket, "XX000", "(ENOTFOUND) tenant/user someone.ref not found"),
    ],
  ];
  function refuse(socket: net.Socket, code: string, message: string) {
    socket.once("data", () => socket.end(refusal(code, message)));
  }

  it.each(servers)(
    "that %s is a 503 on reads and writes, and names nothing",
    async (_name, act) => {
      const ask = await start(await listening(net.createServer(act)));
      for (const [method, path] of [
        ["GET", "me"],
        ["GET", "health/db"],
        ["POST", "link-preview"],
        ["DELETE", "me"],
      ] as const) {
        const { status, text, headers } = await ask(undefined, method, path);
        expect([method, path, status]).toEqual([method, path, 503]);
        expect(JSON.parse(text)).toEqual(unavailable);
        expect(headers.get("cache-control")).toBe("no-store");
        expect(headers.get("retry-after")).toBeNull();
      }
      expect(logged.join("\n")).not.toMatch(new RegExp(`${secret}|someone|127\\.0\\.0\\.1|Tenant`));
    },
  );

  it("a port on which nobody listens is one as well, for somebody signed out too", async () => {
    const ask = await start(1);
    expect((await ask(undefined, "GET", "health/db")).status).toBe(503);
    const preview = await ask("", "POST", "invites/preview");
    // the body is judged before the database, and neither is an answer of the token
    expect([400, 503]).toContain(preview.status);
    expect((await ask("", "GET", "me")).status).toBe(401);
    expect((await ask("x.y.z")).status).toBe(401);
  });
});

describe("a database that is there but refuses", () => {
  // waiting would never help, and "waking up" would hide it
  it.each([
    ["the password", "28P01", "password authentication failed"],
    ["the name", "3D000", "database does not exist"],
  ])("%s is not said to be asleep", async (_name, code, message) => {
    const port = await listening(
      net.createServer((socket) => socket.once("data", () => socket.end(refusal(code, message)))),
    );
    const { status, text } = await (await start(port))();
    expect(status).toBe(500);
    expect(text).not.toContain(message);
  });
});

describe("the key server", () => {
  const keysAt = async (answer: http.RequestListener) =>
    `http://127.0.0.1:${await listening(http.createServer(answer))}`;
  const keys: http.RequestListener = (_request, response) =>
    response.setHeader("content-type", "application/json").end(JSON.stringify({ keys: [jwk] }));

  it.each<[string, http.RequestListener]>([
    ["hangs up", (request) => request.socket.destroy()],
    [
      "breaks off",
      (_request, response) => response.writeHead(200).write('{"keys":[', () => response.destroy()),
    ],
    ["leads elsewhere", (_request, response) => response.writeHead(302, { location: "/" }).end()],
    ["is busy", (_request, response) => response.writeHead(429).end()],
    ["says nothing", (_request, response) => response.writeHead(204).end()],
    ["gives a list", (_request, response) => response.end("[]")],
    ["gives null", (_request, response) => response.end("null")],
  ])("that %s signs nobody out", async (_name, answer) => {
    const { status, text } = await (await start(1, await keysAt(answer)))();
    expect([status, text && JSON.parse(text)]).toEqual([503, unavailable]);
  });

  it("that is slow is not waited for longer than five seconds", async () => {
    const real = AbortSignal.timeout.bind(AbortSignal);
    const clock = vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => real(ms / 50));
    const ask = await start(1, await keysAt(() => undefined));
    expect((await ask()).status).toBe(503);
    expect(clock).toHaveBeenCalledWith(5000);
  });

  it("is asked again after it failed, so everybody is let in once it is awake", async () => {
    let answer: http.RequestListener = (_request, response) => response.writeHead(540).end();
    const url = await keysAt((request, response) => answer(request, response));
    const ask = await start(1, url);
    expect((await ask()).status).toBe(503);
    answer = keys;
    // past the token now, and it is the database that is not there
    expect((await ask()).status).toBe(503);
    expect((await ask(await token("http://other.test"))).status).toBe(401);
  });

  it("makes no bad token good, asleep or awake", async () => {
    const stranger = (await generateKeyPair("ES256")).privateKey;
    const url = await keysAt(keys);
    const ask = await start(1, url);
    for (const bad of [
      await token(url, { key: stranger }),
      await token(url, { kid: "k2" }),
      await token(url, { until: "-1h" }),
      "garbage",
    ]) {
      const { status, text } = await ask(bad);
      expect([status, JSON.parse(text).code]).toEqual([401, "UNAUTHENTICATED"]);
    }
  });
});

describe("what counts as no database", () => {
  const failed = (code: unknown, message = "") => Object.assign(new Error(message), { code });

  it("also when it lies several errors deep, or several addresses were tried", () => {
    const deep = new Error("a", { cause: new Error("b", { cause: failed("ECONNRESET") }) });
    const many = Object.assign(new AggregateError([failed("ECONNREFUSED")]), {
      code: "ECONNREFUSED",
    });
    expect([deep, many, failed("08001"), failed("08P01")].map(isUnreachable)).toEqual([
      true,
      true,
      true,
      true,
    ]);
  });

  it("is nothing that the database itself, or the API, has to say", () => {
    const codes = [
      "23505", // a duplicate
      "23503", // a reference to nothing
      "40001", // two transactions at once
      "40P01", // a deadlock
      "42601", // a mistake in the query
      "42P01", // no such table
      "22P02", // no such value
      "25006", // read only
      "57014", // cancelled
      "28P01", // a wrong password
      "0800", // not a code of five
      "080061",
      "x08006",
      "NOT_TAGGED_CALL",
      "UNSAFE_TRANSACTION",
      "ERR_INVALID_URL",
      "ENOENT",
    ];
    expect(codes.filter((code) => isUnreachable(failed(code)))).toEqual([]);
    const others = [
      failed(8006),
      failed(undefined),
      failed({ toString: () => "ECONNREFUSED" }),
      failed("XX000", "could not open relation"),
      failed("23505", "Tenant or user not found"),
      new ConflictException({ code: "ECONNREFUSED" }),
      new UnauthorizedException(),
      new TypeError("fetch failed"),
      { code: "ECONNREFUSED" },
      "ECONNREFUSED",
      undefined,
    ];
    expect(others.filter(isUnreachable)).toEqual([]);
  });
});
