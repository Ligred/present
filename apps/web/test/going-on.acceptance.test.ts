import type { CreateGroup, Group, Me } from "@present/contracts";
import i18next from "i18next";
import { createElement, type ComponentProps, type MouseEvent, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { initReactI18next } from "react-i18next";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { ApiError } from "../src/api/client.js";
import { GroupForm } from "../src/features/groups/group-form.js";
import { GroupScreen } from "../src/features/groups/group-screen.js";
import { mayRevoke } from "../src/features/groups/permissions.js";
import { BackLink } from "../src/features/shell/back-link.js";
import { Shell } from "../src/features/shell/shell.js";
import { uk } from "../src/i18n/uk.js";

// T065 without a browser: a group's icons and screen, the way back, and a lost connection.

const state = vi.hoisted(() => ({
  kept: undefined as unknown,
  reads: {} as Record<string, { data?: unknown; error?: Error }>,
  canGoBack: false,
  back: vi.fn(),
  link: undefined as unknown,
  online: true,
  asleep: false,
}));

// the form keeps one value; everything else starts from its first one
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: (initial: unknown) => [
    state.kept ?? (typeof initial === "function" ? initial() : initial),
    (next: unknown) => void (state.kept = next),
  ],
}));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<object>()),
  useQueryClient: () => ({}),
  useMutation: () => ({ mutate: () => undefined, error: null }),
  useQuery: ({ queryKey }: { queryKey: unknown[] }) => ({
    data: undefined,
    error: null,
    refetch: () => undefined,
    ...state.reads[String(queryKey[0])],
  }),
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<object>()),
  getRouteApi: () => ({ useParams: () => ({ groupId: "g" }) }),
  useRouter: () => ({ history: { back: state.back } }),
  useCanGoBack: () => state.canGoBack,
  Outlet: () => createElement("input", { defaultValue: "half-written" }),
  Link: (props: ComponentProps<"a"> & { to: string }) => {
    state.link = props;
    return createElement("a", { href: props.to, "aria-label": props["aria-label"] });
  },
}));
vi.mock("../src/auth/supabase.js", () => ({ supabase: {}, readSession: async () => null }));
vi.mock("../src/features/shell/use-online.js", () => ({ useOnline: () => state.online }));
vi.mock("../src/api/query-client.js", () => ({
  useIsAsleep: () => state.asleep,
  useWaking: () => ({ isLong: false }),
}));

const id = (last: number) => `00000000-0000-4000-8000-${String(last).padStart(12, "0")}`;
const me = { id: id(1), displayName: "Оля", isGuest: false } as Me;
const member = (
  last: number,
  displayName: string,
  more: object = {},
): Group["members"][number] => ({
  userId: id(last),
  displayName,
  avatarUrl: null,
  isGuest: false,
  birthday: null,
  role: "member",
  ...more,
});
const group = (more: Partial<Group> = {}): Group => ({
  id: id(9),
  name: "Сім’я",
  emoji: "🏡",
  role: "member",
  members: [member(1, "Оля"), member(2, "Андрій", { role: "owner" })],
  ...more,
});
const show = (screen: () => ReactNode) => renderToStaticMarkup(createElement(screen));

beforeAll(async () => {
  await i18next.use(initReactI18next).init({
    lng: "uk",
    resources: { uk: { translation: uk } },
    interpolation: { escapeValue: false },
  });
});
beforeEach(() => {
  Object.assign(state, { kept: undefined, canGoBack: false, online: true, asleep: false });
  state.reads = { me: { data: me } };
  state.back.mockReset();
  vi.stubGlobal("sessionStorage", { getItem: () => null });
});

describe("a group's icon (US2.1)", () => {
  const form = (emoji: string, onSubmit: (values: CreateGroup) => void = vi.fn()) => {
    const initial = { name: "Друзі", emoji };
    return () => GroupForm({ initial, submit: "ok", busy: false, onSubmit });
  };
  const choices = (emoji: string) =>
    [...show(form(emoji)).matchAll(/<input type="radio"[^>]*aria-label="([^"]*)"([^>]*)>/g)].map(
      ([, name, rest]) => (rest?.includes("checked") ? `[${name}]` : name),
    );

  it("is one of five for a new group, and one is always chosen", () => {
    expect(choices("")).toEqual(["[Дім]", "Навчання", "Робота", "Свято", "Спорт"]);
  });

  it("of an old group stays among them until another is saved", () => {
    expect(choices("⚽")).toEqual(["Дім", "Навчання", "Робота", "Свято", "[Спорт]"]);
    for (const own of ["🏠", "👨‍👩‍👧‍👦", "Сім’я", "<b>x</b>"]) {
      const names = choices(own);
      expect(names).toHaveLength(6);
      expect(names.at(-1)).toBe("[Поточний]");
    }
    expect(show(form("<b>x</b>"))).not.toContain("<b>");
  });

  it.each([
    ["", "", "🏡"],
    ["", "🎉", "🎉"],
    ["🏠", "", "🏠"],
    ["🏠", "⚽", "⚽"],
  ])("%j, then %j chosen: %s is sent", (emoji, chosen, sent) => {
    const onSubmit = vi.fn();
    let element = {} as { props: { children: any[]; onSubmit: (event: object) => void } };
    const render = () => show(() => (element = form(emoji, onSubmit)() as any));
    render();
    if (chosen) element.props.children[1].props.onChange(chosen);
    // what the group had can be taken back until it is saved
    expect(render()).toContain(emoji || "🏡");
    element.props.onSubmit({ preventDefault: () => undefined });
    expect(onSubmit).toHaveBeenCalledWith({ name: "Друзі", emoji: sent });
  });
});

describe("the screen of a group", () => {
  const failed = (error: Error, data?: Group) => {
    state.reads.group = { error, ...(data && { data }) };
    return show(GroupScreen);
  };

  it("says that it loads", () => {
    const html = show(GroupScreen);
    expect(html).toContain(uk.common.loading);
    expect(html).not.toContain(uk.notFound.title);
  });

  it.each([400, 403, 404])("says there is nothing after %s, also over what was read", (status) => {
    for (const data of [undefined, group()]) {
      const html = failed(new ApiError(status, "NOT_FOUND"), data);
      expect(html).toContain(uk.notFound.title);
      expect(html).not.toContain("Сім’я");
    }
  });

  it.each([new ApiError(500, ""), new TypeError("Failed to fetch")])(
    "says that it failed and offers another try, and keeps what was read: %s",
    (error) => {
      for (const data of [undefined, group()]) {
        const html = failed(error, data);
        expect(html).toContain('role="alert"');
        expect(html).toContain(uk.common.retry);
        expect(html).not.toContain(uk.notFound.title);
        expect(html.includes("🏡 Сім’я")).toBe(data !== undefined);
      }
    },
  );

  it("shows a face for everybody, and a way back", () => {
    const photo = "https://img.example.test/a.png?x=1&y=%22";
    const long = "Дуже".repeat(20);
    const members = [
      member(1, "Оля", { avatarUrl: photo }),
      member(2, long, { role: "owner" }),
      member(3, "👨‍👩‍👧 Гості", { isGuest: true }),
      member(4, ""),
    ];
    state.reads.group = { data: group({ members }) };
    const html = show(GroupScreen);
    expect(html).toContain('src="https://img.example.test/a.png?x=1&amp;y=%22"');
    expect(html.match(/<span aria-hidden="true" style="background-color/g)).toHaveLength(4);
    expect(html).toContain(">👨‍👩‍👧</span>");
    expect(html).toContain('<a href="/people" aria-label="Назад">');
    expect(html).not.toMatch(/undefined|null/);
  });

  it("offers a guest and a signed-in person who is not known yet no invitation (US8.4)", () => {
    state.reads.group = { data: group() };
    expect(show(GroupScreen)).toContain(uk.invite.open);
    for (const data of [{ ...me, isGuest: true }, undefined]) {
      state.reads.me = { data };
      expect(show(GroupScreen)).not.toContain(uk.invite.open);
    }
  });
});

it.each([
  ["owner", true, true],
  ["admin", true, true],
  ["member", true, false],
] as const)("%s: takes back their own invite %s, of others %s (FR-011)", (role, own, others) => {
  const may = mayRevoke(id(1), role);
  expect([may(id(1)), may(id(2))]).toEqual([own, others]);
});

describe("the way back", () => {
  const press = (event: Partial<MouseEvent> = {}) => {
    show(() => BackLink({ back: { to: "/people" } }));
    const preventDefault = vi.fn();
    const { onClick } = state.link as { onClick: (event: object) => void };
    onClick({ button: 0, preventDefault, ...event });
    return { prevented: preventDefault.mock.calls.length, back: state.back.mock.calls.length };
  };

  it("is where the person came from, or the screen above", () => {
    expect(press()).toEqual({ prevented: 0, back: 0 });
    state.canGoBack = true;
    expect(press()).toEqual({ prevented: 1, back: 1 });
  });

  it.each([
    { metaKey: true },
    { ctrlKey: true },
    { shiftKey: true },
    { altKey: true },
    { button: 1 },
  ])("stays an ordinary link with %j", (event) => {
    state.canGoBack = true;
    expect(press(event)).toEqual({ prevented: 0, back: 0 });
  });
});

describe("a lost connection (FR-042)", () => {
  it.each([
    ["with the connection", true, false],
    ["without it", false, false],
    ["with a sleeping database", true, true],
    ["without either", false, true],
  ])("%s: the page is kept, and one thing is said", (_name, online, asleep) => {
    Object.assign(state, { online, asleep });
    const html = show(Shell);
    expect(html).toContain(
      `<div${online && !asleep ? "" : ' hidden=""'}><input value="half-written"/>`,
    );
    expect(html.includes(uk.offline.title)).toBe(!online);
    expect(html.includes(uk.waking.title)).toBe(online && asleep);
  });
});
