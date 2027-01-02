import type { CreateItem, Item, OwnWishlist } from "@present/contracts";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAction, useChange } from "../../api/change.js";
import { api } from "../../api/client.js";
import { useMyLists } from "../../api/wishlists.js";
import { say } from "../../toast.js";
import type { Action, Outside } from "../ui/action-face.js";
import { ActionRows } from "../ui/action-rows.js";
import { Sheet } from "../ui/sheet.js";
import { ItemDetails } from "./item-details.js";
import { ItemForm } from "./item-form.js";
import { Tile, tileClass } from "./item-grid.js";
import { shopName, toForm } from "./item-values.js";
import { useDraft } from "./use-draft.js";

/** The owner's own wish: its details and what can be done with it. */
export function OwnItem({ list, item }: { list: OwnWishlist; item: Item }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const actions = useItemActions(list, item, () => setEditing(true));

  return (
    <>
      <Sheet trigger={<Tile item={item} own />} className={tileClass} title={item.title}>
        {(close) => (
          <>
            <ItemDetails item={item} own />
            <ActionRows actions={actions} done={close} />
          </>
        )}
      </Sheet>
      <Sheet
        open={editing}
        onClosed={() => setEditing(false)}
        title={t("item.edit")}
        size="photoForm"
      >
        {(close) => <EditItem list={list} item={item} close={close} />}
      </Sheet>
    </>
  );
}

function useItemActions(list: OwnWishlist, item: Item, edit: () => void): (Action | Outside)[] {
  const { t } = useTranslation();
  const { mutateAsync } = useAction();
  const ids = list.items.map((each) => each.id);
  const toTop: Action = {
    icon: "up",
    label: t("item.toTop"),
    run: () =>
      mutateAsync({
        method: "PUT",
        path: `wishlists/${list.id}/item-order`,
        body: { itemIds: [item.id, ...ids.filter((id) => id !== item.id)] },
      }),
    said: "saved",
  };
  return [
    { icon: "edit", label: t("item.edit"), run: edit },
    ...(item.url
      ? [
          {
            icon: "external" as const,
            label: t("item.inShop"),
            hint: shopName(item.url),
            href: item.url,
          },
        ]
      : []),
    ...(ids[0] === item.id ? [] : [toTop]),
    {
      icon: "trash",
      label: t("item.delete"),
      danger: true,
      question: {
        title: t("item.deleteQuestion.title"),
        body: t("item.deleteQuestion.body", { name: item.title }),
        action: t("item.delete"),
        back: t("common.keep"),
      },
      run: () => mutateAsync({ method: "DELETE", path: `items/${item.id}` }),
      said: "deleted",
    },
  ];
}

function EditItem({ list, item, close }: { list: OwnWishlist; item: Item; close: () => void }) {
  const { t } = useTranslation();
  const router = useRouter();
  const lists = useMyLists();
  const draft = useDraft(toForm(item));
  const save = useChange(
    async ({ values, target }: { values: CreateItem; target: string }) => {
      const body = { ...values, ...(target !== list.id && { wishlistId: target }) };
      await api("PATCH", `items/${item.id}`, body);
    },
    ({ target }) => {
      close();
      say("saved");
      // a wish that moved is shown where it went
      if (target !== list.id) {
        void router.navigate({ to: "/lists/$listId", params: { listId: target } });
      }
    },
  );

  return (
    <ItemForm
      draft={draft}
      lists={lists.data ?? []}
      listId={list.id}
      submit={t("item.save")}
      busy={save.isPending}
      error={save.error}
      onSubmit={(values, target = list.id) => save.mutate({ values, target })}
    />
  );
}
