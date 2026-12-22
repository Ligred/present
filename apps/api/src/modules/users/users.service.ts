import { Injectable } from "@nestjs/common";
import type { Me, UpdateMe } from "@present/contracts";
import { eq, isNull, sql } from "drizzle-orm";
import { Database } from "../../database/database.js";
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

@Injectable()
export class UsersService {
  constructor(private readonly database: Database) {}

  /**
   * Creates the profile on the first request and records activity afterwards.
   * Returns null for a deleted account, whose tombstone is left untouched.
   */
  async signIn(caller: Caller): Promise<Me | null> {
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
