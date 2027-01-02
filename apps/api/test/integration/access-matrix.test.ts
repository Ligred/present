import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { Database } from "../../src/database/database.js";
import {
  canReadEvent,
  canReadInvite,
  canReadList,
  canReadPool,
  sharedByLink,
  type Viewer,
} from "../../src/modules/access/predicates.js";
import { events } from "../../src/modules/events/events.schema.js";
import { giftPools } from "../../src/modules/gifting/gifting.schema.js";
import { PoolStates } from "../../src/modules/gifting/pool-states.js";
import { groupInvites } from "../../src/modules/groups/groups.schema.js";
import { GroupCovers } from "../../src/modules/wishlists/group-covers.js";
import { wishlists } from "../../src/modules/wishlists/wishlists.schema.js";
import { createTestDatabase } from "./test-database.js";

// SC-003 for wishlists, pools and events: every visibility against everyone who could ask.

type Visibility = "private" | "selected" | "connections" | "link";

let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
let database: Database;

beforeAll(async () => {
  testDatabase = await createTestDatabase();
  process.env.DATABASE_URL = testDatabase.url;
  database = new Database();
});

afterAll(async () => {
  await database?.onModuleDestroy();
  await testDatabase?.drop();
});

async function person(isGuest = false): Promise<Viewer> {
  const id = randomUUID();
  await testDatabase.sql`insert into profiles (id, display_name, locale, is_guest)
    values (${id}, 'P', 'uk', ${isGuest})`;
  return { id, isGuest };
}

async function group(...members: Viewer[]) {
  const id = randomUUID();
  await testDatabase.sql`insert into groups (id, name, emoji) values (${id}, 'G', 'x')`;
  for (const member of members) await join(id, member);
  return id;
}

const join = (groupId: string, { id }: Viewer) => testDatabase.sql`
  insert into group_members (group_id, user_id, role) values (${groupId}, ${id}, 'member')`;
const leave = (groupId: string, { id }: Viewer) => testDatabase.sql`
  delete from group_members where group_id = ${groupId} and user_id = ${id}`;
const share = (listId: string, { id }: Viewer) => testDatabase.sql`
  insert into wishlist_people (wishlist_id, user_id) values (${listId}, ${id})`;
const shareWithGroup = (listId: string, groupId: string) => testDatabase.sql`
  insert into wishlist_groups (wishlist_id, group_id) values (${listId}, ${groupId})`;
const grant = (listId: string, { id }: Viewer) => testDatabase.sql`
  insert into link_grants (wishlist_id, user_id) values (${listId}, ${id})`;

async function list(owner: Viewer, visibility: Visibility) {
  const id = randomUUID();
  await testDatabase.sql`insert into wishlists
    (id, owner_id, title, visibility, share_token_hash, share_token_encrypted)
    values (${id}, ${owner.id}, 'L', ${visibility}, ${`hash-${id}`}, 'sealed')`;
  return id;
}

const reads = async (viewer: Viewer, listId: string) =>
  (
    await database.db
      .select({ id: wishlists.id })
      .from(wishlists)
      .where(and(eq(wishlists.id, listId), canReadList(viewer)))
  ).length === 1;

const opens = async (tokenHash: string) =>
  (await database.db.select({ id: wishlists.id }).from(wishlists).where(sharedByLink(tokenHash)))
    .length === 1;

/**
 * One owner in two groups. Every list names the same audience and has the same link grants,
 * whatever its visibility, so a row left behind by an earlier choice would show up here.
 */
async function world() {
  const owner = await person();
  const listed = await person();
  const listedGuest = await person(true);
  const formerListed = await person();
  const inListedGroup = await person();
  const formerMember = await person();
  const outsideAudience = await person();
  const guestOfListedGroup = await person(true);
  const guestOfOtherGroup = await person(true);
  const guestElsewhere = await person(true);
  const stranger = await person();
  const linkHolder = await person();
  const guestLinkHolder = await person(true);
  const connectedGuestLinkHolder = await person(true);

  const family = await group(owner, inListedGroup, formerMember, guestOfListedGroup);
  const friends = await group(
    owner,
    listed,
    listedGuest,
    formerListed,
    outsideAudience,
    guestOfOtherGroup,
    connectedGuestLinkHolder,
  );
  await group(stranger, guestElsewhere);
  await leave(family, formerMember);
  await leave(friends, formerListed);

  const lists = {} as Record<Visibility, string>;
  for (const visibility of ["private", "selected", "connections", "link"] as const) {
    const id = await list(owner, visibility);
    await share(id, listed);
    await share(id, listedGuest);
    await share(id, formerListed);
    await shareWithGroup(id, family);
    // one guest holds a link and is in a group, but not in one of the owner's
    for (const holder of [linkHolder, guestLinkHolder, connectedGuestLinkHolder, guestElsewhere]) {
      await grant(id, holder);
    }
    lists[visibility] = id;
  }
  // the same owner's other lists name other people: an audience belongs to one list
  for (const visibility of ["selected", "link"] as const) {
    const other = await list(owner, visibility);
    await share(other, outsideAudience);
    await shareWithGroup(other, friends);
    await grant(other, outsideAudience);
  }
  const people = {
    owner,
    listed,
    listedGuest,
    formerListed,
    inListedGroup,
    formerMember,
    outsideAudience,
    guestOfListedGroup,
    guestOfOtherGroup,
    guestElsewhere,
    stranger,
    linkHolder,
    guestLinkHolder,
    connectedGuestLinkHolder,
  };
  return { people, lists, family, friends };
}

describe("who can read a wishlist (FR-001, SC-003)", () => {
  // private, selected, connections, link
  const matrix = {
    owner: [true, true, true, true],
    listed: [false, true, true, false],
    listedGuest: [false, true, true, false],
    formerListed: [false, false, false, false],
    inListedGroup: [false, true, true, false],
    formerMember: [false, false, false, false],
    outsideAudience: [false, false, true, false],
    guestOfListedGroup: [false, true, true, false],
    guestOfOtherGroup: [false, false, true, false],
    guestElsewhere: [false, false, false, false],
    stranger: [false, false, false, false],
    linkHolder: [false, false, false, true],
    // a guest counts as a link holder only while they share a group with the owner
    guestLinkHolder: [false, false, false, false],
    connectedGuestLinkHolder: [false, false, true, true],
  };

  it("answers every pair of person and visibility as the spec says", async () => {
    const { people, lists } = await world();

    const answers: Record<string, boolean[]> = {};
    for (const [name, viewer] of Object.entries(people)) {
      answers[name] = [];
      for (const id of Object.values(lists)) answers[name].push(await reads(viewer, id));
    }

    expect(answers).toEqual(matrix);
  });

  it("opens a list to a signed-out visitor only by its link", async () => {
    const { lists } = await world();
    const answers = [];
    for (const id of Object.values(lists)) answers.push(await opens(`hash-${id}`));

    expect(answers).toEqual([false, false, false, true]);
    expect(await opens("another")).toBe(false);
  });

  it("closes a removed list to everyone, its owner and the link included", async () => {
    const { people, lists } = await world();
    await testDatabase.sql`update wishlists set removed_at = now()`;

    for (const viewer of Object.values(people)) {
      for (const id of Object.values(lists)) expect(await reads(viewer, id)).toBe(false);
    }
    expect(await opens(`hash-${lists.link}`)).toBe(false);
  });
});

describe("whose photos a group is shown with (FR-001, SC-003, #22)", () => {
  it("has those of the lists that the reader may read, in the groups that they are in", async () => {
    const { people, lists, family, friends } = await world();
    for (const [name, id] of Object.entries(lists)) {
      await testDatabase.sql`insert into items (id, wishlist_id, title, image_url)
        values (${randomUUID()}, ${id}, 'W', ${name})`;
    }
    const covers = new GroupCovers(database);
    const seen: Record<string, string[][]> = {};
    for (const [name, viewer] of Object.entries(people)) {
      const byGroup = await covers.seenBy(viewer);
      seen[name] = [family, friends].map((id) => (byGroup.get(id) ?? []).toSorted());
      byGroup.delete(family);
      byGroup.delete(friends);
      expect([...byGroup], name).toEqual([]);
    }

    const nothing: string[] = [];
    expect(seen).toEqual({
      // their own lists are left out
      owner: [nothing, nothing],
      listed: [nothing, ["connections", "selected"]],
      listedGuest: [nothing, ["connections", "selected"]],
      formerListed: [nothing, nothing],
      inListedGroup: [["connections", "selected"], nothing],
      formerMember: [nothing, nothing],
      outsideAudience: [nothing, ["connections"]],
      guestOfListedGroup: [["connections", "selected"], nothing],
      guestOfOtherGroup: [nothing, ["connections"]],
      guestElsewhere: [nothing, nothing],
      stranger: [nothing, nothing],
      linkHolder: [nothing, nothing],
      guestLinkHolder: [nothing, nothing],
      connectedGuestLinkHolder: [nothing, ["connections", "link"]],
    });
  });
});

describe("who can see an invite (FR-001, FR-011)", () => {
  it("is who made it while they are in the group, and whoever runs the group", async () => {
    const roles = ["owner", "admin", "member", "other", "gone", "stranger"] as const;
    const people = {} as Record<(typeof roles)[number], Viewer>;
    for (const name of roles) people[name] = await person();
    const { gone, stranger, ...inside } = people;
    const id = await group(...Object.values(inside));
    for (const role of ["owner", "admin"] as const) {
      await testDatabase.sql`update group_members set role = ${role}
        where group_id = ${id} and user_id = ${people[role].id}`;
    }
    await group(gone, stranger, people.member);
    for (const maker of ["owner", "member", "gone"] as const) {
      await testDatabase.sql`insert into group_invites
        (id, group_id, token_hash, expires_at, created_by)
        values (${randomUUID()}, ${id}, ${randomUUID()}, now(), ${people[maker].id})`;
    }
    const seen: Record<string, number> = {};
    for (const name of roles) {
      seen[name] = await database.db.$count(groupInvites, canReadInvite(people[name].id));
    }

    expect(seen).toEqual({ owner: 3, admin: 3, member: 1, other: 0, gone: 0, stranger: 0 });
  });
});

describe("a listed group counts only while the owner and the reader are both in it", () => {
  it("closes when the owner leaves it, even if they stay connected through another", async () => {
    const [owner, reader] = [await person(), await person()];
    const family = await group(owner, reader);
    await group(owner, reader);
    const id = await list(owner, "selected");
    await shareWithGroup(id, family);
    expect(await reads(reader, id)).toBe(true);

    await leave(family, owner);

    expect(await reads(reader, id)).toBe(false);
  });

  it("opens to someone who joins the group later", async () => {
    const [owner, newcomer] = [await person(), await person()];
    const family = await group(owner);
    const id = await list(owner, "selected");
    await shareWithGroup(id, family);
    const everyone = await list(owner, "connections");
    expect(await reads(newcomer, id)).toBe(false);

    await join(family, newcomer);

    expect(await reads(newcomer, id)).toBe(true);
    expect(await reads(newcomer, everyone)).toBe(true);
  });
});

describe("a guest with a link grant", () => {
  it("loses the list with the last group they share with the owner", async () => {
    const [owner, guest] = [await person(), await person(true)];
    const family = await group(owner, guest);
    const id = await list(owner, "link");
    await grant(id, guest);
    expect(await reads(guest, id)).toBe(true);

    await leave(family, guest);

    expect(await reads(guest, id)).toBe(false);
  });
});

describe("who can see a pool (FR-001, FR-003, FR-015, SC-003)", () => {
  /** A pool on a wish of every list, or for something else, with everyone but its recipient in it. */
  async function pools(
    { people, lists }: Awaited<ReturnType<typeof world>>,
    groupId: string | null,
    { invited }: { invited: boolean },
  ) {
    const { owner, ...others } = people;
    const organizer = people.outsideAudience;
    const made = [];
    for (const listId of [...Object.values(lists), null]) {
      const id = randomUUID();
      const itemId = listId && randomUUID();
      if (itemId) {
        await testDatabase.sql`insert into items (id, wishlist_id, title)
          values (${itemId}, ${listId}, 'W')`;
      }
      await testDatabase.sql`insert into gift_pools
        (id, recipient_id, organizer_id, item_id, group_id, title, target_minor, currency)
        values (${id}, ${owner.id}, ${organizer.id}, ${itemId}, ${groupId}, 'P', 100, 'UAH')`;
      for (const { id: userId } of invited ? Object.values(others) : []) {
        await testDatabase.sql`insert into pool_members (pool_id, user_id)
          values (${id}, ${userId})`;
      }
      made.push(id);
    }
    return made;
  }

  const sees = async (viewer: Viewer, poolId: string) =>
    (await database.db.$count(giftPools, and(eq(giftPools.id, poolId), canReadPool(viewer)))) === 1;

  async function answersFor(where: "family" | "friends" | null, options = { invited: true }) {
    const everything = await world();
    const ids = await pools(everything, where && everything[where], options);
    const answers: Record<string, boolean[]> = {};
    for (const [name, viewer] of Object.entries(everything.people)) {
      answers[name] = [];
      for (const id of ids) answers[name].push(await sees(viewer, id));
    }
    return answers;
  }
  const nothing = [false, false, false, false, false];

  // a wish on a private, selected, connections and link list, then something on no list
  it("shows one without a group to registered people who can read the wish", async () => {
    expect(await answersFor(null)).toEqual({
      owner: nothing,
      listed: [false, true, true, false, true],
      listedGuest: nothing,
      formerListed: nothing,
      inListedGroup: [false, true, true, false, true],
      formerMember: nothing,
      outsideAudience: [false, false, true, false, true],
      guestOfListedGroup: nothing,
      guestOfOtherGroup: nothing,
      guestElsewhere: nothing,
      stranger: nothing,
      linkHolder: [false, false, false, true, false],
      guestLinkHolder: nothing,
      connectedGuestLinkHolder: nothing,
    });
  });

  it("shows one of a group only to its members, guests included", async () => {
    expect(await answersFor("friends")).toEqual({
      owner: nothing,
      listed: [false, true, true, false, true],
      listedGuest: [false, true, true, false, true],
      formerListed: nothing,
      inListedGroup: nothing,
      formerMember: nothing,
      outsideAudience: [false, false, true, false, true],
      guestOfListedGroup: nothing,
      guestOfOtherGroup: [false, false, true, false, true],
      guestElsewhere: nothing,
      stranger: nothing,
      linkHolder: nothing,
      guestLinkHolder: nothing,
      connectedGuestLinkHolder: [false, false, true, true, true],
    });
  });

  it("shows nobody a pool that they were not invited to", async () => {
    const answers = await answersFor("friends", { invited: false });
    for (const [name, seen] of Object.entries(answers)) expect(seen, name).toEqual(nothing);
  });

  it("tells its faces and its organizer on a wish only to who is in it (US5.4, #23)", async () => {
    const everything = await world();
    const { people, friends } = everything;
    await pools(everything, friends, { invited: true });
    const wishes = await testDatabase.sql`select item_id as id, id as pool from gift_pools
      where recipient_id = ${people.owner.id} and item_id is not null`;
    const states = new PoolStates(database);
    const itemIds = wishes.map(({ id }) => id as string);
    const names: Record<string, number> = {};
    for (const [name, viewer] of Object.entries(people)) {
      const seen = [...(await states.onItems(viewer, itemIds))];
      // that it is being bought together is no secret from a reader, whose money it is, is
      expect(seen.map(([id]) => id).toSorted(), name).toEqual(itemIds.toSorted());
      const mine = seen.flatMap(([, pool]) => pool ?? []);
      for (const pool of mine) {
        expect(await sees(viewer, pool.id), name).toBe(true);
        expect(pool.faces, name).toHaveLength(3);
        expect(pool.organizer?.userId).toBe(people.outsideAudience.id);
      }
      names[name] = mine.length;
    }
    expect(names).toEqual({
      owner: 0,
      listed: 2,
      listedGuest: 2,
      formerListed: 0,
      inListedGroup: 0,
      formerMember: 0,
      outsideAudience: 1,
      guestOfListedGroup: 0,
      guestOfOtherGroup: 1,
      guestElsewhere: 0,
      stranger: 0,
      linkHolder: 0,
      guestLinkHolder: 0,
      connectedGuestLinkHolder: 2,
    });
  });

  it("hides one from whoever has left it", async () => {
    const everything = await world();
    const [, , onConnections = ""] = await pools(everything, everything.friends, { invited: true });
    expect(await sees(everything.people.listed, onConnections)).toBe(true);
    await testDatabase.sql`update pool_members set left_at = now()`;
    for (const viewer of Object.values(everything.people)) {
      expect(await sees(viewer, onConnections)).toBe(false);
    }
  });
});

describe("who can see an event (FR-001, FR-015, SC-003)", () => {
  type People = Awaited<ReturnType<typeof world>>["people"];

  /** For the list owner, organized by one of their connections, with everyone else invited or not. */
  async function event(people: People, groupId: string | null, { invited }: { invited: boolean }) {
    const id = randomUUID();
    const { owner, outsideAudience: organizer, ...others } = people;
    await testDatabase.sql`insert into events
      (id, type, title, date, organizer_id, honoree_id, group_id)
      values (${id}, 'occasion', 'E', '2030-01-01', ${organizer.id}, ${owner.id}, ${groupId})`;
    for (const { id: userId } of invited ? Object.values(others) : []) {
      await testDatabase.sql`insert into event_participants (event_id, user_id)
        values (${id}, ${userId})`;
    }
    return id;
  }

  const sees = async (viewer: Viewer, eventId: string) =>
    (await database.db.$count(events, and(eq(events.id, eventId), canReadEvent(viewer)))) === 1;

  async function whoSees(where: "family" | "friends" | null, options = { invited: true }) {
    const everything = await world();
    const id = await event(everything.people, where && everything[where], options);
    const names = [];
    for (const [name, viewer] of Object.entries(everything.people)) {
      if (await sees(viewer, id)) names.push(name);
    }
    return names.toSorted();
  }

  it("shows one without a group to everyone registered who is in it, connected or not", async () => {
    expect(await whoSees(null)).toEqual([
      "formerListed",
      "formerMember",
      "inListedGroup",
      "linkHolder",
      "listed",
      "outsideAudience",
      "owner",
      "stranger",
    ]);
  });

  it("shows one of a group only to its members, guests included", async () => {
    expect(await whoSees("friends")).toEqual([
      "connectedGuestLinkHolder",
      "guestOfOtherGroup",
      "listed",
      "listedGuest",
      "outsideAudience",
      "owner",
    ]);
    // its organizer is not in that group
    expect(await whoSees("family")).toEqual(["guestOfListedGroup", "inListedGroup", "owner"]);
  });

  it("shows one to nobody but its organizer and its person without an invitation", async () => {
    expect(await whoSees("friends", { invited: false })).toEqual(["outsideAudience", "owner"]);
    expect(await whoSees(null, { invited: false })).toEqual(["outsideAudience", "owner"]);
  });

  it("hides one from whoever is out of it", async () => {
    const everything = await world();
    const id = await event(everything.people, everything.friends, { invited: true });
    expect(await sees(everything.people.listed, id)).toBe(true);
    await testDatabase.sql`update event_participants set left_at = now()`;
    expect(await sees(everything.people.listed, id)).toBe(false);
  });
});
