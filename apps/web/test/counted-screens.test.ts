import type { Invite, Item, NamedAudience, PoolSummary, ReaderItem } from "@present/contracts";
import i18next from "i18next";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { initReactI18next } from "react-i18next";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { useGiverWords } from "../src/features/gifting/claim-panel.js";
import { useInviteWords } from "../src/features/groups/group-invites.js";
import { PoolRow } from "../src/features/pools/pools-list.js";
import { useAudienceWords } from "../src/features/wishlists/audience-words.js";
import { Tile } from "../src/features/wishlists/item-grid.js";
import { en } from "../src/i18n/en.js";
import { uk } from "../src/i18n/uk.js";

vi.mock("../src/auth/supabase.js", () => ({ supabase: {} }));
vi.mock("../src/api/groups.js", () => ({ useGroups: () => ({ data: [{}] }) }));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<object>()),
  Link: ({ children }: { children: ReactNode }) => createElement("a", null, children),
}));

beforeAll(async () => {
  await i18next.use(initReactI18next).init({
    lng: "uk",
    resources: { uk: { translation: uk }, en: { translation: en } },
    interpolation: { escapeValue: false },
  });
});
beforeEach(() => void i18next.changeLanguage("uk"));

/** What a component shows, without its markup. */
const text = (component: () => ReactNode) =>
  Array.from(
    renderToStaticMarkup(createElement(component)).matchAll(/(?:^|>)([^<]*)/g),
    ([, words]) => words,
  ).join("");
const inEnglish = async (component: () => ReactNode) => {
  await i18next.changeLanguage("en");
  return text(component);
};

describe("who sees a list", () => {
  const words = (groups: number, people: number) => () => {
    const audience = {
      visibility: "selected",
      groups: Array.from({ length: groups }, (_, index) => ({ name: `Г${index + 1}` })),
      people: Array.from({ length: people }, (_, index) => ({ displayName: `Л${index + 1}` })),
    };
    return useAudienceWords()(audience as unknown as NamedAudience);
  };

  it("names three and counts the rest as what they are", async () => {
    expect(text(words(1, 2))).toMatch(/^Бачать: група «Г1», Л1 \S+ Л2$/);
    expect(text(words(1, 4))).toMatch(/^Бачать: група «Г1», Л1, Л2 \S+ ще 2 людини$/);
    expect(text(words(5, 1))).toMatch(/«Г3», ще 2 групи \S+ ще 1 людина$/);
    expect(text(words(4, 0))).toMatch(/«Г3» \S+ ще 1 група$/);
    expect(await inEnglish(words(1, 4))).toMatch(/and 2 more people$/);
  });
});

it("an invite says how long it works, and how many joined once somebody has", async () => {
  const after = (days: number, uses: number) => () => {
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + days);
    return useInviteWords()({ expiresAt: expiresAt.toISOString(), uses } as Invite);
  };
  expect(text(after(5, 2))).toBe("Діє ще 5 днів, 2 входи");
  expect(text(after(1, 0))).toBe("Діє ще 1 день");
  expect(text(after(0, 1))).toBe("Діє лише сьогодні, 1 вхід");
  expect(await inEnglish(after(5, 2))).toBe("Works for 5 more days, 2 joined");
});

it("a taken wish names one giver or several", async () => {
  const givers =
    (...names: string[]) =>
    () =>
      useGiverWords()({ givers: names.map((displayName) => ({ displayName })) } as ReaderItem);
  expect(text(givers())).toBe("Вже дарують");
  expect(text(givers("Андрій"))).toBe("Дарує Андрій");
  expect(text(givers("Андрій", "Мама"))).toMatch(/^Дарують: Андрій \S+ Мама$/);
  expect(await inEnglish(givers("Андрій"))).toBe("Андрій is giving");
  expect(await inEnglish(givers("Андрій", "Мама"))).toBe("Given by Андрій and Мама");
});

it("a wish speaks of its owner to others, and for the owner to themselves", () => {
  const item = { title: "Чашка", priority: 1, price: null, imageUrl: null } as Item;
  const tile = (own: boolean) => text(() => createElement(Tile, { item, own }));
  expect(tile(true)).toContain("Дуже хочеться");
  expect(tile(false)).toMatch(/Дуже хоче(?!ться)/);
});

it("a pool shows its sums until all of it is pledged", () => {
  const row = (pledgedMinor: number, status = "open") => {
    const pool = {
      id: "p",
      title: "Камера",
      status,
      pledgedMinor,
      target: { minor: 650_000, currency: "UAH" },
      myPledgeMinor: null,
    } as PoolSummary;
    return text(() => createElement(PoolRow, { pool }));
  };
  expect(row(420_000)).toMatch(/4\s200\s₴ \/ 6\s500\s₴/);
  expect(row(650_000)).toMatch(/зібрано$/);
  expect(row(700_000)).toMatch(/зібрано$/);
  expect(row(650_000, "cancelled")).toMatch(/скасовано$/);
});
