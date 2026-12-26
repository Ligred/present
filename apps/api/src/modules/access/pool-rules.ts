type Status = "open" | "bought" | "cancelled";

/** Guests take part, but do not start or run a pool (US8.4). */
export const canStartPool = (caller: { isGuest: boolean }) => !caller.isGuest;

/** "Bought" can be taken back; a cancelled pool has freed the wish, so it stays cancelled. */
export const canBecome = (now: Status, next: Status) => now === next || now !== "cancelled";
