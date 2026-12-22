import { describe, expect, it } from "vite-plus/test";
import { resolveLocale } from "../src/i18n/locale.js";
import { parseTheme } from "../src/theme.js";

describe("resolveLocale", () => {
  it.each([
    ["en", "uk-UA", "en"],
    ["uk", "en-US", "uk"],
    [null, "en-GB", "en"],
    [null, "uk-UA", "uk"],
    [null, "pl-PL", "uk"],
    ["garbage", "en-US", "en"],
  ])("stored %s, browser %s gives %s", (stored, browser, expected) => {
    expect(resolveLocale(stored, browser)).toBe(expected);
  });
});

describe("parseTheme", () => {
  it("falls back to the system theme", () => {
    expect([parseTheme("dark"), parseTheme(null), parseTheme("neon")]).toEqual([
      "dark",
      "system",
      "system",
    ]);
  });
});
