import type { OwnWishlistSummary } from "@present/contracts";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useMyLists } from "../../api/wishlists.js";
import { Screen } from "../shell/screen.js";
import { softButton } from "../ui/buttons.js";
import { Failure } from "../ui/failure.js";
import { Loading } from "../ui/loading.js";
import { Rising } from "../ui/rising.js";
import { useAudienceWords } from "./audience-words.js";
import { EmptyList } from "./empty-list.js";
import { NewList } from "./new-list.js";
import { Photo } from "./photo.js";

export function ListsScreen() {
  const { t } = useTranslation();
  const lists = useMyLists();

  return (
    <Screen
      title={t("lists.title")}
      width="page"
      action={<NewList trigger={t("list.new")} className={softButton} />}
    >
      <Failure error={lists.error} onRetry={() => void lists.refetch()} />
      {lists.isPending && <Loading shape="cards" />}
      {lists.data?.length === 0 && (
        <EmptyList title={t("lists.empty")} body={t("lists.emptyHint")} />
      )}
      <Rising className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {lists.data?.map((list) => (
          <li key={list.id}>
            <ListCard list={list} />
          </li>
        ))}
      </Rising>
    </Screen>
  );
}

function ListCard({ list }: { list: OwnWishlistSummary }) {
  const { t } = useTranslation();
  const words = useAudienceWords();

  return (
    <Link
      to="/lists/$listId"
      params={{ listId: list.id }}
      className="block rounded-card bg-soft p-1.5 transition-transform duration-250 ease-sheet hover:-translate-y-1"
    >
      <Covers urls={list.covers} />
      <span className="flex items-center gap-3 px-3 py-2.5">
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 font-bold break-words">{list.title}</span>
          <span className="line-clamp-2 text-small break-words text-muted">
            {words(list.audience)}
          </span>
        </span>
        <span className="text-small font-bold">{t("lists.items", { count: list.itemCount })}</span>
      </span>
    </Link>
  );
}

function Covers({ urls }: { urls: string[] }) {
  return (
    <span className="flex h-32 gap-1 overflow-hidden rounded-photo">
      {urls.length ? (
        urls.map((url, index) => (
          // two items may share a picture, and the order is all that tells them apart
          // oxlint-disable-next-line react/no-array-index-key
          <Photo key={`${index}-${url}`} url={url} className="min-w-0 flex-1" />
        ))
      ) : (
        <Photo url={null} className="flex-1" />
      )}
    </span>
  );
}
