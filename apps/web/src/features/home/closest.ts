import type { Person } from "@present/contracts";
import { nextBirthday } from "../groups/birthday.js";

/** How many days ahead something is soon: time enough to find a gift. */
export const soonDays = 60;

const daysTo = ({ birthday }: Person, now: Date) =>
  birthday ? nextBirthday(birthday, now).days : Infinity;

/**
 * Whose birthday comes next, when it is soon, and everyone else: the nearest birthday first,
 * then people who gave none, in the order they came in.
 */
export function closest(people: Person[], now = new Date()): { next?: Person; others: Person[] } {
  const [first, ...rest] = people.toSorted((a, b) => {
    const [one, two] = [daysTo(a, now), daysTo(b, now)];
    // two people without a date are equal, and infinity minus itself is not a number
    return one === two ? 0 : one - two;
  });
  if (!first) return { others: [] };
  return daysTo(first, now) <= soonDays
    ? { next: first, others: rest }
    : { others: [first, ...rest] };
}
