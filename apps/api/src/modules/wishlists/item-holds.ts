import { Injectable } from "@nestjs/common";
import type { Item, PersonCard, PoolInvitee } from "@present/contracts";
import { and, asc, eq, inArray, isNull, ne, or, type SQL } from "drizzle-orm";
import { Database, type Transaction } from "../../database/database.js";
import { conflict, forbidden, notFound } from "../../http.js";
import { canReadList, connectedTo, type Viewer } from "../access/predicates.js";
import { GroupsService } from "../groups/groups.service.js";
import { profiles } from "../users/users.schema.js";
import { toItem } from "./items.service.js";
import { items, wishlists } from "./wishlists.schema.js";

export interface HeldItem {
  id: string;
  quantity: number;
  /** For the caller: on a list they can read, taken off it, or on a list closed to them. */
  state: "listed" | "removed" | "closed";
}

/** A wish on a list that the giver can read. */
export interface OpenWish {
  item: Item;
  list: { id: string; title: string };
  owner: PersonCard;
}

const owner = {
  userId: profiles.id,
  displayName: profiles.displayName,
  avatarUrl: profiles.avatarUrl,
};
const toCard = (row: { userId: string; displayName: string | null; avatarUrl: string | null }) => ({
  ...row,
  displayName: row.displayName ?? "",
});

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

  /**
   * Holds a wish that several people want to buy together. Who is in the pool is judged once
   * it is written, so nothing else is held. Its owner gets the answer for one that does not
   * exist (FR-002).
   */
  async holdListed(tx: Transaction, me: Viewer, itemId: string) {
    const { list, item } = await this.lockRows(tx, itemId);
    const open = list.ownerId !== me.id && (await this.isListedFor(tx, me, itemId));
    if (!open) throw notFound();
    return { title: item.title, ownerId: list.ownerId };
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

  async isListedFor(
    tx: Transaction | Database["db"],
    me: Viewer,
    itemId: string,
  ): Promise<boolean> {
    const found = await tx
      .select({ id: items.id })
      .from(items)
      .innerJoin(wishlists, eq(wishlists.id, items.wishlistId))
      .where(and(eq(items.id, itemId), isNull(items.removedAt), canReadList(me)));
    return found.length > 0;
  }

  /** The wishes among these that are still on a list the caller can read. */
  async openTo(me: Viewer, itemIds: string[], tx: Transaction): Promise<Map<string, OpenWish>> {
    const list = { id: wishlists.id, title: wishlists.title };
    const rows = await tx
      .select({ item: items, list, owner })
      .from(items)
      .innerJoin(wishlists, eq(wishlists.id, items.wishlistId))
      .innerJoin(profiles, eq(profiles.id, wishlists.ownerId))
      .where(and(inArray(items.id, itemIds), isNull(items.removedAt), canReadList(me)));
    return new Map(
      rows.map((row) => [
        row.item.id,
        { item: toItem(row.item), list: row.list, owner: toCard(row.owner) },
      ]),
    );
  }

  /** The titles of these wishes, wherever they are now: only for who has claimed them. */
  async titlesOf(itemIds: string[], tx: Transaction): Promise<Map<string, string>> {
    const rows = await tx
      .select({ id: items.id, title: items.title })
      .from(items)
      .where(inArray(items.id, itemIds));
    return new Map(rows.map((row) => [row.id, row.title]));
  }

  /** Whose these wishes are, where the caller knows them or can still read the list. */
  async ownersKnownTo(
    me: Viewer,
    itemIds: string[],
    tx: Transaction,
  ): Promise<Map<string, PersonCard>> {
    const known: SQL | undefined = or(connectedTo(me.id, wishlists.ownerId), canReadList(me));
    const rows = await tx
      .select({ id: items.id, owner })
      .from(items)
      .innerJoin(wishlists, eq(wishlists.id, items.wishlistId))
      .innerJoin(profiles, eq(profiles.id, wishlists.ownerId))
      .where(and(inArray(items.id, itemIds), known));
    return new Map(rows.map((row) => [row.id, toCard(row.owner)]));
  }

  /**
   * The caller's connections who can read a wish of someone else, to buy it together. Knowing
   * who that is comes with organizing it; the list itself does not say (US3.3).
   */
  async readersKnownTo(me: Viewer, itemId: string): Promise<PoolInvitee[]> {
    const place = await this.placeOf(itemId);
    const open = place && place.ownerId !== me.id;
    if (!open || !(await this.isListedFor(this.database.db, me, itemId))) throw notFound();
    const rows = await this.database.db
      .select({ ...owner, isGuest: profiles.isGuest })
      .from(profiles)
      .innerJoin(wishlists, eq(wishlists.id, place.listId))
      .where(
        and(
          connectedTo(me.id, profiles.id),
          ne(profiles.id, wishlists.ownerId),
          canReadList(profiles),
        ),
      )
      .orderBy(asc(profiles.displayName), asc(profiles.id));
    return rows.map(({ isGuest, ...row }) => ({ ...toCard(row), isGuest }));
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
