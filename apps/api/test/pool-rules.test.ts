import { describe, expect, it } from "vite-plus/test";
import { canBecome, canStartPool } from "../src/modules/access/pool-rules.js";
import { pledged } from "../src/modules/gifting/pool-rules.js";

describe("the total of a pool", () => {
  it("adds what those who are still in it pledged", () => {
    const share = (pledgeMinor: number | null, leftAt: Date | null = null) => ({
      pledgeMinor,
      leftAt,
    });
    expect(pledged([])).toBe(0);
    expect(pledged([share(null), share(500)])).toBe(500);
    expect(pledged([share(500), share(700, new Date()), share(1)])).toBe(501);
  });
});

describe("the state of a pool", () => {
  it("can change until it is cancelled", () => {
    expect(canBecome("open", "bought")).toBe(true);
    expect(canBecome("bought", "open")).toBe(true);
    expect(canBecome("bought", "cancelled")).toBe(true);
    expect(canBecome("cancelled", "cancelled")).toBe(true);
    expect(canBecome("cancelled", "open")).toBe(false);
    expect(canBecome("cancelled", "bought")).toBe(false);
  });

  it("is never started by a guest", () => {
    expect(canStartPool({ isGuest: true })).toBe(false);
    expect(canStartPool({ isGuest: false })).toBe(true);
  });
});
