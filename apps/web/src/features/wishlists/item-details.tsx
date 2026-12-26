import type { Item } from "@present/contracts";
import { useTranslation } from "react-i18next";
import { shopName, wantedAs } from "./item-values.js";
import { formatPrice } from "./money.js";
import { Photo } from "./photo.js";

export function PriceText({ item }: { item: Item }) {
  const { i18n } = useTranslation();
  return item.price && formatPrice(item.price, i18n.language);
}

/** Everything a reader needs to pick the right thing in the shop. */
export function ItemDetails({ item }: { item: Item }) {
  const { t } = useTranslation();
  const priority = wantedAs(item.priority);

  return (
    <div className="mb-4 space-y-3">
      <Photo url={item.imageUrl} className="h-56 rounded-photo" />
      <p className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <strong className="text-lead font-extrabold">
          <PriceText item={item} />
        </strong>
        {priority && (
          <span className="rounded-pill bg-soft px-3 py-1 text-small font-bold">
            {t(`item.wanted.${priority}`)}
          </span>
        )}
        {item.quantity > 1 && <span>{t("item.pieces", { total: item.quantity })}</span>}
      </p>
      {item.note && <p className="break-words whitespace-pre-line text-muted">{item.note}</p>}
      {item.url && (
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-11 items-center font-bold break-all underline underline-offset-4"
        >
          {t("item.openShop", { shop: shopName(item.url) })}
        </a>
      )}
    </div>
  );
}
