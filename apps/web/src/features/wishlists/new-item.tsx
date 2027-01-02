import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useMe } from "../../api/me.js";
import { useAddItem, useMyLists } from "../../api/wishlists.js";
import { say } from "../../toast.js";
import { primaryButton } from "../auth/field.js";
import { useOpenNew } from "../shell/use-open-new.js";
import { softButton } from "../ui/buttons.js";
import { Failure } from "../ui/failure.js";
import { Loading } from "../ui/loading.js";
import { Sheet, type Opener } from "../ui/sheet.js";
import { ItemForm } from "./item-form.js";
import { emptyItem, webAddress } from "./item-values.js";
import { keepLastList, lastList } from "./last-list.js";
import { PastedLink } from "./link-field.js";
import { FirstList, LinksNeedAccount } from "./new-item-notes.js";
import { Step } from "./step.js";
import { useDraft, type Draft } from "./use-draft.js";

/** Only the link, then the page is read, then the whole form: filled, or to be filled by hand. */
type Reached = "link" | "reading" | "filled" | "unread" | "byHand";

const titles = {
  link: "item.new",
  reading: "item.new",
  filled: "item.check",
  unread: "item.byHand",
  byHand: "item.byHand",
} as const;

/** Adds a wish to a list; someone without lists gets their first one with it. */
export function NewItem({ listId, ...opener }: Opener & { listId?: string }) {
  const { t } = useTranslation();
  // a guest has no links read for them, so there is nothing to ask first (US8.4)
  const isGuest = useMe().data?.isGuest;
  const [reached, setReached] = useState<Reached>("link");
  const step = isGuest ? "byHand" : reached;
  const isForm = step !== "link" && step !== "reading";

  return (
    <Sheet {...opener} title={t(titles[step])} size={isForm ? "photoForm" : "form"}>
      {(close) => <Steps step={step} go={setReached} listId={listId} close={close} />}
    </Sheet>
  );
}

function Steps({
  step,
  go,
  listId,
  close,
}: {
  step: Reached;
  go: (change: Reached | ((step: Reached) => Reached)) => void;
  listId: string | undefined;
  close: () => void;
}) {
  const { t } = useTranslation();
  const draft = useDraft(emptyItem);
  // the next wish starts anew, once this one has slid away
  useEffect(() => () => go("link"), [go]);
  const byHand = (
    <button type="button" className={`${softButton} min-h-12 w-full`} onClick={() => go("byHand")}>
      {t("item.fromLink.byHand")}
    </button>
  );

  if (step === "link") {
    return (
      <div className="space-y-3">
        <LinkStep
          draft={draft}
          onRead={(typed, address) => {
            go("reading");
            draft.read(typed, address, (isRead) =>
              // whoever went on by hand meanwhile stays there
              go((now) => (now === "reading" ? (isRead ? "filled" : "unread") : now)),
            );
          }}
        />
        {byHand}
      </div>
    );
  }
  if (step === "reading") {
    return (
      <Step key={step}>
        <Loading shape="wish" label={t("item.fromLink.reading")} />
        {byHand}
      </Step>
    );
  }
  return (
    <Step key="form">
      <WholeForm draft={draft} step={step} listId={listId} close={close} />
    </Step>
  );
}

function LinkStep({
  draft: { form, change },
  onRead,
}: {
  draft: Draft;
  onRead: (typed: string, address: string) => void;
}) {
  const { t } = useTranslation();
  const [isFaulty, setIsFaulty] = useState(false);

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        const address = webAddress(form.url);
        setIsFaulty(!address);
        if (address) onRead(form.url, address);
      }}
    >
      <PastedLink
        label={t("item.fromLink.label")}
        placeholder={t("item.fromLink.paste")}
        error={isFaulty ? t("item.faults.url") : undefined}
        value={form.url}
        onType={(url) => change({ url })}
        onPasted={onRead}
      />
      <button type="submit" className={primaryButton}>
        {t("item.fromLink.action")}
      </button>
    </form>
  );
}

function WholeForm({
  draft,
  step,
  listId,
  close,
}: {
  draft: Draft;
  step: Reached;
  listId: string | undefined;
  close: () => void;
}) {
  const { t } = useTranslation();
  const open = useOpenNew();
  const isGuest = useMe().data?.isGuest;
  const lists = useMyLists();
  const add = useAddItem();
  const [last] = useState(() => (listId ? undefined : lastList()));
  if (!lists.data) return <Failure error={lists.error} onRetry={() => void lists.refetch()} />;
  const first = { title: t("list.first"), audience: { visibility: "connections" as const } };

  return (
    <ItemForm
      draft={draft}
      lists={lists.data}
      listId={listId}
      last={last}
      isUnread={step === "unread"}
      startsWithName={step === "byHand" && !isGuest}
      note={
        <>
          <LinksNeedAccount form={draft.form} close={close} />
          {lists.data.length === 0 && <FirstList name={first.title} />}
        </>
      }
      submit={t("item.add")}
      busy={add.isPending}
      error={add.error}
      onSubmit={(item, target) =>
        add.mutate(
          { list: target ?? first, item },
          {
            onSuccess: (id) => {
              keepLastList(id);
              close();
              say("added");
              open({ to: "/lists/$listId", params: { listId: id } });
            },
          },
        )
      }
    />
  );
}
