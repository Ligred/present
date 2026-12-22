import { describe, expect, it } from "vite-plus/test";
import { databaseUnavailableSchema } from "../src/index.js";

describe("databaseUnavailableSchema", () => {
  it("is exactly the 503 body of the health check", () => {
    const body = { code: "DATABASE_UNAVAILABLE", message: "Database is unavailable" };

    expect(databaseUnavailableSchema.parse(body)).toEqual(body);
    expect(databaseUnavailableSchema.safeParse({ ...body, detail: "x" }).success).toBe(false);
    expect(databaseUnavailableSchema.safeParse({ ...body, code: "OTHER" }).success).toBe(false);
  });
});
