import { createItemSchema, itemSchema, maxPriceMinor } from "@present/contracts";
import { describe, expect, it } from "vite-plus/test";
import {
  emptyItem,
  photoAddress,
  shopName,
  toForm,
  toItem,
  wantedAs,
  type ItemForm,
} from "../src/features/wishlists/item-values.js";
import { formatPrice, parsePrice, typedPrice } from "../src/features/wishlists/money.js";

const offered = ["UAH", "USD", "EUR", "PLN"];
// currencies with no fraction and with three digits of it
const unusual = ["JPY", "KRW", "KWD", "BHD"];

describe("a price typed in odd ways", () => {
  it.each([
    ["\u00a012\u202f999\u2009", 1_299_900],
    ["\t1\n299 , 5 ", 129_950],
    ["007", 700],
    ["0,01", 1],
    ["0.00", 0],
    ["0000000000", 0],
    ["21474836,47", maxPriceMinor],
  ])("%j is a price", (text, minor) => {
    expect(parsePrice(text, "UAH")).toEqual({ minor, currency: "UAH" });
  });

  it.each([
    "-0",
    "+5",
    ".5",
    ",5",
    "5.",
    "1.2.3",
    "1,2,3",
    "1,234,567",
    "1.005",
    "0x10",
    "1e2",
    "NaN",
    "Infinity",
    "١٢",
    "１２",
    "12₴",
    "$12",
    "1'000",
    "1_000",
    "12\u200b",
    "21474836.480",
    "9".repeat(400),
    "null",
  ])("%j is refused, not guessed", (text) => {
    expect(parsePrice(text, "UAH")).toBeUndefined();
  });

  it("is nothing when only spaces of any kind are typed", () => {
    for (const text of ["", "\u00a0", "\u202f\t\n", "\ufeff"]) {
      expect(parsePrice(text, "UAH")).toBeNull();
    }
  });

  it("has as many digits after the point as its currency", () => {
    expect(parsePrice("1.5", "JPY")).toBeUndefined();
    expect(parsePrice("1.234", "KWD")).toEqual({ minor: 1234, currency: "KWD" });
    expect(parsePrice("1.2", "KWD")).toEqual({ minor: 1200, currency: "KWD" });
    expect(parsePrice("1.2345", "KWD")).toBeUndefined();
  });

  it("survives editing without a change, whatever the amount and currency", () => {
    const amounts = [0, 1, 9, 10, 29, 57, 99, 100, 101, 999, 1000, 1001, 1010, 113_999, 435_005];
    // steps over the whole range, where binary fractions would lose a unit
    for (let minor = 7; minor < maxPriceMinor; minor += 4_999_999) amounts.push(minor);
    amounts.push(maxPriceMinor - 1, maxPriceMinor);
    for (const currency of [...offered, ...unusual]) {
      for (const minor of amounts) {
        const price = { minor, currency };
        expect(parsePrice(typedPrice(price), currency)).toEqual(price);
      }
    }
  });
});

describe("a price on the screen", () => {
  it("shows every digit of the amount in both languages", () => {
    for (const language of ["uk", "en"]) {
      for (const currency of [...offered, ...unusual]) {
        for (const minor of [0, 1, 10, 1005, 100_000, 129_950, maxPriceMinor]) {
          const digits = formatPrice({ minor, currency }, language).replace(/\D/g, "");
          expect(String(Number(typedPrice({ minor, currency }).replace(".", "")))).toBe(
            String(Number(digits)),
          );
        }
      }
    }
  });

  it("never drops the fraction of a small amount", () => {
    expect(formatPrice({ minor: 1, currency: "USD" }, "en")).toBe("$0.01");
    expect(formatPrice({ minor: 50, currency: "USD" }, "en")).toBe("$0.50");
    expect(formatPrice({ minor: 0, currency: "USD" }, "en")).toBe("$0");
  });
});

describe("an address typed into the item form", () => {
  const form = (values: Partial<ItemForm>) => ({ ...emptyItem, title: "x", ...values });

  it.each([
    "javascript:alert(1)",
    "JAVASCRIPT:alert(1)",
    " javascript:alert(1)",
    "java\nscript:alert(1)",
    "\u0001javascript:alert(1)",
    "data:text/html,<script>",
    "vbscript:x",
    "file:///etc/passwd",
    "blob:https://shop.example.test/1",
    "mailto:a@example.test",
    "two words",
    "https://",
    "http:",
    ":",
    "?",
    `shop.example.test/${"a".repeat(2048)}`,
  ])("%j is a fault, and no picture is loaded from it", (text) => {
    expect(toItem(form({ url: text }))).toEqual({ faults: ["url"] });
    expect(toItem(form({ imageUrl: text }))).toEqual({ faults: ["imageUrl"] });
    expect(photoAddress(text)).toBeNull();
  });

  it("is sent in a form the API takes and a browser opens as http or https", () => {
    for (const text of [
      "shop.example.test",
      "SHOP.EXAMPLE.TEST/A",
      "//shop.example.test/a",
      "http://shop.example.test",
      "HTTPS://shop.example.test",
      "магазин.test/чашка",
      "shop.example.test/?next=javascript:alert(1)",
      "\u00a0shop.example.test\n",
    ]) {
      const result = toItem(form({ url: text, imageUrl: text }));
      if ("faults" in result) throw new Error(`${text} was refused`);
      const { url, imageUrl } = createItemSchema.parse(result.item);
      expect(url).toMatch(/^https?:\/\/[^/]+\.test/);
      expect(imageUrl).toBe(url);
      expect(shopName(url ?? "")).not.toBe("");
    }
  });

  it("is absent when only spaces are typed", () => {
    expect(toItem(form({ url: " \n ", imageUrl: "\u00a0" }))).toMatchObject({
      item: { url: null, imageUrl: null },
    });
    expect(photoAddress("  ")).toBeNull();
  });
});

describe("the shop's name", () => {
  it("drops only a leading www and shows the real host, not what imitates one", () => {
    expect(shopName("https://www.shop.example.test/www.other.test")).toBe("shop.example.test");
    expect(shopName("https://www2.example.test")).toBe("www2.example.test");
    expect(shopName("https://good.test@evil.test/good.test")).toBe("evil.test");
    // a Cyrillic look-alike is not shown as the Latin name
    expect(shopName("https://ѕhop.test")).toMatch(/^xn--/);
  });
});

describe("numbers of the item form", () => {
  it("makes a quantity the API refuses out of anything that is not a whole number", () => {
    for (const quantity of ["", " ", "0", "-1", "1.5", "abc", "1000", "1e9", "NaN"]) {
      const result = toItem({ ...emptyItem, title: "x", quantity });
      // as it arrives: JSON has no NaN
      const sent = "item" in result && JSON.parse(JSON.stringify(result.item));
      expect([quantity, createItemSchema.safeParse(sent).success]).toEqual([quantity, false]);
    }
  });

  it("knows only priorities 1 to 3", () => {
    expect([null, 0, 1, 2, 3, 4, -1, 1.5].map(wantedAs)).toEqual([
      undefined,
      undefined,
      "high",
      "normal",
      "low",
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("sends an unchanged item back as it was, with every currency and priority", () => {
    for (const currency of [...offered, ...unusual]) {
      for (const priority of [1, 2, 3]) {
        const item = itemSchema.parse({
          id: "00000000-0000-4000-8000-000000000001",
          title: "🎁 «Плед»",
          url: "https://shop.example.test/%D1%87?a=1&b=2#c",
          imageUrl: "http://img.example.test:8080/1.png",
          price: { minor: 1_001, currency },
          note: " \tвідступ\n\nрядок",
          priority,
          quantity: 999,
        });
        const { id: _, ...values } = item;
        expect(toItem(toForm(item))).toEqual({ item: values });
      }
    }
  });
});
