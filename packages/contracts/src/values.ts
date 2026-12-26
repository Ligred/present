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

/** How many digits a currency has after the point: 2 for UAH, 0 for JPY. */
export const fractionDigits = (currency: string): number =>
  new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
    .maximumFractionDigits ?? 2;

/** An amount such as `1299.50` in minor units; undefined when it is no price in this currency. */
export function priceOf(amount: string, currency: string): z.infer<typeof priceSchema> | undefined {
  const [, whole = "", fraction = ""] = /^(\d{1,10})(?:\.(\d+))?$/.exec(amount) ?? [];
  if (!whole || !currencies.has(currency)) return undefined;
  const digits = fractionDigits(currency);
  if (fraction.length > digits) return undefined;
  const minor = Number(whole + fraction.padEnd(digits, "0"));
  return minor > maxPriceMinor ? undefined : { minor, currency };
}
