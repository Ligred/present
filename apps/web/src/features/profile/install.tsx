import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { say } from "../../toast.js";
import { primaryButton } from "../auth/field.js";
import { shareButtonAt } from "./ios.js";
import { Line, Setting } from "./setting.js";

type InstallPrompt = Event & { prompt: () => Promise<unknown> };

let prompt: InstallPrompt | null = null;
const listeners = new Set<() => void>();

function setPrompt(next: InstallPrompt | null) {
  prompt = next;
  for (const listener of listeners) listener();
}

// the browser fires this once, usually before the profile screen exists
window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  setPrompt(event as InstallPrompt);
});
window.addEventListener("appinstalled", () => {
  setPrompt(null);
  say("installed");
});

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const isInstalled = () => window.matchMedia("(display-mode: standalone)").matches;

/** Nothing where the app is installed already, or where this browser cannot do it. */
export function Install() {
  const { t } = useTranslation();
  const available = useSyncExternalStore(subscribe, () => prompt);
  const share = shareButtonAt(navigator);
  const row = {
    icon: "install",
    label: t("profile.install"),
    hint: t("profile.installHint"),
  } as const;

  if (available) {
    return (
      <Setting {...row} title={t("profile.installSheet.title")}>
        {(close) => (
          <>
            <p className="text-small font-semibold text-muted">{t("profile.installSheet.body")}</p>
            <img
              src="/icons/icon-192.png"
              alt=""
              className="mx-auto my-6 size-21 rounded-button border border-line"
            />
            <button
              type="button"
              className={primaryButton}
              onClick={() => {
                close();
                // a prompt can be used only once
                setPrompt(null);
                void available.prompt();
              }}
            >
              {t("profile.installSheet.action")}
            </button>
          </>
        )}
      </Setting>
    );
  }
  if (!share || isInstalled()) return null;

  return (
    <Setting {...row} title={t("profile.installSteps.title")}>
      {(close) => (
        <>
          <ol className="mb-4">
            <li className={step}>
              <Line
                icon="share"
                label={t("profile.installSteps.share")}
                hint={t(`profile.installSteps.${share}`)}
              />
            </li>
            <li className={step}>
              <Line
                icon="addToScreen"
                label={t("profile.installSteps.toScreen")}
                hint={t("profile.installSteps.toScreenHint")}
              />
            </li>
            <li className={step}>
              <Line icon="check" label={t("profile.installSteps.add")} />
            </li>
          </ol>
          <button type="button" className={primaryButton} onClick={close}>
            {t("profile.installSteps.seen")}
          </button>
        </>
      )}
    </Setting>
  );
}

const step = "flex min-h-15 items-center gap-3";
