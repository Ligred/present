import type { NamedAudience, ReaderAudience } from "@present/contracts";
import { useTranslation } from "react-i18next";
import { useGroups } from "../../api/groups.js";

const shown = 3;

/** Who sees a list, in words (US3.3). */
export function useAudienceWords() {
  const { t, i18n } = useTranslation();
  const alone = useGroups().data?.length === 0;

  return (audience: NamedAudience): string => {
    if (audience.visibility === "connections" && alone) return t("audience.now.nobody");
    if (audience.visibility !== "selected") return t(`audience.now.${audience.visibility}`);
    const names = [
      ...audience.groups.map((group) => t("audience.group", { name: group.name })),
      ...audience.people.map((person) => person.displayName),
    ];
    if (!names.length) return t("audience.now.nobody");
    const more = names.length - shown;
    const listed =
      more > 0 ? [...names.slice(0, shown), t("audience.more", { total: more })] : names;
    return t("audience.now.selected", {
      names: new Intl.ListFormat(i18n.language).format(listed),
    });
  };
}

/** The same for a reader, who knows only their own groups by name. */
export function useReaderAudienceWords() {
  const { t, i18n } = useTranslation();

  return (audience: ReaderAudience, owner: string): string => {
    if (audience.visibility !== "selected") {
      return t(`audience.seen.${audience.visibility}`, { name: owner });
    }
    const groups = audience.groups.map((group) => t("audience.group", { name: group.name }));
    if (!groups.length) return t(audience.others ? "audience.seen.chosen" : "audience.seen.you");
    const names = audience.others ? [...groups, t("audience.seen.others")] : groups;
    return t("audience.seen.selected", {
      names: new Intl.ListFormat(i18n.language).format(names),
    });
  };
}
