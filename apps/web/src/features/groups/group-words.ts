import type { GroupSummary } from "@present/contracts";
import type { TFunction } from "i18next";

/** How many are in a group, and what the reader is in it: "5 people, you own it". */
export const groupInShort = (t: TFunction, people: number, role: GroupSummary["role"]): string =>
  `${t("people.total", { count: people })}, ${t(`people.youAre.${role}`)}`;
