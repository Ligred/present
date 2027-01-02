import i18next from "i18next";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { api } from "../src/api/client.js";
import { followAccount, initI18n, setLocale } from "../src/i18n/index.js";

// The language that a person chose follows their account (#43).

vi.mock("../src/auth/supabase.js", () => ({ supabase: {}, readSession: async () => null }));

let stored: Map<string, string>;
const root = { lang: "" };

beforeEach(async () => {
  stored = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
  });
  vi.stubGlobal("navigator", { language: "uk-UA" });
  vi.stubGlobal("document", { documentElement: root });
  await initI18n();
});
afterEach(() => void vi.unstubAllGlobals());

const shown = () => [i18next.language, root.lang];

it("is used where nobody has chosen one, also from the next start on", async () => {
  await followAccount("en");
  expect(shown()).toEqual(["en", "en"]);
  await initI18n();
  expect(shown()).toEqual(["en", "en"]);
  // it was changed on another device since
  await followAccount("uk");
  expect(shown()).toEqual(["uk", "uk"]);
});

it("does not change what was chosen in this browser", async () => {
  await setLocale("uk");
  await followAccount("en");
  await initI18n();
  expect(shown()).toEqual(["uk", "uk"]);
});

it("a stored value that is no language is no choice", async () => {
  stored.set("present.lang", "EN");
  await followAccount("en");
  await initI18n();
  expect(shown()).toEqual(["en", "en"]);
});

it("the server is told the language of the app, for the profile it makes", async () => {
  const sent: unknown[] = [];
  vi.stubGlobal("fetch", async (_path: string, { headers }: { headers: object }) => {
    sent.push(headers);
    return Response.json({});
  });
  await api("GET", "me");
  await setLocale("en");
  await api("GET", "me");
  expect(sent).toMatchObject([{ "accept-language": "uk" }, { "accept-language": "en" }]);
});
