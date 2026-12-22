import { sql } from "drizzle-orm";
import { boolean, check, pgTable, smallint, text, uuid } from "drizzle-orm/pg-core";
import { createdAt, timestamptz, together } from "../../database/columns.js";

export const profiles = pgTable(
  "profiles",
  {
    // the auth user id; no foreign key, because the tombstone outlives the auth user
    id: uuid().primaryKey(),
    displayName: text(),
    avatarUrl: text(),
    birthDay: smallint(),
    birthMonth: smallint(),
    locale: text({ enum: ["uk", "en"] }).notNull(),
    isGuest: boolean().notNull().default(false),
    lastSeenAt: timestamptz(),
    deletedAt: timestamptz(),
    createdAt: createdAt(),
  },
  (table) => [
    check("profiles_locale", sql`${table.locale} in ('uk', 'en')`),
    check(
      "profiles_name_present",
      sql`${table.deletedAt} is not null or ${table.displayName} is not null`,
    ),
    check(
      "profiles_tombstone",
      sql`${table.deletedAt} is null or num_nonnulls(${table.displayName}, ${table.avatarUrl}, ${table.birthDay}, ${table.birthMonth}, ${table.lastSeenAt}) = 0`,
    ),
    // without a year, 29 February is a real date (FR-016)
    check(
      "profiles_birthday_real",
      sql`${together(table.birthDay, table.birthMonth)}
        and ${table.birthMonth} between 1 and 12
        and ${table.birthDay} between 1 and case
          when ${table.birthMonth} = 2 then 29
          when ${table.birthMonth} in (4, 6, 9, 11) then 30
          else 31
        end`,
    ),
  ],
).enableRLS();
