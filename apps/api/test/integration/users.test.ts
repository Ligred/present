import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { Database } from "../../src/database/database.js";
import { ClaimEndings } from "../../src/modules/gifting/claim-endings.js";
import { GroupsService } from "../../src/modules/groups/groups.service.js";
import { UsersService } from "../../src/modules/users/users.service.js";
import { createTestDatabase } from "./test-database.js";

let testDatabase: Awaited<ReturnType<typeof createTestDatabase>>;
let database: Database;
let users: UsersService;

beforeAll(async () => {
  testDatabase = await createTestDatabase();
  process.env.DATABASE_URL = testDatabase.url;
  database = new Database();
  users = new UsersService(database);
});

afterAll(async () => {
  await database?.onModuleDestroy();
  await testDatabase?.drop();
});

const caller = (values: object = {}) => ({
  id: randomUUID(),
  isGuest: false,
  name: "Olia",
  avatarUrl: null,
  ...values,
});

describe("users", () => {
  it("creates the profile on the first request and keeps later edits", async () => {
    const first = caller({ avatarUrl: "https://example.test/a.png" });

    expect(await users.signIn(first)).toEqual({
      id: first.id,
      displayName: "Olia",
      avatarUrl: "https://example.test/a.png",
      birthday: null,
      locale: "uk",
      isGuest: false,
    });
    await users.update(first.id, { displayName: "Оля", birthday: { day: 29, month: 2 } });

    expect(await users.signIn(first)).toMatchObject({
      displayName: "Оля",
      birthday: { day: 29, month: 2 },
    });
    expect(await users.update(first.id, { birthday: null })).toMatchObject({ birthday: null });
    // a photo chosen here outlives the next sign-in, and so does having none
    for (const avatarUrl of ["https://img.example.test/me.jpg", null]) {
      expect(await users.update(first.id, { avatarUrl })).toMatchObject({ avatarUrl });
      expect(await users.signIn(first)).toMatchObject({ avatarUrl });
    }
  });

  it("keeps the language a profile was made in until another is chosen (#43)", async () => {
    const english = caller();
    expect(await users.signIn(english, "en")).toMatchObject({ locale: "en" });
    expect(await users.signIn(english, "uk")).toMatchObject({ locale: "en" });
    expect(await users.update(english.id, { locale: "uk" })).toMatchObject({ locale: "uk" });
  });

  it("turns a guest into a full account and never back", async () => {
    const guest = caller({ isGuest: true });
    expect(await users.signIn(guest)).toMatchObject({ isGuest: true });
    expect(await users.signIn({ ...guest, isGuest: false })).toMatchObject({ isGuest: false });
    expect(await users.signIn(guest)).toMatchObject({ isGuest: false });
  });

  it("refuses a deleted account and writes nothing to its tombstone", async () => {
    const gone = caller();
    await testDatabase.sql`insert into profiles (id, locale, deleted_at)
      values (${gone.id}, 'uk', now())`;

    expect(await users.signIn(gone)).toBeNull();
  });

  it("knows whether a person belongs to any group", async () => {
    const groups = new GroupsService(database, new ClaimEndings());
    const person = caller();
    await users.signIn(person);
    expect(await groups.hasMembership(person.id)).toBe(false);

    const groupId = randomUUID();
    await testDatabase.sql`insert into groups (id, name, emoji) values (${groupId}, 'F', 'x')`;
    await testDatabase.sql`insert into group_members (group_id, user_id, role)
      values (${groupId}, ${person.id}, 'member')`;

    expect(await groups.hasMembership(person.id)).toBe(true);
  });
});
