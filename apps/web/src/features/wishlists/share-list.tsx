import type { OwnWishlist } from "@present/contracts";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAction } from "../../api/change.js";
import { useShareToken } from "../../api/wishlists.js";
import { Field, primaryButton } from "../auth/field.js";
import { Confirm } from "../ui/confirm.js";
import { Failure } from "../ui/failure.js";
import { Loading } from "../ui/loading.js";
import { Step } from "./step.js";

/** The link of a list; one that has none asks before it is opened to anyone with a link. */
export function ShareList({ list }: { list: OwnWishlist }) {
  return list.audience.visibility === "link" ? (
    <Step>
      <ShareLink listId={list.id} />
    </Step>
  ) : (
    <MakePublic listId={list.id} />
  );
}

function MakePublic({ listId }: { listId: string }) {
  const { t } = useTranslation();
  const open = useAction();

  return (
    <>
      <p className="mb-2 font-bold">{t("share.question")}</p>
      <p className="mb-4 text-muted">{t("share.warning")}</p>
      <button
        type="button"
        className={primaryButton}
        disabled={open.isPending}
        onClick={() =>
          open.mutate({
            method: "PATCH",
            path: `wishlists/${listId}`,
            body: { audience: { visibility: "link" } },
          })
        }
      >
        {t("share.open")}
      </button>
      <Failure error={open.error} />
    </>
  );
}

/** The token goes in the fragment, so it reaches no server log (FR-006). */
const linkFor = (token: string) => `${window.location.origin}/shared#${token}`;

function ShareLink({ listId }: { listId: string }) {
  const { t } = useTranslation();
  const token = useShareToken(listId);
  const reset = useAction();
  // the link that was copied: after a reset the new one has not been
  const [copied, setCopied] = useState<string>();
  if (token.error) return <Failure error={token.error} onRetry={() => void token.refetch()} />;
  if (!token.data) return <Loading />;
  const url = linkFor(token.data);

  return (
    <div className="space-y-2">
      <p className="text-muted">{t("share.hint")}</p>
      <Field label={t("share.link")} value={url} readOnly />
      <button
        type="button"
        className={primaryButton}
        // the old link is dead before the new one is read
        disabled={reset.isPending}
        onClick={() => void navigator.clipboard.writeText(url).then(() => setCopied(url))}
      >
        {t("share.copy")}
      </button>
      <p role="status" className="text-ok-text">
        {copied === url && t("share.copied")}
      </p>
      <Confirm
        trigger={t("share.reset")}
        title={t("share.resetQuestion.title")}
        body={t("share.resetQuestion.body")}
        action={t("share.reset")}
        onConfirm={() =>
          reset.mutateAsync({ method: "POST", path: `wishlists/${listId}/share-link/reset` })
        }
      />
    </div>
  );
}
