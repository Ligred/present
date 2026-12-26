import type { EventDetails, Exclusion } from "@present/contracts";

type Hint = "santa.guessable" | "santa.fewChoices";

/**
 * What the organizer is told before a draw in which one pair may give others away (US6.4): among
 * three always, and otherwise when someone has only two people left to give to. In a larger
 * circle with many exclusions it can happen without either, which only trying every draw shows.
 */
export function hintBefore(
  people: Pick<EventDetails["participants"][number], "userId" | "answer">[],
  exclusions: Exclusion[],
): Hint | undefined {
  const coming = people.filter((one) => one.answer === "yes").map((one) => one.userId);
  if (coming.length === 3) return "santa.guessable";
  const choicesOf = (giverId: string) =>
    coming.filter(
      (id) =>
        id !== giverId &&
        !exclusions.some((pair) => pair.giverId === giverId && pair.receiverId === id),
    ).length;
  return coming.some((id) => choicesOf(id) <= 2) ? "santa.fewChoices" : undefined;
}
