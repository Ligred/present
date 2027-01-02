import { Injectable } from "@nestjs/common";
import { groupPicturesShown } from "@present/contracts";
import { and, asc, eq, isNotNull, isNull, lte, ne, sql } from "drizzle-orm";
import { Database } from "../../database/database.js";
import { canReadList, memberOf, type Viewer } from "../access/predicates.js";
import { groupMembers } from "../groups/groups.schema.js";
import { items, wishlists } from "./wishlists.schema.js";

/** The photos a group is shown with. Groups use it; it depends on nothing of theirs but tables. */
@Injectable()
export class GroupCovers {
  constructor(private readonly database: Database) {}

  /**
   * For each group of the viewer, the newest wishes with a photo on lists of the other members that
   * the viewer may read. What is taken has no part in it, so a photo that goes or comes says
   * nothing about a gift (FR-002), and the viewer's own lists are left out.
   */
  async seenBy(viewer: Viewer): Promise<Map<string, string[]>> {
    const ranked = this.database.db
      .select({
        groupId: groupMembers.groupId,
        url: items.imageUrl,
        place: sql<number>`row_number() over (partition by ${groupMembers.groupId}
          order by ${items.createdAt} desc, ${items.id})`.as("place"),
      })
      .from(items)
      .innerJoin(wishlists, eq(wishlists.id, items.wishlistId))
      .innerJoin(groupMembers, eq(groupMembers.userId, wishlists.ownerId))
      .where(
        and(
          memberOf(viewer.id, groupMembers.groupId),
          ne(wishlists.ownerId, viewer.id),
          canReadList(viewer),
          isNull(items.removedAt),
          isNotNull(items.imageUrl),
        ),
      )
      .as("ranked");
    const rows = await this.database.db
      .select()
      .from(ranked)
      .where(lte(ranked.place, groupPicturesShown))
      .orderBy(asc(ranked.place));
    const byGroup = Map.groupBy(rows, (row) => row.groupId);
    return new Map([...byGroup].map(([id, of]) => [id, of.flatMap(({ url }) => url ?? [])]));
  }
}
