import { describe, expect, it } from "vite-plus/test";
import { healthResponseSchema } from "../src/index.js";

describe("healthResponseSchema", () => {
  it("accepts the liveness answer and nothing else", () => {
    expect(healthResponseSchema.parse({ status: "ok" })).toEqual({ status: "ok" });
    expect(healthResponseSchema.safeParse({ status: "down" }).success).toBe(false);
    expect(healthResponseSchema.safeParse({ status: "ok", extra: 1 }).success).toBe(false);
  });
});
