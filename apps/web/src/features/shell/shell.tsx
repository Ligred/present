import { Outlet } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useIsGroupless } from "../../api/groups.js";
import { useMe } from "../../api/me.js";
import { useIsAsleep } from "../../api/query-client.js";
import { usePendingMerge } from "../account/merge.js";
import { GuestNotice } from "../account/notices.js";
import { Failure } from "../ui/failure.js";
import { Offline } from "./offline.js";
import { Screen } from "./screen.js";
import { TabBar } from "./tab-bar.js";
import { useOnline } from "./use-online.js";
import { Covered } from "./use-page.js";
import { Waking } from "./waking.js";

/** `needsGroup`: the page shows nothing to a guest in no group, and does not say why itself. */
export function Shell({ needsGroup = false }: { needsGroup?: boolean } = {}) {
  const online = useOnline();
  const asleep = useIsAsleep();
  // the first request creates the profile
  useMe();

  return (
    <div className="min-h-dvh md:pl-20 lg:pl-58">
      <main className="mx-auto max-w-[1000px] px-4 pt-6 pb-[calc(7rem+env(safe-area-inset-bottom))] md:px-6 md:pb-10 lg:pt-8 min-[90rem]:has-data-wishes:max-w-[1320px]">
        <PendingMerge />
        <Content online={online} asleep={asleep}>
          <Page needsGroup={needsGroup} />
        </Content>
      </main>
      <TabBar isCovered={!online || asleep} />
    </div>
  );
}

/** What keeps the things of a guest from their account (US8.6). */
function PendingMerge() {
  const { t } = useTranslation();
  const { error, isWaiting, tryAgain } = usePendingMerge();
  if (!error) return null;
  if (!isWaiting) return <Failure error={error} />;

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
  return (
    <>
      {!online && <Offline />}
      {online && asleep && <Waking />}
      {/* hidden and not taken away, so a half-written wish is still there afterwards */}
      <div hidden={isCovered}>
        <Covered value={isCovered}>{children}</Covered>
      </div>
    </>
  );
}
