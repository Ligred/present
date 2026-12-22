import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { databaseUrl } from "./database-url.js";

/** A fresh, migrated database that exists for one test file. */
export async function createTestDatabase() {
  const name = `test_${randomUUID().replaceAll("-", "")}`;
  const admin = postgres(databaseUrl, { max: 1 });
  await admin.unsafe(`create database ${name}`);

  const url = new URL(databaseUrl);
  url.pathname = `/${name}`;
  const sql = postgres(url.href, { max: 1, onnotice: () => {} });
  await migrate(drizzle(sql), {
    migrationsFolder: fileURLToPath(new URL("../../drizzle", import.meta.url)),
  });

  return {
    url: url.href,
    sql,
    async drop() {
      await sql.end();
      await admin.unsafe(`drop database if exists ${name} with (force)`);
      await admin.end();
    },
  };
}
