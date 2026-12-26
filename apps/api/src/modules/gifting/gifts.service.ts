import { Injectable } from "@nestjs/common";
import type { Gift } from "@present/contracts";
import { and, desc, eq, inArray, isNull, type SQL } from "drizzle-orm";
import { Database } from "../../database/database.js";
import { canReadList, connectedTo, type Viewer } from "../access/predicates.js";
import { profiles } from "../users/users.schema.js";
import { toItem } from "../wishlists/items.service.js";
import { items, wishlists } from "../wishlists/wishlists.schema.js";
import { leftOf } from "./claim-rules.js";
import { ClaimStates, toClaim } from "./claim-states.js";
import { claims } from "./gifting.schema.js";

interface GiftRow {
  claims: typeof claims.$inferSelect;
  items: typeof items.$inferSelect;
  wishlists: typeof wishlists.$inferSelect;
  profiles: typeof profiles.$inferSelect;
}

const ownerOf = ({ profiles: owner }: GiftRow) => ({
  userId: owner.id,
  displayName: owner.displayName ?? "",
  avatarUrl: owner.avatarUrl,
});

/** "My gifts": everything the caller is getting, whatever became of the wish (US4.3, US4.4). */
@Injectable()
export class GiftsService {
  constructor(
    private readonly database: Database,
    private readonly states: ClaimStates,
  ) {}

  async of(me: Viewer): Promise<Gift[]> {
    const rows = await this.rows(me);
    // the same rows again, but only those that a condition of the access policy lets through
    const open = await this.among(rows, and(isNull(items.removedAt), canReadList(me)));
    const known = await this.among(rows, connectedTo(me.id, wishlists.ownerId));
    const claimed = await this.states.totals([...open]);
    return rows.map((row) => {
      const { id, title } = row.items;
      const listed = open.has(id);
      const total = claimed.get(id) ?? 0;
      const claim = toClaim(row.claims, listed ? row.items.quantity : total, total);
      const gift = { itemId: id, title, claim };
      if (listed) return { state: "listed", ...gift, ...this.wish(row, total) };
      if (!row.items.removedAt && !row.wishlists.removedAt) return { state: "closed", ...gift };
      return { state: "removed", ...gift, owner: known.has(id) ? ownerOf(row) : null };
    });
  }

  private wish(row: GiftRow, claimed: number) {
    const { url, imageUrl, price, quantity } = toItem(row.items);
    const { id, title } = row.wishlists;
    const left = leftOf(quantity, claimed);
    return {
      wanted: quantity,
      left,
      url,
      imageUrl,
      price,
      list: {
        id,
        title,
      },
      owner: ownerOf(row),
    };
  }

  private rows(me: Viewer): Promise<GiftRow[]> {
    return this.database.db
      .select()
      .from(claims)
      .innerJoin(items, eq(items.id, claims.itemId))
      .innerJoin(wishlists, eq(wishlists.id, items.wishlistId))
      .innerJoin(profiles, eq(profiles.id, wishlists.ownerId))
      .where(eq(claims.userId, me.id))
      .orderBy(desc(claims.createdAt), desc(claims.id));
  }

  private async among(rows: GiftRow[], condition: SQL | undefined): Promise<Set<string>> {
    if (!rows.length) return new Set();
    const ids = rows.map((row) => row.items.id);
    const found = await this.database.db
      .select({ id: items.id })
      .from(items)
      .innerJoin(wishlists, eq(wishlists.id, items.wishlistId))
      .where(and(inArray(items.id, ids), condition));
    return new Set(found.map((item) => item.id));
  }
}
