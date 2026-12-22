import { describe, expect, it } from "vite-plus/test";
import { Database, requireDatabaseUrl } from "../src/database/database.js";

describe("database configuration", () => {
  it.each([undefined, "", "   "])("refuses to start with DATABASE_URL %j", (value) => {
    expect(() => requireDatabaseUrl({ DATABASE_URL: value })).toThrow("DATABASE_URL is not set");
  });

  it("returns the address when it is set", () => {
    expect(requireDatabaseUrl({ DATABASE_URL: "postgresql://db/x" })).toBe("postgresql://db/x");
  });

  it("keeps one idle-limited connection, as a serverless function should", async () => {
    const database = new Database();
    const { options } = database.db.$client;

    expect(options.max).toBe(1);
    expect(options.idle_timeout).toBe(20);
    await database.onModuleDestroy();
  });
});
