import i18next from "i18next";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { initReactI18next } from "react-i18next";
import { beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { NotFound } from "../src/features/shell/not-found.js";
import { Offline } from "../src/features/shell/offline.js";
import { Waking } from "../src/features/shell/waking.js";
import { Confetti } from "../src/features/ui/confetti.js";
import { Loading } from "../src/features/ui/loading.js";
import { uk } from "../src/i18n/uk.js";

// What is seen in place of a page: an outline of it, or why there is none (#15).

vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<object>()),
  Link: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("../src/api/query-client.js", () => ({ useWaking: () => ({ isLong: false }) }));
vi.mock("../src/auth/supabase.js", () => ({ supabase: {}, readSession: async () => null }));

beforeAll(async () => {
  await i18next.use(initReactI18next).init({ lng: "uk", resources: { uk: { translation: uk } } });
});

describe("while something is read", () => {
  const outline = (shape: Parameters<typeof Loading>[0]["shape"]) =>
    renderToStaticMarkup(createElement(Loading, { shape }));

  it("it says so once, and the outline says nothing", () => {
    for (const shape of ["tiles", "cards", "rows", "form", "home"] as const) {
      const html = outline(shape);
      expect(html.match(new RegExp(uk.common.loading, "g"))).toHaveLength(1);
      expect(html).toContain('<div aria-hidden="true">');
    }
  });

  it("only wishes are announced by squares", () => {
    expect(outline("tiles")).toContain("aspect-square");
    for (const shape of ["cards", "rows", "form", "home"] as const) {
      expect(outline(shape)).not.toContain("aspect-square");
    }
  });
});

describe("a screen that says why there is nothing else", () => {
  it.each([
    [NotFound, uk.notFound.title, uk.notFound.body, uk.notFound.home],
    [Offline, uk.offline.title, uk.offline.body, uk.offline.again],
    [Waking, uk.waking.title, uk.waking.body, ""],
  ])("has a title, a reason and a way on", (Screen, title, body, action) => {
    const html = renderToStaticMarkup(createElement(Screen));
    expect(html).toMatch(new RegExp(`<h1[^>]*>${title}</h1>`));
    expect(html).toContain(body);
    expect(html).toContain(action);
  });
});

it("confetti is 18 pieces that no screen reader meets, and none without motion", () => {
  const html = renderToStaticMarkup(createElement(Confetti));
  expect(html.match(/<i /g)).toHaveLength(18);
  expect(html).toMatch(/^<div aria-hidden="true"[^>]* class="[^"]*motion-reduce:hidden/);
});
