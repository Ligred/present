import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "../../api/client.js";
import { useCreateList } from "../../api/wishlists.js";
import { useOpenNew } from "../shell/use-open-new.js";
import { Notice } from "../ui/confirm.js";
import { Sheet, type Opener } from "../ui/sheet.js";
import { useUnsaved } from "../ui/use-unsaved.js";
import { AudienceForm } from "./audience-form.js";
import { keepMade } from "./made-list.js";
import { ListTextsForm, type ListTexts } from "./list-texts.js";
import { Step } from "./step.js";

/** A name first, then who sees it; the list opens once it is made. */
export function NewList({ onClosed, ...opener }: Opener) {
  const { t } = useTranslation();
  const [texts, setTexts] = useState<ListTexts>();

  return (
    <Sheet
      {...opener}
      title={t(texts ? "audience.question" : "list.new")}
      onClosed={() => {
        setTexts(undefined);
        onClosed?.();
      }}
    >
      {(close) =>
        texts ? (
          <Step>
            <ChooseAudience texts={texts} close={close} />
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

function ChooseAudience({ texts, close }: { texts: ListTexts; close: () => void }) {
  const { t } = useTranslation();
  const open = useOpenNew();
  const create = useCreateList();
  const isLimit = create.error instanceof ApiError && create.error.code === "LIST_LIMIT";
  // the name was typed one step before
  useUnsaved(true);

  return (
    <>
      <AudienceForm
        initial={{ visibility: "connections" }}
        submit={t("list.create")}
        busy={create.isPending}
        error={isLimit ? null : create.error}
        onSubmit={(audience) =>
          create.mutate(
            { ...texts, audience },
            {
              onSuccess: ({ id }) => {
                // its screen says that it is ready
                keepMade(id);
                close();
                open({ to: "/lists/$listId", params: { listId: id } });
              },
            },
          )
        }
      />
      <Notice
        open={isLimit}
        onClosed={create.reset}
        title={t("list.limit")}
        body={t("errors.listLimit")}
        seen={t("list.limitSeen")}
      />
    </>
  );
}
