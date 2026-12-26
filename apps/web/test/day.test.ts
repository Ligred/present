import { describe, expect, it } from "vite-plus/test";
import {
  dayInWords,
  dayNumber,
  fullDay,
  isBehind,
  isDay,
  localDay,
  shortMonth,
} from "../src/features/events/day.js";

describe("the day of an event", () => {
  it("is the same day everywhere, in the language of the app", () => {
    expect(fullDay("2026-12-31", "uk")).toMatch(/четвер.*31 грудня 2026/);
    expect(fullDay("2026-12-31", "en")).toMatch(/Thursday.*December 31.*2026/);
    expect(dayNumber("2026-03-01", "uk")).toBe("1");
    expect(shortMonth("2026-12-01", "en")).toBe("Dec");
  });

  it("says the year only when it is not this one", () => {
    const year = localDay().slice(0, 4);
    expect(dayInWords(`${year}-06-05`, "uk")).toBe("5 червня");
    expect(dayInWords("2031-06-05", "uk")).toContain("2031");
  });

  it("takes today from the clock of the device", () => {
    expect(localDay(new Date(2027, 0, 5, 23, 59))).toBe("2027-01-05");
    expect(localDay(new Date(2027, 0, 5, 0, 0))).toBe("2027-01-05");
  });

  it("puts a cancelled event with the past ones once its day has gone", () => {
    expect(isBehind({ state: "past", date: "2020-01-01" })).toBe(true);
    expect(isBehind({ state: "cancelled", date: "2020-01-01" })).toBe(true);
    expect(isBehind({ state: "cancelled", date: localDay() })).toBe(false);
    expect(isBehind({ state: "open", date: "2020-01-01" })).toBe(false);
  });

  it("knows a day that is only half typed", () => {
    expect(isDay("2026-12-31")).toBe(true);
    for (const text of ["", "2026-12", "202-12-31", "2026-13-01"]) expect(isDay(text)).toBe(false);
  });
});
