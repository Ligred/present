import type { EventSummary } from "@present/contracts";

/** A day such as 2026-12-31. It has no time, so it is read and written as UTC everywhere. */
const asDate = (day: string) => new Date(`${day}T00:00:00Z`);

/** Today where the person is. */
export function localDay(now = new Date()): string {
  const two = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

export const daysUntil = (day: string): number =>
  Math.round((asDate(day).getTime() - asDate(localDay()).getTime()) / 86_400_000);

const format = (options: Intl.DateTimeFormatOptions) => (day: string, language: string) =>
  new Intl.DateTimeFormat(language, { ...options, timeZone: "UTC" }).format(asDate(day));

/** The year of a day, when it is not this one. */
export const otherYear = (day: string): string | undefined => {
  const year = day.slice(0, 4);
  return year === localDay().slice(0, 4) ? undefined : year;
};

/** With the year only when it is not this one. */
export const dayInWords = (day: string, language: string): string =>
  format({
    day: "numeric",
    month: "long",
    ...(otherYear(day) && { year: "numeric" }),
  })(day, language);

export const fullDay = format({ weekday: "long", day: "numeric", month: "long", year: "numeric" });
export const dayNumber = format({ day: "numeric" });
export const shortMonth = format({ month: "short" });

/** Whether a finished date field can be read: a year that is still being typed cannot. */
export const isDay = (text: string): boolean =>
  /^\d{4}-\d\d-\d\d$/.test(text) && !Number.isNaN(asDate(text).getTime());

/** Whether an event belongs with the past ones: a cancelled one too, once its day has gone. */
export const isBehind = ({ state, date }: Pick<EventSummary, "state" | "date">): boolean =>
  state === "past" || (state === "cancelled" && date < localDay());
