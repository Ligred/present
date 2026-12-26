import type { Item, OwnWishlist } from "@present/contracts";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAction } from "../../api/change.js";
import { useMyLists } from "../../api/wishlists.js";
import { primaryButton, quietButton } from "../auth/field.js";
import { Confirm } from "../ui/confirm.js";
import { Failure } from "../ui/failure.js";
import { Sheet } from "../ui/sheet.js";
import { ItemDetails } from "./item-details.js";
import { ItemForm } from "./item-form.js";
import { Tile, tileClass } from "./item-grid.js";
import { toForm } from "./item-values.js";
import { Step } from "./step.js";

/** The owner's own wish: its details and what can be done with it. */
export function OwnItem({ list, item }: { list: OwnWishlist; item: Item }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);

  return (
    <Sheet
      trigger={<Tile item={item} />}
      className={tileClass}
      title={editing ? t("item.edit") : item.title}
      onClosed={() => setEditing(false)}
    >
      {(close) =>
        editing ? (
          <Step>
            <EditItem list={list} item={item} close={close} />
          </Step>
        ) : (
          <>
            <ItemDetails item={item} />
            <button type="button" className={primaryButton} onClick={() => setEditing(true)}>
              {t("item.edit")}
            </button>
            <ItemActions list={list} item={item} close={close} />
          </>
        )
      }
    </Sheet>
  );
}

function EditItem({ list, item, close }: { list: OwnWishlist; item: Item; close: () => void }) {
  const { t } = useTranslation();
  const router = useRouter();
  const lists = useMyLists();
  const save = useAction();

  return (
    <>
      <ItemForm
        initial={toForm(item)}
        lists={lists.data ?? []}
        listId={list.id}
        submit={t("item.save")}
        busy={save.isPending}
        onSubmit={(values, target) =>
          save.mutate(
            {
              method: "PATCH",
              path: `items/${item.id}`,
              body: { ...values, ...(target !== list.id && { wishlistId: target }) },
            },
            {
              onSuccess: () => {
                close();
                // a wish that moved is shown where it went
                if (target && target !== list.id) {
                  void router.navigate({ to: "/lists/$listId", params: { listId: target } });
                }
              },
            },
          )
        }
      />
      <Failure error={save.error} />
    </>
  );
}

function ItemActions({ list, item, close }: { list: OwnWishlist; item: Item; close: () => void }) {
  const { t } = useTranslation();
  const action = useAction();
  const ids = list.items.map((each) => each.id);

  return (
    <>
      {ids[0] !== item.id && (
        <button
          type="button"
          className={quietButton}
          disabled={action.isPending}
          onClick={() =>
            action.mutate(
              {
                method: "PUT",
                path: `wishlists/${list.id}/item-order`,
                body: { itemIds: [item.id, ...ids.filter((id) => id !== item.id)] },
              },
              { onSuccess: close },
            )
          }
        >
          {t("item.toTop")}
        </button>
      )}
      <Confirm
        trigger={t("item.delete")}
        question={t("item.deleteQuestion", { name: item.title })}
        action={t("item.delete")}
        onConfirm={() =>
          action.mutate({ method: "DELETE", path: `items/${item.id}` }, { onSuccess: close })
        }
      />
      <Failure error={action.error} />
    </>
  );
}
