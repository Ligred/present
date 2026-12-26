import { describe, expect, it } from "vite-plus/test";
import { fits, isOverbooked, leftOf } from "../src/modules/gifting/claim-rules.js";

describe("fits", () => {
  it.each([
    ["the last piece", { wanted: 1, own: 0, others: 0, offered: 1 }, true],
    ["a taken piece", { wanted: 1, own: 0, others: 1, offered: 1 }, false],
    ["the rest", { wanted: 2, own: 0, others: 1, offered: 3 }, true],
    ["more than the rest", { wanted: 3, own: 0, others: 1, offered: 3 }, false],
    ["raising one's own within the rest", { wanted: 2, own: 1, others: 1, offered: 3 }, true],
    ["raising one's own past the rest", { wanted: 3, own: 1, others: 1, offered: 3 }, false],
    ["keeping it when fewer are wanted now", { wanted: 2, own: 2, others: 1, offered: 1 }, true],
    ["lowering it to what is still too many", { wanted: 2, own: 3, others: 0, offered: 1 }, true],
    ["raising it off the list", { wanted: 2, own: 1, others: 0, offered: 0 }, false],
  ])("%s", (_, amounts, expected) => {
    expect(fits(amounts)).toBe(expected);
  });
});

it("never counts fewer than none left, and warns only past what is offered", () => {
  expect([leftOf(3, 1), leftOf(3, 3), leftOf(1, 3)]).toEqual([2, 0, 0]);
  expect([isOverbooked(1, 1), isOverbooked(1, 2)]).toEqual([false, true]);
});
