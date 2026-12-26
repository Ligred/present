import { useRouter } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useCreateList } from "../../api/wishlists.js";
import { Failure } from "../ui/failure.js";
import { Sheet } from "../ui/sheet.js";
import { AudienceForm } from "./audience-form.js";
import { ListTextsForm, type ListTexts } from "./list-texts.js";
import { Step } from "./step.js";

/** A name first, then who sees it; the list opens once it is made. */
export function NewList({ trigger, className }: { trigger: ReactNode; className: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const create = useCreateList();
  const [texts, setTexts] = useState<ListTexts>();

  return (
    <Sheet
      trigger={trigger}
      className={className}
      title={t(texts ? "audience.title" : "list.new")}
      onClosed={() => setTexts(undefined)}
    >
      {() =>
        texts ? (
          <Step>
            <AudienceForm
              initial={{ visibility: "connections" }}
              submit={t("list.create")}
              busy={create.isPending}
              onSubmit={(audience) =>
                create.mutate(
                  { ...texts, audience },
                  {
                    onSuccess: ({ id }) =>
                      void router.navigate({ to: "/lists/$listId", params: { listId: id } }),
                  },
                )
              }
            />
            <Failure error={create.error} />
          </Step>
        ) : (
          <ListTextsForm
            initial={{ title: "", description: "" }}
            submit={t("list.next")}
            onSubmit={setTexts}
          />
        )
      }
    </Sheet>
  );
}
