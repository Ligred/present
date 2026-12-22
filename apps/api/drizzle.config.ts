import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/modules/*/*.schema.ts",
  out: "./drizzle",
  casing: "snake_case",
  dbCredentials: {
    // session mode for hosted projects; the fallback is the public local default
    url:
      process.env.MIGRATION_DATABASE_URL ??
      "postgresql://postgres:postgres@127.0.0.1:54322/postgres",
  },
});
