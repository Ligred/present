import { Outlet } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { useMe } from "../../api/me.js";
import { usePendingMerge } from "../account/merge.js";
import { Failure } from "../ui/failure.js";
import { Screen } from "./screen.js";
import { TabBar } from "./tab-bar.js";
import { useOnline } from "./use-online.js";

export function Shell() {
  const { t } = useTranslation();
  const online = useOnline();
  // the first request creates the profile
  useMe();
  const merge = usePendingMerge();

  return (
    <div className="min-h-dvh md:pl-20 lg:pl-58">
      <main className="mx-auto max-w-[1320px] px-4 pt-6 pb-28 md:pb-8">
        <Failure error={merge.error} />
        {online ? (
          <Outlet />
        ) : (
          <Screen title={t("offline.title")}>
            <p className="text-muted">{t("offline.body")}</p>
          </Screen>
        )}
      </main>
      <TabBar />
    </div>
  );
}
