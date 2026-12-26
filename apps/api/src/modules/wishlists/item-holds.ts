import { Injectable } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import { Database, type Transaction } from "../../database/database.js";
import { conflict, forbidden, notFound } from "../../http.js";
import { canReadList, type Viewer } from "../access/predicates.js";
import { GroupsService } from "../groups/groups.service.js";
import { items, wishlists } from "./wishlists.schema.js";

export interface HeldItem {
  id: string;
  quantity: number;
  /** For the caller: on a list they can read, taken off it, or on a list closed to them. */
  state: "listed" | "removed" | "closed";
}

/** Items as those who give them need them: never the owner. */
@Injectable()
export class ItemHolds {
  constructor(
    private readonly database: Database,
    private readonly groups: GroupsService,
  ) {}

  /** The owner is refused in the same way always, before anything is known of claims (FR-002). */
  async requireGiveable(me: Viewer, itemId: string): Promise<void> {
    const place = await this.placeOf(itemId);
    if (!place) throw notFound();
    if (place.ownerId === me.id) throw forbidden();
  }

  /**
   * Holds the item, and everything that lets the caller read it, until the transaction ends:
   * a change that closes the list waits, and then finds the claim that was made meanwhile.
   */
  async hold(tx: Transaction, me: Viewer, itemId: string): Promise<HeldItem> {
    const { list, item } = await this.lockRows(tx, itemId);
    // it can have become theirs since the first look: they took over a guest's lists
    if (list.ownerId === me.id) throw forbidden();
    await this.groups.holdShared(tx, me.id, list.ownerId);
    const { quantity } = item;
    if (item.removedAt ?? list.removedAt) return { id: itemId, quantity, state: "removed" };
    const listed = await this.isListedFor(tx, me, itemId);
    return { id: itemId, quantity, state: listed ? "listed" : "closed" };
  }

  /** The list first, then the item: the order in which the owner's changes take them. */
  private async lockRows(tx: Transaction, itemId: string) {
    const place = await this.placeOf(itemId, tx);
    if (!place) throw notFound();
    const [list] = await tx
      .select()
      .from(wishlists)
      .where(eq(wishlists.id, place.listId))
      .for("share");
    const [item] = await tx.select().from(items).where(eq(items.id, itemId)).for("update");
    if (!list || !item) throw notFound();
    // moved to another list while this one was waited for
    if (item.wishlistId !== list.id) throw conflict("ITEMS_CHANGED", "The item has moved");
    return { list, item };
  }

  async isListedFor(tx: Transaction, me: Viewer, itemId: string): Promise<boolean> {
    const found = await tx
      .select({ id: items.id })
      .from(items)
      .innerJoin(wishlists, eq(wishlists.id, items.wishlistId))
      .where(and(eq(items.id, itemId), isNull(items.removedAt), canReadList(me)));
    return found.length > 0;
  }

  private async placeOf(itemId: string, db: Transaction | Database["db"] = this.database.db) {
    const [place] = await db
      .select({ listId: wishlists.id, ownerId: wishlists.ownerId })
      .from(items)
      .innerJoin(wishlists, eq(wishlists.id, items.wishlistId))
      .where(eq(items.id, itemId));
    return place;
  }
}
