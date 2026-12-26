import "reflect-metadata";
import { randomUUID } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import {
  createLocalJWKSet,
  exportJWK,
  generateKeyPair,
  SignJWT,
  type JWK,
  type JWTPayload,
} from "jose";
import { AppModule } from "../../src/app.module.js";
import { AuthAdmin } from "../../src/modules/account/auth-admin.js";
import { TOKEN_KEYS } from "../../src/modules/auth/token-verifier.js";
import { createTestDatabase } from "./test-database.js";

const issuer = "http://auth.test/auth/v1";

export interface Person {
  id: string;
  token: string;
}

/** The whole API on its own database, with tokens signed by a key only the test holds. */
export async function startApi() {
  const testDatabase = await createTestDatabase();
  process.env.DATABASE_URL = testDatabase.url;
  process.env.SUPABASE_URL = "http://auth.test";
  process.env.CRON_SECRET = "cron-test-secret";
  process.env.APP_ENCRYPTION_KEY = Buffer.alloc(32, 7).toString("base64");
  // stands in for the auth server's admin API
  const auth = {
    deleted: [] as string[],
    anonymous: [] as { id: string; createdAt: Date }[],
    ensureConfigured() {},
    async deleteUser(id: string) {
      auth.deleted.push(id);
    },
    async anonymousUsers() {
      return auth.anonymous;
    },
  };
  const pair = await generateKeyPair("ES256");
  const jwk: JWK = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "ES256" };
  const keys = createLocalJWKSet({ keys: [jwk] });

  async function serve() {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(TOKEN_KEYS)
      .useValue(keys)
      .overrideProvider(AuthAdmin)
      .useValue(auth)
      .compile();
    const app: INestApplication = module.createNestApplication({ logger: false });
    app.setGlobalPrefix("api");
    await app.listen(0, "127.0.0.1");
    return { app, base: await app.getUrl() };
  }
  // one connection each, like serverless instances, so only calls to different ones can race
  const servers = [await serve()];
  const [{ app, base }] = servers as [Awaited<ReturnType<typeof serve>>];

  async function send(
    at: string,
    method: string,
    path: string,
    who: Person | undefined,
    body: unknown,
  ) {
    const response = await fetch(`${at}/api/${path}`, {
      method,
      headers: {
        ...(who && { authorization: `Bearer ${who.token}` }),
        "content-type": "application/json",
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    return {
      status: response.status,
      headers: Object.fromEntries(response.headers),
      body: text ? (JSON.parse(text) as any) : undefined,
    };
  }

  const call = (method: string, path: string, who?: Person, body?: unknown) =>
    send(base, method, path, who, body);

  /** Starts more servers on the same database and returns a `call` for each of all of them. */
  async function instances(count: number) {
    while (servers.length < count) servers.push(await serve());
    return servers.map(
      (server) => (method: string, path: string, who?: Person, body?: unknown) =>
        send(server.base, method, path, who, body),
    );
  }

  /** Someone with a token and, after this first request, a profile. */
  async function person(name: string, { guest = false } = {}): Promise<Person> {
    return signIn(randomUUID(), { is_anonymous: guest, user_metadata: { name } });
  }

  /** The same guest after they added an email: their next token says so. */
  const upgraded = ({ id }: Person) => signIn(id, { is_anonymous: false, user_metadata: {} });

  async function signIn(id: string, claims: JWTPayload): Promise<Person> {
    const token = await new SignJWT(claims)
      .setProtectedHeader({ alg: "ES256", kid: "k1" })
      .setSubject(id)
      .setIssuer(issuer)
      .setAudience("authenticated")
      .setExpirationTime("1h")
      .sign(pair.privateKey);
    await call("GET", "me", { id, token });
    return { id, token };
  }

  return {
    sql: testDatabase.sql,
    app,
    call,
    instances,
    auth,
    person,
    upgraded,
    async stop() {
      for (const server of servers) await server.app.close();
      await testDatabase.drop();
    },
  };
}
