import type { Item, PersonCard } from "@present/contracts";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Icon, type IconName } from "../shell/icons.js";
import type { Face } from "../ui/avatar.js";
import { Faces } from "../ui/faces.js";
import { Rising } from "../ui/rising.js";
import { Sheet } from "../ui/sheet.js";
import { tilePhoto, tiles } from "../ui/tiles.js";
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
    <Rising className={tiles}>
      {items.map((item) => (
        <li key={item.id} className="min-w-0">
          {children(item)}
        </li>
      ))}
    </Rising>
  );
}

/** What a reader sees on a tile that is not simply free. */
export interface TileMark {
  tone: "mine" | "taken" | "left";
  label: string;
  /** Who buys it together with the reader. */
  faces?: PersonCard[];
}

/** An owner is shown the wish alone: how it stands has no way in here (FR-002). */
type Whose =
  | { own: true; owner?: never; mark?: never }
  | { own?: false; owner?: Face; mark?: TileMark | undefined };

const unavailable = "grayscale";

export function Tile({ item, mark, own }: { item: Item } & Whose) {
  const { t } = useTranslation();

  return (
    <>
      <span className="relative block">
        <Photo
          url={item.imageUrl}
          className={`${tilePhoto} *:transition-transform *:duration-500 *:ease-sheet group-hover/tile:*:scale-105 ${mark?.tone === "taken" ? `opacity-60 ${unavailable}` : ""}`}
        />
        {mark?.tone === "mine" && (
          <span className="absolute inset-0 rounded-photo inset-ring-3 inset-ring-ok" />
        )}
        {mark && (
          <Badge
            className={`top-2.5 ${mark.tone === "mine" ? "bg-ok text-white" : "bg-badge text-on-badge"}`}
            icon={mark.tone === "mine" ? "check" : undefined}
            faces={mark.faces}
          >
            {mark.label}
          </Badge>
        )}
        {wantedAs(item.priority) === "high" && (
          <Badge className="bottom-2.5 bg-badge text-on-badge" icon="star">
            {t(own ? "item.wanted.high" : "item.theyWant.high")}
          </Badge>
        )}
      </span>
      <span className="mt-2 line-clamp-2 text-small font-semibold break-words">{item.title}</span>
      <span className="block font-extrabold">
        <PriceText item={item} />
      </span>
    </>
  );
}

const Badge = ({
  className,
  icon,
  faces,
  children,
}: {
  className: string;
  icon: IconName | undefined;
  faces?: PersonCard[] | undefined;
  children: string;
}) => (
  <span
    className={`absolute left-2.5 flex max-w-[calc(100%-1.25rem)] animate-pop items-center gap-1 rounded-button px-2.5 py-1 text-caption font-extrabold [&>svg]:size-3.5 ${className}`}
  >
    {icon && <Icon name={icon} />}
    {/* the edge between two faces has the color of the badge */}
    {faces && (
      <span className="-ml-1 [--bg:white]">
        <Faces people={faces} tiny />
      </span>
    )}
    <span className="line-clamp-2 min-w-0 break-words">{children}</span>
  </span>
);

/** A tile that opens the wish: its photo, its facts and, under them, what can be done with it. */
export function WishSheet({
  item,
  children,
  ...whose
}: { item: Item; children: (close: () => void) => ReactNode } & Whose &
  // a wish of nobody would be told as one's own
  ({ own: true } | { owner: Face })) {
  const { owner, mark } = whose;

  return (
    <Sheet
      trigger={<Tile item={item} {...whose} />}
      className="group/tile block w-full text-left"
      title={item.title}
      size="wish"
      photo={
        <Photo
          big
          url={item.imageUrl}
          name={item.title}
          className={`size-full [&>img]:animate-settle ${mark?.tone === "taken" ? unavailable : ""}`}
        />
      }
    >
      {(close) => (
        <>
          <ItemDetails item={item} {...(owner && { owner })} />
          {children(close)}
        </>
      )}
    </Sheet>
  );
}

/** The wishes of someone else. */
export const ReaderItems = <Wish extends Item>({
  items,
  owner,
  mark,
  children,
}: {
  items: Wish[];
  owner: Face;
  mark?: (item: Wish) => TileMark | undefined;
  children: (item: Wish, close: () => void) => ReactNode;
}) => (
  <ItemGrid items={items}>
    {(item) => (
      <WishSheet item={item} owner={owner} mark={mark?.(item)}>
        {(close) => children(item, close)}
      </WishSheet>
    )}
  </ItemGrid>
);
