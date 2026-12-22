import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgTable,
  primaryKey,
  text,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { createdAt, currencyCode, id, timestamptz, together } from "../../database/columns.js";
import { groups } from "../groups/groups.schema.js";
import { profiles } from "../users/users.schema.js";

const userId = () =>
  uuid()
    .notNull()
    .references(() => profiles.id);

export const events = pgTable(
  "events",
  {
    id: id(),
    type: text({ enum: ["occasion", "secret_santa"] }).notNull(),
    title: text().notNull(),
    date: date().notNull(),
    groupId: uuid().references(() => groups.id, { onDelete: "set null" }),
    honoreeId: uuid().references(() => profiles.id),
    organizerId: userId(),
    budgetMinor: integer(),
    currency: text(),
    drawnAt: timestamptz(),
    needsRedraw: boolean().notNull().default(false),
    cancelledAt: timestamptz(),
    createdAt: createdAt(),
  },
  (table) => [
    check("events_type", sql`${table.type} in ('occasion', 'secret_santa')`),
    check("events_budget_currency", together(table.budgetMinor, table.currency)),
    check("events_budget_not_negative", sql`${table.budgetMinor} >= 0`),
    check("events_currency_code", currencyCode(table.currency)),
  ],
).enableRLS();

const eventId = () =>
  uuid()
    .notNull()
    .references(() => events.id, { onDelete: "cascade" });

export const eventParticipants = pgTable(
  "event_participants",
  {
    eventId: eventId(),
    userId: userId(),
    rsvp: text({ enum: ["invited", "yes", "no"] })
      .notNull()
      .default("invited"),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.eventId, table.userId] }),
    check("event_participants_rsvp", sql`${table.rsvp} in ('invited', 'yes', 'no')`),
    index("event_participants_user").on(table.userId),
  ],
).enableRLS();

export const santaExclusions = pgTable(
  "santa_exclusions",
  { eventId: eventId(), giverId: userId(), receiverId: userId(), createdAt: createdAt() },
  (table) => [primaryKey({ columns: [table.eventId, table.giverId, table.receiverId] })],
).enableRLS();

export const santaAssignments = pgTable(
  "santa_assignments",
  { eventId: eventId(), giverId: userId(), receiverId: userId(), createdAt: createdAt() },
  (table) => [
    primaryKey({ columns: [table.eventId, table.giverId] }),
    unique("santa_assignments_receiver").on(table.eventId, table.receiverId),
    check("santa_assignments_not_self", sql`${table.giverId} <> ${table.receiverId}`),
  ],
).enableRLS();
