import type { WishlistSummary } from "@present/contracts";

/** Which of a person's lists to show first: an empty one only when all of them are. */
export const firstToOpen = (lists: WishlistSummary[]): WishlistSummary | undefined =>
  lists.find((list) => list.itemCount > 0) ?? lists[0];
