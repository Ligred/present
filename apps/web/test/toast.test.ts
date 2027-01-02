import i18next from "i18next";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { en } from "../src/i18n/en.js";
import { uk } from "../src/i18n/uk.js";
import { say, toaster, useSilence } from "../src/toast.js";

// What the app says once a sheet has closed (#15).

const react = vi.hoisted(() => ({ effect: (): (() => void) | undefined => undefined }));
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useEffect: (effect: typeof react.effect) => void (react.effect = effect),
}));
/** Opens a sheet or a question, and returns how to close it. */
const open = () => {
  useSilence(true);
  return react.effect() as () => void;
};

beforeEach(async () => {
  toaster.dismiss();
  await i18next.init({
    lng: "uk",
    resources: { uk: { translation: uk }, en: { translation: en } },
  });
});

describe("a word on what was done", () => {
  const shown = () => toaster.toasts().map(({ title, duration }) => [title, duration]);

  it("is in the language of the app, for 2.4 seconds", async () => {
    say("released");
    expect(shown()).toEqual([["Подарунок знову вільний", 2400]]);
    await i18next.changeLanguage("en");
    say("released");
    expect(shown()).toEqual([["The gift is free again", 2400]]);
  });

  it("takes the place of the one before, and is told again when it is the same", () => {
    say("created");
    say("saved");
    expect(shown()).toEqual([[uk.toast.saved, 2400]]);
    const [first] = toaster.toasts();
    say("saved");
    expect(toaster.toasts()[0]?.version).toBeGreaterThan(first?.version ?? 0);
  });

  it("tells a waiting version when it has gone", () => {
    const listener = vi.fn();
    const stop = toaster.subscribe(listener);
    say("saved");
    toaster.dismiss();
    expect(listener).toHaveBeenCalledTimes(2);
    expect(toaster.toasts()).toEqual([]);
    stop();
  });

  it("gives away nothing of a claim to an owner who deletes a wish", () => {
    for (const { toast } of [uk, en]) {
      expect(toast.deleted).not.toMatch(/подарун|взя|gift|taken/i);
    }
  });

  it("is not said over a sheet, only once it and the question in it have closed", () => {
    say("created");
    const closeSheet = open();
    expect(shown()).toEqual([]);
    const closeQuestion = open();
    say("deleted");
    closeSheet();
    expect(shown()).toEqual([]);
    closeQuestion();
    expect(shown()).toEqual([[uk.toast.deleted, 2400]]);

    // and only once
    toaster.dismiss();
    open()();
    expect(shown()).toEqual([]);
  });
});
