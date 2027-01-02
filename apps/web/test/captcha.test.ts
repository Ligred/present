import type { TurnstileProps } from "@marsidev/react-turnstile";
import i18next from "i18next";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { initReactI18next } from "react-i18next";
import { beforeAll, beforeEach, expect, it, vi } from "vite-plus/test";
import { Captcha } from "../src/features/auth/captcha.js";
import { uk } from "../src/i18n/uk.js";

const page = vi.hoisted(() => ({ refused: false, widget: undefined as unknown, scripts: 1 }));

vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useState: () => [page.refused, (next: boolean) => void (page.refused = next)],
}));
vi.mock("@marsidev/react-turnstile", async (original) => ({
  ...(await original<object>()),
  Turnstile: (props: unknown) => {
    page.widget = props;
    return "widget";
  },
}));

const onToken = vi.fn();
let shown: ReactElement<{ children: [ReactElement, ReactElement<{ onClick: () => void }>] }>;
const show = () =>
  renderToStaticMarkup(createElement(() => (shown = Captcha({ onToken }) as typeof shown)));
const widget = () => page.widget as Required<TurnstileProps>;

beforeAll(async () => {
  await i18next.use(initReactI18next).init({ lng: "uk", resources: { uk: { translation: uk } } });
});
beforeEach(() => {
  onToken.mockReset();
  page.scripts = 1;
  vi.stubGlobal("document", { getElementById: () => ({ remove: () => (page.scripts -= 1) }) });
});

it("says that the check did not load, and tries again with a new script", () => {
  expect(show()).toContain("widget");
  // a script that fails belongs to whichever widget is in the page by then
  const { scriptOptions } = widget();
  show();
  scriptOptions.onError?.();
  expect(page.scripts).toBe(0);
  const html = show();
  expect(html).toContain(uk.auth.errors.captchaMissing);
  expect(html).not.toContain("widget");

  shown.props.children[1].props.onClick();
  expect(show()).toContain("widget");
  expect(widget().scriptOptions).toBe(scriptOptions);
});

it("takes back that the check did not pass once it does", () => {
  show();
  widget().onError("300030");
  expect(onToken).toHaveBeenLastCalledWith("");
  expect(show()).toContain(uk.auth.errors.captcha);
  widget().onSuccess("token");
  expect(onToken).toHaveBeenLastCalledWith("token");
  expect(show()).not.toContain(uk.auth.errors.captcha);
});
