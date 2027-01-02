import { Link, useLocation } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "../../api/client.js";
import { useInvitePreview } from "../../api/groups.js";
import { useMe } from "../../api/me.js";
import { useAccountEmail, useSession } from "../../auth/use-session.js";
import { AuthScreen } from "../auth/auth-screen.js";
import { FormPage, HeroPage, StepTitle } from "../auth/entry-page.js";
import { primaryButton, quietButton } from "../auth/field.js";
import { loadPending } from "../auth/flow.js";
import { GoogleButton, GoogleFault } from "../auth/google-button.js";
import { isGoogleOn } from "../auth/google.js";
import { StatusScreen } from "../shell/status-screen.js";
import { Avatar } from "../ui/avatar.js";
import { linkButton, wideSoftButton } from "../ui/buttons.js";
import { Failure } from "../ui/failure.js";
import { Loading } from "../ui/loading.js";
import { GuestEntry } from "./guest-entry.js";
import { useJoin } from "./use-join.js";

/**
 * Where an invite link lands. Signing in happens on this same address, so the token stays
 * in the fragment and is never copied into a query string that a server would log.
 */
export function InviteScreen() {
  const { t } = useTranslation();
  const token = useLocation({ select: (location) => location.hash });
  const session = useSession();
  // a code step survives a reload, so the sign-in it belongs to is shown again
  const [signingIn, setSigningIn] = useState(() => loadPending().step !== "welcome");
  // the group that a guest is entering
  const [entering, setEntering] = useState<string>();
  // both make a session before they are over, and the invitation is not read again for that
  const preview = useInvitePreview(token, session, !signingIn && entering === undefined);

  if (signingIn) {
    const leave = () => setSigningIn(false);
    return <AuthScreen onSignedIn={leave} from={{ page: "invite", leave }} />;
  }
  if (entering !== undefined) {
    return (
      <FormPage step="guest" onBack={() => setEntering(undefined)}>
        <StepTitle
          title={t("join.guestName")}
          text={t("join.guestNameHint", { group: entering })}
        />
        <GuestEntry token={token} />
      </FormPage>
    );
  }
  const error = preview.error ?? preview.failureReason;
  const dead = error instanceof ApiError && error.status === 404;
  if (!token || dead) return <DeadInvite />;
  if (!preview.data) {
    return (
      <main className="mx-auto max-w-sm p-6">
        {error ? (
          <>
            <h1 className="mb-4 text-heading font-extrabold tracking-tight">{t("join.title")}</h1>
            <Failure error={error} onRetry={() => void preview.refetch()} />
          </>
        ) : (
          <Loading shape="form" titled />
        )}
      </main>
    );
  }
  const { groupName: group, inviter, groupId } = preview.data;
  // an account without a name calls nobody by it
  const name = inviter?.displayName;
  const title = name ? t("join.invited", { name, group }) : t("join.invitedBySomeone", { group });
  const visitor = (
    <Visitor title={title} onSignIn={() => setSigningIn(true)} onGuest={() => setEntering(group)} />
  );
  return (
    <HeroPage>
      {name && (
        // no id comes with the name, so the color is the same for everyone
        <Avatar person={{ ...inviter, userId: "0" }} className="mx-auto size-14 text-title" />
      )}
      {groupId && <Inside groupId={groupId} group={group} />}
      {!groupId && (session ? <SignedIn token={token} title={title} visitor={visitor} /> : visitor)}
    </HeroPage>
  );
}

function Visitor({
  title,
  onSignIn,
  onGuest,
}: {
  title: string;
  onSignIn: () => void;
  onGuest: () => void;
}) {
  const { t } = useTranslation();

  return (
    <>
      <StepTitle title={title} text={t("join.why")} />
      <GoogleFault />
      <GoogleButton className={primaryButton} />
      <button
        type="button"
        className={isGoogleOn() ? wideSoftButton : primaryButton}
        onClick={onSignIn}
      >
        {t("join.signIn")}
      </button>
      <button type="button" className={quietButton} onClick={onGuest}>
        {t("join.asGuest")}
      </button>
    </>
  );
}

/** Someone with a session; a guest who never finished joining is a visitor still. */
function SignedIn({ token, title, visitor }: { token: string; title: string; visitor: ReactNode }) {
  const me = useMe();
  if (me.data) {
    const { isGuest, displayName } = me.data;
    return isGuest && !displayName ? (
      visitor
    ) : (
      <Join token={token} title={title} isGuest={isGuest} />
    );
  }
  if (!me.error) return <Loading shape="form" titled />;
  return (
    <>
      <StepTitle title={title} />
      <Failure error={me.error} onRetry={() => void me.refetch()} />
      <ToHome />
    </>
  );
}

function Join({ token, title, isGuest }: { token: string; title: string; isGuest: boolean }) {
  const { t } = useTranslation();
  const email = useAccountEmail();
  const { join, busy, error } = useJoin(token);
  const account = email ? t("join.account", { email }) : undefined;

  return (
    <>
      <StepTitle title={title} text={isGuest ? t("join.why") : account} />
      <Failure error={error} />
      <button type="button" className={primaryButton} disabled={busy} onClick={() => join()}>
        {t("join.join")}
      </button>
      <ToHome />
    </>
  );
}

function Inside({ groupId, group }: { groupId: string; group: string }) {
  const { t } = useTranslation();

  return (
    <>
      <StepTitle title={t("join.already", { group })} text={t("join.noNeed")} />
      <Link
        to="/groups/$groupId"
        params={{ groupId }}
        replace
        className={`${linkButton} w-full justify-center py-3`}
      >
        {t("join.open")}
      </Link>
      <ToHome />
    </>
  );
}

function ToHome() {
  const { t } = useTranslation();

  return (
    <Link to="/" className={`yielding flex items-center justify-center ${quietButton}`}>
      {t("notFound.home")}
    </Link>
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
