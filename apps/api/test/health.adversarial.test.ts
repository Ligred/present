import "reflect-metadata";
import { Logger, ServiceUnavailableException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { AppModule } from "../src/app.module.js";
import { Database } from "../src/database/database.js";
import { HealthService } from "../src/modules/health/health.service.js";

// A driver error can carry the connection string; none of it may reach a client or a log.
const connectionString =
  "postgresql://owner:correct-horse-battery@db.internal.example:6543/present";
const secrets = ["correct-horse-battery", "db.internal.example", "6543"];
const unavailable = { code: "DATABASE_UNAVAILABLE", message: "Database is unavailable" };

const failures: [string, () => Promise<void>][] = [
  ["an error that quotes the connection string", () => Promise.reject(new Error(connectionString))],
  [
    "an error with a cause",
    () => Promise.reject(new Error("connect failed", { cause: new Error(connectionString) })),
  ],
  [
    "a network error with host and port",
    () =>
      Promise.reject(
        Object.assign(new Error("connect refused db.internal.example:6543"), {
          address: "db.internal.example",
          port: 6543,
        }),
      ),
  ],
  [
    "a synchronous throw",
    () => {
      throw new Error(connectionString);
    },
  ],
];

let logged: string[];

beforeEach(() => {
  logged = [];
  const capture = (...parts: unknown[]) => {
    logged.push(parts.map(String).join(" "));
  };
  vi.spyOn(Logger.prototype, "error").mockImplementation(capture);
  vi.spyOn(Logger.prototype, "warn").mockImplementation(capture);
  vi.spyOn(Logger.prototype, "log").mockImplementation(capture);
});

afterEach(() => {
  vi.restoreAllMocks();
});

const expectNoSecret = (text: string) => {
  for (const secret of secrets) expect(text).not.toContain(secret);
};

describe("database health check with a failing database", () => {
  it.each(failures)("hides %s", async (_label, ping) => {
    const service = new HealthService({ ping } as Database);
    const error: unknown = await service.databaseCheck().catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ServiceUnavailableException);
    const exception = error as ServiceUnavailableException;
    expect(exception.getStatus()).toBe(503);
    expect(exception.getResponse()).toEqual(unavailable);
    expect(exception.cause).toBeUndefined();
    expectNoSecret(exception.message);
    expectNoSecret(logged.join("\n"));
  });

  it("answers GET /api/health/db with a bare 503 body", async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(Database)
      .useValue({ ping: () => Promise.reject(new Error(connectionString)) })
      .compile();
    const app = module.createNestApplication({ logger: false });
    app.setGlobalPrefix("api");
    await app.listen(0, "127.0.0.1");
    try {
      const response = await fetch(`${await app.getUrl()}/api/health/db`);
      const body = await response.text();

      expect(response.status).toBe(503);
      expect(JSON.parse(body)).toEqual(unavailable);
      expectNoSecret(body);
      let headers = "";
      response.headers.forEach((value, key) => {
        headers += `${key}: ${value}\n`;
      });
      expectNoSecret(headers);
      expectNoSecret(logged.join("\n"));
    } finally {
      await app.close();
    }
  });
});
