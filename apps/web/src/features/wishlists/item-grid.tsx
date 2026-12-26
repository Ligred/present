import type { Item } from "@present/contracts";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Sheet } from "../ui/sheet.js";
import { ItemDetails, PriceText } from "./item-details.js";
import { wantedAs } from "./item-values.js";
import { Photo } from "./photo.js";

export function ItemGrid({
  items,
  children,
}: {
  items: Item[];
  children: (item: Item) => ReactNode;
}) {
  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-5 md:grid-cols-3 lg:grid-cols-4 min-[1440px]:grid-cols-6">
      {items.map((item) => (
        <li key={item.id} className="min-w-0">
          {children(item)}
        </li>
      ))}
    </ul>
  );
}

export const tileClass = "block w-full text-left";

export function Tile({ item }: { item: Item }) {
  const { t } = useTranslation();

  return (
    <>
      <span className="relative block">
        <Photo url={item.imageUrl} className="aspect-square rounded-photo" />
        {wantedAs(item.priority) === "high" && (
          <span className="absolute bottom-2 left-2 rounded-pill bg-badge px-2.5 py-1 text-caption font-extrabold text-on-badge">
            {t("item.wanted.high")}
          </span>
        )}
      </span>
      <span className="mt-2 line-clamp-2 text-small font-semibold break-words">{item.title}</span>
      <span className="block font-extrabold">
        <PriceText item={item} />
      </span>
    </>
  );
}

/** The wishes of someone else: a tile opens the details. */
export function ReaderItems({ items, footer }: { items: Item[]; footer?: ReactNode }) {
  return (
    <ItemGrid items={items}>
      {(item) => (
        <Sheet trigger={<Tile item={item} />} className={tileClass} title={item.title}>
          {() => (
            <>
              <ItemDetails item={item} />
              {footer}
            </>
          )}
        </Sheet>
      )}
    </ItemGrid>
  );
}
