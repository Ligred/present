import { and, eq, isNull, sql, type Column, type SQL } from "drizzle-orm";
import { profiles } from "../users/users.schema.js";
import { wishlists } from "../wishlists/wishlists.schema.js";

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
