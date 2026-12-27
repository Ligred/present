import { z } from "zod";
import { nameSchema, webUrlSchema } from "./text.js";

const daysInMonth = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** Day and month without a year; 29 February is a real date (FR-016). */
export const birthdaySchema = z
  .strictObject({ day: z.int().min(1).max(31), month: z.int().min(1).max(12) })
  .refine(({ day, month }) => day <= (daysInMonth[month - 1] ?? 0));

export const localeSchema = z.enum(["uk", "en"]);

export const displayNameMaxLength = 80;

export const meSchema = z.strictObject({
  id: z.uuid(),
  // empty until a sign-in that carries no name is completed by the person
  displayName: z.string(),
  avatarUrl: z.url().nullable(),
  birthday: birthdaySchema.nullable(),
  locale: localeSchema,
  isGuest: z.boolean(),
});

export const updateMeSchema = z
  .strictObject({
    displayName: nameSchema(displayNameMaxLength),
    // other people's browsers load it, on a page that is itself https
    // everyone who sees the face gets the address, so no name or password may be in it
    avatarUrl: webUrlSchema.refine((url) => /^https:\/\/[^/@]+\//.test(url)).nullable(),
    birthday: birthdaySchema.nullable(),
    locale: localeSchema,
  })
  .partial()
  .refine((value) => Object.keys(value).length > 0);

export type Me = z.infer<typeof meSchema>;
export type UpdateMe = z.infer<typeof updateMeSchema>;

/** `POST /me/merge-guest`: the account calls it with the guest's own access token. */
export const mergeGuestSchema = z.object({ guestToken: z.string().min(1).max(8192) });
