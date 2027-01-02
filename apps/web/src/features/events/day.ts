import type { EventSummary } from "@present/contracts";

/** A day such as 2026-12-31. It has no time, so it is read and written as UTC everywhere. */
const asDate = (day: string) => new Date(`${day}T00:00:00Z`);

/** Today where the person is. */
export function localDay(now = new Date()): string {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

export const daysUntil = (day: string, now: Date): number =>
  Math.round((asDate(day).getTime() - asDate(localDay(now)).getTime()) / 86_400_000);

const format = (options: Intl.DateTimeFormatOptions) => (day: string, language: string) =>
  new Intl.DateTimeFormat(language, { ...options, timeZone: "UTC" }).format(asDate(day));

/** The year of a day, when it is not this one. */
export const otherYear = (day: string, now: Date): string | undefined => {
  const year = day.slice(0, 4);
  return year === localDay(now).slice(0, 4) ? undefined : year;
};

/** With the year only when it is not this one. */
export const dayInWords = (day: string, language: string, now = new Date()): string =>
  format({
    day: "numeric",
    month: "long",
    ...(otherYear(day, now) && { year: "numeric" }),
  })(day, language);

export const dayWithYear = format({ day: "numeric", month: "long", year: "numeric" });
export const fullDay = format({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
/** A month such as 2026-12 by itself: "Грудень 2026". */
export const monthInWords = (month: string, language: string): string => {
  const name = format({ month: "long" })(`${month}-01`, language);
  return `${name.charAt(0).toLocaleUpperCase(language)}${name.slice(1)} ${month.slice(0, 4)}`;
};
export const dayNumber = format({ day: "numeric" });
export const shortMonth = format({ month: "short" });

/** Whether an event belongs with the past ones: a cancelled one too, once its day has gone. */
export const isBehind = (
  { state, date }: Pick<EventSummary, "state" | "date">,
  now = new Date(),
): boolean => state === "past" || (state === "cancelled" && date < localDay(now));
