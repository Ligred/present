import { and, eq, inArray, or, sql, type SQL } from "drizzle-orm";
import type { Transaction } from "../../database/database.js";
import { isGone, isOpenEvent, mayBeInEvent } from "../access/predicates.js";
import { among } from "../gifting/turn.js";
import { groups } from "../groups/groups.schema.js";
import { profiles } from "../users/users.schema.js";
import { eventParticipants, events, santaAssignments, santaExclusions } from "./events.schema.js";

// What happens to events when access changes or an account ends (US6, FR-012). Each step belongs
// to a turn that the caller has taken (turn.ts), and writes each event once.

/** Events that these people are in, organize, or that are for them. */
export const eventsAround = (userIds: string[]): SQL =>
  sql`(${among(sql`${events.organizerId}`, userIds)} or ${among(sql`${events.honoreeId}`, userIds)}
    or exists (select 1 from ${eventParticipants} where ${eventParticipants.eventId} = ${events.id}
      and ${among(sql`${eventParticipants.userId}`, userIds)}))`;

const santaTables = [santaExclusions, santaAssignments] as const;

/** Takes people out of the pairs of an event, whichever side of a pair they are on. */
export async function dropPairs(
  tx: Transaction,
  eventId: string,
  userIds: string[],
  tables: readonly (typeof santaTables)[number][] = santaTables,
): Promise<void> {
  for (const table of tables) {
    const either = or(inArray(table.giverId, userIds), inArray(table.receiverId, userIds));
    await tx.delete(table).where(and(eq(table.eventId, eventId), either));
  }
}

/**
 * Takes people out of an event. Before a draw nothing is left of them; after one the row stays,
 * because lists go on hiding the names of whoever was in it (hiddenBySanta).
 */
export async function takeOut(
  tx: Transaction,
  event: { id: string; drawnAt: Date | null },
  userIds: string[],
): Promise<void> {
  await dropPairs(tx, event.id, userIds);
  const these = and(
    eq(eventParticipants.eventId, event.id),
    inArray(eventParticipants.userId, userIds),
  );
  await (event.drawnAt
    ? tx.update(eventParticipants).set({ leftAt: new Date() }).where(these)
    : tx.delete(eventParticipants).where(these));
}

/**
 * Puts these events in order. Whoever may no longer be in an event is out of it; if they had
 * accepted, a drawn one needs a redraw. Without its organizer it is cancelled, a deleted person
 * is no longer whom it is for, and the events of a deleted group go on without one. What is past
 * or cancelled already stays as it was.
 */
export async function settleEvents(tx: Transaction, scope: SQL): Promise<void> {
  const orphaned = sql`(${events.groupId} is not null and not exists (
    select 1 from ${groups} where ${groups.id} = ${events.groupId}))`;
  const found = await tx.select({ id: events.id }).from(events).where(or(scope, orphaned));
  if (!found.length) return;
  const these = among(
    sql`${events.id}`,
    found.map((event) => event.id),
  );
  // under the name of the table, so the rules of access judge an event as it is about to be
  const placed = sql`(select id, organizer_id, honoree_id, date, cancelled_at, drawn_at,
      case when not ${orphaned} then group_id end as group_id
    from ${events} where ${these}) as events`;
  const out = await tx.execute<{ id: string; userId: string; answer: string; drawn: boolean }>(
    sql`select ${events.id} as id, ${eventParticipants.userId} as "userId",
        ${eventParticipants.rsvp} as answer, ${events.drawnAt} is not null as drawn
      from ${placed}, ${eventParticipants}, ${profiles}
      where ${eventParticipants.eventId} = ${events.id} and ${eventParticipants.leftAt} is null
        and ${profiles.id} = ${eventParticipants.userId}
        and ${isOpenEvent()} and not ${mayBeInEvent(profiles)}`,
  );
  for (const { id, userId, drawn } of out) {
    await takeOut(tx, { id, drawnAt: drawn ? new Date() : null }, [userId]);
  }
  const broken = out.filter((one) => one.drawn && one.answer === "yes").map((one) => one.id);
  await tx.execute(sql`update ${events} as event set group_id = ${events.groupId},
        honoree_id = next.honoree_id, cancelled_at = next.cancelled_at,
        needs_redraw = event.needs_redraw or ${among(sql`event.id`, broken)}
      from ${placed} join ${profiles} on ${profiles.id} = ${events.organizerId}, lateral (select
        case when not ${isGone(events.honoreeId)} then ${events.honoreeId} end as honoree_id,
        case when ${isOpenEvent()} and not ${mayBeInEvent(profiles)} then now()
          else ${events.cancelledAt} end as cancelled_at) as next
      where event.id = ${events.id}
        and ((event.group_id, event.honoree_id, event.cancelled_at)
            is distinct from (${events.groupId}, next.honoree_id, next.cancelled_at)
          or ${among(sql`event.id`, broken)})`);
  // nobody gives to anyone in what is not taking place
  await tx.execute(sql`delete from ${santaAssignments} using ${events}
    where ${santaAssignments.eventId} = ${events.id} and ${these}
      and ${events.cancelledAt} is not null`);
}

/** The person is being deleted, and `others` lost a group with them: nothing of theirs is left. */
export async function forgetInEvents(
  tx: Transaction,
  userId: string,
  others: string[],
): Promise<void> {
  await settleEvents(tx, eventsAround([userId, ...others]));
  for (const table of santaTables) {
    await tx.delete(table).where(or(eq(table.giverId, userId), eq(table.receiverId, userId)));
  }
  await tx.delete(eventParticipants).where(eq(eventParticipants.userId, userId));
}

/**
 * A guest's place in events, and the events for them, pass to an account (US8.6). Someone who was
 * in one twice keeps the account's answer, unless it gave none; if pairs were drawn, one person
 * would be in them twice, so a redraw is needed. Nobody is a guest at their own celebration.
 */
export async function handEvents(
  tx: Transaction,
  guestId: string,
  accountId: string,
): Promise<void> {
  const both = [guestId, accountId];
  const forThemselves = tx
    .select({ id: events.id })
    .from(events)
    .where(inArray(events.honoreeId, both));
  await tx
    .delete(eventParticipants)
    .where(
      and(
        inArray(eventParticipants.userId, both),
        inArray(eventParticipants.eventId, forThemselves),
      ),
    );

  const twice = await placesOf(tx, guestId, accountId);
  for (const { eventId, guest, account } of twice) {
    // a place that was given up does not stand in the way of one that was not
    const gone = account.leftAt && !guest.leftAt ? accountId : guestId;
    if (!guest.leftAt && !account.leftAt) {
      await mergeExclusions(tx, eventId, guestId, accountId);
      if (account.rsvp === "invited" && guest.rsvp !== "invited") {
        await tx
          .update(eventParticipants)
          .set({ rsvp: guest.rsvp })
          .where(placeOf(eventId, accountId));
      }
    }
    await dropPairs(tx, eventId, [gone]);
    await tx.delete(eventParticipants).where(placeOf(eventId, gone));
  }
  const names = [
    [eventParticipants, "user_id"],
    ...santaTables.flatMap((table) => [
      [table, "giver_id"] as const,
      [table, "receiver_id"] as const,
    ]),
  ] as const;
  for (const [table, column] of names) {
    const name = sql.identifier(column);
    await tx.execute(
      sql`update ${table} set ${name} = ${accountId}::uuid where ${name} = ${guestId}`,
    );
  }
  const broken = twice
    .filter(({ guest, account }) => !guest.leftAt && !account.leftAt)
    .map(({ eventId }) => eventId);
  const redraw = sql`(${events.drawnAt} is not null and ${isOpenEvent()}
    and ${among(sql`${events.id}`, broken)})`;
  await tx
    .update(events)
    .set({
      honoreeId: sql`case when ${events.honoreeId} = ${guestId} then ${accountId}::uuid
        else ${events.honoreeId} end`,
      needsRedraw: sql`(${events.needsRedraw} or ${redraw})`,
    })
    .where(or(eq(events.honoreeId, guestId), redraw));
}

const placeOf = (eventId: string, userId: string) =>
  and(eq(eventParticipants.eventId, eventId), eq(eventParticipants.userId, userId));

/** The events where the guest and the account both have a row. */
async function placesOf(tx: Transaction, guestId: string, accountId: string) {
  const rows = await tx
    .select()
    .from(eventParticipants)
    .where(inArray(eventParticipants.userId, [guestId, accountId]));
  return rows
    .filter((row) => row.userId === guestId)
    .flatMap((guest) => {
      const account = rows.find((row) => row.eventId === guest.eventId && row !== guest);
      return account ? [{ eventId: guest.eventId, guest, account }] : [];
    });
}

/** Whom the guest was kept apart from, the account is kept apart from too. */
async function mergeExclusions(
  tx: Transaction,
  eventId: string,
  guestId: string,
  accountId: string,
): Promise<void> {
  const kept = await tx
    .select()
    .from(santaExclusions)
    .where(
      and(
        eq(santaExclusions.eventId, eventId),
        or(eq(santaExclusions.giverId, guestId), eq(santaExclusions.receiverId, guestId)),
      ),
    );
  const same = (id: string) => (id === guestId ? accountId : id);
  const theirs = kept
    .map((pair) => ({
      eventId,
      giverId: same(pair.giverId),
      receiverId: same(pair.receiverId),
    }))
    .filter((pair) => pair.giverId !== pair.receiverId);
  if (theirs.length) await tx.insert(santaExclusions).values(theirs).onConflictDoNothing();
}
