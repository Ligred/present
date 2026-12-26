import { useEffect, useRef } from "react";

/** When the row that had the keyboard is gone, the list gets it, not the top of the page. */
export function useFocusAfterRemoval<List extends HTMLElement>(count: number | undefined) {
  const list = useRef<List>(null);
  const before = useRef(count);
  useEffect(() => {
    const fewer = count !== undefined && before.current !== undefined && count < before.current;
    if (fewer && document.activeElement === document.body) list.current?.focus();
    before.current = count;
  }, [count]);
  return list;
}
