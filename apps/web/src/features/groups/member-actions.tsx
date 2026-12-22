import type { Group } from "@present/contracts";
import { useTranslation } from "react-i18next";
import { useGroupAction } from "../../api/groups.js";
import { primaryButton } from "../auth/field.js";
import { softButton } from "../ui/buttons.js";
import { Confirm } from "../ui/confirm.js";
import { Failure } from "../ui/failure.js";
import { Sheet } from "../ui/sheet.js";

type Member = Group["members"][number];

export function MemberActions({ group, member }: { group: Group; member: Member }) {
  const { t } = useTranslation();
  const action = useGroupAction();
  const title = t("group.actions", { name: member.displayName });
  const path = `groups/${group.id}/members/${member.userId}`;

  return (
    <Sheet trigger="⋯" triggerLabel={title} className={softButton} title={title}>
      {(close) => (
        <>
          {group.role === "owner" && !member.isGuest && (
            <OwnerActions group={group} member={member} close={close} />
          )}
          <Confirm
            trigger={t("group.remove")}
            question={t("group.removeQuestion", { name: member.displayName })}
            action={t("group.remove")}
            onConfirm={() => action.mutate({ method: "DELETE", path }, { onSuccess: close })}
          />
          <Failure error={action.error} />
        </>
      )}
    </Sheet>
  );
}

/** Roles and ownership are the owner's to give, and never to a guest. */
function OwnerActions({
  group,
  member,
  close,
}: {
  group: Group;
  member: Member;
  close: () => void;
}) {
  const { t } = useTranslation();
  const action = useGroupAction();
  const role = member.role === "admin" ? "member" : "admin";

  return (
    <>
      <button
        type="button"
        className={primaryButton}
        onClick={() =>
          action.mutate(
            {
              method: "PATCH",
              path: `groups/${group.id}/members/${member.userId}`,
              body: { role },
            },
            { onSuccess: close },
          )
        }
      >
        {t(role === "admin" ? "group.makeAdmin" : "group.makeMember")}
      </button>
      <Confirm
        trigger={t("group.transfer")}
        question={t("group.transferQuestion", { name: member.displayName })}
        action={t("group.transfer")}
        onConfirm={() =>
          action.mutate(
            {
              method: "POST",
              path: `groups/${group.id}/transfer`,
              body: { userId: member.userId },
            },
            { onSuccess: close },
          )
        }
      />
      <Failure error={action.error} />
    </>
  );
}
