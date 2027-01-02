import { useSyncExternalStore } from "react";

/** The same width as `lg:` in the styles, where the app is laid out for a window. */
const query = "(min-width: 64rem)";

function subscribe(onChange: () => void) {
  const width = window.matchMedia(query);
  width.addEventListener("change", onChange);
  return () => width.removeEventListener("change", onChange);
}

export const useWide = () =>
  useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
