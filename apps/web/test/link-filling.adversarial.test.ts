import {
  createItemSchema,
  fractionDigits,
  linkPreviewSchema,
  maxPriceMinor,
  type LinkPreview,
} from "@present/contracts";
import { describe, expect, it } from "vite-plus/test";
import {
  emptyItem,
  fillIn,
  nothingFilled,
  toItem,
  webAddress,
  type ItemForm,
} from "../src/features/wishlists/item-values.js";

// US7 where item-values.test does not look: several links in a row, odd pages, and that whatever
// a page fills in can be sent as it stands.

const page = (values: Partial<LinkPreview> = {}): LinkPreview =>
  linkPreviewSchema.parse({ title: null, imageUrl: null, price: null, ...values });
const cup = page({
  title: "Чашка",
  imageUrl: "https://img.example.test/cup.jpg",
  price: { minor: 65000, currency: "UAH" },
});
const book = page({
  title: "Книга",
  imageUrl: "https://img.example.test/book.jpg",
  price: { minor: 2050, currency: "EUR" },
});

/** The form after each step: a page that was read, or something that a person typed. */
function after(...steps: (LinkPreview | Partial<ItemForm>)[]) {
  let form = emptyItem;
  let said = nothingFilled;
  for (const step of steps) {
    if (linkPreviewSchema.safeParse(step).success) {
      ({ form, said } = fillIn(form, said, step as LinkPreview));
    } else form = { ...form, ...(step as Partial<ItemForm>) };
  }
  return form;
}

describe("filling in from several links", () => {
  it("leaves nothing of the one before, and nothing of it twice", () => {
    expect(after(cup, book)).toEqual(after(book));
    expect(after(cup, book, cup)).toEqual(after(cup));
    expect(after(cup, cup)).toEqual(after(cup));
    expect(after(cup, page({ title: "Плед" }))).toMatchObject({
      title: "Плед",
      imageUrl: "",
      price: "",
    });
  });

  it("never touches what a person typed, whenever they did", () => {
    const typed = { title: "Моя", imageUrl: "my.test/a.jpg", price: "7,5", currency: "PLN" };
    for (const form of [after(typed, cup, book), after(cup, typed, book, page())]) {
      expect(form).toEqual({ ...emptyItem, ...typed });
    }
    // a price that is not finished is theirs too
    expect(after({ price: "12," }, cup).price).toBe("12,");
    // the rest of the form is never the page's
    const rest = { note: "Синя", quantity: "3", priority: "high" as const, url: "shop.test" };
    expect(after(rest, cup, book)).toMatchObject(rest);
  });

  it("fills a field again that a person emptied, also of all but spaces", () => {
    expect(after(cup, { title: "", imageUrl: "  ", price: "\u00a0" }, book)).toEqual(after(book));
  });

  it("keeps the currency that was chosen when a page has no price", () => {
    expect(after({ currency: "PLN" }, page({ title: "Плед" })).currency).toBe("PLN");
    expect(after({ currency: "PLN", price: "10" }, cup)).toMatchObject({
      currency: "PLN",
      price: "10",
    });
    // it belongs to the price, so it comes with one
    expect(after({ currency: "PLN" }, cup)).toMatchObject({ currency: "UAH", price: "650" });
  });

  it("does not change the form it was given", () => {
    const form = Object.freeze({ ...emptyItem });
    fillIn(form, Object.freeze({ ...nothingFilled }), Object.freeze(cup));
    expect(form).toEqual(emptyItem);
  });
});

describe("what a page filled in", () => {
  const currencies = ["UAH", "USD", "JPY", "KRW", "KWD", "HUF", "GBP"];
  const amounts = [1, 9, 10, 99, 100, 101, 1005, 65050, 1299999, maxPriceMinor - 1, maxPriceMinor];

  it.each(currencies)("is sent with the very price it had, in %s", (currency) => {
    for (const minor of amounts) {
      const form = after(page({ title: "Чашка", price: { minor, currency } }));
      const result = toItem(form);
      expect([form.price, result]).toMatchObject([
        expect.stringMatching(/^\d+(\.\d+)?$/),
        { item: { price: { minor, currency } } },
      ]);
      expect(form.price.split(".")[1]?.length ?? 0).toBeLessThanOrEqual(fractionDigits(currency));
    }
  });

  it.each([
    ["the longest title", page({ title: "👧".repeat(120) })],
    ["markup", page({ title: "<b>&amp; {{title}}</b>" })],
    ["a long photo", page({ imageUrl: `https://img.example.test/${"a".repeat(2000)}` })],
    ["a photo with odd letters", page({ imageUrl: "https://img.example.test/%D1%97?a=%20#x" })],
    ["nothing", page()],
  ])("can be sent as it stands: %s", (_name, answer) => {
    const form = after({ title: "Плед", url: "shop.example.test/cup" }, { title: "" }, answer);
    const result = toItem({ ...form, title: form.title || "Плед" });
    if (!("item" in result)) throw new Error("not sent");
    expect(createItemSchema.parse(result.item)).toMatchObject({
      title: answer.title ?? "Плед",
      imageUrl: answer.imageUrl,
      price: answer.price,
      url: "https://shop.example.test/cup",
    });
  });
});

describe("the link that is read", () => {
  it.each([
    ["shop.example.test/cup", "https://shop.example.test/cup"],
    [" https://shop.example.test/cup\n", "https://shop.example.test/cup"],
    ["http://shop.example.test", "http://shop.example.test"],
    ["shop.example.test:443/x", "https://shop.example.test:443/x"],
    ["", null],
    ["   ", null],
    ["Дивись, яка чашка https://shop.example.test/cup", null],
    ["javascript:alert(1)", null],
    ["ftp://shop.example.test/", null],
    [`https://shop.example.test/${"a".repeat(3000)}`, null],
  ])("%j leads to %j", (text, expected) => {
    expect(webAddress(text)).toBe(expected);
  });
});
