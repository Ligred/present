import { and, eq, isNull, sql, type Column, type SQL } from "drizzle-orm";
import { profiles } from "../users/users.schema.js";

/**
 * Conditions for a query's WHERE, so what a person may not read is never loaded.
 * They are evaluated on every request, so losing a membership closes access at once.
 */
export const memberOf = (userId: string, groupId: Column): SQL =>
  sql`exists (select 1 from group_members as mine
    where mine.group_id = ${groupId} and mine.user_id = ${userId})`;

/** A connection is another person who shares a group with the caller. */
export const connectedTo = (userId: string, otherId: Column): SQL =>
  sql`exists (select 1 from group_members as mine
    join group_members as theirs on theirs.group_id = mine.group_id
    where mine.user_id = ${userId} and theirs.user_id = ${otherId}
      and theirs.user_id <> mine.user_id)`;

/** Who a group can pass to: a registered person who still exists, never a guest (FR-012). */
export const canInherit = (): SQL | undefined =>
  and(eq(profiles.isGuest, false), isNull(profiles.deletedAt));
