import type { VisitorWishlist } from "@present/contracts";
import { Link, Navigate, useLocation } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ApiError } from "../../api/client.js";
import { useShared } from "../../api/wishlists.js";
import { useSession } from "../../auth/use-session.js";
import { AuthScreen } from "../auth/auth-screen.js";
import { primaryButton } from "../auth/field.js";
import { loadPending } from "../auth/flow.js";
import { GoogleButton } from "../auth/google-button.js";
import { isGoogleOn, useForgetFault, useGoogleFault } from "../auth/google.js";
import { StatusScreen } from "../shell/status-screen.js";
import { Avatar } from "../ui/avatar.js";
import { linkButton, wideSoftButton } from "../ui/buttons.js";
import { Failure } from "../ui/failure.js";
import { Loading } from "../ui/loading.js";
import { EmptyList } from "./empty-list.js";
import { ReaderItems } from "./item-grid.js";

/**
 * Where a share link lands. Signing in happens on this same address, so the token stays in
 * the fragment and the reader comes back to the list.
 */
export function SharedScreen() {
  const token = useLocation({ select: (location) => location.hash });
  const session = useSession();
  const shared = useShared(token, session);
  const googleFault = useGoogleFault();
  const forgetFault = useForgetFault();
  // a code step survives a reload, so the sign-in it belongs to is shown again; the form also says
  // what went wrong at Google
  const [signingIn, setSigningIn] = useState(
    () => loadPending().step !== "welcome" || googleFault !== undefined,
  );

  // the code makes a session before the new password is saved, so a session is not the end of it
  if (signingIn) {
    const leave = () => {
      forgetFault();
      setSigningIn(false);
    };
    return <AuthScreen onSignedIn={leave} from={{ page: "list", leave }} />;
  }
  const error = shared.error ?? shared.failureReason;
  const dead = error instanceof ApiError && error.status === 404;
  if (!token || dead) return <DeadLink />;
  if (!shared.data) {
    return (
      <Page>
        {error ? (
          <Failure error={error} onRetry={() => void shared.refetch()} />
        ) : (
          <Loading shape="tiles" titled />
        )}
      </Page>
    );
  }
  // whoever can come back without the link reads the list inside the app
  if (shared.data.role !== "visitor") {
    return <Navigate to="/lists/$listId" params={{ listId: shared.data.id }} replace />;
  }
  return (
    <VisitorList
      list={shared.data}
      onSignIn={session === false ? () => setSigningIn(true) : undefined}
    />
  );
}

function VisitorList({
  list,
  onSignIn,
}: {
  list: VisitorWishlist;
  /** Absent for a guest session, which the link opens like a signed-out one. */
  onSignIn: (() => void) | undefined;
}) {
  const { t } = useTranslation();

  return (
    <Page>
      <div className="mb-6 flex flex-col items-center gap-3 text-center">
        <Avatar person={list.owner} className="size-21 text-heading" />
        <h1 className="max-w-full text-heading font-extrabold tracking-tight break-words">
          {t("list.of", { name: list.owner.displayName })}
        </h1>
        <p className="text-small text-muted">
          {t(onSignIn ? "shared.byLinkSignIn" : "shared.byLink")}
        </p>
      </div>
      <h2 className="text-title font-extrabold break-words">{list.title}</h2>
      {list.description && (
        <p className="mt-1 break-words whitespace-pre-line text-muted">{list.description}</p>
      )}
      <div className="my-6">
        {list.items.length ? (
          <ReaderItems items={list.items} owner={list.owner}>
            {() => <ToTake onSignIn={onSignIn} />}
          </ReaderItems>
        ) : (
          <EmptyList title={t("list.noWishes")} body={t("list.noWishesHint")} />
        )}
      </div>
      <div className="mx-auto max-w-80 text-center">
        {onSignIn ? (
          <button type="button" className={primaryButton} onClick={onSignIn}>
            {t("shared.signIn")}
          </button>
        ) : (
          <NeedAccount />
        )}
      </div>
    </Page>
  );
}

/** Under a wish, in place of what someone with an account can do. */
function ToTake({ onSignIn }: { onSignIn: (() => void) | undefined }) {
  const { t } = useTranslation();
  if (!onSignIn) return <NeedAccount />;

  return (
    <div className="space-y-2.5">
      <h3 className="text-lead font-extrabold">{t("shared.toTake")}</h3>
      <p className="text-small text-muted">{t("shared.comeBack")}</p>
      <GoogleButton className={primaryButton} />
      <button
        type="button"
        className={isGoogleOn() ? wideSoftButton : primaryButton}
        onClick={onSignIn}
      >
        {t("auth.withEmail")}
      </button>
    </div>
  );
}

function NeedAccount() {
  const { t } = useTranslation();

  return (
    <>
      <p className="mb-3 text-muted">{t("shared.needAccount")}</p>
      <Link to="/profile" className={linkButton}>
        {t("account.keep")}
      </Link>
    </>
  );
}

function DeadLink() {
  const { t } = useTranslation();

  return (
    <Page>
      <div role="alert">
        <StatusScreen icon="link" title={t("shared.invalid")} body={t("shared.askAgain")}>
          <Link to="/" className={linkButton}>
            {t("notFound.home")}
          </Link>
        </StatusScreen>
      </div>
    </Page>
  );
}

const Page = ({ children }: { children: ReactNode }) => (
  <main className="mx-auto max-w-[1000px] px-4 py-6 md:px-6 min-[90rem]:max-w-[1320px]">
    {children}
  </main>
);
