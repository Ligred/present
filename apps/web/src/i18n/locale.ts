export type Locale = "uk" | "en";

export const localeNames: Record<Locale, string> = { uk: "Українська", en: "English" };

/** A stored choice wins; otherwise English browsers get English and everyone else Ukrainian. */
export function resolveLocale(stored: string | null, browser: string): Locale {
  if (stored === "uk" || stored === "en") return stored;
  return browser.toLowerCase().startsWith("en") ? "en" : "uk";
}
