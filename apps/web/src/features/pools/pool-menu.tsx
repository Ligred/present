import type { Pool } from "@present/contracts";
import { useRouter } from "@tanstack/react-router";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAction, useSaving } from "../../api/change.js";
import { say } from "../../toast.js";
import { primaryButton } from "../auth/field.js";
import type { Action } from "../ui/action-face.js";
import { ActionMenu } from "../ui/action-menu.js";
import { Confirm } from "../ui/confirm.js";
import { Failure } from "../ui/failure.js";
import { SheetFooter } from "../ui/sheet-footer.js";
import { Sheet } from "../ui/sheet.js";
import { typedPrice } from "../wishlists/money.js";
import { AmountField, useAmount } from "./amount-field.js";
import { PeopleChoice, shownAmong } from "../ui/people-choice.js";
import { hintFor, usePoolCandidates } from "./pool-people.js";

/** What the organizer of an open pool can change. */
export function PoolMenu({ pool, myId }: { pool: Pool; myId: string }) {
  const { t } = useTranslation();
  const [opened, setOpened] = useState<"target" | "invite">();
  const closed = () => setOpened(undefined);
  const leaving = useLeaving(pool, myId);
  const cancel = useAction();
  const follows = [
    t(pool.wish?.state === "listed" ? "pool.cancelQuestion.wish" : "pool.cancelQuestion.body"),
    ...(holdsMoney(pool, myId) ? [t("pool.giveBack")] : []),
  ];
  const invite: Action = {
    icon: "people",
    label: t("pool.inviteMore"),
    run: () => setOpened("invite"),
  };
  const actions: Action[] = [
    { icon: "edit", label: t("pool.changeTarget"), run: () => setOpened("target") },
    // nobody new can read a wish that is off its list
    ...(pool.wish?.state === "removed" ? [] : [invite]),
    {
      icon: "close",
      label: t("pool.leave"),
      danger: true,
      question: leaving.question,
      run: leaving.leave,
      said: "left",
    },
    {
      icon: "trash",
      label: t("pool.cancel"),
      danger: true,
      question: {
        title: t("pool.cancelQuestion.title"),
        body: follows.join(" "),
        action: t("pool.cancel"),
        back: t("common.keep"),
      },
      run: () =>
        cancel.mutateAsync({
          method: "PATCH",
          path: `pools/${pool.id}`,
          body: { status: "cancelled" },
        }),
      said: "cancelled",
    },
  ];

  return (
    <>
      <ActionMenu label={t("pool.actions")} actions={actions} />
      <Sheet open={opened === "target"} onClosed={closed} title={t("pool.target")}>
        {(close) => <ChangeTarget pool={pool} close={close} />}
      </Sheet>
      <Sheet open={opened === "invite"} onClosed={closed} title={t("pool.inviteMore")}>
        {(close) => <InviteMore pool={pool} close={close} />}
      </Sheet>
    </>
  );
}

function ChangeTarget({ pool, close }: { pool: Pool; close: () => void }) {
  const { t } = useTranslation();
  const action = useSaving(close);
  const amount = useAmount(typedPrice(pool.target), pool.target.currency);

  return (
    <form
      className="mb-2 space-y-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        amount.submit((targetMinor) =>
          action.mutate({ method: "PATCH", path: `pools/${pool.id}`, body: { targetMinor } }),
        );
      }}
    >
      <AmountField amount={amount} />
      <button type="submit" className={primaryButton} disabled={action.isPending}>
        {t("list.save")}
      </button>
      <Failure error={action.error} />
    </form>
  );
}

function InviteMore({ pool, close }: { pool: Pool; close: () => void }) {
  const { t } = useTranslation();
  const formId = useId();
  const action = useSaving(close);
  const [chosen, setChosen] = useState<string[]>([]);
  const { wish } = pool;
  const groupId = pool.group?.id ?? null;
  const all = usePoolCandidates({
    recipientId: pool.recipient?.userId,
    itemId: wish?.state === "listed" ? wish.itemId : undefined,
  });
  const inIt = new Set(pool.members.filter((member) => !member.left).map(({ userId }) => userId));
  const candidates = all.within(groupId)?.filter((person) => !inIt.has(person.userId));
  const people = shownAmong(chosen, candidates);

  return (
    <form
      id={formId}
      onSubmit={(event) => {
        event.preventDefault();
        action.mutate({ method: "POST", path: `pools/${pool.id}/members`, body: { people } });
      }}
    >
      <PeopleChoice
        error={all.error}
        retry={all.retry}
        candidates={candidates}
        groupId={groupId}
        hint={t(hintFor(wish !== null, groupId))}
        nobody={t("pool.nobodyElse")}
        chosen={people}
        onChange={setChosen}
      />
      <SheetFooter
        form={formId}
        submit={t("pool.invite")}
        disabled={action.isPending || people.length === 0}
        error={action.error}
      />
    </form>
  );
}

/** The organizer has money of others, also of those who left. */
const holdsMoney = ({ members }: Pool, myId: string) =>
  members.some((member) => member.received && member.userId !== myId);

function whatFollows(pool: Pool, myId: string) {
  if (pool.organizer?.userId !== myId) return "pool.leaveQuestion.body";
  return holdsMoney(pool, myId) ? "pool.leaveQuestion.withMoney" : "pool.leaveQuestion.organizer";
}

/** The pool is no longer theirs to see, so the screen goes back to the others. */
function useLeaving(pool: Pool, myId: string) {
  const { t } = useTranslation();
  const router = useRouter();
  const action = useAction(
    () => void router.navigate({ to: "/gifting", search: { tab: "together" }, replace: true }),
  );
  const question = {
    title: t("pool.leaveQuestion.title"),
    body: t(whatFollows(pool, myId)),
    action: t("pool.out"),
  };
  const leave = () =>
    action.mutateAsync({ method: "DELETE", path: `pools/${pool.id}/members/${myId}` });
  return { question, leave };
}

export function LeavePool({ pool, myId }: { pool: Pool; myId: string }) {
  const { t } = useTranslation();
  const { question, leave } = useLeaving(pool, myId);

  return (
    <Confirm
      trigger={t("pool.leave")}
      {...question}
      onConfirm={async () => {
        await leave();
        say("left");
      }}
    />
  );
}
