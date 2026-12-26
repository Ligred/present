import type { Invite } from "@present/contracts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCreateInvite, useInvites } from "../../api/groups.js";
import { useAction } from "../../api/change.js";
import { Field, primaryButton } from "../auth/field.js";
import { row } from "../ui/buttons.js";
import { Confirm } from "../ui/confirm.js";
import { Failure } from "../ui/failure.js";
import { Sheet } from "../ui/sheet.js";

export function InviteSheet({ groupId }: { groupId: string }) {
  const { t } = useTranslation();

  return (
    <Sheet trigger={t("invite.open")} className={primaryButton} title={t("invite.title")}>
      {() => (
        <>
          <NewLink groupId={groupId} />
          <ActiveInvites groupId={groupId} />
        </>
      )}
    </Sheet>
  );
}

/** The token goes in the fragment, so it reaches no server log (FR-006). */
const linkFor = (token: string) => `${window.location.origin}/invite#${token}`;

function NewLink({ groupId }: { groupId: string }) {
  const { t } = useTranslation();
  const create = useCreateInvite(groupId);

  return (
    <>
      <p className="mb-3 text-muted">{t("invite.expires")}</p>
      {create.data ? (
        <Link url={linkFor(create.data.token)} />
      ) : (
        <button
          type="button"
          className={primaryButton}
          disabled={create.isPending}
          onClick={() => create.mutate(undefined)}
        >
          {t("invite.create")}
        </button>
      )}
      <Failure error={create.error} />
    </>
  );
}

function Link({ url }: { url: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);

  return (
    <div className="space-y-2">
      <Field label={t("invite.link")} value={url} readOnly />
      <button
        type="button"
        className={primaryButton}
        onClick={() => void navigator.clipboard.writeText(url).then(() => setCopied(true))}
      >
        {t("invite.copy")}
      </button>
      <p role="status" className="text-ok-text">
        {copied && t("invite.copied")}
      </p>
    </div>
  );
}

function ActiveInvites({ groupId }: { groupId: string }) {
  const { t } = useTranslation();
  const invites = useInvites(groupId);
  if (!invites.data?.length) return null;

  return (
    <section className="mt-4">
      <h3 className="font-extrabold">{t("invite.active")}</h3>
      <ul>
        {invites.data.map((invite) => (
          <ActiveInvite key={invite.id} invite={invite} />
        ))}
      </ul>
    </section>
  );
}

function ActiveInvite({ invite }: { invite: Invite }) {
  const { t, i18n } = useTranslation();
  const revoke = useAction();
  const until = new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "long" });

  return (
    <li className={row}>
      <span className="flex-1 text-small">
        {t("invite.until", { date: until.format(new Date(invite.expiresAt)), uses: invite.uses })}
      </span>
      <span>
        <Confirm
          trigger={t("invite.revoke")}
          question={t("invite.revokeQuestion")}
          action={t("invite.revoke")}
          onConfirm={() => revoke.mutate({ method: "DELETE", path: `invites/${invite.id}` })}
        />
        <Failure error={revoke.error} />
      </span>
    </li>
  );
}
