import { describe, expect, it } from "vite-plus/test";
import {
  currencySign,
  formatPrice,
  parsePrice,
  typedPrice,
} from "../src/features/wishlists/money.js";

describe("a typed price", () => {
  it.each([
    ["12 999", "UAH", 1_299_900],
    ["1299,5", "UAH", 129_950],
    ["1299.05", "EUR", 129_905],
    ["0", "UAH", 0],
    ["1500", "JPY", 1500],
    ["21474836.47", "UAH", 2_147_483_647],
  ])("%s %s is %i minor units", (text, currency, minor) => {
    expect(parsePrice(text, currency)).toEqual({ minor, currency });
  });

  it("is nothing when the field is empty", () => {
    expect(parsePrice("  ", "UAH")).toBeNull();
  });

  // three digits after a separator may mean thousands, so it is asked again, not guessed
  it.each(["12,999", "1.234,50", "-5", "1e3", "сто", "1,", "21474836.48", "99999999999"])(
    "%s is refused",
    (text) => {
      expect(parsePrice(text, "UAH")).toBeUndefined();
    },
  );

  it("comes back to the form as it can be typed again", () => {
    for (const minor of [0, 5, 100, 129_950, 2_147_483_647]) {
      const price = { minor, currency: "UAH" };
      expect(parsePrice(typedPrice(price), "UAH")).toEqual(price);
    }
    expect(typedPrice(null)).toBe("");
  });
});

describe("a shown price", () => {
  const plain = (text: string) => text.replace(/\s/g, " ");

  it("has no empty fraction and keeps a real one", () => {
    expect(plain(formatPrice({ minor: 1_299_900, currency: "UAH" }, "uk"))).toBe("12 999 ₴");
    expect(plain(formatPrice({ minor: 129_950, currency: "UAH" }, "uk"))).toBe("1 299,50 ₴");
    expect(plain(formatPrice({ minor: 1500, currency: "JPY" }, "en"))).toBe("JPY 1,500");
  });

  it("names a dollar or a crown that shares its sign with another (#41)", () => {
    const shown = (currency: string, language: string) =>
      plain(formatPrice({ minor: 10_000, currency }, language));
    for (const currency of ["CAD", "AUD", "SEK", "NOK"]) {
      for (const language of ["uk", "en"]) expect(shown(currency, language)).toContain(currency);
    }
    expect([shown("USD", "en"), shown("USD", "uk")]).toEqual(["$100", "100 $"]);
    expect([shown("PLN", "uk"), shown("GBP", "uk")]).toEqual(["100 zł", "100 £"]);
  });
});

describe("the sign of a currency", () => {
  it("is the short one", () => {
    expect(currencySign("UAH", "uk")).toBe("₴");
    expect(currencySign("USD", "uk")).toBe("$");
    expect(currencySign("EUR", "en")).toBe("€");
    expect(currencySign("CAD", "uk")).toBe("CAD");
  });
});
