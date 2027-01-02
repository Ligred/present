import type { Group, Invite } from "@present/contracts";
import { useTranslation } from "react-i18next";
import { useAction } from "../../api/change.js";
import { useInvites } from "../../api/groups.js";
import { say } from "../../toast.js";
import { daysUntil, localDay } from "../events/day.js";
import { Icon } from "../shell/icons.js";
import { useToday } from "../shell/use-today.js";
import { iconButton, row } from "../ui/buttons.js";
import { Confirm } from "../ui/confirm.js";
import { Failure } from "../ui/failure.js";
import { Rising } from "../ui/rising.js";
import { useFocusAfterRemoval } from "../ui/use-focus-after-removal.js";
import { mayRevoke as revocableBy } from "./permissions.js";

/** The links that still let people in: all of them for who runs the group, else one's own. */
export function GroupInvites({ group, myId }: { group: Group; myId: string }) {
  const { t } = useTranslation();
  const invites = useInvites(group.id);
  const list = useFocusAfterRemoval<HTMLUListElement>(invites.data?.length);
  const isRevocable = revocableBy(myId, group.role);
  const title = (createdBy: string) => {
    if (createdBy === myId) return t("invite.mine");
    const maker = group.members.find((member) => member.userId === createdBy);
    // one who joined since the group was read is not known yet
    return maker ? t("invite.by", { name: maker.displayName }) : t("link.label");
  };
  if (!invites.data)
    return <Failure error={invites.error} onRetry={() => void invites.refetch()} />;
  // where the keyboard goes when the last one is revoked
  if (!invites.data.length) return <ul ref={list} tabIndex={-1} className="outline-none" />;

  return (
    <section aria-labelledby="invites">
      <h2 id="invites" className="mb-2 text-title font-extrabold">
        {t(group.role === "member" ? "invite.yours" : "invite.active")}
      </h2>
      <Rising ref={list} tabIndex={-1} className="outline-none">
        {invites.data.map((invite) => (
          <ActiveInvite
            key={invite.id}
            invite={invite}
            title={title(invite.createdBy)}
            mayRevoke={isRevocable(invite.createdBy)}
          />
        ))}
      </Rising>
    </section>
  );
}

/** How long a link still works, and how many have joined by it once somebody has. */
export function useInviteWords() {
  const { t } = useTranslation();
  const today = useToday();

  return ({ expiresAt, uses }: Invite): string => {
    const days = daysUntil(localDay(new Date(expiresAt)), today);
    return [
      days > 0 ? t("invite.works", { count: days }) : t("invite.worksToday"),
      uses > 0 && t("invite.joined", { count: uses }),
    ]
      .filter(Boolean)
      .join(", ");
  };
}

function ActiveInvite({
  invite,
  title,
  mayRevoke,
}: {
  invite: Invite;
  /** Whose link it is. */
  title: string;
  mayRevoke: boolean;
}) {
  const { t } = useTranslation();
  const words = useInviteWords();
  const { mutateAsync } = useAction();

  return (
    <li className={row}>
      <span className="flex size-11 shrink-0 items-center justify-center rounded-pill bg-soft">
        <Icon name="link" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 font-bold break-words">{title}</span>
        <span className="block text-small text-muted">{words(invite)}</span>
        {invite.maxUses === 1 && (
          <span className="block text-small text-muted">{t("invite.forOne")}</span>
        )}
      </span>
      {mayRevoke && (
        <Confirm
          trigger={<Icon name="close" />}
          triggerLabel={t("invite.revokeOne", { link: `${title}, ${words(invite)}` })}
          className={iconButton}
          title={t("invite.revokeQuestion.title")}
          body={t("invite.revokeQuestion.body")}
          action={t("invite.revoke")}
          back={t("common.keep")}
          onConfirm={async () => {
            await mutateAsync({ method: "DELETE", path: `invites/${invite.id}` });
            say("removed");
          }}
        />
      )}
    </li>
  );
}
