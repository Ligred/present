import type { OwnWishlistSummary } from "@present/contracts";

const key = "present.lastList";

/** The list that a wish was added to last, which the next one is offered (#20). */
export const lastList = () => localStorage.getItem(key) ?? undefined;
export const keepLastList = (id: string) => localStorage.setItem(key, id);
/** It is nobody else's who signs in here. */
export const forgetLastList = () => localStorage.removeItem(key);

/** Where a wish goes when no list was chosen: to the last one, if it still exists. */
export const listToOffer = (lists: OwnWishlistSummary[], last: string | undefined) =>
  lists.find((list) => list.id === last) ?? lists[0];
