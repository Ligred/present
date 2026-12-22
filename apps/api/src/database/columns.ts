import { sql, type Column } from "drizzle-orm";
import { timestamp, uuid } from "drizzle-orm/pg-core";

export const id = () => uuid().primaryKey().defaultRandom();
export const timestamptz = () => timestamp({ withTimezone: true });
export const createdAt = () => timestamptz().notNull().defaultNow();

/** SQL for "both columns are set, or neither is". */
export const together = (a: Column, b: Column) => sql`(${a} is null) = (${b} is null)`;
/** SQL for an ISO 4217 code; a NULL column passes a check constraint. */
export const currencyCode = (column: Column) => sql`${column} ~ '^[A-Z]{3}$'`;
