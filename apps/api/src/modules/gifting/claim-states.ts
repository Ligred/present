import { Injectable } from "@nestjs/common";
import type { Claim, Item, ReaderItem } from "@present/contracts";
import { and, asc, eq, inArray, not, sql } from "drizzle-orm";
import { Database, type Transaction } from "../../database/database.js";
import { connectedTo, hiddenBySanta, type Viewer } from "../access/predicates.js";
import { profiles } from "../users/users.schema.js";
import { items, wishlists } from "../wishlists/wishlists.schema.js";
import { isOverbooked, leftOf } from "./claim-rules.js";
import { claims } from "./gifting.schema.js";
import { PoolStates } from "./pool-states.js";

export type ClaimRow = typeof claims.$inferSelect;

/** How a claimer sees their own claim; `claimed` counts everyone's. */
export const toClaim = (
  { quantity, showName, status }: ClaimRow,
  offered: number,
  claimed: number,
): Claim => ({ quantity, showName, status, overbooked: isOverbooked(offered, claimed) });

/** What claims and pools say about items. Only for a reader who is not the owner (FR-002, FR-004). */
@Injectable()
export class ClaimStates {
  constructor(
    private readonly database: Database,
    private readonly pools: PoolStates,
  ) {}

  async asSeenBy(reader: Viewer, wishes: Item[]): Promise<ReaderItem[]> {
    const ids = wishes.map((item) => item.id);
    if (!ids.length) return [];
    const own = await this.database.db
      .select()
      .from(claims)
      .where(and(eq(claims.userId, reader.id), inArray(claims.itemId, ids)));
    const claimed = await this.totals(ids);
    const givers = await this.named(reader.id, ids);
    const pools = await this.pools.onItems(reader, ids);
    return wishes.map((item) => {
      const taken = claimed.get(item.id) ?? 0;
      const mine = own.find((claim) => claim.itemId === item.id);
      const pool = pools.get(item.id);
      return {
        ...item,
        // a pool takes the whole wish, however many are asked for (US5.4)
        left: pool === undefined ? leftOf(item.quantity, taken) : 0,
        mine: mine ? toClaim(mine, item.quantity, taken) : null,
        givers: givers
          .filter((giver) => giver.itemId === item.id)
          .map(({ itemId: _, displayName, ...giver }) => ({
            ...giver,
            displayName: displayName ?? "",
          })),
        pool: pool === undefined ? null : { mine: pool },
      };
    });
  }

  /** How many pieces of each item are claimed, by everyone together. */
  async totals(
    itemIds: string[],
    db: Transaction | Database["db"] = this.database.db,
  ): Promise<Map<string, number>> {
    if (!itemIds.length) return new Map();
    const rows = await db
      .select({ itemId: claims.itemId, claimed: sql<number>`sum(${claims.quantity})::int` })
      .from(claims)
      .where(inArray(claims.itemId, itemIds))
      .groupBy(claims.itemId);
    return new Map(rows.map((row) => [row.itemId, row.claimed]));
  }

  /** Givers who show their name, to who shares a group with them but no drawn Santa (US4.1). */
  private named(readerId: string, itemIds: string[]) {
    return this.database.db
      .select({
        itemId: claims.itemId,
        userId: profiles.id,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
      })
      .from(claims)
      .innerJoin(profiles, eq(profiles.id, claims.userId))
      .innerJoin(items, eq(items.id, claims.itemId))
      .innerJoin(wishlists, eq(wishlists.id, items.wishlistId))
      .where(
        and(
          inArray(claims.itemId, itemIds),
          eq(claims.showName, true),
          connectedTo(readerId, claims.userId),
          not(hiddenBySanta(readerId)),
        ),
      )
      .orderBy(asc(claims.createdAt), asc(claims.id));
  }
}
