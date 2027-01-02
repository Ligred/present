import { DEFAULT_SCRIPT_ID, Turnstile } from "@marsidev/react-turnstile";
import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { softButton } from "../ui/buttons.js";

// the page has one script for all widgets, and the widget that asked for it may be gone by the
// time it fails, so the failure is kept for the page
let failed = false;
const listeners = new Set<() => void>();
const setFailed = (next: boolean) => {
  failed = next;
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const hasFailed = () => failed;
const tryAgain = () => setFailed(false);

// one object for all renders: with a new one the library would add the script again at once
const scriptOptions = {
  onError: () => {
    // the library adds no second script while this one is in the page
    document.getElementById(DEFAULT_SCRIPT_ID)?.remove();
    setFailed(true);
  },
};

/** Gives a token that works once, or "" when there is none, and says itself what went wrong. */
export function Captcha({ onToken }: { onToken: (token: string) => void }) {
  const { t, i18n } = useTranslation();
  const isMissing = useSyncExternalStore(subscribe, hasFailed, hasFailed);
  const [refused, setRefused] = useState(false);

  useEffect(() => {
    // a form that has just been opened tries again too
    tryAgain();
    window.addEventListener("online", tryAgain);
    return () => window.removeEventListener("online", tryAgain);
  }, []);

  if (isMissing) {
    return (
      <div>
        <p role="alert" className="mb-2 font-bold text-hot">
          {t("auth.errors.captchaMissing")}
        </p>
        <button type="button" className={softButton} onClick={tryAgain}>
          {t("common.retry")}
        </button>
      </div>
    );
  }
  const settle = (token: string, isRefused = false) => {
    setRefused(isRefused);
    onToken(token);
  };
  return (
    <div>
      <Turnstile
        siteKey={import.meta.env.VITE_TURNSTILE_SITE_KEY}
        scriptOptions={scriptOptions}
        options={{ language: i18n.language, size: "flexible" }}
        onSuccess={(token) => settle(token)}
        onExpire={() => settle("")}
        onError={() => settle("", true)}
      />
      {refused && (
        <p role="alert" className="font-bold text-hot">
          {t("auth.errors.captcha")}
        </p>
      )}
    </div>
  );
}
