import i18next from "i18next";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { initReactI18next } from "react-i18next";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { isWholeCode } from "../src/features/auth/flow.js";
import { CodeField } from "../src/features/ui/code-field.js";
import { Currency } from "../src/features/ui/currency.js";
import { Month } from "../src/features/ui/day-field.js";
import { useNamesInShort } from "../src/features/ui/names-in-short.js";
import { Stepper } from "../src/features/ui/stepper.js";
import { SwitchRow } from "../src/features/ui/switch-row.js";
import { named, TickList } from "../src/features/ui/tick-list.js";
import { en } from "../src/i18n/en.js";
import { uk } from "../src/i18n/uk.js";

vi.mock("../src/auth/supabase.js", () => ({ supabase: {} }));

const nothing = () => undefined;

/** The tags of some kind in what an element draws, each as its attributes. */
function drawn(element: ReactElement, tag: string, mark = ""): string[] {
  const html = renderToStaticMarkup(element);
  return [...html.matchAll(new RegExp(`<${tag}( [^>]*)>`, "g"))]
    .map(([, attributes = ""]) => attributes)
    .filter((attributes) => attributes.includes(mark));
}

beforeAll(async () => {
  await i18next.use(initReactI18next).init({
    lng: "uk",
    resources: { uk: { translation: uk }, en: { translation: en } },
  });
});
afterEach(async () => {
  vi.useRealTimers();
  await i18next.changeLanguage("uk");
});

describe("the calendar (#18)", () => {
  const day = (html: string[], date: string) => html.find((cell) => cell.includes(date));
  const month = (value: string, before?: string) =>
    createElement(Month, { value, before, onChange: nothing });

  it("offers no day before today, by the clock of the device, and no way to past months", () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 22, 0, 5), toFake: ["Date"] });
    const days = drawn(month(""), "td", "data-value");
    expect(days).toHaveLength(31);
    expect(day(days, "2026-12-21")).toContain('aria-disabled="true"');
    expect(day(days, "2026-12-22")).toContain('aria-current="date"');
    expect(day(days, "2026-12-22")).not.toContain("aria-disabled");
    const before = drawn(month(""), "button", "Попередній місяць");
    expect(before[0]).toContain('aria-disabled="true"');
  });

  it("starts the week on Monday in both languages, and says the month in words", async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 22), toFake: ["Date"] });
    expect(drawn(month(""), "th")[0]).toContain("понеділок");
    expect(renderToStaticMarkup(month(""))).toContain(">Грудень 2026<");
    await i18next.changeLanguage("en");
    expect(drawn(month(""), "th")[0]).toContain("Monday");
  });

  it("keeps the day that an event has, but not the ones between it and today", () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 22), toFake: ["Date"] });
    const days = drawn(month("2026-12-20", "2026-12-20"), "td", "data-value");
    expect(day(days, "2026-12-20")).toContain('aria-selected="true"');
    expect(day(days, "2026-12-20")).not.toContain("aria-disabled");
    expect(day(days, "2026-12-21")).toContain('aria-disabled="true"');
  });
});

it("the code is one field that a phone can fill in, and is whole with six digits (#18)", () => {
  const field = drawn(createElement(CodeField, { value: "481", onChange: nothing }), "input");
  expect(field).toHaveLength(1);
  expect(field[0]).toContain('autoComplete="one-time-code"');
  expect(field[0]).toContain('inputMode="numeric"');
  expect([isWholeCode("48190"), isWholeCode("481902")]).toEqual([false, true]);
});

it("a stepper says its value and limits, and its button stops at them (#18)", () => {
  const stepper = (value: number) =>
    createElement(Stepper, { label: "Кількість", value, max: 3, onChange: nothing });
  const [field] = drawn(stepper(3), "input", "spinbutton");
  for (const said of ['aria-valuemin="1"', 'aria-valuemax="3"', 'aria-valuenow="3"']) {
    expect(field).toContain(said);
  }
  const disabled = (value: number) =>
    drawn(stepper(value), "button").map((button) => button.includes('disabled=""'));
  expect([disabled(1), disabled(2), disabled(3)]).toEqual([
    [true, false],
    [false, false],
    [false, true],
  ]);
});

it("a switch says whether it is on (#18)", () => {
  const row = (checked: boolean) =>
    drawn(
      createElement(SwitchRow, { label: "a", hint: "b", checked, onChange: nothing }),
      "button",
    )[0];
  expect(row(true)).toContain('role="switch"');
  expect(row(true)).toContain('aria-checked="true"');
  expect(row(false)).toContain('aria-checked="false"');
});

it("currencies are chips, with one more for a wish that came with another (#18)", () => {
  const chips = (value: string) =>
    renderToStaticMarkup(createElement(Currency, { value, onChange: nothing })).match(
      /(?<=>)[^<>]+(?=<\/button>)/g,
    );
  expect(chips("UAH")).toEqual(["₴ UAH", "$ USD", "€ EUR", "zł PLN"]);
  expect(chips("GBP")?.at(-1)).toBe("£ GBP");
  expect(chips("CAD")?.at(-1)).toBe("CAD");
});

describe("the choice of people (#18)", () => {
  const Names = ({ names }: { names: string[] }) => useNamesInShort()(names);
  const inShort = (...names: string[]) => renderToStaticMarkup(createElement(Names, { names }));

  it("names the first three and counts the others", async () => {
    expect(inShort()).toBe("");
    expect(inShort("Мама", "Оля", "Андрій", "Василь")).toBe("Мама, Оля, Андрій, Василь");
    const many = ["Мама", "Оля", "Андрій", "Ірина", "Соломія", "Богдан", "Катя", "Юля"];
    expect(inShort(...many)).toBe("Мама, Оля, Андрій та ще 5");
    await i18next.changeLanguage("en");
    expect(inShort(...many)).toBe("Мама, Оля, Андрій and 5 more");
  });

  it("has a search only for more than ten, which finds a part of a name in any case", () => {
    const rows = (total: number) =>
      Array.from({ length: total }, (_, index) => ({ id: `${index}`, label: `Оля ${index}` }));
    const searches = (total: number) =>
      drawn(
        createElement(TickList, { label: "a", rows: rows(total), chosen: [], onChange: nothing }),
        "input",
        'type="search"',
      ).length;
    expect([searches(10), searches(11)]).toEqual([0, 1]);
    expect(named(rows(12), " оЛЯ 11 ").map((row) => row.id)).toEqual(["11"]);
  });
});
