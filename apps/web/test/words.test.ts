import i18next from "i18next";
import { beforeAll, describe, expect, it } from "vite-plus/test";
import { daysLeft } from "../src/features/groups/birthday.js";
import { en } from "../src/i18n/en.js";
import { uk } from "../src/i18n/uk.js";

beforeAll(async () => {
  await i18next.init({
    lng: "uk",
    resources: { uk: { translation: uk }, en: { translation: en } },
    interpolation: { escapeValue: false },
  });
});

const languages = { uk, en };
type Language = keyof typeof languages;
const counts = [0, 1, 2, 5, 11, 21, 22, 25];

/** Every text with its whole key, such as "lists.items_one". */
const texts = (node: object, path = ""): [string, string][] =>
  Object.entries(node).flatMap(([key, value]) =>
    typeof value === "string" ? [[path + key, value]] : texts(value, `${path}${key}.`),
  );

describe.each(Object.keys(languages) as Language[])("the texts in %s", (language) => {
  const all = texts(languages[language]);

  it("have every plural form of their language, and only those", () => {
    const forms = new Map<string, string[]>();
    for (const [key] of all) {
      const [, base, form] = /^(.+)_(zero|one|two|few|many|other)$/.exec(key) ?? [];
      if (base && form) forms.set(base, [...(forms.get(base) ?? []), form]);
    }
    const { pluralCategories } = new Intl.PluralRules(language).resolvedOptions();
    expect(forms.size).toBeGreaterThan(0);
    for (const [key, found] of forms) {
      expect([key, ...found.toSorted()]).toEqual([key, ...pluralCategories.toSorted()]);
    }
  });

  it("count in words, not in short forms or after a colon", () => {
    const stiff = all.filter(([, text]) => /дн\.|шт\.|Бажань:|Wishes:/.test(text));
    expect(stiff).toEqual([]);
  });
});

describe("counted words", () => {
  const all = (key: string, language: Language) => {
    const t = i18next.getFixedT(language) as (key: string, given: object) => string;
    return counts.map((count) => t(key, { count, mine: 1, name: "Оля" }));
  };

  it.each([
    [
      "lists.items",
      "0 бажань, 1 бажання, 2 бажання, 5 бажань, 11 бажань, 21 бажання, 22 бажання, 25 бажань",
      "0 wishes, 1 wish, 2 wishes, 5 wishes, 11 wishes, 21 wishes, 22 wishes, 25 wishes",
    ],
    [
      "home.free",
      "0 вільних, 1 вільне, 2 вільні, 5 вільних, 11 вільних, 21 вільне, 22 вільні, 25 вільних",
      "0 free, 1 free, 2 free, 5 free, 11 free, 21 free, 22 free, 25 free",
    ],
    [
      "people.total",
      "0 людей, 1 людина, 2 людини, 5 людей, 11 людей, 21 людина, 22 людини, 25 людей",
      "0 people, 1 person, 2 people, 5 people, 11 people, 21 people, 22 people, 25 people",
    ],
    [
      "item.pieces",
      "0 штук, 1 штука, 2 штуки, 5 штук, 11 штук, 21 штука, 22 штуки, 25 штук",
      "0 pieces, 1 piece, 2 pieces, 5 pieces, 11 pieces, 21 pieces, 22 pieces, 25 pieces",
    ],
    [
      "gifting.pieces",
      "1 із 0 штук, 1 із 1 штуки, 1 із 2 штук, 1 із 5 штук, 1 із 11 штук, 1 із 21 штуки, 1 із 22 штук, 1 із 25 штук",
      "1 of 0, 1 of 1, 1 of 2, 1 of 5, 1 of 11, 1 of 21, 1 of 22, 1 of 25",
    ],
    [
      "invite.joined",
      "0 входів, 1 вхід, 2 входи, 5 входів, 11 входів, 21 вхід, 22 входи, 25 входів",
      "0 joined, 1 joined, 2 joined, 5 joined, 11 joined, 21 joined, 22 joined, 25 joined",
    ],
  ])("%s", (key, inUkrainian, inEnglish) => {
    expect(all(key, "uk").join(", ")).toBe(inUkrainian);
    expect(all(key, "en").join(", ")).toBe(inEnglish);
  });

  it("invite.works", () => {
    const days = (language: Language) => all("invite.works", language).slice(1, 6);
    expect(days("uk")).toEqual([
      "Діє ще 1 день",
      "Діє ще 2 дні",
      "Діє ще 5 днів",
      "Діє ще 11 днів",
      "Діє ще 21 день",
    ]);
    expect(days("en").slice(0, 3)).toEqual([
      "Works for 1 more day",
      "Works for 2 more days",
      "Works for 5 more days",
    ]);
  });

  it("claim.overbooked", () => {
    const [, one, few, many] = all("claim.overbooked", "uk");
    expect(one).toContain("Оля тепер хоче 1 штуку, а");
    expect(few).toContain("Оля тепер хоче 2 штуки, а");
    expect(many).toContain("Оля тепер хоче 5 штук, а");
  });

  it("days left: today and tomorrow by name (#42)", () => {
    const left = (language: Language) =>
      counts.map((days) => daysLeft(i18next.getFixedT(language), days)).join(", ");
    expect(left("uk")).toBe(
      "сьогодні, завтра, через 2 дні, через 5 днів, через 11 днів, через 21 день, через 22 дні, через 25 днів",
    );
    expect(left("en")).toBe(
      "today, tomorrow, in 2 days, in 5 days, in 11 days, in 21 days, in 22 days, in 25 days",
    );
  });
});
