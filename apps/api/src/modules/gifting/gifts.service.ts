import { Injectable } from "@nestjs/common";
import type { Gift } from "@present/contracts";
import { desc, eq } from "drizzle-orm";
import { Database, type Transaction } from "../../database/database.js";
import type { Viewer } from "../access/predicates.js";
import { ItemHolds, type OpenWish } from "../wishlists/item-holds.js";
import { leftOf } from "./claim-rules.js";
import { ClaimStates, toClaim, type ClaimRow } from "./claim-states.js";
import { claims } from "./gifting.schema.js";

/** "My gifts": everything the caller is getting, whatever became of the wish (US4.3, US4.4). */
@Injectable()
export class GiftsService {
  constructor(
    private readonly database: Database,
    private readonly items: ItemHolds,
    private readonly states: ClaimStates,
  ) {}

  /** Read as of one moment, so a wish that is closing just now is either open or closed. */
  of(me: Viewer): Promise<Gift[]> {
    return this.database.snapshot((tx) => this.read(tx, me));
  }

  private async read(tx: Transaction, me: Viewer): Promise<Gift[]> {
    const own = await tx
      .select()
      .from(claims)
      .where(eq(claims.userId, me.id))
      .orderBy(desc(claims.createdAt), desc(claims.id));
    const ids = own.map((claim) => claim.itemId);
    if (!ids.length) return [];
    const open = await this.items.openTo(me, ids, tx);
    const claimed = await this.states.totals([...open.keys()], tx);
    const gone = own.filter((claim) => !open.has(claim.itemId) && claim.closedTitle === null);
    const goneIds = gone.map((claim) => claim.itemId);
    const titles = await this.items.titlesOf(goneIds, tx);
    const owners = await this.items.ownersKnownTo(me, goneIds, tx);
    return own.map((claim) => {
      const { itemId, closedTitle } = claim;
      const wish = open.get(itemId);
      if (wish) return listed(claim, wish, claimed.get(itemId) ?? 0);
      // nothing is asked for any more, so there cannot be too many
      const rest = { itemId, claim: toClaim(claim, claim.quantity, claim.quantity) };
      if (closedTitle !== null) return { state: "closed", ...rest, title: closedTitle };
      const title = titles.get(itemId) ?? "";
      return { state: "removed", ...rest, title, owner: owners.get(itemId) ?? null };
    });
  }
}

function listed(claim: ClaimRow, { item, list, owner }: OpenWish, claimed: number): Gift {
  const { id, title, quantity, url, imageUrl, price } = item;
  return {
    state: "listed",
    itemId: id,
    title,
    claim: toClaim(claim, quantity, claimed),
    wanted: quantity,
    left: leftOf(quantity, claimed),
    url,
    imageUrl,
    price,
    list,
    owner,
  };
}
