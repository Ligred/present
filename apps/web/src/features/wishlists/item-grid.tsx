import type { Item } from "@present/contracts";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Sheet } from "../ui/sheet.js";
import { Rising } from "../ui/rising.js";
import { ItemDetails, PriceText } from "./item-details.js";
import { wantedAs } from "./item-values.js";
import { Photo } from "./photo.js";

export function ItemGrid<Wish extends Item>({
  items,
  children,
}: {
  items: Wish[];
  children: (item: Wish) => ReactNode;
}) {
  return (
    <Rising className="grid grid-cols-2 gap-x-3 gap-y-5 md:grid-cols-3 lg:grid-cols-4 lg:gap-x-5 min-[90rem]:grid-cols-6">
      {items.map((item) => (
        <li key={item.id} className="min-w-0">
          {children(item)}
        </li>
      ))}
    </Rising>
  );
}

export const tileClass = "group/tile block w-full text-left";

/** What a reader sees on a tile that is not simply free. */
export interface TileMark {
  tone: "mine" | "taken" | "left";
  label: string;
}

const photoTone = {
  mine: "ring-3 ring-ok ring-offset-2 ring-offset-bg",
  taken: "opacity-60 grayscale",
  left: "",
};

export function Tile({
  item,
  mark,
  own = false,
}: {
  item: Item;
  mark?: TileMark | undefined;
  own?: boolean;
}) {
  const { t } = useTranslation();
  const wanted =
    wantedAs(item.priority) === "high"
      ? t(own ? "item.wanted.high" : "item.theyWant.high")
      : undefined;
  // whose it is matters more than how much it is wanted
  const badge = mark?.label ?? wanted;

  return (
    <>
      <span className="relative block">
        <Photo
          url={item.imageUrl}
          className={`aspect-square rounded-photo *:transition-transform *:duration-500 *:ease-sheet group-hover/tile:*:scale-105 ${mark ? photoTone[mark.tone] : ""}`}
        />
        {badge && (
          <span className="absolute bottom-2 left-2 line-clamp-2 max-w-[calc(100%-1rem)] animate-pop rounded-button bg-badge px-2.5 py-1 text-caption font-extrabold break-words text-on-badge">
            {badge}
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

/** The wishes of someone else: a tile opens the details, and what can be done under them. */
export function ReaderItems<Wish extends Item>({
  items,
  mark,
  children,
}: {
  items: Wish[];
  mark?: (item: Wish) => TileMark | undefined;
  children: (item: Wish, close: () => void) => ReactNode;
}) {
  return (
    <ItemGrid items={items}>
      {(item) => (
        <Sheet
          trigger={<Tile item={item} mark={mark?.(item)} />}
          className={tileClass}
          title={item.title}
        >
          {(close) => (
            <>
              <ItemDetails item={item} />
              {children(item, close)}
            </>
          )}
        </Sheet>
      )}
    </ItemGrid>
  );
}
