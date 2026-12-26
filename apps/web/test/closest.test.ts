import type { Person } from "@present/contracts";
import { describe, expect, it } from "vite-plus/test";
import { closest } from "../src/features/home/closest.js";

const now = new Date(2026, 11, 26);
const person = (displayName: string, birthday: Person["birthday"]): Person => ({
  userId: "3f1c1f0a-6a5e-4a59-9d6e-0d8f6a1b2c3d",
  displayName,
  avatarUrl: null,
  isGuest: false,
  birthday,
  groups: [],
});
const names = ({ next, others }: ReturnType<typeof closest>) => [
  next?.displayName,
  others.map((other) => other.displayName),
];

describe("who leads the home screen", () => {
  it("is whoever has the nearest birthday, also over New Year, and the rest follow by date", () => {
    const people = [
      person("Андрій", null),
      person("Богдан", { day: 8, month: 3 }),
      person("Ірина", { day: 25, month: 12 }),
      person("Оля", { day: 3, month: 1 }),
      person("Яна", null),
    ];
    expect(names(closest(people, now))).toEqual(["Оля", ["Богдан", "Ірина", "Андрій", "Яна"]]);
  });

  it("is someone whose day is today", () => {
    const people = [person("Оля", { day: 27, month: 12 }), person("Тарас", { day: 26, month: 12 })];
    expect(names(closest(people, now))).toEqual(["Тарас", ["Оля"]]);
  });

  it("is nobody when the nearest is more than 60 days away", () => {
    expect(names(closest([person("Оля", { day: 24, month: 2 })], now))).toEqual(["Оля", []]);
    expect(names(closest([person("Оля", { day: 25, month: 2 })], now))).toEqual([
      undefined,
      ["Оля"],
    ]);
    expect(names(closest([], now))).toEqual([undefined, []]);
  });

  it("keeps the order of people whose day is the same", () => {
    const day = { day: 1, month: 1 };
    const people = [person("Андрій", day), person("Богдан", day), person("Віра", day)];
    expect(names(closest(people, now))).toEqual(["Андрій", ["Богдан", "Віра"]]);
  });
});
