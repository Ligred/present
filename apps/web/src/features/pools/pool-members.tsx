import type { Pool } from "@present/contracts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAction } from "../../api/change.js";
import { Avatar } from "../ui/avatar.js";
import { row, softButton } from "../ui/buttons.js";
import { Confirm } from "../ui/confirm.js";
import { Failure } from "../ui/failure.js";
import { Sheet } from "../ui/sheet.js";
import { useFocusAfterRemoval } from "../ui/use-focus-after-removal.js";
import { usePoolMoney } from "./pool-progress.js";

type Member = Pool["members"][number];

/** Who gives how much; the organizer notes here whose money they have (US5.3). */
export function PoolMembers({
  pool,
  myId,
  organizing,
}: {
  pool: Pool;
  myId: string;
  organizing: boolean;
}) {
  const { t } = useTranslation();
  const list = useFocusAfterRemoval<HTMLUListElement>(
    pool.members.filter((member) => !member.left).length,
  );

  return (
    <section aria-labelledby="pool-members" className="mt-6 lg:mt-0">
      <h2 id="pool-members" className="mb-2 text-title font-extrabold">
        {t("pool.members")}
      </h2>
      <ul ref={list} tabIndex={-1} className="mb-4 outline-none">
        {pool.members.map((member) => (
          <li key={member.userId} className="border-b border-line">
            <MemberRow pool={pool} member={member} isMe={member.userId === myId}>
              {organizing && member.userId !== myId && !member.left && pool.status === "open" && (
                <RemoveMember poolId={pool.id} member={member} />
              )}
            </MemberRow>
            {organizing && member.userId !== myId && member.pledgeMinor !== null && (
              <Received poolId={pool.id} member={member} />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function MemberRow({
  pool,
  member,
  isMe,
  children,
}: {
  pool: Pool;
  member: Member;
  isMe: boolean;
  children: React.ReactNode;
}) {
  const { t } = useTranslation();
  const money = usePoolMoney(pool);
  const { displayName: name } = member;

  return (
    <div className={`${row} border-b-0`}>
      <Avatar person={member} className="size-11" />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 font-bold break-words">
          {isMe ? t("pool.you", { name }) : name}
          {member.isGuest && (
            <span className="ml-2 rounded-pill bg-soft px-2 text-small">{t("group.guest")}</span>
          )}
        </span>
        <span className="block text-small text-muted">{t(`pool.is.${stateOf(pool, member)}`)}</span>
      </span>
      {member.pledgeMinor !== null && (
        <b className={member.left ? "text-muted line-through" : ""}>{money(member.pledgeMinor)}</b>
      )}
      {children}
    </div>
  );
}

function stateOf({ organizer, status }: Pool, member: Member) {
  if (member.left) return "out";
  if (member.userId === organizer?.userId) return "organizer";
  if (member.received) return "received";
  if (member.pledgeMinor !== null) return status === "cancelled" ? "pledged" : "waiting";
  return "undecided";
}

function Received({ poolId, member }: { poolId: string; member: Member }) {
  const { t } = useTranslation();
  const action = useAction();
  // shown at once, so the tick does not jump back while the answer is on its way
  const [asked, setAsked] = useState<boolean>();
  const label = t("pool.received");

  return (
    <>
      <label className="mb-2 flex min-h-11 items-center gap-3 text-small">
        <input
          type="checkbox"
          className="size-5 shrink-0 accent-ink"
          aria-label={`${label}: ${member.displayName}`}
          checked={asked ?? member.received}
          // not disabled meanwhile: that would take the keyboard away from it
          aria-busy={action.isPending}
          onChange={() => {
            if (action.isPending) return;
            const received = !member.received;
            setAsked(received);
            action.mutate(
              {
                method: "PUT",
                path: `pools/${poolId}/members/${member.userId}/received`,
                body: { received },
              },
              { onSettled: () => setAsked(undefined) },
            );
          }}
        />
        {label}
      </label>
      <Failure error={action.error} />
    </>
  );
}

function RemoveMember({ poolId, member }: { poolId: string; member: Member }) {
  const { t } = useTranslation();
  const action = useAction();
  const title = t("group.actions", { name: member.displayName });
  const path = `pools/${poolId}/members/${member.userId}`;

  return (
    <Sheet trigger="⋯" triggerLabel={title} className={softButton} title={title}>
      {() => (
        <>
          <Confirm
            trigger={t("pool.remove")}
            question={t(member.received ? "pool.removeWithMoney" : "pool.removeQuestion", {
              name: member.displayName,
            })}
            action={t("pool.remove")}
            onConfirm={() => action.mutate({ method: "DELETE", path })}
          />
          <Failure error={action.error} />
        </>
      )}
    </Sheet>
  );
}
