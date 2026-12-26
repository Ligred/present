import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, currencyCode, id, timestamptz } from "../../database/columns.js";
import { events } from "../events/events.schema.js";
import { groups } from "../groups/groups.schema.js";
import { profiles } from "../users/users.schema.js";
import { items } from "../wishlists/wishlists.schema.js";

const userId = () =>
  uuid()
    .notNull()
    .references(() => profiles.id);

export const claims = pgTable(
  "claims",
  {
    id: id(),
    itemId: uuid()
      .notNull()
      .references(() => items.id),
    userId: userId(),
    quantity: integer().notNull().default(1),
    showName: boolean().notNull().default(false),
    status: text({ enum: ["reserved", "bought"] })
      .notNull()
      .default("reserved"),
    // the title as it was when the list closed for the claimer; null while it is open to them
    closedTitle: text(),
    createdAt: createdAt(),
  },
  (table) => [
    unique("claims_item_user").on(table.itemId, table.userId),
    check("claims_quantity_positive", sql`${table.quantity} >= 1`),
    check("claims_status", sql`${table.status} in ('reserved', 'bought')`),
    index("claims_user").on(table.userId),
  ],
).enableRLS();

export const giftPools = pgTable(
  "gift_pools",
  {
    id: id(),
    recipientId: userId(),
    // null once they left and nobody could take over. Always someone from pool_members, whose
    // rows refer to profiles. No reference here: checking it for a new organizer would wait for
    // their profile, which a merge may hold while it waits for its turn (see turn.ts)
    organizerId: uuid(),
    itemId: uuid().references(() => items.id),
    eventId: uuid().references(() => events.id, { onDelete: "set null" }),
    // checked when a transaction ends (0004_pools.sql): whoever deletes the group unbinds it last
    groupId: uuid().references(() => groups.id),
    title: text().notNull(),
    targetMinor: integer().notNull(),
    currency: text().notNull(),
    status: text({ enum: ["open", "bought", "cancelled"] })
      .notNull()
      .default("open"),
    createdAt: createdAt(),
  },
  (table) => [
    check("gift_pools_status", sql`${table.status} in ('open', 'bought', 'cancelled')`),
    check("gift_pools_target_positive", sql`${table.targetMinor} > 0`),
    check("gift_pools_currency_code", currencyCode(table.currency)),
    check("gift_pools_recipient_not_organizer", sql`${table.recipientId} <> ${table.organizerId}`),
    uniqueIndex("gift_pools_one_active_per_item")
      .on(table.itemId)
      .where(sql`${table.status} <> 'cancelled'`),
  ],
).enableRLS();

export const poolMembers = pgTable(
  "pool_members",
  {
    poolId: uuid()
      .notNull()
      .references(() => giftPools.id, { onDelete: "cascade" }),
    userId: userId(),
    pledgeMinor: integer(),
    receivedAt: timestamptz(),
    leftAt: timestamptz(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.poolId, table.userId] }),
    check("pool_members_pledge_positive", sql`${table.pledgeMinor} > 0`),
    check(
      "pool_members_received_pledge",
      sql`${table.receivedAt} is null or ${table.pledgeMinor} is not null`,
    ),
    index("pool_members_user").on(table.userId),
  ],
).enableRLS();
