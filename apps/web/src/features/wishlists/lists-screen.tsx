import type { OwnWishlistSummary } from "@present/contracts";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useMe } from "../../api/me.js";
import { useMyLists } from "../../api/wishlists.js";
import { Screen } from "../shell/screen.js";
import { linkButton, softButton } from "../ui/buttons.js";
import { Failure } from "../ui/failure.js";
import { Loading } from "../ui/loading.js";
import { Rising } from "../ui/rising.js";
import { useAudienceWords } from "./audience-words.js";
import { EmptyList } from "./empty-list.js";
import { NewItem } from "./new-item.js";
import { NewList } from "./new-list.js";
import { Photo } from "./photo.js";

export function ListsScreen() {
  const { t } = useTranslation();
  const lists = useMyLists();
  // everyone else adds a wish with the create button (US8.8)
  const isGuest = useMe().data?.isGuest;
  // beside the buttons, so that a form stays when the first list comes from elsewhere
  const [making, setMaking] = useState<"list" | "wish">();
  const make = (what: "list" | "wish", label: string, className: string) => (
    <button
      type="button"
      aria-haspopup="dialog"
      className={className}
      onClick={() => setMaking(what)}
    >
      {label}
    </button>
  );
  const isEmpty = lists.data?.length === 0;

  return (
    <Screen
      title={t("lists.title")}
      width="page"
      action={!isEmpty && make("list", t("list.new"), softButton)}
    >
      <Failure error={lists.error} onRetry={() => void lists.refetch()} />
      {lists.isPending && <Loading shape="cards" />}
      {isEmpty && (
        <EmptyList title={t("lists.empty")} body={t("lists.emptyHint")}>
          {isGuest && make("wish", t("item.addTo"), linkButton)}
          {make("list", t("list.create"), isGuest ? softButton : linkButton)}
        </EmptyList>
      )}
      <Rising className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {lists.data?.map((list) => (
          <li key={list.id}>
            <ListCard list={list} />
          </li>
        ))}
      </Rising>
      <NewList open={making === "list"} onClosed={() => setMaking(undefined)} />
      <NewItem open={making === "wish"} onClosed={() => setMaking(undefined)} />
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
      <Covers urls={list.covers} isEmpty={list.itemCount === 0} />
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

function Covers({ urls, isEmpty }: { urls: string[]; isEmpty: boolean }) {
  const { t } = useTranslation();

  return (
    <span className="flex h-32 gap-1 overflow-hidden rounded-photo">
      {urls.length ? (
        urls.map((url, index) => (
          // two items may share a picture, and the order is all that tells them apart
          // oxlint-disable-next-line react/no-array-index-key
          <Photo key={`${index}-${url}`} url={url} className="min-w-0 flex-1 first:flex-[1.4]" />
        ))
      ) : (
        <Photo url={null} className="flex-1" {...(isEmpty && { empty: t("lists.noWishes") })} />
      )}
    </span>
  );
}
