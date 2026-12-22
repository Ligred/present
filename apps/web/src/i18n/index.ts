import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import { en } from "./en.js";
import { resolveLocale, type Locale } from "./locale.js";
import { uk } from "./uk.js";

const storageKey = "present.lang";

export async function initI18n(): Promise<void> {
  const locale = resolveLocale(localStorage.getItem(storageKey), navigator.language);
  document.documentElement.lang = locale;
  await i18next.use(initReactI18next).init({
    lng: locale,
    resources: { uk: { translation: uk }, en: { translation: en } },
    // React escapes on render
    interpolation: { escapeValue: false },
  });
}

export async function setLocale(locale: Locale): Promise<void> {
  localStorage.setItem(storageKey, locale);
  document.documentElement.lang = locale;
  await i18next.changeLanguage(locale);
}
