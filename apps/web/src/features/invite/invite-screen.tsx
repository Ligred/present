import { useLocation, useRouter } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useAcceptInvite, useInvitePreview } from "../../api/groups.js";
import { useSession } from "../../auth/use-session.js";
import { AuthScreen } from "../auth/auth-screen.js";
import { primaryButton, quietButton } from "../auth/field.js";
import { loadPending } from "../auth/flow.js";
import { Failure } from "../ui/failure.js";

/**
 * Where an invite link lands. Signing in happens on this same address, so the token stays
 * in the fragment and is never copied into a query string that a server would log.
 */
export function InviteScreen() {
  const token = useLocation({ select: (location) => location.hash });
  const preview = useInvitePreview(token);
  // a code step survives a reload, so the sign-in it belongs to is shown again
  const [signingIn, setSigningIn] = useState(() => loadPending().step !== "welcome");

  if (!token || preview.isError) return <DeadInvite error={preview.error} />;
  if (!preview.data) return null;
  if (signingIn) return <AuthScreen onSignedIn={() => setSigningIn(false)} />;
  return (
    <Invitation
      token={token}
      groupName={preview.data.groupName}
      onSignIn={() => setSigningIn(true)}
    />
  );
}

function Invitation({
  token,
  groupName,
  onSignIn,
}: {
  token: string;
  groupName: string;
  onSignIn: () => void;
}) {
  const { t } = useTranslation();
  const session = useSession();

  return (
    <Card>
      <p className="mb-6">{t("join.invited", { name: groupName })}</p>
      {session === true && <Join token={token} />}
      {session === false && (
        <button type="button" className={primaryButton} onClick={onSignIn}>
          {t("join.signIn")}
        </button>
      )}
    </Card>
  );
}

function Join({ token }: { token: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const accept = useAcceptInvite();

  return (
    <>
      <button
        type="button"
        className={primaryButton}
        disabled={accept.isPending}
        onClick={() =>
          accept.mutate(token, {
            onSuccess: (group) =>
              void router.navigate({ to: "/groups/$groupId", params: { groupId: group.id } }),
          })
        }
      >
        {t("join.join")}
      </button>
      <Failure error={accept.error} />
    </>
  );
}

function DeadInvite({ error }: { error: Error | null }) {
  const { t } = useTranslation();
  const router = useRouter();

  return (
    <Card>
      {error ? <Failure error={error} /> : <p className="font-bold">{t("join.invalid")}</p>}
      <p className="mb-6 text-muted">{t("join.askAgain")}</p>
      <button
        type="button"
        className={quietButton}
        onClick={() => void router.navigate({ to: "/" })}
      >
        {t("notFound.home")}
      </button>
    </Card>
  );
}

function Card({ children }: { children: ReactNode }) {
  const { t } = useTranslation();

  return (
    <main className="mx-auto max-w-sm p-6">
      <h1 className="mb-4 text-heading font-extrabold tracking-tight">{t("join.title")}</h1>
      {children}
    </main>
  );
}
