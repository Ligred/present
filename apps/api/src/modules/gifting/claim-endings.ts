import { Injectable } from "@nestjs/common";
import { and, eq, inArray, sql, type SQL } from "drizzle-orm";
import type { Transaction } from "../../database/database.js";
import { canReadList } from "../access/predicates.js";
import { profiles } from "../users/users.schema.js";
import { items, wishlists } from "../wishlists/wishlists.schema.js";
import { claims } from "./gifting.schema.js";

/** One of these ids; an array parameter, because the list may be long or empty. */
const among = (column: SQL, ids: string[]): SQL =>
  sql`${column} in (select jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb)::uuid)`;

/**
 * What happens to claims when someone loses access or an account ends (FR-005, FR-012).
 *
 * Every method is the last step of its transaction. They take turns, so when two changes at
 * once each close one of someone's two ways to a list, the second sees what the first did.
 */
@Injectable()
export class ClaimEndings {
  /** After a list was opened to fewer people, or got an item from another list. */
  async afterListChange(tx: Transaction, listId: string): Promise<void> {
    await this.releaseLost(tx, sql`${wishlists.id} = ${listId}`);
  }

  /** After these people left a group or lost it, as givers and as owners of lists. */
  async afterLeaving(tx: Transaction, userIds: string[]): Promise<void> {
    if (!userIds.length) return;
    await this.releaseLost(
      tx,
      sql`(${among(sql`${claims.userId}`, userIds)} or ${among(sql`${wishlists.ownerId}`, userIds)})`,
    );
  }

  /** Every claim of a person who is being deleted. */
  async forget(tx: Transaction, userId: string): Promise<void> {
    await this.takeTurn(tx);
    await tx.delete(claims).where(eq(claims.userId, userId));
  }

  /** A guest's claims pass to an account; where both have one, the account's stays (US8.6). */
  async hand(tx: Transaction, guestId: string, accountId: string): Promise<void> {
    await this.takeTurn(tx);
    const already = tx
      .select({ itemId: claims.itemId })
      .from(claims)
      .where(eq(claims.userId, accountId));
    await tx.delete(claims).where(and(eq(claims.userId, guestId), inArray(claims.itemId, already)));
    await tx.update(claims).set({ userId: accountId }).where(eq(claims.userId, guestId));
    // nobody gives a present to themselves
    const theirs = tx
      .select({ id: items.id })
      .from(items)
      .innerJoin(wishlists, eq(wishlists.id, items.wishlistId))
      .where(eq(wishlists.ownerId, accountId));
    await tx
      .delete(claims)
      .where(and(eq(claims.userId, accountId), inArray(claims.itemId, theirs)));
  }

  /**
   * Deletes reserved claims whose holder can no longer read the list. What was bought stays,
   * and so does a claim on something removed: that did not close because access was lost.
   */
  private async releaseLost(tx: Transaction, scope: SQL): Promise<void> {
    await this.takeTurn(tx);
    await tx.execute(sql`
      delete from ${claims} using ${items}, ${wishlists}, ${profiles}
      where ${items.id} = ${claims.itemId} and ${wishlists.id} = ${items.wishlistId}
        and ${profiles.id} = ${claims.userId} and ${claims.status} = 'reserved'
        and ${items.removedAt} is null and ${wishlists.removedAt} is null
        and ${scope} and not ${canReadList(profiles)}`);
  }

  private async takeTurn(tx: Transaction): Promise<void> {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('claims', 0))`);
  }
}
