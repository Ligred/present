import { Injectable } from "@nestjs/common";
import type { CreateGroup, Group, GroupSummary, Person, UpdateGroup } from "@present/contracts";
import { and, asc, count, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { Database, type Transaction } from "../../database/database.js";
import { badRequest, conflict, forbidden, notFound, unauthenticated } from "../../http.js";
import {
  canChangeRole,
  canCreateGroup,
  canDeleteGroup,
  canEditGroup,
  canHoldRole,
  canRemoveMember,
  type Role,
} from "../access/group-rules.js";
import { canInherit, memberOf } from "../access/predicates.js";
import { ClaimEndings } from "../gifting/claim-endings.js";
import { profiles } from "../users/users.schema.js";
import { groupInvites, groupMembers, groups } from "./groups.schema.js";

export type ListedGroup = Omit<GroupSummary, "faces" | "covers">;

const groupsPerUser = 30;
const tooManyGroups = () => conflict("GROUP_LIMIT", "Too many groups");

const inGroup = (groupId: string, userId: string) =>
  and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId));

/** What connections may see of a profile. */
const personColumns = {
  userId: profiles.id,
  displayName: profiles.displayName,
  avatarUrl: profiles.avatarUrl,
  isGuest: profiles.isGuest,
  birthDay: profiles.birthDay,
  birthMonth: profiles.birthMonth,
};

function toPerson(row: {
  userId: string;
  displayName: string | null;
  avatarUrl: string | null;
  isGuest: boolean;
  birthDay: number | null;
  birthMonth: number | null;
}) {
  const { birthDay: day, birthMonth: month, displayName, ...person } = row;
  return {
    ...person,
    displayName: displayName ?? "",
    birthday: day !== null && month !== null ? { day, month } : null,
  };
}

@Injectable()
export class GroupsService {
  constructor(
    private readonly database: Database,
    private readonly claims: ClaimEndings,
  ) {}

  async hasMembership(userId: string): Promise<boolean> {
    const rows = await this.database.db
      .select({ userId: groupMembers.userId })
      .from(groupMembers)
      .where(eq(groupMembers.userId, userId))
      .limit(1);
    return rows.length > 0;
  }

  async list(userId: string): Promise<ListedGroup[]> {
    const db = this.database.db;
    const rows = await db
      .select({
        id: groups.id,
        name: groups.name,
        emoji: groups.emoji,
        role: groupMembers.role,
        memberCount: db.$count(groupMembers, eq(groupMembers.groupId, groups.id)),
      })
      .from(groups)
      .innerJoin(groupMembers, eq(groupMembers.groupId, groups.id))
      .where(eq(groupMembers.userId, userId))
      .orderBy(asc(groups.createdAt), asc(groups.id));
    return rows;
  }

  async create(me: { id: string; isGuest: boolean }, values: CreateGroup): Promise<GroupSummary> {
    if (!canCreateGroup(me)) throw forbidden();
    return this.database.db.transaction(async (tx) => {
      await this.requireRoomFor(tx, me.id);
      const [group] = await tx.insert(groups).values(values).returning();
      if (!group) throw new Error("insert returned no group");
      await tx.insert(groupMembers).values({ groupId: group.id, userId: me.id, role: "owner" });
      return { id: group.id, ...values, role: "owner", memberCount: 1, faces: [], covers: [] };
    });
  }

  /** Locks the person, so simultaneous joins cannot pass the limit together (FR-021). */
  async requireRoomFor(tx: Transaction, userId: string): Promise<void> {
    await this.lockLivePerson(tx, userId);
    if ((await this.groupsHeld(tx, userId)) >= groupsPerUser) throw tooManyGroups();
  }

  /** Makes someone a member of a locked group, as the last step of joining. */
  async add(tx: Transaction, groupId: string, userId: string): Promise<void> {
    await tx.insert(groupMembers).values({ groupId, userId, role: "member" });
    await this.claims.afterPeopleChange(tx, [userId]);
  }

  /** Held until the transaction ends: joining, deleting and merging of one person take turns. */
  async lockPerson(tx: Transaction, userId: string): Promise<void> {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${userId}, 0))`);
  }

  /**
   * The lock, then a check that the person still exists: a request let in before they were
   * deleted or merged away may only get here afterwards.
   */
  async lockLivePerson(tx: Transaction, userId: string): Promise<void> {
    await this.lockPerson(tx, userId);
    const [live] = await tx
      .select({ id: profiles.id })
      .from(profiles)
      .where(and(eq(profiles.id, userId), isNull(profiles.deletedAt)));
    if (!live) throw unauthenticated();
  }

  private async groupsHeld(tx: Transaction, userId: string): Promise<number> {
    const [held] = await tx
      .select({ groups: count() })
      .from(groupMembers)
      .where(eq(groupMembers.userId, userId));
    return held?.groups ?? 0;
  }

  /** Every group of a person whose account is ending; changes to who is in them wait. */
  async lockGroupsOf(tx: Transaction, userId: string): Promise<void> {
    await tx
      .select({ id: groups.id })
      .from(groups)
      .where(memberOf(userId, groups.id))
      .orderBy(asc(groups.id))
      .for("no key update");
  }

  /**
   * Takes a person who is being deleted out of every group. An owned group passes to the
   * longest-standing admin, else registered member, else is deleted; never to a guest.
   * Returns who else was in a deleted group, whose claims the caller settles last.
   */
  async release(tx: Transaction, userId: string): Promise<string[]> {
    // before their role is read, so a transfer to them cannot slip between
    await this.lockGroupsOf(tx, userId);
    const owned = await tx
      .select({ groupId: groupMembers.groupId })
      .from(groupMembers)
      .where(and(eq(groupMembers.userId, userId), eq(groupMembers.role, "owner")))
      .orderBy(asc(groupMembers.groupId));
    const left: string[] = [];
    for (const { groupId } of owned) left.push(...(await this.passOn(tx, groupId, userId)));
    await tx
      .update(groupInvites)
      .set({ revokedAt: new Date() })
      .where(and(eq(groupInvites.createdBy, userId), isNull(groupInvites.revokedAt)));
    await tx.delete(groupMembers).where(eq(groupMembers.userId, userId));
    return left.filter((id) => id !== userId);
  }

  /** Returns who lost the group, when nobody could take it over. */
  private async passOn(tx: Transaction, groupId: string, ownerId: string): Promise<string[]> {
    await tx.select({ id: groups.id }).from(groups).where(eq(groups.id, groupId)).for("update");
    const [heir] = await tx
      .select({ userId: groupMembers.userId })
      .from(groupMembers)
      .innerJoin(profiles, eq(profiles.id, groupMembers.userId))
      .where(and(eq(groupMembers.groupId, groupId), ne(groupMembers.userId, ownerId), canInherit()))
      .orderBy(
        sql`${groupMembers.role} <> 'admin'`,
        asc(groupMembers.createdAt),
        asc(groupMembers.userId),
      )
      .limit(1);
    if (!heir) return this.dissolve(tx, groupId);
    await tx.update(groupMembers).set({ role: "member" }).where(inGroup(groupId, ownerId));
    await tx.update(groupMembers).set({ role: "owner" }).where(inGroup(groupId, heir.userId));
    return [];
  }

  /** Deletes a locked group and returns who was in it. */
  private async dissolve(tx: Transaction, groupId: string): Promise<string[]> {
    const members = await tx
      .select({ userId: groupMembers.userId })
      .from(groupMembers)
      .where(eq(groupMembers.groupId, groupId));
    await tx.delete(groups).where(eq(groups.id, groupId));
    return members.map((member) => member.userId);
  }

  /** Gives a guest's memberships to an account; where both are members, the account's stays. */
  async hand(tx: Transaction, guestId: string, accountId: string): Promise<void> {
    await this.lockLivePerson(tx, accountId);
    const mine = tx
      .select({ groupId: groupMembers.groupId })
      .from(groupMembers)
      .where(eq(groupMembers.userId, accountId));
    await tx
      .delete(groupMembers)
      .where(and(eq(groupMembers.userId, guestId), inArray(groupMembers.groupId, mine)));
    await tx
      .update(groupMembers)
      .set({ userId: accountId })
      .where(eq(groupMembers.userId, guestId));
    if ((await this.groupsHeld(tx, accountId)) > groupsPerUser) throw tooManyGroups();
  }

  /** Keeps groups from being deleted until the transaction ends; returns the ones still there. */
  async holdGroups(tx: Transaction, groupIds: string[]): Promise<Set<string>> {
    const held = await tx
      .select({ id: groups.id })
      .from(groups)
      .where(inArray(groups.id, groupIds))
      .orderBy(asc(groups.id))
      .for("key share");
    return new Set(held.map((group) => group.id));
  }

  /** The same for people: a deletion or a merge waits, or has already made them a tombstone. */
  async holdPeople(tx: Transaction, personIds: string[]): Promise<Set<string>> {
    const live = await tx
      .select({ id: profiles.id })
      .from(profiles)
      .where(and(inArray(profiles.id, personIds), isNull(profiles.deletedAt)))
      .orderBy(asc(profiles.id))
      .for("share");
    return new Set(live.map((person) => person.id));
  }

  /** The same for people someone named; if one of them is gone, or never was, it is a 400. */
  async requirePeople(tx: Transaction, personIds: string[]): Promise<void> {
    const live = await this.holdPeople(tx, personIds);
    if (!personIds.every((id) => live.has(id))) throw badRequest();
  }

  /**
   * Keeps two people in the groups they share until the transaction ends. The groups come
   * first, as for whoever deletes one, so neither ends up waiting for the other.
   */
  async holdShared(tx: Transaction, userId: string, otherId: string): Promise<void> {
    await tx
      .select({ id: groups.id })
      .from(groups)
      .where(and(memberOf(userId, groups.id), memberOf(otherId, groups.id)))
      .orderBy(asc(groups.id))
      .for("key share");
    await tx
      .select({ userId: groupMembers.userId })
      .from(groupMembers)
      .where(
        and(
          inArray(groupMembers.userId, [userId, otherId]),
          memberOf(userId, groupMembers.groupId),
          memberOf(otherId, groupMembers.groupId),
        ),
      )
      .orderBy(asc(groupMembers.groupId), asc(groupMembers.userId))
      .for("key share");
  }

  /** Which of these people belong to any group. */
  async membersAmong(
    userIds: string[],
    db: Transaction | Database["db"] = this.database.db,
  ): Promise<Set<string>> {
    const rows = await db
      .selectDistinct({ userId: groupMembers.userId })
      .from(groupMembers)
      .where(inArray(groupMembers.userId, userIds));
    return new Set(rows.map((row) => row.userId));
  }

  async get(userId: string, groupId: string): Promise<Group> {
    const db = this.database.db;
    const [group] = await db
      .select({ id: groups.id, name: groups.name, emoji: groups.emoji })
      .from(groups)
      .where(and(eq(groups.id, groupId), memberOf(userId, groups.id)));
    if (!group) throw notFound();

    const rows = await db
      .select({ ...personColumns, role: groupMembers.role })
      .from(groupMembers)
      .innerJoin(profiles, eq(profiles.id, groupMembers.userId))
      .where(and(eq(groupMembers.groupId, groupId), isNull(profiles.deletedAt)))
      .orderBy(asc(groupMembers.createdAt), asc(profiles.id));
    const members = rows.map(({ role, ...row }) => ({ ...toPerson(row), role }));
    const mine = members.find((member) => member.userId === userId);
    if (!mine) throw notFound();
    return { ...group, role: mine.role, members };
  }

  /** Everyone sharing a group with the caller, once, with the groups they share. */
  async people(userId: string): Promise<Person[]> {
    const rows = await this.database.db
      .select({
        ...personColumns,
        groupId: groups.id,
        groupName: groups.name,
        emoji: groups.emoji,
      })
      .from(groupMembers)
      .innerJoin(groups, eq(groups.id, groupMembers.groupId))
      .innerJoin(profiles, eq(profiles.id, groupMembers.userId))
      .where(and(memberOf(userId, groups.id), ne(profiles.id, userId), isNull(profiles.deletedAt)))
      .orderBy(asc(profiles.displayName), asc(profiles.id), asc(groups.createdAt), asc(groups.id));

    const people = new Map<string, Person>();
    for (const { groupId, groupName, emoji, ...row } of rows) {
      const person = people.get(row.userId) ?? { ...toPerson(row), groups: [] };
      person.groups.push({ id: groupId, name: groupName, emoji });
      people.set(row.userId, person);
    }
    return [...people.values()];
  }

  async update(userId: string, groupId: string, changes: UpdateGroup): Promise<Group> {
    await this.inLockedGroup(userId, groupId, async (tx, role) => {
      if (!canEditGroup(role)) throw forbidden();
      await tx.update(groups).set(changes).where(eq(groups.id, groupId));
    });
    return this.get(userId, groupId);
  }

  async remove(userId: string, groupId: string): Promise<void> {
    await this.inLockedGroup(userId, groupId, async (tx, role) => {
      if (!canDeleteGroup(role)) throw forbidden();
      await this.claims.afterPeopleChange(tx, await this.dissolve(tx, groupId));
    });
  }

  async changeRole(userId: string, groupId: string, targetId: string, role: Role): Promise<Group> {
    await this.inLockedGroup(userId, groupId, async (tx, actor) => {
      const target = await this.member(tx, groupId, targetId);
      if (!canChangeRole(actor, target.role)) throw forbidden();
      if (!canHoldRole(role, target.isGuest)) throw forbidden("GUEST_ROLE", "Guests stay members");
      await tx.update(groupMembers).set({ role }).where(inGroup(groupId, targetId));
    });
    return this.get(userId, groupId);
  }

  async transfer(userId: string, groupId: string, targetId: string): Promise<Group> {
    await this.inLockedGroup(userId, groupId, async (tx, actor) => {
      if (actor !== "owner") throw forbidden();
      const target = await this.member(tx, groupId, targetId);
      if (targetId === userId) return;
      if (!canHoldRole("owner", target.isGuest)) {
        throw forbidden("GUEST_ROLE", "Guests stay members");
      }
      // demote first: a group never has two owners, not even inside a transaction
      await tx.update(groupMembers).set({ role: "admin" }).where(inGroup(groupId, userId));
      await tx.update(groupMembers).set({ role: "owner" }).where(inGroup(groupId, targetId));
    });
    return this.get(userId, groupId);
  }

  /**
   * Leaving, or removing someone else. Removal revokes the group's invites (FR-006);
   * leaving revokes the leaver's own, which they could no longer manage. Claims that only
   * this group allowed end with it (FR-005).
   */
  async removeMember(userId: string, groupId: string, targetId: string): Promise<void> {
    await this.inLockedGroup(userId, groupId, async (tx, actor) => {
      if (targetId === userId) {
        if (actor === "owner") {
          throw conflict("OWNER_MUST_TRANSFER", "Transfer the group before leaving");
        }
      } else {
        const target = await this.member(tx, groupId, targetId);
        if (!canRemoveMember(actor, target.role)) throw forbidden();
      }
      const ofThem = targetId === userId ? eq(groupInvites.createdBy, userId) : undefined;
      await tx
        .update(groupInvites)
        .set({ revokedAt: new Date() })
        .where(and(eq(groupInvites.groupId, groupId), isNull(groupInvites.revokedAt), ofThem));
      await tx.delete(groupMembers).where(inGroup(groupId, targetId));
      await this.claims.afterPeopleChange(tx, [targetId]);
    });
  }

  private async member(tx: Transaction, groupId: string, userId: string) {
    const [row] = await tx
      .select({ role: groupMembers.role, isGuest: profiles.isGuest })
      .from(groupMembers)
      .innerJoin(profiles, eq(profiles.id, groupMembers.userId))
      .where(inGroup(groupId, userId));
    if (!row) throw notFound();
    return row;
  }

  /**
   * Runs a change with the group row locked, so roles read here cannot change under it.
   * Someone outside the group gets the same 404 as for a group that does not exist.
   */
  private async inLockedGroup(
    userId: string,
    groupId: string,
    change: (tx: Transaction, role: Role) => Promise<void>,
  ): Promise<void> {
    await this.database.db.transaction(async (tx) => {
      await tx.select({ id: groups.id }).from(groups).where(eq(groups.id, groupId)).for("update");
      const { role } = await this.member(tx, groupId, userId);
      await change(tx, role);
    });
  }
}
