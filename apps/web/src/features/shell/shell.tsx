import { Outlet } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useMe } from "../../api/me.js";
import { useIsAsleep } from "../../api/query-client.js";
import { usePendingMerge } from "../account/merge.js";
import { Failure } from "../ui/failure.js";
import { Screen } from "./screen.js";
import { TabBar } from "./tab-bar.js";
import { useOnline } from "./use-online.js";
import { Waking } from "./waking.js";

export function Shell() {
  const online = useOnline();
  const asleep = useIsAsleep();
  // the first request creates the profile
  useMe();

  return (
    <div className="min-h-dvh md:pl-20 lg:pl-58">
      <main className="mx-auto max-w-[1320px] px-4 pt-6 pb-28 md:pb-8">
        <PendingMerge />
        <Content online={online} asleep={asleep} />
      </main>
      <TabBar />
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

function Content({ online, asleep }: { online: boolean; asleep: boolean }) {
  const { t } = useTranslation();

  return (
    <>
      {!online && (
        <Screen title={t("offline.title")}>
          <p className="text-muted">{t("offline.body")}</p>
        </Screen>
      )}
      {online && asleep && <Waking />}
      {/* hidden and not taken away, so a half-written wish is still there afterwards */}
      <div hidden={!online || asleep}>
        <Outlet />
      </div>
    </>
  );
}
