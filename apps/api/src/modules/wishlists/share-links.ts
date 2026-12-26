import { Injectable, NotFoundException } from "@nestjs/common";
import type { ShareToken } from "@present/contracts";
import { and, asc, eq } from "drizzle-orm";
import { Database, type Transaction } from "../../database/database.js";
import { conflict, forbidden, unauthenticated } from "../../http.js";
import { canShareByLink } from "../access/list-rules.js";
import { mayHoldLink, sharedByLink, type Viewer } from "../access/predicates.js";
import { ClaimEndings } from "../gifting/claim-endings.js";
import { GroupsService } from "../groups/groups.service.js";
import { lockOwnList } from "./owned-lists.js";
import { ShareTokens } from "./share-tokens.js";
import { linkGrants, wishlists } from "./wishlists.schema.js";

/** One answer for every token that opens nothing. */
const invalid = () =>
  new NotFoundException({ code: "LINK_INVALID", message: "This link does not work" });

/** The secret link of a list and the access it gives to signed-in readers. */
@Injectable()
export class ShareLinks {
  constructor(
    private readonly database: Database,
    private readonly tokens: ShareTokens,
    private readonly groups: GroupsService,
    private readonly claims: ClaimEndings,
  ) {}

  /** The same link each time, so the owner can copy it again. */
  async read(me: Viewer, listId: string): Promise<ShareToken> {
    return this.database.db.transaction(async (tx) => {
      const sealed = (await this.lockShared(tx, me, listId)).shareTokenEncrypted;
      if (!sealed) throw new Error("a list shared by link has no token");
      return { token: this.tokens.open(listId, sealed) };
    });
  }

  /** A new link; the old one and everyone who came through it lose access. */
  async reset(me: Viewer, listId: string): Promise<ShareToken> {
    return this.database.db.transaction(async (tx) => {
      await this.lockShared(tx, me, listId);
      const token = await this.renew(tx, listId);
      await this.claims.afterListChange(tx, listId);
      return { token };
    });
  }

  async renew(tx: Transaction, listId: string): Promise<string> {
    const { token, hash, sealed } = this.tokens.issue(listId);
    await this.replace(tx, listId, { shareTokenHash: hash, shareTokenEncrypted: sealed });
    return token;
  }

  async end(tx: Transaction, listId: string): Promise<void> {
    await this.replace(tx, listId, { shareTokenHash: null, shareTokenEncrypted: null });
  }

  /**
   * The list a token opens, and whether the reader may come back to it without the token.
   * The list's row is held, so a reset cannot slip between the check and the grant.
   */
  async enter(token: string, me: Viewer | undefined) {
    const opened = sharedByLink(this.tokens.hash(token));
    return this.database.db.transaction(async (tx) => {
      const [list] = await tx
        .select({
          id: wishlists.id,
          ownerId: wishlists.ownerId,
          title: wishlists.title,
          description: wishlists.description,
        })
        .from(wishlists)
        .where(opened)
        .for("share");
      if (!list) throw invalid();
      if (!me) return { ...list, remembered: false };
      if (list.ownerId === me.id) return { ...list, remembered: true };
      const [held] = await tx
        .select({ id: wishlists.id })
        .from(wishlists)
        .where(and(opened, mayHoldLink(me)));
      if (!held) return { ...list, remembered: false };
      // their account may have ended since the request was let in
      if (!(await this.groups.holdPeople(tx, [me.id])).has(me.id)) throw unauthenticated();
      const granted = await tx
        .insert(linkGrants)
        .values({ wishlistId: list.id, userId: me.id })
        .onConflictDoNothing()
        .returning({ userId: linkGrants.userId });
      if (granted.length) await this.claims.afterPeopleChange(tx, [me.id]);
      return { ...list, remembered: true };
    });
  }

  /** Whoever opened the link; an account that is ending may be changing the same rows. */
  async holdGrants(tx: Transaction, listId: string): Promise<void> {
    await tx
      .select({ userId: linkGrants.userId })
      .from(linkGrants)
      .where(eq(linkGrants.wishlistId, listId))
      .orderBy(asc(linkGrants.userId))
      .for("update");
  }

  private async replace(
    tx: Transaction,
    listId: string,
    token: Pick<typeof wishlists.$inferSelect, "shareTokenHash" | "shareTokenEncrypted">,
  ) {
    await tx.update(wishlists).set(token).where(eq(wishlists.id, listId));
    await tx.delete(linkGrants).where(eq(linkGrants.wishlistId, listId));
  }

  private async lockShared(tx: Transaction, me: Viewer, listId: string) {
    const list = await lockOwnList(tx, me, listId);
    if (!canShareByLink(me)) throw forbidden();
    if (list.visibility !== "link") throw conflict("NOT_SHARED", "The list has no link");
    return list;
  }
}
