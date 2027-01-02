import { createItemSchema, itemSchema } from "@present/contracts";
import { describe, expect, it } from "vite-plus/test";
import {
  emptyItem,
  fillIn,
  isSame,
  nothingSaid,
  nothingFilled,
  shopName,
  toForm,
  toItem,
} from "../src/features/wishlists/item-values.js";

const typed = (values: Partial<typeof emptyItem>) =>
  toItem({ ...emptyItem, title: "Чашка", ...values });

describe("the item form", () => {
  it("sends a name alone as an item the API accepts", () => {
    const result = typed({});
    expect(result).toEqual({
      item: {
        title: "Чашка",
        url: null,
        imageUrl: null,
        price: null,
        note: "",
        priority: 2,
        quantity: 1,
      },
    });
    expect(createItemSchema.safeParse("item" in result && result.item).success).toBe(true);
  });

  it("adds the scheme people leave out", () => {
    expect(typed({ url: " shop.example.test/cup " })).toMatchObject({
      item: { url: "https://shop.example.test/cup" },
    });
  });

  it("names every field that cannot be sent", () => {
    expect(typed({ url: "javascript:alert(1)", imageUrl: "a b", price: "12,999" })).toEqual({
      faults: ["url", "imageUrl", "price"],
    });
  });

  it("does not take a word for an address (#49)", () => {
    for (const url of ["червоний", "red", "red.", ".red", "red/v1.2", "red:8080", "//red"]) {
      expect(typed({ url }), url).toEqual({ faults: ["url"] });
    }
    for (const url of ["приклад.укр/a", "shop.test:8080", "//shop.test/a"]) {
      expect(typed({ url }), url).toHaveProperty("item");
    }
  });

  it("shows a saved item and sends the same one back", () => {
    const item = itemSchema.parse({
      id: "00000000-0000-4000-8000-000000000001",
      title: "Плед",
      url: "https://www.shop.example.test/plaid",
      imageUrl: null,
      price: { minor: 240_050, currency: "PLN" },
      note: "сірий\nвеликий",
      priority: 1,
      quantity: 3,
    });
    const { id: _, ...values } = item;
    expect(toItem(toForm(item))).toEqual({ item: values });
    expect(shopName(item.url ?? "")).toBe("shop.example.test");
  });
});

describe("the name of a shop (#49)", () => {
  it.each([
    ["https://приклад.укр/a", "приклад.укр"],
    ["https://www.крамниця-чашок24.com.ua/", "крамниця-чашок24.com.ua"],
    ["https://подарунки.київ:8080/?a=1", "подарунки.київ"],
    ["https://shop.test/", "shop.test"],
  ])("%s is %s", (url, name) => {
    expect(shopName(new URL(url).href)).toBe(name);
  });

  it("stays odd where it only looks like a Latin one, or is of another alphabet", () => {
    for (const host of ["раураӏ.com", "ѕhop.test", "café.test", "例え.test"]) {
      expect(shopName(`https://${host}/`)).toMatch(/^xn--/);
    }
  });

  it("stays as it is where it only claims to be written in another alphabet", () => {
    // the API takes all of them: first letters that do not exist, then a text that is cut off
    for (const host of ["xn--5465mby2.com", "xn--xb122fw.com", "xn--z.com", "xn--99999999.com"]) {
      expect(shopName(`https://${host}/`)).toBe(host);
    }
  });
});

describe("filling in from a link (US7)", () => {
  const page = {
    title: "Чашка ручної роботи",
    imageUrl: "https://img.example.test/cup.jpg",
    price: { minor: 65050, currency: "EUR" },
  };

  it("fills what is empty and leaves what was typed", () => {
    expect(fillIn(emptyItem, nothingFilled, page).form).toEqual({
      ...emptyItem,
      title: "Чашка ручної роботи",
      imageUrl: "https://img.example.test/cup.jpg",
      price: "650.50",
      currency: "EUR",
    });
    const typed = { ...emptyItem, title: "Моя чашка", price: "700" };
    // the currency stays with the price it was typed for
    expect(fillIn(typed, nothingFilled, page).form).toEqual({
      ...typed,
      imageUrl: "https://img.example.test/cup.jpg",
    });
  });

  it("replaces what an earlier link said, also with nothing", () => {
    const first = fillIn({ ...emptyItem, note: "Синя" }, nothingFilled, page);
    const edited = { ...first.form, title: "Чашка" };
    const second = { title: "Книга", imageUrl: null, price: null };
    expect(fillIn(edited, first.said, second).form).toEqual({
      ...emptyItem,
      note: "Синя",
      title: "Чашка",
      currency: "EUR",
    });
  });

  it("takes back what it said when the next link cannot be read", () => {
    const first = fillIn(emptyItem, nothingFilled, page);
    const edited = { ...first.form, title: "Моя чашка", url: "https://other.example.test/" };
    expect(fillIn(edited, first.said, nothingSaid).form).toMatchObject({
      title: "Моя чашка",
      imageUrl: "",
      price: "",
    });
  });

  it("can tell that a page brought nothing new", () => {
    const { form, said } = fillIn(emptyItem, nothingFilled, page);
    expect(isSame(form, emptyItem)).toBe(false);
    expect(isSame(fillIn(form, said, page).form, form)).toBe(true);
    expect(isSame(fillIn(form, nothingFilled, nothingSaid).form, form)).toBe(true);
  });
});
