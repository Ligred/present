interface Amounts {
  wanted: number;
  /** What the person has claimed already. */
  own: number;
  /** What everyone else has claimed. */
  others: number;
  /** How many the owner asks for; none once the item is off the list. */
  offered: number;
}

/**
 * Whether a claim of this size fits (US4.2). Keeping or lowering one's own always does, also
 * after the owner asked for fewer (FR-023) or took the item off the list (US4.4).
 */
export const fits = ({ wanted, own, others, offered }: Amounts): boolean =>
  wanted <= own || others + wanted <= offered;

export const leftOf = (offered: number, claimed: number): number => Math.max(0, offered - claimed);

/** More is claimed than the owner now asks for; only the claimers are told (FR-023). */
export const isOverbooked = (offered: number, claimed: number): boolean => claimed > offered;
