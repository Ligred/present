/** Guests take part, but do not start or run an event (US8.4). */
export const canStartEvent = (caller: { isGuest: boolean }) => !caller.isGuest;

type Answer = "invited" | "yes" | "no";

/** Whether an answer changes who takes part, and with it the pairs (US6.4). */
export const changesWhoTakesPart = (before: Answer, now: Answer) =>
  (before === "yes") !== (now === "yes");
