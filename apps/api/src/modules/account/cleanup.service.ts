import { Injectable } from "@nestjs/common";
import type { Transaction } from "../../database/database.js";
import { RateLimiter } from "../access/rate-limiter.js";
import { GroupsService } from "../groups/groups.service.js";
import { UsersService } from "../users/users.service.js";
import { AccountService } from "./account.service.js";
import { AuthAdmin } from "./auth-admin.js";

const day = 24 * 60 * 60 * 1000;
/** How long a guest may be inactive (FR-014). */
const inactiveMs = 90 * day;
/** A new anonymous user joins at once; one still outside every group after this never will. */
const joiningMs = day;
/** How far back a failed auth-user deletion is repeated. */
const retryMs = 7 * day;

interface Guest {
  id: string;
  createdAt: Date;
  lastSeenAt: Date | null;
}

/** Inactive for too long, or in no group long after they would have joined one. */
const isAbandoned = ({ createdAt, lastSeenAt }: Guest, inGroup: boolean, now: number) =>
  (lastSeenAt ?? createdAt).getTime() < now - inactiveMs ||
  (!inGroup && createdAt.getTime() < now - joiningMs);

/** The periodic removal of what nobody uses any more (FR-014). */
@Injectable()
export class CleanupService {
  constructor(
    private readonly account: AccountService,
    private readonly users: UsersService,
    private readonly groups: GroupsService,
    private readonly limits: RateLimiter,
    private readonly auth: AuthAdmin,
  ) {}

  async run(now = Date.now()): Promise<{ guests: number; authUsers: number }> {
    this.auth.ensureConfigured();
    const guests = await this.eraseAbandoned(now);
    const orphans = await this.orphanedAuthUsers(now);
    for (const id of orphans) await this.account.forget(id);
    for (const id of await this.users.deletedSince(new Date(now - retryMs))) {
      await this.account.forget(id);
    }
    await this.limits.purge(new Date(now - day));
    return { guests, authUsers: orphans.length };
  }

  private async eraseAbandoned(now: number): Promise<number> {
    const guests = await this.users.liveGuests();
    const members = await this.groups.membersAmong(guests.map((guest) => guest.id));
    let erased = 0;
    for (const guest of guests.filter((one) => isAbandoned(one, members.has(one.id), now))) {
      if (await this.account.erase(guest.id, (tx) => this.stillAbandoned(tx, guest.id, now))) {
        erased += 1;
      }
    }
    return erased;
  }

  /** Asked again under the lock: they may have joined or come back since the list was read. */
  private async stillAbandoned(tx: Transaction, id: string, now: number): Promise<boolean> {
    const guest = await this.users.lockGuest(tx, id);
    if (!guest) return false;
    const members = await this.groups.membersAmong([id], tx);
    return isAbandoned(guest, members.has(id), now);
  }

  /** Anonymous auth users that never reached the API, so they have no profile. */
  private async orphanedAuthUsers(now: number): Promise<string[]> {
    const old = (await this.auth.anonymousUsers()).filter(
      (user) => user.createdAt.getTime() < now - joiningMs,
    );
    const known = await this.users.existingAmong(old.map((user) => user.id));
    return old.filter((user) => !known.has(user.id)).map((user) => user.id);
  }
}
