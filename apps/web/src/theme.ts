export const themes = ["system", "light", "dark"] as const;
type Theme = (typeof themes)[number];

const storageKey = "present.theme";

export function parseTheme(stored: string | null): Theme {
  return themes.find((theme) => theme === stored) ?? "system";
}

export const storedTheme = (): Theme => parseTheme(localStorage.getItem(storageKey));

/** "system" leaves the attribute off, so the media query in the tokens decides. */
export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  if (theme === "system") delete root.dataset.theme;
  else root.dataset.theme = theme;

  const background = getComputedStyle(root).getPropertyValue("--bg").trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", background);
}

export function setTheme(theme: Theme): void {
  localStorage.setItem(storageKey, theme);
  applyTheme(theme);
}
