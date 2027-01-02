import type { TFunction } from "i18next";

const dayMs = 24 * 60 * 60 * 1000;

/** The date a birthday falls on in a year; 29 February is the 28th when there is none. */
function inYear(year: number, { month, day }: { month: number; day: number }): number {
  const date = Date.UTC(year, month - 1, day);
  return new Date(date).getUTCMonth() === month - 1 ? date : date - dayMs;
}

/** The next date of a birthday and how many days away it is (FR-016). */
export function nextBirthday(birthday: { month: number; day: number }, now: Date) {
  // calendar days compared in UTC, so a change of clocks cannot shorten one
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const thisYear = inYear(now.getFullYear(), birthday);
  const date = thisYear >= today ? thisYear : inYear(now.getFullYear() + 1, birthday);
  return { date, days: (date - today) / dayMs };
}

/** The same words for the days ahead everywhere: today, tomorrow, in 5 days. */
export const daysLeft = (t: TFunction, days: number): string =>
  days < 2 ? t(days ? "days.tomorrow" : "days.today") : t("days.in", { count: days });
