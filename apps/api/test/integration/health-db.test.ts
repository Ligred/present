import "reflect-metadata";
import { ServiceUnavailableException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { AppModule } from "../../src/app.module.js";
import { HealthController } from "../../src/modules/health/health.controller.js";
import { databaseUrl } from "./database-url.js";

async function healthDb(url: string) {
  vi.stubEnv("DATABASE_URL", url);
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  try {
    return await module.get(HealthController).database();
  } finally {
    await module.close();
  }
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GET /api/health/db", () => {
  it("answers ok when the database runs a query", async () => {
    await expect(healthDb(databaseUrl)).resolves.toEqual({ status: "ok" });
  });

  it("answers 503 without details when the database is unreachable", async () => {
    await expect(healthDb("postgresql://nobody:nothing@127.0.0.1:1/none")).rejects.toThrow(
      ServiceUnavailableException,
    );
  });
});
