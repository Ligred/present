import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useGroups } from "../../api/groups.js";
import { useAddItem, useMyLists } from "../../api/wishlists.js";
import { say } from "../../toast.js";
import { useOpenNew } from "../shell/use-open-new.js";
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
  const open = useOpenNew();
  const lists = useMyLists();
  const add = useAddItem();
  const groups = useGroups().data;
  if (!lists.data) return <Failure error={lists.error} onRetry={() => void lists.refetch()} />;
  const first = { title: t("list.first"), audience: { visibility: "connections" as const } };

  return (
    <>
      {lists.data.length === 0 && groups && (
        <p className="mb-4 text-muted">
          {t(groups.length ? "list.firstHint" : "list.firstHintAlone", { name: first.title })}
        </p>
      )}
      <ItemForm
        initial={emptyItem}
        lists={lists.data}
        listId={listId}
        submit={t("item.add")}
        busy={add.isPending}
        error={add.error}
        onSubmit={(item, target) =>
          add.mutate(
            { list: target ?? first, item },
            {
              onSuccess: (id) => {
                close();
                say("added");
                open({ to: "/lists/$listId", params: { listId: id } });
              },
            },
          )
        }
      />
    </>
  );
}
