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
import { StatusScreen } from "../shell/status-screen.js";
import { linkButton } from "../ui/buttons.js";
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
  // a code step survives a reload, so the sign-in it belongs to is shown again
  const [signingIn, setSigningIn] = useState(() => loadPending().step !== "welcome");

  // the code makes a session before the new password is saved, so a session is not the end of it
  if (signingIn) {
    const leave = () => setSigningIn(false);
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
  const signIn = onSignIn ? (
    <>
      <p className="mb-3 text-muted">{t("shared.signInHint")}</p>
      <button type="button" className={primaryButton} onClick={onSignIn}>
        {t("shared.signIn")}
      </button>
    </>
  ) : (
    <>
      <p className="mb-3 text-muted">{t("shared.needAccount")}</p>
      <Link to="/profile" className={linkButton}>
        {t("account.keep")}
      </Link>
    </>
  );

  return (
    <Page>
      <h1 className="text-heading font-extrabold tracking-tight break-words">
        {t("list.of", { name: list.owner.displayName })}
      </h1>
      <p className="text-small text-muted">{t("shared.byLink")}</p>
      <h2 className="mt-4 text-title font-extrabold break-words">{list.title}</h2>
      {list.description && (
        <p className="mt-1 break-words whitespace-pre-line text-muted">{list.description}</p>
      )}
      <div className="my-6">
        {list.items.length ? (
          <ReaderItems items={list.items}>{() => signIn}</ReaderItems>
        ) : (
          <EmptyList title={t("list.noWishes")} body={t("list.noWishesHint")} />
        )}
      </div>
      <div className="mx-auto max-w-sm text-center">{signIn}</div>
    </Page>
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
