import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, id, timestamptz } from "../../database/columns.js";
import { profiles } from "../users/users.schema.js";

export const groups = pgTable("groups", {
  id: id(),
  name: text().notNull(),
  emoji: text().notNull(),
  createdAt: createdAt(),
}).enableRLS();

const groupId = () =>
  uuid()
    .notNull()
    .references(() => groups.id, { onDelete: "cascade" });

export const groupMembers = pgTable(
  "group_members",
  {
    groupId: groupId(),
    userId: uuid()
      .notNull()
      .references(() => profiles.id),
    role: text({ enum: ["owner", "admin", "member"] }).notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.groupId, table.userId] }),
    check("group_members_role", sql`${table.role} in ('owner', 'admin', 'member')`),
    uniqueIndex("group_members_one_owner")
      .on(table.groupId)
      .where(sql`${table.role} = 'owner'`),
    index("group_members_user").on(table.userId),
  ],
).enableRLS();

export const groupInvites = pgTable(
  "group_invites",
  {
    id: id(),
    groupId: groupId(),
    tokenHash: text().notNull().unique("group_invites_token_hash_unique"),
    expiresAt: timestamptz().notNull(),
    maxUses: integer(),
    uses: integer().notNull().default(0),
    revokedAt: timestamptz(),
    createdBy: uuid()
      .notNull()
      .references(() => profiles.id),
    createdAt: createdAt(),
  },
  (table) => [
    check("group_invites_max_uses", sql`${table.maxUses} >= 1`),
    check("group_invites_uses", sql`${table.uses} >= 0 and ${table.uses} <= ${table.maxUses}`),
    index("group_invites_group").on(table.groupId),
  ],
).enableRLS();
