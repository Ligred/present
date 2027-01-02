import type { Group, GroupSummary, Invite, Me, Person } from "@present/contracts";
import i18next from "i18next";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { initReactI18next } from "react-i18next";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { GroupScreen } from "../src/features/groups/group-screen.js";
import { PeopleScreen } from "../src/features/groups/people-screen.js";
import { possibleOwners } from "../src/features/groups/transfer-group.js";
import type { Action } from "../src/features/ui/action-face.js";
import { en } from "../src/i18n/en.js";
import { uk } from "../src/i18n/uk.js";

// What People and a group show, and to whom (#22), without a browser.

const reads = vi.hoisted(() => ({}) as Record<string, unknown>);
const menus = vi.hoisted(() => ({}) as Record<string, string[]>);

vi.mock("../src/auth/supabase.js", () => ({ supabase: {} }));
vi.mock("../src/api/groups.js", () => {
  const read = (name: string) => () => ({ data: reads[name], error: null, isPending: false });
  return {
    useGroups: read("groups"),
    usePeople: read("people"),
    useGroup: read("group"),
    useInvites: read("invites"),
    useCreateGroup: () => ({}),
    useCreateInvite: () => ({}),
  };
});
vi.mock("../src/api/me.js", () => ({ useMe: () => ({ data: reads.me }) }));
vi.mock("../src/api/change.js", () => ({ useAction: () => ({}), useSaving: () => ({}) }));
vi.mock("../src/features/shell/use-open-new.js", () => ({ useOpenNew: () => () => undefined }));
vi.mock("../src/features/ui/action-menu.js", () => ({
  ActionMenu: ({ label, actions }: { label: string; actions: Action[] }) => {
    menus[label] = actions.map((action) => [action.label, action.hint].filter(Boolean).join(", "));
    return null;
  },
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<object>()),
  getRouteApi: () => ({ useParams: () => ({ groupId: "g" }) }),
  useRouter: () => ({}),
  useCanGoBack: () => false,
  Link: ({ to, params, children }: { to: string; params?: object; children?: ReactNode }) =>
    createElement("a", { href: [to, ...Object.values(params ?? {})].join("#") }, children),
}));

const me = { id: "0001", displayName: "Тарас", isGuest: false } as Me;
const person = (userId: string, displayName: string, more: object = {}) => ({
  userId,
  displayName,
  avatarUrl: null,
  isGuest: false,
  birthday: null,
  ...more,
});
const invite = (createdBy: string, more: Partial<Invite> = {}): Invite => ({
  id: `of-${createdBy}`,
  createdBy,
  expiresAt: new Date(Date.now() + 5 * 86_400_000).toISOString(),
  maxUses: null,
  uses: 0,
  ...more,
});

const html = (screen: () => ReactNode) => renderToStaticMarkup(createElement(screen));
/** What a screen says, each piece of text on its own. */
const said = (screen: () => ReactNode) =>
  html(screen)
    .replace(/<[^>]+>/g, "|")
    .replace(/\|[|\s]*/g, "|")
    .split("|");

beforeAll(async () => {
  await i18next.use(initReactI18next).init({
    lng: "uk",
    resources: { uk: { translation: uk }, en: { translation: en } },
    interpolation: { escapeValue: false },
  });
});
beforeEach(async () => {
  await i18next.changeLanguage("uk");
  for (const all of [reads, menus]) for (const key of Object.keys(all)) delete all[key];
  Object.assign(reads, { me, groups: [], people: [], invites: [] });
});

describe("People", () => {
  const group = (more: Partial<GroupSummary> = {}): GroupSummary => ({
    id: "g1",
    name: "Родина",
    emoji: "🏡",
    role: "owner",
    memberCount: 5,
    faces: [],
    covers: [],
    ...more,
  });

  it.each([
    ["owner", 5, "5 людей, ти власник", "5 people, you own it"],
    ["admin", 2, "2 людини, ти адмін", "2 people, you are an admin"],
    ["member", 1, "1 людина, ти учасник", "1 person, you are a member"],
  ] as const)("says how big a group is, and that you are its %s", async (role, count, uk, en) => {
    reads.groups = [group({ role, memberCount: count })];
    expect(said(PeopleScreen)).toContain(uk);
    await i18next.changeLanguage("en");
    expect(said(PeopleScreen)).toContain(en);
  });

  it("shows a group with its photos and faces, and with neither when there are none", () => {
    const covers = ["https://a.test/1.jpg", "https://a.test/1.jpg", "https://a.test/2.jpg"];
    reads.groups = [group({ covers, faces: [person("0002", "Оля"), person("0003", "Мама")] })];
    const full = html(PeopleScreen);
    expect(full.match(/<img /g)).toHaveLength(3);
    expect(full.match(/style="background-color/g)).toHaveLength(2);
    expect(full).toContain('href="/groups/$groupId#g1"');
    reads.groups = [group()];
    expect(html(PeopleScreen)).not.toMatch(/<img |style="background-color/);
  });

  it("counts the days of a birthday that is at most 60 days away, and dates every one", () => {
    const inDays = (days: number) => {
      const date = new Date();
      date.setDate(date.getDate() + days);
      return { day: date.getDate(), month: date.getMonth() + 1 };
    };
    const of = (days: number) => {
      const groups = [group(), group({ id: "g2", name: "Друзі" })];
      reads.groups = groups;
      reads.people = [person("0002", "Оля", { birthday: inDays(days), groups })] as Person[];
      return said(PeopleScreen);
    };
    expect(of(60)).toEqual(expect.arrayContaining(["Оля", "Родина, Друзі", "через 60 днів"]));
    expect(of(0)).toContain("сьогодні");
    const later = of(61);
    expect(later.join("|")).not.toContain("через");
    expect(later.some((text) => /^\d+ [а-яіїє]+$/.test(text))).toBe(true);
  });
});

describe("a group", () => {
  const roles = ["owner", "admin", "member"] as const;
  const others = [
    person("0002", "Мама", { role: "admin" }),
    person("0003", "Оля", { role: "member" }),
    person("0004", "Дід", { role: "member", isGuest: true }),
  ];
  const open = (role: Group["role"], more = others, isGuest = false) => {
    reads.me = { ...me, isGuest };
    const owner = role === "owner" ? [] : [person("0005", "Ірина", { role: "owner" })];
    const members = [person(me.id, "Тарас", { role, isGuest }), ...owner, ...more];
    reads.group = { id: "g", name: "Родина", emoji: "🏡", role, members } as Group;
    return said(GroupScreen);
  };

  it("names the members, oneself and who is a guest", () => {
    const words = open("admin");
    expect(words).toEqual(
      expect.arrayContaining(["5 людей, ти адмін", "Учасники", "Тарас (ти)", "Ірина", "Власник"]),
    );
    expect(words.join("|")).toContain("Дід|гість|Заходить без пошти");
  });

  it.each(roles)("leads %s from everyone else’s row to their lists", (role) => {
    open(role);
    const links = html(GroupScreen).match(/people\/\$userId#\d+/g);
    const ids = [...(role === "owner" ? [] : ["0005"]), "0002", "0003", "0004"];
    expect(links).toEqual(ids.map((id) => `people/$userId#${id}`));
  });

  it("offers what each role may do with the group, and a guest nothing", () => {
    const rows = (...args: Parameters<typeof open>) => {
      delete menus[uk.group.settings];
      open(...args);
      return menus[uk.group.settings];
    };
    expect(rows("owner")).toEqual(["Назва й значок", "Передати власність", "Видалити групу"]);
    expect(rows("admin")).toEqual(["Назва й значок", "Вийти з групи"]);
    expect(rows("member")).toEqual(["Вийти з групи"]);
    // nobody to give it to
    for (const alone of [[], others.slice(2)]) {
      expect(rows("owner", alone)).toEqual(["Назва й значок", "Видалити групу"]);
    }
    expect(rows("member", others, true)).toBeUndefined();
  });

  it("is passed on to registered members only", () => {
    open("owner");
    expect(possibleOwners(reads.group as Group).map((each) => each.displayName)).toEqual([
      "Мама",
      "Оля",
    ]);
  });

  it("offers roles to its owner alone, and never for a guest", () => {
    const [wishes, remove] = ["Список бажань", "Прибрати з групи"];
    open("owner");
    expect(menus).toMatchObject({
      "Дії: Мама": [wishes, "Змінити роль, Зараз: адмін", remove],
      "Дії: Оля": [wishes, "Змінити роль, Зараз: учасник", remove],
      "Дії: Дід": [wishes, remove],
    });
    for (const key of Object.keys(menus)) delete menus[key];
    open("admin");
    expect(menus).toMatchObject({ "Дії: Оля": [wishes, remove], "Дії: Дід": [wishes, remove] });
    expect(Object.keys(menus)).toHaveLength(3);
    for (const key of Object.keys(menus)) delete menus[key];
    open("member");
    expect(Object.keys(menus)).toEqual([uk.group.settings]);
  });

  it("lists the invites with who made them, and the button to take one back", () => {
    reads.invites = [invite("0003", { maxUses: 1 }), invite(me.id, { uses: 2 }), invite("0009")];
    const words = open("admin");
    expect(words).toEqual(
      expect.arrayContaining([
        "Активні запрошення",
        "Посилання: Оля",
        "Діє ще 5 днів",
        "Тільки для однієї людини",
        "Посилання від тебе",
        "Діє ще 5 днів, 2 входи",
        // made by someone who joined a moment ago
        "Посилання",
      ]),
    );
    expect(html(GroupScreen)).toContain('aria-label="Відкликати «Посилання: Оля, ');

    reads.invites = [invite(me.id)];
    expect(open("member")).toContain("Твої запрошення");
    expect(open("member", others, true).join("|")).not.toMatch(/запрошення|Запросити/);
    reads.invites = [];
    expect(open("owner").join("|")).not.toContain("запрошення");
  });
});
