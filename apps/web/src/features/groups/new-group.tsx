import { useRouter } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useCreateGroup } from "../../api/groups.js";
import { Failure } from "../ui/failure.js";
import { Sheet } from "../ui/sheet.js";
import { GroupForm } from "./group-form.js";

export function NewGroup({ trigger, className }: { trigger: ReactNode; className: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  // the first group takes away the invitation to make one, and this sheet with it
  const create = useCreateGroup(
    (group) => void router.navigate({ to: "/groups/$groupId", params: { groupId: group.id } }),
  );

  return (
    <Sheet trigger={trigger} className={className} title={t("people.newGroup")}>
      {() => (
        <>
          <GroupForm
            initial={{ name: "", emoji: "" }}
            submit={t("group.create")}
            busy={create.isPending}
            onSubmit={(values) => create.mutate(values)}
          />
          <Failure error={create.error} />
        </>
      )}
    </Sheet>
  );
}
