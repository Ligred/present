import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useIsGroupless } from "../../api/groups.js";
import { useUpdateMe } from "../../api/me.js";
import { setLocale } from "../../i18n/index.js";
import { localeNames, resolveLocale } from "../../i18n/locale.js";
import { setTheme, storedTheme, themes } from "../../theme.js";
import { Choice } from "../ui/choice.js";
import { Setting } from "./setting.js";

const themeLabels = {
  system: "profile.themeSystem",
  light: "profile.themeLight",
  dark: "profile.themeDark",
} as const;

export function Theme() {
  const { t } = useTranslation();
  const [theme, setChosenTheme] = useState(storedTheme);

  return (
    <Setting icon="theme" label={t("profile.theme")} hint={t(themeLabels[theme])}>
      {() => (
        <Choice
          isTitle
          legend={t("profile.theme")}
          value={theme}
          options={themes.map((value) => ({ value, label: t(themeLabels[value]) }))}
          onChange={(value) => {
            setTheme(value);
            setChosenTheme(value);
          }}
        />
      )}
    </Setting>
  );
}

export function Language() {
  const { t, i18n } = useTranslation();
  const update = useUpdateMe();
  const isGroupless = useIsGroupless();
  const locale = resolveLocale(i18n.language, navigator.language);

  return (
    <Setting icon="language" label={t("profile.language")} hint={localeNames[locale]}>
      {() => (
        <Choice
          isTitle
          legend={t("profile.language")}
          value={locale}
          options={(["uk", "en"] as const).map((value) => ({ value, label: localeNames[value] }))}
          onChange={(value) => {
            void setLocale(value);
            // nothing more than this browser can keep it for a guest without a group (FR-013)
            if (!isGroupless) update.mutate({ locale: value });
          }}
        />
      )}
    </Setting>
  );
}
