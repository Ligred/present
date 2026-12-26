import type { Pool } from "@present/contracts";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAction } from "../../api/change.js";
import { primaryButton, quietButton } from "../auth/field.js";
import { softButton } from "../ui/buttons.js";
import { Confirm } from "../ui/confirm.js";
import { Failure } from "../ui/failure.js";
import { Sheet } from "../ui/sheet.js";
import { typedPrice } from "../wishlists/money.js";
import { Step } from "../wishlists/step.js";
import { AmountField, useAmount } from "./amount-field.js";
import { PoolPeople, usePoolCandidates } from "./pool-people.js";

type StepName = "menu" | "target" | "invite";

/** What the organizer of an open pool can change. */
export function PoolMenu({ pool, myId }: { pool: Pool; myId: string }) {
  const { t } = useTranslation();
  const [step, setStep] = useState<StepName>("menu");
  const titles = {
    menu: t("pool.actions"),
    target: t("pool.target"),
    invite: t("pool.inviteMore"),
  };

  return (
    <Sheet
      trigger="⋯"
      triggerLabel={t("pool.actions")}
      className={softButton}
      title={titles[step]}
      onClosed={() => setStep("menu")}
    >
      {(close) => (
        <Step key={step}>
          {step === "menu" && (
            <>
              <button type="button" className={quietButton} onClick={() => setStep("target")}>
                {t("pool.changeTarget")}
              </button>
              {/* nobody new can read a wish that is off its list */}
              {pool.wish?.state !== "removed" && (
                <button type="button" className={quietButton} onClick={() => setStep("invite")}>
                  {t("pool.inviteMore")}
                </button>
              )}
              <LeavePool poolId={pool.id} myId={myId} organizing />
              <CancelPool pool={pool} close={close} />
            </>
          )}
          {step === "target" && <ChangeTarget pool={pool} close={close} />}
          {step === "invite" && <InviteMore pool={pool} close={close} />}
        </Step>
      )}
    </Sheet>
  );
}

function ChangeTarget({ pool, close }: { pool: Pool; close: () => void }) {
  const { t } = useTranslation();
  const action = useAction(close);
  const amount = useAmount(typedPrice(pool.target), pool.target.currency);

  return (
    <form
      className="mb-2 space-y-4"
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
  const action = useAction(close);
  const [chosen, setChosen] = useState<string[]>([]);
  const { wish } = pool;
  const all = usePoolCandidates({
    recipientId: pool.recipient?.userId,
    itemId: wish?.state === "listed" ? wish.itemId : undefined,
    groupId: pool.group?.id ?? null,
  });
  const inIt = new Set(pool.members.filter((member) => !member.left).map(({ userId }) => userId));
  const candidates = { ...all, data: all.data?.filter((person) => !inIt.has(person.userId)) };
  const people = (candidates.data ?? [])
    .map((person) => person.userId)
    .filter((id) => chosen.includes(id));

  return (
    <form
      className="mb-2"
      onSubmit={(event) => {
        event.preventDefault();
        action.mutate({ method: "POST", path: `pools/${pool.id}/members`, body: { people } });
      }}
    >
      <PoolPeople
        candidates={candidates}
        hint={t(wish ? "pool.onlyReaders" : "pool.onlyYours")}
        chosen={people}
        onChange={setChosen}
      />
      <button
        type="submit"
        className={primaryButton}
        disabled={action.isPending || people.length === 0}
      >
        {t("pool.invite")}
      </button>
      <Failure error={action.error} />
    </form>
  );
}

function CancelPool({ pool, close }: { pool: Pool; close: () => void }) {
  const { t } = useTranslation();
  const action = useAction(close);

  return (
    <>
      <Confirm
        trigger={t("pool.cancel")}
        question={t(pool.wish?.state === "listed" ? "pool.cancelWish" : "pool.cancelQuestion")}
        action={t("pool.cancel")}
        onConfirm={() =>
          action.mutate({
            method: "PATCH",
            path: `pools/${pool.id}`,
            body: { status: "cancelled" },
          })
        }
      />
      <Failure error={action.error} />
    </>
  );
}

/** The pool is no longer theirs to see, so the screen goes back to the others. */
export function LeavePool({
  poolId,
  myId,
  organizing,
}: {
  poolId: string;
  myId: string;
  organizing: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const action = useAction(
    () => void router.navigate({ to: "/gifting", search: { tab: "together" } }),
  );

  return (
    <>
      <Confirm
        trigger={t("pool.leave")}
        question={t(organizing ? "pool.leaveOrganizer" : "pool.leaveQuestion")}
        action={t("pool.out")}
        onConfirm={() =>
          action.mutate({ method: "DELETE", path: `pools/${poolId}/members/${myId}` })
        }
      />
      <Failure error={action.error} />
    </>
  );
}
