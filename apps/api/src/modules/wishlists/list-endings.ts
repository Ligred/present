import { Injectable } from "@nestjs/common";
import { and, asc, eq, inArray } from "drizzle-orm";
import type { Transaction } from "../../database/database.js";
import { items, linkGrants, wishlistPeople, wishlists } from "./wishlists.schema.js";
import { activeListsOf, listsPerUser, tooManyLists } from "./wishlists.service.js";

/** The tables that name a person who may read a list. */
const audiences = [wishlistPeople, linkGrants] as const;

/** What happens to lists when an account is deleted or a guest becomes part of one. */
@Injectable()
export class ListEndings {
  /**
   * Removes a person's lists and forgets them as a reader (FR-012). Titles stay for whoever
   * is getting an item; nothing else about them does.
   */
  async release(tx: Transaction, userId: string): Promise<void> {
    await this.lockLists(tx, userId);
    const own = tx
      .select({ id: wishlists.id })
      .from(wishlists)
      .where(eq(wishlists.ownerId, userId));
    await tx
      .update(items)
      .set({ url: null, imageUrl: null, priceMinor: null, currency: null, note: null })
      .where(inArray(items.wishlistId, own));
    await tx
      .update(wishlists)
      .set({
        description: null,
        shareTokenHash: null,
        shareTokenEncrypted: null,
        removedAt: new Date(),
      })
      .where(eq(wishlists.ownerId, userId));
    for (const table of audiences) await tx.delete(table).where(eq(table.userId, userId));
  }

  /** Gives a guest's lists, and the lists shared with them, to an account (US8.6). */
  async hand(tx: Transaction, guestId: string, accountId: string): Promise<void> {
    await this.lockLists(tx, guestId);
    await tx.update(wishlists).set({ ownerId: accountId }).where(eq(wishlists.ownerId, guestId));
    if ((await tx.$count(wishlists, activeListsOf(accountId))) > listsPerUser) {
      throw tooManyLists();
    }
    const own = tx
      .select({ id: wishlists.id })
      .from(wishlists)
      .where(eq(wishlists.ownerId, accountId));
    for (const table of audiences) {
      const already = tx
        .select({ id: table.wishlistId })
        .from(table)
        .where(eq(table.userId, accountId));
      await tx
        .delete(table)
        .where(and(eq(table.userId, guestId), inArray(table.wishlistId, already)));
      await tx.update(table).set({ userId: accountId }).where(eq(table.userId, guestId));
      // nobody is a reader of their own list
      await tx
        .delete(table)
        .where(and(eq(table.userId, accountId), inArray(table.wishlistId, own)));
    }
  }

  /** Lists before items and in id order, as a change to an item takes them, so none deadlock. */
  private async lockLists(tx: Transaction, ownerId: string): Promise<void> {
    await tx
      .select({ id: wishlists.id })
      .from(wishlists)
      .where(eq(wishlists.ownerId, ownerId))
      .orderBy(asc(wishlists.id))
      .for("update");
  }
}
