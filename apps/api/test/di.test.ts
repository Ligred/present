import "reflect-metadata";
import { Test } from "@nestjs/testing";
import { describe, expect, it } from "vite-plus/test";
import { AppModule } from "../src/app.module.js";
import { HealthController } from "../src/modules/health/health.controller.js";
import { HealthService } from "../src/modules/health/health.service.js";

describe("dependency injection by type", () => {
  it("emits constructor parameter metadata", () => {
    expect(Reflect.getMetadata("design:paramtypes", HealthController)).toEqual([HealthService]);
  });

  it("injects a service without an explicit token", async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();

    expect(module.get(HealthController).health()).toEqual({ status: "ok" });
  });
});
