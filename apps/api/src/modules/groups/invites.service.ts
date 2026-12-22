import { HttpException, Injectable, NotFoundException } from "@nestjs/common";
import type {
  AcceptInvite,
  CreatedInvite,
  CreateInvite,
  GroupSummary,
  Invite,
  InvitePreview,
  Me,
} from "@present/contracts";
import { and, asc, count, eq, gt, isNull, lt, or, sql } from "drizzle-orm";
import { createHash, randomBytes } from "node:crypto";
import { Database } from "../../database/database.js";
import { badRequest, conflict, forbidden, notFound } from "../../http.js";
import { canInvite, canRevokeInvite } from "../access/group-rules.js";
import { RateLimiter } from "../access/rate-limiter.js";
import { UsersService } from "../users/users.service.js";
import { GroupsService, type Transaction } from "./groups.service.js";
import { groupInvites, groupMembers, groups } from "./groups.schema.js";

const membersPerGroup = 100;
const day = 24 * 60 * 60 * 1000;
const window = 10 * 60 * 1000;

const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

/** One answer for unknown, expired, revoked and used-up, so a token tells nothing. */
const invalid = () =>
  new NotFoundException({ code: "INVITE_INVALID", message: "This invite does not work" });

const usable = () =>
  and(
    isNull(groupInvites.revokedAt),
    gt(groupInvites.expiresAt, sql`now()`),
    or(isNull(groupInvites.maxUses), lt(groupInvites.uses, groupInvites.maxUses)),
  );

const toInvite = (row: typeof groupInvites.$inferSelect): Invite => ({
  id: row.id,
  createdBy: row.createdBy,
  expiresAt: row.expiresAt.toISOString(),
  maxUses: row.maxUses,
  uses: row.uses,
});

@Injectable()
export class InvitesService {
  constructor(
    private readonly database: Database,
    private readonly groups: GroupsService,
    private readonly users: UsersService,
    private readonly limiter: RateLimiter,
  ) {}

  async create(me: Me, groupId: string, options: CreateInvite): Promise<CreatedInvite> {
    await this.requireInviter(me, groupId);
    const token = randomBytes(32).toString("base64url");
    const [row] = await this.database.db
      .insert(groupInvites)
      .values({
        groupId,
        createdBy: me.id,
        tokenHash: sha256(token),
        expiresAt: new Date(Date.now() + options.expiresInDays * day),
        maxUses: options.maxUses,
      })
      .returning();
    if (!row) throw new Error("insert returned no invite");
    return { ...toInvite(row), token };
  }

  async list(me: Me, groupId: string): Promise<Invite[]> {
    await this.requireInviter(me, groupId);
    const rows = await this.database.db
      .select()
      .from(groupInvites)
      .where(and(eq(groupInvites.groupId, groupId), usable()))
      .orderBy(asc(groupInvites.createdAt), asc(groupInvites.id));
    return rows.map(toInvite);
  }

  async revoke(me: Me, inviteId: string): Promise<void> {
    const [row] = await this.database.db
      .select({ createdBy: groupInvites.createdBy, role: groupMembers.role })
      .from(groupInvites)
      .innerJoin(
        groupMembers,
        and(eq(groupMembers.groupId, groupInvites.groupId), eq(groupMembers.userId, me.id)),
      )
      .where(eq(groupInvites.id, inviteId));
    if (!row) throw notFound();
    if (!canInvite(me) || !canRevokeInvite(me.id, row.role, row.createdBy)) throw forbidden();
    await this.database.db
      .update(groupInvites)
      .set({ revokedAt: new Date() })
      .where(and(eq(groupInvites.id, inviteId), isNull(groupInvites.revokedAt)));
  }

  /** For a visitor who has not signed in yet: the group's name, nothing else. */
  async preview(token: string, address: string): Promise<InvitePreview> {
    await this.limit(`preview:${sha256(address)}`, 30);
    const [row] = await this.database.db
      .select({ groupName: groups.name })
      .from(groupInvites)
      .innerJoin(groups, eq(groups.id, groupInvites.groupId))
      .where(and(eq(groupInvites.tokenHash, sha256(token)), usable()));
    if (!row) throw invalid();
    return row;
  }

  async accept(me: Me, { token, name }: AcceptInvite): Promise<GroupSummary> {
    await this.limit(`accept:${me.id}`, 20);
    const groupId = await this.database.db.transaction((tx) => this.join(tx, me, token, name));
    if (me.isGuest && name) await this.users.update(me.id, { displayName: name });
    const summary = (await this.groups.list(me.id)).find((group) => group.id === groupId);
    if (!summary) throw invalid();
    return summary;
  }

  /** Adds the caller to the invite's group and returns its id. */
  private async join(tx: Transaction, me: Me, token: string, name: string | undefined) {
    const byToken = eq(groupInvites.tokenHash, sha256(token));
    const [found] = await tx
      .select({ id: groupInvites.id, groupId: groupInvites.groupId })
      .from(groupInvites)
      .where(byToken);
    if (!found) throw invalid();
    const { groupId } = found;
    // the group first, then the invite: the order removal uses, so they cannot deadlock
    await tx.select({ id: groups.id }).from(groups).where(eq(groups.id, groupId)).for("update");

    const members = await tx
      .select({ userId: groupMembers.userId })
      .from(groupMembers)
      .where(eq(groupMembers.groupId, groupId));
    // a member who opens the link again just opens the group, and uses no slot
    if (members.some((member) => member.userId === me.id)) return groupId;

    const [live] = await tx
      .select({ id: groupInvites.id })
      .from(groupInvites)
      .where(and(byToken, usable()))
      .for("update");
    if (!live) throw invalid();
    if (me.isGuest && !name && !me.displayName) throw badRequest();
    if (members.length >= membersPerGroup) throw conflict("GROUP_FULL", "The group is full");
    await this.groups.requireRoomFor(tx, me.id);

    await tx.insert(groupMembers).values({ groupId, userId: me.id, role: "member" });
    await tx
      .update(groupInvites)
      .set({ uses: sql`${groupInvites.uses} + 1` })
      .where(eq(groupInvites.id, live.id));
    return groupId;
  }

  private async requireInviter(me: Me, groupId: string): Promise<void> {
    const [mine] = await this.database.db
      .select({ members: count() })
      .from(groupMembers)
      .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, me.id)));
    if (!mine?.members) throw notFound();
    if (!canInvite(me)) throw forbidden();
  }

  private async limit(key: string, calls: number): Promise<void> {
    if (!(await this.limiter.hit(key, calls, window))) {
      throw new HttpException({ code: "RATE_LIMITED", message: "Too many attempts" }, 429);
    }
  }
}
