import { createItemSchema, type CreateItem, type Item, type LinkPreview } from "@present/contracts";
import { readableHost } from "./host-name.js";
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

/**
 * People copy addresses without the scheme; `host:8080` has a port, not a scheme. A word with no
 * dot in it is no address, and it stays as it is to be refused.
 */
export function typedAddress(text: string): string | null {
  const value = text.trim();
  if (!value) return null;
  const isWhole = /^[a-z][a-z\d+.-]*:(?!\d)/i.test(value);
  const hasDot = /^(?:\/\/)?[^/?#]*[^/?#.]\.[^/?#.]/.test(value);
  return isWhole || !hasDot ? value : `https://${value}`;
}

const isWebAddress = (value: string | null) =>
  value === null || createItemSchema.shape.url.safeParse(value).success;

/** A typed address once it can be opened, for the preview of a photo or of a page. */
export function webAddress(text: string): string | null {
  const url = typedAddress(text);
  return isWebAddress(url) ? url : null;
}

/** What a page can say about a wish, as the form holds it. */
type Filled = Pick<ItemForm, "title" | "imageUrl" | "price" | "currency">;
export const nothingFilled: Filled = { title: "", imageUrl: "", price: "", currency: "" };

/** A page that could not be read. */
export const nothingSaid: LinkPreview = { title: null, imageUrl: null, price: null };

const toFilled = ({ title, imageUrl, price }: LinkPreview): Filled => ({
  title: title ?? "",
  imageUrl: imageUrl ?? "",
  price: typedPrice(price),
  currency: price?.currency ?? "",
});

/**
 * The form with what a page says. What the person typed stays; what the page before this one
 * said does not, or the photo of one thing would stay beside the name of another.
 */
export function fillIn(form: ItemForm, before: Filled, page: LinkPreview) {
  const said = toFilled(page);
  const isFree = (name: "title" | "imageUrl" | "price") =>
    !form[name].trim() || form[name] === before[name];
  const filled: ItemForm = {
    ...form,
    ...(isFree("title") && { title: said.title }),
    ...(isFree("imageUrl") && { imageUrl: said.imageUrl }),
    // the currency belongs to the price
    ...(isFree("price") && { price: said.price, currency: said.currency || form.currency }),
  };
  return { form: filled, said };
}

/** Whether a page changed anything that a person can see. */
export const isSame = (one: ItemForm, other: ItemForm): boolean =>
  (["title", "imageUrl", "price", "currency"] as const).every((name) => one[name] === other[name]);

/** The item to send, or the fields that cannot be sent as they are. */
export function toItem(form: ItemForm): { item: CreateItem } | { faults: FaultyField[] } {
  const url = typedAddress(form.url);
  const imageUrl = typedAddress(form.imageUrl);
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
export const shopName = (url: string) => readableHost(new URL(url).hostname.replace(/^www\./, ""));
