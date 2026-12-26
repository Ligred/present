import { describe, expect, it } from "vite-plus/test";
import { hintBefore } from "../src/features/events/draw-hint.js";

const people = (coming: number, silent = 0) =>
  Array.from({ length: coming + silent }, (_, index) => ({
    userId: `p${index}`,
    answer: index < coming ? ("yes" as const) : ("invited" as const),
  }));
const apart = (...pairs: [number, number][]) =>
  pairs.flatMap(([one, other]) => [
    { giverId: `p${one}`, receiverId: `p${other}` },
    { giverId: `p${other}`, receiverId: `p${one}` },
  ]);

describe("the word before a draw that is easy to guess", () => {
  it("is always said among three", () => {
    expect(hintBefore(people(3, 4), [])).toBe("santa.guessable");
  });

  it("is said when someone who comes has two people left, however many come", () => {
    expect(hintBefore(people(4), apart([0, 1]))).toBe("santa.fewChoices");
    expect(hintBefore(people(6), apart([0, 1], [0, 2], [0, 3]))).toBe("santa.fewChoices");
  });

  it("is not said for couples among five or six, nor for someone who does not come", () => {
    expect(hintBefore(people(4), [])).toBeUndefined();
    expect(hintBefore(people(5), apart([0, 1], [2, 3]))).toBeUndefined();
    expect(hintBefore(people(6), apart([0, 1], [2, 3], [4, 5]))).toBeUndefined();
    expect(hintBefore(people(4, 1), apart([0, 4]))).toBeUndefined();
  });
});
