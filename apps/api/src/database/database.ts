import { Injectable, type OnModuleDestroy } from "@nestjs/common";
import { sql } from "drizzle-orm";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";

@Injectable()
export class Database implements OnModuleDestroy {
  // the pooler runs in transaction mode, which has no prepared statements
  private readonly client = postgres(process.env.DATABASE_URL ?? "", {
    prepare: false,
    max: 5,
    connect_timeout: 10,
  });
  readonly db: PostgresJsDatabase = drizzle(this.client, { casing: "snake_case" });

  async ping(): Promise<void> {
    await this.db.execute(sql`select 1`);
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.end();
  }
}
