import { z } from "zod";
import { personCardSchema } from "./cards.js";
import { maxQuantity, priceSchema } from "./values.js";

const claimFields = {
  quantity: z.int().min(1).max(maxQuantity),
  /** Off unless the giver chooses it; only people they share a group with see the name. */
  showName: z.boolean(),
  status: z.enum(["reserved", "bought"]),
};

/** `PUT /items/:id/claim`: the whole claim, new or changed. */
export const putClaimSchema = z.strictObject(claimFields);

/** The caller's own claim; `overbooked` when the owner now wants fewer than are taken (FR-023). */
export const claimSchema = z.strictObject({ ...claimFields, overbooked: z.boolean() });

const giftFields = { itemId: z.uuid(), title: z.string(), claim: claimSchema };

/** One line of "My gifts" (US4.3). What is left of the wish depends on where it is now. */
export const giftSchema = z.discriminatedUnion("state", [
  z.strictObject({
    state: z.literal("listed"),
    ...giftFields,
    wanted: z.int(),
    /** How many are still free, so the giver knows whether they can take more. */
    left: z.int().min(0),
    url: z.url().nullable(),
    imageUrl: z.url().nullable(),
    price: priceSchema.nullable(),
    list: z.strictObject({ id: z.uuid(), title: z.string() }),
    owner: personCardSchema,
  }),
  // no longer on the list (US4.4); the owner is named while still a connection
  z.strictObject({
    state: z.literal("removed"),
    ...giftFields,
    owner: personCardSchema.nullable(),
  }),
  // bought, and the list has closed for the giver since (FR-005)
  z.strictObject({ state: z.literal("closed"), ...giftFields }),
]);

export type PutClaim = z.infer<typeof putClaimSchema>;
export type Claim = z.infer<typeof claimSchema>;
export type Gift = z.infer<typeof giftSchema>;
