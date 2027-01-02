import type { Group } from "@present/contracts";
import { useTranslation } from "react-i18next";
import { useAction } from "../../api/change.js";
import type { Action } from "../ui/action-face.js";
import { ActionMenu } from "../ui/action-menu.js";

type Member = Group["members"][number];

export function MemberActions({ group, member }: { group: Group; member: Member }) {
  const { t } = useTranslation();
  const { mutateAsync } = useAction();
  const name = member.displayName;
  const path = `groups/${group.id}/members/${member.userId}`;
  const role = member.role === "admin" ? "member" : "admin";
  // roles and ownership are the owner's to give, and never to a guest
  const ofOwner: Action[] = [
    {
      icon: "star",
      label: t(role === "admin" ? "group.makeAdmin" : "group.makeMember"),
      run: () => mutateAsync({ method: "PATCH", path, body: { role } }),
      said: "saved",
    },
    {
      icon: "profile",
      label: t("group.transfer"),
      question: {
        title: t("group.transferQuestion.title"),
        body: t("group.transferQuestion.body", { name }),
        action: t("group.transfer"),
      },
      run: () =>
        mutateAsync({
          method: "POST",
          path: `groups/${group.id}/transfer`,
          body: { userId: member.userId },
        }),
      said: "saved",
    },
  ];
  const remove: Action = {
    icon: "close",
    label: t("group.remove"),
    danger: true,
    question: {
      title: t("group.removeQuestion.title", { name }),
      body: t("group.removeQuestion.body", { name }),
      action: t("group.remove"),
    },
    run: () => mutateAsync({ method: "DELETE", path }),
    said: "removed",
  };

  return (
    <ActionMenu
      label={t("group.actions", { name })}
      actions={[...(group.role === "owner" && !member.isGuest ? ofOwner : []), remove]}
    />
  );
}
