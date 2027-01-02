import type { Item } from "@present/contracts";
import { useTranslation } from "react-i18next";
import { shopName, wantedAs } from "./item-values.js";
import { formatPrice } from "./money.js";
import { Photo } from "./photo.js";

export function PriceText({ item }: { item: Pick<Item, "price"> }) {
  const { i18n } = useTranslation();
  return item.price && formatPrice(item.price, i18n.language);
}

/** Everything a reader needs to pick the right thing in the shop; the owner sees it as their own. */
export function ItemDetails({ item, own = false }: { item: Item; own?: boolean }) {
  const { t } = useTranslation();
  const priority = wantedAs(item.priority);

  return (
    <div className="mb-4 space-y-3">
      <Photo url={item.imageUrl} className="h-56 rounded-photo [&>img]:animate-settle" />
      <p className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Price item={item} />
        {priority && (
          <span className="rounded-pill bg-soft px-3 py-1 text-small font-bold">
            {t(`item.${own ? "wanted" : "theyWant"}.${priority}`)}
          </span>
        )}
        {item.quantity > 1 && <span>{t("item.pieces", { count: item.quantity })}</span>}
      </p>
      {item.note && <p className="break-words whitespace-pre-line text-muted">{item.note}</p>}
      {/* the owner has a row for it */}
      {!own && <ShopLink url={item.url} />}
    </div>
  );
}

/** The short form for someone who has chosen it already: the picture, the price and the shop. */
export function ItemFacts({ item }: { item: Pick<Item, "imageUrl" | "price" | "url"> }) {
  return (
    <div className="mb-2 space-y-3">
      <Photo url={item.imageUrl} className="h-56 rounded-photo [&>img]:animate-settle" />
      {item.price && (
        <p>
          <Price item={item} />
        </p>
      )}
      <ShopLink url={item.url} />
    </div>
  );
}

const Price = ({ item }: { item: Pick<Item, "price"> }) => (
  <strong className="text-lead font-extrabold">
    <PriceText item={item} />
  </strong>
);

function ShopLink({ url }: { url: string | null }) {
  const { t } = useTranslation();
  return url ? (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="flex min-h-11 items-center font-bold break-all underline underline-offset-4"
    >
      {t("item.openShop", { shop: shopName(url) })}
    </a>
  ) : null;
}
