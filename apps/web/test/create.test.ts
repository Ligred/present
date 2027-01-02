import i18next from "i18next";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { initReactI18next } from "react-i18next";
import { beforeAll, beforeEach, expect, it, vi } from "vite-plus/test";
import { CreateScreen } from "../src/features/create/create-screen.js";
import { TabBar } from "../src/features/shell/tab-bar.js";
import { uk } from "../src/i18n/uk.js";

const reads = vi.hoisted(() => ({}) as Record<string, unknown>);

vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<object>()),
  useQueryClient: () => ({}),
  useQuery: (options: { queryKey: unknown[] }) => ({
    data: reads[String(options.queryKey[0])],
    error: null,
  }),
  useMutation: () => ({}),
}));
vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<object>()),
  useRouter: () => ({}),
  Link: ({ to }: { to: string }) => `link to ${to}`,
}));
vi.mock("../src/auth/supabase.js", () => ({ supabase: {} }));

const { title, item, list, event, group } = uk.add;
/** What can be pressed or followed, in the order of the keyboard. */
const stops = (html: string) =>
  html.match(/link to [/a-z]+|<button[^>]*>/g)?.map((stop) => stop.replace(/<button.*/, "button"));

beforeAll(async () => {
  await i18next.use(initReactI18next).init({ lng: "uk", resources: { uk: { translation: uk } } });
});
beforeEach(() => {
  Object.assign(reads, { me: { isGuest: false }, groups: [{}] });
});

it("everything can be made by an account, a wish and a list by a guest (#16)", () => {
  const offered = () => {
    const html = renderToStaticMarkup(createElement(CreateScreen));
    return [item, list, event, group].filter((name) => html.includes(`>${name}</span>`));
  };
  expect(offered()).toEqual([item, list, event, group]);
  reads.me = { isGuest: true };
  expect(offered()).toEqual([item, list]);
  // not known yet
  reads.me = undefined;
  expect(offered()).toEqual([item, list]);
});

const bar = (isCovered = false, isGuest = false) =>
  renderToStaticMarkup(createElement(TabBar, { isCovered, isGuest }));

it("the create button is in the middle of the bar of a phone and last on the rail (#16)", () => {
  const html = bar();
  expect(stops(html)).toEqual([
    "link to /",
    "link to /lists",
    "button",
    "link to /gifting",
    "link to /people",
    "button",
  ]);
  const [round, rail] = html.match(/<li[^>]*><button.*?<\/li>/g) ?? [];
  expect(round).toMatch(/^<li class="md:hidden">/);
  expect(round).toContain(`aria-label="${title}"`);
  expect(rail).toMatch(/^<li class="max-md:hidden">/);
  expect(rail).toContain(`>${title}</span>`);
});

it("nothing can be made without a connection", () => {
  const disabled = (html: string) => html.match(/ disabled=""/g)?.length ?? 0;
  expect(disabled(bar())).toBe(0);
  expect(disabled(bar(true))).toBe(2);
});

it("a guest has three tabs and nothing to make, with a connection or without (#25)", () => {
  for (const isCovered of [false, true]) {
    const html = bar(isCovered, true);
    expect(stops(html)).toEqual(["link to /", "link to /gifting", "link to /lists"]);
  }
});
