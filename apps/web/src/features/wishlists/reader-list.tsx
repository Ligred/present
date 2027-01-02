import type { Person, PersonCard, ReaderItem, ReaderWishlist } from "@present/contracts";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { usePeople } from "../../api/groups.js";
import { useListsOf } from "../../api/wishlists.js";
import { ClaimPanel, useGiverWords } from "../gifting/claim-panel.js";
import { WishGone } from "../gifting/wish-gone.js";
import { BirthdayLine } from "../groups/person-line.js";
import { StartPool, usePoolRecipient } from "../pools/start-pool.js";
import { Icon } from "../shell/icons.js";
import { Screen } from "../shell/screen.js";
import { Faces } from "../ui/faces.js";
import { Segments } from "../ui/segments.js";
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
  const recipient = usePoolRecipient(list.owner.userId);

  return (
    <Screen
      title={t("list.of", { name: list.owner.displayName })}
      face={list.owner}
      about={connection?.birthday && <BirthdayLine birthday={connection.birthday} between=", " />}
      width="wishes"
      back={{ to: "/people" }}
    >
      <div className="mb-4 flex items-center gap-2.5 rounded-button bg-soft px-3.5 py-2.5 text-caption font-bold">
        <Icon name="lock" />
        <p className="min-w-0 flex-1 break-words">
          {people.data && !connection && `${t("list.byLink")} `}
          {words(list.audience, list.owner.displayName)}{" "}
          {t("list.secret", { name: list.owner.displayName })}
        </p>
        {/* the edge between two faces has the color of what is under them */}
        <span className="[--bg:var(--soft)]">
          <Faces people={readersIn(list, people.data ?? [])} />
        </span>
      </div>
      {connection && <OtherLists ownerId={connection.userId} />}
      <h2 className="mt-4 text-title font-extrabold break-words">{list.title}</h2>
      {list.description && (
        <p className="mt-1 break-words whitespace-pre-line text-muted">{list.description}</p>
      )}
      <div ref={wishes} tabIndex={-1} className="mt-4 outline-none">
        <WishGone shown={gone} />
        {list.items.length ? (
          <Wishes items={list.items} owner={list.owner} onGone={setGone} />
        ) : (
          <EmptyList title={t("list.noWishes")} body={t("list.noWishesHint")} />
        )}
      </div>
      {recipient && (
        <div className="mt-8">
          <StartPool recipient={recipient} />
        </div>
      )}
    </Screen>
  );
}

const shownFaces = 3;

/** The first few people of the groups that the list is open to; nobody where it names no group. */
export function readersIn({ audience, owner }: ReaderWishlist, people: Person[]): Person[] {
  if (audience.visibility !== "selected") return [];
  const named = audience.groups.map((group) => group.id);
  return people
    .filter(
      ({ userId, groups }) =>
        userId !== owner.userId && groups.some((group) => named.includes(group.id)),
    )
    .slice(0, shownFaces);
}

type Filter = "all" | "free" | "together";

const matches: Record<Filter, (item: ReaderItem) => boolean> = {
  all: () => true,
  free: (item) => item.left > 0,
  together: (item) => item.pool !== null,
};

/** The chosen filter, offered once something is taken; pools only where there are some. */
function useFilter(items: ReaderItem[]) {
  // chosen once, when the filter is pressed: a wish taken here must not vanish under its sheet
  const [chosen, setChosen] = useState<{ filter: Filter; ids: string[] }>();
  const filter = chosen?.filter ?? "all";
  const choose = (next: Filter) =>
    setChosen(
      next === "all"
        ? undefined
        : { filter: next, ids: items.filter(matches[next]).map((item) => item.id) },
    );
  const offered: Filter[] = ["all", "free"];
  if (filter === "together" || items.some(matches.together)) offered.push("together");
  return {
    filter,
    choose,
    offered: chosen || items.some((item) => item.left === 0) ? offered : [],
    shown: chosen ? items.filter((item) => chosen.ids.includes(item.id)) : items,
  };
}

/** The wishes with what is taken, and a filter once something is. */
function Wishes({
  items,
  owner,
  onGone,
}: {
  items: ReaderItem[];
  owner: PersonCard;
  onGone: (gone: boolean) => void;
}) {
  const { t } = useTranslation();
  const mark = useMark();
  const { filter, choose, offered, shown } = useFilter(items);

  return (
    <>
      {offered.length > 0 && (
        <Segments
          label={t("claim.filter")}
          options={offered.map((value) => ({ value, label: t(`claim.${value}`) }))}
          value={filter}
          onChange={choose}
        />
      )}
      {shown.length === 0 && (
        <p className="text-muted">
          {t(filter === "together" ? "claim.noneTogether" : "claim.noneFree")}
        </p>
      )}
      <ReaderItems items={shown} owner={owner} mark={mark}>
        {(item, close) => <ClaimPanel item={item} owner={owner} onGone={onGone} close={close} />}
      </ReaderItems>
    </>
  );
}

function useMark() {
  const { t } = useTranslation();
  const givers = useGiverWords();

  return (item: ReaderItem): TileMark | undefined => {
    if (item.pool) {
      return item.pool.mine
        ? { tone: "left", label: t("claim.together"), faces: item.pool.mine.faces }
        : { tone: "taken", label: t("pool.badge") };
    }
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
              // one step back leads away from this person, however many lists were looked at
              replace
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
