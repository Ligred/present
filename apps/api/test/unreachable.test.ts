import "reflect-metadata";
import { randomUUID } from "node:crypto";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { Logger } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { AppModule } from "../src/app.module.js";
import { isUnreachable } from "../src/database/unreachable.js";
import { TOKEN_KEYS } from "../src/modules/auth/token-verifier.js";

// Real failures of the driver and of the key server: a closed port, and a paused project.

const unavailable = { code: "DATABASE_UNAVAILABLE", message: "Database is unavailable" };
const secret = "correct-horse-battery";
let pair: Awaited<ReturnType<typeof generateKeyPair>>;
let closing: (() => unknown)[] = [];

beforeAll(async () => {
  pair = await generateKeyPair("ES256");
});
afterEach(async () => {
  for (const close of closing) await close();
  closing = [];
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const tokenFrom = (url: string) =>
  new SignJWT({ is_anonymous: false, user_metadata: { name: "Оля" } })
    .setProtectedHeader({ alg: "ES256", kid: "k1" })
    .setSubject(randomUUID())
    .setIssuer(`${url}/auth/v1`)
    .setAudience("authenticated")
    .setExpirationTime("1h")
    .sign(pair.privateKey);

async function signInServer(answer: http.RequestListener) {
  const server = http.createServer(answer);
  closing.push(() => server.close());
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

/** Asks for the caller's profile with a good token, on a database that is not there. */
async function askForMe(supabaseUrl: string, { ownKeys }: { ownKeys: boolean }) {
  vi.stubEnv("DATABASE_URL", `postgresql://someone:${secret}@127.0.0.1:1/none`);
  vi.stubEnv("SUPABASE_URL", supabaseUrl);
  const building = Test.createTestingModule({ imports: [AppModule] });
  if (ownKeys) {
    const jwk = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "ES256" };
    building.overrideProvider(TOKEN_KEYS).useValue(createLocalJWKSet({ keys: [jwk] }));
  }
  const app = (await building.compile()).createNestApplication();
  closing.push(() => app.close());
  app.setGlobalPrefix("api");
  await app.listen(0, "127.0.0.1");
  const response = await fetch(`${await app.getUrl()}/api/me`, {
    headers: { authorization: `Bearer ${await tokenFrom(supabaseUrl)}` },
  });
  return { status: response.status, body: await response.json(), headers: response.headers };
}

describe("while the database sleeps", () => {
  it("every read says so, without a word of how it is reached", async () => {
    const logged: string[] = [];
    const keep = (...parts: unknown[]) => void logged.push(parts.map(String).join(" "));
    vi.spyOn(Logger.prototype, "error").mockImplementation(keep);
    vi.spyOn(Logger, "error").mockImplementation(keep);
    const { status, body, headers } = await askForMe("http://auth.test", { ownKeys: true });
    expect([status, body]).toEqual([503, unavailable]);
    expect(headers.get("cache-control")).toBe("no-store");
    expect(logged.join("\n")).toContain("database is unreachable");
    expect(logged.join("\n")).not.toContain(secret);
  });

  it.each([
    ["is paused", 540, "Project paused"],
    ["fails", 502, "<html>Bad gateway</html>"],
    ["answers something else", 200, "<html>hello</html>"],
    ["has no keys in it", 200, "{}"],
  ])("a good token is not refused when the sign-in server %s", async (_name, code, text) => {
    vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    const { url } = await signInServer((_request, response) => response.writeHead(code).end(text));
    const { status, body } = await askForMe(url, { ownKeys: false });
    // a 401 would sign the person out in the app
    expect([status, body]).toEqual([503, unavailable]);
  });

  it("nor when there is no server at that address", async () => {
    vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    const { url, server } = await signInServer(() => undefined);
    await new Promise((resolve) => server.close(resolve));
    const { status, body } = await askForMe(url, { ownKeys: false });
    expect([status, body]).toEqual([503, unavailable]);
  });
});

describe("what counts as no database", () => {
  const failed = (code: string, message = "") => Object.assign(new Error(message), { code });

  it("is a connection that fails, also inside another error", () => {
    for (const code of ["ECONNREFUSED", "ENOTFOUND", "CONNECT_TIMEOUT", "08006", "57P03"]) {
      expect(isUnreachable(failed(code))).toBe(true);
      expect(isUnreachable(new Error("query failed", { cause: failed(code) }))).toBe(true);
    }
    expect(isUnreachable(failed("XX000", "Tenant or user not found"))).toBe(true);
  });

  it("is not a query that fails", () => {
    const others = [failed("23505"), failed("XX000", "internal"), new Error("no code"), null, "x"];
    expect(others.filter(isUnreachable)).toEqual([]);
  });
});
