import type {
  Claim,
  Item,
  Person,
  PersonCard,
  ReaderItem,
  ReaderWishlist,
} from "@present/contracts";
import i18next from "i18next";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { initReactI18next } from "react-i18next";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { ApiError } from "../src/api/client.js";
import { ClaimPanel } from "../src/features/gifting/claim-panel.js";
import { ItemDetails } from "../src/features/wishlists/item-details.js";
import { ItemGrid, Tile } from "../src/features/wishlists/item-grid.js";
import { readersIn } from "../src/features/wishlists/reader-list.js";
import { en } from "../src/i18n/en.js";
import { uk } from "../src/i18n/uk.js";

const owner: PersonCard = {
  userId: "00000000-0000-4000-8000-000000000001",
  displayName: "Оля",
  avatarUrl: null,
};
const refused = vi.hoisted(() => ({ error: null as Error | null }));

vi.mock("../src/auth/supabase.js", () => ({ supabase: {} }));
vi.mock("../src/api/gifts.js", () => ({
  useClaim: (_id: string, claim: unknown) => ({
    claim,
    busy: false,
    save: () => undefined,
    change: { error: refused.error, submittedAt: 1 },
    done: undefined,
  }),
}));
vi.mock("../src/api/pools.js", () => ({
  useStartPool: () => ({ error: null, submittedAt: 0 }),
  usePledge: () => ({ error: null, submittedAt: 0 }),
}));
vi.mock("../src/api/me.js", () => ({ useMe: () => ({ data: { isGuest: false } }) }));
vi.mock("../src/api/groups.js", () => ({ usePeople: () => ({ data: [owner] }) }));

beforeAll(async () => {
  await i18next.use(initReactI18next).init({
    lng: "uk",
    resources: { uk: { translation: uk }, en: { translation: en } },
    interpolation: { escapeValue: false },
  });
});
beforeEach(async () => {
  refused.error = null;
  await i18next.changeLanguage("uk");
});

const wish: ReaderItem = {
  id: "00000000-0000-4000-8000-00000000000a",
  title: "Чашка",
  url: null,
  imageUrl: null,
  price: null,
  note: null,
  priority: 1,
  quantity: 1,
  left: 1,
  mine: null,
  givers: [],
  pool: null,
};
const mine: Claim = { quantity: 1, showName: false, status: "reserved", overbooked: false };
const giver = (displayName: string) => ({ ...owner, displayName });

/** The texts that an element shows, one after the other. */
const words = (element: ReactElement) =>
  renderToStaticMarkup(element)
    .split(/<[^>]+>/)
    .filter(Boolean);
const panel = (item: Partial<ReaderItem>) =>
  createElement(ClaimPanel, {
    item: { ...wish, ...item },
    owner,
    onGone: () => undefined,
    close: () => undefined,
  });

describe("what can be done with a wish (#19)", () => {
  it("free: take it, chip in together, then whether the name shows", () => {
    expect(words(panel({})).slice(0, 3)).toEqual([
      "Подарую це",
      "Скинутися разом",
      "Показати моє ім’я",
    ]);
  });

  it("with several left it first asks how many; of one that is left it says so", async () => {
    expect(words(panel({ quantity: 3, left: 3 })).slice(0, 2)).toEqual([
      "Візьму з 3 штук",
      "Подарую це",
    ]);
    expect(words(panel({ quantity: 3, left: 2 }))[1]).toBe("Лишилося: 2 з 3");
    const last = words(panel({ quantity: 3, left: 1 }));
    expect(last.slice(0, 2)).toEqual(["Лишилося: 1 з 3", "Подарую це"]);
    await i18next.changeLanguage("en");
    expect(words(panel({ quantity: 3, left: 3 }))[0]).toBe("I take, of 3");
  });

  it("mine: how it stands, bought, not giving it, then the name", () => {
    const yours = (status: Claim["status"]) =>
      words(panel({ left: 0, mine: { ...mine, status } })).slice(0, 4);
    expect(yours("reserved")).toEqual([
      "Ти це даруєш. Оля не бачить.",
      "Позначити купленим",
      "Не буду дарувати",
      "Показати моє ім’я",
    ]);
    expect(yours("bought")[0]).toBe("Куплено. Оля не бачить.");
  });

  it("taken: one line, with the names that may be known", async () => {
    const taken = (...names: string[]) => words(panel({ left: 0, givers: names.map(giver) }));
    expect(taken()).toEqual(["Вже хтось дарує"]);
    expect(taken("Андрій")).toEqual(["Вже дарує Андрій"]);
    expect(taken("Андрій", "Мама")).toEqual(["Вже дарують: Андрій і Мама"]);
    await i18next.changeLanguage("en");
    expect(taken()).toEqual(["Someone is already giving this"]);
    expect(taken("Андрій")).toEqual(["Андрій is already giving this"]);
    expect(taken("Андрій", "Мама")).toEqual(["Андрій and Мама are already giving this"]);
  });

  it("bought together by others: only that", () => {
    expect(words(panel({ left: 0, pool: { mine: null } }))).toEqual([
      "Цю річ купують разом. Узяти окремо не можна.",
    ]);
  });

  it("someone was faster: a way back in place of the actions, unless some are left", () => {
    refused.error = new ApiError(409, "ITEM_ALREADY_CLAIMED");
    expect(words(panel({ left: 0 }))).toEqual([
      "Щойно це взяв хтось інший. Обери інший подарунок.",
      "Повернутись до списку",
    ]);
    refused.error = new ApiError(409, "ITEM_IN_POOL");
    expect(words(panel({ left: 0, pool: { mine: null } }))).toEqual([
      "Цю річ уже купують разом. Обери інший подарунок.",
      "Повернутись до списку",
    ]);
    refused.error = new ApiError(409, "NOT_ENOUGH_LEFT");
    const some = words(panel({ quantity: 3, left: 1 }));
    expect(some[0]).toBe("Стільки вже немає. Подивись, скільки лишилося.");
    expect(some).toContain("Подарую це");
  });
});

describe("a tile (#19)", () => {
  const item: Item = { ...wish, title: "Плед" };

  it("says how it stands at the top and how much it is wanted at the bottom", () => {
    const html = renderToStaticMarkup(
      createElement(Tile, { item, mark: { tone: "mine", label: "Даруєш ти" } }),
    );
    expect(html).toMatch(/top-2\.5[^>]*>.*Даруєш ти.*bottom-2\.5[^>]*>.*Дуже хоче.*Плед/);
  });

  it("of the owner has no place for how it stands", () => {
    const mark = { tone: "taken", label: "Вже дарують" } as const;
    // @ts-expect-error the surprise: an owner's tile takes the wish alone
    createElement(Tile, { item, own: true, mark });
  });
});

it("the facts of a wish lead a reader to the shop; its owner has a row for that (#20)", () => {
  const item: Item = {
    ...wish,
    url: "https://www.shop.example.test/cup",
    price: { minor: 65_000, currency: "UAH" },
  };
  expect(words(createElement(ItemDetails, { item, owner }))).toContain("shop.example.test");
  expect(words(createElement(ItemDetails, { item }))).toEqual(["Дуже хочеться", "650\u00A0₴"]);
});

it("wishes stand in the page in the order of the list (#19)", () => {
  const items = ["Раз", "Два", "Три", "Чотири", "П’ять"].map((title) => ({
    ...wish,
    id: title,
    title,
  }));
  const grid = createElement(ItemGrid<Item>, { items, children: ({ title }) => title });
  expect(words(grid)).toEqual(items.map(({ title }) => title));
});

describe("the faces over a list (#19)", () => {
  const person = (userId: string, ...groups: string[]) =>
    ({ userId, groups: groups.map((id) => ({ id })) }) as Person;
  const people = [
    person(owner.userId, "family"),
    person("mother", "friends", "family"),
    person("friend", "friends"),
    person("sister", "family"),
    person("brother", "family"),
    person("uncle", "family"),
  ];
  const faces = (audience: object) =>
    readersIn({ audience, owner } as ReaderWishlist, people).map(({ userId }) => userId);

  it("are three people of the groups that are named, without the owner", () => {
    const groups = [{ id: "family" }];
    expect(faces({ visibility: "selected", groups, others: true })).toEqual([
      "mother",
      "sister",
      "brother",
    ]);
  });

  it("are nobody where no group is named", () => {
    expect(faces({ visibility: "selected", groups: [], others: true })).toEqual([]);
    expect(faces({ visibility: "connections" })).toEqual([]);
    expect(faces({ visibility: "link" })).toEqual([]);
  });
});
