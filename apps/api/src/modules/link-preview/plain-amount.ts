/** One separator: before a fraction, unless it could as well stand between thousands. */
function withOne(text: string): string | undefined {
  const [, whole = "", fraction = ""] = /^(\d+)[.,](\d+)$/.exec(text) ?? [];
  const unclear = /^[1-9]\d{0,2}$/.test(whole) && fraction.length === 3;
  // some write 1299.0000
  return whole && !unclear ? `${whole}.${fraction.replace(/0+$/, "") || "0"}` : undefined;
}

/** Thousands between the same separators, and perhaps a fraction after the other one. */
function withSeveral(text: string): string | undefined {
  const [, whole, , fraction = "0"] =
    /^(\d{1,3}([.,])\d{3}(?:\2\d{3})*)(?:(?!\2)[.,](\d{1,2}))?$/.exec(text) ?? [];
  return whole && `${whole.replace(/[.,]/g, "")}.${fraction}`;
}

/**
 * The amount in a price that somebody wrote, with a point before the fraction and nothing
 * between thousands. `1,299` can mean either, and a wrong price is worse than none.
 */
export function plainAmount(text: string): string | undefined {
  const numbers = text.slice(0, 40).match(/\d(?:[\d\s.,'’]*\d)?/g) ?? [];
  const only = numbers.length === 1 ? numbers[0]?.replace(/[\s'’]/g, "") : undefined;
  if (!only || /^\d+$/.test(only)) return only;
  return only.match(/[.,]/g)?.length === 1 ? withOne(only) : withSeveral(only);
}
