import { Injectable } from "@nestjs/common";
import { poolFacesShown, type Pool, type PoolSummary } from "@present/contracts";
import { and, asc, desc, eq, inArray, ne, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Database, type Transaction } from "../../database/database.js";
import { canReadEvent, canReadPool, type Viewer } from "../access/predicates.js";
import { events } from "../events/events.schema.js";
import { groups } from "../groups/groups.schema.js";
import { profiles } from "../users/users.schema.js";
import { items, wishlists } from "../wishlists/wishlists.schema.js";
import { giftPools, poolMembers } from "./gifting.schema.js";
import { pledged } from "./pool-rules.js";

type PoolRow = typeof giftPools.$inferSelect;
type Member = Awaited<ReturnType<typeof membersOf>>[number];
type Place = Awaited<ReturnType<typeof rowsWhere>>[number];

const recipient = alias(profiles, "recipient");

/** The one pool that a wish can have now; a cancelled one has let it go (FR-024). */
const active = () => ne(giftPools.status, "cancelled");

const rowsWhere = (tx: Transaction, where: SQL | undefined) =>
  tx
    .select({
      pool: giftPools,
      recipient,
      item: items,
      listRemovedAt: wishlists.removedAt,
      group: { id: groups.id, name: groups.name, emoji: groups.emoji },
    })
    .from(giftPools)
    .innerJoin(recipient, eq(recipient.id, giftPools.recipientId))
    .leftJoin(items, eq(items.id, giftPools.itemId))
    .leftJoin(wishlists, eq(wishlists.id, items.wishlistId))
    .leftJoin(groups, eq(groups.id, giftPools.groupId))
    .where(where)
    // what still needs someone first
    .orderBy(sql`${giftPools.status} <> 'open'`, desc(giftPools.createdAt), desc(giftPools.id));

const membersOf = (tx: Transaction, poolIds: string[]) =>
  tx
    .select({
      poolId: poolMembers.poolId,
      userId: poolMembers.userId,
      displayName: profiles.displayName,
      avatarUrl: profiles.avatarUrl,
      isGuest: profiles.isGuest,
      pledgeMinor: poolMembers.pledgeMinor,
      receivedAt: poolMembers.receivedAt,
      leftAt: poolMembers.leftAt,
    })
    .from(poolMembers)
    .innerJoin(profiles, eq(profiles.id, poolMembers.userId))
    .where(inArray(poolMembers.poolId, poolIds))
    .orderBy(asc(poolMembers.createdAt), asc(profiles.displayName), asc(profiles.id));

const toCard = ({ userId, displayName, avatarUrl }: Member) => ({
  userId,
  displayName: displayName ?? "",
  avatarUrl,
});

const organizerOf = ({ organizerId }: PoolRow, members: Member[]) => {
  const organizer = members.find((member) => member.userId === organizerId);
  return organizer ? toCard(organizer) : null;
};

const isListed = ({ item, listRemovedAt }: Place) => !!item && !item.removedAt && !listRemovedAt;

/** What a pool shows wherever it appears to someone who is in it. */
function common(place: Place, members: Member[]) {
  const { pool, item, recipient: who } = place;
  return {
    id: pool.id,
    title: item?.title ?? pool.title,
    recipient: who.deletedAt
      ? null
      : { userId: who.id, displayName: who.displayName ?? "", avatarUrl: who.avatarUrl },
    target: { minor: pool.targetMinor, currency: pool.currency },
    pledgedMinor: pledged(members),
    status: pool.status,
    imageUrl: item && isListed(place) ? item.imageUrl : null,
  };
}

/** What pools say, only ever to someone who is in them (FR-003). */
@Injectable()
export class PoolStates {
  constructor(private readonly database: Database) {}

  /** The caller's pools, the open ones first. */
  mine(me: Viewer): Promise<PoolSummary[]> {
    return this.database.snapshot((tx) => this.summaries(tx, me, undefined));
  }

  /** The caller's pools in one event. Only for someone the event is not for. */
  inEvent(tx: Transaction, me: Viewer, eventId: string): Promise<PoolSummary[]> {
    return this.summaries(tx, me, eq(giftPools.eventId, eventId));
  }

  /** One pool with everyone in it; someone who is not gets nothing, whoever they are. */
  get(me: Viewer, poolId: string): Promise<Pool | undefined> {
    return this.database.snapshot(async (tx) => {
      const [place] = await rowsWhere(tx, and(eq(giftPools.id, poolId), canReadPool(me)));
      if (!place) return undefined;
      const members = await membersOf(tx, [poolId]);
      const [event] = await tx
        .select({ id: events.id, title: events.title })
        .from(events)
        .innerJoin(giftPools, eq(giftPools.eventId, events.id))
        .where(and(eq(giftPools.id, poolId), canReadEvent(me)));
      return { ...toPool(place, members, me.id), event: event ?? null };
    });
  }

  /**
   * Which of these wishes are being bought together, with the pool where the caller is in it.
   * Only for a reader who is not the owner.
   */
  onItems(me: Viewer, itemIds: string[]): Promise<Map<string, PoolSummary | null>> {
    return this.database.snapshot(async (tx) => {
      const taken = await tx
        .select({ id: giftPools.id, itemId: giftPools.itemId })
        .from(giftPools)
        .where(and(inArray(giftPools.itemId, itemIds), active()));
      if (!taken.length) return new Map();
      const ids = taken.map((pool) => pool.id);
      const mine = await this.summaries(tx, me, inArray(giftPools.id, ids));
      return new Map(
        taken.flatMap(({ id, itemId }) =>
          itemId ? [[itemId, mine.find((pool) => pool.id === id) ?? null]] : [],
        ),
      );
    });
  }

  /** Whether a held item is taken as a whole; no claim fits then (US5.4). */
  async isPooled(tx: Transaction, itemId: string): Promise<boolean> {
    return (await tx.$count(giftPools, and(eq(giftPools.itemId, itemId), active()))) > 0;
  }

  private async summaries(
    tx: Transaction,
    me: Viewer,
    where: SQL | undefined,
  ): Promise<PoolSummary[]> {
    const places = await rowsWhere(tx, and(where, canReadPool(me)));
    if (!places.length) return [];
    const members = await membersOf(
      tx,
      places.map((place) => place.pool.id),
    );
    return places.map((place) => {
      const inIt = members.filter((member) => member.poolId === place.pool.id);
      const mine = inIt.find((member) => member.userId === me.id);
      return {
        ...common(place, inIt),
        organizing: place.pool.organizerId === me.id,
        organizer: organizerOf(place.pool, inIt),
        faces: inIt
          .filter((member) => !member.leftAt)
          .slice(0, poolFacesShown)
          .map(toCard),
        myPledgeMinor: mine?.pledgeMinor ?? null,
        received: !!mine?.receivedAt,
      };
    });
  }
}

function toPool(place: Place, members: Member[], readerId: string): Omit<Pool, "event"> {
  const { pool, item, group } = place;
  return {
    ...common(place, members),
    wish: item && toWish(place, item),
    group,
    organizer: organizerOf(pool, members),
    members: members.map((member) => toMember(member, pool, readerId)),
  };
}

function toWish(place: Place, item: typeof items.$inferSelect): Pool["wish"] {
  if (!isListed(place)) return { state: "removed" };
  return { state: "listed", itemId: item.id, listId: item.wishlistId, url: item.url };
}

/** What someone pledged and then left is between them and the organizer (US5.3). */
function toMember(member: Member, pool: PoolRow, readerId: string): Pool["members"][number] {
  const left = member.leftAt !== null;
  const visible = !left || pool.organizerId === readerId;
  return {
    ...toCard(member),
    isGuest: member.isGuest,
    pledgeMinor: visible ? member.pledgeMinor : null,
    received: visible && member.receivedAt !== null,
    left,
  };
}
