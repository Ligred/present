import type { Group } from "@present/contracts";
import { useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAction, useSaving } from "../../api/change.js";
import type { Action } from "../ui/action-face.js";
import { ActionMenu } from "../ui/action-menu.js";
import { Failure } from "../ui/failure.js";
import { Sheet } from "../ui/sheet.js";
import { GroupForm } from "./group-form.js";
import { showsSettings } from "./permissions.js";
import { possibleOwners, TransferGroup } from "./transfer-group.js";

/** Leaves the screen of a group that is no longer the caller's. */
function useGoodbye(path: string) {
  const router = useRouter();
  const { mutateAsync } = useAction(() => void router.navigate({ to: "/people", replace: true }));
  return () => mutateAsync({ method: "DELETE", path });
}

/** What somebody with an account can do with a group that they are in, each by their role. */
export function GroupMenu({ group, myId }: { group: Group; myId: string }) {
  const { t } = useTranslation();
  const [opened, setOpened] = useState<"look" | "transfer">();
  const closed = () => setOpened(undefined);
  const isOwner = group.role === "owner";
  const look: Action = { icon: "edit", label: t("group.look"), run: () => setOpened("look") };
  const transfer: Action = {
    icon: "profile",
    label: t("group.transfer"),
    run: () => setOpened("transfer"),
  };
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
  const leave: Action = {
    icon: "close",
    label: t("group.leave"),
    danger: true,
    question: {
      title: t("group.leaveQuestion.title"),
      body: t("group.leaveQuestion.body"),
      action: t("group.leave"),
    },
    run: useGoodbye(`groups/${group.id}/members/${myId}`),
    said: "left",
  };

  return (
    <>
      <ActionMenu
        label={t("group.settings")}
        actions={[
          ...(showsSettings(group.role) ? [look] : []),
          ...(isOwner && possibleOwners(group).length ? [transfer] : []),
          isOwner ? remove : leave,
        ]}
      />
      <Sheet open={opened === "look"} onClosed={closed} title={t("group.look")}>
        {(close) => <EditGroup group={group} close={close} />}
      </Sheet>
      <Sheet open={opened === "transfer"} onClosed={closed} title={t("group.newOwner")}>
        {(close) => <TransferGroup group={group} close={close} />}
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
