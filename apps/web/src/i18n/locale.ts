export type Locale = "uk" | "en";

// each name is written in its own language, so it is the same in every translation
export const localeNames: Record<Locale, string> = { uk: "Українська", en: "English" };

export const isLocale = (value: string | null): value is Locale => value === "uk" || value === "en";

/** A stored choice wins; otherwise English browsers get English and everyone else Ukrainian. */
export function resolveLocale(stored: string | null, browser: string): Locale {
  if (isLocale(stored)) return stored;
  return browser.toLowerCase().startsWith("en") ? "en" : "uk";
}

// the name of the custom, which both languages write this way
export const secretSanta = "Secret Santa";
