import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgTable,
  primaryKey,
  smallint,
  text,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, currencyCode, id, timestamptz, together } from "../../database/columns.js";
import { groups } from "../groups/groups.schema.js";
import { profiles } from "../users/users.schema.js";

export const wishlists = pgTable(
  "wishlists",
  {
    id: id(),
    ownerId: uuid()
      .notNull()
      .references(() => profiles.id),
    title: text().notNull(),
    description: text(),
    visibility: text({ enum: ["private", "selected", "connections", "link"] }).notNull(),
    shareTokenHash: text().unique("wishlists_share_token_hash_unique"),
    shareTokenEncrypted: text(),
    removedAt: timestamptz(),
    createdAt: createdAt(),
  },
  (table) => [
    check(
      "wishlists_visibility",
      sql`${table.visibility} in ('private', 'selected', 'connections', 'link')`,
    ),
    check("wishlists_share_token", together(table.shareTokenHash, table.shareTokenEncrypted)),
    index("wishlists_owner").on(table.ownerId),
  ],
).enableRLS();

const wishlistId = () =>
  uuid()
    .notNull()
    .references(() => wishlists.id, { onDelete: "cascade" });

const userId = () =>
  uuid()
    .notNull()
    .references(() => profiles.id);

export const wishlistPeople = pgTable(
  "wishlist_people",
  { wishlistId: wishlistId(), userId: userId(), createdAt: createdAt() },
  (table) => [primaryKey({ columns: [table.wishlistId, table.userId] })],
).enableRLS();

export const wishlistGroups = pgTable(
  "wishlist_groups",
  {
    wishlistId: wishlistId(),
    groupId: uuid()
      .notNull()
      .references(() => groups.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (table) => [primaryKey({ columns: [table.wishlistId, table.groupId] })],
).enableRLS();

export const linkGrants = pgTable(
  "link_grants",
  { wishlistId: wishlistId(), userId: userId(), createdAt: createdAt() },
  (table) => [primaryKey({ columns: [table.wishlistId, table.userId] })],
).enableRLS();

export const items = pgTable(
  "items",
  {
    id: id(),
    // no cascade: an item with claims or pledges is hidden, never dropped (FR-022)
    wishlistId: uuid()
      .notNull()
      .references(() => wishlists.id),
    title: text().notNull(),
    url: text(),
    imageUrl: text(),
    priceMinor: integer(),
    currency: text(),
    note: text(),
    priority: smallint(),
    quantity: integer().notNull().default(1),
    position: integer().notNull().default(0),
    removedAt: timestamptz(),
    createdAt: createdAt(),
  },
  (table) => [
    check("items_price_currency", together(table.priceMinor, table.currency)),
    check("items_price_not_negative", sql`${table.priceMinor} >= 0`),
    check("items_currency_code", currencyCode(table.currency)),
    check("items_priority_range", sql`${table.priority} between 1 and 3`),
    check("items_quantity_positive", sql`${table.quantity} >= 1`),
    index("items_wishlist").on(table.wishlistId),
  ],
).enableRLS();
