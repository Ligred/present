import { Outlet } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useIsGroupless } from "../../api/groups.js";
import { useMe } from "../../api/me.js";
import { useIsAsleep } from "../../api/query-client.js";
import { usePendingMerge } from "../account/merge.js";
import { GuestNotice } from "../account/notices.js";
import { softButton } from "../ui/buttons.js";
import { Failure } from "../ui/failure.js";
import { OverPage } from "../ui/sheet.js";
import { Offline } from "./offline.js";
import { Screen } from "./screen.js";
import { TabBar } from "./tab-bar.js";
import { useOnline } from "./use-online.js";
import { Covered } from "./use-page.js";
import { Waking } from "./waking.js";

export function Shell({
  needsGroup = false,
  isAnonymous = false,
}: {
  /** The page shows nothing to a guest in no group, and does not say why itself. */
  needsGroup?: boolean;
  /** What the session says of a guest, until the server has answered. */
  isAnonymous?: boolean;
} = {}) {
  const online = useOnline();
  const asleep = useIsAsleep();
  // the first request creates the profile
  const me = useMe();

  return (
    <div className="min-h-dvh md:pl-20 lg:pl-58">
      <main className="mx-auto max-w-[1000px] px-4 pt-6 pb-[calc(7rem+env(safe-area-inset-bottom))] md:px-6 md:pb-10 lg:pt-8 min-[90rem]:has-data-wishes:max-w-[1320px]">
        <PendingMerge />
        <Content online={online} asleep={asleep}>
          <Page needsGroup={needsGroup} />
        </Content>
      </main>
      <TabBar isCovered={!online || asleep} isGuest={me.data?.isGuest ?? isAnonymous} />
    </div>
  );
}

/** What keeps the things of a guest from their account (US8.6). */
function PendingMerge() {
  const { t } = useTranslation();
  const { error, isWaiting, tryAgain, dismiss } = usePendingMerge();
  if (!error) return null;
  // an earlier try may have moved everything and only its answer was lost
  if (!isWaiting) {
    return (
      <div role="alert" className="mb-6">
        <p className="mb-3">{t("account.cannotMove")}</p>
        <button type="button" className={softButton} onClick={dismiss}>
          {t("account.cannotMoveSeen")}
        </button>
      </div>
    );
  }

  return (
    <div className="mb-6">
      <p>{t("account.notMoved")}</p>
      <Failure error={error} onRetry={tryAgain} />
    </div>
  );
}

/** The page of this address, or why there is none for a guest whose group is gone (FR-013). */
function Page({ needsGroup }: { needsGroup: boolean }) {
  const { t } = useTranslation();
  const isGroupless = useIsGroupless();
  if (!needsGroup || !isGroupless) return <Outlet />;

  return (
    <Screen title={t("home.noGroup")}>
      <p className="mb-4 text-muted">{t("home.noGroupHint")}</p>
      <GuestNotice />
    </Screen>
  );
}

function Content({
  online,
  asleep,
  children,
}: {
  online: boolean;
  asleep: boolean;
  children: ReactNode;
}) {
  const isCovered = !online || asleep;
  const [overPage, setOverPage] = useState<HTMLElement | null>(null);

  return (
    <>
      {!online && <Offline />}
      {online && asleep && <Waking />}
      {/* hidden and not taken away, so a half-written wish is still there afterwards */}
      <div hidden={isCovered}>
        <OverPage value={overPage}>
          <Covered value={isCovered}>{children}</Covered>
        </OverPage>
        <div ref={setOverPage} />
      </div>
    </>
  );
}
