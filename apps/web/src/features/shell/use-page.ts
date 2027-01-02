import { createContext, useContext, useEffect, useRef } from "react";

export const productName = "present";

/** Whether a page is hidden behind the word on the connection or on the sleeping server. */
export const Covered = createContext(false);

/** The address that was shown last; there is none when the app has just been opened. */
let shown: string | undefined;

/**
 * Names the tab after the page. After a navigation the heading it returns gets the keyboard,
 * because the link that was followed is gone, and a screen reader says where it is (FR-043).
 */
export function usePage(title: string) {
  const heading = useRef<HTMLHeadingElement>(null);
  const isCovered = useContext(Covered);

  useEffect(() => {
    if (isCovered) return undefined;
    document.title = `${title} · ${productName}`;
    const { pathname } = window.location;
    if (shown !== undefined && shown !== pathname) heading.current?.focus({ preventScroll: true });
    shown = pathname;
    return () => {
      document.title = productName;
    };
  }, [title, isCovered]);

  return heading;
}
