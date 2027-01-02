import { z } from "zod";
import { groupCardSchema, personCardSchema } from "./cards.js";
import { idSchema, idsSchema, nameSchema } from "./text.js";
import { maxPriceMinor, priceSchema, titleMaxLength } from "./values.js";

const amount = z.int().min(1).max(maxPriceMinor);
const targetSchema = priceSchema.extend({ minor: amount });
const people = idsSchema(1, 99);

const start = {
  target: targetSchema,
  /** Everyone in the pool is then in this group; a guest can only be in such a pool (FR-015). */
  groupId: idSchema.nullable(),
  /** An event of the recipient that the caller is in, with the same group (US6.1). */
  eventId: idSchema.nullable().default(null),
  people,
};

/** `POST /pools`: for a wish, whose list owner is the recipient, or for something else. */
export const createPoolSchema = z.union([
  z.strictObject({ itemId: idSchema, ...start }),
  z.strictObject({ recipientId: idSchema, title: nameSchema(titleMaxLength), ...start }),
]);

const statusSchema = z.enum(["open", "bought", "cancelled"]);

/** The currency stays, because pledges are in it. */
export const updatePoolSchema = z
  .strictObject({ targetMinor: amount, status: statusSchema })
  .partial()
  .refine((value) => Object.keys(value).length > 0);

export const inviteToPoolSchema = z.strictObject({ people });

/** Null takes the pledge back and stays in the pool. */
export const putPledgeSchema = z.strictObject({ amountMinor: amount.nullable() });

export const putReceivedSchema = z.strictObject({ received: z.boolean() });

const poolFields = {
  id: z.uuid(),
  title: z.string(),
  /** Null once that account is gone. */
  recipient: personCardSchema.nullable(),
  target: targetSchema,
  /** What the people who are in it now have pledged together. */
  pledgedMinor: z.int().min(0),
  status: statusSchema,
  imageUrl: z.url().nullable(),
};

/** How many faces a pool is shown with. */
export const poolFacesShown = 3;

/** A pool among others, for someone who is in it. Nobody else learns whose faces these are (US5.4). */
export const poolSummarySchema = z.strictObject({
  ...poolFields,
  organizing: z.boolean(),
  /** Null once they left and nobody could take over (FR-008). */
  organizer: personCardSchema.nullable(),
  /** Of those who are in it now, whoever came first. */
  faces: z.array(personCardSchema).max(poolFacesShown),
  myPledgeMinor: amount.nullable(),
  /** The organizer has the caller's money. */
  received: z.boolean(),
});

const poolMemberSchema = z.strictObject({
  ...personCardSchema.shape,
  isGuest: z.boolean(),
  /** Of someone who left, only the organizer still sees it, and it is not in the total. */
  pledgeMinor: amount.nullable(),
  received: z.boolean(),
  left: z.boolean(),
});

/** `GET /pools/:id`, for someone who is in it. The recipient gets a 404 like a stranger (FR-003). */
export const poolSchema = z.strictObject({
  ...poolFields,
  /** The wish it is for; null for something that was never on a list. */
  wish: z
    .discriminatedUnion("state", [
      z.strictObject({
        state: z.literal("listed"),
        itemId: z.uuid(),
        listId: z.uuid(),
        url: z.url().nullable(),
      }),
      z.strictObject({ state: z.literal("removed") }),
    ])
    .nullable(),
  group: groupCardSchema.nullable(),
  /** The event it belongs to, for whoever can see that event. */
  event: z.strictObject({ id: z.uuid(), title: z.string() }).nullable(),
  /** Null once they left and nobody could take over (FR-008). */
  organizer: personCardSchema.nullable(),
  members: z.array(poolMemberSchema),
});

/** Someone the caller could invite to buy a wish together. */
export const poolInviteeSchema = z.strictObject({
  ...personCardSchema.shape,
  isGuest: z.boolean(),
});

export type CreatePool = z.input<typeof createPoolSchema>;
export type UpdatePool = z.infer<typeof updatePoolSchema>;
export type PoolStatus = z.infer<typeof statusSchema>;
export type PoolSummary = z.infer<typeof poolSummarySchema>;
export type Pool = z.infer<typeof poolSchema>;
export type PoolInvitee = z.infer<typeof poolInviteeSchema>;
