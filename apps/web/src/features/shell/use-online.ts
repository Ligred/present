import { useSyncExternalStore } from "react";

/** The server has answered, whatever the browser thinks of the connection. */
let isReached = false;

function subscribe(onChange: () => void) {
  const lose = () => {
    isReached = false;
    onChange();
  };
  window.addEventListener("online", onChange);
  window.addEventListener("offline", lose);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", lose);
  };
}

export const useOnline = () =>
  useSyncExternalStore(
    subscribe,
    () => navigator.onLine || isReached,
    () => true,
  );

/** Asks the server itself, since a browser can be wrong; tells whether it has answered. */
export async function lookForServer(): Promise<boolean> {
  const answer = await fetch("/api/health", {
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  }).catch(() => undefined);
  if (!answer) return false;
  isReached = true;
  // what a browser says itself, so everything that waits for a connection goes on
  window.dispatchEvent(new Event("online"));
  return true;
}
