import postgres from "postgres";
import { describe, expect, it } from "vite-plus/test";
import { databaseUrl } from "./database-url.js";

// Placeholder that keeps the CI job honest until the schema tests (T004).
describe("database", () => {
  it("runs a query on Postgres 17 or newer", async () => {
    const sql = postgres(databaseUrl, { max: 1 });
    try {
      const [row] = await sql<{ version: number }[]>`
        select current_setting('server_version_num')::int as version`;
      expect(row?.version).toBeGreaterThanOrEqual(170000);
    } finally {
      await sql.end();
    }
  });
});
