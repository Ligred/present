import { Injectable } from "@nestjs/common";
import type { CreatePool, Pool, PoolInvitee, PoolSummary, UpdatePool } from "@present/contracts";
import { and, eq, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import { Database, type Transaction } from "../../database/database.js";
import { badRequest, conflict, forbidden, notFound } from "../../http.js";
import { canBecome, canStartPool } from "../access/pool-rules.js";
import {
  canReadPool,
  fitsItsEvent,
  isGone,
  mayJoinPool,
  mayStartPool,
  type Viewer,
} from "../access/predicates.js";
import { events } from "../events/events.schema.js";
import { GroupsService } from "../groups/groups.service.js";
import { profiles } from "../users/users.schema.js";
import { ItemHolds } from "../wishlists/item-holds.js";
import { ClaimStates } from "./claim-states.js";
import { giftPools, poolMembers } from "./gifting.schema.js";
import { settlePools } from "./pool-endings.js";
import { PoolStates } from "./pool-states.js";
import { takeTurn } from "./turn.js";

type PoolRow = typeof giftPools.$inferSelect;

const closed = () => conflict("POOL_CLOSED", "The pool is no longer open");
const place = (poolId: string, userId: string) =>
  and(eq(poolMembers.poolId, poolId), eq(poolMembers.userId, userId));

/**
 * Several people pledging towards one present (US5). Every change takes a turn, so nobody
 * pledges to a pool that is closing, or stays in one while they lose access to it. What the
 * rows refer to is held before the turn, because nothing may be waited for after it.
 */
@Injectable()
export class PoolsService {
  constructor(
    private readonly database: Database,
    private readonly groups: GroupsService,
    private readonly items: ItemHolds,
    private readonly claims: ClaimStates,
    private readonly states: PoolStates,
  ) {}

  mine(me: Viewer): Promise<PoolSummary[]> {
    return this.states.mine(me);
  }

  async get(me: Viewer, poolId: string): Promise<Pool> {
    const pool = await this.states.get(me, poolId);
    if (!pool) throw notFound();
    return pool;
  }

  /** The caller's connections who can read a wish; its owner is told that there is none. */
  async invitees(me: Viewer, itemId: string): Promise<PoolInvitee[]> {
    if (!canStartPool(me)) throw forbidden();
    return this.items.readersKnownTo(me, itemId);
  }

  async create(me: Viewer, values: CreatePool): Promise<Pool> {
    if (!canStartPool(me)) throw forbidden();
    const { target, groupId, eventId = null, people } = values;
    const poolId = await this.database.db.transaction(async (tx) => {
      await this.groups.lockLivePerson(tx, me.id);
      const gift = await this.giftFor(tx, me, values);
      // nobody gives to themselves, or invites themselves or the person it is for
      const { recipientId } = gift;
      if (new Set([me.id, recipientId, ...people]).size < people.length + 2) throw badRequest();
      if (groupId && !(await this.groups.holdGroups(tx, [groupId])).size) throw badRequest();
      await this.groups.requirePeople(tx, [recipientId, ...people]);
      await takeTurn(tx);
      if (eventId && !(await tx.$count(events, eq(events.id, eventId)))) throw badRequest();
      if (gift.itemId && (await this.states.isPooled(tx, gift.itemId))) {
        throw conflict("ITEM_IN_POOL", "It is being bought together already");
      }
      const [pool] = await tx
        .insert(giftPools)
        .values({
          ...gift,
          groupId,
          eventId,
          organizerId: me.id,
          targetMinor: target.minor,
          currency: target.currency,
        })
        .returning({ id: giftPools.id });
      if (!pool) throw new Error("insert returned no pool");
      await tx
        .insert(poolMembers)
        .values([me.id, ...people].map((userId) => ({ poolId: pool.id, userId })));
      await this.requireAllowed(
        tx,
        pool.id,
        [me.id],
        sql`${mayStartPool(profiles)} and ${fitsItsEvent(me)}`,
      );
      await this.requireAllowed(tx, pool.id, people, mayJoinPool(profiles));
      return pool.id;
    });
    return this.get(me, poolId);
  }

  async update(me: Viewer, poolId: string, { targetMinor, status }: UpdatePool): Promise<Pool> {
    await this.change(me, poolId, async (tx, pool) => {
      requireOrganizer(me, pool);
      if (targetMinor !== undefined && pool.status !== "open") throw closed();
      if (status !== undefined && !canBecome(pool.status, status)) throw closed();
      // whoever it was for deleted their account, so nothing is collected for them again
      if (status === "open" && (await this.isForNobody(tx, poolId))) throw closed();
      await tx.update(giftPools).set({ targetMinor, status }).where(eq(giftPools.id, poolId));
    });
    return this.get(me, poolId);
  }

  /** Someone who left can be asked back: only money that the organizer has still counts then. */
  async invite(me: Viewer, poolId: string, people: string[]): Promise<Pool> {
    await this.change(
      me,
      poolId,
      async (tx, pool) => {
        requireOrganizer(me, pool);
        requireOpen(pool);
        if (people.includes(pool.recipientId)) throw badRequest();
        await tx
          .insert(poolMembers)
          .values(people.map((userId) => ({ poolId, userId })))
          .onConflictDoUpdate({
            target: [poolMembers.poolId, poolMembers.userId],
            set: {
              leftAt: null,
              createdAt: sql`now()`,
              pledgeMinor: sql`case when ${poolMembers.receivedAt} is null then null
                else ${poolMembers.pledgeMinor} end`,
            },
            setWhere: isNotNull(poolMembers.leftAt),
          });
        await this.requireAllowed(
          tx,
          poolId,
          people.filter((id) => id !== me.id),
          mayJoinPool(profiles),
        );
      },
      (tx) => this.groups.requirePeople(tx, people),
    );
    return this.get(me, poolId);
  }

  /** The caller's own amount. Once the organizer has the money, it is not changed any more. */
  async pledge(me: Viewer, poolId: string, amountMinor: number | null): Promise<void> {
    await this.change(me, poolId, async (tx, pool) => {
      requireOpen(pool);
      const [mine] = await tx.select().from(poolMembers).where(place(poolId, me.id));
      if (mine?.pledgeMinor === amountMinor) return;
      if (mine?.receivedAt && pool.organizerId !== me.id) {
        throw conflict("PLEDGE_RECEIVED", "The organizer has the money already");
      }
      await tx
        .update(poolMembers)
        .set({ pledgeMinor: amountMinor, receivedAt: null })
        .where(place(poolId, me.id));
    });
  }

  /** The organizer's note that the money reached them; also of someone who left since. */
  async receive(me: Viewer, poolId: string, userId: string, received: boolean): Promise<void> {
    await this.change(me, poolId, async (tx, pool) => {
      requireOrganizer(me, pool);
      const [member] = await tx.select().from(poolMembers).where(place(poolId, userId));
      if (!member) throw notFound();
      if (member.pledgeMinor === null) throw conflict("NO_PLEDGE", "They have not pledged");
      await tx
        .update(poolMembers)
        .set({ receivedAt: received ? (member.receivedAt ?? new Date()) : null })
        .where(place(poolId, userId));
    });
  }

  /** Leaving, or the organizer taking someone out. The organizer's own place passes on (FR-008). */
  async removeMember(me: Viewer, poolId: string, userId: string): Promise<void> {
    await this.change(me, poolId, async (tx, pool) => {
      if (userId !== me.id) requireOrganizer(me, pool);
      requireOpen(pool);
      const left = await tx
        .update(poolMembers)
        .set({ leftAt: new Date() })
        .where(and(place(poolId, userId), isNull(poolMembers.leftAt)))
        .returning({ userId: poolMembers.userId });
      if (!left.length) throw notFound();
      await settlePools(tx, sql`${eq(giftPools.id, poolId)}`);
    });
  }

  /** The wish, held so that nobody claims it meanwhile, or what was named instead of one. */
  private async giftFor(tx: Transaction, me: Viewer, values: CreatePool) {
    if (!("itemId" in values)) {
      return { itemId: null, recipientId: values.recipientId, title: values.title };
    }
    const { itemId } = values;
    const { title, ownerId } = await this.items.holdListed(tx, me, itemId);
    if ((await this.claims.totals([itemId], tx)).has(itemId)) {
      throw conflict("ITEM_ALREADY_CLAIMED", "Someone else is getting it");
    }
    return { itemId, recipientId: ownerId, title };
  }

  /**
   * Runs a change to a pool that the caller is in, during a turn. For anyone else, its
   * recipient included, it does not exist. `prepare` holds what the change will refer to.
   */
  private async change(
    me: Viewer,
    poolId: string,
    work: (tx: Transaction, pool: PoolRow) => Promise<void>,
    prepare?: (tx: Transaction) => Promise<void>,
  ): Promise<void> {
    const find = async (tx: Transaction) => {
      const [pool] = await tx
        .select()
        .from(giftPools)
        .where(and(eq(giftPools.id, poolId), canReadPool(me)));
      if (!pool) throw notFound();
      return pool;
    };
    await this.database.db.transaction(async (tx) => {
      await this.groups.lockLivePerson(tx, me.id);
      if (prepare) {
        await find(tx);
        await prepare(tx);
      }
      await takeTurn(tx);
      await work(tx, await find(tx));
    });
  }

  private async isForNobody(tx: Transaction, poolId: string): Promise<boolean> {
    const lost = and(eq(giftPools.id, poolId), isGone(giftPools.recipientId));
    return (await tx.$count(giftPools, lost)) > 0;
  }

  /** Asked of the rows just written, so there is one rule for getting in and for staying. */
  private async requireAllowed(tx: Transaction, poolId: string, people: string[], rule: SQL) {
    const allowed = await tx
      .select({ id: poolMembers.userId })
      .from(poolMembers)
      .innerJoin(giftPools, eq(giftPools.id, poolMembers.poolId))
      .innerJoin(profiles, eq(profiles.id, poolMembers.userId))
      .where(and(eq(poolMembers.poolId, poolId), inArray(poolMembers.userId, people), rule));
    if (allowed.length !== people.length) throw badRequest();
  }
}

function requireOrganizer(me: Viewer, pool: PoolRow): void {
  if (pool.organizerId !== me.id) throw forbidden();
}

function requireOpen(pool: PoolRow): void {
  if (pool.status !== "open") throw closed();
}
