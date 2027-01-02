import { Outlet } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useMe } from "../../api/me.js";
import { useIsAsleep } from "../../api/query-client.js";
import { usePendingMerge } from "../account/merge.js";
import { Failure } from "../ui/failure.js";
import { Screen } from "./screen.js";
import { TabBar } from "./tab-bar.js";
import { useOnline } from "./use-online.js";
import { Covered } from "./use-page.js";
import { Waking } from "./waking.js";

export function Shell() {
  const online = useOnline();
  const asleep = useIsAsleep();
  // the first request creates the profile
  useMe();
  const merge = usePendingMerge();

  return (
    <div className="min-h-dvh md:pl-20 lg:pl-58">
      <main className="mx-auto max-w-[1320px] px-4 pt-6 pb-28 md:pb-8">
        <Failure error={merge.error} />
        <Content online={online} asleep={asleep} />
      </main>
      <TabBar />
    </div>
  );
}

function Content({ online, asleep }: { online: boolean; asleep: boolean }) {
  const { t } = useTranslation();
  const isCovered = !online || asleep;

  return (
    <>
      {!online && (
        <Screen title={t("offline.title")}>
          <p className="text-muted">{t("offline.body")}</p>
        </Screen>
      )}
      {online && asleep && <Waking />}
      {/* hidden and not taken away, so a half-written wish is still there afterwards */}
      <div hidden={isCovered}>
        <Covered value={isCovered}>
          <Outlet />
        </Covered>
      </div>
    </>
  );
}
