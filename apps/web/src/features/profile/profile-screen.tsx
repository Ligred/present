import { useState } from "react";
import { useTranslation } from "react-i18next";
import { setLocale } from "../../i18n/index.js";
import { localeNames, resolveLocale } from "../../i18n/locale.js";
import { setTheme, storedTheme, themes } from "../../theme.js";
import { Screen } from "../shell/screen.js";
import { Choice } from "./choice.js";
import { Install } from "./install.js";

const themeLabels = {
  system: "profile.themeSystem",
  light: "profile.themeLight",
  dark: "profile.themeDark",
} as const;

export function ProfileScreen() {
  const { t, i18n } = useTranslation();
  const [theme, setChosenTheme] = useState(storedTheme);

  return (
    <Screen title={t("profile.title")}>
      <div className="max-w-md">
        <Choice
          legend={t("profile.theme")}
          name="theme"
          value={theme}
          options={themes.map((value) => ({ value, label: t(themeLabels[value]) }))}
          onChange={(value) => {
            setTheme(value);
            setChosenTheme(value);
          }}
        />
        <Choice
          legend={t("profile.language")}
          name="language"
          value={resolveLocale(i18n.language, navigator.language)}
          options={(["uk", "en"] as const).map((value) => ({ value, label: localeNames[value] }))}
          onChange={(value) => void setLocale(value)}
        />
        <Install />
      </div>
    </Screen>
  );
}
