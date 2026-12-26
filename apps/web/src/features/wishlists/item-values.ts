import { createItemSchema, type CreateItem, type Item } from "@present/contracts";
import { parsePrice, typedPrice } from "./money.js";

/** The names of priorities 1, 2 and 3. */
export const wanted = ["high", "normal", "low"] as const;
type Wanted = (typeof wanted)[number];

export const wantedAs = (priority: number | null): Wanted | undefined =>
  priority === null ? undefined : wanted[priority - 1];

/** What the item form holds: text as it was typed. */
export interface ItemForm {
  title: string;
  url: string;
  imageUrl: string;
  price: string;
  currency: string;
  quantity: string;
  note: string;
  priority: Wanted;
}

export type FaultyField = "url" | "imageUrl" | "price";

export const emptyItem: ItemForm = {
  title: "",
  url: "",
  imageUrl: "",
  price: "",
  currency: "UAH",
  quantity: "1",
  note: "",
  priority: "normal",
};

export const toForm = (item: Item): ItemForm => ({
  title: item.title,
  url: item.url ?? "",
  imageUrl: item.imageUrl ?? "",
  price: typedPrice(item.price),
  currency: item.price?.currency ?? emptyItem.currency,
  quantity: String(item.quantity),
  note: item.note ?? "",
  priority: wantedAs(item.priority) ?? emptyItem.priority,
});

/** People copy addresses without the scheme; `host:8080` has a port, not a scheme. */
function address(text: string): string | null {
  const value = text.trim();
  if (!value) return null;
  return /^[a-z][a-z\d+.-]*:(?!\d)/i.test(value) ? value : `https://${value}`;
}

const isWebAddress = (value: string | null) =>
  value === null || createItemSchema.shape.url.safeParse(value).success;

/** A typed photo address once it can be loaded, for the preview. */
export function photoAddress(text: string): string | null {
  const url = address(text);
  return isWebAddress(url) ? url : null;
}

/** The item to send, or the fields that cannot be sent as they are. */
export function toItem(form: ItemForm): { item: CreateItem } | { faults: FaultyField[] } {
  const url = address(form.url);
  const imageUrl = address(form.imageUrl);
  const price = parsePrice(form.price, form.currency);
  const faults: FaultyField[] = [];
  if (!isWebAddress(url)) faults.push("url");
  if (!isWebAddress(imageUrl)) faults.push("imageUrl");
  if (price === undefined) faults.push("price");
  if (faults.length || price === undefined) return { faults };
  return {
    item: {
      title: form.title,
      url,
      imageUrl,
      price,
      note: form.note,
      priority: wanted.indexOf(form.priority) + 1,
      quantity: Number(form.quantity),
    },
  };
}

/** The shop as people call it. */
export const shopName = (url: string) => new URL(url).hostname.replace(/^www\./, "");
