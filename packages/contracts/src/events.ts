import { z } from "zod";
import { groupCardSchema, personCardSchema } from "./cards.js";
import { poolSummarySchema } from "./pools.js";
import { idSchema, idsSchema, nameSchema } from "./text.js";
import { priceSchema, titleMaxLength } from "./values.js";
import { wishlistSummarySchema } from "./wishlists.js";

/** The organizer included, as many as a group can have. */
export const eventPeopleLimit = 100;
/** Both ways of every pair in ten families of ten; more would not fit into a request. */
const exclusionLimit = 900;

/** A day without a time: whose day it is depends on where people are. The year 0 never was. */
const daySchema = z.iso.date().refine((day) => !day.startsWith("0000"));

const texts = {
  title: nameSchema(titleMaxLength),
  date: daySchema,
  /** How much to spend; a hint, nothing is counted against it. */
  budget: priceSchema.nullable(),
};

const start = {
  ...texts,
  /** Everyone in the event is then in this group; a guest can only be in such an event (FR-015). */
  groupId: idSchema.nullable(),
  /** Whom the organizer invites; the organizer takes part already. */
  people: idsSchema(0, eventPeopleLimit - 1),
};

/** `POST /events`. What it is and whom it is for stay as they are; the rest can change. */
export const createEventSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("occasion"),
    ...start,
    /** The person it is for, who is never invited: they see it, but not what is given. */
    honoreeId: idSchema.nullable(),
  }),
  z.strictObject({ type: z.literal("secret_santa"), ...start }),
]);

export const updateEventSchema = z
  .strictObject(texts)
  .partial()
  .refine((value) => Object.keys(value).length > 0);

export const inviteToEventSchema = z.strictObject({ people: idsSchema(1, eventPeopleLimit - 1) });

export const putAnswerSchema = z.strictObject({ answer: z.enum(["yes", "no"]) });

const exclusionSchema = z.strictObject({ giverId: z.uuid(), receiverId: z.uuid() });

/** `PUT /events/:id/exclusions`: all of them. Who shall not give to whom. */
export const putExclusionsSchema = z.strictObject({
  exclusions: z
    .array(z.strictObject({ giverId: idSchema, receiverId: idSchema }))
    .max(exclusionLimit)
    .refine((pairs) => pairs.every(({ giverId, receiverId }) => giverId !== receiverId)),
});

/** `again` says that pairs which still hold may be replaced, so sending it twice does not. */
export const drawSchema = z.strictObject({ again: z.boolean() });

const answerSchema = z.enum(["invited", "yes", "no"]);

const eventFields = {
  id: z.uuid(),
  type: z.enum(["occasion", "secret_santa"]),
  title: z.string(),
  date: daySchema,
  /** Past and cancelled events can only be read. */
  state: z.enum(["open", "past", "cancelled"]),
  group: groupCardSchema.nullable(),
  honoree: personCardSchema.nullable(),
  /** Never told to the person the event is for, unless they organize it. */
  budget: priceSchema.nullable(),
  organizing: z.boolean(),
  /** The caller's own answer; null for the person it is for. */
  answer: answerSchema.nullable(),
};

const santaFields = {
  /** When the pairs were drawn last; null before. */
  drawnAt: z.iso.datetime().nullable(),
  /** Who takes part, or who is excluded, is not what it was then. */
  needsRedraw: z.boolean(),
};

/** An event among others, for someone who is in it. */
export const eventSummarySchema = z.strictObject({
  ...eventFields,
  /** How many are invited and have not declined. */
  peopleCount: z.int().min(0),
  santa: z.strictObject(santaFields).nullable(),
});

const participantSchema = z.strictObject({
  ...personCardSchema.shape,
  isGuest: z.boolean(),
  answer: answerSchema,
});

/** `GET /events/:id`. Nobody is told here who gives to whom (US6.3). */
export const eventSchema = z.strictObject({
  ...eventFields,
  /** Null once their account is gone. */
  organizer: personCardSchema.nullable(),
  participants: z.array(participantSchema),
  santa: z
    .strictObject({
      ...santaFields,
      /** Only for the organizer. */
      exclusions: z.array(exclusionSchema).nullable(),
    })
    .nullable(),
  /** The caller's pools in it. Null for the person it is for, whatever there is (FR-003). */
  pools: z.array(poolSummarySchema).nullable(),
});

/** `GET /events/:id/my-giftee`: whom the caller gives to, or null while there is nobody. */
export const gifteeSchema = z.strictObject({
  giftee: personCardSchema.nullable(),
  /** Their lists that the caller can read anyway (US6.5). */
  lists: z.array(wishlistSummarySchema),
});

export type CreateEvent = z.infer<typeof createEventSchema>;
export type UpdateEvent = z.infer<typeof updateEventSchema>;
export type Exclusion = z.infer<typeof exclusionSchema>;
export type EventSummary = z.infer<typeof eventSummarySchema>;
export type EventDetails = z.infer<typeof eventSchema>;
export type Giftee = z.infer<typeof gifteeSchema>;
