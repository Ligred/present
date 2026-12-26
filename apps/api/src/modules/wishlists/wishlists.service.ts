import { Injectable } from "@nestjs/common";
import type {
  Audience,
  CreateWishlist,
  Item,
  OwnWishlistSummary,
  UpdateWishlist,
  Wishlist,
  WishlistSummary,
} from "@present/contracts";
import { and, asc, eq, isNull, type SQL } from "drizzle-orm";
import { Database, type Transaction } from "../../database/database.js";
import { conflict, forbidden, notFound } from "../../http.js";
import { canShareByLink } from "../access/list-rules.js";
import { canReadList, type Viewer } from "../access/predicates.js";
import { ClaimEndings } from "../gifting/claim-endings.js";
import { ClaimStates } from "../gifting/claim-states.js";
import { GroupsService } from "../groups/groups.service.js";
import { UsersService } from "../users/users.service.js";
import { Audiences } from "./audiences.js";
import { ItemsService } from "./items.service.js";
import { lockOwnList } from "./owned-lists.js";
import { ShareLinks } from "./share-links.js";
import { wishlists } from "./wishlists.schema.js";

export const listsPerUser = 50;
const coversPerList = 3;
const onlyMe = { visibility: "private" } as const;

const summary = (list: { id: string; title: string }, items: Item[]): WishlistSummary => ({
  id: list.id,
  title: list.title,
  itemCount: items.length,
  covers: items.flatMap((item) => item.imageUrl ?? []).slice(0, coversPerList),
});

/** Lists that still exist and belong to someone. */
export const activeListsOf = (ownerId: string) =>
  and(eq(wishlists.ownerId, ownerId), isNull(wishlists.removedAt));

@Injectable()
export class WishlistsService {
  constructor(
    private readonly database: Database,
    private readonly groups: GroupsService,
    private readonly users: UsersService,
    private readonly audiences: Audiences,
    private readonly items: ItemsService,
    private readonly links: ShareLinks,
    private readonly claims: ClaimStates,
    private readonly endings: ClaimEndings,
  ) {}

  async mine(me: Viewer): Promise<OwnWishlistSummary[]> {
    const lists = await this.select(activeListsOf(me.id));
    const items = await this.items.of(lists.map((list) => list.id));
    const audiences = await this.audiences.name(me.id, lists);
    return lists.map((list) => ({
      ...summary(list, items.get(list.id) ?? []),
      audience: audiences.get(list.id) ?? onlyMe,
    }));
  }

  /** The lists of one person that the caller can read; none looks the same as no such person. */
  async of(me: Viewer, ownerId: string): Promise<WishlistSummary[]> {
    const lists = await this.select(and(eq(wishlists.ownerId, ownerId), canReadList(me)));
    const items = await this.items.of(lists.map((list) => list.id));
    return lists.map((list) => summary(list, items.get(list.id) ?? []));
  }

  async get(me: Viewer, listId: string): Promise<Wishlist> {
    const [list] = await this.select(and(eq(wishlists.id, listId), canReadList(me)));
    if (!list) throw notFound();
    const { id, title, description, ownerId } = list;
    const items = (await this.items.of([id])).get(id) ?? [];
    const audience = (await this.audiences.name(ownerId, [list])).get(id) ?? onlyMe;
    const view = { id, title, description };
    if (ownerId === me.id) return { role: "owner", ...view, items, audience };
    return {
      role: "reader",
      ...view,
      items: await this.claims.asSeenBy(me.id, items),
      audience: await this.audiences.asSeenBy(me.id, audience),
      owner: { userId: ownerId, ...(await this.users.card(ownerId)) },
    };
  }

  async create(me: Viewer, { title, description, audience }: CreateWishlist): Promise<Wishlist> {
    await this.requireAllowed(me, audience);
    const id = await this.database.db.transaction(async (tx) => {
      // one person's requests take turns, so two cannot pass the limit together
      await this.groups.lockLivePerson(tx, me.id);
      if ((await tx.$count(wishlists, activeListsOf(me.id))) >= listsPerUser) throw tooManyLists();
      const [list] = await tx
        .insert(wishlists)
        .values({
          ownerId: me.id,
          title,
          description: description ?? null,
          visibility: audience.visibility,
        })
        .returning({ id: wishlists.id });
      if (!list) throw new Error("insert returned no list");
      await this.applyAudience(tx, list.id, audience);
      return list.id;
    });
    return this.get(me, id);
  }

  async update(me: Viewer, listId: string, changes: UpdateWishlist): Promise<Wishlist> {
    const { audience, ...texts } = changes;
    await this.database.db.transaction((tx) => lockOwnList(tx, me, listId));
    await this.requireAllowed(me, audience);
    await this.database.db.transaction(async (tx) => {
      const before = await lockOwnList(tx, me, listId);
      const columns = { ...texts, ...(audience && { visibility: audience.visibility }) };
      await tx.update(wishlists).set(columns).where(eq(wishlists.id, listId));
      // sharing by link again changes nothing, so the link people already have keeps working
      const sameLink = before.visibility === "link" && audience?.visibility === "link";
      if (!audience || sameLink) return;
      await this.applyAudience(tx, listId, audience);
      await this.endings.afterListChange(tx, listId);
    });
    return this.get(me, listId);
  }

  /** Hides the list with everything in it (FR-022) and ends its link. */
  async remove(me: Viewer, listId: string): Promise<void> {
    await this.database.db.transaction(async (tx) => {
      await lockOwnList(tx, me, listId);
      await this.links.holdGrants(tx, listId);
      await this.endings.afterListChange(tx, listId);
      await tx.update(wishlists).set({ removedAt: new Date() }).where(eq(wishlists.id, listId));
      await this.links.end(tx, listId);
    });
  }

  private select(where: SQL | undefined) {
    return this.database.db
      .select()
      .from(wishlists)
      .where(where)
      .orderBy(asc(wishlists.createdAt), asc(wishlists.id));
  }

  private async requireAllowed(me: Viewer, audience: Audience | undefined): Promise<void> {
    if (audience?.visibility === "link" && !canShareByLink(me)) throw forbidden();
    await this.audiences.requireOwn(me.id, audience);
  }

  private async applyAudience(tx: Transaction, listId: string, audience: Audience) {
    await this.audiences.replace(tx, listId, audience);
    if (audience.visibility === "link") await this.links.renew(tx, listId);
    else await this.links.end(tx, listId);
  }
}

export const tooManyLists = () => conflict("LIST_LIMIT", "Too many lists");
