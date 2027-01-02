import { and, eq, isNull, sql, type Column, type SQL } from "drizzle-orm";
import { eventParticipants, events } from "../events/events.schema.js";
import { claims, giftPools } from "../gifting/gifting.schema.js";
import { groupInvites } from "../groups/groups.schema.js";
import { profiles } from "../users/users.schema.js";
import { items, wishlists } from "../wishlists/wishlists.schema.js";

/** The signed-in person a read is for. */
export interface Viewer {
  id: string;
  isGuest: boolean;
}

/** One person, or the person in each row of a query. */
interface Reader {
  id: string | Column;
  isGuest: boolean | Column;
}

/**
 * Conditions for a query's WHERE, so what a person may not read is never loaded. Only there:
 * as a selected field, drizzle drops the table's name and a column would match itself.
 * They are evaluated on every request, so losing a membership closes access at once.
 */
export const memberOf = (userId: Reader["id"], groupId: Column): SQL =>
  sql`exists (select 1 from group_members as mine
    where mine.group_id = ${groupId} and mine.user_id = ${userId})`;

/** A connection is another person who shares a group with the caller. */
export const connectedTo = (userId: Reader["id"], otherId: Column): SQL =>
  sql`exists (select 1 from group_members as mine
    join group_members as theirs on theirs.group_id = mine.group_id
    where mine.user_id = ${userId} and theirs.user_id = ${otherId}
      and theirs.user_id <> mine.user_id)`;

/** Who sees an invite: a member their own, whoever runs the group all of them (FR-011). */
export const canReadInvite = (userId: string): SQL =>
  sql`exists (select 1 from group_members as mine
    where mine.group_id = ${groupInvites.groupId} and mine.user_id = ${userId}
      and (mine.role <> 'member' or ${groupInvites.createdBy} = ${userId}))`;

/** Named by the owner, while still a connection. */
const listedPerson = (userId: Reader["id"]): SQL =>
  sql`exists (select 1 from wishlist_people as listed
    where listed.wishlist_id = ${wishlists.id} and listed.user_id = ${userId})
    and ${connectedTo(userId, wishlists.ownerId)}`;

/** In a group the owner named, while both of them are in it. */
const inListedGroup = (userId: Reader["id"]): SQL =>
  sql`exists (select 1 from wishlist_groups as listed
    join group_members as mine on mine.group_id = listed.group_id
    join group_members as theirs on theirs.group_id = listed.group_id
    where listed.wishlist_id = ${wishlists.id} and mine.user_id = ${userId}
      and theirs.user_id = ${wishlists.ownerId})`;

/** A guest gets access through a link only while they share a group with the owner (FR-015). */
export const mayHoldLink = ({ id, isGuest }: Reader): SQL =>
  sql`(not ${isGuest}::boolean or ${connectedTo(id, wishlists.ownerId)})`;

/** Opened the link while signed in. */
const holdsLink = (viewer: Reader): SQL =>
  sql`exists (select 1 from link_grants as opened
    where opened.wishlist_id = ${wishlists.id} and opened.user_id = ${viewer.id})
    and ${mayHoldLink(viewer)}`;

/**
 * Who can read a wishlist and its items (US3, FR-001). The rows of an audience count only
 * for the visibility they belong to; a removed list is closed to everyone.
 */
export const canReadList = (viewer: Reader): SQL =>
  sql`(${wishlists.removedAt} is null and (${wishlists.ownerId} = ${viewer.id}
    or case ${wishlists.visibility}
      when 'selected' then (${listedPerson(viewer.id)}) or ${inListedGroup(viewer.id)}
      when 'connections' then ${connectedTo(viewer.id, wishlists.ownerId)}
      when 'link' then ${holdsLink(viewer)}
      else false
    end))`;

/** What the secret link opens, to anyone who has it. */
export const sharedByLink = (tokenHash: string): SQL =>
  sql`(${wishlists.removedAt} is null and ${wishlists.visibility} = 'link'
    and ${wishlists.shareTokenHash} = ${tokenHash})`;

/** Who a group can pass to: a registered person who still exists, never a guest (FR-012). */
export const canInherit = (): SQL | undefined =>
  and(eq(profiles.isGuest, false), isNull(profiles.deletedAt));

/** The wish a pool is for, on a list, as far as `of` says. */
const poolWish = (of: SQL): SQL =>
  sql`exists (select 1 from ${items} join ${wishlists} on ${wishlists.id} = ${items.wishlistId}
    where ${items.id} = ${giftPools.itemId} and ${of})`;

const listedFor = (person: Reader): SQL =>
  sql`(${items.removedAt} is null and ${canReadList(person)})`;

/** Something its owner took off the list did not close to anyone. */
const wishStaysWith = (person: Reader): SQL =>
  poolWish(
    sql`(${items.removedAt} is not null or ${wishlists.removedAt} is not null or ${listedFor(person)})`,
  );

/** Their account is deleted, or is part of another one now. */
export const isGone = (userId: Reader["id"]): SQL =>
  sql`exists (select 1 from ${profiles} as gone
    where gone.id = ${userId} and gone.deleted_at is not null)`;

const knowsRecipient = (person: Reader): SQL =>
  sql`(${connectedTo(person.id, giftPools.recipientId)} or ${isGone(giftPools.recipientId)})`;

/** In the group that something belongs to; without a group it is closed to guests (FR-015). */
const inGroupOf = (person: Reader, groupId: Column): SQL =>
  sql`case when ${groupId} is null then not ${person.isGuest}::boolean
    else ${memberOf(person.id, groupId)} end`;

/**
 * Who can be in a pool, and stay in it (US5, FR-003, FR-015): never its recipient; only
 * members of its group, if it has one; and whoever can read the wish. For something that was
 * never on a list, people who know the recipient or, unless they are guests, the organizer.
 */
export const mayBeInPool = (person: Reader): SQL =>
  sql`(${giftPools.recipientId} <> ${person.id} and ${inGroupOf(person, giftPools.groupId)}
    and case when ${giftPools.itemId} is not null then ${wishStaysWith(person)}
      else ${knowsRecipient(person)} or
        (not ${person.isGuest}::boolean and ${connectedTo(person.id, giftPools.organizerId)})
    end)`;

/** Who can run a pool, or take it over: never a guest (FR-008). */
export const mayOrganizePool = (person: Reader): SQL =>
  sql`(not ${person.isGuest}::boolean and ${mayBeInPool(person)}
    and (${giftPools.itemId} is not null or ${knowsRecipient(person)}))`;

/** Who can start one: someone who knows the recipient, in a group that they both are in. */
export const mayStartPool = (person: Reader): SQL =>
  sql`(${mayOrganizePool(person)} and ${connectedTo(person.id, giftPools.recipientId)}
    and (${giftPools.groupId} is null or ${memberOf(giftPools.recipientId, giftPools.groupId)}))`;

/** Whom the organizer can invite: their own connections, and to a wish only while it is listed. */
export const mayJoinPool = (person: Reader): SQL =>
  sql`(${mayBeInPool(person)} and ${connectedTo(person.id, giftPools.organizerId)}
    and (${giftPools.itemId} is null or ${poolWish(listedFor(person))}))`;

/** Who sees a pool, its pledges and that it exists: whoever is in it (FR-001, US5.2). */
export const canReadPool = (viewer: Viewer): SQL =>
  sql`(exists (select 1 from pool_members as mine where mine.pool_id = ${giftPools.id}
      and mine.user_id = ${viewer.id} and mine.left_at is null)
    and ${mayBeInPool(viewer)})`;

/** Its day is over wherever on Earth people are; from then on an event can only be read. */
export const isPast = (day: Column | SQL): SQL =>
  sql`(${day}::date < (now() at time zone 'utc' - interval '12 hours')::date)`;

export const isOpenEvent = (): SQL =>
  sql`(${events.cancelledAt} is null and not ${isPast(events.date)})`;

/** Who can be in an event, whatever they are in it, and stay there (US6.1, FR-015). */
export const mayBeInEvent = (person: Reader): SQL =>
  sql`(${inGroupOf(person, events.groupId)} and not ${isGone(person.id)})`;

/** Whom the organizer can invite, or make it for: people they know. */
export const mayJoinEvent = (person: Reader): SQL =>
  sql`(${mayBeInEvent(person)} and ${connectedTo(person.id, events.organizerId)})`;

/** Who sees an event: its organizer, whoever it is for, and who is invited (FR-001). */
export const canReadEvent = (viewer: Viewer): SQL =>
  sql`((${events.organizerId} = ${viewer.id} or ${events.honoreeId} = ${viewer.id}
      or exists (select 1 from ${eventParticipants} as mine where mine.event_id = ${events.id}
        and mine.user_id = ${viewer.id} and mine.left_at is null))
    and ${mayBeInEvent(viewer)})`;

/** A pool in an event is for the person that event is for, among the same people (US6.1). */
export const fitsItsEvent = (starter: Viewer): SQL =>
  sql`(${giftPools.eventId} is null or exists (select 1 from ${events}
    where ${events.id} = ${giftPools.eventId} and ${events.honoreeId} = ${giftPools.recipientId}
      and ${events.groupId} is not distinct from ${giftPools.groupId}
      and ${isOpenEvent()} and ${canReadEvent(starter)}))`;

/**
 * Whether a drawn Secret Santa hides who gives something on this list: from everyone who was
 * invited to it with its owner, whoever the giver is; and from everyone else, when the giver was
 * invited to it with the owner. Otherwise a name would tell whose Santa somebody is (US4.1, US6.3). People who
 * left since count too. What is claimed after the event is no longer its secret.
 */
export const hiddenBySanta = (readerId: string): SQL =>
  sql`exists (select 1 from events as santa
    join event_participants as owner on owner.event_id = santa.id
    join event_participants as other on other.event_id = santa.id
    where santa.drawn_at is not null and owner.user_id = ${wishlists.ownerId}
      and other.user_id in (${readerId}, ${claims.userId})
      and (${claims.createdAt} at time zone 'utc')::date <= santa.date + 1)`;
