import i18next from "i18next";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { initI18n, setLocale } from "../src/i18n/index.js";
import type { Locale } from "../src/i18n/locale.js";
import { applyTheme, setTheme, storedTheme, themes } from "../src/theme.js";

// A browser page reduced to what the preferences touch; passing the same storage again is a reload.
function openPage(language: string, stored = new Map<string, string>()) {
  const root: { dataset: Record<string, string>; lang: string } = { dataset: {}, lang: "" };
  const themeColor = new Map([["content", "#ffffff"]]);

  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
  });
  vi.stubGlobal("navigator", { language });
  vi.stubGlobal("document", {
    documentElement: root,
    querySelector: (selector: string) =>
      selector === 'meta[name="theme-color"]'
        ? { setAttribute: (name: string, value: string) => void themeColor.set(name, value) }
        : null,
  });
  // the dark tokens win whenever the attribute is "dark"
  vi.stubGlobal("getComputedStyle", () => ({
    getPropertyValue: (name: string) =>
      name === "--bg" && root.dataset.theme === "dark" ? " #0e0e10" : " #ffffff",
  }));

  return { stored, root, themeColor };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("theme preference", () => {
  it.each(themes)("%s is stored and comes back after a reload", (theme) => {
    const before = openPage("uk-UA");
    setTheme(theme);

    const after = openPage("uk-UA", before.stored);
    applyTheme(storedTheme());

    expect(storedTheme()).toBe(theme);
    expect(after.root.dataset.theme).toBe(theme === "system" ? undefined : theme);
  });

  it("system takes the attribute off so the media query decides", () => {
    const page = openPage("uk-UA");
    setTheme("dark");
    setTheme("system");

    expect("theme" in page.root.dataset).toBe(false);
    expect(page.stored.get("present.theme")).toBe("system");
  });

  it("the browser bar color follows the chosen theme", () => {
    const page = openPage("uk-UA");

    setTheme("dark");
    expect(page.themeColor.get("content")).toBe("#0e0e10");

    setTheme("light");
    expect(page.themeColor.get("content")).toBe("#ffffff");
  });
});

const switches: [browser: string, chosen: Locale, home: string][] = [
  ["en-US", "uk", "Головна"],
  ["uk-UA", "en", "Home"],
];

describe("language preference", () => {
  it.each(switches)(
    "a %s browser switches to %s at once and keeps it after a reload",
    async (browser, chosen, home) => {
      const before = openPage(browser);
      await initI18n();
      expect(i18next.language).not.toBe(chosen);

      await setLocale(chosen);
      expect([i18next.language, before.root.lang, i18next.t("nav.home")]).toEqual([
        chosen,
        chosen,
        home,
      ]);

      const after = openPage(browser, before.stored);
      await initI18n();
      expect([i18next.language, after.root.lang, i18next.t("nav.home")]).toEqual([
        chosen,
        chosen,
        home,
      ]);
    },
  );
});
