import { describe, expect, it } from "vite-plus/test";
import { nextBirthday } from "../src/features/groups/birthday.js";

const on = (date: string) => new Date(`${date}T12:00:00`);
const days = (month: number, day: number, today: string) =>
  nextBirthday({ month, day }, on(today)).days;

describe("days until a birthday (FR-016)", () => {
  it("counts to this year's date, or to next year's once it has passed", () => {
    expect(days(12, 25, "2026-12-22")).toBe(3);
    expect(days(12, 22, "2026-12-22")).toBe(0);
    expect(days(12, 21, "2026-12-22")).toBe(364);
  });

  it("counts 29 February as 28 February in other years", () => {
    expect(days(2, 29, "2027-02-27")).toBe(1);
    expect(days(2, 29, "2027-02-28")).toBe(0);
    expect(days(2, 29, "2028-02-28")).toBe(1);
  });

  it("is not thrown off by the change of clocks", () => {
    expect(days(4, 1, "2027-03-27")).toBe(5);
  });
});
