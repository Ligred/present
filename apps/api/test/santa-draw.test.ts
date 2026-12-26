import { describe, expect, it } from "vite-plus/test";
import { drawPairs, type Pair } from "../src/modules/events/santa-draw.js";

/** Repeatable chance, so a failure can be run again. */
function chance(seed: number) {
  let state = seed;
  return (below: number) => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return Math.floor((((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32) * below);
  };
}

const named = (count: number) => Array.from({ length: count }, (_, index) => `p${index}`);
const pair = (giverId: string, receiverId: string): Pair => ({ giverId, receiverId });
const both = (one: string, other: string) => [pair(one, other), pair(other, one)];

/** Every possible draw, found the slow way. */
function allDraws(people: string[], exclusions: Pair[]): Pair[][] {
  const fits = (giver: string, receiver: string) =>
    giver !== receiver &&
    !exclusions.some((each) => each.giverId === giver && each.receiverId === receiver);
  const from = (index: number, free: string[]): Pair[][] => {
    const giver = people[index];
    if (giver === undefined) return [[]];
    return free
      .filter((receiver) => fits(giver, receiver))
      .flatMap((receiver) =>
        from(
          index + 1,
          free.filter((other) => other !== receiver),
        ).map((rest) => [pair(giver, receiver), ...rest]),
      );
  };
  return from(0, people);
}

const receiverIn = (draw: Pair[], giver: string) =>
  draw.find((each) => each.giverId === giver)?.receiverId;

function expectFair(people: string[], exclusions: Pair[], pairs: Pair[]) {
  expect(pairs.map((each) => each.giverId).toSorted()).toEqual(people.toSorted());
  expect(pairs.map((each) => each.receiverId).toSorted()).toEqual(people.toSorted());
  const refused = new Set(exclusions.map((each) => `${each.giverId} ${each.receiverId}`));
  const wrong = pairs.filter(
    (each) => each.giverId === each.receiverId || refused.has(`${each.giverId} ${each.receiverId}`),
  );
  expect(wrong).toEqual([]);
}

function randomGroup(pick: (below: number) => number, most: number) {
  const people = named(3 + pick(most - 2));
  const density = pick(60);
  const exclusions = people.flatMap((giver) =>
    people.filter((other) => other !== giver && pick(100) < density).map((to) => pair(giver, to)),
  );
  return { people, exclusions };
}

describe("santa draw", () => {
  it("answers 1,000 random small groups as trying every draw does", () => {
    const pick = chance(1);
    const seen = { pairs: 0, IMPOSSIBLE: 0, PREDICTABLE: 0, TOO_FEW: 0 };
    for (let round = 0; round < 1000; round += 1) {
      const { people, exclusions } = randomGroup(pick, 6);
      const possible = allDraws(people, exclusions);
      const result = drawPairs(people, exclusions, pick);
      if ("pairs" in result) {
        expectFair(people, exclusions, result.pairs);
        seen.pairs += 1;
      } else seen[result.problem] += 1;
      const forced = people.some(
        (giver) => new Set(possible.map((draw) => receiverIn(draw, giver))).size === 1,
      );
      const expected = possible.length === 0 ? "IMPOSSIBLE" : forced ? "PREDICTABLE" : undefined;
      expect("problem" in result ? result.problem : undefined).toBe(expected);
    }
    // the groups were hard enough to try every answer
    expect(Math.min(seen.pairs, seen.IMPOSSIBLE, seen.PREDICTABLE)).toBeGreaterThan(50);
  });

  it("is fair in 1,000 random groups of up to 40 people", () => {
    const pick = chance(2);
    for (let round = 0; round < 1000; round += 1) {
      const { people, exclusions } = randomGroup(pick, 40);
      const result = drawPairs(people, exclusions, pick);
      if ("pairs" in result) expectFair(people, exclusions, result.pairs);
    }
  }, 20_000);

  it("finds the few draws that exclusions leave in a full group", () => {
    // each of a hundred people can give to the next one or the one after
    const people = named(100);
    const exclusions = people.flatMap((giver, index) =>
      people
        .filter((other, place) => other !== giver && ![1, 2].includes((place - index + 100) % 100))
        .map((other) => pair(giver, other)),
    );
    const result = drawPairs(people, exclusions);
    expectFair(people, exclusions, "pairs" in result ? result.pairs : []);
  });

  it("makes every possible draw equally likely", () => {
    const people = named(4);
    const pick = chance(3);
    const counts = new Map<string, number>();
    for (let round = 0; round < 9000; round += 1) {
      const result = drawPairs(people, [], pick);
      const key = "pairs" in result ? result.pairs.map((each) => each.receiverId).join() : "none";
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(counts.size).toBe(9);
    for (const count of counts.values()) expect(Math.abs(count - 1000)).toBeLessThan(150);
  });

  it("needs three people", () => {
    expect(drawPairs([], [])).toEqual({ problem: "TOO_FEW" });
    expect(drawPairs(named(2), [])).toEqual({ problem: "TOO_FEW" });
    expect(drawPairs(named(3), [])).toHaveProperty("pairs");
  });

  it("says when exclusions leave no draw", () => {
    const people = named(3);
    expect(drawPairs(people, both("p0", "p1"))).toEqual({ problem: "IMPOSSIBLE" });
    expect(drawPairs(people, [pair("p0", "p1"), pair("p0", "p2")])).toEqual({
      problem: "IMPOSSIBLE",
    });
  });

  it("refuses a draw that the organizer could work out", () => {
    // of the two rounds that three people have, one is left
    expect(drawPairs(named(3), [pair("p0", "p1")])).toEqual({ problem: "PREDICTABLE" });
    // one person has one choice, whatever the others get
    const onlyLast = [pair("p0", "p1"), pair("p0", "p2"), pair("p0", "p3")];
    expect(drawPairs(named(5), onlyLast)).toEqual({ problem: "PREDICTABLE" });
  });

  it("lets two couples of four play", () => {
    const exclusions = [...both("p0", "p1"), ...both("p2", "p3")];
    const result = drawPairs(named(4), exclusions);
    expectFair(named(4), exclusions, "pairs" in result ? result.pairs : []);
  });

  it("ignores exclusions of people who do not take part", () => {
    expect(drawPairs(named(3), both("p0", "someone else"))).toHaveProperty("pairs");
  });
});
