import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vite-plus/test";
import { drawPairs, type Pair } from "../src/modules/events/santa-draw.js";

// US6.2 and US6.4 against a count of every possible draw that takes nothing from the code.

/** Repeatable chance, so a failure can be run again. */
function chance(seed: number) {
  let state = seed;
  return (below: number) => {
    // three shifts, by whole numbers only
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return Math.floor(((state >>> 0) / 2 ** 32) * below);
  };
}

const named = (count: number) => Array.from({ length: count }, (_, index) => `p${index}`);
/** `may[giver][receiver]` as exclusions of people p0, p1 and so on. */
const excludedBy = (may: boolean[][]): Pair[] =>
  may.flatMap((row, giver) =>
    row.flatMap((allowed, receiver) =>
      allowed || giver === receiver ? [] : [{ giverId: `p${giver}`, receiverId: `p${receiver}` }],
    ),
  );
const table = (size: number, rule: (giver: number, receiver: number) => boolean) =>
  Array.from({ length: size }, (_, giver) =>
    Array.from({ length: size }, (__, receiver) => giver !== receiver && rule(giver, receiver)),
  );

/** In how many ways the givers of `rest`, with `row` before them, take what is not taken yet. */
const waysOn = (row: boolean[], taken: number, rest: Float64Array) =>
  row.reduce((ways, allowed, to) => {
    const free = allowed && !(taken & (1 << to));
    return free ? ways + (rest[taken | (1 << to)] ?? 0) : ways;
  }, 0);

/** For each giver, in how many ways they and all after them take what each set leaves. */
function endings(may: boolean[][]) {
  const nobody = new Float64Array(2 ** may.length);
  nobody[nobody.length - 1] = 1;
  return may.reduceRight(
    (rows, row) => {
      const [rest = nobody] = rows;
      return [rest.map((_, taken) => waysOn(row, taken, rest)), ...rows];
    },
    [nobody],
  );
}

/** In how many draws each giver gives to each receiver, by adding givers to sets of receivers. */
function count(may: boolean[][]) {
  const after = endings(may);
  // who comes before a giver, looked at from the other end, comes after them
  const before = endings(may.toReversed()).toReversed();
  const through = may.map((row, giver) =>
    row.map((allowed, to) => {
      const earlier = before[giver];
      const later = after[giver + 1];
      if (!allowed || !earlier || !later) return 0;
      const last = later.length - 1;
      return later.reduce((sum, ways, taken) => {
        const withThem = taken & (1 << to);
        // what is left for those before is what neither this giver nor the later ones take
        return withThem ? sum + ways * (earlier[last - (taken ^ withThem)] ?? 0) : sum;
      }, 0);
    }),
  );
  return { total: after[0]?.[0] ?? 0, through };
}

function fair(people: string[], exclusions: Pair[], pairs: Pair[]) {
  expect(pairs.map((pair) => pair.giverId).toSorted()).toEqual(people.toSorted());
  expect(pairs.map((pair) => pair.receiverId).toSorted()).toEqual(people.toSorted());
  const refused = new Set(exclusions.map((pair) => `${pair.giverId}>${pair.receiverId}`));
  for (const { giverId, receiverId } of pairs) {
    expect(giverId).not.toBe(receiverId);
    expect(refused.has(`${giverId}>${receiverId}`)).toBe(false);
  }
}

/** Who got whom, in one word. */
const inOneWord = (result: ReturnType<typeof drawPairs>) =>
  "pairs" in result ? result.pairs.map((pair) => pair.receiverId).join() : "none";

/** How often each draw came up. */
function tally(size: number, exclusions: Pair[], rounds: number, pick?: (below: number) => number) {
  const seen = new Map<string, number>();
  for (let round = 0; round < rounds; round += 1) {
    const key = inOneWord(drawPairs(named(size), exclusions, pick));
    seen.set(key, (seen.get(key) ?? 0) + 1);
  }
  return seen;
}

/** How often each giver gave to each receiver. */
function givenIn(seen: Map<string, number>, size: number) {
  const found = Array.from({ length: size }, () => named(size).map(() => 0));
  for (const [draw, times] of seen) {
    for (const [giver, receiver] of draw.split(",").entries()) {
      const to = Number(receiver.slice(1));
      found[giver]?.splice(to, 1, (found[giver][to] ?? 0) + times);
    }
  }
  return found;
}

describe("santa draw, compared with every possible one", () => {
  it("is refused exactly when nobody could draw, or when someone has one choice", () => {
    const pick = chance(20261226);
    const seen: Record<string, number> = {};
    for (let round = 0; round < 1500; round += 1) {
      const size = 3 + pick(7);
      // from very few choices, where the hard cases are, to nearly all
      const density = 20 + pick(70);
      const may = table(size, () => pick(100) < density);
      const { total, through } = count(may);
      const forced = through.some((row) => row.some((ways) => ways === total));
      const expected = total === 0 ? "IMPOSSIBLE" : forced ? "PREDICTABLE" : "pairs";
      const exclusions = excludedBy(may);
      const result = drawPairs(named(size), exclusions, pick);
      const said = "problem" in result ? result.problem : "pairs";
      expect(said, JSON.stringify(may)).toBe(expected);
      if ("pairs" in result) fair(named(size), exclusions, result.pairs);
      seen[said] = (seen[said] ?? 0) + 1;
    }
    for (const said of ["IMPOSSIBLE", "PREDICTABLE", "pairs"]) {
      expect(seen[said] ?? 0, said).toBeGreaterThan(150);
    }
  });

  /** How far the counts are from equal, as the sum that has a chi-square distribution. */
  function distance(counts: number[], expected: number[]) {
    return counts.reduce(
      (sum, found, index) => sum + (found - (expected[index] ?? 0)) ** 2 / (expected[index] ?? 1),
      0,
    );
  }

  it("each of the 44 draws of five people is as likely as any other", () => {
    const rounds = 22_000;
    const seen = tally(5, [], rounds);
    expect(seen.size).toBe(44);
    const equal = Array.from({ length: 44 }, () => rounds / 44);
    // 43 degrees of freedom: more than 100 comes once in a million runs
    expect(distance([...seen.values()], equal)).toBeLessThan(100);
  });

  it("three families of four give to each other as every possible draw would have them", () => {
    const family = (index: number) => Math.floor(index / 4);
    const may = table(12, (giver, receiver) => family(giver) !== family(receiver));
    const { total, through } = count(may);
    const rounds = 6000;
    const seen = tally(12, excludedBy(may), rounds, chance(77));
    expect(seen.has("none")).toBe(false);
    const found = givenIn(seen, 12);
    for (const [giver, row] of found.entries()) {
      for (const [receiver, times] of row.entries()) {
        const share = (through[giver]?.[receiver] ?? 0) / total;
        // six standard deviations
        expect(Math.abs(times / rounds - share)).toBeLessThan(
          6 * Math.sqrt((share * (1 - share)) / rounds) + 1e-9,
        );
      }
    }
  });

  it("stays as fair when exclusions leave few draws (US6.2: every possible draw is as likely)", () => {
    // nine people with nine draws left, and nobody with a single choice: too few for shuffling
    const choices = ["56", "45", "036", "17", "1238", "04", "0278", "058", "67"];
    const may = table(9, (giver, to) => choices[giver]?.includes(String(to)) ?? false);
    expect(count(may).total).toBe(9);
    const rounds = 4500;
    const seen = tally(9, excludedBy(may), rounds, chance(5));
    expect(seen.size).toBe(9);
    const shares = [...seen.values()].map((times) => (times / rounds).toFixed(3));
    // 8 degrees of freedom: more than 45 comes once in two million runs
    const equal = Array.from({ length: 9 }, () => rounds / 9);
    expect(distance([...seen.values()], equal), shares.join(" ")).toBeLessThan(45);
  });

  it("sixteen people, the most whose draws are counted, get every one of 18 as often", () => {
    // nine people with nine draws among themselves, and a ring of seven with two
    const choices = ["56", "45", "036", "17", "1238", "04", "0278", "058", "67"];
    const inRing = (giver: number, to: number) =>
      giver > 8 && to > 8 && [1, 2].includes((to - giver + 7) % 7);
    const may = table(
      16,
      (giver, to) => (to < 9 && choices[giver]?.includes(String(to))) || inRing(giver, to),
    );
    expect(count(may).total).toBe(18);
    const rounds = 540;
    const seen = tally(16, excludedBy(may), rounds, chance(16));
    expect(seen.has("none")).toBe(false);
    expect(seen.size).toBe(18);
    const equal = Array.from({ length: 18 }, () => rounds / 18);
    // 17 degrees of freedom: more than 65 comes once in five million runs
    expect(distance([...seen.values()], equal), [...seen.values()].join(" ")).toBeLessThan(65);
  }, 60_000);
});

describe("santa draw, on what it should not trip over", () => {
  it("one way only: who may not give to someone may still get from them", () => {
    const people = named(4);
    const exclusions = [{ giverId: "p0", receiverId: "p1" }];
    let back = 0;
    for (let round = 0; round < 300; round += 1) {
      const result = drawPairs(people, exclusions);
      const pairs = "pairs" in result ? result.pairs : [];
      fair(people, exclusions, pairs);
      if (pairs.some((pair) => pair.giverId === "p1" && pair.receiverId === "p0")) back += 1;
    }
    expect(back).toBeGreaterThan(50);
  });

  it("the same exclusion twice, of oneself, or of strangers changes nothing", () => {
    const people = named(3);
    const noise = [
      { giverId: "p0", receiverId: "p0" },
      { giverId: "p1", receiverId: "p1" },
      { giverId: "stranger", receiverId: "p0" },
      { giverId: "p0", receiverId: "stranger" },
      { giverId: "", receiverId: "" },
    ];
    expect(drawPairs(people, [...noise, ...noise])).toHaveProperty("pairs");
    const twice = { giverId: "p0", receiverId: "p1" };
    expect(drawPairs(named(4), [twice, twice, ...noise])).toHaveProperty("pairs");
  });

  it("real ids, whatever their order, and without changing what it was given", () => {
    const people = Object.freeze(Array.from({ length: 20 }, () => randomUUID())) as string[];
    const [first = "", second = ""] = people;
    const exclusions = Object.freeze([{ giverId: first, receiverId: second }]) as Pair[];
    const result = drawPairs(people, exclusions);
    fair(people, exclusions, "pairs" in result ? result.pairs : []);
  });

  it("the order of people says nothing about the pairs", () => {
    // whoever is first gives to each of the others equally often
    const times = new Map<string, number>();
    for (let round = 0; round < 6000; round += 1) {
      const result = drawPairs(named(4), []);
      const to = "pairs" in result ? result.pairs.find((pair) => pair.giverId === "p0") : undefined;
      times.set(to?.receiverId ?? "none", (times.get(to?.receiverId ?? "none") ?? 0) + 1);
    }
    expect([...times.keys()].toSorted()).toEqual(["p1", "p2", "p3"]);
    for (const found of times.values()) expect(Math.abs(found - 2000)).toBeLessThan(230);
  });

  it.each([
    ["free of exclusions", () => true],
    ["in families of ten", (one, two) => Math.floor(one / 10) !== Math.floor(two / 10)],
    ["in two halves that give to each other", (one, two) => one < 50 !== two < 50],
    ["each with two choices", (one, two) => [1, 2].includes((two - one + 100) % 100)],
    // most shuffles go far before they fail
    [
      "the last nine with two choices",
      (one, two) => one < 91 || [one - 91, one - 90].includes(two),
    ],
    ["with a crowd that only two people may give to", (one, two) => two > 1 || one > 97],
  ] as [string, (giver: number, receiver: number) => boolean][])(
    "a hundred people, %s, are paired within a second",
    (_, rule) => {
      const may = table(100, rule);
      const exclusions = excludedBy(may);
      const began = performance.now();
      const result = drawPairs(named(100), exclusions);
      expect(performance.now() - began).toBeLessThan(1000);
      if ("pairs" in result) fair(named(100), exclusions, result.pairs);
      else expect(rule(0, 1)).toBe(false);
    },
  );

  it("a hundred people who cannot be paired are told so within a second", () => {
    // fifty one people who may give only to the same fifty
    const may = table(100, (giver, receiver) => giver > 50 || receiver >= 50);
    const began = performance.now();
    expect(drawPairs(named(100), excludedBy(may))).toEqual({ problem: "IMPOSSIBLE" });
    expect(performance.now() - began).toBeLessThan(1000);
  });
});
