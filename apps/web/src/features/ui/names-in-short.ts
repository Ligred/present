import { useTranslation } from "react-i18next";

const shown = 3;

/** A few names as they are; of many the first ones, and how many more there are. */
export function useNamesInShort() {
  const { t } = useTranslation();

  return (names: string[]): string => {
    const more = names.length - shown;
    // "and 1 more" would take the place of the one name
    if (more <= 1) return names.join(", ");
    return t("common.andMore", { names: names.slice(0, shown).join(", "), total: more });
  };
}
