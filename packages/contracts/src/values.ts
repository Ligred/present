import { z } from "zod";

export const maxQuantity = 999;
export const titleMaxLength = 120;
// what a Postgres integer holds
export const maxPriceMinor = 2_147_483_647;

const currencies = new Set(Intl.supportedValuesOf("currency"));

/** Minor units with an ISO 4217 code (FR-020). */
export const priceSchema = z.strictObject({
  minor: z.int().min(0).max(maxPriceMinor),
  currency: z.string().refine((code) => currencies.has(code)),
});
