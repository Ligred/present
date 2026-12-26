import { randomInt } from "node:crypto";

export interface Pair {
  giverId: string;
  receiverId: string;
}

/** Why there are no pairs; the organizer is told, and nothing changes (US6.4). */
export type DrawProblem = "TOO_FEW" | "IMPOSSIBLE" | "PREDICTABLE";

/** A whole number from 0 up to, not including, `below`. */
type Pick = (below: number) => number;

/** For each giver, by index, the index of the receiver. */
type Matching = number[];

export const fewestPeople = 3;
/** Without exclusions about one shuffle in three fits, so this many only fail on hard ones. */
const shuffles = 500;

/**
 * Secret Santa: everyone gives to one person and gets from one, nobody to themselves or to
 * someone excluded for them (US6.2). Refused too when the exclusions leave someone a single
 * choice in every possible draw: whoever wrote them, the organizer, would know that pair.
 */
export function drawPairs(
  people: string[],
  exclusions: Pair[],
  pick: Pick = randomInt,
): { pairs: Pair[] } | { problem: DrawProblem } {
  if (people.length < fewestPeople) return { problem: "TOO_FEW" };
  const excluded = new Set(exclusions.map(({ giverId, receiverId }) => `${giverId} ${receiverId}`));
  const may = people.map((giver) =>
    people.map((receiver) => giver !== receiver && !excluded.has(`${giver} ${receiver}`)),
  );
  const some = matchOneByOne(may, pick);
  if (!some) return { problem: "IMPOSSIBLE" };
  if (some.some((_, giver) => isForced(may, some, giver))) return { problem: "PREDICTABLE" };
  const drawn = shuffleUntilItFits(may, pick) ?? some;
  return {
    pairs: people.flatMap((giverId, giver) => {
      const receiverId = people[drawn[giver] ?? -1];
      return receiverId === undefined ? [] : [{ giverId, receiverId }];
    }),
  };
}

/** Every draw that is possible is as likely as any other, which matching one by one is not. */
function shuffleUntilItFits(may: boolean[][], pick: Pick): Matching | undefined {
  for (let round = 0; round < shuffles; round += 1) {
    const receivers = shuffled(may.length, pick);
    if (receivers.every((receiver, giver) => may[giver]?.[receiver])) return receivers;
  }
  return undefined;
}

function shuffled(length: number, pick: Pick): number[] {
  const order = Array.from({ length }, (_, index) => index);
  for (let last = length - 1; last > 0; last -= 1) {
    const other = pick(last + 1);
    [order[last], order[other]] = [order[other] ?? 0, order[last] ?? 0];
  }
  return order;
}

/** Finds a draw whenever there is one: a giver without a choice makes others change theirs. */
function matchOneByOne(may: boolean[][], pick: Pick): Matching | undefined {
  const giverOf = new Map<number, number>();
  const place = (giver: number, asked: Set<number>): boolean => {
    for (const receiver of shuffled(may.length, pick)) {
      if (!may[giver]?.[receiver] || asked.has(receiver)) continue;
      asked.add(receiver);
      const holder = giverOf.get(receiver);
      if (holder !== undefined && !place(holder, asked)) continue;
      giverOf.set(receiver, giver);
      return true;
    }
    return false;
  };
  for (const giver of shuffled(may.length, pick)) if (!place(giver, new Set())) return undefined;
  const drawn: Matching = [];
  for (const [receiver, giver] of giverOf) drawn[giver] = receiver;
  return drawn;
}

/**
 * Whether this giver has the same receiver in every possible draw. Another draw exists when the
 * giver can take someone else's receiver, that person the next one's, and so on, until one of
 * them can take the receiver that the giver let go.
 */
function isForced(may: boolean[][], drawn: Matching, giver: number): boolean {
  const seen = new Set<number>();
  const waiting = [giver];
  for (let next = waiting.pop(); next !== undefined; next = waiting.pop()) {
    for (const [other, receiver] of drawn.entries()) {
      if (other === next || !may[next]?.[receiver]) continue;
      if (other === giver) return false;
      if (seen.has(other)) continue;
      seen.add(other);
      waiting.push(other);
    }
  }
  return true;
}
