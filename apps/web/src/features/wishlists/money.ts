import { fractionDigits, priceOf, type Price } from "@present/contracts";

/**
 * A typed price in minor units: spaces are ignored, a point or a comma starts the fraction.
 * Null when nothing was typed, undefined when it is not a price.
 */
export function parsePrice(text: string, currency: string): Price | null | undefined {
  const clean = text.replace(/\s/g, "").replace(",", ".");
  return clean ? priceOf(clean, currency) : null;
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
