import type { Item } from "@present/contracts";
import { useTranslation } from "react-i18next";
import { Icon } from "../shell/icons.js";
import { Avatar, type Face } from "../ui/avatar.js";
import { shopName, wantedAs } from "./item-values.js";
import { formatPrice } from "./money.js";
import { Photo } from "./photo.js";

export function PriceText({ item }: { item: Pick<Item, "price"> }) {
  const { i18n } = useTranslation();
  return item.price && formatPrice(item.price, i18n.language);
}

/**
 * What stands under the name of a wish: everything a reader needs to pick the right thing in the
 * shop. Without an owner it is the reader's own.
 */
export function ItemDetails({ item, owner }: { item: Item; owner?: Face }) {
  return (
    <div className="mb-4 space-y-3">
      <Tags item={item} own={!owner} />
      {/* for one's own there is a row that leads to the shop */}
      <PriceLine price={item.price} url={owner ? item.url : null} />
      {item.note && (
        <div className="flex gap-2.5 text-small font-semibold text-muted">
          {owner && <Avatar person={owner} className="size-7 text-label" />}
          <p className="min-w-0 pt-1 break-words whitespace-pre-line">{item.note}</p>
        </div>
      )}
    </div>
  );
}

/** What is out of the ordinary: wanted more or less than the rest, or more than one. */
function Tags({ item, own }: { item: Item; own: boolean }) {
  const { t } = useTranslation();
  const wanted = wantedAs(item.priority);
  const isUsual = !wanted || wanted === "normal";
  if (isUsual && item.quantity === 1) return null;

  return (
    <p className="flex flex-wrap gap-2 text-caption font-bold *:rounded-pill *:bg-soft *:px-2.5 *:py-1">
      {!isUsual && (
        <span className={wanted === "high" ? "text-hot" : ""}>
          {t(`item.${own ? "wanted" : "theyWant"}.${wanted}`)}
        </span>
      )}
      {item.quantity > 1 && <span>{t("item.pieces", { count: item.quantity })}</span>}
    </p>
  );
}

/** The short form for someone who has chosen it already: the picture, the price and the shop. */
export function ItemFacts({ item }: { item: Pick<Item, "imageUrl" | "price" | "url"> }) {
  return (
    <div className="mb-2 space-y-3">
      <Photo url={item.imageUrl} className="h-56 rounded-photo [&>img]:animate-settle" />
      <PriceLine price={item.price} url={item.url} />
    </div>
  );
}

/** What it costs, and the shop on the other side. */
function PriceLine({ price, url }: Pick<Item, "price" | "url">) {
  const { t } = useTranslation();
  if (!price && !url) return null;
  const shop = url && shopName(url);

  return (
    <div className="flex items-center justify-between gap-4">
      {price && (
        <strong className="shrink-0 text-sheet font-extrabold">
          <PriceText item={{ price }} />
        </strong>
      )}
      {url && (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={t("item.openShop", { shop })}
          className="flex min-h-11 min-w-0 items-center gap-1.5 text-small font-extrabold underline underline-offset-3 [&>svg]:size-5"
        >
          <span className="min-w-0 break-all">{shop}</span>
          <Icon name="external" />
        </a>
      )}
    </div>
  );
}
