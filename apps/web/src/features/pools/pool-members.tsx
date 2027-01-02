import type { Pool } from "@present/contracts";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useAction } from "../../api/change.js";
import type { Action } from "../ui/action-face.js";
import { ActionMenu } from "../ui/action-menu.js";
import { Avatar } from "../ui/avatar.js";
import { row } from "../ui/buttons.js";
import { Failure } from "../ui/failure.js";
import { useFocusAfterRemoval } from "../ui/use-focus-after-removal.js";
import { Rising } from "../ui/rising.js";
import { Tick } from "../ui/tick.js";
import { usePoolMoney } from "./pool-progress.js";

type Member = Pool["members"][number];

/** Who gives how much. The organizer has whoever pledged apart, to note whose money is here (US5.3). */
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
  const lists = useFocusAfterRemoval<HTMLDivElement>(
    pool.members.filter((member) => !member.left).length,
  );
  const gives = (member: Member) =>
    organizing &&
    member.userId !== myId &&
    member.pledgeMinor !== null &&
    // nothing is awaited from who left; what they gave before is still here
    (!member.left || member.received);
  const givers = pool.members.filter(gives);
  const others = pool.members.filter((member) => !gives(member));
  const removal = (member: Member) =>
    organizing &&
    member.userId !== myId &&
    !member.left &&
    pool.status === "open" && <RemoveMember poolId={pool.id} member={member} />;

  return (
    <div ref={lists} tabIndex={-1} className="mb-4 space-y-6 outline-none">
      {givers.length > 0 && (
        <section aria-labelledby="pool-money">
          <h2 id="pool-money" className="mb-2 text-title font-extrabold">
            {t("pool.whoseMoney")}
          </h2>
          <Rising className="space-y-2">
            {givers.map((member) => (
              <li key={member.userId}>
                <Received pool={pool} member={member}>
                  {removal(member)}
                </Received>
              </li>
            ))}
          </Rising>
        </section>
      )}
      <section aria-labelledby="pool-members">
        <h2 id="pool-members" className="mb-2 text-title font-extrabold">
          {t("pool.members")}
        </h2>
        <Rising>
          {others.map((member) => (
            <li key={member.userId}>
              <MemberRow pool={pool} member={member} isMe={member.userId === myId}>
                {removal(member)}
              </MemberRow>
            </li>
          ))}
        </Rising>
      </section>
    </div>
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
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const money = usePoolMoney(pool);
  const { displayName: name } = member;

  return (
    <div className={row}>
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

/** The money of one person: the whole row says whether the organizer has it. */
function Received({ pool, member, children }: { pool: Pool; member: Member; children: ReactNode }) {
  const { t } = useTranslation();
  const money = usePoolMoney(pool);
  const action = useAction();
  // shown at once, so the tick does not jump back while the answer is on its way
  const [asked, setAsked] = useState<boolean>();
  const { displayName: name, pledgeMinor } = member;
  const facts = [
    money(pledgeMinor ?? 0),
    member.isGuest && t("group.guest"),
    member.left && t("pool.is.out"),
  ].filter(Boolean);
  const note = () => {
    // not disabled meanwhile: that would take the keyboard away from it
    if (action.isPending) return;
    const received = !member.received;
    setAsked(received);
    action.mutate(
      {
        method: "PUT",
        path: `pools/${pool.id}/members/${member.userId}/received`,
        body: { received },
      },
      { onSettled: () => setAsked(undefined) },
    );
  };

  return (
    <>
      <div className="flex items-center gap-2">
        <Tick
          label={name}
          name={t("pool.received", { name })}
          hint={facts.join(", ")}
          face={member}
          checked={asked ?? member.received}
          onChange={note}
        />
        {children}
      </div>
      <Failure error={action.error} />
    </>
  );
}

function RemoveMember({ poolId, member }: { poolId: string; member: Member }) {
  const { t } = useTranslation();
  const action = useAction();
  const name = member.displayName;
  const path = `pools/${poolId}/members/${member.userId}`;
  const remove: Action = {
    icon: "close",
    label: t("pool.remove"),
    danger: true,
    question: {
      title: t("pool.removeQuestion.title", { name }),
      body: t(member.received ? "pool.removeQuestion.withMoney" : "pool.removeQuestion.body", {
        name,
      }),
      action: t("pool.remove"),
    },
    run: () => action.mutateAsync({ method: "DELETE", path }),
    said: "removed",
  };

  return <ActionMenu label={t("group.actions", { name })} actions={[remove]} />;
}
