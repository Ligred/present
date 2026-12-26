import { maxPriceMinor } from "@present/contracts";
import { and, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import type { Transaction } from "../../database/database.js";
import { isGone, mayBeInPool, mayOrganizePool } from "../access/predicates.js";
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

/** A guest whose pools pass to an account. */
interface Handed {
  from: string;
  to: string;
}

/**
 * Puts these pools in order: a pool whose organizer is out passes to whoever has been in it
 * longest, whoever may no longer be in it is marked as left, and an open pool that nobody can
 * run, or whose recipient is gone, is cancelled. A bought one stays bought: only a cancelled
 * pool frees its wish (US5.4).
 *
 * Each pool is written once, and only if it changes. Postgres checks every reference of a row
 * that its own transaction wrote before, and would then wait for a wish, a recipient or a group
 * that someone in line for the turn holds. So everything a pool becomes is worked out first.
 */
export async function settlePools(tx: Transaction, scope: SQL, handed?: Handed): Promise<void> {
  // a group was just deleted: its pools are unbound from it
  const orphaned = sql`(${giftPools.groupId} is not null and not exists (
    select 1 from ${groups} where ${groups.id} = ${giftPools.groupId}))`;
  const found = await tx.select({ id: giftPools.id }).from(giftPools).where(or(scope, orphaned));
  if (!found.length) return;
  const these = among(
    sql`${giftPools.id}`,
    found.map((pool) => pool.id),
  );
  const recipient = handed
    ? sql`case when recipient_id = ${handed.from} then ${handed.to}::uuid else recipient_id end`
    : sql`recipient_id`;
  // under the name of the table, so the rules of access judge a pool as it is about to be
  const placed = sql`(select id, item_id, group_id, organizer_id, status,
      ${recipient} as recipient_id from ${giftPools} where ${these}) as gift_pools`;
  const settled = sql`(select id, item_id, group_id, recipient_id, status, (
      select ${poolMembers.userId} from ${poolMembers}
        join ${profiles} on ${profiles.id} = ${poolMembers.userId}
      where ${poolMembers.poolId} = ${giftPools.id} and ${poolMembers.leftAt} is null
        and ${mayOrganizePool(profiles)}
      order by ${poolMembers.userId} = ${giftPools.organizerId} desc,
        ${poolMembers.createdAt}, ${poolMembers.userId} limit 1) as organizer_id
    from ${placed}) as gift_pools`;

  await tx.execute(sql`update ${poolMembers} set left_at = now() from ${settled}, ${profiles}
      where ${giftPools.id} = ${poolMembers.poolId} and ${profiles.id} = ${poolMembers.userId}
        and ${poolMembers.leftAt} is null and not ${mayBeInPool(profiles)}`);
  await tx.execute(sql`update ${giftPools} as pool set recipient_id = ${giftPools.recipientId},
        organizer_id = ${giftPools.organizerId}, status = next.status, group_id = next.group_id
      from ${settled}, lateral (select
        case when ${giftPools.status} = 'open' and (${giftPools.organizerId} is null
          or ${isGone(giftPools.recipientId)}) then 'cancelled' else ${giftPools.status} end as status,
        case when not ${orphaned} then ${giftPools.groupId} end as group_id) as next
      where pool.id = ${giftPools.id}
        and (pool.recipient_id, pool.organizer_id, pool.status, pool.group_id) is distinct from
          (${giftPools.recipientId}, ${giftPools.organizerId}, next.status, next.group_id)`);
  await tx.execute(sql`delete from ${giftPools} where ${these} and not exists (
      select 1 from ${poolMembers} where ${poolMembers.poolId} = ${giftPools.id})`);
}

/**
 * The person is being deleted, and `others` lost a group with them: what was for the person is
 * cancelled, their pledges go (FR-012).
 */
export async function forgetInPools(
  tx: Transaction,
  userId: string,
  others: string[],
): Promise<void> {
  const left = await tx
    .delete(poolMembers)
    .where(eq(poolMembers.userId, userId))
    .returning({ id: poolMembers.poolId });
  const were = among(
    sql`${giftPools.id}`,
    left.map((row) => row.id),
  );
  await settlePools(tx, sql`(${were} or ${poolsAround([userId, ...others])})`);
}

/**
 * A guest's place in pools, and the pools for them, pass to an account (US8.6). Nobody stays in
 * a pool for themselves. Someone who was in one pool twice keeps the money that the organizer
 * has, of both; without any, the account's own pledge, unless it has none there any more.
 */
export async function handPools(
  tx: Transaction,
  guestId: string,
  accountId: string,
): Promise<void> {
  const both = [guestId, accountId];
  const forThemselves = tx
    .select({ id: giftPools.id })
    .from(giftPools)
    .where(inArray(giftPools.recipientId, both));
  await tx
    .delete(poolMembers)
    .where(and(inArray(poolMembers.userId, both), inArray(poolMembers.poolId, forThemselves)));

  const guests = sql`(guest.left_at is null
    and (${poolMembers.leftAt} is not null or ${poolMembers.pledgeMinor} is null))`;
  await tx.execute(sql`update ${poolMembers} set
      pledge_minor = case
        when ${poolMembers.receivedAt} is not null and guest.received_at is not null
          then least(${poolMembers.pledgeMinor}::bigint + guest.pledge_minor, ${maxPriceMinor})
        when ${poolMembers.receivedAt} is not null then ${poolMembers.pledgeMinor}
        when guest.received_at is not null or ${guests} then guest.pledge_minor
        else ${poolMembers.pledgeMinor} end,
      received_at = coalesce(${poolMembers.receivedAt}, guest.received_at),
      left_at = case when guest.left_at is not null then ${poolMembers.leftAt} end
    from pool_members as guest
    where guest.pool_id = ${poolMembers.poolId} and guest.user_id = ${guestId}
      and ${poolMembers.userId} = ${accountId}`);
  const already = tx
    .select({ id: poolMembers.poolId })
    .from(poolMembers)
    .where(eq(poolMembers.userId, accountId));
  await tx
    .delete(poolMembers)
    .where(and(eq(poolMembers.userId, guestId), inArray(poolMembers.poolId, already)));
  await tx.update(poolMembers).set({ userId: accountId }).where(eq(poolMembers.userId, guestId));
  await settlePools(tx, poolsAround(both), { from: guestId, to: accountId });
}
