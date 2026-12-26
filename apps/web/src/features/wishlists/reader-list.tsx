import type { ReaderItem, ReaderWishlist } from "@present/contracts";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { usePeople } from "../../api/groups.js";
import { useListsOf } from "../../api/wishlists.js";
import { ClaimPanel, useGiverWords } from "../gifting/claim-panel.js";
import { WishGone } from "../gifting/wish-gone.js";
import { BirthdayLine } from "../groups/person-line.js";
import { Screen } from "../shell/screen.js";
import { useFocusAfterRemoval } from "../ui/use-focus-after-removal.js";
import { useReaderAudienceWords } from "./audience-words.js";
import { EmptyList } from "./empty-list.js";
import { ReaderItems, type TileMark } from "./item-grid.js";

/** Someone else's list. A reader who came by link sees this one list and nothing more of them. */
export function ReaderList({ list }: { list: ReaderWishlist }) {
  const { t } = useTranslation();
  const people = usePeople();
  const words = useReaderAudienceWords();
  const [gone, setGone] = useState(false);
  const wishes = useFocusAfterRemoval<HTMLDivElement>(list.items.length);
  const connection = people.data?.find((person) => person.userId === list.owner.userId);

  return (
    <Screen title={t("list.of", { name: list.owner.displayName })} back="/people">
      {connection?.birthday && <BirthdayLine birthday={connection.birthday} />}
      {people.data && !connection && (
        <p className="mb-4 text-small text-muted">{t("list.byLink")}</p>
      )}
      {connection && <OtherLists ownerId={connection.userId} />}
      <h2 className="mt-4 text-title font-extrabold break-words">{list.title}</h2>
      {list.description && (
        <p className="mt-1 break-words whitespace-pre-line text-muted">{list.description}</p>
      )}
      <p className="mt-1 text-small break-words text-muted">
        {words(list.audience, list.owner.displayName)}{" "}
        {t("list.secret", { name: list.owner.displayName })}
      </p>
      <div ref={wishes} tabIndex={-1} className="mt-4 outline-none">
        <WishGone shown={gone} />
        {list.items.length ? (
          <Wishes items={list.items} owner={list.owner.displayName} onGone={setGone} />
        ) : (
          <EmptyList title={t("list.noWishes")} body={t("list.noWishesHint")} />
        )}
      </div>
    </Screen>
  );
}

/** The wishes with what is taken, and a filter for the free ones once something is. */
function Wishes({
  items,
  owner,
  onGone,
}: {
  items: ReaderItem[];
  owner: string;
  onGone: (gone: boolean) => void;
}) {
  const { t } = useTranslation();
  const mark = useMark();
  // chosen once, when the filter is pressed: a wish taken here must not vanish under its sheet
  const [free, setFree] = useState<string[]>();
  const filters = [
    { label: t("claim.all"), pressed: !free, choose: () => setFree(undefined) },
    {
      label: t("claim.free"),
      pressed: !!free,
      choose: () => setFree(items.filter((item) => item.left > 0).map((item) => item.id)),
    },
  ];
  const shown = free ? items.filter((item) => free.includes(item.id)) : items;

  return (
    <>
      {(free || items.some((item) => item.left === 0)) && (
        <div role="group" aria-label={t("claim.filter")} className="mb-4 flex gap-2">
          {filters.map((filter) => (
            <button
              key={filter.label}
              type="button"
              aria-pressed={filter.pressed}
              className="min-h-11 rounded-pill bg-soft px-4 text-small font-bold aria-pressed:bg-ink aria-pressed:text-bg"
              onClick={filter.choose}
            >
              {filter.label}
            </button>
          ))}
        </div>
      )}
      {shown.length === 0 && <p className="text-muted">{t("claim.noneFree")}</p>}
      <ReaderItems items={shown} mark={mark}>
        {(item) => <ClaimPanel item={item} owner={owner} onGone={onGone} />}
      </ReaderItems>
    </>
  );
}

function useMark() {
  const { t } = useTranslation();
  const givers = useGiverWords();

  return (item: ReaderItem): TileMark | undefined => {
    if (item.mine) return { tone: "mine", label: t(`claim.badge.${item.mine.status}`) };
    if (item.left === 0) return { tone: "taken", label: givers(item) };
    if (item.left === item.quantity) return undefined;
    return { tone: "left", label: t("claim.left", { left: item.left, wanted: item.quantity }) };
  };
}

/** The lists of the same person that are open to the caller, when there is a choice. */
function OtherLists({ ownerId }: { ownerId: string }) {
  const { t } = useTranslation();
  const lists = useListsOf(ownerId);
  if (!lists.data || lists.data.length < 2) return null;

  return (
    <nav aria-label={t("list.others")} className="mt-3">
      <ul className="flex flex-wrap gap-2">
        {lists.data.map((each) => (
          <li key={each.id} className="max-w-full">
            <Link
              to="/lists/$listId"
              params={{ listId: each.id }}
              className="flex min-h-11 items-center gap-2 rounded-pill bg-soft px-4 text-small font-bold aria-[current=page]:bg-ink aria-[current=page]:text-bg"
            >
              <span className="line-clamp-1 break-all">{each.title}</span>
              <span aria-hidden="true">{each.itemCount}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
