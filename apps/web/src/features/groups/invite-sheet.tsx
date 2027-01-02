import type { Group } from "@present/contracts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCreateInvite, useInvites } from "../../api/groups.js";
import { primaryButton } from "../auth/field.js";
import { isGoogleOn } from "../auth/google.js";
import { Failure } from "../ui/failure.js";
import { LinkToCopy } from "../ui/link-to-copy.js";
import { Sheet } from "../ui/sheet.js";
import { SwitchRow } from "../ui/switch-row.js";

export function InviteSheet({ group }: { group: Pick<Group, "id" | "name"> }) {
  const { t } = useTranslation();

  return (
    <Sheet
      trigger={t("invite.open")}
      className={primaryButton}
      title={t("invite.title", { group: group.name })}
    >
      {() => <NewLink groupId={group.id} />}
    </Sheet>
  );
}

/** The token goes in the fragment, so it reaches no server log (FR-006). */
const linkFor = (token: string) => `${window.location.origin}/invite#${token}`;

function NewLink({ groupId }: { groupId: string }) {
  const { t } = useTranslation();
  const create = useCreateInvite(groupId);
  const invites = useInvites(groupId);
  const [forOne, setForOne] = useState(false);
  // the links were read again before this one came, so one that is not among them is dead
  const isDead = invites.isSuccess && !invites.data.some((invite) => invite.id === create.data?.id);

  return (
    <>
      <p className="mb-4 text-small text-muted">
        {t(isGoogleOn() ? "invite.how" : "invite.howByEmail")}
      </p>
      {create.data && !isDead ? (
        <LinkToCopy url={linkFor(create.data.token)} copy={t("invite.copy")} />
      ) : (
        <>
          <SwitchRow
            label={t("invite.forOne")}
            hint={t("invite.forOneHint")}
            checked={forOne}
            onChange={setForOne}
          />
          <button
            type="button"
            className={primaryButton}
            disabled={create.isPending}
            onClick={() => create.mutate({ maxUses: forOne ? 1 : null })}
          >
            {t("invite.create")}
          </button>
        </>
      )}
      <Failure error={create.error} />
    </>
  );
}
