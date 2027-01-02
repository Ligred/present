/** What would be lost if the page were loaded anew at this moment. */
interface Unfinished {
  /** Forms on the page: also an empty one can be a step of something, such as waiting for a code. */
  forms: number;
  /** Sheets, questions and menus that are open. */
  open: number;
  /** Changes on their way to the server. */
  changes: number;
  /** What was done and is being told. */
  toasts: number;
}

export const mayTakeOver = ({ forms, open, changes, toasts }: Unfinished): boolean =>
  forms + open + changes + toasts === 0;

const everyHour = 60 * 60_000;

/**
 * Keeps an installed app new: looks for a version when the app is opened again and every hour, and
 * lets it take over as soon as nothing is lost by that. Another tab that is busy goes on with the
 * old one until it is not. Returns what to call when that may have changed.
 */
export function keepUpToDate(
  registration: ServiceWorkerRegistration,
  worker: ServiceWorkerContainer,
  isFree: () => boolean,
): () => void {
  // the first version takes over a page that is as new as itself
  let isKnown = worker.controller !== null || Boolean(registration.active);
  let isOld = false;
  const takeOver = () => {
    if (!isFree()) return;
    if (isOld) window.location.reload();
    else registration.waiting?.postMessage({ type: "SKIP_WAITING" });
  };
  const watch = () => registration.installing?.addEventListener("statechange", takeOver);
  const look = () => {
    takeOver();
    // without a connection it looks again later
    if (document.visibilityState === "visible") registration.update().catch(() => undefined);
  };

  worker.addEventListener("controllerchange", () => {
    isOld = isKnown;
    isKnown = true;
    takeOver();
  });
  registration.addEventListener("updatefound", watch);
  window.addEventListener("visibilitychange", look);
  setInterval(look, everyHour);
  // the browser may have found one while the app was starting
  watch();
  takeOver();
  return takeOver;
}
