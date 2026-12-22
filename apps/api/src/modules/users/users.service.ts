import { Injectable } from "@nestjs/common";
import type { Me, UpdateMe } from "@present/contracts";
import { eq, isNull, sql } from "drizzle-orm";
import { Database, type Transaction } from "../../database/database.js";
import type { Caller } from "../auth/caller.js";
import { profiles } from "./users.schema.js";

function toMe(row: typeof profiles.$inferSelect): Me {
  return {
    id: row.id,
    displayName: row.displayName ?? "",
    avatarUrl: row.avatarUrl,
    birthday:
      row.birthDay !== null && row.birthMonth !== null
        ? { day: row.birthDay, month: row.birthMonth }
        : null,
    locale: row.locale,
    isGuest: row.isGuest,
  };
}

const hour = 60 * 60 * 1000;

/** A live profile that needs no write: seen within the hour and with nothing to change. */
const isCurrent = (row: typeof profiles.$inferSelect, caller: Caller) =>
  row.deletedAt === null &&
  row.isGuest === (row.isGuest && caller.isGuest) &&
  Date.now() - (row.lastSeenAt?.getTime() ?? 0) < hour;

@Injectable()
export class UsersService {
  constructor(private readonly database: Database) {}

  /**
   * Creates the profile on the first request and records activity afterwards.
   * Returns null for a deleted account, whose tombstone is left untouched.
   */
  async signIn(caller: Caller): Promise<Me | null> {
    const [known] = await this.database.db
      .select()
      .from(profiles)
      .where(eq(profiles.id, caller.id));
    if (known && isCurrent(known, caller)) return toMe(known);

    const [row] = await this.database.db
      .insert(profiles)
      .values({
        id: caller.id,
        displayName: caller.name,
        avatarUrl: caller.avatarUrl,
        locale: "uk",
        isGuest: caller.isGuest,
        lastSeenAt: new Date(),
      })
      .onConflictDoUpdate({
        target: profiles.id,
        // a guest can become a full account, never the other way round
        set: { lastSeenAt: new Date(), isGuest: sql`profiles.is_guest and excluded.is_guest` },
        setWhere: isNull(profiles.deletedAt),
      })
      .returning();
    return row ? toMe(row) : null;
  }

  /** Sets a name inside someone else's transaction, so both happen or neither. */
  async rename(tx: Transaction, id: string, displayName: string): Promise<void> {
    await tx.update(profiles).set({ displayName }).where(eq(profiles.id, id));
  }

  async update(id: string, { birthday, ...changes }: UpdateMe): Promise<Me> {
    const [row] = await this.database.db
      .update(profiles)
      .set({
        ...changes,
        ...(birthday !== undefined && {
          birthDay: birthday?.day ?? null,
          birthMonth: birthday?.month ?? null,
        }),
      })
      .where(eq(profiles.id, id))
      .returning();
    if (!row) throw new Error("profile disappeared during the request");
    return toMe(row);
  }
}
