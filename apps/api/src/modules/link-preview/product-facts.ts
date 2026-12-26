import {
  createItemSchema,
  isVisible,
  priceOf,
  stripFormat,
  titleMaxLength,
  type LinkPreview,
} from "@present/contracts";
import { Parser } from "htmlparser2";
import { plainAmount } from "./plain-amount.js";

/** What a page says about itself, as it was written. */
interface Said {
  title: string;
  /** By property, name or itemprop; the first one of each counts. */
  meta: Map<string, string>;
  /** The pieces of JSON-LD. */
  data: string[];
}

/** Title, picture and price of the product on a page, as far as they are given (US7.1). */
export function productFacts(html: string, url: URL): LinkPreview {
  const said = whatIsSaid(html);
  // all from one product: the name of one and the price of another are worse than none
  const [product = {}] = said.data.flatMap(productsIn);
  const { meta } = said;
  const titles = [product.name, meta.get("og:title"), meta.get("twitter:title"), said.title];
  const images = [
    meta.get("og:image:secure_url"),
    meta.get("og:image"),
    meta.get("og:image:url"),
    ...picturesIn(product.image),
    meta.get("twitter:image"),
    meta.get("image"),
  ];
  const prices = [
    ...pricesIn(product.offers),
    [meta.get("product:price:amount"), meta.get("product:price:currency")],
    [meta.get("og:price:amount"), meta.get("og:price:currency")],
    [meta.get("price"), meta.get("pricecurrency")],
  ] as const;
  return {
    title: firstOf(titles, toTitle),
    imageUrl: firstOf(images, (image) => toImage(image, url)),
    price: firstOf(prices, ([amount, currency]) => toPrice(amount, currency)),
  };
}

function firstOf<Raw, Value>(raws: readonly Raw[], read: (raw: Raw) => Value | null) {
  for (const raw of raws) {
    const value = read(raw);
    if (value !== null) return value;
  }
  return null;
}

/** What a tag says in its attributes: `<meta>`, or any tag with microdata. */
function keep(meta: Said["meta"], attributes: Record<string, string>) {
  const { property, itemprop, name, content } = attributes;
  const key = (property ?? itemprop ?? name)?.toLowerCase();
  if (key && content?.trim() && !meta.has(key)) meta.set(key, content.trim());
}

const isData = ({ type = "" }: Record<string, string>) => /^application\/ld\+json\b/i.test(type);

// a tag costs the parser as much as it has open around it, so a page of nothing but open tags
// would stop the server for half a minute; no real page comes near this
const maxDepth = 300;
const sliceSize = 16 * 1024;

function whatIsSaid(html: string): Said {
  const said: Said = { title: "", meta: new Map(), data: [] };
  // drawings have titles too
  let drawings = 0;
  let depth = 0;
  let inside: "title" | "data" | undefined;
  const parser = new Parser({
    onopentag(name, attributes) {
      depth += 1;
      if (name === "svg") drawings += 1;
      if (name === "title" && !drawings && !said.title) inside = "title";
      if (name === "script" && isData(attributes)) {
        inside = "data";
        said.data.push("");
      }
      keep(said.meta, attributes);
    },
    ontext(text) {
      if (inside === "title") said.title += text;
      if (inside === "data") said.data.push((said.data.pop() ?? "") + text);
    },
    onclosetag(name) {
      depth -= 1;
      if (name === "svg") drawings -= 1;
      inside = undefined;
    },
  });
  for (let at = 0; at < html.length && depth <= maxDepth; at += sliceSize) {
    parser.write(html.slice(at, at + sliceSize));
  }
  // what is left in the parser, unless it was given up on
  if (depth <= maxDepth) parser.end();
  return said;
}

type Thing = Record<string, unknown>;
const isThing = (value: unknown): value is Thing => typeof value === "object" && value !== null;
const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : [value]);

const isProduct = (type: unknown) => typeof type === "string" && /(^|[/#:])Product$/.test(type);

/** The products in one piece of JSON-LD: on its own, in a list, or in a graph. */
function productsIn(json: string): Thing[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return [];
  }
  return listOf(parsed)
    .flatMap((each) => (isThing(each) && "@graph" in each ? listOf(each["@graph"]) : [each]))
    .filter(isThing)
    .filter((thing) => listOf(thing["@type"]).some(isProduct));
}

const picturesIn = (image: unknown) =>
  listOf(image).map((each) => (isThing(each) ? (each.url ?? each.contentUrl) : each));

/** An offer, several, or a range that starts somewhere; the price can stand one level deeper. */
const pricesIn = (offers: unknown) =>
  listOf(offers)
    .filter(isThing)
    .flatMap((offer) => [offer, ...listOf(offer.priceSpecification).filter(isThing)])
    .map(({ price, lowPrice, priceCurrency }) => [price ?? lowPrice, priceCurrency] as const);

/** Some shops write `&quot;` also where nothing reads it as HTML. */
function withoutEntities(text: string): string {
  if (!/&#?\w+;/.test(text)) return text;
  let plain = "";
  const parser = new Parser({ ontext: (part) => (plain += part) });
  // here `<` is a character and starts no tag
  parser.end(text.replaceAll("<", "&lt;"));
  return plain;
}

function toTitle(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = withoutEntities(value.slice(0, 1000)).replace(/[\p{Cc}\s]+/gu, " ");
  const short = Array.from(stripFormat(text).trim()).slice(0, titleMaxLength).join("").trim();
  return isVisible(short) ? short : null;
}

function toImage(value: unknown, base: URL): string | null {
  if (typeof value !== "string" || !value.trim() || !URL.canParse(value, base)) return null;
  const { success, data } = createItemSchema.shape.imageUrl.safeParse(new URL(value, base).href);
  return success ? (data ?? null) : null;
}

/** Zero is what shops write for something they do not sell now. */
function toPrice(amount: unknown, currency: unknown) {
  if (typeof amount !== "string" && typeof amount !== "number") return null;
  const text = plainAmount(String(amount));
  if (!text || typeof currency !== "string") return null;
  const price = priceOf(text, currency.trim().toUpperCase());
  return price?.minor ? price : null;
}
