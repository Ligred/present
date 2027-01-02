import { readFileSync } from "node:fs";
import type { EventDetails } from "@present/contracts";
import i18next from "i18next";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { initReactI18next } from "react-i18next";
import { afterEach, beforeAll, describe, expect, it, vi } from "vite-plus/test";
import { useWhatFollows } from "../src/features/events/draw-question.js";
import { Participants } from "../src/features/events/participants.js";
import { SantaCard } from "../src/features/events/santa-card.js";
import { hasCard } from "../src/features/events/santa-screen.js";
import { en } from "../src/i18n/en.js";
import { uk } from "../src/i18n/uk.js";

const useGiftee = vi.hoisted(() => vi.fn());
vi.mock("../src/api/events.js", () => ({ useGiftee }));
vi.mock("../src/auth/supabase.js", () => ({ supabase: {} }));

beforeAll(async () => {
  await i18next.use(initReactI18next).init({
    lng: "uk",
    resources: { uk: { translation: uk }, en: { translation: en } },
    interpolation: { escapeValue: false },
  });
});
afterEach(() => void i18next.changeLanguage("uk"));

type Participant = EventDetails["participants"][number];
const people = (answer: Participant["answer"], ...names: string[]): Participant[] =>
  names.map((displayName, index) => ({
    userId: `${answer}-${index}`,
    displayName,
    avatarUrl: null,
    isGuest: false,
    answer,
  }));
const words = (component: () => ReactNode) =>
  renderToStaticMarkup(createElement(component)).replace(/<[^>]+>/g, "|");

it("a closed card names nobody and asks for nobody (US6.3)", () => {
  const html = renderToStaticMarkup(createElement(SantaCard, { eventId: "e" }));
  expect(html).toContain("Кому ти даруєш?");
  expect(html).toContain("Торкнись, коли ніхто не дивиться");
  expect(useGiftee).not.toHaveBeenCalled();
});

it("the card is only for who takes part in a draw that was made", () => {
  const event = { answer: "yes", state: "open", santa: { drawnAt: "2026-12-20T10:00:00Z" } };
  const has = (change: object) => hasCard({ ...event, ...change } as EventDetails);
  expect([has({}), has({ state: "past" })]).toEqual([true, true]);
  for (const change of [
    { answer: "no" },
    { answer: "invited" },
    { state: "cancelled" },
    { santa: { drawnAt: null } },
    { santa: null },
  ]) {
    expect(has(change), JSON.stringify(change)).toBe(false);
  }
});

describe("the question before a draw", () => {
  const asked = (...silent: string[]) =>
    words(() =>
      useWhatFollows({
        participants: [
          ...people("yes", "Мама", "Оля", "Андрій", "Ірина", "Тарас"),
          ...people("no", "Богдан"),
          ...people("invited", ...silent),
        ],
        santa: { drawnAt: null, needsRedraw: false, exclusions: [] },
      }),
    );

  it("names who has not answered, and nobody else", async () => {
    expect(asked()).toBe("Беруть участь 5 людей.");
    expect(asked("Василь")).toBe(
      "Беруть участь 5 людей. Без відповіді: Василь. У жеребкування ця людина не потрапить.",
    );
    expect(asked("Василь", "Катя")).toBe(
      "Беруть участь 5 людей. Без відповіді: Василь, Катя. У жеребкування вони не потраплять.",
    );
    await i18next.changeLanguage("en");
    expect(asked("Василь", "Катя")).toBe(
      "5 people take part. No answer yet: Василь, Катя. They will not be in the draw.",
    );
  });

  it("names five of many and counts the others", async () => {
    const many = ["А", "Б", "В", "Г", "Ґ", "Д", "Е", "Є"];
    expect(asked(...many)).toContain("Без відповіді: А, Б, В, Г, Ґ та ще 3. У");
    await i18next.changeLanguage("en");
    expect(asked(...many)).toContain("No answer yet: А, Б, В, Г, Ґ and 3 more. They");
  });
});

it("who has not answered comes last among the participants", () => {
  const participants = [
    ...people("invited", "Василь"),
    ...people("no", "Богдан"),
    ...people("yes", "Мама"),
  ];
  const event = { participants, santa: null, state: "open" } as unknown as EventDetails;
  const shown = words(() => createElement(Participants, { event, myId: "" }));
  const inOrder = shown.match(/Василь|Богдан|Мама|без відповіді|не зможе|іде/g);
  expect(inOrder).toEqual(["Богдан", "не зможе", "Мама", "іде", "Василь", "без відповіді"]);
});

describe("the text on the red ground", () => {
  const css = readFileSync(new URL("../../../design/tokens.css", import.meta.url), "utf8");
  const ground = css.slice(css.indexOf("[data-ground='santa']"));
  const token = (name: string, within = ground) =>
    new RegExp(`--${name}: ([^;]+);`).exec(within)?.[1] ?? "";
  const channels = (hex: string) =>
    [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
  const red = channels(token("santa", css));
  // `soft` is white that lets some of the red through
  const share = Number(/\/ ([\d.]+)\)/.exec(token("soft"))?.[1]);
  const soft = red.map((channel) => channel + (255 - channel) * share);
  const light = (color: number[]) =>
    color
      .map((channel) => channel / 255)
      .map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4))
      .reduce((sum, part, index) => sum + part * ([0.2126, 0.7152, 0.0722][index] ?? 0), 0);

  it.each(["ink", "muted", "ok-text", "hot"])("%s is read on it and on a fill", (name) => {
    for (const under of [red, soft]) {
      const contrast = (light(channels(token(name))) + 0.05) / (light(under) + 0.05);
      expect(contrast).toBeGreaterThanOrEqual(4.5);
    }
  });
});
