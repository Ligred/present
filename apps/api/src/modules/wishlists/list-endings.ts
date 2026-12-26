import { Injectable } from "@nestjs/common";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Transaction } from "../../database/database.js";
import { items, linkGrants, wishlistPeople, wishlists } from "./wishlists.schema.js";
import { activeListsOf, listsPerUser, tooManyLists } from "./wishlists.service.js";

/** The tables that name a person who may read a list. */
const audiences = [wishlistPeople, linkGrants] as const;

const listsOf = (tx: Transaction, ownerId: string) =>
  tx.select({ id: wishlists.id }).from(wishlists).where(eq(wishlists.ownerId, ownerId));

/**
 * What happens to lists when an account is deleted or a guest becomes part of one. The steps
 * are apart because locks go in one order: the person, their lists, groups, profiles, and
 * last the rows that name a reader.
 */
@Injectable()
export class ListEndings {
  /** Every list of these people, held before anything else of theirs changes. */
  async lock(tx: Transaction, ownerIds: string[]): Promise<void> {
    await tx
      .select({ id: wishlists.id })
      .from(wishlists)
      .where(inArray(wishlists.ownerId, ownerIds))
      .orderBy(asc(wishlists.id))
      .for("update");
  }

  /**
   * Removes a person's lists (FR-012). Titles stay for whoever is getting an item; nothing
   * else about them does.
   */
  async release(tx: Transaction, ownerId: string): Promise<void> {
    await tx
      .update(items)
      .set({ url: null, imageUrl: null, priceMinor: null, currency: null, note: null })
      .where(inArray(items.wishlistId, listsOf(tx, ownerId)));
    await tx
      .update(wishlists)
      .set({
        description: null,
        shareTokenHash: null,
        shareTokenEncrypted: null,
        removedAt: new Date(),
      })
      .where(eq(wishlists.ownerId, ownerId));
  }

  /** The last step for a deleted person: nobody opens their links, and they read nothing. */
  async forget(tx: Transaction, userId: string): Promise<void> {
    await tx.delete(linkGrants).where(inArray(linkGrants.wishlistId, listsOf(tx, userId)));
    for (const table of audiences) await tx.delete(table).where(eq(table.userId, userId));
  }

  /** Gives a guest's lists, and the lists shared with them, to an account (US8.6). */
  async hand(tx: Transaction, guestId: string, accountId: string): Promise<void> {
    await tx.update(wishlists).set({ ownerId: accountId }).where(eq(wishlists.ownerId, guestId));
    if ((await tx.$count(wishlists, activeListsOf(accountId))) > listsPerUser) {
      throw tooManyLists();
    }
    for (const table of audiences) {
      await tx
        .insert(table)
        .select(
          tx
            .select({
              wishlistId: table.wishlistId,
              userId: sql<string>`${accountId}::uuid`.as("user_id"),
              createdAt: table.createdAt,
            })
            .from(table)
            .where(eq(table.userId, guestId)),
        )
        .onConflictDoNothing();
      await tx.delete(table).where(eq(table.userId, guestId));
      // nobody is a reader of their own list
      await tx
        .delete(table)
        .where(and(eq(table.userId, accountId), inArray(table.wishlistId, listsOf(tx, accountId))));
    }
  }
}
