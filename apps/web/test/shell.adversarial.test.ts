import { describe, expect, it } from "vite-plus/test";
import { en } from "../src/i18n/en.js";
import { resolveLocale } from "../src/i18n/locale.js";
import { uk } from "../src/i18n/uk.js";
import { parseTheme, themes } from "../src/theme.js";

type Tree = { readonly [key: string]: string | Tree };

function leaves(tree: Tree, prefix = ""): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]): [string, string][] =>
    typeof value === "string" ? [[`${prefix}${key}`, value]] : leaves(value, `${prefix}${key}.`),
  );
}

const ukStrings = new Map(leaves(uk));
const enStrings = new Map(leaves(en));
const placeholders = (text: string) => [...text.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]);

const sources = import.meta.glob<string>("../src/**/*.{ts,tsx}", {
  query: "?raw",
  import: "default",
  eager: true,
});

describe("parseTheme with a corrupted stored value", () => {
  it.each([...themes])("keeps the valid value %s", (theme) => {
    expect(parseTheme(theme)).toBe(theme);
  });

  it.each([
    "",
    "Dark",
    "DARK",
    " dark",
    "dark ",
    "dark\n",
    '"dark"',
    "light;dark",
    "null",
    "undefined",
    "__proto__",
    "constructor",
    "toString",
    "hasOwnProperty",
    "темна",
    "🌙",
  ])("falls back to the system theme for %j", (stored) => {
    expect(parseTheme(stored)).toBe("system");
  });

  it("falls back to the system theme for a very long value", () => {
    expect(parseTheme("dark".repeat(10_000))).toBe("system");
  });
});

describe("resolveLocale with a corrupted stored value", () => {
  const corrupted = [
    "",
    "EN",
    "Uk",
    "en-US",
    "uk-UA",
    " en",
    "en ",
    "uk\u0000",
    "null",
    "undefined",
    "__proto__",
    "constructor",
    "ru",
    "Українська",
    "enen",
  ];

  it.each(corrupted)("ignores %j and follows an English browser", (stored) => {
    expect(resolveLocale(stored, "en-US")).toBe("en");
  });

  it.each(corrupted)("ignores %j and follows a Ukrainian browser", (stored) => {
    expect(resolveLocale(stored, "uk-UA")).toBe("uk");
  });

  it.each(corrupted)("ignores %j and gives Ukrainian to an unsupported browser", (stored) => {
    expect(resolveLocale(stored, "pl-PL")).toBe("uk");
  });

  it("ignores a very long value", () => {
    expect(resolveLocale("en".repeat(10_000), "uk-UA")).toBe("uk");
  });
});

describe("resolveLocale with an unsupported browser language", () => {
  it.each(["pl-PL", "ru-RU", "de", "be-BY", "zh-CN", "*", "und", ""])(
    "falls back to Ukrainian for %j",
    (browser) => {
      expect(resolveLocale(null, browser)).toBe("uk");
    },
  );

  it.each(["en", "en-GB", "EN-US", "en-AU"])("gives English to %j", (browser) => {
    expect(resolveLocale(null, browser)).toBe("en");
  });
});

/** Ukrainian counts in more forms than English; words.test.ts holds that each has all of its own. */
const withoutForm = (key: string) => key.replace(/_(one|few|many|other)$/, "");
const has = (strings: Map<string, string>, key: string) =>
  strings.has(key) || strings.has(`${key}_other`);

describe("translations", () => {
  it("have the same keys in Ukrainian and English", () => {
    const keys = (strings: Map<string, string>) =>
      [...new Set([...strings.keys()].map(withoutForm))].sort();
    expect(keys(enStrings)).toEqual(keys(ukStrings));
  });

  it("have no empty string", () => {
    for (const [key, text] of [...ukStrings, ...enStrings]) {
      expect(text.trim(), key).not.toBe("");
    }
  });

  it("use the same placeholders in both languages", () => {
    for (const [key, text] of ukStrings) {
      const inEnglish = enStrings.get(key.replace(/_(few|many)$/, "_other")) ?? "";
      expect(placeholders(inEnglish), key).toEqual(placeholders(text));
    }
  });

  it("keep Ukrainian text out of English and the other way round", () => {
    for (const [key, text] of ukStrings) expect(text, key).toMatch(/[\u0400-\u04FF]/);
    for (const [key, text] of enStrings) expect(text, key).not.toMatch(/[\u0400-\u04FF]/);
  });
});

describe("every key the app asks for", () => {
  const namespaces = Object.keys(uk).join("|");
  const keyLiteral = new RegExp(`["'\`]((?:${namespaces})\\.[A-Za-z]+)["'\`]`, "g");
  const used = new Set(
    Object.values(sources).flatMap((source) =>
      [...source.matchAll(keyLiteral)].map((match) => match[1] ?? ""),
    ),
  );

  it("was found in the sources", () => {
    expect(Object.keys(sources).length).toBeGreaterThan(5);
    expect([...used]).toEqual(
      expect.arrayContaining(["nav.home", "notFound.home", "offline.title"]),
    );
  });

  it("exists in Ukrainian and in English", () => {
    for (const key of used) {
      expect(has(ukStrings, key), `uk ${key}`).toBe(true);
      expect(has(enStrings, key), `en ${key}`).toBe(true);
    }
  });

  it.each(["lists", "gifting", "people"])("exists for the placeholder screen %s", (section) => {
    for (const key of [`${section}.title`, `${section}.empty`]) {
      expect(ukStrings.has(key), `uk ${key}`).toBe(true);
      expect(enStrings.has(key), `en ${key}`).toBe(true);
    }
  });
});

describe("components", () => {
  const components = Object.entries(sources).filter(([path]) => path.endsWith(".tsx"));

  it("have no text written straight into the markup", () => {
    for (const [path, source] of components) {
      expect([...source.matchAll(/>([^<>{}]*\p{L}[^<>{}]*)<\//gu)], path).toEqual([]);
    }
  });

  it("have no hard-coded accessible names or titles", () => {
    for (const [path, source] of components) {
      const attributes = /\b(?:aria-label|title|alt|placeholder)="[^"]*\p{L}[^"]*"/gu;
      expect([...source.matchAll(attributes)], path).toEqual([]);
    }
  });
});
