import { updateMeSchema } from "@present/contracts";
import { describe, expect, it } from "vite-plus/test";
import { tokenName } from "../src/modules/auth/token-name.js";

const invisible = [
  "\u115f\u1160",
  "\u3164",
  "\uffa0",
  "\u2800",
  "\u034f",
  "\u{e0041}\u{e007f}",
  "\u2028\u2029",
  "\ufe0f\ufe0f",
];

describe("no name is invisible", () => {
  it.each(invisible)("refuses %j on its own", (value) => {
    expect(updateMeSchema.safeParse({ displayName: value }).success).toBe(false);
    expect(tokenName(value)).toBe("");
  });

  it.each(invisible.slice(0, -1))("strips %j from inside a name", (value) => {
    expect(updateMeSchema.parse({ displayName: `Ol${value}ia` })).toEqual({ displayName: "Olia" });
  });

  it("keeps emoji with a variation selector", () => {
    expect(tokenName("Оля ❤️")).toBe("Оля ❤️");
  });
});

describe("the length of a name counts characters", () => {
  it("allows 80 emoji and refuses 81", () => {
    expect(updateMeSchema.safeParse({ displayName: "🎁".repeat(80) }).success).toBe(true);
    expect(updateMeSchema.safeParse({ displayName: "🎁".repeat(81) }).success).toBe(false);
  });

  it("cuts a token name at 80 characters", () => {
    expect([...tokenName("🎁".repeat(100))]).toHaveLength(80);
  });
});
