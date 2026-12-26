/** One separator: before a fraction, unless it could as well stand between thousands. */
function withOne(text: string): string | undefined {
  const [, whole = "", fraction = ""] = /^(\d+)[.,](\d+)$/.exec(text) ?? [];
  const unclear = /^[1-9]\d{0,2}$/.test(whole) && fraction.length === 3;
  // some write 1299.0000
  return whole && !unclear ? withFraction(whole, fraction) : undefined;
}

/** Zeros at the end say nothing, and a currency such as the yen has no fraction at all. */
function withFraction(whole: string, fraction: string): string {
  const digits = fraction.replace(/0+$/, "");
  return digits ? `${whole}.${digits}` : whole;
}

/** Thousands between the same separators, and perhaps a fraction after the other one. */
function withSeveral(text: string): string | undefined {
  const [, whole, , fraction = ""] =
    /^(\d{1,3}([.,])\d{3}(?:\2\d{3})*)(?:(?!\2)[.,](\d{1,2}))?$/.exec(text) ?? [];
  return whole && withFraction(whole.replace(/[.,]/g, ""), fraction);
}

/** Longer than this it is a story and not a price. */
const maxLength = 100;
/** Something taken off a price: below nothing, or in percent. */
const isNoAmount = /(^|\s)[-−]\p{Sc}?\d|\d\s*%/u;

/**
 * The amount in a price that somebody wrote, with a point before the fraction and nothing
 * between thousands. `1,299` can mean either, and a wrong price is worse than none.
 */
export function plainAmount(text: string): string | undefined {
  if (text.length > maxLength || isNoAmount.test(text)) return undefined;
  const numbers = text.match(/\d(?:[\d\s.,'’]*\d)?/g) ?? [];
  const only = numbers.length === 1 ? numbers[0]?.replace(/[\s'’]/g, "") : undefined;
  if (!only || /^\d+$/.test(only)) return only;
  return only.match(/[.,]/g)?.length === 1 ? withOne(only) : withSeveral(only);
}
