import type { Invite } from "@present/contracts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useCreateInvite, useInvites } from "../../api/groups.js";
import { useAction } from "../../api/change.js";
import { useMe } from "../../api/me.js";
import { primaryButton } from "../auth/field.js";
import { daysUntil, localDay } from "../events/day.js";
import { useToday } from "../shell/use-today.js";
import { row } from "../ui/buttons.js";
import { Confirm } from "../ui/confirm.js";
import { Failure } from "../ui/failure.js";
import { LinkToCopy } from "../ui/link-to-copy.js";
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
  const invites = useInvites(groupId);
  const [forOne, setForOne] = useState(false);
  // the links were read again before this one came, so one that is not among them is dead
  const isDead = invites.isSuccess && !invites.data.some((invite) => invite.id === create.data?.id);

  return (
    <>
      <p className="mb-3 text-muted">{t("invite.expires")}</p>
      {create.data && !isDead ? (
        <LinkToCopy url={linkFor(create.data.token)} />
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

/** How long a link still works, and how many have joined by it once somebody has. */
export function useInviteWords() {
  const { t } = useTranslation();
  const today = useToday();

  return ({ expiresAt, uses }: Invite): string => {
    const days = daysUntil(localDay(new Date(expiresAt)), today);
    return [
      days > 0 ? t("invite.works", { count: days }) : t("invite.worksToday"),
      uses > 0 && t("invite.joined", { count: uses }),
    ]
      .filter(Boolean)
      .join(", ");
  };
}

function ActiveInvite({ invite, mayRevoke }: { invite: Invite; mayRevoke: boolean }) {
  const { t } = useTranslation();
  const words = useInviteWords();
  const revoke = useAction();
  const { data: me } = useMe();

  return (
    <li className={row}>
      <span className="flex-1 text-small">
        <span className="block">{words(invite)}</span>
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
