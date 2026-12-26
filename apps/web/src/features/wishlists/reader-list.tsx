import type { ReaderWishlist } from "@present/contracts";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { usePeople } from "../../api/groups.js";
import { useListsOf } from "../../api/wishlists.js";
import { BirthdayLine } from "../groups/person-line.js";
import { Screen } from "../shell/screen.js";
import { EmptyList } from "./empty-list.js";
import { ReaderItems } from "./item-grid.js";

/** Someone else's list. A reader who came by link sees this one list and nothing more of them. */
export function ReaderList({ list }: { list: ReaderWishlist }) {
  const { t } = useTranslation();
  const people = usePeople();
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
      <div className="mt-4">
        {list.items.length ? (
          <ReaderItems items={list.items} />
        ) : (
          <EmptyList title={t("list.noWishes")} body={t("list.noWishesHint")} />
        )}
      </div>
    </Screen>
  );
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
