import type { EventDetails } from "@present/contracts";
import { useTranslation } from "react-i18next";
import { useNamesInShort } from "../ui/names-in-short.js";
import { hintBefore } from "./draw-hint.js";

/** What the organizer is asked before a draw: who is in it, and by name who is left out (US6.2). */
export function useWhatFollows({
  participants,
  santa,
}: Pick<EventDetails, "participants" | "santa">): string {
  const { t } = useTranslation();
  const inShort = useNamesInShort(5);
  const coming = participants.filter((person) => person.answer === "yes");
  const silent = participants.filter((person) => person.answer === "invited");
  const hint = hintBefore(participants, santa?.exclusions ?? []);
  return [
    santa?.drawnAt && t("santa.allChange"),
    t("santa.inDraw", { count: coming.length }),
    silent.length > 0 &&
      t(silent.length === 1 ? "santa.silentOne" : "santa.silent", {
        names: inShort(silent.map((person) => person.displayName)),
      }),
    hint && t(hint),
  ]
    .filter(Boolean)
    .join(" ");
}
