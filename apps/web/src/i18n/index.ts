import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import { en } from "./en.js";
import { isLocale, resolveLocale, type Locale } from "./locale.js";
import { uk } from "./uk.js";

/** What somebody chose in this browser. */
const storageKey = "present.lang";
/** What the account said last, so that the next start does not begin in another language. */
const accountKey = "present.lang.account";

const storedChoice = () => {
  const stored = localStorage.getItem(storageKey);
  return isLocale(stored) ? stored : null;
};

export async function initI18n(): Promise<void> {
  const locale = resolveLocale(
    storedChoice() ?? localStorage.getItem(accountKey),
    navigator.language,
  );
  document.documentElement.lang = locale;
  await i18next.use(initReactI18next).init({
    lng: locale,
    resources: { uk: { translation: uk }, en: { translation: en } },
    // React escapes on render
    interpolation: { escapeValue: false },
  });
}

async function show(locale: Locale): Promise<void> {
  if (i18next.language === locale) return;
  document.documentElement.lang = locale;
  await i18next.changeLanguage(locale);
}

export async function setLocale(locale: Locale): Promise<void> {
  localStorage.setItem(storageKey, locale);
  await show(locale);
}

/** The language of the account, in a browser where nobody has chosen one. */
export async function followAccount(locale: Locale): Promise<void> {
  if (storedChoice()) return;
  localStorage.setItem(accountKey, locale);
  await show(locale);
}
