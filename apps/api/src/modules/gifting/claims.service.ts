import { Injectable } from "@nestjs/common";
import type { PutClaim } from "@present/contracts";
import { and, eq } from "drizzle-orm";
import { Database, type Transaction } from "../../database/database.js";
import { conflict, notFound } from "../../http.js";
import type { Viewer } from "../access/predicates.js";
import { GroupsService } from "../groups/groups.service.js";
import { ItemHolds, type HeldItem } from "../wishlists/item-holds.js";
import { fits, leftOf } from "./claim-rules.js";
import { ClaimStates } from "./claim-states.js";
import { claims } from "./gifting.schema.js";
import { PoolStates } from "./pool-states.js";

const claimOf = (userId: string, itemId: string) =>
  and(eq(claims.userId, userId), eq(claims.itemId, itemId));

/** "I am getting this": one claim per person and item. */
@Injectable()
export class ClaimsService {
  constructor(
    private readonly database: Database,
    private readonly groups: GroupsService,
    private readonly items: ItemHolds,
    private readonly states: ClaimStates,
    private readonly pools: PoolStates,
  ) {}

  /** Makes the caller's claim, or changes it. The item's row is held, so claims take turns. */
  async put(me: Viewer, itemId: string, values: PutClaim): Promise<void> {
    await this.items.requireGiveable(me, itemId);
    await this.database.db.transaction(async (tx) => {
      await this.groups.lockLivePerson(tx, me.id);
      const item = await this.items.hold(tx, me, itemId);
      const [own] = await tx.select().from(claims).where(claimOf(me.id, itemId));
      // off the list, only a claim made before can still change; closed, not even that
      const changeable =
        item.state === "listed" || (item.state === "removed" && own?.closedTitle === null);
      if (!changeable) throw notFound();
      if (await this.pools.isPooled(tx, itemId)) {
        throw conflict("ITEM_IN_POOL", "It is being bought together");
      }
      await this.requireRoom(tx, item, values.quantity, own?.quantity ?? 0);
      await tx
        .insert(claims)
        .values({ itemId, userId: me.id, ...values })
        .onConflictDoUpdate({ target: [claims.itemId, claims.userId], set: values });
    });
  }

  /** Repeating it changes nothing. A claim on something that is gone can still be let go. */
  async cancel(me: Viewer, itemId: string): Promise<void> {
    await this.items.requireGiveable(me, itemId);
    await this.database.db.transaction(async (tx) => {
      await this.groups.lockLivePerson(tx, me.id);
      const gone = await tx
        .delete(claims)
        .where(claimOf(me.id, itemId))
        .returning({ id: claims.id });
      if (!gone.length && !(await this.items.isListedFor(tx, me, itemId))) throw notFound();
    });
  }

  private async requireRoom(tx: Transaction, item: HeldItem, wanted: number, own: number) {
    const claimed = (await this.states.totals([item.id], tx)).get(item.id) ?? 0;
    const others = claimed - own;
    const offered = item.state === "listed" ? item.quantity : 0;
    if (fits({ wanted, own, others, offered })) return;
    throw leftOf(offered, others) > 0
      ? conflict("NOT_ENOUGH_LEFT", "Fewer are left")
      : conflict("ITEM_ALREADY_CLAIMED", "Someone else is getting it");
  }
}
