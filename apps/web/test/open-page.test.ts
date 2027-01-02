import i18next from "i18next";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { initReactI18next } from "react-i18next";
import { expect, it, vi } from "vite-plus/test";
import { OpenPage } from "../src/features/shell/offline.js";
import { uk } from "../src/i18n/uk.js";
import { router } from "../src/router.js";

const connection = vi.hoisted(() => ({ online: true }));

vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<object>()),
  Outlet: () => createElement("input", { defaultValue: "half-written" }),
}));
vi.mock("../src/auth/supabase.js", () => ({ supabase: {}, readSession: async () => null }));
vi.mock("../src/features/profile/install.js", () => ({ Install: () => null }));
vi.mock("../src/features/shell/use-online.js", () => ({ useOnline: () => connection.online }));

it("the screens outside the shell say that there is no connection, and keep what was typed (#35)", async () => {
  await i18next.use(initReactI18next).init({ lng: "uk", resources: { uk: { translation: uk } } });
  for (const online of [true, false]) {
    connection.online = online;
    const html = renderToStaticMarkup(createElement(OpenPage));
    expect(html.includes(uk.offline.title)).toBe(!online);
    expect(html).toContain(`<div${online ? "" : ' hidden=""'}><input value="half-written"/>`);
  }
});

it.each(["/welcome", "/invite", "/shared"] as const)("%s is one of them (#35)", (path) => {
  expect(router.routesByPath[path].parentRoute.options.component).toBe(OpenPage);
});
