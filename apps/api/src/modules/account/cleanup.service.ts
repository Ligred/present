import { Injectable } from "@nestjs/common";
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
    const guests = await this.abandonedGuests(now);
    for (const id of guests) await this.account.erase(id);
    const orphans = await this.orphanedAuthUsers(now);
    for (const id of orphans) await this.account.forget(id);
    for (const id of await this.users.deletedSince(new Date(now - retryMs))) {
      await this.account.forget(id);
    }
    await this.limits.purge(new Date(now - day));
    return { guests: guests.length, authUsers: orphans.length };
  }

  private async abandonedGuests(now: number): Promise<string[]> {
    const guests = await this.users.liveGuests();
    const members = await this.groups.membersAmong(guests.map((guest) => guest.id));
    return guests
      .filter(
        ({ id, createdAt, lastSeenAt }) =>
          (lastSeenAt ?? createdAt).getTime() < now - inactiveMs ||
          (!members.has(id) && createdAt.getTime() < now - joiningMs),
      )
      .map((guest) => guest.id);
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
