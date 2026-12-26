import type { Person } from "@present/contracts";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useList, useListsOf } from "../../api/wishlists.js";
import { nextBirthday } from "../groups/birthday.js";
import { Avatar } from "../ui/avatar.js";
import { Photo } from "../wishlists/photo.js";

const picturesShown = 3;

/** The nearest birthday, with the wishes that wait for it. It leads to that person's lists. */
export function NextBirthday({ person }: { person: Person }) {
  const { t } = useTranslation();
  const { covers, words } = useWishes(person);
  const { date, days } = nextBirthday(person.birthday ?? { day: 1, month: 1 });

  return (
    <Link
      to="/people/$userId"
      params={{ userId: person.userId }}
      // the height stays while pictures load, and is the same without any
      className="relative mb-6 flex h-80 items-end overflow-hidden rounded-card bg-[#2b2b30] text-white shadow-hero md:h-96"
    >
      {covers.length > 0 ? (
        <Collage covers={covers} />
      ) : (
        <Avatar person={person} className="absolute top-5 right-5 size-20 text-heading" />
      )}
      <span className="absolute inset-0 bg-linear-to-t from-black/85 via-black/60 via-45% to-transparent" />
      <span className="absolute top-4 left-4 rounded-pill bg-badge px-3 py-1.5 text-caption font-extrabold text-on-badge">
        {days < 2 ? t(days ? "home.tomorrow" : "people.today") : t("home.inDays", { days })}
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

/** What waits on the list that the link opens: the first one that the caller can read. */
function useWishes({ userId }: Person) {
  const { t } = useTranslation();
  const lists = useListsOf(userId);
  const first = lists.data?.[0];
  const list = useList(first?.id);
  if (lists.data && !first) return { covers: [], words: t("home.noLists") };
  if (list.data?.role !== "reader") return { covers: first?.covers ?? [], words: undefined };
  const { items } = list.data;
  return {
    // what is still free is worth more to see than what somebody has already
    covers: items
      .toSorted((a, b) => Number(b.left > 0) - Number(a.left > 0))
      .flatMap((item) => item.imageUrl ?? [])
      .slice(0, picturesShown),
    words: items.length
      ? t("home.wishes", {
          total: items.length,
          free: items.filter((item) => item.left > 0).length,
        })
      : t("list.noWishes"),
  };
}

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
