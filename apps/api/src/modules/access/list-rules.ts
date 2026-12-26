/** A guest may keep lists, but none that a link opens (US8.4). */
export const canShareByLink = (caller: { isGuest: boolean }) => !caller.isGuest;

/** Reading a page of a shop for someone is only for accounts (US8.4). */
export const canPreviewLinks = (caller: { isGuest: boolean }) => !caller.isGuest;
