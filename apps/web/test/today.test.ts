import type { Person } from "@present/contracts";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { BirthdayLine } from "../src/features/groups/person-line.js";

// The app stays open overnight (#33). There is no browser here, so what React does with a store is
// done by hand: when the store says that it changed and its value is another one, it renders again.

const store = vi.hoisted(() => ({
  subscribe: (_onChange: () => void) => () => {},
  read: (): unknown => undefined,
}));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useSyncExternalStore: (subscribe: typeof store.subscribe, read: typeof store.read) => {
    Object.assign(store, { subscribe, read });
    return read();
  },
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string, { days }: { days?: number } = {}) => `${key} ${days ?? ""}`,
    i18n: { language: "en" },
  }),
}));

let page: EventTarget;
beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2027, 0, 2, 23, 30) });
  page = new EventTarget();
  vi.stubGlobal("window", page);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function open() {
  const birthday: NonNullable<Person["birthday"]> = { day: 4, month: 1 };
  const render = () => renderToStaticMarkup(createElement(BirthdayLine, { birthday }));
  const shown = [render()];
  let value = store.read();
  const close = store.subscribe(() => {
    if (Object.is(value, store.read())) return;
    value = store.read();
    shown.push(render());
  });
  return { shown, close };
}

it("counts the days again when the app is opened the next day", () => {
  const { shown, close } = open();
  expect(shown[0]).toContain("people.daysLeft 2");
  // the device slept, and no timer went off
  vi.setSystemTime(new Date(2027, 0, 4, 8));
  page.dispatchEvent(new Event("visibilitychange"));
  expect(shown).toHaveLength(2);
  expect(shown[1]).toContain("people.today");
  close();
});

it("counts them again after midnight on a screen that is looked at, and only then", () => {
  const { shown, close } = open();
  vi.advanceTimersByTime(29 * 60_000);
  page.dispatchEvent(new Event("visibilitychange"));
  expect(shown).toHaveLength(1);
  vi.advanceTimersByTime(2 * 60_000);
  expect(shown).toHaveLength(2);
  expect(shown[1]).toContain("people.daysLeft 1");
  close();
  vi.advanceTimersByTime(48 * 60 * 60_000);
  expect(shown).toHaveLength(2);
});
