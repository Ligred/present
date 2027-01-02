import type { Group } from "@present/contracts";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAction, useSaving } from "../../api/change.js";
import { say } from "../../toast.js";
import type { Action } from "../ui/action-face.js";
import { ActionMenu } from "../ui/action-menu.js";
import { Confirm } from "../ui/confirm.js";
import { Failure } from "../ui/failure.js";
import { Sheet } from "../ui/sheet.js";
import { GroupForm } from "./group-form.js";

/** Leaves the screen of a group that is no longer the caller's. */
function useGoodbye(path: string) {
  const router = useRouter();
  const { mutateAsync } = useAction(() => void router.navigate({ to: "/people", replace: true }));
  return () => mutateAsync({ method: "DELETE", path });
}

export function GroupSettings({ group }: { group: Group }) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const remove: Action = {
    icon: "trash",
    label: t("group.delete"),
    danger: true,
    question: {
      title: t("group.deleteQuestion.title", { name: group.name }),
      body: t("group.deleteQuestion.body"),
      action: t("group.delete"),
      back: t("common.keep"),
    },
    run: useGoodbye(`groups/${group.id}`),
    said: "deleted",
  };

  return (
    <>
      <ActionMenu
        label={t("group.settings")}
        actions={[
          { icon: "edit", label: t("group.look"), run: () => setEditing(true) },
          ...(group.role === "owner" ? [remove] : []),
        ]}
      />
      <Sheet open={editing} onClosed={() => setEditing(false)} title={t("group.look")}>
        {(close) => <EditGroup group={group} close={close} />}
      </Sheet>
    </>
  );
}

function EditGroup({ group, close }: { group: Group; close: () => void }) {
  const { t } = useTranslation();
  const action = useSaving(close);

  return (
    <>
      <GroupForm
        initial={{ name: group.name, emoji: group.emoji }}
        submit={t("group.save")}
        busy={action.isPending}
        onSubmit={(body) => action.mutate({ method: "PATCH", path: `groups/${group.id}`, body })}
      />
      <Failure error={action.error} />
    </>
  );
}

export function LeaveGroup({ groupId, userId }: { groupId: string; userId: string }) {
  const { t } = useTranslation();
  const leave = useGoodbye(`groups/${groupId}/members/${userId}`);

  return (
    <Confirm
      trigger={t("group.leave")}
      title={t("group.leaveQuestion.title")}
      body={t("group.leaveQuestion.body")}
      action={t("group.leave")}
      onConfirm={async () => {
        await leave();
        say("left");
      }}
    />
  );
}
