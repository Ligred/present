import type { OwnWishlist } from "@present/contracts";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAction } from "../../api/change.js";
import { useMe } from "../../api/me.js";
import { quietButton } from "../auth/field.js";
import { softButton } from "../ui/buttons.js";
import { Confirm } from "../ui/confirm.js";
import { Failure } from "../ui/failure.js";
import { Sheet } from "../ui/sheet.js";
import { AudienceForm } from "./audience-form.js";
import { ListTextsForm } from "./list-texts.js";
import { ShareList } from "./share-list.js";
import { Step } from "./step.js";

type StepName = "menu" | "texts" | "audience" | "share";

export function ListMenu({ list }: { list: OwnWishlist }) {
  const { t } = useTranslation();
  const [step, setStep] = useState<StepName>("menu");
  const titles = {
    menu: t("list.actions"),
    texts: t("list.texts"),
    audience: t("audience.title"),
    share: t("share.title"),
  };

  return (
    <Sheet
      trigger="⋯"
      triggerLabel={t("list.actions")}
      className={softButton}
      title={titles[step]}
      onClosed={() => setStep("menu")}
    >
      {(close) => (
        <Step key={step}>
          {step === "menu" && <Menu list={list} go={setStep} />}
          {step === "texts" && <EditTexts list={list} close={close} />}
          {step === "audience" && <EditAudience list={list} close={close} />}
          {step === "share" && <ShareList list={list} />}
        </Step>
      )}
    </Sheet>
  );
}

function Menu({ list, go }: { list: OwnWishlist; go: (step: StepName) => void }) {
  const { t } = useTranslation();
  const me = useMe();
  const router = useRouter();
  const remove = useAction(() => void router.navigate({ to: "/lists", replace: true }));
  const steps: [StepName, string][] = [
    ["texts", t("list.texts")],
    ["audience", t("audience.title")],
  ];
  // a guest has no share links (US8.4)
  if (me.data && !me.data.isGuest) steps.push(["share", t("share.title")]);

  return (
    <>
      {steps.map(([step, label]) => (
        <button key={step} type="button" className={quietButton} onClick={() => go(step)}>
          {label}
        </button>
      ))}
      <Confirm
        trigger={t("list.delete")}
        question={t("list.deleteQuestion", { name: list.title })}
        action={t("list.delete")}
        onConfirm={() => remove.mutate({ method: "DELETE", path: `wishlists/${list.id}` })}
      />
      <Failure error={remove.error} />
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
        onSubmit={(audience) =>
          save.mutate(
            { method: "PATCH", path: `wishlists/${list.id}`, body: { audience } },
            { onSuccess: close },
          )
        }
      />
      <Failure error={save.error} />
    </>
  );
}
