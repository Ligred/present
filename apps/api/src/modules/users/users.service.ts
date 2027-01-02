import { Injectable } from "@nestjs/common";
import type { Me, UpdateMe } from "@present/contracts";
import { and, asc, eq, gt, inArray, isNull, sql } from "drizzle-orm";
import { Database, type Transaction } from "../../database/database.js";
import { unauthenticated } from "../../http.js";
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

interface PersonCard {
  displayName: string;
  avatarUrl: string | null;
}

const hour = 60 * 60 * 1000;

/** A live profile that needs no write: seen within the hour and with nothing to change. */
const isCurrent = (row: typeof profiles.$inferSelect, caller: Caller) =>
  row.deletedAt === null &&
  row.isGuest === (row.isGuest && caller.isGuest) &&
  Date.now() - (row.lastSeenAt?.getTime() ?? 0) < hour;

const liveGuest = () => and(eq(profiles.isGuest, true), isNull(profiles.deletedAt));
const activity = {
  id: profiles.id,
  createdAt: profiles.createdAt,
  lastSeenAt: profiles.lastSeenAt,
};

@Injectable()
export class UsersService {
  constructor(private readonly database: Database) {}

  /**
   * Creates the profile on the first request, in the language of the app that sent it, and
   * records activity afterwards.
   * Returns null for a deleted account, whose tombstone is left untouched.
   */
  async signIn(caller: Caller, locale: Me["locale"] = "uk"): Promise<Me | null> {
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
        locale,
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

  /** The name and picture shown beside something that is theirs. */
  async card(id: string): Promise<PersonCard> {
    const [row] = await this.database.db
      .select({ displayName: profiles.displayName, avatarUrl: profiles.avatarUrl })
      .from(profiles)
      .where(eq(profiles.id, id));
    return { displayName: row?.displayName ?? "", avatarUrl: row?.avatarUrl ?? null };
  }

  /** Sets a name inside someone else's transaction, so both happen or neither. */
  async rename(tx: Transaction, id: string, displayName: string): Promise<void> {
    await tx.update(profiles).set({ displayName }).where(eq(profiles.id, id));
  }

  /** Removes every personal detail; the row stays, so old tokens are refused (FR-012). */
  async tombstone(tx: Transaction, id: string): Promise<void> {
    await tx
      .update(profiles)
      .set({
        displayName: null,
        avatarUrl: null,
        birthDay: null,
        birthMonth: null,
        lastSeenAt: null,
        deletedAt: new Date(),
      })
      .where(and(eq(profiles.id, id), isNull(profiles.deletedAt)));
  }

  async isLive(tx: Transaction, id: string): Promise<boolean> {
    return (await tx.$count(profiles, and(eq(profiles.id, id), isNull(profiles.deletedAt)))) > 0;
  }

  liveGuests() {
    return this.database.db.select(activity).from(profiles).where(liveGuest());
  }

  /** Until the transaction ends nobody can add a row that names one of these people. */
  async lockProfiles(tx: Transaction, ids: string[]): Promise<void> {
    await tx
      .select({ id: profiles.id })
      .from(profiles)
      .where(inArray(profiles.id, ids))
      .orderBy(asc(profiles.id))
      .for("update");
  }

  /** One live guest, locked so no request can record activity until the transaction ends. */
  async lockGuest(tx: Transaction, id: string) {
    const [row] = await tx
      .select(activity)
      .from(profiles)
      .where(and(eq(profiles.id, id), liveGuest()))
      .for("update");
    return row;
  }

  async deletedSince(since: Date): Promise<string[]> {
    const rows = await this.database.db
      .select({ id: profiles.id })
      .from(profiles)
      .where(gt(profiles.deletedAt, since));
    return rows.map((row) => row.id);
  }

  /** Which of these ids have a profile, a tombstone included. */
  async existingAmong(ids: string[]): Promise<Set<string>> {
    const rows = await this.database.db
      .select({ id: profiles.id })
      .from(profiles)
      .where(inArray(profiles.id, ids));
    return new Set(rows.map((row) => row.id));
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
      // a tombstone is never written to again
      .where(and(eq(profiles.id, id), isNull(profiles.deletedAt)))
      .returning();
    if (!row) throw unauthenticated();
    return toMe(row);
  }
}
