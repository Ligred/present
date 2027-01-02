import { useSyncExternalStore } from "react";

let today = new Date();

/** The same moment for the whole day, so that only another day renders anything again. */
function readToday(): Date {
  const now = new Date();
  if (now.toDateString() !== today.toDateString()) today = now;
  return today;
}

function subscribe(onChange: () => void) {
  // looked at every minute: a timer until midnight is late when the device sleeps meanwhile
  const timer = setInterval(onChange, 60_000);
  window.addEventListener("visibilitychange", onChange);
  return () => {
    clearInterval(timer);
    window.removeEventListener("visibilitychange", onChange);
  };
}

/** Today, also in an app that stays open overnight: what counts days is counted again (US1.5). */
export const useToday = (): Date => useSyncExternalStore(subscribe, readToday, readToday);
