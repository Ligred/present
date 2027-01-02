import type { OwnWishlist } from "@present/contracts";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAction } from "../../api/change.js";
import { useMe } from "../../api/me.js";
import type { Action } from "../ui/action-face.js";
import { ActionMenu } from "../ui/action-menu.js";
import { Failure } from "../ui/failure.js";
import { Sheet } from "../ui/sheet.js";
import { AudienceForm } from "./audience-form.js";
import { ListTextsForm } from "./list-texts.js";
import { ShareList } from "./share-list.js";

type Opened = "texts" | "audience" | "share";

export function ListMenu({ list }: { list: OwnWishlist }) {
  const { t } = useTranslation();
  const me = useMe();
  const router = useRouter();
  const [opened, setOpened] = useState<Opened>();
  const closed = () => setOpened(undefined);
  const remove = useAction(() => void router.navigate({ to: "/lists", replace: true }));
  const share: Action = { icon: "link", label: t("share.title"), run: () => setOpened("share") };
  const actions: Action[] = [
    { icon: "edit", label: t("list.texts"), run: () => setOpened("texts") },
    { icon: "lock", label: t("audience.title"), run: () => setOpened("audience") },
    // a guest has no share links (US8.4)
    ...(me.data && !me.data.isGuest ? [share] : []),
    {
      icon: "trash",
      label: t("list.delete"),
      danger: true,
      question: {
        title: t("list.deleteQuestion.title"),
        body: t("list.deleteQuestion.body", { name: list.title }),
        action: t("list.delete"),
        back: t("common.keep"),
      },
      run: () => remove.mutateAsync({ method: "DELETE", path: `wishlists/${list.id}` }),
    },
  ];

  return (
    <>
      <ActionMenu label={t("list.actions")} actions={actions} />
      <Sheet open={opened === "texts"} onClosed={closed} title={t("list.texts")}>
        {(close) => <EditTexts list={list} close={close} />}
      </Sheet>
      <Sheet open={opened === "audience"} onClosed={closed} title={t("audience.title")}>
        {(close) => <EditAudience list={list} close={close} />}
      </Sheet>
      <Sheet open={opened === "share"} onClosed={closed} title={t("share.title")}>
        {() => <ShareList list={list} />}
      </Sheet>
    </>
  );
}

function EditTexts({ list, close }: { list: OwnWishlist; close: () => void }) {
  const { t } = useTranslation();
  const save = useAction();

  return (
    <>
      <ListTextsForm
        initial={{ title: list.title, description: list.description ?? "" }}
        submit={t("list.save")}
        busy={save.isPending}
        onSubmit={(body) =>
          save.mutate({ method: "PATCH", path: `wishlists/${list.id}`, body }, { onSuccess: close })
        }
      />
      <Failure error={save.error} />
    </>
  );
}

export function EditAudience({ list, close }: { list: OwnWishlist; close: () => void }) {
  const { t } = useTranslation();
  const save = useAction();

  return (
    <>
      {/* always the same words, so they tell the owner nothing about this list */}
      <p className="mb-4 text-small text-muted">{t("audience.releases")}</p>
      <AudienceForm
        initial={list.audience}
        submit={t("list.save")}
        busy={save.isPending}
        error={save.error}
        onSubmit={(audience) =>
          save.mutate(
            { method: "PATCH", path: `wishlists/${list.id}`, body: { audience } },
            { onSuccess: close },
          )
        }
      />
    </>
  );
}
