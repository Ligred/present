import { describe, expect, it } from "vite-plus/test";
import { wayTo } from "../src/features/shell/moving.js";

// Where a screen comes in from (#15). The step is the router's own count of the history.

const at = (path: string, step: number) => ({ path, step });

describe("a screen", () => {
  it.each([
    ["the first one, which nothing may hold up", undefined, at("/", 0), ""],
    ["a list from the lists", at("/lists", 1), at("/lists/1", 2), "animate-deeper"],
    ["the profile from home", at("/", 0), at("/profile", 1), "animate-deeper"],
    ["a new list, in place of the menu", at("/new", 1), at("/lists/1", 1), "animate-deeper"],
    ["the lists again, by the way back", at("/lists/1", 2), at("/lists", 1), "animate-back"],
    ["the lists in place of a deleted one", at("/lists/1", 2), at("/lists", 2), "animate-back"],
    ["another tab", at("/", 0), at("/people", 1), "animate-across"],
    ["the tab before", at("/people", 1), at("/", 0), "animate-across"],
    ["a tab from deep inside", at("/groups/1", 2), at("/gifting", 3), "animate-across"],
    ["the same one", at("/gifting", 1), at("/gifting", 2), ""],
  ])("%s", (_name, from, to, way) => {
    expect(wayTo(from, to)).toBe(way);
  });
});
