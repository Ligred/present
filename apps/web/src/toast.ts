import { createToaster } from "@ui-sdk/react/toast";
import i18next from "i18next";
import { useEffect } from "react";
import type { Translation } from "./i18n/uk.js";

/** What can be said once an action is over. */
export type Said = Exclude<keyof Translation["toast"], "label">;

export const toaster = createToaster({ duration: 2400 });

/** How many sheets and questions are open. */
let open = 0;
/** What waits for them to close. */
let waiting: Said | undefined;

const show = (what: Said) =>
  // one at a time: the next takes the place of the one before
  toaster({ id: "said", title: i18next.t(`toast.${what}`) });

/**
 * Says in one line what was done. For an action whose sheet closes with it, or that had none: a
 * sheet that stays open shows itself what came of it.
 */
export function say(what: Said): void {
  if (open) waiting = what;
  else show(what);
}

/** For a sheet or a question: nothing is said over one that is open, only after it. */
export function useSilence(isOpen: boolean) {
  useEffect(() => {
    if (!isOpen) return undefined;
    open += 1;
    toaster.dismiss();
    return () => {
      open -= 1;
      if (open || !waiting) return;
      show(waiting);
      waiting = undefined;
    };
  }, [isOpen]);
}
