/** A guest may keep lists, but none that a link opens (US8.4). */
export const canShareByLink = (caller: { isGuest: boolean }) => !caller.isGuest;
