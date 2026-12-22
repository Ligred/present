import { describe, expect, it } from "vite-plus/test";
import { updateMeSchema } from "../src/index.js";

describe("updateMeSchema", () => {
  it("accepts a real birthday, clearing it, and a trimmed name", () => {
    expect(updateMeSchema.parse({ birthday: { day: 29, month: 2 } })).toBeDefined();
    expect(updateMeSchema.parse({ birthday: null })).toEqual({ birthday: null });
    expect(updateMeSchema.parse({ displayName: "  Оля " })).toEqual({ displayName: "Оля" });
  });

  it.each([
    {},
    { birthday: { day: 31, month: 4 } },
    { birthday: { day: 1, month: 13 } },
    { birthday: { day: 1 } },
    { displayName: "   " },
    { displayName: "a".repeat(81) },
    { locale: "ru" },
    { isGuest: false },
  ])("rejects %j", (body) => {
    expect(updateMeSchema.safeParse(body).success).toBe(false);
  });
});
