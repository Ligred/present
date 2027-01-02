import { Outlet } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Screen } from "./screen.js";
import { useOnline } from "./use-online.js";
import { Covered } from "./use-page.js";

export function Offline() {
  const { t } = useTranslation();

  return (
    <Screen title={t("offline.title")}>
      <p className="text-muted">{t("offline.body")}</p>
    </Screen>
  );
}

/** What the shell does without a connection, for the screens that are open to everyone (FR-042). */
export function OpenPage() {
  const online = useOnline();

  return (
    <>
      {!online && (
        <main className="mx-auto max-w-[1320px] px-4 py-6">
          <Offline />
        </main>
      )}
      {/* hidden and not taken away, so what was being typed is still there afterwards */}
      <div hidden={!online}>
        <Covered value={!online}>
          <Outlet />
        </Covered>
      </div>
    </>
  );
}
