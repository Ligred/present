import { Injectable } from "@nestjs/common";
import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { Transaction } from "../../database/database.js";
import { canReadList } from "../access/predicates.js";
import { eventsAround, forgetInEvents, handEvents, settleEvents } from "../events/event-endings.js";
import { profiles } from "../users/users.schema.js";
import { items, wishlists } from "../wishlists/wishlists.schema.js";
import { claims } from "./gifting.schema.js";
import { forgetInPools, handPools, poolsAround, poolsOfList, settlePools } from "./pool-endings.js";
import { among, takeTurn } from "./turn.js";

/** The claims of these people, and those on their wishes. */
const claimsAround = (userIds: string[]): SQL =>
  sql`(${among(sql`${claims.userId}`, userIds)} or ${among(sql`${wishlists.ownerId}`, userIds)})`;

/**
 * What happens to claims, pools and events when access changes or an account ends (FR-005, FR-008,
 * FR-012). Every method takes a turn, so it is the last thing a transaction waits for.
 */
@Injectable()
export class ClaimEndings {
  /**
   * After a list got another audience, or an item from another list; and just before it or an
   * item of it is removed, because later nobody can tell who could still read it then.
   */
  async afterListChange(tx: Transaction, listId: string): Promise<void> {
    await takeTurn(tx);
    await this.settle(tx, sql`${wishlists.id} = ${listId}`);
    await settlePools(tx, poolsOfList(listId));
  }

  /** After these people joined, left or lost a group, or one opened a link. */
  async afterPeopleChange(tx: Transaction, userIds: string[]): Promise<void> {
    if (!userIds.length) return;
    await takeTurn(tx);
    await this.settle(tx, claimsAround(userIds));
    await settlePools(tx, poolsAround(userIds));
    await settleEvents(tx, eventsAround(userIds));
  }

  /**
   * Every claim, pledge and place in an event of a person who is being deleted; `others` lost a
   * group with them.
   */
  async forget(tx: Transaction, userId: string, others: string[] = []): Promise<void> {
    await takeTurn(tx);
    await tx.delete(claims).where(eq(claims.userId, userId));
    await this.settle(tx, claimsAround(others));
    await forgetInPools(tx, userId, others);
    await forgetInEvents(tx, userId, others);
  }

  /**
   * A guest's claims, pledges and places in events pass to an account; where both have one, the
   * account's stays (US8.6).
   */
  async hand(tx: Transaction, guestId: string, accountId: string): Promise<void> {
    await takeTurn(tx);
    const already = tx
      .select({ itemId: claims.itemId })
      .from(claims)
      .where(eq(claims.userId, accountId));
    await tx.delete(claims).where(and(eq(claims.userId, guestId), inArray(claims.itemId, already)));
    // nobody gives a present to themselves
    const theirs = tx
      .select({ id: items.id })
      .from(items)
      .innerJoin(wishlists, eq(wishlists.id, items.wishlistId))
      .where(eq(wishlists.ownerId, accountId));
    await tx
      .delete(claims)
      .where(and(inArray(claims.userId, [guestId, accountId]), inArray(claims.itemId, theirs)));
    // the account may read what the guest could not, and the other way round; what was closed
    // before keeps the title of that moment. Both change at once, because a row that is
    // written twice has its wish checked, and that may be held
    await tx.execute(sql`update ${claims} set user_id = ${accountId}, closed_title = case
        when ${items.removedAt} is not null or ${wishlists.removedAt} is not null
          then ${claims.closedTitle}
        when not ${canReadList(profiles)} then coalesce(${claims.closedTitle}, ${items.title}) end
      from ${items}, ${wishlists}, ${profiles}
      where ${items.id} = ${claims.itemId} and ${wishlists.id} = ${items.wishlistId}
        and ${profiles.id} = ${accountId} and ${claims.userId} = ${guestId}`);
    await this.settle(tx, claimsAround([accountId]));
    await handPools(tx, guestId, accountId);
    await handEvents(tx, guestId, accountId);
  }

  /**
   * Deletes reserved claims whose holder can no longer read the list. What was bought stays
   * with the title of that moment, so nothing the owner writes later reaches them; when the
   * list opens to them again, the claim follows it again. A claim on something removed is
   * left alone: that did not close because access was lost.
   */
  private async settle(tx: Transaction, scope: SQL): Promise<void> {
    const held = sql`${items.id} = ${claims.itemId} and ${wishlists.id} = ${items.wishlistId}
      and ${profiles.id} = ${claims.userId}
      and ${items.removedAt} is null and ${wishlists.removedAt} is null and ${scope}`;
    const open = canReadList(profiles);
    await tx.execute(sql`delete from ${claims} using ${items}, ${wishlists}, ${profiles}
      where ${held} and ${claims.status} = 'reserved' and not ${open}`);
    await tx.execute(sql`update ${claims}
      set closed_title = case when ${open} then null else ${items.title} end
      from ${items}, ${wishlists}, ${profiles}
      where ${held} and (${claims.closedTitle} is null) <> ${open}`);
  }
}
