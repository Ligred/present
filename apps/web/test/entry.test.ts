import i18next from "i18next";
import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { initReactI18next } from "react-i18next";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { AuthScreen } from "../src/features/auth/auth-screen.js";
import { Field } from "../src/features/auth/field.js";
import { InviteScreen } from "../src/features/invite/invite-screen.js";
import { CodeField } from "../src/features/ui/code-field.js";
import { en } from "../src/i18n/en.js";
import { uk } from "../src/i18n/uk.js";

const now = vi.hoisted(() => ({
  session: false as boolean | undefined,
  preview: {} as object,
  me: undefined as unknown,
  pending: "",
  googleFault: undefined as string | undefined,
}));

vi.mock("@tanstack/react-router", async (original) => ({
  ...(await original<object>()),
  useLocation: ({ select }: { select: (from: object) => unknown }) =>
    select({ hash: "token", state: { googleFault: now.googleFault } }),
  Link: ({ to, params, children }: { to: string; params?: object; children: string }) =>
    createElement("a", { href: to + JSON.stringify(params ?? "") }, children),
}));
vi.mock("../src/auth/supabase.js", () => ({ supabase: {} }));
vi.mock("../src/auth/use-session.js", () => ({
  useSession: () => now.session,
  useAccountEmail: () => "olya@example.test",
}));
vi.mock("../src/api/groups.js", () => ({
  useInvitePreview: () => ({ data: now.preview, error: null, failureReason: null }),
}));
vi.mock("../src/api/me.js", () => ({ useMe: () => ({ data: now.me, error: null }) }));
vi.mock("../src/features/invite/use-join.js", () => ({ useJoin: () => ({ error: null }) }));
vi.mock("../src/features/auth/captcha.js", () => ({ Captcha: () => "check" }));

beforeAll(async () => {
  await i18next.use(initReactI18next).init({
    lng: "uk",
    resources: { uk: { translation: uk }, en: { translation: en } },
    interpolation: { escapeValue: false },
  });
});
beforeEach(() => {
  Object.assign(now, { session: false, me: undefined, pending: "", googleFault: undefined });
  vi.stubGlobal("sessionStorage", { getItem: () => now.pending, removeItem: () => undefined });
});
afterEach(() => vi.unstubAllEnvs());

const nothing = () => undefined;
const html = <Props extends object>(part: FunctionComponent<Props>, props: Props) =>
  renderToStaticMarkup(createElement(part, props));
/** What a person reads, with the texts of each element apart. */
const words = (page: string) => page.split(/<[^>]*>/).filter(Boolean);
const fromList = { page: "list", leave: nothing } as const;
const fromInvite = { page: "invite", leave: nothing } as const;

describe("the way in (#21)", () => {
  const welcome = () => html(AuthScreen, { onSignedIn: nothing });
  const signIn = () => html(AuthScreen, { onSignedIn: nothing, from: fromList });

  it.each(["uk", "en"])("has no word about Google while it is off (%s)", async (language) => {
    await i18next.changeLanguage(language);
    now.preview = { groupName: "Сім’я", inviter: null };
    const pages = () => [welcome(), signIn(), html(InviteScreen, {})];
    for (const page of pages()) expect(page).not.toContain("Google");
    vi.stubEnv("VITE_GOOGLE_SIGN_IN", "true");
    for (const page of pages()) expect(page).toContain("Google");
    await i18next.changeLanguage("uk");
  });

  it("has none either for an address that only pretends to come from there", () => {
    // as after /google?error=made-up
    now.googleFault = "failed";
    now.preview = { groupName: "Сім’я", inviter: null };
    for (const page of [welcome(), signIn(), html(InviteScreen, {})]) {
      expect(words(page).join()).not.toContain("Google");
    }
  });

  it("says what went wrong at Google where the person comes back to (#51)", () => {
    vi.stubEnv("VITE_GOOGLE_SIGN_IN", "true");
    now.preview = { groupName: "Сім’я", inviter: null };
    for (const fault of ["cancelled", "failed"] as const) {
      now.googleFault = fault;
      for (const page of [welcome(), signIn(), html(InviteScreen, {})]) {
        expect(words(page)).toContain(uk.auth.googleFault[fault]);
      }
      // it was not about this form
      const other = html(AuthScreen, { onSignedIn: nothing, from: fromInvite });
      expect(words(other)).not.toContain(uk.auth.googleFault[fault]);
    }
  });

  it("says where signing in leads back to", () => {
    expect(words(signIn())).toContain(uk.auth.signIn.list);
    expect(words(html(AuthScreen, { onSignedIn: nothing, from: fromInvite }))).toContain(
      uk.auth.signIn.invite,
    );
  });

  it("stays on the step with the code after a reload", () => {
    now.pending = JSON.stringify({ step: "confirm", email: "olya@example.test" });
    for (const page of [welcome(), signIn(), html(InviteScreen, {})]) {
      expect(words(page)).toContain(uk.auth.confirm.title);
      expect(page).toContain("Надіслали 6 цифр на olya@example.test.");
    }
  });

  it("hides the pictures from a screen reader", () => {
    expect(welcome().match(/<img /g)).toHaveLength(9);
    expect(welcome().match(/<img [^>]*alt=""/g)).toHaveLength(9);
  });
});

describe("an invitation (#21)", () => {
  const inviter = { displayName: "Тарас", avatarUrl: null };
  const invite = (more: object = {}) => {
    now.preview = { groupName: "Родина", inviter, ...more };
    return html(InviteScreen, {});
  };

  it("says who invites, unless nobody by a name does any more", () => {
    expect(words(invite())).toContain("Тарас кличе до групи «Родина»");
    for (const gone of [null, { displayName: "", avatarUrl: null }]) {
      expect(words(invite({ inviter: gone }))).toContain("Тебе кличуть до групи «Родина»");
    }
  });

  it("offers joining under the address of the account", () => {
    Object.assign(now, { session: true, me: { isGuest: false, displayName: "Оля" } });
    const shown = words(invite());
    expect(shown).toContain("Твій акаунт: olya@example.test");
    expect(shown).toContain(uk.join.join);
    expect(shown).not.toContain(uk.join.signIn);
  });

  it("leads a member to the group and offers no joining", () => {
    Object.assign(now, { session: true, me: { isGuest: false, displayName: "Оля" } });
    const page = invite({ groupId: "g1" });
    expect(words(page)).toEqual(
      expect.arrayContaining(["Ти вже в групі «Родина»", uk.join.noNeed, uk.join.open]),
    );
    expect(page).toContain("g1");
    expect(words(page)).not.toContain(uk.join.join);
  });

  it("is open to a guest who never gave a name like to a new visitor", () => {
    Object.assign(now, { session: true, me: { isGuest: true, displayName: "" } });
    expect(words(invite())).toEqual(
      expect.arrayContaining([uk.join.why, uk.join.signIn, uk.join.asGuest]),
    );
    now.me = undefined;
    expect(words(invite())).toEqual(["Т", uk.common.loading]);
    now.me = { isGuest: true, displayName: "Дід" };
    expect(words(invite())).toEqual(expect.arrayContaining([uk.join.why, uk.join.join]));
  });
});

it.each([
  ["the code", (error?: string) => html(CodeField, { value: "", onChange: nothing, error })],
  ["any other field", (error?: string) => html(Field, { label: "Пароль", hint: "8", error })],
])("%s says what is wrong with it, to the ear too (#21)", (_name, field) => {
  expect(field()).not.toMatch(/aria-invalid="true"|animate-shake|alert/);
  const refused = field("Не підходить");
  const described = /aria-describedby="([^"]+)"/.exec(refused)?.[1];
  // said although the keyboard is there already
  expect(refused).toContain(`<p id="${described}" role="alert"`);
  expect(refused).toMatch(/animate-shake.*aria-invalid="true"/);
});
