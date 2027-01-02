import type { Group } from "@present/contracts";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAction, useSaving } from "../../api/change.js";
import { primaryButton } from "../auth/field.js";
import type { Action } from "../ui/action-face.js";
import { ActionMenu } from "../ui/action-menu.js";
import { Choice } from "../ui/choice.js";
import { Failure } from "../ui/failure.js";
import { Sheet } from "../ui/sheet.js";
import { useUnsavedFields } from "../ui/use-unsaved.js";

type Member = Group["members"][number];

const memberPath = (group: Group, member: Member) => `groups/${group.id}/members/${member.userId}`;
/** Of somebody who is not the owner, and nobody can be made one by a role. */
const roleOf = (member: Member) => (member.role === "admin" ? "admin" : "member");

export function MemberActions({ group, member }: { group: Group; member: Member }) {
  const { t } = useTranslation();
  const router = useRouter();
  const [changing, setChanging] = useState(false);
  const { mutateAsync } = useAction();
  const name = member.displayName;
  const wishes: Action = {
    icon: "lists",
    label: t("group.wishes"),
    run: () => void router.navigate({ to: "/people/$userId", params: { userId: member.userId } }),
  };
  const role: Action = {
    icon: "star",
    label: t("group.changeRole"),
    hint: t(`group.roleNow.${roleOf(member)}`),
    run: () => setChanging(true),
  };
  const remove: Action = {
    icon: "close",
    label: t("group.remove"),
    danger: true,
    question: {
      title: t("group.removeQuestion.title", { name }),
      body: t("group.removeQuestion.body", { name }),
      action: t("group.remove"),
    },
    run: () => mutateAsync({ method: "DELETE", path: memberPath(group, member) }),
    said: "removed",
  };
  // roles are the owner's to give, and never to a guest (FR-011)
  const mayChangeRole = group.role === "owner" && !member.isGuest;

  return (
    <>
      <ActionMenu
        label={t("group.actions", { name })}
        actions={[wishes, ...(mayChangeRole ? [role] : []), remove]}
      />
      <Sheet
        open={changing}
        onClosed={() => setChanging(false)}
        title={t("group.roleOf", { name })}
      >
        {(close) => <RoleForm group={group} member={member} close={close} />}
      </Sheet>
    </>
  );
}

function RoleForm({ group, member, close }: { group: Group; member: Member; close: () => void }) {
  const { t } = useTranslation();
  const action = useSaving(close);
  const [role, setRole] = useState(roleOf(member));
  useUnsavedFields(role);

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        action.mutate({ method: "PATCH", path: memberPath(group, member), body: { role } });
      }}
    >
      <Choice
        legend={t("group.roleOf", { name: member.displayName })}
        isTitle
        options={(["admin", "member"] as const).map((value) => ({
          value,
          label: t(`group.roles.${value}`),
          hint: t(`group.may.${value}`),
        }))}
        value={role}
        onChange={setRole}
      />
      <button type="submit" className={primaryButton} disabled={action.isPending}>
        {t("group.save")}
      </button>
      <Failure error={action.error} />
    </form>
  );
}
