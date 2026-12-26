import { Injectable } from "@nestjs/common";
import type { Audience, NamedAudience, ReaderAudience } from "@present/contracts";
import { eq, inArray } from "drizzle-orm";
import { Database, type Transaction } from "../../database/database.js";
import { badRequest } from "../../http.js";
import { GroupsService } from "../groups/groups.service.js";
import { wishlistGroups, wishlistPeople, wishlists } from "./wishlists.schema.js";

type ListAudience = Pick<typeof wishlists.$inferSelect, "id" | "visibility">;

/** The people and groups an owner names for a "selected" list. */
@Injectable()
export class Audiences {
  constructor(
    private readonly database: Database,
    private readonly groups: GroupsService,
  ) {}

  /** Only the owner's own connections and groups can be named. */
  async requireOwn(ownerId: string, audience: Audience | undefined): Promise<void> {
    if (audience?.visibility !== "selected") return;
    const { people, groups } = await this.around(ownerId);
    const known =
      audience.people.every((id) => people.has(id)) &&
      audience.groups.every((id) => groups.has(id));
    if (!known) throw badRequest();
  }

  /** Replaces the names; a list that is not "selected" keeps none from before. */
  async replace(tx: Transaction, listId: string, audience: Audience): Promise<void> {
    const named = audience.visibility === "selected" ? audience : { people: [], groups: [] };
    // groups, then people, then the rows that name them: the order the end of an account
    // takes them in. The groups named before count too, since deleting one removes its row.
    const before = await tx
      .select({ groupId: wishlistGroups.groupId })
      .from(wishlistGroups)
      .where(eq(wishlistGroups.wishlistId, listId));
    const touched = [...named.groups, ...before.map((row) => row.groupId)];
    const groupsThere = await this.groups.holdGroups(tx, touched);
    const peopleThere = await this.groups.holdPeople(tx, named.people);
    const known =
      named.groups.every((id) => groupsThere.has(id)) &&
      named.people.every((id) => peopleThere.has(id));
    if (!known) throw badRequest();

    await tx.delete(wishlistPeople).where(eq(wishlistPeople.wishlistId, listId));
    await tx.delete(wishlistGroups).where(eq(wishlistGroups.wishlistId, listId));
    const people = named.people.map((userId) => ({ wishlistId: listId, userId }));
    const groups = named.groups.map((groupId) => ({ wishlistId: listId, groupId }));
    if (people.length) await tx.insert(wishlistPeople).values(people);
    if (groups.length) await tx.insert(wishlistGroups).values(groups);
  }

  /**
   * The audience of the owner's lists in names, by list id. Someone who is no longer a
   * connection, or a group the owner left, reads nothing and is not shown.
   */
  async name(ownerId: string, lists: ListAudience[]): Promise<Map<string, NamedAudience>> {
    const selected = lists.filter((list) => list.visibility === "selected").map(({ id }) => id);
    const named = selected.length ? await this.names(ownerId, selected) : undefined;
    return new Map(
      lists.map(({ id, visibility }) => [
        id,
        visibility === "selected"
          ? { visibility, people: named?.people(id) ?? [], groups: named?.groups(id) ?? [] }
          : { visibility },
      ]),
    );
  }

  /**
   * The same for a reader (US3.3): only their own groups by name. Of anyone else they learn
   * that there are others, not who the owner chose.
   */
  async asSeenBy(readerId: string, audience: NamedAudience): Promise<ReaderAudience> {
    if (audience.visibility !== "selected") {
      return { visibility: audience.visibility === "link" ? "link" : "connections" };
    }
    const mine = new Set((await this.groups.list(readerId)).map((group) => group.id));
    const groups = audience.groups.filter((group) => mine.has(group.id));
    const others =
      groups.length < audience.groups.length ||
      audience.people.some((person) => person.userId !== readerId);
    return { visibility: "selected", groups, others };
  }

  private async names(ownerId: string, listIds: string[]) {
    const db = this.database.db;
    const known = await this.around(ownerId);
    const people = await db
      .select()
      .from(wishlistPeople)
      .where(inArray(wishlistPeople.wishlistId, listIds));
    const groups = await db
      .select()
      .from(wishlistGroups)
      .where(inArray(wishlistGroups.wishlistId, listIds));
    const of = <Row extends { wishlistId: string }>(rows: Row[], listId: string) =>
      rows.filter((row) => row.wishlistId === listId);
    return {
      people: (listId: string) =>
        of(people, listId).flatMap(({ userId }) => known.people.get(userId) ?? []),
      groups: (listId: string) =>
        of(groups, listId).flatMap(({ groupId }) => known.groups.get(groupId) ?? []),
    };
  }

  /** The owner's connections and groups, by id. */
  private async around(ownerId: string) {
    const people = await this.groups.people(ownerId);
    const groups = await this.groups.list(ownerId);
    return {
      people: new Map(
        people.map(({ userId, displayName, avatarUrl }) => [
          userId,
          { userId, displayName, avatarUrl },
        ]),
      ),
      groups: new Map(groups.map(({ id, name, emoji }) => [id, { id, name, emoji }])),
    };
  }
}
