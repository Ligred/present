import type { Group } from "@present/contracts";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAction } from "../../api/change.js";
import { say } from "../../toast.js";
import { Choice } from "../ui/choice.js";
import { Confirm } from "../ui/confirm.js";
import { SheetFooter } from "../ui/sheet-footer.js";
import { useUnsaved } from "../ui/use-unsaved.js";

/** Never a guest (FR-011). */
export const possibleOwners = ({ members }: Group) =>
  members.filter((member) => !member.isGuest && member.role !== "owner");

/** Who gets the group; its owner stays in it as an admin. */
export function TransferGroup({ group, close }: { group: Group; close: () => void }) {
  const { t } = useTranslation();
  const formId = useId();
  const [chosen, setChosen] = useState("");
  const [asking, setAsking] = useState(false);
  const { mutateAsync } = useAction();
  useUnsaved(chosen !== "");
  const name = group.members.find((member) => member.userId === chosen)?.displayName;

  return (
    <>
      <form
        id={formId}
        onSubmit={(event) => {
          event.preventDefault();
          setAsking(true);
        }}
      >
        <p className="mb-4 text-small text-muted">{t("group.transferHint")}</p>
        <Choice
          legend={t("group.newOwner")}
          isTitle
          options={possibleOwners(group).map((member) => ({
            value: member.userId,
            label: member.displayName,
            hint: t(`group.roles.${member.role}`),
            face: member,
          }))}
          value={chosen}
          onChange={setChosen}
        />
        <SheetFooter
          form={formId}
          submit={t("group.handOver")}
          disabled={!name}
          // the question says itself what went wrong
          error={null}
        />
      </form>
      <Confirm
        open={asking && name !== undefined}
        onClosed={() => setAsking(false)}
        title={t("group.transferQuestion.title")}
        body={t("group.transferQuestion.body", { name })}
        action={t("group.handOver")}
        calm
        onConfirm={async () => {
          await mutateAsync({
            method: "POST",
            path: `groups/${group.id}/transfer`,
            body: { userId: chosen },
          });
          close();
          say("saved");
        }}
      />
    </>
  );
}
