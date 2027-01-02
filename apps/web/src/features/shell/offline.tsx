import { Outlet } from "@tanstack/react-router";
import { bindPersistentLayer } from "@ui-sdk/core";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { linkButton } from "../ui/buttons.js";
import { StatusScreen } from "./status-screen.js";
import { lookForServer, useOnline } from "./use-online.js";
import { Covered } from "./use-page.js";

const stayUsable = (screen: HTMLDivElement | null) =>
  screen ? bindPersistentLayer(screen) : undefined;

/** Nothing is loaded anew by another try, so what was typed stays. */
export function Offline() {
  const { t } = useTranslation();
  const [look, setLook] = useState<"first" | "looking" | "failed">("first");
  const again = async () => {
    setLook("looking");
    if (!(await lookForServer())) setLook("failed");
  };

  return (
    // a half-written form in a sheet is still open behind this, and would take every press
    <div ref={stayUsable}>
      <StatusScreen
        icon="offline"
        title={t("offline.title")}
        body={t(look === "failed" ? "offline.still" : "offline.body")}
      >
        <button
          type="button"
          className={`${linkButton} aria-busy:opacity-60`}
          // not disabled meanwhile: that would take the keyboard away from it
          aria-busy={look === "looking"}
          onClick={() => {
            if (look !== "looking") void again();
          }}
        >
          {t("offline.again")}
        </button>
      </StatusScreen>
    </div>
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
