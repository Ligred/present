import type { OwnWishlist } from "@present/contracts";
import { useEffect, useState } from "react";

let made: string | undefined;
/** The list that was just made; its screen comes next. */
export const keepMade = (id: string) => void (made = id);

/** Whether the list was made a moment ago: until its first wish, or until the screen is left. */
export function useIsNew(list: OwnWishlist): boolean {
  const [isNew, setIsNew] = useState(() => made === list.id);
  useEffect(() => void (made = undefined), []);
  if (isNew && list.items.length) setIsNew(false);
  return isNew;
}
