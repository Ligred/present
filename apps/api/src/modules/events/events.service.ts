import { Injectable } from "@nestjs/common";
import {
  eventPeopleLimit,
  type CreateEvent,
  type EventDetails,
  type EventSummary,
  type Exclusion,
  type Giftee,
  type UpdateEvent,
} from "@present/contracts";
import { and, eq, inArray, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import { BadRequestException } from "@nestjs/common";
import { Database, type Transaction } from "../../database/database.js";
import { badRequest, conflict, forbidden, notFound } from "../../http.js";
import { canStartEvent, changesWhoTakesPart } from "../access/event-rules.js";
import {
  canReadEvent,
  isOpenEvent,
  isPast,
  mayBeInEvent,
  mayJoinEvent,
  type Viewer,
} from "../access/predicates.js";
import { takeTurn } from "../gifting/turn.js";
import { GroupsService } from "../groups/groups.service.js";
import { profiles } from "../users/users.schema.js";
import { WishlistsService } from "../wishlists/wishlists.service.js";
import { takeOut, dropPairs } from "./event-endings.js";
import { EventStates, exclusionsOf } from "./event-states.js";
import { eventParticipants, events, santaAssignments, santaExclusions } from "./events.schema.js";
import { drawPairs, type DrawProblem } from "./santa-draw.js";

type EventRow = typeof events.$inferSelect;
type ParticipantRow = typeof eventParticipants.$inferSelect;
type Answer = ParticipantRow["rsvp"];

const problems = {
  TOO_FEW: "At least three people have to accept",
  IMPOSSIBLE: "The exclusions leave no way to draw",
  PREDICTABLE: "The exclusions give a pair away",
} satisfies Record<DrawProblem, string>;

const honoreeOf = (values: CreateEvent) => (values.type === "occasion" ? values.honoreeId : null);
const toColumns = (budget: CreateEvent["budget"]) => ({
  budgetMinor: budget?.minor ?? null,
  currency: budget?.currency ?? null,
});
const datePast = () =>
  new BadRequestException({ code: "EVENT_DATE_PAST", message: "The day is over" });
const placeOf = (eventId: string, userId: string) =>
  and(eq(eventParticipants.eventId, eventId), eq(eventParticipants.userId, userId));

/**
 * Events and Secret Santa (US6). Every change takes the turn that claims and pools take, so who is
 * in an event does not change while pairs are drawn. What the rows refer to is held before it,
 * because nothing may be waited for after it (turn.ts).
 */
@Injectable()
export class EventsService {
  constructor(
    private readonly database: Database,
    private readonly groups: GroupsService,
    private readonly lists: WishlistsService,
    private readonly states: EventStates,
  ) {}

  mine(me: Viewer): Promise<EventSummary[]> {
    return this.states.mine(me);
  }

  async get(me: Viewer, eventId: string): Promise<EventDetails> {
    const event = await this.states.get(me, eventId);
    if (!event) throw notFound();
    return event;
  }

  async create(me: Viewer, values: CreateEvent): Promise<EventDetails> {
    if (!canStartEvent(me)) throw forbidden();
    const { type, title, date, budget, groupId, people } = values;
    const honoreeId = honoreeOf(values);
    // the organizer is in it already, and whom it is for is not invited
    if (people.includes(me.id) || people.includes(honoreeId ?? "")) throw badRequest();
    const others = [...people, honoreeId ?? me.id].filter((id) => id !== me.id);
    const eventId = await this.database.db.transaction(async (tx) => {
      await this.groups.lockLivePerson(tx, me.id);
      await this.requireAhead(tx, date);
      if (groupId && !(await this.groups.holdGroups(tx, [groupId])).size) throw badRequest();
      await this.groups.requirePeople(tx, others);
      await takeTurn(tx);
      const [event] = await tx
        .insert(events)
        .values({ type, title, date, groupId, honoreeId, organizerId: me.id, ...toColumns(budget) })
        .returning({ id: events.id });
      if (!event) throw new Error("insert returned no event");
      await this.requireAllowed(tx, event.id, [me.id], mayBeInEvent(profiles));
      await this.requireAllowed(tx, event.id, others, mayJoinEvent(profiles));
      await this.addFirst(tx, event.id, honoreeId === me.id ? undefined : me.id, people);
      return event.id;
    });
    return this.get(me, eventId);
  }

  async update(me: Viewer, eventId: string, changes: UpdateEvent): Promise<EventDetails> {
    const { budget, ...texts } = changes;
    await this.change(me, eventId, async (tx, event) => {
      requireOrganizer(me, event);
      if (texts.date !== undefined) await this.requireAhead(tx, texts.date);
      const columns = { ...texts, ...(budget !== undefined && toColumns(budget)) };
      await tx.update(events).set(columns).where(eq(events.id, eventId));
    });
    return this.get(me, eventId);
  }

  /** The people in it see that it is cancelled; there are no pairs any more. */
  async cancel(me: Viewer, eventId: string): Promise<void> {
    await this.change(me, eventId, async (tx, event) => {
      requireOrganizer(me, event);
      await tx.delete(santaAssignments).where(eq(santaAssignments.eventId, eventId));
      await tx.update(events).set({ cancelledAt: new Date() }).where(eq(events.id, eventId));
    });
  }

  /** Whoever is in it already stays as they are; whoever was taken out is asked again. */
  async invite(me: Viewer, eventId: string, people: string[]): Promise<EventDetails> {
    await this.change(
      me,
      eventId,
      async (tx, event) => {
        requireOrganizer(me, event);
        if (event.honoreeId && people.includes(event.honoreeId)) throw badRequest();
        const there = new Set((await this.participants(tx, eventId)).map((one) => one.userId));
        const added = people.filter((id) => !there.has(id));
        if (added.includes(me.id)) throw badRequest();
        if (there.size + added.length > eventPeopleLimit) {
          throw conflict("EVENT_FULL", "Too many people");
        }
        await this.requireAllowed(tx, eventId, added, mayJoinEvent(profiles));
        if (!added.length) return;
        await tx
          .insert(eventParticipants)
          .values(added.map((userId) => ({ eventId, userId })))
          .onConflictDoUpdate({
            target: [eventParticipants.eventId, eventParticipants.userId],
            set: { leftAt: null, rsvp: "invited", createdAt: sql`now()` },
            setWhere: isNotNull(eventParticipants.leftAt),
          });
      },
      (tx) => this.groups.requirePeople(tx, people),
    );
    return this.get(me, eventId);
  }

  async removeParticipant(me: Viewer, eventId: string, userId: string): Promise<void> {
    await this.change(me, eventId, async (tx, event) => {
      requireOrganizer(me, event);
      // the organizer answers "no" instead: without them there is no event
      if (userId === me.id) throw badRequest();
      const person = await this.participant(tx, eventId, userId);
      if (!person) throw notFound();
      await takeOut(tx, event, [userId]);
      await this.breakDraw(tx, event, person.rsvp === "yes");
    });
  }

  /** The caller's own answer. Whom the event is for is not asked. */
  async answer(me: Viewer, eventId: string, answer: "yes" | "no"): Promise<void> {
    await this.change(me, eventId, async (tx, event) => {
      const mine = await this.participant(tx, eventId, me.id);
      if (!mine) throw forbidden();
      if (mine.rsvp === answer) return;
      await tx.update(eventParticipants).set({ rsvp: answer }).where(placeOf(eventId, me.id));
      if (answer === "no") await dropPairs(tx, eventId, [me.id], [santaAssignments]);
      await this.breakDraw(tx, event, changesWhoTakesPart(mine.rsvp, answer));
    });
  }

  /**
   * Replaces who shall not give to whom. After a draw any change asks for a redraw, whether or not
   * the pairs respect it: to tell would give a pair away.
   */
  async exclude(me: Viewer, eventId: string, wanted: Exclusion[]): Promise<EventDetails> {
    await this.change(me, eventId, async (tx, event) => {
      requireSanta(me, event);
      const people = new Set((await this.participants(tx, eventId)).map((one) => one.userId));
      if (!wanted.every((pair) => people.has(pair.giverId) && people.has(pair.receiverId))) {
        throw badRequest();
      }
      const named = (pairs: Exclusion[]) =>
        new Set(pairs.map((pair) => `${pair.giverId} ${pair.receiverId}`));
      const before = named(await exclusionsOf(tx, eventId));
      const next = named(wanted);
      if (before.size === next.size && [...next].every((pair) => before.has(pair))) return;
      await tx.delete(santaExclusions).where(eq(santaExclusions.eventId, eventId));
      if (wanted.length) {
        await tx
          .insert(santaExclusions)
          .values(wanted.map((pair) => ({ eventId, ...pair })))
          .onConflictDoNothing();
      }
      await this.breakDraw(tx, event, true);
    });
    return this.get(me, eventId);
  }

  /** Pairs everyone who accepted, anew each time (US6.2). Says nothing of the pairs. */
  async draw(me: Viewer, eventId: string, again: boolean): Promise<EventDetails> {
    await this.change(me, eventId, async (tx, event) => {
      requireSanta(me, event);
      if (event.drawnAt && !event.needsRedraw && !again) {
        throw conflict("ALREADY_DRAWN", "The pairs are drawn already");
      }
      const people = (await this.participants(tx, eventId))
        .filter((person) => person.rsvp === "yes")
        .map((person) => person.userId);
      const result = drawPairs(people, await exclusionsOf(tx, eventId));
      if ("problem" in result) {
        throw conflict(`DRAW_${result.problem}`, problems[result.problem]);
      }
      await tx.delete(santaAssignments).where(eq(santaAssignments.eventId, eventId));
      await tx.insert(santaAssignments).values(result.pairs.map((pair) => ({ eventId, ...pair })));
      await tx
        .update(events)
        .set({ drawnAt: new Date(), needsRedraw: false })
        .where(eq(events.id, eventId));
    });
    return this.get(me, eventId);
  }

  /** The caller's own giftee and nobody else's (US6.3), with the lists they can read anyway. */
  async giftee(me: Viewer, eventId: string): Promise<Giftee> {
    const giftee = await this.database.snapshot(async (tx) => {
      const readable = and(eq(events.id, eventId), canReadEvent(me));
      if (!(await tx.$count(events, readable))) throw notFound();
      const [found] = await tx
        .select({
          userId: profiles.id,
          displayName: profiles.displayName,
          avatarUrl: profiles.avatarUrl,
        })
        .from(santaAssignments)
        .innerJoin(profiles, eq(profiles.id, santaAssignments.receiverId))
        .where(
          and(
            eq(santaAssignments.eventId, eventId),
            eq(santaAssignments.giverId, me.id),
            isNull(profiles.deletedAt),
          ),
        );
      return found;
    });
    if (!giftee) return { giftee: null, lists: [] };
    return {
      giftee: { ...giftee, displayName: giftee.displayName ?? "" },
      lists: await this.lists.of(me, giftee.userId),
    };
  }

  /** The organizer comes, unless it is their own celebration, where nobody asks them. */
  private async addFirst(
    tx: Transaction,
    eventId: string,
    organizerId: string | undefined,
    people: string[],
  ): Promise<void> {
    const places = people.map((userId) => ({ eventId, userId, rsvp: "invited" as Answer }));
    if (organizerId) places.push({ eventId, userId: organizerId, rsvp: "yes" });
    if (places.length) await tx.insert(eventParticipants).values(places);
  }

  /**
   * Runs a change to an event that the caller is in and that is still ahead, during a turn. For
   * anyone else it does not exist. `prepare` holds what the change will refer to.
   */
  private async change(
    me: Viewer,
    eventId: string,
    work: (tx: Transaction, event: EventRow) => Promise<void>,
    prepare?: (tx: Transaction) => Promise<void>,
  ): Promise<void> {
    const find = async (tx: Transaction) => {
      const [found] = await tx
        .select({ event: events, isOpen: isOpenEvent().mapWith(Boolean) })
        .from(events)
        .where(and(eq(events.id, eventId), canReadEvent(me)));
      if (!found) throw notFound();
      return found;
    };
    await this.database.db.transaction(async (tx) => {
      await this.groups.lockLivePerson(tx, me.id);
      if (prepare) {
        await find(tx);
        await prepare(tx);
      }
      await takeTurn(tx);
      const { event, isOpen } = await find(tx);
      if (!isOpen) throw conflict("EVENT_OVER", "The event is past or cancelled");
      await work(tx, event);
    });
  }

  private participants(tx: Transaction, eventId: string): Promise<ParticipantRow[]> {
    return tx
      .select()
      .from(eventParticipants)
      .where(and(eq(eventParticipants.eventId, eventId), isNull(eventParticipants.leftAt)));
  }

  private async participant(tx: Transaction, eventId: string, userId: string) {
    const [person] = await tx
      .select()
      .from(eventParticipants)
      .where(and(placeOf(eventId, userId), isNull(eventParticipants.leftAt)));
    return person;
  }

  /** The pairs were drawn for other people or by other rules, so the organizer draws again. */
  private async breakDraw(tx: Transaction, event: EventRow, changed: boolean): Promise<void> {
    if (!event.drawnAt || !changed) return;
    await tx.update(events).set({ needsRedraw: true }).where(eq(events.id, event.id));
  }

  private async requireAhead(tx: Transaction, date: string): Promise<void> {
    const [day] = await tx.execute<{ over: boolean }>(sql`select ${isPast(sql`${date}`)} as over`);
    if (day?.over !== false) throw datePast();
  }

  private async requireAllowed(tx: Transaction, eventId: string, people: string[], rule: SQL) {
    const allowed = await tx
      .select({ id: profiles.id })
      .from(profiles)
      .innerJoin(events, eq(events.id, eventId))
      .where(and(inArray(profiles.id, people), rule));
    if (allowed.length !== people.length) throw badRequest();
  }
}

function requireOrganizer(me: Viewer, event: EventRow): void {
  if (event.organizerId !== me.id) throw forbidden();
}

function requireSanta(me: Viewer, event: EventRow): void {
  requireOrganizer(me, event);
  if (event.type !== "secret_santa") throw conflict("NOT_SANTA", "Nothing is drawn here");
}
