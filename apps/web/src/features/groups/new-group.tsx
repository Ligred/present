import { useTranslation } from "react-i18next";
import { useCreateGroup } from "../../api/groups.js";
import { say } from "../../toast.js";
import { useOpenNew } from "../shell/use-open-new.js";
import { Failure } from "../ui/failure.js";
import { Sheet, type Opener } from "../ui/sheet.js";
import { GroupForm } from "./group-form.js";

export function NewGroup(opener: Opener) {
  const { t } = useTranslation();
  const open = useOpenNew();
  // the first group takes away the invitation to make one, and this sheet with it; one that was
  // opened from elsewhere stays over the new screen unless it is told to close
  const create = useCreateGroup((group) => {
    opener.onClosed?.();
    open({ to: "/groups/$groupId", params: { groupId: group.id } });
    say("created");
  });

  return (
    <Sheet {...opener} title={t("people.newGroup")}>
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
