import { Toast, ToastRegion, ToastTitle } from "@ui-sdk/react/toast";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { toaster } from "../../toast.js";
import { Icon } from "../shell/icons.js";

const place =
  "right-[max(1rem,env(safe-area-inset-right))] left-[max(1rem,env(safe-area-inset-left))] top-[calc(4.375rem+env(safe-area-inset-top,0px))] bottom-auto md:top-auto md:right-[max(1.5rem,env(safe-area-inset-right))] md:bottom-6 md:left-auto md:w-95";
const swiped = "[translate:var(--toast-swipe-x,0px)_var(--toast-swipe-y,0px)]";
const moving =
  "transition-[translate,opacity] duration-450 ease-spring data-ending-style:opacity-0 data-ending-style:duration-200 data-starting-style:[translate:0_-140%] data-starting-style:opacity-0 data-swiping:transition-none md:data-starting-style:[translate:0_18px]";

/** The place where the app says what was done: under the header, or in the corner of a wide screen. */
export function Toasts() {
  const { t } = useTranslation();
  useEffect(() => {
    // ui-sdk prepares a place for errors too, and here an error is said where it happens
    document.querySelector('[data-ui-sdk-announcer="assertive"]')?.remove();
  }, []);

  return (
    <ToastRegion
      toaster={toaster}
      side="top"
      aria-label={t("toast.label")}
      // or one would wait for a window that nobody comes back to, and a new version with it
      pauseOnWindowBlur={false}
      className={place}
    >
      {() => (
        <Toast
          className={`flex min-h-13 items-center gap-2.5 rounded-button bg-ink px-4 py-2.5 text-small font-extrabold text-bg shadow-toast select-none ${swiped} ${moving}`}
        >
          <Icon name="check" />
          <ToastTitle className="min-w-0" />
        </Toast>
      )}
    </ToastRegion>
  );
}
