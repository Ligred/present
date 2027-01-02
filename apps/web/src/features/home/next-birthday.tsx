import type { Person, ReaderItem } from "@present/contracts";
import { Link } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { useList, useListsOf } from "../../api/wishlists.js";
import { daysLeft, nextBirthday } from "../groups/birthday.js";
import { Icon } from "../shell/icons.js";
import { useToday } from "../shell/use-today.js";
import { Avatar } from "../ui/avatar.js";
import { firstToOpen } from "../wishlists/first-list.js";
import { Photo } from "../wishlists/photo.js";

const picturesShown = 3;

/** The nearest birthday, with the wishes that wait for it. It leads to that person's lists. */
export function NextBirthday({ person }: { person: Person }) {
  const { t } = useTranslation();
  const { covers, words } = useWishes(person);
  const { date, days } = nextBirthday(person.birthday ?? { day: 1, month: 1 }, useToday());

  return (
    <Link
      to="/people/$userId"
      params={{ userId: person.userId }}
      // the height stays while pictures load, and is the same without any
      className="relative flex h-80 items-end overflow-hidden rounded-card bg-[#2b2b30] text-white shadow-hero md:h-105 lg:h-155"
    >
      {covers.length > 0 ? (
        <Collage covers={covers} />
      ) : (
        <Avatar person={person} className="absolute top-5 right-5 size-20 text-heading" />
      )}
      <span className="absolute inset-0 bg-linear-to-t from-black/85 via-black/60 via-45% to-transparent" />
      <span className="absolute top-4 left-4 rounded-pill bg-badge px-3 py-1.5 text-caption font-extrabold text-on-badge">
        {daysLeft(t, days)}
      </span>
      <span className="relative min-w-0 flex-1 p-5">
        <span className="line-clamp-2 text-hero leading-tight font-extrabold tracking-tight break-words">
          {person.displayName}
        </span>
        <span className="mt-1 block text-small font-semibold">
          {t("home.birthday", { date: useDayWords()(date) })}
        </span>
        {/* always a line, so nothing moves when the answer comes */}
        <span className="line-clamp-1 min-h-5 text-small font-semibold">{words}</span>
      </span>
      <span className="relative mr-4 mb-5 flex size-12 shrink-0 items-center justify-center rounded-pill bg-badge text-on-badge">
        <Icon name="forward" />
      </span>
    </Link>
  );
}

function useDayWords() {
  const { i18n } = useTranslation();
  const format = new Intl.DateTimeFormat(i18n.language, {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  return (date: number) => format.format(date);
}

/** What waits on the list that the link opens. */
function useWishes({ userId }: Person) {
  const { t } = useTranslation();
  const lists = useListsOf(userId);
  const first = firstToOpen(lists.data ?? []);
  const list = useList(first?.id);
  if (lists.data && !first) return { covers: [], words: t("home.noLists") };
  if (list.data?.role !== "reader") return { covers: first?.covers ?? [], words: undefined };
  return { covers: picturesOf(list.data.items), words: wordsFor(t, list.data.items) };
}

const isFree = (item: ReaderItem) => item.left > 0;

const wordsFor = (t: TFunction, items: ReaderItem[]) =>
  items.length
    ? [
        t("lists.items", { count: items.length }),
        t("home.free", { count: items.filter(isFree).length }),
      ].join(", ")
    : t("list.noWishes");

/** What is still free is worth more to see than what somebody has already. */
const picturesOf = (items: ReaderItem[]) =>
  items
    .toSorted((a, b) => Number(isFree(b)) - Number(isFree(a)))
    .flatMap((item) => item.imageUrl ?? [])
    .slice(0, picturesShown);

/** One, two or three pictures side by side, the first one the largest. */
function Collage({ covers }: { covers: string[] }) {
  return (
    <span
      className={`absolute inset-0 grid gap-0.5 ${covers.length > 1 ? "grid-cols-[1.5fr_1fr]" : ""} ${covers.length > 2 ? "grid-rows-2" : ""}`}
    >
      {covers.map((url, index) => (
        <Photo
          key={`${index}-${url}`}
          url={url}
          className={`size-full min-h-0 ${index === 0 ? "row-span-full" : ""}`}
        />
      ))}
    </span>
  );
}
