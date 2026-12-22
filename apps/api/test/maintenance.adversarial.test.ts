import { NotFoundException } from "@nestjs/common";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { CleanupService } from "../src/modules/account/cleanup.service.js";
import { MaintenanceController } from "../src/modules/account/maintenance.controller.js";

const secret = "scheduler-only-value-0123456789";
const original = process.env.CRON_SECRET;
let run: ReturnType<typeof vi.fn>;
let controller: MaintenanceController;

beforeEach(() => {
  run = vi.fn(async () => ({ guests: 0, authUsers: 0 }));
  controller = new MaintenanceController({ run } as unknown as CleanupService);
  process.env.CRON_SECRET = secret;
});

afterEach(() => {
  if (original === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = original;
});

/** What the route answers, whether it throws at once or rejects later. */
const outcome = (authorization: string) =>
  Promise.resolve()
    .then(() => controller.run(authorization))
    .then(
      () => "ran",
      (error: unknown) => (error instanceof NotFoundException ? "not there" : "failed"),
    );

describe("the cleanup route for the scheduler (FR-014)", () => {
  it.each([
    "",
    "Bearer",
    "Bearer ",
    secret,
    `Basic ${secret}`,
    `Bearer ${secret}x`,
    `Bearer ${secret.slice(0, -1)}`,
    `Bearer ${secret.slice(0, -1)}X`,
    `Bearer Bearer ${secret}`,
  ])("is not there for %j, and nothing runs", async (authorization) => {
    expect(await outcome(authorization)).toBe("not there");
    expect(run).not.toHaveBeenCalled();
  });

  it("is not there for anyone while no secret is configured", async () => {
    for (const value of [undefined, ""]) {
      if (value === undefined) delete process.env.CRON_SECRET;
      else process.env.CRON_SECRET = value;

      for (const authorization of ["", "Bearer ", "Bearer undefined"]) {
        expect(await outcome(authorization), `${value}: ${authorization}`).toBe("not there");
      }
    }
    expect(run).not.toHaveBeenCalled();
  });

  it("runs once for the exact secret and answers what cleanup reports", async () => {
    expect(await controller.run(`Bearer ${secret}`)).toEqual({ guests: 0, authUsers: 0 });
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("gives every refusal the same not-found answer", async () => {
    const answers = await Promise.all(
      ["", `Bearer ${secret}x`].map((authorization) =>
        Promise.resolve()
          .then(() => controller.run(authorization))
          .catch((error: unknown) =>
            error instanceof NotFoundException ? error.getResponse() : undefined,
          ),
      ),
    );

    expect(answers).toEqual([
      { code: "NOT_FOUND", message: "Not found" },
      { code: "NOT_FOUND", message: "Not found" },
    ]);
  });
});
