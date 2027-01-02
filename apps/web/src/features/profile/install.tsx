import { useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { say } from "../../toast.js";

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

// iPadOS calls itself a Mac; unlike a Mac it has a touch screen
const isIos = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (navigator.userAgent.includes("Macintosh") && navigator.maxTouchPoints > 1);

const isIosBrowser = () => isIos() && !window.matchMedia("(display-mode: standalone)").matches;

export function Install() {
  const { t } = useTranslation();
  const available = useSyncExternalStore(subscribe, () => prompt);

  if (available) {
    return (
      <button
        type="button"
        className="min-h-11 rounded-button bg-ink px-5 font-bold text-bg"
        onClick={() => {
          // a prompt can be used only once
          setPrompt(null);
          void available.prompt();
        }}
      >
        {t("profile.install")}
      </button>
    );
  }

  return isIosBrowser() ? <p className="text-muted">{t("profile.installIos")}</p> : null;
}
