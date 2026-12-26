import { Injectable } from "@nestjs/common";
import type { EventDetails, EventSummary } from "@present/contracts";
import { and, asc, eq, inArray, isNull, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Database, type Transaction } from "../../database/database.js";
import { canReadEvent, isPast, type Viewer } from "../access/predicates.js";
import { PoolStates } from "../gifting/pool-states.js";
import { groups } from "../groups/groups.schema.js";
import { profiles } from "../users/users.schema.js";
import { eventParticipants, events, santaExclusions } from "./events.schema.js";

const honorees = alias(profiles, "honoree");
const organizers = alias(profiles, "organizer");

type Place = Awaited<ReturnType<typeof rowsWhere>>[number];
type Participant = Awaited<ReturnType<typeof participantsOf>>[number];

const rowsWhere = (tx: Transaction, where: SQL | undefined) =>
  tx
    .select({
      event: events,
      isPast: isPast(events.date).mapWith(Boolean),
      group: { id: groups.id, name: groups.name, emoji: groups.emoji },
      honoree: honorees,
      organizer: organizers,
    })
    .from(events)
    .leftJoin(groups, eq(groups.id, events.groupId))
    .leftJoin(honorees, eq(honorees.id, events.honoreeId))
    .innerJoin(organizers, eq(organizers.id, events.organizerId))
    .where(where)
    // the nearest first; the app turns the past ones round
    .orderBy(asc(events.date), asc(events.createdAt), asc(events.id));

const participantsOf = (tx: Transaction, eventIds: string[]) =>
  tx
    .select({
      eventId: eventParticipants.eventId,
      userId: eventParticipants.userId,
      displayName: profiles.displayName,
      avatarUrl: profiles.avatarUrl,
      isGuest: profiles.isGuest,
      answer: eventParticipants.rsvp,
    })
    .from(eventParticipants)
    .innerJoin(profiles, eq(profiles.id, eventParticipants.userId))
    .where(and(inArray(eventParticipants.eventId, eventIds), isNull(eventParticipants.leftAt)))
    // never by anything that a draw changes
    .orderBy(asc(eventParticipants.createdAt), asc(profiles.displayName), asc(profiles.id));

const toCard = (profile: typeof profiles.$inferSelect | null) =>
  profile && !profile.deletedAt
    ? {
        userId: profile.id,
        displayName: profile.displayName ?? "",
        avatarUrl: profile.avatarUrl,
      }
    : null;

function stateOf({ event, isPast: over }: Place): EventSummary["state"] {
  if (event.cancelledAt) return "cancelled";
  return over ? "past" : "open";
}

/** What an event says wherever it appears, as far as it is for the reader. */
function common(place: Place, people: Participant[], readerId: string) {
  const { event, group, honoree } = place;
  const { budgetMinor: minor, currency } = event;
  const organizing = event.organizerId === readerId;
  const knowsBudget = organizing || event.honoreeId !== readerId;
  return {
    id: event.id,
    type: event.type,
    title: event.title,
    date: event.date,
    state: stateOf(place),
    group,
    honoree: toCard(honoree),
    budget: knowsBudget && minor !== null && currency !== null ? { minor, currency } : null,
    organizing,
    answer: people.find((person) => person.userId === readerId)?.answer ?? null,
  };
}

const toSanta = ({ type, drawnAt, needsRedraw }: typeof events.$inferSelect) =>
  type === "secret_santa" ? { drawnAt: drawnAt?.toISOString() ?? null, needsRedraw } : null;

/** What events say, to who is in them. Nothing here ever reads who gives to whom (US6.3). */
@Injectable()
export class EventStates {
  constructor(
    private readonly database: Database,
    private readonly pools: PoolStates,
  ) {}

  mine(me: Viewer): Promise<EventSummary[]> {
    return this.database.snapshot(async (tx) => {
      const places = await rowsWhere(tx, canReadEvent(me));
      if (!places.length) return [];
      const ids = places.map((place) => place.event.id);
      const participants = await participantsOf(tx, ids);
      return places.map((place) => {
        const people = participants.filter(({ eventId }) => eventId === place.event.id);
        return {
          ...common(place, people, me.id),
          peopleCount: people.filter((person) => person.answer !== "no").length,
          santa: toSanta(place.event),
        };
      });
    });
  }

  /** One event; someone who is not in it gets nothing. */
  get(me: Viewer, eventId: string): Promise<EventDetails | undefined> {
    return this.database.snapshot(async (tx) => {
      const [place] = await rowsWhere(tx, and(eq(events.id, eventId), canReadEvent(me)));
      if (!place) return undefined;
      const { event, organizer } = place;
      const people = await participantsOf(tx, [eventId]);
      const view = common(place, people, me.id);
      const santa = toSanta(event);
      return {
        ...view,
        organizer: toCard(organizer),
        participants: people.map(({ eventId: _, displayName, ...person }) => ({
          ...person,
          displayName: displayName ?? "",
        })),
        santa: santa && {
          ...santa,
          exclusions: view.organizing ? await exclusionsOf(tx, eventId) : null,
        },
        // asked before anything is read of pools (FR-003)
        pools: event.honoreeId === me.id ? null : await this.pools.inEvent(tx, me, eventId),
      };
    });
  }
}

export const exclusionsOf = (tx: Transaction, eventId: string) =>
  tx
    .select({ giverId: santaExclusions.giverId, receiverId: santaExclusions.receiverId })
    .from(santaExclusions)
    .where(eq(santaExclusions.eventId, eventId))
    .orderBy(asc(santaExclusions.giverId), asc(santaExclusions.receiverId));
