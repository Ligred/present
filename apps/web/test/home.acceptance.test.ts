import type {
  EventSummary,
  Gift,
  GroupSummary,
  Me,
  Person,
  PoolSummary,
  ReaderItem,
} from "@present/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import i18next from "i18next";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { initReactI18next } from "react-i18next";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { ApiError } from "../src/api/client.js";
import { closest } from "../src/features/home/closest.js";
import { HomeScreen } from "../src/features/home/home-screen.js";
import { en } from "../src/i18n/en.js";
import { uk } from "../src/i18n/uk.js";

// Spec "Home", T064, on the screen itself: rendered once with the answers of the API, no browser.

const reads = vi.hoisted(() => ({ answers: {} as Record<string, unknown> }));

vi.mock("../src/auth/supabase.js", () => ({ supabase: {}, readSession: async () => null }));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<object>()),
  useQuery: ({ queryKey, enabled }: { queryKey: unknown[]; enabled?: boolean }) => {
    const answer = enabled === false ? undefined : reads.answers[queryKey.join("/")];
    return {
      data: answer instanceof Error ? undefined : answer,
      error: answer instanceof Error ? answer : null,
      isPending: answer === undefined,
      refetch: () => undefined,
    };
  },
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({}),
  Link: ({
    to,
    params = {},
    children,
    "aria-label": label,
  }: {
    to: string;
    params?: Record<string, string>;
    children?: ReactNode;
    "aria-label"?: string;
  }) =>
    createElement(
      "a",
      { href: to.replace(/\$(\w+)/g, (_, name) => params[name] ?? ""), "aria-label": label },
      children,
    ),
}));

const today = new Date(2026, 11, 26, 12);
let count = 0;
const nextId = () => `00000000-0000-4000-8000-${String((count += 1)).padStart(12, "0")}`;

const birthdayIn = (days: number) => {
  const date = new Date(2026, 11, 26 + days);
  return { day: date.getDate(), month: date.getMonth() + 1 };
};
const person = (displayName: string, days?: number): Person => ({
  userId: nextId(),
  displayName,
  avatarUrl: null,
  isGuest: false,
  birthday: days === undefined ? null : birthdayIn(days),
  groups: [],
});
const group = (name: string): GroupSummary =>
  ({ id: nextId(), name, emoji: "🏠", memberCount: 3, role: "member" }) as GroupSummary;
const event = (title: string, date: string, state = "open"): EventSummary =>
  ({
    id: nextId(),
    title,
    date,
    state,
    type: "occasion",
    honoree: null,
    group: null,
    budget: null,
    peopleCount: 2,
    santa: null,
    organizing: false,
    myAnswer: "yes",
  }) as unknown as EventSummary;
const gift = (title: string, status: "reserved" | "bought", state = "listed"): Gift =>
  ({
    state,
    itemId: nextId(),
    title,
    claim: { quantity: 1, showName: false, status, overbooked: false },
    owner: person("Оля"),
    imageUrl: null,
    url: null,
    price: null,
    wanted: 1,
    left: 0,
    list: { id: nextId(), title: "Список" },
  }) as unknown as Gift;
const pool = (title: string, status = "open"): PoolSummary =>
  ({
    id: nextId(),
    title,
    status,
    imageUrl: null,
    recipient: person("Ірина"),
    target: { minor: 100000, currency: "UAH" },
    pledgedMinor: 40000,
    organizing: false,
    myPledgeMinor: null,
    received: false,
  }) as unknown as PoolSummary;
const item = (title: string, left: number, imageUrl: string | null = null) =>
  ({
    id: nextId(),
    title,
    left,
    imageUrl,
    quantity: 2,
    givers: [],
    mine: null,
  }) as unknown as ReaderItem;

const me = {
  id: nextId(),
  displayName: "Андрій",
  avatarUrl: null,
  isGuest: false,
} as unknown as Me;

/** The answers of a person who has nothing and nobody, but for what is given here. */
function home(more: Record<string, unknown> = {}) {
  const nothing = { groups: [], people: [], events: [], gifts: [], pools: [] };
  reads.answers = { me, ...nothing, ...more };
  const html = renderToStaticMarkup(
    createElement(QueryClientProvider, { client: new QueryClient() }, createElement(HomeScreen)),
  );
  /** What stands in a part of the screen, by its heading; undefined when there is no such part. */
  const part = (title: string) =>
    html.split("<section").find((section) => section.includes(`>${title}</h2>`));
  const words = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  return { html, words, part };
}
const places = (text: string, names: string[]) => names.map((name) => text.indexOf(name));
const inOrder = (text: string, names: string[]) => {
  const found = places(text, names);
  expect(found.every((place) => place >= 0)).toBe(true);
  expect(found).toEqual(found.toSorted((a, b) => a - b));
};
/** The lists of one person as Home asks for them. */
const lists = (who: Person, items: ReaderItem[] | undefined, covers: string[] = []) => {
  const id = nextId();
  return {
    [`lists/${who.userId}`]: [{ id, title: "Список", covers, itemCount: items?.length ?? 0 }],
    [`wishlists/${who.userId}`]: [{ id, title: "Список", covers, itemCount: items?.length ?? 0 }],
    [`people/${who.userId}/wishlists`]: [{ id, title: "Список", covers }],
    ...(items && { [`wishlist/${id}`]: { role: "reader", id, items } }),
  };
};

beforeAll(async () => {
  vi.useFakeTimers({ now: today, toFake: ["Date"] });
  await i18next.use(initReactI18next).init({
    lng: "uk",
    resources: { uk: { translation: uk }, en: { translation: en } },
    interpolation: { escapeValue: false },
  });
});
afterAll(() => void vi.useRealTimers());
beforeEach(() => void i18next.changeLanguage("uk"));

describe("the nearest birthday", () => {
  it("leads, with its count of free wishes, and that person is nowhere else", () => {
    const [olya, ira, taras] = [person("Оля", 12), person("Ірина", 40), person("Тарас")];
    const wishes = [item("Чашка", 0), item("Книга", 2), item("Велик", 1)];
    const { html, words, part } = home({
      people: [taras, ira, olya],
      groups: [group("Сім’я")],
      ...lists(olya, wishes),
    });
    expect(words).toContain("Скоро свята");
    expect(words).toContain("через 12 дн.");
    expect(words).toContain("Бажань: 3, вільних: 2");
    expect(html.split(`/people/${olya.userId}`)).toHaveLength(2);
    expect(part("Близькі")).not.toContain("Оля");
    inOrder(part("Близькі") ?? "", ["Ірина", "Тарас"]);
  });

  it("is named by its day: today, tomorrow, and the most days ahead", () => {
    for (const [days, expected] of [
      [0, "сьогодні"],
      [1, "завтра"],
      [2, "через 2 дн."],
      [60, "через 60 дн."],
    ] as const) {
      const olya = person("Оля", days);
      expect(home({ people: [olya], ...lists(olya, []) }).words.toLowerCase()).toContain(expected);
    }
    const later = home({ people: [person("Оля", 61)], groups: [group("Сім’я")] });
    expect(later.words).not.toContain("День народження");
    expect(later.part("Близькі")).toContain("Оля");
    expect(later.words).toContain("Привіт, Андрій");
  });

  it("shows up to three pictures, of what is still free first", () => {
    const olya = person("Оля", 5);
    const photo = (name: string) => `https://img.example.test/${name}.jpg`;
    const wishes = [
      item("a", 0, photo("taken")),
      item("b", 1, photo("one")),
      item("c", 1),
      item("d", 1, photo("two")),
      item("e", 1, photo("three")),
    ];
    const { html } = home({ people: [olya], ...lists(olya, wishes) });
    inOrder(html, ["one.jpg", "two.jpg", "three.jpg"]);
    expect(html).not.toContain("taken.jpg");
  });

  it("does without lists, wishes, or an answer about them", () => {
    const olya = person("Оля", 5);
    const none = Object.fromEntries(Object.keys(lists(olya, [])).map((key) => [key, []]));
    expect(home({ people: [olya], ...none }).words).toContain("Відкритих списків ще немає");
    expect(home({ people: [olya], ...lists(olya, []) }).words).not.toContain("вільних");
    // still on its way, and failed
    for (const more of [{}, lists(olya, undefined)]) {
      expect(home({ people: [olya], ...more }).words).toContain("через 5 дн.");
    }
  });
});

describe("you are giving", () => {
  it("shows what is not bought first, then pools, then bought ones, six in all", () => {
    const { part } = home({
      groups: [group("Сім’я")],
      gifts: [
        gift("Куплене", "bought"),
        gift("Чашка", "reserved"),
        gift("Минуле", "bought", "removed"),
        gift("Книга", "reserved"),
      ],
      pools: [
        pool("Скасований", "cancelled"),
        pool("Велик"),
        pool("Куплений разом", "bought"),
        pool("Намет"),
      ],
    });
    const giving = part("Ти даруєш") ?? "";
    inOrder(giving, ["Чашка", "Книга", "Велик", "Намет", "Куплене"]);
    for (const past of ["Минуле", "Скасований", "Куплений разом"]) {
      expect(giving).not.toContain(past);
    }
    const many = home({
      gifts: Array.from({ length: 5 }, (_, index) => gift(`Подарунок ${index}`, "reserved")),
      pools: [pool("Перший збір"), pool("Другий збір")],
    }).part("Ти даруєш");
    expect(many?.split("<li")).toHaveLength(7);
    expect(many).toContain("Перший збір");
    expect(many).not.toContain("Другий збір");
  });

  it("is not there when all of it is over", () => {
    const over = {
      gifts: [gift("Минуле", "bought", "removed")],
      pools: [pool("Скасований", "cancelled")],
    };
    expect(home(over).part("Ти даруєш")).toBeUndefined();
  });

  it("names a gift from a list that has closed, by itself", () => {
    const { owner: _owner, ...closed } = gift("Чашка", "bought", "closed") as Gift & {
      owner: unknown;
    };
    expect(home({ gifts: [closed] }).part("Ти даруєш")).toContain("Чашка");
  });
});

describe("events, groups and people", () => {
  it("are at most three, six and four, the nearest first, none of them behind", () => {
    const { part } = home({
      events: [
        // in the order of the API
        event("Минула", "2026-12-20", "past"),
        event("Скасована", "2026-12-21", "cancelled"),
        event("Перша", "2026-12-26"),
        event("Друга", "2027-01-01"),
        event("Третя", "2027-03-01"),
        event("Четверта", "2027-04-01"),
      ],
      groups: Array.from({ length: 8 }, (_, index) => group(`Група-${index}`)),
      people: Array.from({ length: 6 }, (_, index) => person(`Друг-${index}`)),
    });
    const events = part(uk.event.title) ?? "";
    inOrder(events, ["Перша", "Друга", "Третя"]);
    expect(events).not.toMatch(/Четверта|Минула|Скасована/);
    expect(part("Групи")).toContain("Група-5");
    expect(part("Групи")).not.toContain("Група-6");
    expect(part("Близькі")).toContain("Друг-3");
    expect(part("Близькі")).not.toContain("Друг-4");
  });
});

describe("somebody in no group", () => {
  it("sees how to start, and no empty parts", () => {
    const { words, part } = home();
    expect(words).toContain("Почни зі своїх");
    expect(words).toContain("Створити групу");
    for (const title of ["Ти даруєш", "Групи", "Близькі", uk.event.title]) {
      expect(part(title)).toBeUndefined();
    }
  });

  it("is not taken for alone while that is not known", () => {
    const { words, html } = home({ groups: new ApiError(500, "") });
    expect(words).not.toContain("Почни зі своїх");
    expect(html).toContain('role="alert"');
    expect(words).toContain(uk.common.retry);
  });

  it("nothing of it shows before all of it is there", () => {
    const { words } = home({ gifts: undefined, groups: [group("Сім’я")] });
    expect(words).not.toMatch(/Сім’я|Почни/);
  });

  it("is a guest: no way to create a group, and the reminder of US8.7", () => {
    const no = new ApiError(403, "FORBIDDEN");
    const out = { groups: no, people: no, events: no, gifts: no, pools: no };
    for (const more of [{ groups: [group("Сім’я")] }, out]) {
      const { words } = home({ me: { ...me, isGuest: true }, ...more });
      expect(words).not.toContain("Створити групу");
      expect(words).toContain(uk.account.notice);
    }
  });
});

describe("what helps to go on", () => {
  it("in a group alone, a way to invite; a guest whose group is gone, whom to ask", () => {
    const alone = home({ groups: [group("Сім’я")] });
    expect(alone.words).toContain(uk.home.inviteHint);
    expect(alone.words).toContain(uk.invite.open);
    expect(alone.words).not.toContain(uk.group.create);
    const no = new ApiError(403, "FORBIDDEN");
    const out = { groups: no, people: no, events: no, gifts: no, pools: no };
    const { words, html } = home({ me: { ...me, isGuest: true }, ...out });
    expect(words).toContain(uk.home.noGroupHint);
    expect(html).not.toContain('role="alert"');
  });

  it("a gift that is wished for no more is not sent for, and one without a photo has its name", () => {
    const { part } = home({ gifts: [gift("Чашка", "reserved", "removed")] });
    expect(part("Ти даруєш")).toContain(uk.home.gift.removed);
    expect(part("Ти даруєш")).not.toContain(uk.home.gift.reserved);
    expect(part("Ти даруєш")?.split("Чашка").length).toBeGreaterThan(2);
  });

  it("the birthday counts the first list with something on it", () => {
    const olya = person("Оля", 12);
    const [empty, full] = [nextId(), nextId()];
    const all = [
      { id: empty, title: "Мої бажання", covers: [], itemCount: 0 },
      { id: full, title: "День народження", covers: [], itemCount: 1 },
    ];
    const items = [item("Чашка", 1)];
    const { words } = home({
      people: [olya],
      ...Object.fromEntries(Object.keys(lists(olya, [])).map((key) => [key, all])),
      [`wishlist/${empty}`]: { role: "reader", id: empty, items: [] },
      [`wishlist/${full}`]: { role: "reader", id: full, items },
    });
    expect(words).toContain("Бажань: 1, вільних: 1");
  });

  it("only what is near and not cancelled is coming up", () => {
    const title = (more: object) => home({ groups: [group("Сім’я")], ...more }).words;
    expect(title({ events: [event("Свято", "2027-01-10")] })).toContain(uk.home.soon);
    expect(title({ events: [event("Свято", "2027-06-10")] })).not.toContain(uk.home.soon);
    expect(title({ events: [event("Свято", "2027-01-10", "cancelled")] })).not.toContain(
      uk.home.soon,
    );
  });
});

describe("in either language, with words that are long or strange", () => {
  it("nothing is left untranslated or taken for markup", async () => {
    const long = "Дуже-довге-ім’я-".repeat(12);
    const olya = person(`<img src=x onerror=alert(1)>${long}`, 3);
    const data = {
      me: { ...me, displayName: "" },
      people: [olya, person("👨‍👩‍👧 Родина"), person("")],
      gifts: [gift(long, "reserved")],
      pools: [pool("<b>Збір</b>")],
      groups: [group(long)],
      ...lists(olya, [item("x", 1)]),
    };
    for (const language of ["uk", "en"]) {
      await i18next.changeLanguage(language);
      const { html, words } = home(data);
      expect(html).not.toMatch(/<img src="?x|<b>/);
      expect(words).not.toMatch(/\{\{|\b(?:home|event|people|group|account)\.[a-z]/i);
      expect(words).not.toMatch(/undefined|NaN|null/);
    }
  });
});

describe("closest() on odd days", () => {
  const names = (now: Date, ...people: Person[]) => {
    const { next, others } = closest(people, now);
    return [next?.displayName, ...others.map(({ displayName }) => displayName)];
  };
  const born = (name: string, day: number, month: number): Person => ({
    ...person(name),
    birthday: { day, month },
  });

  it("counts 29 February as the 28th in a year without one (FR-016)", () => {
    const [leap, march] = [born("Лютий", 29, 2), born("Березень", 1, 3)];
    expect(names(new Date(2027, 1, 28), march, leap)).toEqual(["Лютий", "Березень"]);
    // it was yesterday, so it is a year away
    expect(names(new Date(2027, 2, 1), leap, march)).toEqual(["Березень", "Лютий"]);
    // in a leap year the 28th comes first
    expect(names(new Date(2028, 1, 28), leap, born("28", 28, 2))).toEqual(["28", "Лютий"]);
    expect(names(new Date(2028, 1, 29), march, leap)).toEqual(["Лютий", "Березень"]);
    // the sixtieth day before it, with and without that day
    expect(names(new Date(2026, 11, 30), leap)[0]).toBe("Лютий");
    expect(names(new Date(2026, 11, 29), leap)[0]).toBeUndefined();
    expect(names(new Date(2027, 11, 31), leap)[0]).toBe("Лютий");
    expect(names(new Date(2027, 11, 30), leap)[0]).toBeUndefined();
  });

  it("yesterday is the furthest, and midnight begins the day", () => {
    const [ended, today_, first] = [born("30", 30, 12), born("31", 31, 12), born("1", 1, 1)];
    expect(names(new Date(2026, 11, 31, 0, 0, 0), first, ended, today_)).toEqual(["31", "1", "30"]);
    expect(names(new Date(2026, 11, 31, 23, 59, 59), first, ended, today_)).toEqual([
      "31",
      "1",
      "30",
    ]);
    expect(names(new Date(2027, 0, 1), today_, ended, first)).toEqual(["1", "30", "31"]);
  });

  it("leaves the people it was given as they were, each of them once", () => {
    const people = [born("Б", 1, 3), person("А"), born("В", 2, 1)];
    const copy = [...people];
    const { next, others } = closest(people, today);
    expect(people).toEqual(copy);
    expect([next, ...others]).toHaveLength(3);
    expect(new Set([next, ...others])).toEqual(new Set(people));
  });
});
