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
    // checked when a transaction ends (0005_events.sql): whoever deletes the group unbinds it last
    groupId: uuid().references(() => groups.id),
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
    // out of the event after pairs were drawn: whose names lists hide depends on who was in it
    leftAt: timestamptz(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.eventId, table.userId] }),
    check("event_participants_rsvp", sql`${table.rsvp} in ('invited', 'yes', 'no')`),
    index("event_participants_user").on(table.userId),
  ],
).enableRLS();

// No reference to profiles in these two: everyone in them is in event_participants, which has one.
// Checking it for a new pair would wait for a profile that someone in line for the turn holds.
const participantId = () => uuid().notNull();

export const santaExclusions = pgTable(
  "santa_exclusions",
  {
    eventId: eventId(),
    giverId: participantId(),
    receiverId: participantId(),
    createdAt: createdAt(),
  },
  (table) => [primaryKey({ columns: [table.eventId, table.giverId, table.receiverId] })],
).enableRLS();

export const santaAssignments = pgTable(
  "santa_assignments",
  {
    eventId: eventId(),
    giverId: participantId(),
    receiverId: participantId(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.eventId, table.giverId] }),
    unique("santa_assignments_receiver").on(table.eventId, table.receiverId),
    check("santa_assignments_not_self", sql`${table.giverId} <> ${table.receiverId}`),
  ],
).enableRLS();
