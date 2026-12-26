import { Injectable } from "@nestjs/common";
import type { CreateItem, Item, UpdateItem } from "@present/contracts";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { Database, type Transaction } from "../../database/database.js";
import { conflict, notFound } from "../../http.js";
import type { Viewer } from "../access/predicates.js";
import { ClaimEndings } from "../gifting/claim-endings.js";
import { lockOwnList, lockOwnLists } from "./owned-lists.js";
import { items } from "./wishlists.schema.js";

const itemsPerList = 200;

/** Not deleted by the owner. */
const listed = () => isNull(items.removedAt);
const inList = (listId: string) => and(eq(items.wishlistId, listId), listed());

export const toItem = (row: typeof items.$inferSelect): Item => ({
  id: row.id,
  title: row.title,
  url: row.url,
  imageUrl: row.imageUrl,
  price:
    row.priceMinor !== null && row.currency !== null
      ? { minor: row.priceMinor, currency: row.currency }
      : null,
  note: row.note,
  priority: row.priority,
  quantity: row.quantity,
});

/** The columns for what was sent; a price is two of them. */
const toColumns = <Values extends Partial<CreateItem>>({ price, ...values }: Values) => ({
  ...values,
  ...(price !== undefined && {
    priceMinor: price?.minor ?? null,
    currency: price?.currency ?? null,
  }),
});

@Injectable()
export class ItemsService {
  constructor(
    private readonly database: Database,
    private readonly claims: ClaimEndings,
  ) {}

  /** The items of lists the caller may read, each list in its owner's order. */
  async of(listIds: string[]): Promise<Map<string, Item[]>> {
    const byList = new Map<string, Item[]>(listIds.map((id) => [id, []]));
    if (!listIds.length) return byList;
    const rows = await this.database.db
      .select()
      .from(items)
      .where(and(inArray(items.wishlistId, listIds), listed()))
      .orderBy(asc(items.position), asc(items.createdAt), asc(items.id));
    for (const row of rows) byList.get(row.wishlistId)?.push(toItem(row));
    return byList;
  }

  async add(me: Viewer, listId: string, values: CreateItem): Promise<Item> {
    return this.database.db.transaction(async (tx) => {
      await lockOwnList(tx, me, listId);
      const position = await this.placeIn(tx, listId);
      const [row] = await tx
        .insert(items)
        .values({ ...toColumns(values), title: values.title, wishlistId: listId, position })
        .returning();
      if (!row) throw new Error("insert returned no item");
      return toItem(row);
    });
  }

  /** Changes an item, and moves it when another of the owner's lists is named. */
  async update(me: Viewer, itemId: string, changes: UpdateItem): Promise<Item> {
    const { wishlistId: target, ...values } = changes;
    return this.database.db.transaction(async (tx) => {
      const from = await this.lockListOf(tx, me, itemId, target);
      const moves = target !== undefined && target !== from;
      if (moves) {
        const place = { wishlistId: target, position: await this.placeIn(tx, target) };
        await tx
          .update(items)
          .set(place)
          .where(and(eq(items.id, itemId), inList(from)));
        // before the new title, which is not for whoever cannot follow the item there
        await this.claims.afterListChange(tx, target);
      }
      const columns = toColumns(values);
      const own = and(eq(items.id, itemId), inList(target ?? from));
      const [row] = Object.keys(columns).length
        ? await tx.update(items).set(columns).where(own).returning()
        : await tx.select().from(items).where(own);
      if (!row) throw notFound();
      return toItem(row);
    });
  }

  /** Hides the item and keeps the row, whoever has claimed it (FR-022). */
  async remove(me: Viewer, itemId: string): Promise<void> {
    await this.database.db.transaction(async (tx) => {
      const listId = await this.lockListOf(tx, me, itemId);
      await this.claims.afterListChange(tx, listId);
      const removed = await tx
        .update(items)
        .set({ removedAt: new Date() })
        .where(and(eq(items.id, itemId), inList(listId)))
        .returning({ id: items.id });
      if (!removed.length) throw notFound();
    });
  }

  /** `itemIds` must be exactly the items there now, so nothing added meanwhile is lost. */
  async reorder(me: Viewer, listId: string, itemIds: string[]): Promise<void> {
    await this.database.db.transaction(async (tx) => {
      await lockOwnList(tx, me, listId);
      const rows = await tx.select({ id: items.id }).from(items).where(inList(listId));
      const current = new Set(rows.map((row) => row.id));
      const complete =
        new Set(itemIds).size === current.size &&
        itemIds.length === current.size &&
        itemIds.every((id) => current.has(id));
      if (!complete) throw conflict("ITEMS_CHANGED", "The list has other items now");
      if (!itemIds.length) return;
      const order = sql.join(
        itemIds.map((id) => sql`${id}::uuid`),
        sql`, `,
      );
      await tx
        .update(items)
        .set({ position: sql`array_position(array[${order}], ${items.id})` })
        .where(inList(listId));
    });
  }

  /** Locks the item's list, and the one it moves to. */
  private async lockListOf(tx: Transaction, me: Viewer, itemId: string, target?: string) {
    const [item] = await tx
      .select({ listId: items.wishlistId })
      .from(items)
      .where(and(eq(items.id, itemId), listed()));
    if (!item) throw notFound();
    await lockOwnLists(tx, me, [item.listId, target ?? item.listId]);
    return item.listId;
  }

  /** The next free position of a locked list, or a refusal when it is full (FR-021). */
  private async placeIn(tx: Transaction, listId: string): Promise<number> {
    const [held] = await tx
      .select({
        active: sql<number>`count(*)::int`,
        last: sql<number>`coalesce(max(${items.position}), 0)::int`,
      })
      .from(items)
      .where(inList(listId));
    if ((held?.active ?? 0) >= itemsPerList) throw conflict("ITEM_LIMIT", "The list is full");
    return (held?.last ?? 0) + 1;
  }
}
