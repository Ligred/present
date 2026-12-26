import type { EventSummary } from "@present/contracts";
import { useTranslation } from "react-i18next";
import { secretSanta } from "../../i18n/locale.js";
import { formatPrice } from "../wishlists/money.js";

/** What an event is, where it belongs and how much to spend, said the same way everywhere. */
export function useEventWords() {
  const { t, i18n } = useTranslation();
  return ({
    type,
    group,
    honoree,
    budget,
  }: Pick<EventSummary, "type" | "group" | "honoree" | "budget">) =>
    [
      type === "secret_santa" && secretSanta,
      honoree && t("event.for", { name: honoree.displayName }),
      group && `${group.emoji} ${group.name}`,
      budget && t("event.upTo", { amount: formatPrice(budget, i18n.language) }),
    ].filter((words) => typeof words === "string");
}
