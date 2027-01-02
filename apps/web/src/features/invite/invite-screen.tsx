import { Link, useLocation } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "../../api/client.js";
import { useInvitePreview } from "../../api/groups.js";
import { useMe } from "../../api/me.js";
import { useSession } from "../../auth/use-session.js";
import { AuthScreen } from "../auth/auth-screen.js";
import { primaryButton, quietButton } from "../auth/field.js";
import { loadPending } from "../auth/flow.js";
import { StatusScreen } from "../shell/status-screen.js";
import { linkButton } from "../ui/buttons.js";
import { Failure } from "../ui/failure.js";
import { Loading } from "../ui/loading.js";
import { GuestEntry } from "./guest-entry.js";
import { useJoin } from "./use-join.js";

/**
 * Where an invite link lands. Signing in happens on this same address, so the token stays
 * in the fragment and is never copied into a query string that a server would log.
 */
export function InviteScreen() {
  const token = useLocation({ select: (location) => location.hash });
  const preview = useInvitePreview(token);
  // a code step survives a reload, so the sign-in it belongs to is shown again
  const [signingIn, setSigningIn] = useState(() => loadPending().step !== "welcome");

  const error = preview.error ?? preview.failureReason;
  const dead = error instanceof ApiError && error.status === 404;
  if (!token || dead) return <DeadInvite />;
  if (error) {
    return (
      <Card>
        <Failure error={error} onRetry={() => void preview.refetch()} />
      </Card>
    );
  }
  if (!preview.data) {
    return (
      <main className="mx-auto max-w-sm p-6">
        <Loading shape="form" titled />
      </main>
    );
  }
  if (signingIn) {
    const leave = () => setSigningIn(false);
    return <AuthScreen onSignedIn={leave} onBack={leave} />;
  }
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
  const [asGuest, setAsGuest] = useState(false);
  const visitor = <Visitor onSignIn={onSignIn} onGuest={() => setAsGuest(true)} />;

  return (
    <Card>
      <p className="mb-6">{t("join.invited", { name: groupName })}</p>
      {asGuest && <GuestEntry token={token} />}
      {!asGuest && session === true && <Member token={token} />}
      {!asGuest && session === false && visitor}
    </Card>
  );
}

/** Someone with a session; a guest who never finished joining still has to give a name. */
function Member({ token }: { token: string }) {
  const me = useMe();
  if (!me.data) return <Failure error={me.error} onRetry={() => void me.refetch()} />;
  return me.data.isGuest && !me.data.displayName ? (
    <GuestEntry token={token} />
  ) : (
    <Join token={token} />
  );
}

function Visitor({ onSignIn, onGuest }: { onSignIn: () => void; onGuest: () => void }) {
  const { t } = useTranslation();

  return (
    <>
      <button type="button" className={primaryButton} onClick={onSignIn}>
        {t("join.signIn")}
      </button>
      <button type="button" className={quietButton} onClick={onGuest}>
        {t("join.asGuest")}
      </button>
    </>
  );
}

function Join({ token }: { token: string }) {
  const { t } = useTranslation();
  const { join, busy, error } = useJoin(token);

  return (
    <>
      <button type="button" className={primaryButton} disabled={busy} onClick={() => join()}>
        {t("join.join")}
      </button>
      <Failure error={error} />
    </>
  );
}

function DeadInvite() {
  const { t } = useTranslation();

  return (
    <main className="px-4 py-6">
      <div role="alert">
        <StatusScreen icon="link" title={t("join.invalid")} body={t("join.askAgain")}>
          <Link to="/" className={linkButton}>
            {t("notFound.home")}
          </Link>
        </StatusScreen>
      </div>
    </main>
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
