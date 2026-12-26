import { and, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import type { Transaction } from "../../database/database.js";
import { mayBeInPool, mayOrganizePool } from "../access/predicates.js";
import { groups } from "../groups/groups.schema.js";
import { profiles } from "../users/users.schema.js";
import { items } from "../wishlists/wishlists.schema.js";
import { giftPools, poolMembers } from "./gifting.schema.js";
import { among } from "./turn.js";

// What happens to pools when access changes or an account ends (FR-008, FR-012). Each step
// belongs to a turn that the caller has taken.

export const poolsOfList = (listId: string): SQL =>
  sql`${giftPools.itemId} in (select id from ${items} where ${items.wishlistId} = ${listId})`;

/** Pools that these people are in, or that are for them. */
export const poolsAround = (userIds: string[]): SQL =>
  sql`(${among(sql`${giftPools.recipientId}`, userIds)} or exists (select 1 from ${poolMembers}
    where ${poolMembers.poolId} = ${giftPools.id} and ${among(sql`${poolMembers.userId}`, userIds)}))`;

/**
 * Puts these pools in order: a pool whose organizer is out passes to whoever has been in it
 * longest, whoever may no longer be in it is marked as left, and an open pool that nobody can
 * run is cancelled. A bought one stays bought: only a cancelled pool frees its wish (US5.4).
 */
export async function settlePools(tx: Transaction, scope: SQL): Promise<void> {
  // a group was just deleted: its pools are settled before they are unbound from it
  const orphaned = sql`(${giftPools.groupId} is not null and not exists (
    select 1 from ${groups} where ${groups.id} = ${giftPools.groupId}))`;
  const found = await tx.select({ id: giftPools.id }).from(giftPools).where(or(scope, orphaned));
  if (!found.length) return;
  const these = among(
    sql`${giftPools.id}`,
    found.map((pool) => pool.id),
  );
  const active = sql`${poolMembers} join ${profiles} on ${profiles.id} = ${poolMembers.userId}
      where ${poolMembers.poolId} = ${giftPools.id} and ${poolMembers.leftAt} is null
        and ${mayOrganizePool(profiles)}`;
  await tx.execute(sql`update ${giftPools} set organizer_id = (
        select ${poolMembers.userId} from ${active}
        order by ${poolMembers.createdAt}, ${poolMembers.userId} limit 1)
      where ${these} and not exists (
        select 1 from ${active} and ${poolMembers.userId} = ${giftPools.organizerId})`);
  await tx.execute(sql`update ${poolMembers} set left_at = now() from ${giftPools}, ${profiles}
      where ${these} and ${giftPools.id} = ${poolMembers.poolId}
        and ${profiles.id} = ${poolMembers.userId}
        and ${poolMembers.leftAt} is null and not ${mayBeInPool(profiles)}`);
  await tx.execute(sql`update ${giftPools} set status = 'cancelled'
      where ${these} and status = 'open' and organizer_id is null`);
  await tx.execute(sql`delete from ${giftPools} where ${these} and not exists (
      select 1 from ${poolMembers} where ${poolMembers.poolId} = ${giftPools.id})`);
  await tx.execute(sql`update ${giftPools} set group_id = null where ${orphaned}`);
}

/** The person is being deleted: what was for them is cancelled, their pledges go (FR-012). */
export async function forgetInPools(tx: Transaction, userId: string): Promise<void> {
  await tx
    .update(giftPools)
    .set({ status: "cancelled" })
    .where(and(eq(giftPools.recipientId, userId), eq(giftPools.status, "open")));
  const left = await tx
    .delete(poolMembers)
    .where(eq(poolMembers.userId, userId))
    .returning({ id: poolMembers.poolId });
  const ids = left.map((row) => row.id);
  await settlePools(tx, among(sql`${giftPools.id}`, ids));
}

/**
 * A guest's place in pools, and the pools for them, pass to an account (US8.6). The caller
 * settles the account's pools afterwards.
 */
export async function handPools(
  tx: Transaction,
  guestId: string,
  accountId: string,
): Promise<void> {
  const both = [guestId, accountId];
  // one of them gave to the other: nobody is in a pool for themselves
  const forThemselves = tx
    .select({ id: giftPools.id })
    .from(giftPools)
    .where(inArray(giftPools.recipientId, both));
  await tx
    .delete(poolMembers)
    .where(and(inArray(poolMembers.userId, both), inArray(poolMembers.poolId, forThemselves)));
  await tx
    .update(giftPools)
    .set({ organizerId: null })
    .where(and(inArray(giftPools.recipientId, both), inArray(giftPools.organizerId, both)));
  await tx
    .update(giftPools)
    .set({ recipientId: accountId })
    .where(eq(giftPools.recipientId, guestId));

  // in one pool twice: the account's own pledge stays, unless it has none there any more
  await tx.execute(sql`update ${poolMembers} set pledge_minor = guest.pledge_minor,
      received_at = guest.received_at, left_at = null
    from pool_members as guest
    where guest.pool_id = ${poolMembers.poolId} and guest.user_id = ${guestId}
      and ${poolMembers.userId} = ${accountId} and guest.left_at is null
      and (${poolMembers.leftAt} is not null or ${poolMembers.pledgeMinor} is null)`);
  const already = tx
    .select({ id: poolMembers.poolId })
    .from(poolMembers)
    .where(eq(poolMembers.userId, accountId));
  await tx
    .delete(poolMembers)
    .where(and(eq(poolMembers.userId, guestId), inArray(poolMembers.poolId, already)));
  await tx.update(poolMembers).set({ userId: accountId }).where(eq(poolMembers.userId, guestId));
}
