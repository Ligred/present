import { describe, expect, it } from "vite-plus/test";
import { createItemSchema, createWishlistSchema, updateWishlistSchema } from "../src/index.js";

const id = "00000000-0000-4000-8000-000000000001";
const item = (values: object) => createItemSchema.safeParse({ title: "Чашка", ...values });

describe("a wishlist to save", () => {
  it("needs a title and one audience, and names each person once", () => {
    const audience = { visibility: "selected", people: [id, id], groups: [] };
    expect(createWishlistSchema.parse({ title: " Для дому ", audience })).toEqual({
      title: "Для дому",
      audience: { visibility: "selected", people: [id], groups: [] },
    });
  });

  it.each([
    { visibility: "selected", people: [], groups: [] },
    { visibility: "selected" },
    { visibility: "private", people: [id] },
    { visibility: "everyone" },
  ])("refuses the audience %j", (audience) => {
    expect(createWishlistSchema.safeParse({ title: "L", audience }).success).toBe(false);
  });

  it("refuses an empty change, and reads an empty description as none", () => {
    expect(updateWishlistSchema.safeParse({}).success).toBe(false);
    expect(updateWishlistSchema.parse({ description: "  \n " })).toEqual({ description: null });
  });
});

describe("an item to save", () => {
  it("keeps the lines of a note and only what was sent", () => {
    expect(item({ note: "синя\r\nрозмір M " }).data).toEqual({
      title: "Чашка",
      note: "синя\nрозмір M",
    });
  });

  it.each([
    "javascript:alert(1)",
    "data:text/html,x",
    "ftp://example.test/a",
    "shop.example.test/cup",
    "",
    `https://example.test/${"a".repeat(2048)}`,
    // short as typed, too long once encoded
    `https://example.test/${"я".repeat(400)}`,
  ])("refuses the address %s (FR-025)", (url) => {
    expect(item({ url }).success).toBe(false);
    expect(item({ imageUrl: url }).success).toBe(false);
  });

  it.each([
    { price: { minor: 100 } },
    { price: { minor: 1.5, currency: "UAH" } },
    { price: { minor: -1, currency: "UAH" } },
    { price: { minor: 2 ** 31, currency: "UAH" } },
    { price: { minor: 1, currency: "uah" } },
    { price: { minor: 1, currency: "ZZZ" } },
    { quantity: 0 },
    { quantity: 1000 },
    { priority: 4 },
    { title: "a".repeat(121) },
    { note: "a".repeat(1001) },
    { note: "a\u0000b" },
  ])("refuses %j", (values) => {
    expect(item(values).success).toBe(false);
  });
});
