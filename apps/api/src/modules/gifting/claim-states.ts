import { Injectable } from "@nestjs/common";
import type { Claim, Item, ReaderItem } from "@present/contracts";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { Database, type Transaction } from "../../database/database.js";
import { connectedTo } from "../access/predicates.js";
import { profiles } from "../users/users.schema.js";
import { isOverbooked, leftOf } from "./claim-rules.js";
import { claims } from "./gifting.schema.js";

export type ClaimRow = typeof claims.$inferSelect;

/** How a claimer sees their own claim; `claimed` counts everyone's. */
export const toClaim = (
  { quantity, showName, status }: ClaimRow,
  offered: number,
  claimed: number,
): Claim => ({ quantity, showName, status, overbooked: isOverbooked(offered, claimed) });

/** What claims say about items. Only for a reader who is not the owner (FR-002, FR-004). */
@Injectable()
export class ClaimStates {
  constructor(private readonly database: Database) {}

  async asSeenBy(readerId: string, items: Item[]): Promise<ReaderItem[]> {
    const ids = items.map((item) => item.id);
    if (!ids.length) return [];
    const own = await this.database.db
      .select()
      .from(claims)
      .where(and(eq(claims.userId, readerId), inArray(claims.itemId, ids)));
    const claimed = await this.totals(ids);
    const givers = await this.named(readerId, ids);
    return items.map((item) => {
      const taken = claimed.get(item.id) ?? 0;
      const mine = own.find((claim) => claim.itemId === item.id);
      return {
        ...item,
        left: leftOf(item.quantity, taken),
        mine: mine ? toClaim(mine, item.quantity, taken) : null,
        givers: givers
          .filter((giver) => giver.itemId === item.id)
          .map(({ itemId: _, displayName, ...giver }) => ({
            ...giver,
            displayName: displayName ?? "",
          })),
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

  /** Givers who show their name, to someone who shares a group with them (US4.1). */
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
      .where(
        and(
          inArray(claims.itemId, itemIds),
          eq(claims.showName, true),
          connectedTo(readerId, claims.userId),
        ),
      )
      .orderBy(asc(claims.createdAt), asc(claims.id));
  }
}
