import { Injectable, Logger } from "@nestjs/common";
import type { Me } from "@present/contracts";
import { Database, type Transaction } from "../../database/database.js";
import { badRequest, forbidden } from "../../http.js";
import { canMergeGuest } from "../access/group-rules.js";
import { TokenVerifier } from "../auth/token-verifier.js";
import { ClaimEndings } from "../gifting/claim-endings.js";
import { GroupsService } from "../groups/groups.service.js";
import { UsersService } from "../users/users.service.js";
import { ListEndings } from "../wishlists/list-endings.js";
import { AuthAdmin } from "./auth-admin.js";

/** Ending an account: by its owner, by merging a guest away, or by cleanup. */
@Injectable()
export class AccountService {
  private readonly logger = new Logger(AccountService.name);

  constructor(
    private readonly database: Database,
    private readonly users: UsersService,
    private readonly groups: GroupsService,
    private readonly lists: ListEndings,
    private readonly claims: ClaimEndings,
    private readonly verifier: TokenVerifier,
    private readonly auth: AuthAdmin,
  ) {}

  /**
   * Removes a person's data, leaves a tombstone and deletes the auth user (FR-012).
   * `stillDue` is asked under the person's lock; when it says no, nothing happens. By default
   * that is when they were deleted or merged away while the request waited.
   */
  async erase(
    userId: string,
    stillDue: (tx: Transaction) => Promise<boolean> = (tx) => this.users.isLive(tx, userId),
  ): Promise<boolean> {
    this.auth.ensureConfigured();
    const erased = await this.database.db.transaction(async (tx) => {
      await this.groups.lockPerson(tx, userId);
      await this.lists.lock(tx, [userId]);
      if (!(await stillDue(tx))) return false;
      await this.lists.release(tx, userId);
      const left = await this.groups.release(tx, userId);
      await this.users.tombstone(tx, userId);
      await this.lists.forget(tx, userId);
      await this.claims.forget(tx, userId);
      await this.claims.afterPeopleChange(tx, left);
      return true;
    });
    if (erased) await this.forget(userId);
    return erased;
  }

  /** Moves a guest's memberships, lists and claims to an account and deletes the guest, in one step (US8.6). */
  async mergeGuest(me: Me, guestToken: string): Promise<void> {
    const guest = await this.verifier.verify(guestToken);
    if (!guest?.isGuest) throw badRequest();
    if (!canMergeGuest(me, guest)) throw forbidden();
    this.auth.ensureConfigured();
    await this.database.db.transaction(async (tx) => {
      for (const id of [guest.id, me.id].toSorted()) await this.groups.lockPerson(tx, id);
      await this.lists.lock(tx, [guest.id, me.id]);
      await this.groups.lockGroupsOf(tx, guest.id);
      await this.users.lockProfiles(tx, [guest.id, me.id]);
      // a token may still say "guest" after that guest was upgraded or merged
      if (!(await this.users.lockGuest(tx, guest.id))) throw badRequest();
      await this.groups.hand(tx, guest.id, me.id);
      await this.lists.hand(tx, guest.id, me.id);
      await this.users.tombstone(tx, guest.id);
      await this.claims.hand(tx, guest.id, me.id);
    });
    await this.forget(guest.id);
  }

  /** The data is already gone, so a failure here is left for cleanup to repeat. */
  async forget(userId: string): Promise<void> {
    try {
      await this.auth.deleteUser(userId);
    } catch (error) {
      this.logger.error(error instanceof Error ? error.message : "deleting an auth user failed");
    }
  }
}
