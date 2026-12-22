import type { Group } from "@present/contracts";
import { useRouter } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useGroupAction } from "../../api/groups.js";
import { softButton } from "../ui/buttons.js";
import { Confirm } from "../ui/confirm.js";
import { Failure } from "../ui/failure.js";
import { Sheet } from "../ui/sheet.js";
import { GroupForm } from "./group-form.js";

/** Leaves the screen of a group that is no longer the caller's. */
function useGoodbye(method: string, path: string) {
  const router = useRouter();
  const action = useGroupAction();
  const run = () =>
    action.mutate({ method, path }, { onSuccess: () => void router.navigate({ to: "/people" }) });
  return { run, error: action.error };
}

export function GroupSettings({ group }: { group: Group }) {
  const { t } = useTranslation();
  const action = useGroupAction();

  return (
    <Sheet trigger={t("group.settings")} className={softButton} title={t("group.settings")}>
      {(close) => (
        <>
          <GroupForm
            initial={{ name: group.name, emoji: group.emoji }}
            submit={t("group.save")}
            busy={action.isPending}
            onSubmit={(body) =>
              action.mutate(
                { method: "PATCH", path: `groups/${group.id}`, body },
                { onSuccess: close },
              )
            }
          />
          <Failure error={action.error} />
          {group.role === "owner" && <DeleteGroup group={group} />}
        </>
      )}
    </Sheet>
  );
}

function DeleteGroup({ group }: { group: Group }) {
  const { t } = useTranslation();
  const remove = useGoodbye("DELETE", `groups/${group.id}`);

  return (
    <>
      <Confirm
        trigger={t("group.delete")}
        question={t("group.deleteQuestion", { name: group.name })}
        action={t("group.delete")}
        onConfirm={remove.run}
      />
      <Failure error={remove.error} />
    </>
  );
}

export function LeaveGroup({ groupId, userId }: { groupId: string; userId: string }) {
  const { t } = useTranslation();
  const leave = useGoodbye("DELETE", `groups/${groupId}/members/${userId}`);

  return (
    <>
      <Confirm
        trigger={t("group.leave")}
        question={t("group.leaveQuestion")}
        action={t("group.leave")}
        onConfirm={leave.run}
      />
      <Failure error={leave.error} />
    </>
  );
}
