import { Injectable } from "@nestjs/common";
import { lt, sql } from "drizzle-orm";
import { Database } from "../../database/database.js";
import { rateLimits } from "./rate-limits.schema.js";

/** Fixed-window counters in Postgres, because memory is per instance on serverless. */
@Injectable()
export class RateLimiter {
  constructor(private readonly database: Database) {}

  /** Forgets windows that started before `before`; no limit is that long. */
  async purge(before: Date): Promise<void> {
    await this.database.db.delete(rateLimits).where(lt(rateLimits.windowStart, before));
  }

  /** Counts a call and tells whether it is within the limit for the current window. */
  async hit(key: string, limit: number, windowMs: number, now = Date.now()): Promise<boolean> {
    const [row] = await this.database.db
      .insert(rateLimits)
      .values({ key, windowStart: new Date(now - (now % windowMs)), count: 1 })
      .onConflictDoUpdate({
        target: [rateLimits.key, rateLimits.windowStart],
        set: { count: sql`${rateLimits.count} + 1` },
      })
      .returning({ count: rateLimits.count });
    return (row?.count ?? Infinity) <= limit;
  }
}
