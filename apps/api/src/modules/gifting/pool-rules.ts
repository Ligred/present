interface Share {
  pledgeMinor: number | null;
  leftAt: Date | null;
}

/** What the people who are still in it give together (US5.2). */
export const pledged = (shares: Share[]): number =>
  shares.reduce((sum, { pledgeMinor, leftAt }) => sum + (leftAt ? 0 : (pledgeMinor ?? 0)), 0);
