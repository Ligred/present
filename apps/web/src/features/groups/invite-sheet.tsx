import type { Invite } from "@present/contracts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCreateInvite, useInvites } from "../../api/groups.js";
import { useAction } from "../../api/change.js";
import { useMe } from "../../api/me.js";
import { Field, primaryButton, quietButton } from "../auth/field.js";
import { row } from "../ui/buttons.js";
import { Confirm } from "../ui/confirm.js";
import { Failure } from "../ui/failure.js";
import { Sheet } from "../ui/sheet.js";
import { Tick } from "../ui/tick.js";

type MayRevoke = (createdBy: string) => boolean;

export function InviteSheet({ groupId, mayRevoke }: { groupId: string; mayRevoke: MayRevoke }) {
  const { t } = useTranslation();

  return (
    <Sheet trigger={t("invite.open")} className={primaryButton} title={t("invite.title")}>
      {() => (
        <>
          <NewLink groupId={groupId} />
          <ActiveInvites groupId={groupId} mayRevoke={mayRevoke} />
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
  const [forOne, setForOne] = useState(false);

  return (
    <>
      <p className="mb-3 text-muted">{t("invite.expires")}</p>
      {create.data ? (
        <Link url={linkFor(create.data.token)} />
      ) : (
        <>
          <div className="mb-3 rounded-card bg-soft px-4">
            <Tick
              label={t("invite.forOne")}
              hint={t("invite.forOneHint")}
              checked={forOne}
              onChange={() => setForOne(!forOne)}
            />
          </div>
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
      {/* the phone's own list of chats, where the browser has one */}
      {"share" in navigator && (
        <button
          type="button"
          className={quietButton}
          // closing that list without a choice is no failure
          onClick={() => void navigator.share({ url }).catch(() => undefined)}
        >
          {t("invite.share")}
        </button>
      )}
      <p role="status" className="text-ok-text">
        {copied && t("invite.copied")}
      </p>
    </div>
  );
}

function ActiveInvites({ groupId, mayRevoke }: { groupId: string; mayRevoke: MayRevoke }) {
  const { t } = useTranslation();
  const invites = useInvites(groupId);
  if (!invites.data?.length) return null;

  return (
    <section className="mt-4">
      <h3 className="font-extrabold">{t("invite.active")}</h3>
      <ul>
        {invites.data.map((invite) => (
          <ActiveInvite key={invite.id} invite={invite} mayRevoke={mayRevoke(invite.createdBy)} />
        ))}
      </ul>
    </section>
  );
}

function ActiveInvite({ invite, mayRevoke }: { invite: Invite; mayRevoke: boolean }) {
  const { t, i18n } = useTranslation();
  const revoke = useAction();
  const { data: me } = useMe();
  const until = new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "long" });

  return (
    <li className={row}>
      <span className="flex-1 text-small">
        <span className="block">
          {t("invite.until", { date: until.format(new Date(invite.expiresAt)), uses: invite.uses })}
        </span>
        {invite.createdBy === me?.id && (
          <span className="block text-muted">{t("invite.mine")}</span>
        )}
        {invite.maxUses === 1 && <span className="block text-muted">{t("invite.forOne")}</span>}
      </span>
      {mayRevoke && (
        <span>
          <Confirm
            trigger={t("invite.revoke")}
            title={t("invite.revokeQuestion.title")}
            body={t("invite.revokeQuestion.body")}
            action={t("invite.revoke")}
            back={t("common.keep")}
            onConfirm={() => revoke.mutateAsync({ method: "DELETE", path: `invites/${invite.id}` })}
          />
        </span>
      )}
    </li>
  );
}
