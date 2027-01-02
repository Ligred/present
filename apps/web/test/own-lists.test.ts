import type { OwnWishlist, OwnWishlistSummary } from "@present/contracts";
import i18next from "i18next";
import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { initReactI18next } from "react-i18next";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { listToOffer } from "../src/features/wishlists/last-list.js";
import { ListsScreen } from "../src/features/wishlists/lists-screen.js";
import { keepMade } from "../src/features/wishlists/made-list.js";
import { NewItem } from "../src/features/wishlists/new-item.js";
import { OwnList } from "../src/features/wishlists/own-list.js";
import { uk } from "../src/i18n/uk.js";

const reads = vi.hoisted(() => ({}) as Record<string, unknown>);

vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<object>()),
  useQueryClient: () => ({}),
  useQuery: (options: { queryKey: unknown[] }) => ({
    data: reads[String(options.queryKey[0])],
    error: null,
  }),
  useMutation: () => ({ error: null }),
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({}),
  useCanGoBack: () => false,
  Link: ({ to, children }: { to: string; children: unknown }) => [`link to ${to} `, children],
}));
vi.mock("../src/auth/supabase.js", () => ({ supabase: {} }));
// open at once, with nothing around it
vi.mock("../src/features/ui/sheet.js", async (original) => ({
  ...(await original<object>()),
  Sheet: ({ open, trigger, triggerLabel, title, size, children }: Record<string, unknown>) =>
    open
      ? [
          `<${String(title)}|${String(size)}>`,
          (children as (close: () => void) => unknown)(vi.fn()),
        ]
      : trigger
        ? createElement("button", { type: "button" }, (triggerLabel ?? trigger) as string)
        : null,
}));

const summary = (id: string, covers: string[] = []): OwnWishlistSummary => ({
  id,
  title: id,
  itemCount: covers.length,
  covers,
  audience: { visibility: "connections" },
});
const wish = {
  id: "w",
  title: "Плед",
  url: null,
  imageUrl: null,
  price: null,
  note: null,
  priority: null,
  quantity: 1,
};
const list = (items: object[] = []) =>
  ({
    ...summary("Для дому"),
    role: "owner",
    description: null,
    items,
  }) as unknown as OwnWishlist;

const show = <Props extends object>(what: FunctionComponent<Props>, props: Props) =>
  renderToStaticMarkup(createElement(what, props));
const buttons = (html: string) =>
  [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map(([, inside = ""]) =>
    Array.from(`>${inside}`.matchAll(/>([^<]*)/g), ([, words]) => words).join(""),
  );

beforeAll(async () => {
  await i18next.use(initReactI18next).init({ lng: "uk", resources: { uk: { translation: uk } } });
});
beforeEach(() => {
  for (const key of Object.keys(reads)) delete reads[key];
  Object.assign(reads, { me: { isGuest: false }, groups: [{}], wishlists: [] });
  vi.stubGlobal("localStorage", { getItem: () => "second" });
  vi.stubGlobal("document", { addEventListener: vi.fn() });
  vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
});

describe("one's own list (#20)", () => {
  const words = uk.audience.now.connections;

  it("says what to do next right after it is made, until the first wish", () => {
    keepMade("Для дому");
    const html = show(OwnList, { list: list() });
    expect(html).toContain(uk.list.ready);
    expect(html).not.toContain(uk.list.empty);
    expect(buttons(html)).toEqual([
      uk.share.trigger,
      uk.list.actions,
      words,
      uk.item.addTo,
      uk.share.list,
    ]);
    // the same with a wish in it, and another list
    expect(show(OwnList, { list: list([wish]) })).not.toContain(uk.list.ready);
    keepMade("Інший");
    expect(show(OwnList, { list: list() })).not.toContain(uk.list.ready);
  });

  it("is never offered to share by a guest, nor before it is known who asks", () => {
    for (const me of [{ isGuest: true }, undefined]) {
      reads.me = me;
      for (const made of ["Для дому", "Інший"]) {
        keepMade(made);
        const offered = buttons(show(OwnList, { list: list() }));
        expect(offered).toEqual([uk.list.actions, words, uk.item.addTo]);
      }
    }
  });

  it("tells only who has an account that a link fills in a wish", () => {
    keepMade("");
    expect(show(OwnList, { list: list() })).toContain(uk.list.emptyHintLink);
    reads.me = { isGuest: true };
    expect(show(OwnList, { list: list() })).toContain(uk.list.emptyHint);
  });
});

describe("the lists (#20)", () => {
  it("offer to make the first one in their middle, and the next ones above", () => {
    expect(buttons(show(ListsScreen, {}))).toEqual([uk.list.create]);
    reads.wishlists = [summary("first")];
    expect(buttons(show(ListsScreen, {}))).toEqual([uk.list.new]);
    expect(show(ListsScreen, {})).toContain(uk.lists.noWishes);
    reads.wishlists = [summary("first", ["https://img.example.test/1.jpg"])];
    expect(show(ListsScreen, {})).not.toContain(uk.lists.noWishes);
  });

  it("offer a guest, who has no create button, a first wish with its list (US8.8)", () => {
    reads.me = { isGuest: true };
    expect(buttons(show(ListsScreen, {}))).toEqual([uk.item.addTo, uk.list.create]);
  });

  it("do not call a list empty when its wishes only have no photo", () => {
    reads.wishlists = [{ ...summary("first"), itemCount: 3 }];
    expect(show(ListsScreen, {})).not.toContain(uk.lists.noWishes);
  });
});

describe("adding a wish (#20)", () => {
  const open = () => show(NewItem, { open: true });

  it("asks an account for a link first, with a way to go on by hand", () => {
    const html = open();
    expect(html).toContain(`&lt;${uk.item.new}|form&gt;`);
    expect(html).toContain(uk.item.fromLink.label);
    expect(buttons(html)).toEqual([uk.item.fromLink.action, uk.item.fromLink.byHand]);
    expect(html.match(/<input/g)).toHaveLength(1);
  });

  it("starts with the whole form for a guest, and says why", () => {
    reads.me = { isGuest: true };
    const html = open();
    expect(html).toContain(`&lt;${uk.item.byHand}|photoForm&gt;`);
    expect(html).toContain(uk.item.fromLink.account);
    expect(html).toContain("link to /profile");
    expect(html).toContain(uk.item.noPhoto);
    expect(buttons(html)).not.toContain(uk.item.fromLink.action);
  });

  it("offers the list of the last wish while it exists, and says which that is", () => {
    const lists = [summary("first"), summary("second")];
    expect(listToOffer(lists, "second")?.id).toBe("second");
    expect(listToOffer(lists, "gone")?.id).toBe("first");
    expect(listToOffer(lists, undefined)?.id).toBe("first");
    expect(listToOffer([], "second")).toBeUndefined();

    Object.assign(reads, { me: { isGuest: true }, wishlists: lists });
    expect(open()).toContain(`${uk.item.lastList} · ${uk.audience.now.connections}`);
    // one that was opened from a list goes there
    const chosen = show(NewItem, { open: true, listId: "first" });
    expect(chosen).not.toContain(uk.item.lastList);
  });
});
