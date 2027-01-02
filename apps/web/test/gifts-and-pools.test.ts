import type { Gift, Person, Pool, PoolSummary } from "@present/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import i18next from "i18next";
import { createElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { initReactI18next } from "react-i18next";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { GiftDetails } from "../src/features/gifting/gift-details.js";
import { GiftsScreen } from "../src/features/gifting/gifts-screen.js";
import { Giving } from "../src/features/home/giving.js";
import { PoolMembers } from "../src/features/pools/pool-members.js";
import { PoolRow } from "../src/features/pools/pools-list.js";
import { en } from "../src/i18n/en.js";
import { uk } from "../src/i18n/uk.js";

// #23: when a gift is needed, and who stands behind a pool.

const reads = vi.hoisted(() => ({
  answers: {} as Record<string, unknown>,
  search: {} as { tab?: string },
}));

vi.mock("../src/auth/supabase.js", () => ({ supabase: {}, readSession: async () => null }));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<object>()),
  useQuery: ({ queryKey }: { queryKey: unknown[] }) => {
    const data = reads.answers[queryKey.join("/")];
    return { data, error: null, isPending: data === undefined, refetch: () => undefined };
  },
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({}),
  getRouteApi: () => ({
    useSearch: () => reads.search,
    useNavigate: () => () => undefined,
  }),
  Link: ({
    to,
    params = {},
    children,
  }: {
    to: string;
    params?: Record<string, string>;
    children?: ReactNode;
  }) =>
    createElement("a", { href: to.replace(/\$(\w+)/g, (_, name) => params[name] ?? "") }, children),
}));

beforeAll(async () => {
  vi.useFakeTimers({ now: new Date(2027, 1, 7, 12), toFake: ["Date"] });
  await i18next.use(initReactI18next).init({
    lng: "uk",
    resources: { uk: { translation: uk }, en: { translation: en } },
    interpolation: { escapeValue: false },
  });
});
afterAll(() => void vi.useRealTimers());
beforeEach(async () => {
  reads.search = {};
  await i18next.changeLanguage("uk");
});

let count = 0;
const nextId = () => `00000000-0000-4000-8000-${String((count += 1)).padStart(12, "0")}`;
const person = (displayName: string, birthday: Person["birthday"] = null): Person => ({
  userId: nextId(),
  displayName,
  avatarUrl: null,
  isGuest: false,
  birthday,
  groups: [],
});
const [mother, andrii, olya, stranger] = [
  person("Мама", { day: 8, month: 3 }),
  person("Андрій", { day: 14, month: 2 }),
  person("Оля"),
  person("Хтось", { day: 9, month: 2 }),
];
const gift = (title: string, owner: Person, more: object = {}): Gift =>
  ({
    state: "listed",
    itemId: nextId(),
    title,
    claim: { quantity: 1, showName: false, status: "reserved", overbooked: false },
    owner: { userId: owner.userId, displayName: owner.displayName, avatarUrl: null },
    imageUrl: null,
    url: null,
    price: null,
    wanted: 1,
    left: 0,
    list: { id: nextId(), title: "Мої бажання" },
    ...more,
  }) as Gift;
const bought = { claim: { quantity: 1, showName: false, status: "bought", overbooked: false } };

const render = (element: ReactElement) =>
  renderToStaticMarkup(createElement(QueryClientProvider, { client: new QueryClient() }, element));
const words = (html: string) =>
  Array.from(`>${html}`.matchAll(/>([^<]*)/g), ([, text]) => text)
    .join("")
    .replace(/\s+/g, " ");
const rows = (html: string) =>
  html
    .split("<li")
    .slice(1)
    .map((each) => words(`<li${each}`));

/** The screen of gifts of someone who knows all of these but the stranger. */
function gifts(...mine: Gift[]) {
  reads.answers = {
    me: { id: nextId(), isGuest: false },
    people: [mother, andrii, olya],
    gifts: mine,
    pools: [],
    groups: [],
  };
  return render(createElement(GiftsScreen));
}

describe("when a gift is needed", () => {
  it("stands in its row, the soonest first and what is bought last", () => {
    const html = gifts(
      gift("Свічка", mother, bought),
      gift("Чашка", olya, { wanted: 2 }),
      gift("Плед", mother),
      gift("Кросівки", andrii),
    );
    expect(rows(html).map((row) => row.trim())).toEqual([
      expect.stringContaining("КросівкиОтримувач: Андрій, до 14 лютого"),
      expect.stringContaining("ПледОтримувач: Мама, до 8 березня"),
      expect.stringContaining("ЧашкаОтримувач: Оля, 1 із 2 штук"),
      expect.stringContaining("СвічкаОтримувач: Мама, до 8 березня"),
    ]);
  });

  it("is hot with seven days or fewer to go, until it is bought", () => {
    const hot = (html: string) => /text-hot">до 14 лютого/.test(html);
    expect(hot(gifts(gift("Кросівки", andrii)))).toBe(true);
    expect(hot(gifts(gift("Кросівки", andrii, bought)))).toBe(false);
    expect(gifts(gift("Плед", mother))).not.toContain("text-hot");
  });

  it("is not there for a person without a birthday, or who is no connection", () => {
    for (const owner of [olya, stranger]) {
      const row = rows(gifts(gift("Чашка", owner)))[0];
      expect(row).toContain(`ЧашкаОтримувач: ${owner.displayName}взято`);
    }
  });

  it("is not told of what was given, or of a closed list", () => {
    const given = gift("Плед", mother, { state: "removed", ...bought });
    reads.search = { tab: "past" };
    expect(rows(gifts(given))[0]).toContain("ПледОтримувач: Мама, більше не в спискукуплено");
    reads.search = {};
    const closed = gift("Гра", mother, { state: "closed", ...bought });
    expect(rows(gifts(closed))[0]).toContain("Грасписок для тебе закритокуплено");
  });

  it("is in the sheet of the gift and on its card at home too", async () => {
    gifts();
    const shoes = gift("Кросівки", andrii, { url: "https://shop.example.test/shoes" });
    const nothing = () => undefined;
    const sheet = () =>
      words(render(createElement(GiftDetails, { gift: shoes, onGone: nothing, close: nothing })));
    expect(sheet()).toMatch(
      /^Отримувач: Андрій, до 14 лютогоКупленоВідкрити в магазині.*Відкрити список.*Не буду дарувати/,
    );
    const home = (...own: Gift[]) =>
      words(render(createElement(Giving, { gifts: own, pools: [], isFresh: true })));
    expect(home(gift("Плед", mother), shoes)).toMatch(
      /Андрій.*Ще не куплено, до 14 лютого.*Мама.*Ще не куплено, до 8 березня/,
    );
    expect(home(gift("Чашка", olya))).toMatch(/Ще не куплено$/);
    await i18next.changeLanguage("en");
    expect(sheet()).toMatch(
      /^For: Андрій, by February 14BoughtOpen in the shop.*Open the list.*I will not give it/,
    );
  });
});

describe("where to go with no gifts", () => {
  const empty = (isGuest: boolean, groups: string[]) => {
    reads.answers = { me: { id: nextId(), isGuest }, people: [], gifts: [], pools: [] };
    reads.answers.groups = groups.map((id) => ({ id }));
    return render(createElement(GiftsScreen));
  };

  it("is the group for a guest of one, and people for everyone else", () => {
    expect(empty(true, ["g1"])).toMatch(/href="\/groups\/g1">До групи/);
    for (const html of [empty(true, ["g1", "g2"]), empty(false, ["g1"])]) {
      expect(html).toMatch(/href="\/people">До людей/);
    }
  });
});

const pool = {
  id: "p",
  title: "Камера",
  recipient: olya,
  status: "open",
  imageUrl: null,
  pledgedMinor: 420_000,
  target: { minor: 650_000, currency: "UAH" },
} as unknown as Pool;

describe("a pool among others", () => {
  const row = (more: Partial<PoolSummary>) =>
    words(
      render(
        createElement(PoolRow, {
          pool: { ...pool, organizing: false, organizer: mother, ...more } as PoolSummary,
        }),
      ),
    );

  it("says who organizes it", async () => {
    expect(row({ myPledgeMinor: 50_000 })).toMatch(
      /Отримувач: Оля, організує Мама, твій внесок: 500\s₴/,
    );
    expect(row({ organizing: true })).toContain("Отримувач: Оля, ти організатор");
    expect(row({ organizer: null, myPledgeMinor: null })).toContain("Оля, ще без внеску");
    await i18next.changeLanguage("en");
    expect(row({})).toContain("For: Оля, Мама organizes");
  });
});

describe("whose money is here (US5.3)", () => {
  const member = (who: Person, pledgeMinor: number | null, more: object = {}) =>
    ({ ...who, pledgeMinor, received: false, left: false, ...more }) as Pool["members"][number];
  const members = [
    member(andrii, 100_000),
    member(mother, 200_000, { received: true }),
    member(stranger, 30_000, { received: true, left: true }),
    member(person("Ольга"), 40_000, { left: true }),
    member(person("Ірина"), null),
  ];
  const shown = (organizing: boolean) =>
    render(
      createElement(PoolMembers, {
        pool: { ...pool, members, organizer: andrii },
        myId: andrii.userId,
        organizing,
      }),
    );

  it("is a tick for everyone who pledged, apart from the rest and the organizer", () => {
    const [, money = "", others = ""] = shown(true).split("<section");
    expect(words(`<${money}`)).toMatch(
      /Чиї гроші отримано.*Мама2\s000\s₴.*Хтось300\s₴, Поза збором/,
    );
    expect(money.match(/role="checkbox"/g)).toHaveLength(2);
    expect(money).toContain('aria-label="Гроші отримано: Мама"');
    expect(money.match(/aria-checked="true"/g)).toHaveLength(2);
    // nothing is awaited from who left without handing it over
    expect(words(`<${others}`)).toMatch(
      /Учасники.*Андрій \(ти\)Організатор1\s000\s₴.*Ольга.*Поза збором.*Ірина/,
    );
    expect(others).not.toContain("Мама");
  });

  it("is only told in words to whoever does not organize it", () => {
    const html = shown(false);
    expect(html).not.toContain("checkbox");
    expect(words(html)).toMatch(/^Учасники.*Мама.*Гроші передано/);
  });
});
