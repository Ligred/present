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

  // a screen with a ground of its own
  const ground = document.querySelector(":root[data-ground] main") ?? root;
  const background = getComputedStyle(ground).getPropertyValue("--bg").trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", longHex(background));
}

/** The build minifies "#ffffff" to "#fff"; the theme color is kept in the long form. */
const longHex = (color: string) =>
  color.replace(/^#([\da-f])([\da-f])([\da-f])$/i, "#$1$1$2$2$3$3");

/** With "system" chosen the CSS follows the device by itself; the theme color has to be told. */
export function followSystemTheme(): void {
  window
    .matchMedia("(prefers-color-scheme: dark)")
    .addEventListener("change", () => applyTheme(storedTheme()));
}

export function setTheme(theme: Theme): void {
  localStorage.setItem(storageKey, theme);
  applyTheme(theme);
}
