import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";

/** Called before the app starts, so a missing address fails there and not on the first query. */
export function requireDatabaseUrl(env: { DATABASE_URL?: string | undefined }): string {
  if (!env.DATABASE_URL?.trim()) throw new Error("DATABASE_URL is not set");
  return env.DATABASE_URL;
}

/** The handle inside `db.transaction`, for a module that takes part in another's. */
export type Transaction = Parameters<Parameters<Database["db"]["transaction"]>[0]>[0];

@Injectable()
export class Database implements OnModuleDestroy {
  // the pooler runs in transaction mode, which has no prepared statements
  private readonly client = postgres(process.env.DATABASE_URL ?? "", {
    prepare: false,
    // one request at a time per serverless instance; an idle connection is given back
    max: 1,
    idle_timeout: 20,
    connect_timeout: 10,
  });
  readonly db = drizzle(this.client, { casing: "snake_case" });

  /** Several reads that belong together, all of the same moment. */
  snapshot<Result>(read: (tx: Transaction) => Promise<Result>): Promise<Result> {
    return this.db.transaction(read, {
      isolationLevel: "repeatable read",
      accessMode: "read only",
    });
  }

  async ping(): Promise<void> {
    await this.db.execute(sql`select 1`);
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.end();
  }
}
