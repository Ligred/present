import "reflect-metadata";
import { ServiceUnavailableException } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { describe, expect, it, vi } from "vite-plus/test";
import { AppModule } from "../src/app.module.js";
import { Database } from "../src/database/database.js";
import { HealthController } from "../src/modules/health/health.controller.js";
import { HealthService } from "../src/modules/health/health.service.js";

// T001 acceptance: providers are resolved from constructor parameter types alone,
// across modules, with no string tokens or @Inject decorators.
async function checkDatabaseWith(ping: () => Promise<void>) {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(Database)
    .useValue({ ping })
    .compile();
  try {
    return await module.get(HealthController).database();
  } finally {
    await module.close();
  }
}

describe("dependency injection by type, acceptance", () => {
  it("records the database class as the service's constructor parameter", () => {
    expect(Reflect.getMetadata("design:paramtypes", HealthService)).toEqual([Database]);
  });

  it("resolves the global database provider by its class", async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    try {
      expect(module.get(Database)).toBeInstanceOf(Database);
      expect(module.get(HealthService)).toBeInstanceOf(HealthService);
    } finally {
      await module.close();
    }
  });

  it("reaches the provider registered for the database type from the controller", async () => {
    const ping = vi.fn(() => Promise.resolve());
    await expect(checkDatabaseWith(ping)).resolves.toEqual({ status: "ok" });
    expect(ping).toHaveBeenCalledOnce();
  });

  it("uses the replaced provider when it fails", async () => {
    const ping = vi.fn(() => Promise.reject(new Error("unreachable")));
    await expect(checkDatabaseWith(ping)).rejects.toThrow(ServiceUnavailableException);
    expect(ping).toHaveBeenCalledOnce();
  });
});
