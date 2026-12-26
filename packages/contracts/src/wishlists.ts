import { z } from "zod";
import { cardFields, groupCardSchema, personCardSchema } from "./cards.js";
import { claimSchema } from "./gifting.js";
import { poolSummarySchema } from "./pools.js";
import { idSchema, idsSchema, nameSchema, noteSchema, webUrlSchema } from "./text.js";
import { maxQuantity, priceSchema, titleMaxLength } from "./values.js";

export const noteMaxLength = 1000;

/** Who can read a list (US3). Only "selected" names people and groups. */
const audienceSchema = z.discriminatedUnion("visibility", [
  z.strictObject({ visibility: z.literal("private") }),
  z
    .strictObject({
      visibility: z.literal("selected"),
      people: idsSchema(0, 1000),
      groups: idsSchema(0, 100),
    })
    .refine(({ people, groups }) => people.length + groups.length > 0),
  z.strictObject({ visibility: z.literal("connections") }),
  z.strictObject({ visibility: z.literal("link") }),
]);

const listInput = {
  title: nameSchema(titleMaxLength),
  description: noteSchema(noteMaxLength),
  audience: audienceSchema,
};

export const createWishlistSchema = z.strictObject({
  ...listInput,
  description: listInput.description.optional(),
});

const notEmpty = (value: object) => Object.keys(value).length > 0;

export const updateWishlistSchema = z.strictObject(listInput).partial().refine(notEmpty);

const itemInput = z.strictObject({
  title: nameSchema(titleMaxLength),
  url: webUrlSchema.nullable(),
  imageUrl: webUrlSchema.nullable(),
  price: priceSchema.nullable(),
  note: noteSchema(noteMaxLength),
  // 1 is wanted most
  priority: z.int().min(1).max(3).nullable(),
  quantity: z.int().min(1).max(maxQuantity),
});

export const createItemSchema = itemInput.partial().required({ title: true });

/** `wishlistId` moves the item to another list of the same owner. */
export const updateItemSchema = itemInput
  .extend({ wishlistId: idSchema })
  .partial()
  .refine(notEmpty);

/** Every item of the list, in the wanted order. */
export const itemOrderSchema = z.strictObject({ itemIds: z.array(idSchema).max(200) });

export const shareTokenSchema = z.strictObject({ token: z.string().min(1).max(200) });

/** The audience as its owner sees it: only who it reaches today. */
const namedAudienceSchema = z.discriminatedUnion("visibility", [
  z.strictObject({ visibility: z.literal("private") }),
  z.strictObject({
    visibility: z.literal("selected"),
    people: z.array(personCardSchema),
    groups: z.array(groupCardSchema),
  }),
  z.strictObject({ visibility: z.literal("connections") }),
  z.strictObject({ visibility: z.literal("link") }),
]);

/** The audience as a reader sees it: only the groups they are in are named (US3.3). */
const readerAudienceSchema = z.discriminatedUnion("visibility", [
  z.strictObject({
    visibility: z.literal("selected"),
    groups: z.array(groupCardSchema),
    /** Whether anyone else was chosen. */
    others: z.boolean(),
  }),
  z.strictObject({ visibility: z.literal("connections") }),
  z.strictObject({ visibility: z.literal("link") }),
]);

export const itemSchema = z.strictObject({
  id: z.uuid(),
  title: z.string(),
  url: z.url().nullable(),
  imageUrl: z.url().nullable(),
  price: priceSchema.nullable(),
  note: z.string().nullable(),
  priority: z.int().nullable(),
  quantity: z.int(),
});

/**
 * An item as a reader sees it: how many are still free, their own claim, and the givers who
 * chose to show their name to people they share a group with (US4).
 */
const readerItemSchema = itemSchema.extend({
  left: z.int().min(0),
  mine: claimSchema.nullable(),
  givers: z.array(personCardSchema),
  /** Bought together: whoever is not in it learns that and nothing more (US5.4). */
  pool: z.strictObject({ mine: poolSummarySchema.nullable() }).nullable(),
});

const listFields = { title: z.string(), description: z.string().nullable() };

/** What an owner gets. It has no place for claims or pledges, so none can leak (FR-002). */
const ownWishlistSchema = z.strictObject({
  role: z.literal("owner"),
  id: z.uuid(),
  ...listFields,
  items: z.array(itemSchema),
  audience: namedAudienceSchema,
});

const readerWishlistSchema = z.strictObject({
  role: z.literal("reader"),
  id: z.uuid(),
  ...listFields,
  items: z.array(readerItemSchema),
  audience: readerAudienceSchema,
  owner: personCardSchema,
});

/** A signed-out reader of a link, who never gets gifting state (FR-004). */
const visitorWishlistSchema = z.strictObject({
  role: z.literal("visitor"),
  ...listFields,
  items: z.array(itemSchema),
  owner: z.strictObject(cardFields),
});

export const wishlistSchema = z.discriminatedUnion("role", [
  ownWishlistSchema,
  readerWishlistSchema,
]);

export const sharedWishlistSchema = z.discriminatedUnion("role", [
  ownWishlistSchema,
  readerWishlistSchema,
  visitorWishlistSchema,
]);

/** A list in someone's overview; `covers` are the first pictures in it. */
export const wishlistSummarySchema = z.strictObject({
  id: z.uuid(),
  title: z.string(),
  itemCount: z.int(),
  covers: z.array(z.url()),
});

export const ownWishlistSummarySchema = wishlistSummarySchema.extend({
  audience: namedAudienceSchema,
});

export type Price = z.infer<typeof priceSchema>;
export type Audience = z.infer<typeof audienceSchema>;
export type NamedAudience = z.infer<typeof namedAudienceSchema>;
export type CreateWishlist = z.infer<typeof createWishlistSchema>;
export type UpdateWishlist = z.infer<typeof updateWishlistSchema>;
export type CreateItem = z.infer<typeof createItemSchema>;
export type UpdateItem = z.infer<typeof updateItemSchema>;
export type Item = z.infer<typeof itemSchema>;
export type ReaderItem = z.infer<typeof readerItemSchema>;
export type ReaderAudience = z.infer<typeof readerAudienceSchema>;
export type OwnWishlist = z.infer<typeof ownWishlistSchema>;
export type ReaderWishlist = z.infer<typeof readerWishlistSchema>;
export type VisitorWishlist = z.infer<typeof visitorWishlistSchema>;
export type Wishlist = z.infer<typeof wishlistSchema>;
export type SharedWishlist = z.infer<typeof sharedWishlistSchema>;
export type WishlistSummary = z.infer<typeof wishlistSummarySchema>;
export type OwnWishlistSummary = z.infer<typeof ownWishlistSummarySchema>;
export type ShareToken = z.infer<typeof shareTokenSchema>;
