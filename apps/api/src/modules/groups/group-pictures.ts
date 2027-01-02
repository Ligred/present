import { Injectable } from "@nestjs/common";
import { groupPicturesShown, type GroupSummary, type PersonCard } from "@present/contracts";
import { and, asc, eq, isNull, lte, ne, sql } from "drizzle-orm";
import { Database } from "../../database/database.js";
import { memberOf, type Viewer } from "../access/predicates.js";
import { profiles } from "../users/users.schema.js";
import { GroupCovers } from "../wishlists/group-covers.js";
import { groupMembers } from "./groups.schema.js";

/** The faces and photos that groups are shown with in a list. */
@Injectable()
export class GroupPictures {
  constructor(
    private readonly database: Database,
    private readonly covers: GroupCovers,
  ) {}

  /** For all groups of the viewer at once, so a list takes as many queries for 30 as for one. */
  async seenBy(viewer: Viewer) {
    const faces = await this.faces(viewer.id);
    const covers = await this.covers.seenBy(viewer);
    return (groupId: string): Pick<GroupSummary, "faces" | "covers"> => ({
      faces: faces.get(groupId) ?? [],
      covers: covers.get(groupId) ?? [],
    });
  }

  /** The others in each group, whoever came first. */
  private async faces(me: string): Promise<Map<string, PersonCard[]>> {
    const ranked = this.database.db
      .select({
        groupId: groupMembers.groupId,
        userId: profiles.id,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
        place: sql<number>`row_number() over (partition by ${groupMembers.groupId}
          order by ${groupMembers.createdAt}, ${profiles.id})`.as("place"),
      })
      .from(groupMembers)
      .innerJoin(profiles, eq(profiles.id, groupMembers.userId))
      .where(
        and(memberOf(me, groupMembers.groupId), ne(profiles.id, me), isNull(profiles.deletedAt)),
      )
      .as("ranked");
    const rows = await this.database.db
      .select()
      .from(ranked)
      .where(lte(ranked.place, groupPicturesShown))
      .orderBy(asc(ranked.place));
    const card = ({ userId, displayName, avatarUrl }: (typeof rows)[number]) => ({
      userId,
      displayName: displayName ?? "",
      avatarUrl,
    });
    const byGroup = Map.groupBy(rows, (row) => row.groupId);
    return new Map([...byGroup].map(([id, people]) => [id, people.map(card)]));
  }
}
