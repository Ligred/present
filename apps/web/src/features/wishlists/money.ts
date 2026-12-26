import { maxPriceMinor, type Price } from "@present/contracts";

/** How many digits a currency has after the point: 2 for UAH, 0 for JPY. */
const fractionDigits = (currency: string) =>
  new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions()
    .maximumFractionDigits ?? 2;

/**
 * A typed price in minor units: spaces are ignored, a point or a comma starts the fraction.
 * Null when nothing was typed, undefined when it is not a price.
 */
export function parsePrice(text: string, currency: string): Price | null | undefined {
  const clean = text.replace(/\s/g, "").replace(",", ".");
  if (!clean) return null;
  const digits = fractionDigits(currency);
  const [, whole = "", fraction = ""] = /^(\d{1,10})(?:\.(\d+))?$/.exec(clean) ?? [];
  if (!whole || fraction.length > digits) return undefined;
  const minor = Number(whole + fraction.padEnd(digits, "0"));
  return minor > maxPriceMinor ? undefined : { minor, currency };
}

/** The same price as someone would type it, for a form that edits it. */
export function typedPrice(price: Price | null): string {
  if (!price) return "";
  const digits = fractionDigits(price.currency);
  const unit = 10 ** digits;
  return (price.minor / unit).toFixed(price.minor % unit ? digits : 0);
}

/** The short sign of a currency, for the label of a field: ₴, $. */
export const currencySign = (currency: string, language: string): string =>
  new Intl.NumberFormat(language, {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
  })
    .formatToParts(0)
    .find((part) => part.type === "currency")?.value ?? currency;

/** For reading: no fraction when it is zero, and the currency's short sign. */
export function formatPrice({ minor, currency }: Price, language: string): string {
  const unit = 10 ** fractionDigits(currency);
  return new Intl.NumberFormat(language, {
    style: "currency",
    currency,
    currencyDisplay: "narrowSymbol",
    ...(minor % unit === 0 && { minimumFractionDigits: 0, maximumFractionDigits: 0 }),
  }).format(minor / unit);
}
