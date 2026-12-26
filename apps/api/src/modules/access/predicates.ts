import { and, eq, isNull, sql, type Column, type SQL } from "drizzle-orm";
import { giftPools } from "../gifting/gifting.schema.js";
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
export const isGone = (userId: Column): SQL =>
  sql`exists (select 1 from ${profiles} as gone
    where gone.id = ${userId} and gone.deleted_at is not null)`;

const knowsRecipient = (person: Reader): SQL =>
  sql`(${connectedTo(person.id, giftPools.recipientId)} or ${isGone(giftPools.recipientId)})`;

const inPoolGroup = (person: Reader): SQL =>
  sql`case when ${giftPools.groupId} is null then not ${person.isGuest}::boolean
    else ${memberOf(person.id, giftPools.groupId)} end`;

/**
 * Who can be in a pool, and stay in it (US5, FR-003, FR-015): never its recipient; only
 * members of its group, if it has one; and whoever can read the wish. For something that was
 * never on a list, people who know the recipient or, unless they are guests, the organizer.
 */
export const mayBeInPool = (person: Reader): SQL =>
  sql`(${giftPools.recipientId} <> ${person.id} and ${inPoolGroup(person)}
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
