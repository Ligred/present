import "reflect-metadata";
import { Logger, ServiceUnavailableException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { AppModule } from "../../src/app.module.js";
import { HealthController } from "../../src/modules/health/health.controller.js";
import { databaseUrl } from "./database-url.js";

// Real driver errors, not stubs: a refused login and a closed port.
const password = "correct-horse-battery";

function withPassword(href: string) {
  const url = new URL(href);
  url.password = password;
  return url;
}

let logged: string[];

beforeEach(() => {
  logged = [];
  const capture = (...parts: unknown[]) => {
    logged.push(parts.map(String).join(" "));
  };
  vi.spyOn(Logger.prototype, "error").mockImplementation(capture);
  vi.spyOn(Logger.prototype, "warn").mockImplementation(capture);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

async function failedCheck(url: URL) {
  vi.stubEnv("DATABASE_URL", url.href);
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  try {
    const error: unknown = await module
      .get(HealthController)
      .database()
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ServiceUnavailableException);
    return error as ServiceUnavailableException;
  } finally {
    await module.close();
  }
}

describe("GET /api/health/db with a real driver error", () => {
  it.each([
    ["a wrong password", withPassword(databaseUrl)],
    ["a closed port", withPassword("postgresql://intruder@127.0.0.1:1/none")],
  ])("leaks nothing about %s", async (_label, url) => {
    const exception = await failedCheck(url);
    const exposed = [
      JSON.stringify(exception.getResponse()),
      exception.message,
      String(exception.cause),
      ...logged,
    ].join("\n");

    expect(exception.getResponse()).toEqual({
      code: "DATABASE_UNAVAILABLE",
      message: "Database is unavailable",
    });
    // short values such as an empty port would match any text, so only telling ones count
    const secrets = [password, url.hostname, url.username, `:${url.port}`].filter(
      (secret) => secret.length > 3,
    );
    for (const secret of secrets) expect(exposed).not.toContain(secret);
  });
});
