import { useRouter } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useGroups } from "../../api/groups.js";
import { useAddItem, useMyLists } from "../../api/wishlists.js";
import { Failure } from "../ui/failure.js";
import { Sheet } from "../ui/sheet.js";
import { ItemForm } from "./item-form.js";
import { emptyItem } from "./item-values.js";

/** Adds a wish to a list; someone without lists gets their first one with it. */
export function NewItem({
  trigger,
  className,
  listId,
}: {
  trigger: ReactNode;
  className: string;
  listId?: string;
}) {
  const { t } = useTranslation();

  return (
    <Sheet trigger={trigger} className={className} title={t("item.new")}>
      {(close) => <Form listId={listId} close={close} />}
    </Sheet>
  );
}

function Form({ listId, close }: { listId: string | undefined; close: () => void }) {
  const { t } = useTranslation();
  const router = useRouter();
  const lists = useMyLists();
  const add = useAddItem();
  const alone = useGroups().data?.length === 0;
  if (!lists.data) return <Failure error={lists.error} />;
  const first = { title: t("list.first"), audience: { visibility: "connections" as const } };

  return (
    <>
      {lists.data.length === 0 && (
        <p className="mb-4 text-muted">
          {t(alone ? "list.firstHintAlone" : "list.firstHint", { name: first.title })}
        </p>
      )}
      <ItemForm
        initial={emptyItem}
        lists={lists.data}
        listId={listId}
        submit={t("item.add")}
        busy={add.isPending}
        onSubmit={(item, target) =>
          add.mutate(
            { list: target ?? first, item },
            {
              onSuccess: (id) => {
                close();
                void router.navigate({ to: "/lists/$listId", params: { listId: id } });
              },
            },
          )
        }
      />
      <Failure error={add.error} />
    </>
  );
}
