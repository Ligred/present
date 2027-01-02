import type { EventSummary } from "@present/contracts";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { EventRow } from "../src/features/events/event-row.js";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: ReactNode }) => createElement("a", null, children),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: "en" } }),
}));

beforeEach(() => void vi.useFakeTimers({ now: new Date(2027, 0, 2, 12), toFake: ["Date"] }));
afterEach(() => void vi.useRealTimers());

const shown = (date: string) => {
  const event = { id: "e", type: "occasion", title: "Party", date, state: "past", peopleCount: 2 };
  return renderToStaticMarkup(createElement(EventRow, { event: event as EventSummary }));
};

it("an event of another year says which one (#46)", () => {
  expect(shown("2026-12-31")).toContain("2026 · people.total");
  expect(shown("2028-01-01")).toContain("2028");
});

it("an event of this year does not", () => {
  expect(shown("2027-12-31")).not.toContain("2027");
});
