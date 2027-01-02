import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useCreateList } from "../../api/wishlists.js";
import { say } from "../../toast.js";
import { useOpenNew } from "../shell/use-open-new.js";
import { Sheet } from "../ui/sheet.js";
import { useUnsaved } from "../ui/use-unsaved.js";
import { AudienceForm } from "./audience-form.js";
import { ListTextsForm, type ListTexts } from "./list-texts.js";
import { Step } from "./step.js";

/** A name first, then who sees it; the list opens once it is made. */
export function NewList({ trigger, className }: { trigger: ReactNode; className: string }) {
  const { t } = useTranslation();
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
            <ChooseAudience texts={texts} />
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

function ChooseAudience({ texts }: { texts: ListTexts }) {
  const { t } = useTranslation();
  const open = useOpenNew();
  const create = useCreateList();
  // the name was typed one step before
  useUnsaved(true);

  return (
    <AudienceForm
      initial={{ visibility: "connections" }}
      submit={t("list.create")}
      busy={create.isPending}
      error={create.error}
      onSubmit={(audience) =>
        create.mutate(
          { ...texts, audience },
          {
            onSuccess: ({ id }) => {
              open({ to: "/lists/$listId", params: { listId: id } });
              say("created");
            },
          },
        )
      }
    />
  );
}
