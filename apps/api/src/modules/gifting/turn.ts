import { sql, type SQL } from "drizzle-orm";
import type { Transaction } from "../../database/database.js";

/**
 * Claims and pools change with access, and access changes in many places. Whoever settles
 * them takes this turn first, so of two changes at once the second sees what the first did.
 * A transaction waits for nothing after it: it touches only rows it holds already, and those
 * of claims and pools. Of these it writes each row once: a second change makes Postgres check
 * what the row refers to, which someone in line for the turn may hold.
 */
export async function takeTurn(tx: Transaction): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('claims', 0))`);
}

/** One of these ids; an array parameter, because the list may be long or empty. */
export const among = (column: SQL, ids: string[]): SQL =>
  sql`${column} in (select jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb)::uuid)`;
