import { createItemSchema, itemSchema } from "@present/contracts";
import { describe, expect, it } from "vite-plus/test";
import { emptyItem, shopName, toForm, toItem } from "../src/features/wishlists/item-values.js";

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
