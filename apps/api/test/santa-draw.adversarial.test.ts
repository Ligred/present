import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vite-plus/test";
import { drawPairs, type Pair } from "../src/modules/events/santa-draw.js";

// US6.2 and US6.4 against a count of every possible draw, made another way than the code does it.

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

/** In how many draws each giver gives to each receiver, by adding givers to sets of receivers. */
function count(may: boolean[][]) {
  const size = may.length;
  const all = 2 ** size;
  const before = Array.from({ length: size + 1 }, () => new Float64Array(all));
  const after = Array.from({ length: size + 1 }, () => new Float64Array(all));
  const [none] = before;
  const last = after[size];
  if (none) none[0] = 1;
  if (last) last[all - 1] = 1;
  const at = (rows: Float64Array[], row: number, set: number) => rows[row]?.[set] ?? 0;
  const add = (rows: Float64Array[], row: number, set: number, more: number) => {
    const line = rows[row];
    if (line) line[set] = (line[set] ?? 0) + more;
  };
  for (let giver = 0; giver < size; giver += 1) {
    for (let set = 0; set < all; set += 1) {
      const ways = at(before, giver, set);
      for (let to = 0; ways && to < size; to += 1) {
        if (may[giver]?.[to] && !(set & (1 << to))) add(before, giver + 1, set | (1 << to), ways);
      }
    }
  }
  for (let giver = size - 1; giver >= 0; giver -= 1) {
    for (let set = 0; set < all; set += 1) {
      for (let to = 0; to < size; to += 1) {
        if (may[giver]?.[to] && !(set & (1 << to))) {
          add(after, giver, set, at(after, giver + 1, set | (1 << to)));
        }
      }
    }
  }
  const total = at(before, size, all - 1);
  const through = may.map((row, giver) =>
    row.map((allowed, to) => {
      let ways = 0;
      for (let set = 0; allowed && set < all; set += 1) {
        if (!(set & (1 << to))) {
          ways += at(before, giver, set) * at(after, giver + 1, set | (1 << to));
        }
      }
      return ways;
    }),
  );
  return { total, through };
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
    const seen = new Map<string, number>();
    const rounds = 22_000;
    for (let round = 0; round < rounds; round += 1) {
      const result = drawPairs(named(5), []);
      const key = "pairs" in result ? result.pairs.map((pair) => pair.receiverId).join() : "none";
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
    expect(seen.size).toBe(44);
    const equal = Array.from({ length: 44 }, () => rounds / 44);
    // 43 degrees of freedom: more than 100 comes once in a million runs
    expect(distance([...seen.values()], equal)).toBeLessThan(100);
  });

  it("three families of four give to each other as every possible draw would have them", () => {
    const family = (index: number) => Math.floor(index / 4);
    const may = table(12, (giver, receiver) => family(giver) !== family(receiver));
    const { total, through } = count(may);
    const exclusions = excludedBy(may);
    const pick = chance(77);
    const found = may.map((row) => row.map(() => 0));
    const rounds = 6000;
    for (let round = 0; round < rounds; round += 1) {
      const result = drawPairs(named(12), exclusions, pick);
      for (const pair of "pairs" in result ? result.pairs : []) {
        const row = found[Number(pair.giverId.slice(1))];
        const to = Number(pair.receiverId.slice(1));
        if (row) row[to] = (row[to] ?? 0) + 1;
      }
    }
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
    const exclusions = excludedBy(may);
    const pick = chance(5);
    const seen = new Map<string, number>();
    const rounds = 4500;
    for (let round = 0; round < rounds; round += 1) {
      const result = drawPairs(named(9), exclusions, pick);
      const key = "pairs" in result ? result.pairs.map((pair) => pair.receiverId).join() : "none";
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
    expect(seen.size).toBe(9);
    const shares = [...seen.values()].map((times) => (times / rounds).toFixed(3));
    // 8 degrees of freedom: more than 45 comes once in two million runs
    const equal = Array.from({ length: 9 }, () => rounds / 9);
    expect(distance([...seen.values()], equal), shares.join(" ")).toBeLessThan(45);
  });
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
