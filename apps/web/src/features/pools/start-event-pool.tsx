import type { PersonCard, ReaderItem } from "@present/contracts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useStartPool } from "../../api/pools.js";
import { useList, useListsOf } from "../../api/wishlists.js";
import { quietButton } from "../auth/field.js";
import { ActionRows } from "../ui/action-rows.js";
import { row, softButton } from "../ui/buttons.js";
import { Failure } from "../ui/failure.js";
import { Loading } from "../ui/loading.js";
import { RowWords } from "../ui/row-words.js";
import { Segments } from "../ui/segments.js";
import { Sheet } from "../ui/sheet.js";
import { firstToOpen } from "../wishlists/first-list.js";
import { PriceText } from "../wishlists/item-details.js";
import { Photo } from "../wishlists/photo.js";
import { Step } from "../wishlists/step.js";
import { StartPoolForm, type PoolEvent } from "./start-pool.js";

interface Subject {
  recipient: PersonCard;
  event: PoolEvent;
}

/** In an event: first what it is for, a wish of its person or something else (US6.1). */
export function StartEventPool(subject: Subject) {
  const { t } = useTranslation();

  return (
    <Sheet trigger={t("pool.start")} className={softButton} title={t("pool.start")}>
      {() => <Steps {...subject} />}
    </Sheet>
  );
}

function Steps(subject: Subject) {
  const { t } = useTranslation();
  const [step, setStep] = useState<"ask" | "wish" | "else">("ask");
  const ask = () => setStep("ask");
  if (step === "wish") return <FromList {...subject} back={ask} />;
  if (step === "else") return <SomethingElse {...subject} back={ask} />;

  return (
    <Step>
      <h3 className="mb-2 font-extrabold">{t("pool.subject")}</h3>
      <ActionRows
        done={() => undefined}
        actions={[
          { icon: "gifting", label: t("pool.fromList"), run: () => setStep("wish") },
          { icon: "edit", label: t("pool.somethingElse"), run: () => setStep("else") },
        ]}
      />
    </Step>
  );
}

function SomethingElse({ back, ...subject }: Subject & { back: () => void }) {
  const start = useStartPool();

  return (
    <Step>
      <StartPoolForm {...subject} start={start} />
      <Back busy={start.isPending} onClick={back} />
    </Step>
  );
}

/** Which wish, and then the form for it. */
function FromList({ back, ...subject }: Subject & { back: () => void }) {
  const { t } = useTranslation();
  const wishes = useWishes(subject.recipient.userId);
  const [wish, setWish] = useState<ReaderItem>();
  const [gone, setGone] = useState(false);
  const start = useStartPool(setGone);
  // someone was faster, or the list has closed: another one can be chosen
  const isLost = start.isError && (gone || !wishes.free?.some(({ id }) => id === wish?.id));
  if (wish && isLost) setWish(undefined);
  const choose = (next: ReaderItem | undefined) => {
    start.reset();
    setWish(next);
  };

  return wish ? (
    <Step key={wish.id}>
      <StartPoolForm {...subject} wish={wish} start={start} />
      <Back busy={start.isPending} onClick={() => choose(undefined)} />
    </Step>
  ) : (
    <Step key="choice">
      <h3 className="mb-2 font-extrabold">{t("pool.chooseWish")}</h3>
      <Failure error={start.error} gone="claim.gone" />
      <Wishes {...wishes} onChoose={choose} />
      <Back busy={false} onClick={back} />
    </Step>
  );
}

function Back({ busy, onClick }: { busy: boolean; onClick: () => void }) {
  const { t } = useTranslation();

  return (
    <button type="button" className={quietButton} disabled={busy} onClick={onClick}>
      {t("common.back")}
    </button>
  );
}

/** A pool takes the whole wish, so nobody may have taken a part of it (US5.4). */
const isWhole = ({ pool, left, quantity }: ReaderItem) => !pool && left === quantity;

/** One of the lists that the person has opened to the reader, and what is wholly free on it. */
function useWishes(userId: string) {
  const lists = useListsOf(userId);
  const [chosen, setChosen] = useState<string>();
  const listId =
    lists.data?.find(({ id }) => id === chosen)?.id ?? firstToOpen(lists.data ?? [])?.id;
  const list = useList(listId);
  return {
    lists: lists.data,
    listId,
    setList: setChosen,
    free: list.data?.role === "reader" ? list.data.items.filter(isWhole) : undefined,
    error: lists.error ?? list.error,
    retry: () => {
      void lists.refetch();
      if (listId) void list.refetch();
    },
  };
}

function Wishes({
  lists,
  listId,
  setList,
  free,
  error,
  retry,
  onChoose,
}: ReturnType<typeof useWishes> & { onChoose: (wish: ReaderItem) => void }) {
  const { t } = useTranslation();
  if (error) return <Failure error={error} onRetry={retry} />;
  if (lists?.length === 0) return <p className="mb-2 text-muted">{t("home.noLists")}</p>;

  return (
    <>
      {lists && lists.length > 1 && (
        <Segments
          label={t("list.others")}
          options={lists.map(({ id, title }) => ({ value: id, label: title }))}
          value={listId}
          onChange={setList}
        />
      )}
      {!free && <Loading shape="rows" />}
      {free?.length === 0 && <p className="mb-2 text-muted">{t("claim.noneFree")}</p>}
      <ul className="mb-2">
        {free?.map((wish) => (
          <li key={wish.id}>
            <button
              type="button"
              className={`${row} w-full text-left`}
              onClick={() => onChoose(wish)}
            >
              <Photo url={wish.imageUrl} className="size-14 shrink-0 rounded-button" />
              <RowWords label={wish.title} />
              <b className="shrink-0">
                <PriceText item={wish} />
              </b>
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
